import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";

export type Track = { title: string; artist: string; art?: string };
export type Song = { name: string; artist: string; url: string; album?: string; year?: string; art?: string };
export type Status = "match" | "check" | "search";
export type Result = Track & { status: Status; url: string; match?: Song };
type Obj = Record<string, unknown>;

export class HttpError extends Error {
  status: number;
  constructor(url: string, status: number) {
    super(`HTTP ${status} from ${url}`);
    this.status = status;
  }
}

const YT_BROWSE = "https://music.youtube.com/youtubei/v1/browse?prettyPrint=false";
// Unauthenticated web client; bump the version if YouTube starts rejecting it.
const YT_CONTEXT = { client: { clientName: "WEB_REMIX", clientVersion: "1.20241111.01.00", hl: "en" } };

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null;
const dig = (o: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>((cur, k) => (isObj(cur) ? cur[k] : undefined), o);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export type Source = "youtube" | "spotify";
export type Playlist = { title: string; tracks: Track[]; note?: string; cover?: string };

// Smallest thumbnail at least `min` px wide, else the largest available.
function thumb(node: unknown, min: number): string | undefined {
  const list = findKey(node, "thumbnails");
  if (!Array.isArray(list) || !list.length) return undefined;
  const pick = list.find((t) => Number(dig(t, "width")) >= min) ?? list.at(-1);
  // YT Music song art comes as 60px googleusercontent URLs whose size is set in the URL.
  return str(dig(pick, "url")).replace(/=w\d+-h\d+/, `=w${min}-h${min}`) || undefined;
}

export function parsePlaylist(input: string): { source: Source; id: string } {
  const spotify = /spotify(?:\.com\/(?:[\w-]+\/)*playlist\/|:playlist:)([A-Za-z0-9]+)/.exec(input);
  if (spotify?.[1]) return { source: "spotify", id: spotify[1] };
  const id = URL.canParse(input) ? new URL(input).searchParams.get("list") : input.trim();
  if (!id || /\s/.test(id)) throw new Error("That isn't a YouTube or Spotify playlist link.");
  return { source: "youtube", id };
}

async function browse(body: Obj): Promise<unknown> {
  const res = await fetch(YT_BROWSE, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ context: YT_CONTEXT, ...body }),
  });
  if (!res.ok) throw new HttpError(YT_BROWSE, res.status);
  return res.json();
}

function toTrack(item: Obj): Track | null {
  const cols = dig(item, "flexColumns");
  if (!dig(item, "playlistItemData", "videoId") || !Array.isArray(cols)) return null;
  const runs = (i: number): unknown[] => {
    const r = dig(cols[i], "musicResponsiveListItemFlexColumnRenderer", "text", "runs");
    return Array.isArray(r) ? r : [];
  };
  const title = runs(0).map((r) => str(dig(r, "text"))).join("");
  // First run only: multi-artist tracks are "A", " & ", "B" and the lead artist searches best.
  const artist = str(dig(runs(1)[0], "text")).replace(/ - Topic$/, "");
  return title ? { title, artist, art: thumb(dig(item, "thumbnail"), 120) } : null;
}

// Response shapes differ between first page and continuations, so walk instead of hardcoding paths.
function collect(node: unknown, tracks: Track[], tokens: string[]): void {
  if (!isObj(node)) return;
  const item = node.musicResponsiveListItemRenderer;
  if (isObj(item)) {
    const t = toTrack(item);
    if (t) tracks.push(t);
    return;
  }
  const token = dig(node, "continuationItemRenderer", "continuationEndpoint", "continuationCommand", "token");
  if (typeof token === "string") {
    tokens.push(token);
    return;
  }
  for (const v of Object.values(node)) collect(v, tracks, tokens);
}

function findKey(node: unknown, key: string): unknown {
  if (!isObj(node)) return undefined;
  if (key in node) return node[key];
  for (const v of Object.values(node)) {
    const hit = findKey(v, key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

async function fetchYouTubePlaylist(id: string): Promise<Playlist> {
  const tracks: Track[] = [];
  const tokens: string[] = [];
  const first = await browse({ browseId: `VL${id}` });
  collect(first, tracks, tokens);
  for (let t = tokens.pop(); t; t = tokens.pop()) collect(await browse({ continuation: t }), tracks, tokens);
  if (!tracks.length) throw new Error("No songs found. Check the link is a public playlist.");
  const header = findKey(first, "musicResponsiveHeaderRenderer");
  const title = str(dig(header, "title", "runs", "0", "text"));
  return { title: title || "Untitled playlist", tracks, cover: thumb(dig(header, "thumbnail"), 400) };
}

// The official API won't list songs of playlists you don't own (Feb 2026), so read the public embed widget.
// ponytail: embed lists at most 100 songs and exposes no total; Web API + user sign-in if that matters.
const SPOTIFY_EMBED_CAP = 100;
async function fetchSpotifyPlaylist(id: string): Promise<Playlist> {
  const url = `https://open.spotify.com/embed/playlist/${id}`;
  const res = await fetch(url);
  if (!res.ok) throw new HttpError(url, res.status);
  const json = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(await res.text())?.[1];
  const entity = json ? dig(JSON.parse(json), "props", "pageProps", "state", "data", "entity") : undefined;
  const list = dig(entity, "trackList");
  if (!Array.isArray(list)) throw new Error("Couldn't read that Spotify playlist. Check that it's public.");
  const tracks = list.flatMap((t): Track[] => {
    const title = str(dig(t, "title"));
    // subtitle is "Lead, Feature" (non-breaking space); the lead artist searches best.
    const artist = str(dig(t, "subtitle")).split(/,\s/)[0] ?? "";
    return title ? [{ title, artist }] : [];
  });
  if (!tracks.length) throw new Error("No songs found. Check the link is a public playlist.");
  return {
    title: str(dig(entity, "name")) || "Untitled playlist",
    tracks,
    cover: str(dig(entity, "coverArt", "sources", "0", "url")) || undefined,
    note: list.length >= SPOTIFY_EMBED_CAP ? "Spotify only shares the first 100 songs of a playlist, so this list may be cut short." : undefined,
  };
}

// Music-video playlists often repeat a song (official + lyric video); keep distinct versions like "(Live)".
export function dedupe(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  return tracks.filter((t) => {
    const key = `${norm(songTitle(t))}|${norm(t.artist)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function fetchPlaylist({ source, id }: { source: Source; id: string }): Promise<Playlist> {
  const p = source === "spotify" ? await fetchSpotifyPlaylist(id) : await fetchYouTubePlaylist(id);
  const tracks = dedupe(p.tracks);
  const dupes = p.tracks.length - tracks.length;
  const note = [p.note, dupes ? `Skipped ${dupes} duplicate${dupes === 1 ? "" : "s"}.` : ""].filter(Boolean).join(" ");
  return { ...p, tracks, note: note || undefined };
}

function toSong(r: unknown): Song[] {
  const name = dig(r, "trackName"), artist = dig(r, "artistName"), url = dig(r, "trackViewUrl");
  if (dig(r, "kind") !== "song" || typeof name !== "string" || typeof artist !== "string" || typeof url !== "string") return [];
  return [{
    name,
    artist,
    url: url.replace(/&uo=\d+$/, ""),
    album: str(dig(r, "collectionName")) || undefined,
    year: str(dig(r, "releaseDate")).slice(0, 4) || undefined,
    // artworkUrl100 sizes are set in the path; 160px covers 2x displays at 80px.
    art: str(dig(r, "artworkUrl100")).replace(/\/100x100bb\./, "/160x160bb.") || undefined,
  }];
}

// iTunes allows ~20 req/min and bursting past it gets the IP blocked for minutes,
// so every search (across all requests) waits for a global slot instead of retrying after the fact.
// Measured: 3s gap → ~40% 403s, 4.5s gap → 24/24 OK.
export const GAP_MS = 4500;
let nextSlot = 0;
async function waitForSlot(): Promise<void> {
  const now = Date.now();
  const wait = nextSlot - now;
  nextSlot = Math.max(now, nextSlot) + GAP_MS;
  if (wait > 0) await sleep(wait);
}

// ponytail: unbounded in-memory cache, fine for a local single-user server.
const cache = new Map<string, Song[]>();

// entity=song currently returns zero results from iTunes, so search media=music and filter by kind.
async function searchApple(term: string, country: string): Promise<Song[]> {
  const url = `https://itunes.apple.com/search?${new URLSearchParams({ term, media: "music", limit: "10", country })}`;
  const cached = cache.get(url);
  if (cached) return cached;
  // 403s arrive intermittently even when paced, so retry soon and push the shared slot back for everyone.
  for (let attempt = 0; ; attempt++) {
    await waitForSlot();
    const res = await fetch(url);
    if ((res.status === 403 || res.status === 429) && attempt < 5) {
      nextSlot = Math.max(nextSlot, Date.now() + 2 ** attempt * 4000);
      continue;
    }
    if (!res.ok) throw new HttpError(url, res.status);
    const results = dig(await res.json(), "results");
    const songs = Array.isArray(results) ? results.flatMap(toSong) : [];
    cache.set(url, songs);
    return songs;
  }
}

// Drops "(feat. X)", "[Live]", " - Remastered 2011" etc. Run after songTitle so "Artist - Song" is already split.
const stripExtras = (s: string): string =>
  s.replace(/\(.*?\)|\[.*?\]/g, "").replace(/\s(feat|ft)\.?\s.*$/i, "").replace(/\s-\s.*$/, "");
const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// ponytail: string-equality scoring, no fuzzy matching; "Artist - Song (Official Video)" style titles land as "?".
export function pickBest(track: Track, songs: Song[]): { song: Song; sure: boolean } | null {
  const title = norm(stripExtras(track.title)), full = norm(track.title), artist = norm(track.artist);
  const score = (s: Song): number => {
    const a = norm(s.artist);
    return (
      (norm(stripExtras(s.name)) === title ? 2 : 0) +
      (norm(s.name) === full ? 1 : 0) +
      (artist && (a.includes(artist) || artist.includes(a)) ? 2 : 0)
    );
  };
  let best: { song: Song; score: number } | null = null;
  for (const song of songs) {
    const s = score(song);
    if (!best || s > best.score) best = { song, score: s };
  }
  return best && best.score >= 2 ? { song: best.song, sure: best.score >= 4 } : null;
}

export const isCountry = (c: string): boolean => /^[a-z]{2}$/.test(c);

// Music videos (not YT Music "songs") are titled "Artist - Song (Official Video)".
export function songTitle({ title, artist }: Track): string {
  const [left, ...rest] = title.split(" - ");
  return rest.length && left && artist && norm(left) === norm(artist) ? rest.join(" - ") : title;
}

export async function convert(original: Track, country: string): Promise<Result> {
  const track = { ...original, title: songTitle(original) };
  const term = `${stripExtras(track.title)} ${track.artist}`.trim();
  const fallback: Result = { ...original, status: "search", url: `https://music.apple.com/${country}/search?term=${encodeURIComponent(term)}` };
  let songs: Song[];
  try {
    songs = await searchApple(term, country);
  } catch (err) {
    // A search link still lets the user add the song; one throttled lookup shouldn't end a 150-song run.
    if (!(err instanceof HttpError)) throw err;
    console.error(`${err.message} — falling back to search link for "${term}"`);
    return fallback;
  }
  const hit = pickBest(track, songs);
  if (!hit) return fallback;
  return { ...original, status: hit.sure ? "match" : "check", url: hit.song.url, match: hit.song };
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { country: { type: "string", default: "us" } },
  });
  const [input] = positionals;
  if (!input || !isCountry(values.country)) {
    console.error("usage: node index.ts <youtube-or-spotify-playlist-url> [--country in]");
    process.exit(1);
  }
  const { title, tracks, note } = await fetchPlaylist(parsePlaylist(input));
  console.log(`${title}: ${tracks.length} songs  (✓ match  ? check it  ✗ not found, search link)\n`);
  if (note) console.log(`note: ${note}\n`);
  const mark = { match: "✓", check: "?", search: "✗" } as const;
  for (const [i, t] of tracks.entries()) {
    const r = await convert(t, values.country);
    console.log(`${mark[r.status]} ${i + 1}. ${t.title} — ${t.artist}\n   ${r.url}`);
  }
}

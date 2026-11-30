import { HttpError, dig, isObj, norm, songTitle, str, type Obj, type Track } from "./match.ts";

export type Source = "youtube" | "spotify";
export type Playlist = { title: string; tracks: Track[]; note?: string; cover?: string };

// A problem with the link or playlist the user can fix, as opposed to YouTube/Spotify failing.
export class PlaylistError extends Error {}

const YT_BROWSE = "https://music.youtube.com/youtubei/v1/browse?prettyPrint=false";
// Unauthenticated web client; bump the version if YouTube starts rejecting it.
const YT_CONTEXT = { client: { clientName: "WEB_REMIX", clientVersion: "1.20241111.01.00", hl: "en" } };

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
  if (!id || /\s/.test(id)) throw new PlaylistError("That isn't a YouTube or Spotify playlist link.");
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
  if (!tracks.length) throw new PlaylistError("No songs found. Check the link is a public playlist.");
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
  if (!Array.isArray(list)) throw new PlaylistError("Couldn't read that Spotify playlist. Check that it's public.");
  const tracks = list.flatMap((t): Track[] => {
    const title = str(dig(t, "title"));
    // subtitle is "Lead, Feature" (non-breaking space); the lead artist searches best.
    const artist = str(dig(t, "subtitle")).split(/,\s/)[0] ?? "";
    return title ? [{ title, artist }] : [];
  });
  if (!tracks.length) throw new PlaylistError("No songs found. Check the link is a public playlist.");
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

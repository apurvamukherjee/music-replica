// Runs in the browser as well as Node (each visitor matches against Apple from their own IP and rate limit),
// so nothing Node-only may be imported here. Compiled to public/match.js by `npm run build`.

export type Track = { title: string; artist: string; art?: string };
// preview is "" when Apple has none; absent only in matches saved before previews existed.
export type Song = { name: string; artist: string; url: string; album?: string; year?: string; art?: string; preview?: string };
export type Status = "match" | "check" | "search";
// `error` marks a search-link fallback caused by Apple refusing, not a real miss, so callers shouldn't cache it.
export type Result = Track & { status: Status; url: string; match?: Song; error?: string };
export type Obj = Record<string, unknown>;

export class HttpError extends Error {
  status: number;
  constructor(url: string, status: number) {
    super(`HTTP ${status} from ${url}`);
    this.status = status;
  }
}

export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null;
export const dig = (o: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>((cur, k) => (isObj(cur) ? cur[k] : undefined), o);
export const str = (v: unknown): string => (typeof v === "string" ? v : "");

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
  });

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
    preview: str(dig(r, "previewUrl")),
  }];
}

// iTunes allows ~20 req/min and bursting past it gets the IP blocked for minutes,
// so every search waits for a shared slot instead of retrying after the fact.
// Measured: 3s gap → ~40% 403s, 4.5s gap → 24/24 OK.
export const GAP_MS = 4500;
let nextSlot = 0;
async function waitForSlot(signal?: AbortSignal): Promise<void> {
  const now = Date.now();
  const wait = nextSlot - now;
  nextSlot = Math.max(now, nextSlot) + GAP_MS;
  if (wait > 0) await sleep(wait, signal);
}

// ponytail: unbounded in-memory cache, fine for one user per process/tab.
const cache = new Map<string, Song[]>();

// entity=song currently returns zero results from iTunes, so search media=music and filter by kind.
async function searchApple(term: string, country: string, signal?: AbortSignal): Promise<Song[]> {
  const url = `https://itunes.apple.com/search?${new URLSearchParams({ term, media: "music", limit: "10", country })}`;
  const cached = cache.get(url);
  if (cached) return cached;
  for (let attempt = 0; ; attempt++) {
    await waitForSlot(signal);
    // A throttled 403 can arrive without CORS headers, which browsers report as a TypeError, so retry those too.
    const res = await fetch(url, { signal }).catch((err: unknown) => {
      if (err instanceof TypeError) return null;
      throw err;
    });
    // 403s arrive intermittently even when paced, so retry soon and push the shared slot back.
    if ((!res || res.status === 403 || res.status === 429) && attempt < 5) {
      nextSlot = Math.max(nextSlot, Date.now() + 2 ** attempt * 4000);
      continue;
    }
    if (!res?.ok) throw new HttpError(url, res?.status ?? 0);
    const results = dig(await res.json(), "results");
    const songs = Array.isArray(results) ? results.flatMap(toSong) : [];
    cache.set(url, songs);
    return songs;
  }
}

// Drops "(feat. X)", "[Live]", " - Remastered 2011" etc. Run after songTitle so "Artist - Song" is already split.
const stripExtras = (s: string): string =>
  s.replace(/\(.*?\)|\[.*?\]/g, "").replace(/\s(feat|ft)\.?\s.*$/i, "").replace(/\s-\s.*$/, "");
export const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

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

export async function convert(original: Track, country: string, signal?: AbortSignal): Promise<Result> {
  const track = { ...original, title: songTitle(original) };
  const term = `${stripExtras(track.title)} ${track.artist}`.trim();
  const fallback: Result = { ...original, status: "search", url: `https://music.apple.com/${country}/search?term=${encodeURIComponent(term)}` };
  let songs: Song[];
  try {
    songs = await searchApple(term, country, signal);
  } catch (err) {
    // A search link still lets the user add the song; one throttled lookup shouldn't end a 150-song run.
    if (!(err instanceof HttpError)) throw err;
    console.error(`${err.message} — falling back to search link for "${term}"`);
    return { ...fallback, error: err.message };
  }
  const hit = pickBest(track, songs);
  if (!hit) return fallback;
  return { ...original, status: hit.sure ? "match" : "check", url: hit.song.url, match: hit.song };
}

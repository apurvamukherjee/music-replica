import { parseArgs } from "node:util";
import { convert, isCountry } from "./match.ts";
import { fetchPlaylist, parsePlaylist } from "./playlist.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { country: { type: "string", default: "us" } },
});
const [input] = positionals;
if (!input || !isCountry(values.country)) {
  console.error("usage: node cli.ts <youtube-or-spotify-playlist-url> [--country in]");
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

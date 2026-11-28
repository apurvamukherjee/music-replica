# music-replica

Turn a public YouTube or Spotify playlist into a list of Apple Music links, one per song. No sign-in anywhere: open each link and add the song to your library yourself.

Works with:

- YouTube and YouTube Music playlists (`youtube.com/playlist?list=…`, `watch?v=…&list=…`, `youtu.be/…?list=…`, `music.youtube.com/playlist?list=…`)
- Spotify playlists (`open.spotify.com/playlist/…`, `spotify:playlist:…`)

## Setup

Requires Node.js 24.2 or newer (developed on 26). Node runs the TypeScript files directly, so there's no build step.

```sh
git clone https://github.com/apurvamukherjee/music-replica.git
cd music-replica
npm install   # dev tools only (typecheck); the app has no runtime dependencies
```

## Usage

### Web app

```sh
npm start
```

Open http://localhost:4170, paste a playlist link, pick your Apple Music country and press **Convert**. The playlist's songs are listed on the left straight away; the Apple Music match (artwork, album, year) fills in on the right as each one is found.

The square between the two columns shows each song's status:

| Square | Meaning |
| --- | --- |
| Green | Title and artist both matched. |
| Amber, marked "Check" | Best guess. Make sure it's the right song before adding. |
| Red outline | Nothing matched. The **Search** button opens an Apple Music search instead. |

Keyboard:

| Key | Action |
| --- | --- |
| ↵ | Open the highlighted song in Apple Music, mark it added, move to the next |
| J / K or ↓ / ↑ | Move |
| X | Toggle added |

**Open next** does the same as ↵ for the next song you haven't added. Your added songs are saved in the browser for each playlist, so you can close the tab and pick up later. Use **To add** to see what's left and **To review** to check uncertain matches.

To use a different port: `PORT=8080 npm start`.

### Command line

```sh
npm run cli -- "https://music.youtube.com/playlist?list=…" --country gb
```

Prints each song with ✓ (match), ? (check) or ✗ (search link) and its Apple Music link.

## Limits

- **Speed:** matching takes about 5 seconds per song (a 100-song playlist takes about 8 minutes). Apple's free search API blocks faster requests.
- **Spotify:** only the first 100 songs of a playlist are read. Spotify's official API no longer lists songs from playlists you don't own, so the app reads Spotify's public embed page. It's unofficial and could break if Spotify changes it.
- **Public playlists only.** Private and unlisted playlists can't be read without signing in.
- **Matching** compares titles and artists as text. Versions (live, remix, "TINI Version") can match the original recording, so check anything that matters.
- Exact duplicate songs in a playlist are skipped.

## Development

```sh
npm test            # unit tests (node:test)
npm run typecheck   # tsc, strict
```

| File | What it holds |
| --- | --- |
| `index.ts` | Playlist readers, Apple Music search and matching, CLI |
| `server.ts` | Local HTTP server; streams results to the page as NDJSON |
| `index.html` | The whole web UI, no framework |
| `index.test.ts` | Tests for link parsing, matching and dedupe |

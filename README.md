<div align="center">

<img src="docs/screenshots/demo.gif" alt="Replica matching a playlist: each song shows equalizer bars while it's searched, then its Apple Music match fades in" width="760">

# Replica

**Bring your YouTube or Spotify playlist to Apple Music.**
Paste a link, watch every song get matched, then add each one with a click. No sign-in anywhere.

[**Open the live app →**](https://music-replica.vercel.app)

![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Runtime dependencies](https://img.shields.io/badge/runtime_dependencies-0-30d158)
![Node](https://img.shields.io/badge/node-%E2%89%A524.2-5fa04e?logo=node.js&logoColor=white)
![Hosted on Vercel](https://img.shields.io/badge/hosted_on-Vercel-000?logo=vercel)

</div>

<p align="center">
  <img src="docs/screenshots/landing.png" alt="Landing page with the link field, a live demo of matching, and a how-it-works section" width="49%">
  <img src="docs/screenshots/app.png" alt="A 52-song playlist mid-match: source songs on the left, Apple Music matches with artwork on the right, mini player at the bottom" width="49%">
</p>

<p align="center">
  <img src="docs/screenshots/landing-light.png" alt="The landing page in light mode" width="49%">
  <img src="docs/screenshots/app-light.png" alt="The song list in light mode" width="49%">
</p>

<p align="center">
  <img src="docs/screenshots/phone.png" alt="The landing page and the song list on a phone" width="520">
</p>

## Highlights

- **No accounts.** Reads public playlists and searches Apple's free catalog. Nothing to connect, nothing stored on a server.
- **Matching runs in your browser.** The server reads the playlist once; your browser does the Apple Music searches, so every visitor gets their own rate limit.
- **Honest matches.** Each song is marked as matched, worth checking, or not found (with a ready-made Apple Music search).
- **Built to get through a long list.** A mini player and keyboard shortcuts open each song, mark it added and move on. Progress and matches are saved, so reopening a playlist is instant.
- **Feels like Apple Music.** Artwork-tinted ambient background that follows the selected song, now-playing bars on the song being matched, a scrubber with a live countdown.
- **Preview before you add.** Play any match's 30-second Apple Music preview right in the list or from the mini player, so you know it's the right recording.
- **Light and dark.** Follows your system setting, or pick one with the toolbar button; the choice is remembered.
- **Works on any screen**, from a 360px phone to a 4K monitor, and respects reduced motion.
- **Zero runtime dependencies.** Strict TypeScript, Node's built-in test runner, one HTML file for the UI.

Works with YouTube and YouTube Music playlists (`youtube.com/playlist?list=…`, `watch?v=…&list=…`, `youtu.be/…?list=…`, `music.youtube.com/playlist?list=…`) and Spotify playlists (`open.spotify.com/playlist/…`, `spotify:playlist:…`).

## How it works

```mermaid
flowchart LR
  A[Playlist link] --> B["/api/playlist<br/>(Vercel function)"]
  B -->|reads| C[YouTube Music / Spotify]
  B -->|songs as JSON| D[Your browser]
  D -->|one search every 4.5s| E[Apple iTunes Search]
  D -->|saved per playlist| F[(localStorage)]
```

## Setup

Requires Node.js 24.2 or newer (developed on 26). Node runs the TypeScript files directly; the only build step compiles `match.ts` to `public/match.js` for the browser, and `npm start` runs it for you.

```sh
git clone https://github.com/apurvamukherjee/music-replica.git
cd music-replica
npm install   # dev tools only (TypeScript); the app has no runtime dependencies
```

## Usage

### Web app

```sh
npm start
```

Open http://localhost:4170, paste a playlist link, pick your Apple Music country and press **Convert**. The server only reads the playlist. Your browser then searches Apple Music itself, so each visitor uses their own Apple rate limit. The playlist's songs are listed on the left straight away; the Apple Music match (artwork, album, year) fills in on the right as each one is found.

The dot between the two columns shows each song's status:

| Dot | Meaning |
| --- | --- |
| Green | Title and artist both matched. |
| Amber, marked "Check" | Best guess. Make sure it's the right song before adding. |
| Empty ring | Nothing matched. The **Search** button opens an Apple Music search instead. |

Keyboard:

| Key | Action |
| --- | --- |
| ↵ | Open the highlighted song in Apple Music, mark it added, move to the next |
| J / K or ↓ / ↑ | Move |
| X | Toggle added |
| Space / P | Play or pause the highlighted song's 30-second Apple Music preview |

**Open next** does the same as ↵ for the next song you haven't added. The mini player at the bottom has the same controls for touch screens. Matches and added songs are saved in the browser for each playlist (matches per country too), so reopening a playlist shows them instantly and only new songs are searched. Use **To add** to see what's left and **To review** to check uncertain matches.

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

## Deploy

Hosted on Vercel. Every push to `main` deploys to production, and other branches get preview URLs. To deploy by hand: `vercel deploy --prod`.

- `public/` is served as static files. `npm run build` compiles `match.ts` into it as `public/match.js`.
- `api/playlist.ts` is the only server function. It reads the playlist and returns JSON. Apple Music matching runs in each visitor's browser, so every visitor gets their own Apple rate limit.
- `vercel.json` sets the framework preset to Other, so Vercel doesn't try to run `dev.ts` as a server.

## Development

```sh
npm test            # unit tests (node:test)
npm run typecheck   # tsc, strict (Node code, plus match.ts against browser types)
npm run build       # match.ts → public/match.js
```

| File | What it holds |
| --- | --- |
| `match.ts` | Apple Music search, pacing and matching. Runs in the browser and Node, so no Node-only imports |
| `playlist.ts` | YouTube and Spotify playlist readers (server only) |
| `api/playlist.ts` | `GET /api/playlist?url=…` → playlist JSON. A Vercel function, also used by `dev.ts` |
| `dev.ts` | Local server: `public/` plus the API, standing in for Vercel |
| `public/index.html` | The whole web UI and landing page, no framework |
| `cli.ts` | Command-line version |
| `index.test.ts` | Tests for link parsing, matching, dedupe and the API |
| `docs/screenshots/` | README images and the demo GIF |

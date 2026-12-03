<div align="center">

<img src="docs/screenshots/demo.gif" alt="Replica matching a playlist: equalizer bars play while each song is searched, then its Apple Music match fades in" width="760">

# Replica

### Bring your YouTube or Spotify playlist to Apple Music.

Paste a link. Watch every song get matched. Preview it, then add it with one click.<br>
No accounts, no API keys, no sign-in anywhere.

<br>

[**▶ Open the live app**](https://music-replica.vercel.app)

<br>

![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Runtime dependencies](https://img.shields.io/badge/runtime_dependencies-0-30d158)
![Frameworks](https://img.shields.io/badge/frameworks-none-fa2d48)
![Node](https://img.shields.io/badge/node-%E2%89%A524.2-5fa04e?logo=node.js&logoColor=white)
![Hosted on Vercel](https://img.shields.io/badge/hosted_on-Vercel-000?logo=vercel)

</div>

<br>

<p align="center">
  <img src="docs/screenshots/app.png" alt="A 52-song playlist mid-match in dark mode: YouTube songs on the left, Apple Music matches with artwork on the right, one preview playing, mini player at the bottom" width="100%">
</p>

<p align="center">
  <img src="docs/screenshots/landing.png" alt="Landing page in dark mode with the link field, a live demo of matching and a how-it-works section" width="49%">
  <img src="docs/screenshots/landing-light.png" alt="Landing page in light mode" width="49%">
</p>

<p align="center">
  <img src="docs/screenshots/app-light.png" alt="The song list in light mode with a preview playing" width="100%">
</p>

<p align="center">
  <img src="docs/screenshots/phone.png" alt="The landing page and the song list on a phone" width="520">
</p>

## Why it's nice

| | |
| --- | --- |
| 🔓 **Zero accounts** | Reads public playlists and Apple's free catalog search. Nothing to connect, no keys, nothing stored on a server. |
| 🧠 **Honest matching** | Every song is marked **matched**, **check this** or **not found** (with a ready-made Apple Music search), so you know exactly what to double-check. |
| 🎧 **Preview before you add** | Play any match's 30-second Apple Music preview right in the list, so you add the right recording. |
| ⚡ **Built for long lists** | A mini player and keyboard shortcuts open each song, mark it added and move on. Press ↵ over and over and you're through a 100-song playlist. |
| 💾 **Picks up where you left off** | Matches and progress are saved in your browser. Reopen a playlist and it loads instantly; only new songs are searched. |
| 🌐 **Runs in your browser** | The server reads the playlist once. Your browser does the Apple searches, so every visitor gets their own rate limit and the server stays tiny. |
| 🎨 **Feels like Apple Music** | Artwork-tinted ambient background that follows the selected song, now-playing bars on the song being matched, a scrubber with a live countdown, light and dark themes. |
| 📱 **Any screen** | From a 360px phone (notch-aware, no zoom on tap) to a 4K monitor. Respects reduced motion. |
| 🪶 **Zero runtime dependencies** | Strict TypeScript, Node's built-in test runner, one HTML file for the whole UI. `npm install` only pulls the type checker. |

## How it works

```mermaid
flowchart LR
  A[Playlist link] --> B["/api/playlist<br/>(Vercel function)"]
  B -->|reads| C[YouTube Music / Spotify]
  B -->|songs as JSON| D[Your browser]
  D -->|one search every 4.5s| E[Apple iTunes Search]
  E -->|matches + 30s previews| D
  D -->|matches + progress| F[(localStorage)]
```

1. **Read.** `/api/playlist` pulls the playlist from YouTube Music's web API (every page of it) or Spotify's public embed page. It cleans titles (`Artist - Song (Official Video)` becomes `Song`), keeps the lead artist and skips duplicates.
2. **Match.** Your browser searches Apple's iTunes catalog for each song and scores title and artist matches, ignoring noise like `(feat. …)`, `[Live]` and `- Remastered 2015`.
3. **Pace.** Apple allows about 20 searches a minute. Replica spaces requests 4.5s apart (measured: at 3s about 40% were rejected, at 4.5s none were) and backs off and retries if Apple still says no.
4. **Add.** Open each match in Apple Music and add it to your library. Replica remembers what you've added.

Works with YouTube and YouTube Music playlists (`youtube.com/playlist?list=…`, `watch?v=…&list=…`, `youtu.be/…?list=…`, `music.youtube.com/playlist?list=…`) and Spotify playlists (`open.spotify.com/playlist/…`, `spotify:playlist:…`).

## Using it

Open [music-replica.vercel.app](https://music-replica.vercel.app), paste a playlist link, pick your Apple Music country and press **Convert**.

The dot between the two columns shows each song's status:

| Dot | Meaning |
| --- | --- |
| 🟢 Green | Title and artist both matched. |
| 🟠 Amber, marked "Check" | Best guess. Preview it before adding. |
| ⚪ Empty ring | Nothing matched. **Search** opens an Apple Music search instead. |

| Key | Action |
| --- | --- |
| ↵ | Open the highlighted song in Apple Music, mark it added, move to the next |
| J / K or ↓ / ↑ | Move |
| Space / P | Play or pause the highlighted song's preview |
| X | Toggle added |

**Open next** jumps to the next song you haven't added. The mini player has the same controls for touch screens. **To review** shows the uncertain matches and **To add** shows what's left. The sun/moon button switches theme; until you pick one, it follows your system.

## Run it yourself

Requires Node.js 24.2 or newer. Node runs the TypeScript directly. The only build step compiles `match.ts` to `public/match.js` for the browser, and `npm start` does it for you.

```sh
git clone https://github.com/apurvamukherjee/music-replica.git
cd music-replica
npm install        # dev tools only (TypeScript); no runtime dependencies
npm start          # http://localhost:4170  (PORT=8080 npm start for another port)
```

Prefer the terminal?

```sh
npm run cli -- "https://music.youtube.com/playlist?list=…" --country gb
```

It prints each song with ✓ (match), ? (check) or ✗ (search link) and its Apple Music link.

## Deploy

Hosted on Vercel. Every push to `main` deploys to production, and other branches get preview URLs. To deploy by hand: `vercel deploy --prod`.

- `public/` is served as static files. `npm run build` compiles `match.ts` into it as `public/match.js`.
- `api/playlist.ts` is the only server function. It reads the playlist and returns JSON.
- `vercel.json` sets the framework preset to Other, so Vercel doesn't try to run `dev.ts` as a server.

## Development

```sh
npm test            # unit tests (node:test)
npm run typecheck   # tsc, strict (Node code, plus match.ts against browser types)
npm run build       # match.ts → public/match.js
```

| File | What it holds |
| --- | --- |
| `match.ts` | Apple Music search, pacing, scoring and previews. Runs in the browser and Node, so no Node-only imports |
| `playlist.ts` | YouTube and Spotify playlist readers (server only) |
| `api/playlist.ts` | `GET /api/playlist?url=…` → playlist JSON. A Vercel function, also used by `dev.ts` |
| `dev.ts` | Local server: `public/` plus the API, standing in for Vercel |
| `public/index.html` | The whole web UI and landing page, no framework |
| `cli.ts` | Command-line version |
| `index.test.ts` | Tests for link parsing, matching, dedupe and the API |
| `docs/screenshots/` | README images and the demo GIF |

## Limits

- **Speed:** about 4.5 seconds per song, so a 100-song playlist takes about 8 minutes. That's Apple's free search limit. Reopening a playlist is instant.
- **Spotify:** only the first 100 songs are read. Spotify's official API no longer lists songs from playlists you don't own, so Replica reads the public embed page. It's unofficial and could break.
- **Public playlists only.** Private and unlisted playlists need a sign-in.
- **Matching is text-based.** Special versions (live, remix, "TINI Version") can match the original recording. That's what the Check flag and previews are for.
- Exact duplicate songs in a playlist are skipped.

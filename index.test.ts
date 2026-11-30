import { test } from "node:test";
import assert from "node:assert/strict";
import { pickBest, songTitle, type Song } from "./match.ts";
import { dedupe, parsePlaylist } from "./playlist.ts";
import { GET } from "./api/playlist.ts";

const song = (name: string, artist: string): Song => ({ name, artist, url: `${name}|${artist}` });

test("prefers exact title over remix", () => {
  const songs = [song("Blinding Lights (Remix)", "The Weeknd & ROSALÍA"), song("Blinding Lights", "The Weeknd")];
  assert.equal(pickBest({ title: "Blinding Lights", artist: "The Weeknd" }, songs)?.song.name, "Blinding Lights");
});

test("ignores feat/parens when comparing titles", () => {
  const hit = pickBest({ title: "Stay (feat. Justin Bieber)", artist: "The Kid LAROI" }, [song("STAY", "The Kid LAROI & Justin Bieber")]);
  assert.equal(hit?.sure, true);
});

test("title-only match is unsure, nothing matching is null", () => {
  assert.equal(pickBest({ title: "Hello", artist: "Adele" }, [song("Hello", "Lionel Richie")])?.sure, false);
  assert.equal(pickBest({ title: "Hello", artist: "Adele" }, [song("Goodbye", "Someone")]), null);
});

test("songTitle strips a leading artist from music-video titles only", () => {
  assert.equal(songTitle({ title: "Yung Gravy - BAEWATCH (Official Music Video)", artist: "Yung Gravy" }), "BAEWATCH (Official Music Video)");
  assert.equal(songTitle({ title: "Let It Be - Remastered 2009", artist: "The Beatles" }), "Let It Be - Remastered 2009");
});

test("remaster suffixes don't block a match", () => {
  const hit = pickBest({ title: "Mr. Brightside - Remastered 2015", artist: "The Killers" }, [song("Mr. Brightside", "The Killers")]);
  assert.equal(hit?.sure, true);
});

test("dedupe drops repeats but keeps distinct versions", () => {
  const t = (title: string) => ({ title, artist: "Coldplay" });
  const out = dedupe([t("ALL MY LOVE"), t("All My Love"), t("Coldplay - ALL MY LOVE"), t("WE PRAY"), t("WE PRAY (TINI Version)")]);
  assert.deepEqual(out.map((x) => x.title), ["ALL MY LOVE", "WE PRAY", "WE PRAY (TINI Version)"]);
});

test("parsePlaylist recognises YouTube and Spotify links", () => {
  assert.deepEqual(parsePlaylist("https://music.youtube.com/playlist?list=PLabc&si=x"), { source: "youtube", id: "PLabc" });
  assert.deepEqual(parsePlaylist("https://www.youtube.com/watch?v=abc&list=PLabc&index=2"), { source: "youtube", id: "PLabc" });
  assert.deepEqual(parsePlaylist("https://youtu.be/abc?list=PLabc"), { source: "youtube", id: "PLabc" });
  assert.deepEqual(parsePlaylist("PLabc"), { source: "youtube", id: "PLabc" });
  assert.deepEqual(parsePlaylist("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc"), { source: "spotify", id: "37i9dQZF1DXcBWIGoYBM5M" });
  assert.deepEqual(parsePlaylist("https://open.spotify.com/intl-de/playlist/37i9dQ"), { source: "spotify", id: "37i9dQ" });
  assert.deepEqual(parsePlaylist("spotify:playlist:37i9dQ"), { source: "spotify", id: "37i9dQ" });
  assert.throws(() => parsePlaylist("https://music.youtube.com/watch?v=x"));
});

test("api rejects a bad link with a readable error", async () => {
  const res = await GET(new Request("http://localhost/api/playlist?url=not%20a%20link"));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "That isn't a YouTube or Spotify playlist link." });
});

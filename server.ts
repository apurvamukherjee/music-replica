import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { GAP_MS, convert, fetchPlaylist, isCountry, parsePlaylist } from "./index.ts";

const PORT = Number(process.env.PORT ?? 4170);
const page = new URL("./index.html", import.meta.url);

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");

  if (url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(await readFile(page));
    return;
  }
  if (url.pathname !== "/api/convert") {
    res.writeHead(404).end();
    return;
  }

  let closed = false;
  // Stop searching when the tab goes away so abandoned runs don't eat the iTunes rate budget.
  res.on("close", () => { closed = true; });
  res.writeHead(200, { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" });
  const send = (msg: object): void => { res.write(`${JSON.stringify(msg)}\n`); };

  try {
    const country = url.searchParams.get("country") ?? "us";
    if (!isCountry(country)) throw new Error(`Unknown country code "${country}".`);
    const ref = parsePlaylist(url.searchParams.get("url") ?? "");
    const { title, tracks, note, cover } = await fetchPlaylist(ref);
    send({
      type: "meta", id: `${ref.source}:${ref.id}`, source: ref.source, title, cover, note,
      total: tracks.length, tracks, secondsPerSong: GAP_MS / 1000,
    });
    for (const [i, t] of tracks.entries()) {
      if (closed) return;
      send({ type: "track", i, ...(await convert(t, country)) });
    }
    send({ type: "done" });
  } catch (err) {
    console.error(err);
    send({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
  res.end();
}).listen(PORT, "127.0.0.1", () => console.log(`http://localhost:${PORT}`));

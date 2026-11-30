import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { GET } from "./api/playlist.ts";

// Local stand-in for Vercel: serves public/ and the same /api/playlist function.
const PORT = Number(process.env.PORT ?? 4170);
const STATIC: Record<string, [file: string, type: string]> = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/match.js": ["match.js", "text/javascript; charset=utf-8"],
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  if (url.pathname === "/api/playlist") {
    const r = await GET(new Request(url));
    res.writeHead(r.status, { "Content-Type": r.headers.get("content-type") ?? "application/json" }).end(await r.text());
    return;
  }
  const hit = STATIC[url.pathname];
  if (!hit) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "Content-Type": hit[1] }).end(await readFile(new URL(`./public/${hit[0]}`, import.meta.url)));
}).listen(PORT, "127.0.0.1", () => console.log(`http://localhost:${PORT}`));

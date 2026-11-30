import { PlaylistError, fetchPlaylist, parsePlaylist } from "../playlist.ts";

// GET /api/playlist?url=<playlist link> → { id, source, title, cover?, note?, tracks }. Matching happens in the browser.
export async function GET(request: Request): Promise<Response> {
  try {
    const ref = parsePlaylist(new URL(request.url).searchParams.get("url") ?? "");
    return Response.json({ id: `${ref.source}:${ref.id}`, source: ref.source, ...(await fetchPlaylist(ref)) });
  } catch (err) {
    if (err instanceof PlaylistError) return Response.json({ error: err.message }, { status: 400 });
    console.error(err);
    return Response.json({ error: "Couldn't read that playlist right now. Try again in a minute." }, { status: 502 });
  }
}

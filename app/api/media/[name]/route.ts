import { mimeFromName, readMedia } from "@/generation/media-store"

/** Serves files saved on this computer, with Range support so video can seek. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ name: string }> }
): Promise<Response> {
  const { name } = await params
  const file = await readMedia(name)
  if (!file) return new Response("Not found", { status: 404 })
  const headers: Record<string, string> = {
    "Content-Type": mimeFromName(name),
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  }
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") ?? "")
  if (!range)
    return new Response(new Uint8Array(file), {
      headers: { ...headers, "Content-Length": String(file.length) },
    })
  const start = Number(range[1])
  const end = Math.min(range[2] ? Number(range[2]) : file.length - 1, file.length - 1)
  if (start > end)
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${file.length}` },
    })
  return new Response(new Uint8Array(file.subarray(start, end + 1)), {
    status: 206,
    headers: {
      ...headers,
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${file.length}`,
    },
  })
}

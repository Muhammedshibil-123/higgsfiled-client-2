import { parseUploadTicket, requireUploadContentType } from "./upload-contract"

export async function uploadMedia(file: File): Promise<{ url: string }> {
  const contentType = requireUploadContentType(file.type)
  const res = await fetch("/api/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contentType }),
  })
  let payload: unknown
  try {
    payload = await res.json()
  } catch {
    throw new Error(
      `Could not prepare reference upload (${res.status}). Try again.`
    )
  }
  if (
    res.status === 409 &&
    payload &&
    typeof payload === "object" &&
    "fallback" in payload &&
    (payload.fallback === "vivix" || payload.fallback === "local")
  )
    return uploadThroughServer(file, payload.fallback)
  if (!res.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload
        ? payload.error
        : null
    throw new Error(
      typeof message === "string"
        ? message
        : `Could not prepare reference upload (${res.status}). Try again.`
    )
  }
  const ticket = parseUploadTicket(payload, contentType)
  // The storage request must not carry the platform key or browser cookies.
  const uploaded = await fetch(ticket.upload_url, {
    method: "PUT",
    headers: ticket.upload_headers,
    body: file,
    credentials: "omit",
  })
  if (!uploaded.ok)
    throw new Error(
      `Reference upload failed (${uploaded.status}). Try uploading the file again.`
    )
  return { url: ticket.public_url }
}

/** No Higgsfield key: the server forwards the file to Vivix storage, or keeps
    it on this computer for Google. */
async function uploadThroughServer(
  file: File,
  target: "vivix" | "local"
): Promise<{ url: string }> {
  const form = new FormData()
  form.append("file", file, file.name)
  const res = await fetch(`/api/upload/${target}`, { method: "POST", body: form })
  const payload = (await res.json().catch(() => null)) as {
    url?: unknown
    error?: unknown
  } | null
  if (!res.ok || typeof payload?.url !== "string")
    throw new Error(
      typeof payload?.error === "string"
        ? payload.error
        : `Upload failed (${res.status}). Try again.`
    )
  return { url: payload.url }
}

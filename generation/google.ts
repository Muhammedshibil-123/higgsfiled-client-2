/**
 * Server only: Google Gemini API (AI Studio key). The Interactions call answers
 * in one long request, so it runs in the background here and the studio's poll
 * loop reads its progress, like every other provider. Ids start with "google:".
 */
import { MEDIA_ROUTE, mimeFromName, readMedia, saveMedia } from "./media-store"
import type { GenerationStatus, QueuedGeneration } from "./platform"

export const GOOGLE_PREFIX = "google:"
const BASE = "https://generativelanguage.googleapis.com/v1beta"

export function isGoogleRequest(requestId: string): boolean {
  return requestId.startsWith(GOOGLE_PREFIX)
}

/** Kept on globalThis so a dev-server reload does not forget running jobs. */
const jobs = ((
  globalThis as { __googleJobs?: Map<string, GenerationStatus> }
).__googleJobs ??= new Map<string, GenerationStatus>())

export type GoogleJob = {
  prompt: string
  /** Reference or frame images, in the order the model should read them. */
  images: string[]
  responseFormat: { type: "image" | "video" } & Record<string, string>
}

export function submitGoogle(
  apiKey: string,
  model: string,
  job: GoogleJob
): QueuedGeneration {
  const id = crypto.randomUUID()
  const requestId = `${GOOGLE_PREFIX}${id}`
  jobs.set(requestId, { status: "in_progress", requestId })
  void run(apiKey, model, job, id)
    .then((url) => {
      jobs.set(requestId, {
        status: "completed",
        requestId,
        ...(job.responseFormat.type === "video"
          ? { video: { url } }
          : { images: [{ url }] }),
      })
    })
    .catch((caught: unknown) => {
      jobs.set(requestId, {
        status: "failed",
        requestId,
        error: caught instanceof Error ? caught.message : String(caught),
      })
    })
  return { status: "queued", requestId, statusUrl: "", cancelUrl: "" }
}

export function googleStatus(requestId: string): GenerationStatus {
  return (
    jobs.get(requestId) ?? {
      status: "failed",
      requestId,
      error: "The server restarted while this Google job was running.",
    }
  )
}

async function run(
  apiKey: string,
  model: string,
  job: GoogleJob,
  id: string
): Promise<string> {
  const headers = { "x-goog-api-key": apiKey.trim() }
  const images = await Promise.all(job.images.map(loadImage))
  const response = await fetch(`${BASE}/interactions`, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json",
      ...(job.responseFormat.type === "image"
        ? { "Api-Revision": "2026-05-20" }
        : {}),
    },
    body: JSON.stringify({
      model,
      input: images.length
        ? [...images, { type: "text", text: job.prompt }]
        : job.prompt,
      response_format: job.responseFormat,
    }),
  })
  const payload = await readJson(response)
  const block = findMedia(payload, job.responseFormat.type)
  if (!block)
    throw new Error(
      `Google returned no ${job.responseFormat.type}. The prompt may have been blocked.`
    )
  const mimeType =
    block.mime_type ??
    (job.responseFormat.type === "video" ? "video/mp4" : "image/jpeg")
  if (block.data)
    return saveMedia(id, mimeType, Buffer.from(block.data, "base64"))
  return saveMedia(id, mimeType, await downloadFile(block.uri!, headers))
}

type MediaBlock = { data?: string; uri?: string; mime_type?: string }

/** The last image/video block of the model_output steps. */
function findMedia(payload: unknown, type: string): MediaBlock | null {
  const steps = (payload as { steps?: unknown }).steps
  if (!Array.isArray(steps)) return null
  let found: MediaBlock | null = null
  for (const step of steps as { type?: string; content?: unknown }[]) {
    if (step.type !== "model_output" || !Array.isArray(step.content)) continue
    for (const block of step.content as (MediaBlock & { type?: string })[])
      if (block.type === type && (block.data || block.uri)) found = block
  }
  return found
}

/** Large videos come back as a Files API URI: wait until ready, then download. */
async function downloadFile(
  uri: string,
  headers: Record<string, string>
): Promise<Buffer> {
  const fileId = /files\/([A-Za-z0-9_-]+)/.exec(uri)?.[1]
  if (!fileId) throw new Error("Google returned an unreadable file address.")
  for (let attempt = 0; attempt < 120; attempt++) {
    const file = (await readJson(
      await fetch(`${BASE}/files/${fileId}`, { headers })
    )) as { state?: string }
    if (file.state === "FAILED") throw new Error("Google could not render it.")
    if (file.state === "ACTIVE") break
    await new Promise((resolve) => setTimeout(resolve, 5000))
  }
  const response = await fetch(`${BASE}/files/${fileId}:download?alt=media`, {
    headers,
  })
  if (!response.ok) await readJson(response)
  return Buffer.from(await response.arrayBuffer())
}

async function readJson(response: Response): Promise<unknown> {
  const payload = (await response.json().catch(() => null)) as {
    error?: { message?: string }
  } | null
  if (!response.ok || !payload)
    throw new Error(
      payload?.error?.message
        ? `Google: ${payload.error.message}`
        : `Google request failed (${response.status})`
    )
  return payload
}

/** Local uploads are read from disk; anything else must be a public https file. */
async function loadImage(url: string) {
  const local = url.indexOf(MEDIA_ROUTE)
  let bytes: Buffer | null = null
  let mimeType = ""
  if (local !== -1) {
    const name = url.slice(local + MEDIA_ROUTE.length)
    bytes = await readMedia(name)
    mimeType = mimeFromName(name)
  } else if (url.startsWith("https://")) {
    const response = await fetch(url)
    if (response.ok) {
      bytes = Buffer.from(await response.arrayBuffer())
      mimeType = response.headers.get("content-type")?.split(";")[0] ?? ""
    }
  }
  if (!bytes) throw new Error("Could not read a reference image. Add it again.")
  return {
    type: "image",
    mime_type: mimeType.startsWith("image/") ? mimeType : "image/jpeg",
    data: bytes.toString("base64"),
  }
}

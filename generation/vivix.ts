import type { GenerationStatus, QueuedGeneration } from "./platform"
import { PlatformError } from "./platform"

/** Vivix (api.vivix.ai) client. Job ids are returned with a "vivix:" prefix so
    the studio's single poll loop can tell Vivix jobs from Higgsfield ones. */
export const VIVIX_PREFIX = "vivix:"
export const VIVIX_BASE_URL = "https://api.vivix.ai"

export function isVivixRequest(requestId: string): boolean {
  return requestId.startsWith(VIVIX_PREFIX)
}

export function createVivixClient(apiKey: string, fetchImpl: typeof fetch = fetch) {
  const auth = `Bearer ${apiKey.trim()}`

  async function call(method: "GET" | "POST", path: string, body?: BodyInit, json = true) {
    const response = await fetchImpl(`${VIVIX_BASE_URL}${path}`, {
      method,
      headers: {
        Authorization: auth,
        ...(body && json ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body } : {}),
    })
    const text = await response.text()
    let payload: unknown = null
    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      payload = text
    }
    const envelope = asRecord(payload)
    const code = envelope.code
    if (!response.ok || (typeof code === "number" && code !== 0)) {
      const message =
        typeof envelope.message === "string" && envelope.message
          ? `Vivix: ${envelope.message}`
          : `Vivix request failed (${response.status})`
      throw new PlatformError(response.ok ? 400 : response.status, { detail: message })
    }
    return asRecord(envelope.data)
  }

  return {
    async submit(model: string, job: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<QueuedGeneration> {
      const data = await call("POST", "/v1/videos/jobs", JSON.stringify({ model, ...extra, jobs: [job] }))
      const first = asRecord(Array.isArray(data.results) ? data.results[0] : null)
      const jobId = typeof first.job_id === "string" ? first.job_id : ""
      if (!jobId) throw new PlatformError(502, { detail: "Vivix response missing job_id" })
      return {
        status: "queued",
        requestId: `${VIVIX_PREFIX}${jobId}`,
        statusUrl: "",
        cancelUrl: "",
      }
    },
    async status(requestId: string): Promise<GenerationStatus> {
      const jobId = requestId.slice(VIVIX_PREFIX.length)
      const data = await call("GET", `/v1/videos/jobs/${encodeURIComponent(jobId)}`)
      const raw = typeof data.status === "string" ? data.status : "unknown"
      const status =
        raw === "succeeded" ? "completed" : raw === "processing" ? "in_progress" : raw
      const videoUrl = typeof data.video_url === "string" ? data.video_url : undefined
      return {
        status,
        requestId,
        ...(status === "completed" && videoUrl ? { video: { url: videoUrl } } : {}),
        ...(data.error ? { error: data.error } : {}),
      }
    },
    async upload(file: Blob, name: string, kind: "image" | "audio" | "video"): Promise<string> {
      const form = new FormData()
      form.append("file", file, name)
      const data = await call("POST", `/v1/files/${kind}s`, form, false)
      if (typeof data.url !== "string") throw new PlatformError(502, { detail: "Vivix upload returned no url" })
      return data.url
    },
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

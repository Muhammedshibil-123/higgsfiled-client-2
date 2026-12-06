"use server"

import { cookies } from "next/headers"

import { getModel, parseSettings } from "./catalog"
import type { GenerationPlane } from "./catalog/types"
import {
  GOOGLE_KEY_COOKIE,
  MissingCredentialsError,
  MissingVivixCredentialsError,
  PLATFORM_KEY_COOKIE,
  VIVIX_KEY_COOKIE,
  PLATFORM_KEY_COOKIE_OPTIONS,
  decodeCredentials,
  encodeCredentials,
  parseCredentialInput,
} from "./credentials"
import {
  googleStatus,
  isGoogleRequest,
  submitGoogle,
  type GoogleJob,
} from "./google"
import { createPlatformClient } from "./platform"
import type { StatusResult } from "./platform"
import { toPlatform } from "./to-platform"
import { createVivixClient, isVivixRequest } from "./vivix"

export async function savePlatformCredentials(data: unknown) {
  const { apiKey } = parseCredentialInput(data)
  const jar = await cookies()
  jar.set(
    PLATFORM_KEY_COOKIE,
    encodeCredentials(apiKey),
    PLATFORM_KEY_COOKIE_OPTIONS
  )
}

export async function clearPlatformCredentials() {
  const jar = await cookies()
  jar.set(PLATFORM_KEY_COOKIE, "", {
    ...PLATFORM_KEY_COOKIE_OPTIONS,
    maxAge: 0,
  })
}

export async function saveVivixCredentials(data: unknown) {
  const { apiKey } = parseCredentialInput(data)
  const jar = await cookies()
  jar.set(VIVIX_KEY_COOKIE, encodeCredentials(apiKey), PLATFORM_KEY_COOKIE_OPTIONS)
}

export async function clearVivixCredentials() {
  const jar = await cookies()
  jar.set(VIVIX_KEY_COOKIE, "", { ...PLATFORM_KEY_COOKIE_OPTIONS, maxAge: 0 })
}

export async function saveGoogleCredentials(data: unknown) {
  const { apiKey } = parseCredentialInput(data)
  const jar = await cookies()
  jar.set(GOOGLE_KEY_COOKIE, encodeCredentials(apiKey), PLATFORM_KEY_COOKIE_OPTIONS)
}

export async function clearGoogleCredentials() {
  const jar = await cookies()
  jar.set(GOOGLE_KEY_COOKIE, "", { ...PLATFORM_KEY_COOKIE_OPTIONS, maxAge: 0 })
}

/** True when at least one provider key is saved. */
export async function hasPlatformCredentials() {
  const status = await getKeyStatus()
  return status.higgsfield || status.vivix || status.google
}

export async function getKeyStatus() {
  return {
    higgsfield: (await readStoredCredentials()) !== null,
    vivix: (await readVivixKey()) !== null,
    google: (await readGoogleKey()) !== null,
  }
}

export async function submitGeneration(plane: GenerationPlane) {
  const model = getModel(plane.model)
  const parsed: GenerationPlane = {
    ...plane,
    settings: parseSettings(model, plane.settings),
  }
  const { path, body } = toPlatform(parsed)
  const savedHere = Object.values(parsed.media)
    .flat()
    .some((item) => item.url.startsWith("/api/media/"))
  if (savedHere && model.provider !== "google")
    throw new Error(
      "That file is saved only on this computer. Upload it again to use it with this model."
    )
  if (model.provider === "google") {
    if (process.env.VERCEL)
      throw new Error(
        "Google models run only when the studio runs on your own computer, because they save results to its disk."
      )
    const key = await readGoogleKey()
    if (!key) throw new Error("Connect your Google API key")
    return submitGoogle(key, path, body as GoogleJob)
  }
  if (model.provider === "vivix") {
    const { pe_mode, seed, ...job } = body
    return createVivixClient(await requireVivixKey()).submit(path, job, {
      ...(pe_mode ? { pe_mode } : {}),
      ...(typeof seed === "number" ? { seed } : {}),
    })
  }
  return createPlatformClient(await readCredentials()).submit(path, body)
}

/** Every request in flight, answered in one round trip. Next dispatches server
    actions one at a time per client, so a poll per run would queue ahead of the
    next submit — the fan-out belongs on this side of the call, where it is
    genuinely parallel. */
export async function getGenerationStatuses(
  data: unknown
): Promise<StatusResult[]> {
  const requestIds = parseRequestIds(data)
  const needsHf = requestIds.some(
    (id) => !isVivixRequest(id) && !isGoogleRequest(id)
  )
  const needsVivix = requestIds.some(isVivixRequest)
  const client = needsHf ? createPlatformClient(await readCredentials()) : null
  const vivix = needsVivix ? createVivixClient(await requireVivixKey()) : null
  return Promise.all(
    requestIds.map(async (requestId): Promise<StatusResult> => {
      try {
        const status = isGoogleRequest(requestId)
          ? googleStatus(requestId)
          : isVivixRequest(requestId)
            ? await vivix!.status(requestId)
            : await client!.status(requestId)
        return { requestId, status }
      } catch (caught) {
        return {
          requestId,
          error: caught instanceof Error ? caught.message : String(caught),
        }
      }
    })
  )
}

export async function cancelGeneration(data: unknown) {
  const [requestId] = parseRequestIds(data)
  if (isVivixRequest(requestId!))
    throw new Error("Vivix jobs can't be cancelled once submitted.")
  if (isGoogleRequest(requestId!))
    throw new Error("Google jobs can't be cancelled once submitted.")
  await createPlatformClient(await readCredentials()).cancel(requestId!)
}

async function readStoredCredentials() {
  const jar = await cookies()
  return decodeCredentials(jar.get(PLATFORM_KEY_COOKIE)?.value)
}

async function readVivixKey() {
  const jar = await cookies()
  return decodeCredentials(jar.get(VIVIX_KEY_COOKIE)?.value)?.apiKey ?? null
}

async function readGoogleKey() {
  const jar = await cookies()
  return decodeCredentials(jar.get(GOOGLE_KEY_COOKIE)?.value)?.apiKey ?? null
}

async function requireVivixKey() {
  const key = await readVivixKey()
  if (!key) throw new MissingVivixCredentialsError()
  return key
}

async function readCredentials() {
  const stored = await readStoredCredentials()
  if (!stored) throw new MissingCredentialsError()
  const baseUrl = process.env.HF_API_BASE_URL
  if (!baseUrl) throw new Error("Missing HF_API_BASE_URL")
  return { ...stored, baseUrl }
}

function parseRequestIds(data: unknown): string[] {
  const payload = asObject(data, "Invalid status payload")
  const requestIds = payload.requestIds
  if (!Array.isArray(requestIds) || requestIds.length === 0) {
    throw new Error("Invalid request ids")
  }
  return requestIds.map((requestId) => {
    if (typeof requestId !== "string" || !requestId)
      throw new Error("Invalid request id")
    return requestId
  })
}

function asObject(data: unknown, message: string): Record<string, unknown> {
  if (data === null || typeof data !== "object" || Array.isArray(data))
    throw new Error(message)
  return data as Record<string, unknown>
}

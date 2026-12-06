/** Server only: files kept on this computer for providers that return raw bytes (Google). */
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

export const MEDIA_ROUTE = "/api/media/"

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "video/mp4": "mp4",
}
const NAME = /^[a-z0-9-]+\.(jpg|png|webp|gif|wav|mp4)$/i

const directory = () => join(process.cwd(), ".studio-media")

export function mimeFromName(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase()
  return (
    Object.entries(EXTENSIONS).find(([, value]) => value === ext)?.[0] ??
    "application/octet-stream"
  )
}

export async function saveMedia(
  id: string,
  mimeType: string,
  bytes: Uint8Array
): Promise<string> {
  const name = `${id}.${EXTENSIONS[mimeType] ?? "jpg"}`
  if (!NAME.test(name)) throw new Error("Invalid media name.")
  await mkdir(directory(), { recursive: true })
  await writeFile(join(directory(), name), bytes)
  return `${MEDIA_ROUTE}${name}`
}

/** Null when the name is not one of ours or the file is missing. */
export async function readMedia(name: string): Promise<Buffer | null> {
  if (!NAME.test(name)) return null
  return readFile(join(directory(), name)).catch(() => null)
}

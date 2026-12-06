import { cookies } from "next/headers"
import { NextResponse } from "next/server"

import { decodeCredentials, VIVIX_KEY_COOKIE } from "@/generation/credentials"
import {
  mediaKindFromMime,
  requireUploadContentType,
} from "@/generation/upload-contract"
import { createVivixClient } from "@/generation/vivix"

/** Uploads a reference file to Vivix storage, used when only a Vivix key is saved. */
export async function POST(request: Request): Promise<NextResponse> {
  const origin = request.headers.get("origin")
  if (origin && origin !== new URL(request.url).origin)
    return failure(403, "Cross-origin upload requests are not allowed.")
  const jar = await cookies()
  const key = decodeCredentials(jar.get(VIVIX_KEY_COOKIE)?.value)?.apiKey
  if (!key) return failure(401, "Connect your Vivix API key first.")
  try {
    const form = await request.formData()
    const file = form.get("file")
    if (!(file instanceof File)) return failure(400, "No file in upload.")
    const type = requireUploadContentType(file.type)
    const url = await createVivixClient(key).upload(
      file,
      file.name || "upload",
      mediaKindFromMime(type)
    )
    return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return failure(
      502,
      error instanceof Error ? error.message : "Vivix upload failed."
    )
  }
}

function failure(status: number, error: string): NextResponse {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "no-store" } }
  )
}

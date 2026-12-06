import { cookies } from "next/headers"
import { NextResponse } from "next/server"

import { GOOGLE_KEY_COOKIE } from "@/generation/credentials"
import { saveMedia } from "@/generation/media-store"
import { requireUploadContentType } from "@/generation/upload-contract"

/** Keeps a reference file on this computer, used when only a Google key is saved. */
export async function POST(request: Request): Promise<NextResponse> {
  const origin = request.headers.get("origin")
  if (origin && origin !== new URL(request.url).origin)
    return failure(403, "Cross-origin upload requests are not allowed.")
  if (!(await cookies()).get(GOOGLE_KEY_COOKIE)?.value)
    return failure(401, "Connect your Google API key first.")
  try {
    const file = (await request.formData()).get("file")
    if (!(file instanceof File)) return failure(400, "No file in upload.")
    const type = requireUploadContentType(file.type)
    const path = await saveMedia(
      crypto.randomUUID(),
      type,
      new Uint8Array(await file.arrayBuffer())
    )
    return NextResponse.json(
      { url: path },
      { headers: { "Cache-Control": "no-store" } }
    )
  } catch (error) {
    return failure(
      400,
      error instanceof Error ? error.message : "Upload failed."
    )
  }
}

function failure(status: number, error: string): NextResponse {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "no-store" } }
  )
}

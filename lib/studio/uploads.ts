import { create } from "zustand"
import { persist } from "zustand/middleware"

import { browserStorage } from "@/generation/stores/browser-storage"
import { uploadMedia } from "@/generation/upload"
import { mediaKindFromMime } from "@/generation/upload-contract"
import type { MediaKind } from "@/generation/catalog/types"

export type AssetKind = MediaKind

/** A durable, submit-ready media reference: `src` is a public URL the platform can fetch. */
export interface AssetSelection {
  id: string
  src: string
  kind: AssetKind
  name?: string
}

export interface AssetLibraryItem extends AssetSelection {
  source: "upload" | "generation"
  createdAt: number
  /** Project folder the file was uploaded into; shown in that folder's feed. */
  projectId?: string
  /** Width / height, when known. */
  aspect?: number
  trashedAt?: number
}

type UploadsState = {
  items: AssetLibraryItem[]
  add: (item: AssetLibraryItem) => void
  remove: (ids: readonly string[]) => void
  /** Files uploads into a folder (undefined = no folder). */
  move: (ids: readonly string[], projectId: string | undefined) => void
  setTrashed: (ids: readonly string[], trashed: boolean) => void
}

function patchItems(
  items: AssetLibraryItem[],
  ids: readonly string[],
  patch: (item: AssetLibraryItem) => AssetLibraryItem
) {
  const targets = new Set(ids)
  return items.map((i) => (targets.has(i.id) ? patch(i) : i))
}

/** Remember uploaded reference URLs in this browser. */
export const useUploads = create<UploadsState>()(
  persist(
    (set) => ({
      items: [],
      add: (item) =>
        set((s) => ({
          items: [item, ...s.items.filter((i) => i.id !== item.id)].slice(
            0,
            200
          ),
        })),
      remove: (ids) =>
        set((s) => ({ items: s.items.filter((i) => !ids.includes(i.id)) })),
      move: (ids, projectId) =>
        set((s) => ({
          items: patchItems(s.items, ids, ({ projectId: _old, ...rest }) => {
            void _old
            return projectId ? { ...rest, projectId } : rest
          }),
        })),
      setTrashed: (ids, trashed) =>
        set((s) => ({
          items: patchItems(s.items, ids, ({ trashedAt: _old, ...rest }) => {
            void _old
            return trashed ? { ...rest, trashedAt: Date.now() } : rest
          }),
        })),
    }),
    { name: "hf.uploads.v1", storage: browserStorage() }
  )
)

/** Width / height of an image or video file, or undefined if it can't be read. */
function measureAspect(file: File): Promise<number | undefined> {
  if (typeof document === "undefined") return Promise.resolve(undefined)
  const url = URL.createObjectURL(file)
  const done = (value: number | undefined) => {
    URL.revokeObjectURL(url)
    return value
  }
  return new Promise((resolve) => {
    if (kindOf(file) === "video") {
      const video = document.createElement("video")
      video.preload = "metadata"
      video.onloadedmetadata = () =>
        resolve(done(video.videoWidth / video.videoHeight || undefined))
      video.onerror = () => resolve(done(undefined))
      video.src = url
    } else {
      const img = new Image()
      img.onload = () =>
        resolve(done(img.naturalWidth / img.naturalHeight || undefined))
      img.onerror = () => resolve(done(undefined))
      img.src = url
    }
  })
}

export function kindOf(file: File): AssetKind {
  return mediaKindFromMime(file.type)
}

/** Record a reference only after the Higgsfield storage upload succeeds. */
export async function uploadAsset(
  file: File,
  projectId?: string
): Promise<AssetLibraryItem> {
  const [{ url }, aspect] = await Promise.all([
    uploadMedia(file),
    measureAspect(file),
  ])
  const item: AssetLibraryItem = {
    id: url,
    src: url,
    kind: kindOf(file),
    name: file.name,
    source: "upload",
    createdAt: Date.now(),
    ...(projectId ? { projectId } : {}),
    ...(aspect ? { aspect } : {}),
  }
  useUploads.getState().add(item)
  return item
}

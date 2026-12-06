import { create } from "zustand"
import { persist } from "zustand/middleware"

import { browserStorage } from "@/generation/stores/browser-storage"

export interface Project {
  id: string
  name: string
  /** Containing folder; absent for a top-level project. */
  parentId?: string
  /** Folder colour (one of FOLDER_COLORS). */
  color?: string
  description?: string
  createdAt: number
  updatedAt: number
}

/** Swatches offered in the New folder dialog; the first is the default. */
export const FOLDER_COLORS = [
  "#d4f53c",
  "#38d4e0",
  "#d4d4d8",
  "#8b7cf6",
  "#b45cf0",
  "#f0479a",
  "#f5c542",
] as const

export type ProjectDetails = { color?: string; description?: string }

type ProjectsState = {
  projects: Project[]
  create: (name: string, parentId?: string, details?: ProjectDetails) => Project
  rename: (id: string, name: string) => void
  update: (id: string, details: ProjectDetails) => void
  /** Deletes one folder; its subfolders move up to its parent. */
  remove: (id: string) => void
  /** Moves a folder under `parentId` (undefined = top level). Refuses cycles. */
  move: (id: string, parentId: string | undefined) => boolean
  touch: (id: string) => void
}

function withParent(project: Project, parentId: string | undefined): Project {
  const { parentId: _previous, ...rest } = project
  void _previous
  const next: Project = { ...rest }
  if (parentId) next.parentId = parentId
  return next
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** `id` and every folder nested under it. */
export function descendantIds(
  projects: readonly { id: string; parentId?: string }[],
  id: string
): Set<string> {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const p of projects)
      if (p.parentId && out.has(p.parentId) && !out.has(p.id)) {
        out.add(p.id)
        grew = true
      }
  }
  return out
}

type TreeNode = { id: string; name: string; parentId?: string }

/** Depth-first rows of a folder tree, siblings by name. Children of `collapsed`
    folders are skipped. Folders whose parent is missing render at the top level. */
export function flattenTree<T extends TreeNode>(
  items: readonly T[],
  collapsed: ReadonlySet<string> = new Set(),
  compare: (a: T, b: T) => number = (a, b) => a.name.localeCompare(b.name)
): { item: T; depth: number; hasChildren: boolean }[] {
  const ids = new Set(items.map((i) => i.id))
  const children = new Map<string | undefined, T[]>()
  for (const item of items) {
    const parent =
      item.parentId && ids.has(item.parentId) ? item.parentId : undefined
    children.set(parent, [...(children.get(parent) ?? []), item])
  }
  for (const list of children.values()) list.sort(compare)
  const rows: { item: T; depth: number; hasChildren: boolean }[] = []
  const walk = (parent: string | undefined, depth: number, seen: Set<string>) => {
    for (const item of children.get(parent) ?? []) {
      if (seen.has(item.id)) continue
      const kids = children.get(item.id) ?? []
      rows.push({ item, depth, hasChildren: kids.length > 0 })
      if (!collapsed.has(item.id))
        walk(item.id, depth + 1, new Set([...seen, item.id]))
    }
  }
  walk(undefined, 0, new Set())
  return rows
}

/** Root-first chain of folders ending at `id`. */
export function folderPath(projects: Project[], id: string): Project[] {
  const byId = new Map(projects.map((p) => [p.id, p]))
  const path: Project[] = []
  let current = byId.get(id)
  while (current && !path.includes(current)) {
    path.unshift(current)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return path
}

/** Local-first projects. Swap the storage for a database when the app has accounts. */
export const useProjects = create<ProjectsState>()(
  persist(
    (set, get) => ({
      projects: [],
      create: (name, parentId, details = {}) => {
        const now = Date.now()
        const description = details.description?.trim()
        const project: Project = {
          id: newId(),
          name: name.trim() || "Untitled",
          ...(parentId ? { parentId } : {}),
          ...(details.color ? { color: details.color } : {}),
          ...(description ? { description } : {}),
          createdAt: now,
          updatedAt: now,
        }
        set({ projects: [project, ...get().projects] })
        return project
      },
      update: (id, details) =>
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === id ? { ...p, ...details, updatedAt: Date.now() } : p
          ),
        })),
      rename: (id, name) =>
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === id
              ? { ...p, name: name.trim() || p.name, updatedAt: Date.now() }
              : p
          ),
        })),
      remove: (id) =>
        set((state) => {
          const target = state.projects.find((p) => p.id === id)
          return {
            projects: state.projects.flatMap((p) => {
              if (p.id === id) return []
              if (p.parentId !== id) return [p]
              return [withParent(p, target?.parentId)]
            }),
          }
        }),
      move: (id, parentId) => {
        const { projects } = get()
        if (parentId && descendantIds(projects, id).has(parentId)) return false
        set({
          projects: projects.map((p) =>
            p.id === id
              ? withParent({ ...p, updatedAt: Date.now() }, parentId)
              : p
          ),
        })
        return true
      },
      touch: (id) =>
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === id ? { ...p, updatedAt: Date.now() } : p
          ),
        })),
    }),
    { name: "hf.projects.v1", storage: browserStorage() }
  )
)

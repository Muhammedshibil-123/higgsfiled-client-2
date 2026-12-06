import { create } from "zustand"
import { persist } from "zustand/middleware"

import { browserStorage } from "@/generation/stores/browser-storage"

type FavoritesState = {
  /** Gallery item ids (one per result image or video). */
  ids: string[]
  toggle: (id: string) => void
}

export const useFavorites = create<FavoritesState>()(
  persist(
    (set) => ({
      ids: [],
      toggle: (id) =>
        set((state) => ({
          ids: state.ids.includes(id)
            ? state.ids.filter((x) => x !== id)
            : [id, ...state.ids],
        })),
    }),
    { name: "hf.favorites.v1", storage: browserStorage() }
  )
)

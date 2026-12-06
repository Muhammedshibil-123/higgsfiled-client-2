import { create } from "zustand"
import { persist } from "zustand/middleware"

import { browserStorage } from "@/generation/stores/browser-storage"

export type Currency = "INR" | "USD"

export const DEFAULT_INR_PER_USD = 88

export type FeedLayout = "masonry" | "square"

/** Gallery "View" menu: layout, date sections, card size (0 = smallest). */
export type FeedView = {
  layout: FeedLayout
  splitByDate: boolean
  cardSize: number
}

export const DEFAULT_FEED_VIEW: FeedView = {
  layout: "masonry",
  splitByDate: true,
  cardSize: 1,
}

type PreferencesState = {
  currency: Currency
  inrPerUsd: number
  feedView: FeedView
  setCurrency: (currency: Currency) => void
  setInrPerUsd: (rate: number) => void
  setFeedView: (patch: Partial<FeedView>) => void
}

export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      currency: "INR",
      inrPerUsd: DEFAULT_INR_PER_USD,
      feedView: DEFAULT_FEED_VIEW,
      setFeedView: (patch) =>
        set((s) => ({ feedView: { ...DEFAULT_FEED_VIEW, ...s.feedView, ...patch } })),
      setCurrency: (currency) => set({ currency }),
      setInrPerUsd: (rate) =>
        set({
          inrPerUsd:
            Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_INR_PER_USD,
        }),
    }),
    { name: "hf.preferences.v1", storage: browserStorage() }
  )
)

export function formatMoney(
  usd: number,
  currency: Currency,
  inrPerUsd: number
): string {
  if (currency === "INR") {
    const inr = usd * inrPerUsd
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: inr < 100 ? 2 : 0,
    }).format(inr)
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: usd < 10 ? 2 : 1,
  }).format(usd)
}

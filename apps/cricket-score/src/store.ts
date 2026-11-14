import { createStore } from "@rajesh-hub/offline-store"
import type { Match } from "./engine/types"

export interface AppData {
  matches: Match[]
  currentId: string | null
}

function normalize(raw: unknown): AppData {
  const d = (raw ?? {}) as Partial<AppData>
  return {
    matches: Array.isArray(d.matches) ? d.matches : [],
    currentId: typeof d.currentId === "string" ? d.currentId : null,
  }
}

const fileStore = createStore<AppData>({
  schemaVersion: 1,
  name: "matches",
  defaults: () => ({ matches: [], currentId: null }),
  normalize,
})

// If on-device storage is blocked (private window, embedded preview), keep
// scoring in memory rather than showing a blank screen.
export const store: typeof fileStore = {
  ...fileStore,
  load: () => fileStore.load().catch(() => ({ matches: [], currentId: null })),
  save: (d) => fileStore.save(d).catch(() => undefined),
}

export function newId(): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789"
  let id = ""
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  for (const b of bytes) id += chars[b % chars.length]
  return id
}

export function vibrate(ms = 12) {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* no haptics */
  }
}

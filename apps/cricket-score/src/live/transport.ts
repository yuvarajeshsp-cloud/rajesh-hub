import type { LiveSnapshot } from "../engine/score"

/**
 * How the score reaches viewers. The app only talks to this interface, so the
 * POC's same-device channel can be swapped for MQTT, Supabase Realtime or the
 * phone hotspot server without touching any screen.
 */
export interface LiveTransport {
  publish(snapshot: LiveSnapshot): void
  subscribe(matchId: string, onSnapshot: (s: LiveSnapshot) => void): () => void
}

const LAST_KEY = (id: string) => `cricket-live:${id}`

/** POC transport: other tabs and windows on the same device (BroadcastChannel). */
export const localTransport: LiveTransport = {
  publish(snapshot) {
    try {
      localStorage.setItem(LAST_KEY(snapshot.matchId), JSON.stringify(snapshot))
    } catch {
      /* storage blocked: live tabs still get the message */
    }
    try {
      const ch = new BroadcastChannel("cricket-live")
      ch.postMessage(snapshot)
      ch.close()
    } catch {
      /* not supported */
    }
  },
  subscribe(matchId, onSnapshot) {
    try {
      const last = localStorage.getItem(LAST_KEY(matchId))
      if (last) onSnapshot(JSON.parse(last))
    } catch {
      /* nothing stored */
    }
    let ch: BroadcastChannel | null = null
    try {
      ch = new BroadcastChannel("cricket-live")
      ch.onmessage = (e: MessageEvent<LiveSnapshot>) => {
        if (e.data?.matchId === matchId) onSnapshot(e.data)
      }
    } catch {
      /* not supported */
    }
    return () => ch?.close()
  },
}

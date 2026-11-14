import { useEffect, useMemo, useState } from "react"
import { House, ListOrdered, Radio, Target } from "lucide-react"
import { toast } from "sonner"
import { BottomNav, Toaster } from "@rajesh-hub/ui"
import { useStore } from "@rajesh-hub/offline-store"
import type { InningsEvent, Match, MatchSetup } from "./engine/types"
import { battingFirst, computeMatch, toSnapshot } from "./engine/score"
import { localTransport } from "./live/transport"
import { newId, store } from "./store"
import { demoMatch } from "./demo"
import { Home } from "./screens/Home"
import { Setup } from "./screens/Setup"
import { Scoring } from "./screens/Scoring"
import { Scorecard } from "./screens/Scorecard"
import { Share } from "./screens/Share"
import { Overlay, Viewer } from "./screens/Viewer"

type Tab = "home" | "score" | "card" | "share"

function useHashRoute() {
  const [hash, setHash] = useState(() => location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    window.addEventListener("hashchange", on)
    return () => window.removeEventListener("hashchange", on)
  }, [])
  return hash
}

export default function App() {
  const hash = useHashRoute()
  const live = hash.match(/^#\/(live|overlay)\/([a-z0-9]+)/)
  if (live) return live[1] === "live" ? <Viewer matchId={live[2]} /> : <Overlay matchId={live[2]} />
  return <ScorerApp />
}

function ScorerApp() {
  const { data, update } = useStore(store)
  const [tab, setTab] = useState<Tab>("home")
  const [setupOpen, setSetupOpen] = useState(false)

  const match = data?.matches.find((m) => m.id === data.currentId) ?? null
  const state = useMemo(() => (match ? computeMatch(match) : null), [match])
  const snapshot = useMemo(() => (match && state ? toSnapshot(match, state) : null), [match, state])

  // Every change goes out to viewers.
  useEffect(() => {
    if (snapshot) localTransport.publish(snapshot)
  }, [snapshot])

  if (!data) return null

  const patch = (fn: (m: Match) => Match) =>
    update((d) => ({ ...d, matches: d.matches.map((m) => (m.id === d.currentId ? fn(m) : m)) }))

  const addEvent = (ev: InningsEvent) =>
    patch((m) => {
      const innings = [...m.innings]
      const last = innings[innings.length - 1]
      innings[innings.length - 1] = { ...last, events: [...last.events, ev] }
      return { ...m, innings }
    })

  const undo = () =>
    patch((m) => {
      const innings = [...m.innings]
      const last = innings[innings.length - 1]
      if (last.events.length === 0) {
        if (innings.length > 1) innings.pop()
        return { ...m, innings }
      }
      innings[innings.length - 1] = { ...last, events: last.events.slice(0, -1) }
      return { ...m, innings }
    })

  const startMatch = (s: MatchSetup) => {
    const [bat, bowl] = battingFirst(s)
    const m: Match = { ...s, id: newId(), createdAt: new Date().toISOString(), innings: [{ batting: bat, bowling: bowl, events: [] }] }
    update((d) => ({ matches: [...d.matches, m], currentId: m.id }))
    setSetupOpen(false)
    setTab("score")
  }

  const nextInnings = () =>
    patch((m) => {
      const first = m.innings[0]
      return { ...m, innings: [...m.innings, { batting: first.bowling, bowling: first.batting, events: [] }] }
    })

  const remove = (id: string) => {
    const gone = data.matches.find((m) => m.id === id)
    update((d) => ({ matches: d.matches.filter((m) => m.id !== id), currentId: d.currentId === id ? null : d.currentId }))
    if (gone)
      toast("Match deleted", {
        action: { label: "Undo", onClick: () => update((d) => ({ ...d, matches: [...d.matches, gone] })) },
      })
  }

  if (setupOpen) {
    return (
      <main className="mx-auto max-w-lg p-4">
        <Setup onCancel={() => setSetupOpen(false)} onStart={startMatch} />
      </main>
    )
  }

  const needsMatch = (tab === "score" || tab === "card" || tab === "share") && (!match || !state)
  const shown: Tab = needsMatch ? "home" : tab

  return (
    <>
      <main className="mx-auto max-w-lg p-4">
        {shown === "home" && (
          <Home
            matches={data.matches}
            currentId={data.currentId}
            onNew={() => setSetupOpen(true)}
            onOpen={(id) => {
              update((d) => ({ ...d, currentId: id }))
              setTab("score")
            }}
            onDelete={remove}
            onDemo={() => {
              const m = demoMatch()
              update((d) => ({ matches: [...d.matches, m], currentId: m.id }))
              setTab("score")
            }}
          />
        )}
        {shown === "score" && match && state && (
          <Scoring
            match={match}
            state={state}
            onEvent={addEvent}
            onUndo={undo}
            onNextInnings={nextInnings}
            onNewMatch={() => setSetupOpen(true)}
            onShare={() => setTab("share")}
          />
        )}
        {shown === "card" && match && state && <Scorecard match={match} state={state} />}
        {shown === "share" && match && <Share match={match} snapshot={snapshot} />}
      </main>
      <BottomNav
        items={[
          { key: "home", label: "Home", icon: House },
          { key: "score", label: "Score", icon: Target },
          { key: "card", label: "Scorecard", icon: ListOrdered },
          { key: "share", label: "Live", icon: Radio },
        ]}
        active={shown}
        onSelect={(k) => {
          if (k !== "home" && !match) {
            toast("Start or open a match first")
            return
          }
          setTab(k as Tab)
        }}
      />
      <Toaster position="top-center" />
    </>
  )
}

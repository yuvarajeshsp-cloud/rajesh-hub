import { useState } from "react"
import { ArrowLeft, Coins, Minus, Plus, Users } from "lucide-react"
import { Button, Collapsible, CollapsibleContent, CollapsibleTrigger, Input, Textarea } from "@rajesh-hub/ui"
import type { MatchSetup } from "../engine/types"
import { Choice, SectionLabel } from "../components/bits"

const OVER_PRESETS = [5, 6, 8, 10, 20, 50]

function Stepper({ value, onChange, min, max }: { value: number; onChange: (n: number) => void; min: number; max: number }) {
  return (
    <div className="flex items-center gap-3">
      <Button size="icon" variant="outline" className="size-11 rounded-full" onClick={() => onChange(Math.max(min, value - 1))}>
        <Minus />
      </Button>
      <span className="w-10 text-center text-2xl font-bold tabular-nums">{value}</span>
      <Button size="icon" variant="outline" className="size-11 rounded-full" onClick={() => onChange(Math.min(max, value + 1))}>
        <Plus />
      </Button>
    </div>
  )
}

export function Setup({ onCancel, onStart }: { onCancel: () => void; onStart: (s: MatchSetup) => void }) {
  const [teamA, setTeamA] = useState("")
  const [teamB, setTeamB] = useState("")
  const [overs, setOvers] = useState(20)
  const [players, setPlayers] = useState(11)
  const [toss, setToss] = useState<"A" | "B" | null>(null)
  const [choice, setChoice] = useState<"bat" | "bowl" | null>(null)
  const [squadA, setSquadA] = useState("")
  const [squadB, setSquadB] = useState("")

  const a = teamA.trim() || "Team A"
  const b = teamB.trim() || "Team B"
  const ready = toss !== null && choice !== null && a !== b

  const split = (t: string) =>
    [...new Set(t.split(/[\n,]/).map((x) => x.trim()).filter(Boolean))]

  return (
    <div className="flex flex-col gap-6 pb-32">
      <header className="flex items-center gap-2">
        <Button size="icon" variant="ghost" onClick={onCancel} aria-label="Back">
          <ArrowLeft />
        </Button>
        <h1 className="text-xl font-bold">New match</h1>
      </header>

      <section>
        <SectionLabel>Teams</SectionLabel>
        <div className="relative flex flex-col gap-2">
          <Input className="h-14 rounded-2xl text-lg font-semibold" placeholder="Team A" value={teamA} onChange={(e) => setTeamA(e.target.value)} />
          <span className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-navy px-2.5 py-1 text-[10px] font-bold text-white">VS</span>
          <Input className="h-14 rounded-2xl text-lg font-semibold" placeholder="Team B" value={teamB} onChange={(e) => setTeamB(e.target.value)} />
        </div>
      </section>

      <section>
        <SectionLabel>Overs per side</SectionLabel>
        <Choice options={OVER_PRESETS.map((o) => ({ value: o, label: o }))} value={OVER_PRESETS.includes(overs) ? overs : null} onChange={setOvers} />
        <div className="mt-3 flex items-center justify-between rounded-2xl bg-card p-3 ring-1 ring-border">
          <span className="text-sm text-muted-foreground">Custom</span>
          <Stepper value={overs} onChange={setOvers} min={1} max={50} />
        </div>
      </section>

      <section>
        <SectionLabel>Players per side</SectionLabel>
        <div className="flex items-center justify-between rounded-2xl bg-card p-3 ring-1 ring-border">
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Users className="size-4" /> All out at {players - 1} wickets
          </span>
          <Stepper value={players} onChange={setPlayers} min={2} max={15} />
        </div>
      </section>

      <section>
        <SectionLabel>Toss</SectionLabel>
        <div className="flex flex-col gap-3 rounded-2xl bg-card p-4 ring-1 ring-border">
          <p className="flex items-center gap-2 text-sm font-medium">
            <Coins className="size-4 text-gold" /> Who won the toss?
          </p>
          <Choice options={[{ value: "A", label: a }, { value: "B", label: b }]} value={toss} onChange={setToss} />
          <p className="text-sm font-medium">Chose to</p>
          <Choice options={[{ value: "bat", label: "Bat" }, { value: "bowl", label: "Bowl" }]} value={choice} onChange={setChoice} />
        </div>
      </section>

      <Collapsible>
        <CollapsibleTrigger className="w-full rounded-2xl bg-card p-4 text-left ring-1 ring-border">
          <span className="font-semibold">Player names</span>
          <span className="block text-sm text-muted-foreground">Optional — add now for one-tap picking, or type names as they come in.</span>
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-3 flex flex-col gap-3">
          <Textarea rows={4} placeholder={`${a} players, one per line or comma separated`} value={squadA} onChange={(e) => setSquadA(e.target.value)} />
          <Textarea rows={4} placeholder={`${b} players, one per line or comma separated`} value={squadB} onChange={(e) => setSquadB(e.target.value)} />
        </CollapsibleContent>
      </Collapsible>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur">
        <Button
          className="mx-auto flex h-14 w-full max-w-lg rounded-2xl text-lg font-bold"
          disabled={!ready}
          onClick={() =>
            onStart({
              teamA: a,
              teamB: b,
              overs,
              playersPerSide: players,
              tossWinner: toss === "A" ? a : b,
              tossChoice: choice!,
              squads: { [a]: split(squadA), [b]: split(squadB) },
            })
          }
        >
          {ready ? "Start match" : a === b ? "Give the teams different names" : "Pick the toss result"}
        </Button>
      </div>
    </div>
  )
}

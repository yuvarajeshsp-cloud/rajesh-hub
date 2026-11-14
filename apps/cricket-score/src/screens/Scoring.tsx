import { useState } from "react"
import { ArrowLeftRight, MoreHorizontal, Radio, Trophy, Undo2, Zap } from "lucide-react"
import { Badge, Button, cn, Input } from "@rajesh-hub/ui"
import type { DismissalKind, Extra, InningsEvent, Match } from "../engine/types"
import { DISMISSALS, oversText, runRate, strikeRate, type MatchState } from "../engine/score"
import { BallChip, Choice, EmptyBall, PadButton, SectionLabel, Sheet } from "../components/bits"
import { vibrate } from "../store"

type Ball = Extract<InningsEvent, { type: "ball" }>

export function Scoring({
  match,
  state,
  onEvent,
  onUndo,
  onNextInnings,
  onNewMatch,
  onShare,
}: {
  match: Match
  state: MatchState
  onEvent: (ev: InningsEvent) => void
  onUndo: () => void
  onNextInnings: () => void
  onNewMatch: () => void
  onShare: () => void
}) {
  const cur = state.current!
  const [extra, setExtra] = useState<Extra | null>(null)
  const [wicketOpen, setWicketOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)

  const ball = (b: Ball) => {
    vibrate(b.wicket ? 40 : b.runs >= 4 ? 25 : 12)
    onEvent(b)
  }

  const inningsNo = state.innings.length
  const striker = cur.crease[0] ? cur.batters.find((b) => b.name === cur.crease[0]) : undefined
  const nonStriker = cur.crease[1] ? cur.batters.find((b) => b.name === cur.crease[1]) : undefined
  const bowlerName = cur.bowler ?? cur.lastOverBowler
  const bowler = cur.bowlers.find((b) => b.name === bowlerName)
  const thisOver = cur.bowler ? cur.overs[cur.overs.length - 1]?.balls ?? [] : []
  const legalInOver = cur.legalBalls % 6
  const ballsLeft = match.overs * 6 - cur.legalBalls
  const canScore = !cur.complete && cur.needs === null
  const hasHistory = state.innings.some((_, i) => match.innings[i].events.length > 0)

  return (
    <div className="flex flex-col gap-3 pb-24">
      {/* Score hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy to-brand-blue p-5 text-white shadow-lg">
        <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-white/5" />
        <div className="flex items-center justify-between text-xs font-medium text-white/75">
          <span>
            {inningsNo === 1 ? "1st innings" : "2nd innings"} · {match.overs} overs
          </span>
          <button type="button" onClick={onShare} className="flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 font-semibold text-white">
            <Radio className="size-3.5" /> Live
          </button>
        </div>
        <div className="mt-2 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white/85">{cur.batting}</p>
            <p className="text-5xl font-black tabular-nums leading-none tracking-tight">
              {cur.runs}
              <span className="text-white/60">/{cur.wickets}</span>
            </p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold tabular-nums">{oversText(cur.legalBalls)}</p>
            <p className="text-xs text-white/70">overs</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/80">
          <span>CRR {runRate(cur.runs, cur.legalBalls)}</span>
          {state.target !== undefined && inningsNo === 2 ? (
            <>
              <span>Target {state.target}</span>
              <span>RRR {runRate(Math.max(0, state.target - cur.runs), ballsLeft)}</span>
            </>
          ) : null}
        </div>
        {state.target !== undefined && inningsNo === 2 && !cur.complete ? (
          <p className="mt-2 rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold">
            Need {Math.max(0, state.target - cur.runs)} off {ballsLeft} ball{ballsLeft === 1 ? "" : "s"}
          </p>
        ) : null}
      </section>

      {/* Batters + bowler */}
      <section className="rounded-3xl bg-card p-2 ring-1 ring-border">
        {[striker, nonStriker].map((b, i) => (
          <div key={i} className={cn("flex items-center justify-between rounded-2xl px-3 py-2.5", i === 0 && b && "bg-secondary")}>
            <span className="flex min-w-0 items-center gap-2 font-semibold">
              <span className={cn("size-2 shrink-0 rounded-full", i === 0 && b ? "bg-teal" : "bg-transparent")} />
              <span className="truncate">{b ? b.name : <span className="text-muted-foreground">Waiting for batter…</span>}</span>
            </span>
            {b ? (
              <span className="shrink-0 tabular-nums">
                <span className="text-lg font-bold">{b.runs}</span>
                <span className="text-sm text-muted-foreground"> ({b.balls})</span>
                <span className="ml-2 hidden text-xs text-muted-foreground min-[380px]:inline">SR {strikeRate(b.runs, b.balls)}</span>
              </span>
            ) : null}
          </div>
        ))}
        <div className="mt-1 flex items-center justify-between border-t px-3 pt-2.5 pb-1.5 text-sm">
          <span className="truncate text-muted-foreground">
            Bowling: <span className="font-semibold text-foreground">{bowler?.name ?? "—"}</span>
          </span>
          {bowler ? (
            <span className="shrink-0 font-semibold tabular-nums">
              {oversText(bowler.balls)}-{bowler.maidens}-{bowler.runs}-{bowler.wickets}
            </span>
          ) : null}
        </div>
      </section>

      {/* This over */}
      <section className="flex items-center gap-3 rounded-3xl bg-card px-4 py-3 ring-1 ring-border">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">This over</span>
        <div className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto">
          {thisOver.map((m, i) => (
            <BallChip key={i} mark={m} />
          ))}
          {Array.from({ length: Math.max(0, 6 - legalInOver - (cur.bowler ? 0 : 6)) }).map((_, i) => (
            <EmptyBall key={`e${i}`} />
          ))}
        </div>
        {cur.freeHit ? (
          <Badge className="shrink-0 bg-gold text-white">
            <Zap className="size-3" /> Free hit
          </Badge>
        ) : null}
      </section>

      {/* Innings / match end */}
      {cur.complete ? (
        <section className="flex flex-col items-center gap-3 rounded-3xl bg-card p-6 text-center ring-1 ring-border">
          <Trophy className="size-10 text-gold" />
          {state.result ? (
            <>
              <p className="text-xl font-bold">{state.result}</p>
              <Button className="h-12 w-full rounded-2xl text-base font-bold" onClick={onNewMatch}>
                New match
              </Button>
            </>
          ) : (
            <>
              <p className="text-lg font-bold">Innings break</p>
              <p className="text-muted-foreground">
                {cur.bowling} need <span className="font-bold text-foreground">{cur.runs + 1}</span> to win from {match.overs} overs
              </p>
              <Button className="h-12 w-full rounded-2xl text-base font-bold" onClick={onNextInnings}>
                Start 2nd innings
              </Button>
            </>
          )}
          <Button variant="ghost" onClick={onUndo}>
            <Undo2 /> Undo last ball
          </Button>
        </section>
      ) : (
        /* Scoring pad */
        <section className="grid grid-cols-4 gap-2">
          {[0, 1, 2, 3].map((r) => (
            <PadButton key={r} disabled={!canScore} onClick={() => ball({ type: "ball", runs: r })} sub={r === 0 ? "dot" : undefined}>
              {r}
            </PadButton>
          ))}
          <PadButton variant="four" disabled={!canScore} onClick={() => ball({ type: "ball", runs: 4 })} sub="four">
            4
          </PadButton>
          <PadButton variant="six" disabled={!canScore} onClick={() => ball({ type: "ball", runs: 6 })} sub="six">
            6
          </PadButton>
          <PadButton variant="out" className="col-span-2" disabled={!canScore} onClick={() => setWicketOpen(true)} sub={cur.freeHit ? "free hit" : "wicket"}>
            OUT
          </PadButton>
          {(["wd", "nb", "b", "lb"] as Extra[]).map((x) => (
            <PadButton key={x} variant="extra" disabled={!canScore} onClick={() => setExtra(x)}>
              {{ wd: "Wide", nb: "No ball", b: "Bye", lb: "Leg bye" }[x]}
            </PadButton>
          ))}
          <PadButton variant="ghost" className="col-span-2" disabled={!hasHistory} onClick={() => { vibrate(); onUndo() }}>
            <span className="flex items-center gap-2"><Undo2 className="size-5" /> Undo</span>
          </PadButton>
          <PadButton variant="ghost" disabled={!canScore} onClick={() => onEvent({ type: "swap" })}>
            <ArrowLeftRight className="size-5" />
            <span className="text-[10px] font-medium uppercase">Swap</span>
          </PadButton>
          <PadButton variant="ghost" disabled={!canScore} onClick={() => setMoreOpen(true)}>
            <MoreHorizontal className="size-5" />
            <span className="text-[10px] font-medium uppercase">More</span>
          </PadButton>
        </section>
      )}

      <ExtraSheet extra={extra} onClose={() => setExtra(null)} onBall={(b) => { setExtra(null); ball(b) }} />
      <WicketSheet
        open={wicketOpen}
        freeHit={cur.freeHit}
        striker={cur.crease[0] ?? ""}
        nonStriker={cur.crease[1] ?? ""}
        fielders={match.squads[cur.bowling] ?? []}
        onClose={() => setWicketOpen(false)}
        onBall={(b) => { setWicketOpen(false); ball(b) }}
      />
      <Sheet open={moreOpen} onOpenChange={setMoreOpen} title="More runs">
        <div className="grid grid-cols-3 gap-2">
          {[5, 7].map((r) => (
            <PadButton key={r} onClick={() => { setMoreOpen(false); ball({ type: "ball", runs: r }) }} sub="runs">
              {r}
            </PadButton>
          ))}
        </div>
      </Sheet>
      <PlayerSheet match={match} state={state} onPick={(ev) => { vibrate(); onEvent(ev) }} onUndo={hasHistory ? onUndo : undefined} />
    </div>
  )
}

function ExtraSheet({ extra, onClose, onBall }: { extra: Extra | null; onClose: () => void; onBall: (b: Ball) => void }) {
  const cfg = {
    wd: { title: "Wide", hint: "1 run added. Did they run any more?", runs: [0, 1, 2, 3, 4], label: (r: number) => (r === 0 ? "Wd" : r === 4 ? "Wd+4" : `+${r}`) },
    nb: { title: "No ball", hint: "1 run added and a free hit next. Runs off the bat?", runs: [0, 1, 2, 3, 4, 6], label: (r: number) => (r === 0 ? "Nb" : String(r)) },
    b: { title: "Byes", hint: "How many byes?", runs: [1, 2, 3, 4], label: (r: number) => String(r) },
    lb: { title: "Leg byes", hint: "How many leg byes?", runs: [1, 2, 3, 4], label: (r: number) => String(r) },
  }
  const c = extra ? cfg[extra] : null
  return (
    <Sheet open={extra !== null} onOpenChange={(o) => !o && onClose()} title={c?.title ?? ""} description={c?.hint}>
      <div className="grid grid-cols-3 gap-2">
        {c?.runs.map((r) => (
          <PadButton key={r} variant={r === 4 ? "four" : r === 6 ? "six" : "plain"} onClick={() => onBall({ type: "ball", runs: r, extra: extra! })}>
            {c.label(r)}
          </PadButton>
        ))}
      </div>
    </Sheet>
  )
}

function WicketSheet({
  open,
  freeHit,
  striker,
  nonStriker,
  fielders,
  onClose,
  onBall,
}: {
  open: boolean
  freeHit: boolean
  striker: string
  nonStriker: string
  fielders: string[]
  onClose: () => void
  onBall: (b: Ball) => void
}) {
  const [kind, setKind] = useState<DismissalKind | null>(null)
  const [who, setWho] = useState<"striker" | "non-striker">("striker")
  const [runs, setRuns] = useState(0)
  const [fielder, setFielder] = useState("")

  const reset = () => {
    setKind(null)
    setWho("striker")
    setRuns(0)
    setFielder("")
  }
  const close = () => {
    reset()
    onClose()
  }
  const confirm = () => {
    onBall({ type: "ball", runs: kind === "run-out" ? runs : 0, wicket: { kind: kind!, out: kind === "run-out" ? who : "striker", fielder: fielder.trim() || undefined } })
    reset()
  }
  const needsFielder = kind === "caught" || kind === "run-out" || kind === "stumped"

  return (
    <Sheet open={open} onOpenChange={(o) => !o && close()} title={kind ? DISMISSALS.find((d) => d.kind === kind)!.label : "How out?"} description={freeHit ? "Free hit: only a run out counts." : undefined}>
      {!kind ? (
        <div className="grid grid-cols-2 gap-2">
          {DISMISSALS.map((d) => (
            <PadButton key={d.kind} className="text-lg" disabled={freeHit && d.kind !== "run-out"} onClick={() => (needsKind(d.kind) ? setKind(d.kind) : onBall({ type: "ball", runs: 0, wicket: { kind: d.kind, out: "striker" } }))}>
              {d.label}
            </PadButton>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {kind === "run-out" ? (
            <>
              <div>
                <SectionLabel>Who is out?</SectionLabel>
                <Choice options={[{ value: "striker", label: striker }, { value: "non-striker", label: nonStriker }]} value={who} onChange={setWho} />
              </div>
              <div>
                <SectionLabel>Runs completed</SectionLabel>
                <Choice options={[0, 1, 2, 3].map((r) => ({ value: r, label: r }))} value={runs} onChange={setRuns} />
              </div>
            </>
          ) : null}
          {needsFielder ? (
            <div>
              <SectionLabel>{kind === "stumped" ? "Keeper" : "Fielder"} (optional)</SectionLabel>
              {fielders.length ? <Choice className="mb-2" options={fielders.map((f) => ({ value: f, label: f }))} value={fielder} onChange={setFielder} /> : null}
              <Input className="h-12 rounded-xl" placeholder="Type a name" value={fielder} onChange={(e) => setFielder(e.target.value)} />
            </div>
          ) : null}
          <div className="flex gap-2">
            <Button variant="outline" className="h-14 flex-1 rounded-2xl" onClick={() => setKind(null)}>
              Back
            </Button>
            <Button className="h-14 flex-[2] rounded-2xl bg-destructive text-lg font-bold text-white hover:bg-destructive/90" onClick={confirm}>
              Confirm out
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

const needsKind = (k: DismissalKind) => k === "caught" || k === "run-out" || k === "stumped"

/** Opens by itself whenever the innings needs a batter or a bowler before the next ball. */
function PlayerSheet({ match, state, onPick, onUndo }: { match: Match; state: MatchState; onPick: (ev: InningsEvent) => void; onUndo?: () => void }) {
  const cur = state.current!
  const [name, setName] = useState("")
  const open = cur.needs !== null
  const isBatter = cur.needs === "batter"
  const team = isBatter ? cur.batting : cur.bowling
  const squad = match.squads[team] ?? []
  const started = cur.legalBalls > 0 || cur.overs.length > 0

  let title: string
  if (isBatter) title = cur.batters.length === 0 ? "Striker" : cur.batters.length === 1 && !started ? "Non-striker" : "Next batter"
  else title = cur.overs.length === 0 ? "Opening bowler" : `Over ${Math.floor(cur.legalBalls / 6) + 1} — who bowls?`

  const used = new Set(cur.batters.map((b) => b.name))
  const options = isBatter
    ? squad.filter((p) => !used.has(p))
    : [...new Set([...cur.bowlers.map((b) => b.name), ...squad])]
  const quick = isBatter ? `Batter ${cur.batters.length + 1}` : `Bowler ${cur.bowlers.length + 1}`
  const taken = (n: string) => (isBatter ? used.has(n) : n === cur.lastOverBowler)

  const pick = (n: string) => {
    const v = n.trim()
    if (!v || taken(v)) return
    setName("")
    onPick(isBatter ? { type: "batter", name: v } : { type: "bowler", name: v })
  }

  return (
    <Sheet open={open} onOpenChange={() => {}} dismissible={false} title={title} description={`${team} · ${isBatter ? "batting" : "bowling"}`}>
      <div className="flex flex-col gap-4">
        {options.length ? (
          <div className="grid grid-cols-2 gap-2">
            {options.map((p) => {
              const bl = cur.bowlers.find((b) => b.name === p)
              return (
                <button
                  key={p}
                  type="button"
                  disabled={taken(p)}
                  onClick={() => pick(p)}
                  className="flex h-14 flex-col items-start justify-center rounded-2xl bg-card px-4 text-left ring-1 ring-border disabled:opacity-35"
                >
                  <span className="w-full truncate font-semibold">{p}</span>
                  {!isBatter && bl ? (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {oversText(bl.balls)}-{bl.maidens}-{bl.runs}-{bl.wickets}
                      {p === cur.lastOverBowler ? " · just bowled" : ""}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        ) : null}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            pick(name)
          }}
        >
          <Input className="h-14 flex-1 rounded-2xl text-base" placeholder="Type a name" value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" className="h-14 rounded-2xl px-5 font-bold" disabled={!name.trim() || taken(name.trim())}>
            Add
          </Button>
        </form>
        <Button variant="secondary" className="h-12 rounded-2xl" onClick={() => pick(quick)} disabled={taken(quick)}>
          Quick pick: {quick}
        </Button>
        {onUndo ? (
          <Button variant="ghost" onClick={onUndo}>
            <Undo2 /> Undo last action
          </Button>
        ) : null}
      </div>
    </Sheet>
  )
}

import { useEffect, useMemo, useRef, useState } from "react"
import { ChartCandlestick, Crosshair, LoaderCircle, PenLine, Plug, ScanLine, Unplug } from "lucide-react"
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, cn } from "@rajesh-hub/ui"
import { ago, clock, type Bar, type TVOverlay, type TVSnap } from "../lib/api"

const PL = 8, PT = 14, PB = 26

function niceTicks(lo: number, hi: number, n = 5) {
  const raw = (hi - lo) / n
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v)
  return out
}

/** Candles from the TradingView chart with the plan drawn over them. */
function CandleChart({ bars: all, overlay, decimals, tz }: { bars: Bar[]; overlay: TVOverlay | null | undefined; decimals: number; tz: string }) {
  // Phones get a closer view (fewer bars, a narrower drawing) so the labels stay readable.
  const box = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < 560))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const W = narrow ? 420 : 900, H = narrow ? 280 : 300, PR = narrow ? 112 : 92, every = narrow ? 12 : 24
  const fs = narrow ? 12 : 11
  const bars = narrow ? all.slice(-48) : all
  const g = useMemo(() => {
    const prices = bars.flatMap((b) => [b[2], b[3]])
    if (overlay) {
      prices.push(overlay.entry, overlay.stop)
      if (overlay.range) prices.push(overlay.range.high, overlay.range.low)
    }
    let lo = Math.min(...prices), hi = Math.max(...prices)
    const pad = (hi - lo) * 0.06 || 1
    lo -= pad; hi += pad
    const pw = W - PL - PR, ph = H - PT - PB
    const step = pw / Math.max(bars.length, 1)
    const X = (i: number) => PL + i * step + step / 2
    const Y = (p: number) => PT + ((hi - p) / (hi - lo)) * ph
    const idxAt = (t: number) => {
      let k = bars.findIndex((b) => b[0] >= t)
      if (k === -1) k = bars.length
      return k
    }
    return { lo, hi, step, X, Y, idxAt, ticks: niceTicks(lo, hi, narrow ? 4 : 5) }
  }, [bars, overlay, W, H, PR, narrow])

  const fmt = (v: number) => v.toFixed(decimals)
  const last = bars.at(-1)
  const levels = overlay
    ? [
        { key: "entry", label: "Entry", price: overlay.entry, cls: "stroke-foreground", text: "fill-foreground", bg: "fill-foreground/10" },
        { key: "stop", label: "Stop", price: overlay.stop, cls: "stroke-destructive", text: "fill-destructive", bg: "fill-destructive/15" },
        ...overlay.targets.map((p, i) => ({ key: `tp${i}`, label: `TP${i + 1}`, price: p, cls: "stroke-chart-4", text: "fill-chart-4", bg: "fill-chart-4/15" })),
      ]
    : []
  const inView = (p: number) => p >= g.lo && p <= g.hi
  // Right-axis tags: each wants to sit at its price; push apart so none overlap.
  const tags = [
    ...levels.filter((l) => inView(l.price)).map((l) => ({ key: l.key, y: g.Y(l.price), text: `${l.label} ${fmt(l.price)}`, bg: l.bg, fg: l.text, bold: false })),
    ...(last ? [{ key: "last", y: g.Y(last[4]), text: fmt(last[4]), bg: "fill-teal", fg: "fill-background", bold: true }] : []),
  ].sort((a, b) => a.y - b.y)
  for (let i = 1; i < tags.length; i++) if (tags[i].y - tags[i - 1].y < 19) tags[i].y = tags[i - 1].y + 19
  const overflow = tags.length ? tags[tags.length - 1].y - (H - PB - 9) : 0
  if (overflow > 0) {
    tags.forEach((t) => { t.y -= overflow })
    for (let i = tags.length - 2; i >= 0; i--) if (tags[i + 1].y - tags[i].y < 19) tags[i].y = tags[i + 1].y - 19
  }
  const above = levels.filter((l) => l.price > g.hi)
  const below = levels.filter((l) => l.price < g.lo)

  return (
    <div ref={box}>
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img"
      aria-label={`Last ${bars.length} bars from TradingView${overlay ? " with the trade plan" : ""}`}>
      {g.ticks.map((t) => (
        <g key={t}>
          <line x1={PL} x2={W - PR} y1={g.Y(t)} y2={g.Y(t)} className="stroke-border" strokeWidth="1" />
          {!tags.some((x) => Math.abs(x.y - g.Y(t)) < 14) && (
            <text x={W - PR + 6} y={g.Y(t) + 4} className="fill-muted-foreground font-mono" fontSize={fs}>{fmt(t)}</text>
          )}
        </g>
      ))}
      {bars.map((b, i) => (i % every === 0 && g.X(i) > 28 ? (
        <text key={b[0]} x={g.X(i)} y={H - 8} textAnchor="middle" className="fill-muted-foreground font-mono" fontSize={fs}>{clock(b[0], tz)}</text>
      ) : null))}

      {overlay?.range && (() => {
        const a = g.idxAt(overlay.range.start), z = g.idxAt(overlay.range.end)
        if (z <= 0 || a >= bars.length) return null
        const x0 = PL + Math.max(a, 0) * g.step, x1 = PL + Math.min(z, bars.length) * g.step
        return (
          <g>
            <rect x={x0} y={g.Y(overlay.range.high)} width={Math.max(x1 - x0, 2)} height={g.Y(overlay.range.low) - g.Y(overlay.range.high)}
              className="fill-brand-blue/15 stroke-brand-blue/70" strokeWidth="1" strokeDasharray="3 3" />
            <text x={x0 + 4} y={g.Y(overlay.range.high) - 4} className="fill-brand-blue" fontSize={fs}>{overlay.range.name} range</text>
          </g>
        )
      })()}

      {bars.map((b, i) => {
        const up = b[4] >= b[1]
        const x = g.X(i), bw = Math.max(1, g.step * 0.62)
        const yo = g.Y(b[1]), yc = g.Y(b[4])
        return (
          <g key={b[0]} className={up ? "stroke-chart-4 fill-chart-4" : "stroke-destructive fill-destructive"}>
            <line x1={x} x2={x} y1={g.Y(b[2])} y2={g.Y(b[3])} strokeWidth="1" />
            <rect x={x - bw / 2} y={Math.min(yo, yc)} width={bw} height={Math.max(Math.abs(yc - yo), 0.8)} />
          </g>
        )
      })}

      {levels.filter((l) => inView(l.price)).map((l) => (
        <line key={l.key} x1={PL} x2={W - PR} y1={g.Y(l.price)} y2={g.Y(l.price)} className={l.cls} strokeWidth={l.key === "entry" || l.key === "stop" ? 1.5 : 1}
          strokeDasharray={l.key.startsWith("tp") ? "6 4" : undefined} />
      ))}
      {above.length > 0 && (
        <text x={PL + 6} y={PT + 10} className="fill-chart-4 font-mono" fontSize={fs}>
          ↑ {narrow ? `${above.map((l) => l.label).join(", ")} above` : `off chart: ${above.map((l) => `${l.label} ${fmt(l.price)}`).join(" · ")}`}
        </text>
      )}
      {below.length > 0 && (
        <text x={PL + 6} y={H - PB - 6} className="fill-chart-4 font-mono" fontSize={fs}>
          ↓ {narrow ? `${below.map((l) => l.label).join(", ")} below` : `off chart: ${below.map((l) => `${l.label} ${fmt(l.price)}`).join(" · ")}`}
        </text>
      )}

      {overlay && (() => {
        const k = g.idxAt(overlay.signal_t) - 1
        if (k < 0 || k >= bars.length) return null
        const b = bars[k], x = g.X(k)
        const long = overlay.side === "long"
        const y = long ? g.Y(b[3]) + 12 : g.Y(b[2]) - 12
        return <path d={long ? `M${x} ${y - 7}l6 9h-12z` : `M${x} ${y + 7}l6 -9h-12z`} className="fill-teal" />
      })()}

      {last && <line x1={PL} x2={W - PR} y1={g.Y(last[4])} y2={g.Y(last[4])} className="stroke-teal" strokeWidth="1" strokeDasharray="2 3" />}
      {tags.map((t) => (
        <g key={t.key}>
          <rect x={W - PR + 2} y={t.y - 9} width={PR - 4} height="18" rx="3" className={t.bg} />
          <text x={W - PR + 6} y={t.y + 4} className={cn("font-mono", t.fg)} fontSize={fs} fontWeight={t.bold ? 700 : 600}>{t.text}</text>
        </g>
      ))}
    </svg>
    </div>
  )
}

export function TradingViewCard({ tv, tz, hasPlan, replay, busy, onRun }: {
  tv: TVSnap | null; tz: string; hasPlan: boolean; replay: boolean; busy: string | null
  onRun: (action: string, label: string) => void
}) {
  const ok = !!tv?.connected
  const bars = tv?.bars ?? []
  const dec = tv?.decimals ?? 2
  const prev = bars.length > 1 ? bars[bars.length - 2][4] : null
  const chg = tv?.last != null && prev != null ? tv.last - prev : null
  const disabled = !ok || replay || !tv?.instrument
  const act = (id: string, label: string, Icon: typeof ScanLine, need = true) => (
    <Button size="sm" variant="outline" className="gap-1.5" disabled={disabled || !need || busy === id} onClick={() => onRun(id, label)}>
      {busy === id ? <LoaderCircle className="animate-spin" /> : <Icon />} {label}
    </Button>
  )
  return (
    <Card className="gap-0 overflow-hidden border-border/70 bg-card/80 py-0 backdrop-blur">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <ChartCandlestick className="size-4 text-teal" /> TradingView chart
        </CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={cn("gap-1.5", ok ? "border-chart-4/50 text-chart-4" : "border-destructive/50 text-destructive")}>
            {ok ? <Plug /> : <Unplug />}
            {ok ? "connected" : tv ? "not connected" : "checking"}
          </Badge>
          {ok && <Badge variant="outline" className="font-mono">{tv?.symbol} · {tv?.resolution === "1D" ? "1D" : `${tv?.resolution}m`}</Badge>}
          {ok && tv?.instrument && <Badge variant="outline" className="border-teal/50 font-mono text-teal">pack: {tv.instrument}</Badge>}
        </div>
      </CardHeader>
      <CardContent className="p-4">
        {!ok ? (
          <div className="grid gap-3 text-sm">
            <p className="text-muted-foreground">
              The console reads your TradingView Desktop chart through its remote-debugging port {tv?.port ?? 9222}.
              {tv?.error ? <> Last check: <span className="text-foreground">{tv.error}</span></> : null}
            </p>
            <div className="grid gap-1.5 font-mono text-xs">
              <span className="text-muted-foreground">Start TradingView with the port on, then open a chart:</span>
              <code className="rounded-md border border-border bg-muted/40 px-2 py-1.5 select-all">open -a TradingView --args --remote-debugging-port=9222</code>
              <code className="rounded-md border border-border bg-muted/40 px-2 py-1.5 select-all">TradingView.exe --remote-debugging-port=9222</code>
            </div>
            <p className="text-xs text-muted-foreground">Checked {tv?.checked ? ago(tv.checked) : "—"}; it reconnects by itself.</p>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_15rem]">
            <div className="min-w-0 rounded-lg border border-border/60 bg-background/40 p-2">
              {bars.length ? <CandleChart bars={bars} overlay={tv?.overlay} decimals={dec} tz={tz} /> : (
                <p className="py-16 text-center text-sm text-muted-foreground">The chart has no bars loaded yet.</p>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              <div>
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Last price</div>
                <div className="font-mono text-3xl font-semibold tabular-nums">{tv?.last != null ? tv.last.toFixed(dec) : "—"}</div>
                <div className={cn("font-mono text-xs", chg == null ? "text-muted-foreground" : chg >= 0 ? "text-chart-4" : "text-destructive")}>
                  {chg == null ? "" : `${chg >= 0 ? "+" : ""}${chg.toFixed(dec)} on the last bar`}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {tv?.bars_loaded ?? 0} bars loaded · bar {tv?.last_t ? clock(tv.last_t, tz) : "—"} · read {tv?.checked ? ago(tv.checked) : "—"}
                </div>
              </div>
              {tv?.overlay ? (
                <div className="rounded-lg border border-border/60 p-2.5 text-xs">
                  <div className="mb-1 flex items-center gap-1.5 font-medium"><Crosshair className="size-3.5 text-brand-blue" /> Plan on this chart</div>
                  <div className="font-mono text-muted-foreground">
                    {tv.overlay.side.toUpperCase()} {tv.overlay.setup ?? ""} · entry {tv.overlay.entry.toFixed(dec)} · stop {tv.overlay.stop.toFixed(dec)}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {tv?.instrument ? "No plan for this symbol yet." : "This chart's symbol is not one of the pack's instruments; set \"tradingview\" in trader/instruments.json."}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {act("tv_scan", "Scan this chart", ScanLine)}
                {act("tv_plan", "Plan from chart", Crosshair)}
                {act("tv_draw", "Draw plan on chart", PenLine, hasPlan)}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {replay ? "Recorded run: the buttons work in the console on your PC." : "Reads the chart and adds drawings. It never places orders."}
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

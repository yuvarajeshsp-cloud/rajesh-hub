# PentaLock SMC (TradingView indicator)

Smart-money-concepts entry model: **Sweep → CHoCH + FVG → Order block → Return to OB**, graded A+ or OK, with a position tool, results rows, a 12-symbol watchlist scanner and JSON alerts for the MT5 bridge (HUB-TRD-04).

| File | What it is |
|---|---|
| `pentalock-v1.pine` | The original, kept unchanged for comparison. |
| `pentalock-v2.pine` | Key-level sweeps only, plus the optional filters below. |

## What v2 changes

**Key levels only (always on, no setting):** a setup starts only when price sweeps a key level:

- 1H swing high or low (3 candles each side)
- 4H swing high or low (3 candles each side)
- previous day high or low (PDH / PDL)

The levels are built from completed 1H, 4H and daily candles on the chart's own data, so they never repaint. A level is live until price trades through it. That candle is the sweep, and price must then close back inside the level (the swept level replaces v1's QML). Each swept level can start only one setup. Live levels are drawn as dotted lines (red highs, teal lows) that stop where they are swept, the sweep tag names the level ("Sweep 4H high"), and the dashboard shows the last key high and low swept. The scanner uses the same rule.

Expect far fewer trades than v1: mid-range sweeps of small 5m highs and lows no longer count.

**Also always on (a fix, not a filter):** the stop is checked on the entry candle. v1 skipped that candle, so a spike that filled the entry and hit the stop in the same candle was missed and the trade could later count as a win. v2 results will look a little worse than v1 on the same data. That is the honest baseline.

**Filters (group "v2 filters", all off by default):**

| Input | What it does | Aimed at |
|---|---|---|
| Sweep must take the high/low of the last N candles | Only a swing that is the extreme of the last N candles (default 20) counts as a sweep | Mid-range "sweeps" of tiny highs and lows |
| CHoCH candle body at least (x ATR) | The break candle must be a displacement candle | Weak drifts counting as CHoCH |
| A+ IFVG must be from the last N candles before the sweep | The inverted FVG must belong to the leg into the sweep, not an old one | A+ grade that means little |
| Skip entries when Choppiness Index above | Default 61.8 | Sideways markets |
| Skip entries when ADX below | Default 20 | Sideways markets |
| Pro-trend only | Also skips "Trend unclear" (v1 only skipped counter-trend) | Trades without trend backing |
| Take A+ entries only | Skips OK grade | Lower-quality setups |
| Min stop distance (x ATR) | Widens the stop (target moves with it, R:R kept) or skips the trade | Stops inside normal noise |
| Stop for the day after N losses | IST day, both directions together | Repeated stop-outs in one range |

Skipped entries stay on the chart greyed out with the reason ("Skipped: sideways market", "Skipped: stop too tight", and so on).

**Dashboard:** a **Market** row (Choppiness and ADX now, and whether entries are paused), and two all-history rows: **A+ | OK** and **Pro-trend | Other**, each showing wins/losses, win %, net R and money.

The scanner uses the same filters as the chart.

## How to test

1. Add v2 to the chart, set *Days of history* to 60 for a bigger sample, and note the baseline (all filters off).
2. Turn on **one filter at a time** and note trades, win %, net R and the longest losing streak.
3. Keep a filter only if **net R** goes up. A filter that raises win % but cuts net R is removing winners too.
4. Then combine the ones that helped and check the result on a different 60 days.

Suggested order: Sweep last N candles → Choppiness → Min stop → Pro-trend only → the rest.

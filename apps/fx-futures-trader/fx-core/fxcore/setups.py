"""The setup rules, shared by the scanner, the entry/exit planner and the time machine.

A *range* is a window of the day (Asian session, London open, the first 15
minutes of the US cash open, MCX 09:00...). Two setups read it:

  break  the first CLOSED bar that closes beyond the range: above the high is a
         long, below the low is a short.
  sweep  a closed bar that trades through the range high or low and closes back
         inside it (a liquidity sweep / stop run): through the low and back
         above is a long, through the high and back below is a short.
  smc    Smart Money Concepts, sweep -> market structure shift -> fair value gap.
         Price trades below the range low (sell-side liquidity taken), then a
         bar closes above the last swing high before the sweep low (MSS), and
         the move leaves a bullish FVG (bar[i-2].high < bar[i].low). The entry
         is the first later bar that trades back into the gap, filled at the
         gap's top (or the bar's open if it opened inside). A new low below the
         sweep low cancels the MSS and the gap and starts over. `extreme` is
         the sweep low, the natural stop. Mirrored for shorts.

All stay valid only until the range's `until` time.
"""

import datetime as _dt

from . import bars as B
from . import tz

SETUPS = ("smc", "break", "sweep")


def window(spec, range_name, day):
    """UTC epochs for one local day: range start/end, until, and the session end."""
    ranges = spec.get("ranges") or {}
    name = range_name or spec.get("default_range") or next(iter(ranges), None)
    if name not in ranges:
        raise KeyError("%s has no range %r (has: %s)" % (spec["symbol"], range_name, ", ".join(ranges)))
    r = ranges[name]
    z = r["tz"]

    def at(hhmm, d=day):
        return tz.epoch(tz.to_utc(_dt.datetime.combine(d, tz.hhmm(hhmm)), z))

    start, end, until = at(r["start"]), at(r["end"]), at(r["until"])
    if end <= start:
        end += 86400
    while until <= end:
        until += 86400
    sess = spec.get("session") or {}
    flat = None
    if sess.get("flat_by"):
        sz = sess.get("tz", z)
        local_day = tz.to_local(tz.from_epoch(start), sz).date()
        flat = tz.epoch(tz.to_utc(_dt.datetime.combine(local_day, tz.hhmm(sess["flat_by"])), sz))
        if flat <= until:
            flat += 86400
    horizon = flat or (until + int(r.get("hold_hours", 8) * 3600))
    return {"range": name, "tz": z, "start": start, "end": end, "until": until, "flat_by": flat, "horizon": horizon}


def days_with_range(bars, spec, range_name):
    name = range_name or spec.get("default_range")
    z = spec["ranges"][name]["tz"]
    out = []
    for d in sorted({B.local_date(b[0], z) for b in bars}):
        w = window(spec, name, d)
        if any(w["start"] <= b[0] < w["end"] for b in bars):
            out.append(d)
    return out


def evaluate(bars, spec, range_name=None, day=None, setup="smc", direction="any",
             now=None, tf_min=None, min_range_atr=None, max_range_atr=None):
    """Where a setup stands on one day, using only bars closed by `now` (epoch)."""
    if setup not in SETUPS:
        raise ValueError("setup must be one of %s" % (SETUPS,))
    tf = int(tf_min or B.tf_of(bars))
    name = range_name or spec.get("default_range")
    z = spec["ranges"][name]["tz"]
    if day is None:
        ref = now if now is not None else (bars[-1][0] if bars else 0)
        day = tz.to_local(tz.from_epoch(ref), z).date()
        prev = window(spec, name, day - _dt.timedelta(days=1))
        if ref < prev["until"]:   # yesterday's range is still live (ranges that run past midnight)
            day -= _dt.timedelta(days=1)
    w = window(spec, name, day)
    now = now if now is not None else 10 ** 12
    closed = [b for b in bars if b[0] + tf * 60 <= now]
    out = {"symbol": spec["symbol"], "setup": setup, "range": name, "day": day.isoformat(),
           "window": w, "tf_min": tf, "state": "no_data"}
    rbars = [b for b in closed if w["start"] <= b[0] < w["end"]]
    if now < w["end"]:
        out["state"] = "forming" if rbars else "waiting_for_range"
        if rbars:
            out.update(range_high=max(b[2] for b in rbars), range_low=min(b[3] for b in rbars))
        return out
    full = [b for b in bars if w["start"] <= b[0] < w["end"]]
    expect = max(1, (w["end"] - w["start"]) // (tf * 60))
    if not full or len(full) < max(1, int(expect * 0.6)):
        out["state"] = "no_data"
        out["note"] = "range has %d of %d bars" % (len(full), expect)
        return out
    hi, lo = max(b[2] for b in full), min(b[3] for b in full)
    out.update(range_high=hi, range_low=lo, range_mid=(hi + lo) / 2, range_bars=len(full))
    prior = [b for b in bars if b[0] < w["start"]][-14 * 288:]
    days_prior, _ = B.daily(prior, z)
    datr = B.atr(days_prior[-15:], 14) if len(days_prior) >= 3 else None
    batr = B.atr([b for b in bars if b[0] < w["end"]][-200:], 14)
    out["daily_atr"], out["bar_atr"] = datr, batr
    if datr:
        out["range_atr"] = (hi - lo) / datr
        if min_range_atr is not None and out["range_atr"] < min_range_atr:
            out.update(state="filtered", note="range %.2f x daily ATR, below %.2f" % (out["range_atr"], min_range_atr))
            return out
        if max_range_atr is not None and out["range_atr"] > max_range_atr:
            out.update(state="filtered", note="range %.2f x daily ATR, above %.2f" % (out["range_atr"], max_range_atr))
            return out
    after = [b for b in closed if w["end"] <= b[0] and b[0] + tf * 60 <= w["until"]]
    if setup == "smc":
        return _smc(out, closed, w, tf, hi, lo, direction, now)
    for b in after:
        side = None
        if setup == "break":
            if b[4] > hi:
                side = "long"
            elif b[4] < lo:
                side = "short"
        else:
            swept_low = b[3] < lo and b[4] > lo
            swept_high = b[2] > hi and b[4] < hi
            if swept_low and not swept_high:
                side = "long"
            elif swept_high and not swept_low:
                side = "short"
        if side and direction in ("any", side):
            out.update(state="triggered", side=side, trigger_t=b[0], trigger_close_t=b[0] + tf * 60,
                       entry=b[4], trigger_bar=list(b),
                       extreme=(b[3] if side == "long" else b[2]))
            return out
    out["state"] = "expired" if now >= w["until"] else "waiting"
    if out["state"] == "waiting" and closed:
        out["last_close"] = closed[-1][4]
        out["distance_to_high"] = hi - closed[-1][4]
        out["distance_to_low"] = closed[-1][4] - lo
    return out



def _swing_high(seq, i):
    """Price of the latest swing high (a bar whose high is at least the two before it
    and above the two after it) confirmed by bar i, or None."""
    for j in range(i - 2, 1, -1):
        h = seq[j][2]
        if h >= max(seq[j - 1][2], seq[j - 2][2]) and h > max(seq[j + 1][2], seq[j + 2][2]):
            return h
    return None


def _smc_long(seq, i0, lo):
    """Walk bars from i0 for a long: sweep below lo, MSS, FVG, retrace fill.
    Returns (stage, info): stage is waiting / swept / mss / no_gap / fvg / triggered."""
    ext = ext_i = swing = mss_i = fvg = fvg_i = None
    stage = "waiting"
    for i in range(i0, len(seq)):
        o, h, l, c = seq[i][1:5]
        if fvg is not None and mss_i is not None and i > fvg_i and l <= fvg[1]:
            return "triggered", {"i": i, "entry": min(o, fvg[1]), "extreme": ext, "mss_level": swing,
                                 "fvg": fvg, "sweep_t": seq[ext_i][0], "mss_t": seq[mss_i][0]}
        if ext is None or l < ext:
            if ext is not None or l < lo:   # the sweep, or a lower low that restarts it
                ext, ext_i, swing, mss_i, fvg = l, i, _swing_high(seq, i), None, None
                stage = "swept"
            continue
        if mss_i is None:
            if swing is not None and c > swing:
                mss_i, stage = i, "mss"
            continue
        if fvg is None:
            # the gap the shift bar leaves (it is the middle candle), else the newest gap in the leg up
            for k in range(i, ext_i + 1, -1):
                if seq[k - 2][2] < seq[k][3]:
                    fvg, fvg_i, stage = (seq[k - 2][2], seq[k][3]), k, "fvg"
                    break
            else:
                swing, mss_i, stage = None, None, "no_gap"   # needs a new low to re-arm
            continue
    return stage, {"extreme": ext, "mss_level": swing, "fvg": fvg}


def _smc(out, closed, w, tf, hi, lo, direction, now):
    seq = [b for b in closed if w["start"] <= b[0] and b[0] + tf * 60 <= w["until"]]
    i0 = next((i for i, b in enumerate(seq) if b[0] >= w["end"]), len(seq))
    flip = lambda b: (b[0], -b[1], -b[3], -b[2], -b[4]) + tuple(b[5:])
    found = []
    for side in ("long", "short"):
        if direction not in ("any", side):
            continue
        if side == "long":
            st, r = _smc_long(seq, i0, lo)
        else:   # a short is a long on the price-inverted bars
            st, r = _smc_long([flip(b) for b in seq], i0, -hi)
            neg = lambda x: None if x is None else -x
            r = dict(r, extreme=neg(r["extreme"]), mss_level=neg(r["mss_level"]),
                     fvg=r["fvg"] and (-r["fvg"][1], -r["fvg"][0]))
            if "entry" in r:
                r["entry"] = -r["entry"]
        found.append((side, st, r))
    hits = [(r["i"], side, r) for side, st, r in found if st == "triggered"]
    if hits:
        i, side, r = min(hits)
        b = seq[i]
        out.update(state="triggered", side=side, trigger_t=b[0], trigger_close_t=b[0] + tf * 60,
                   entry=r["entry"], trigger_bar=list(b), extreme=r["extreme"], mss_level=r["mss_level"],
                   fvg_low=r["fvg"][0], fvg_high=r["fvg"][1], sweep_t=r["sweep_t"], mss_t=r["mss_t"])
        return out
    out["state"] = "expired" if now >= w["until"] else "waiting"
    notes = []
    for side, st, r in found:
        a, b = ("low", "above") if side == "long" else ("high", "below")
        if st == "swept":
            notes.append("swept %s %g, waiting for a close %s %s" % (a, r["extreme"], b,
                         "%g" % r["mss_level"] if r["mss_level"] is not None else "a swing"))
        elif st == "mss":
            notes.append("%s shift %s %g, waiting for a gap" % (side, b, r["mss_level"]))
        elif st == "no_gap":
            notes.append("%s shift left no gap, waiting for a new %s" % (side, a))
        elif st == "fvg":
            notes.append("%s: waiting for a retrace into %g-%g" % (side, r["fvg"][0], r["fvg"][1]))
    out["smc_stage"] = {side: st for side, st, r in found}
    if notes:
        out["note"] = "; ".join(notes)
    elif closed:
        out["last_close"] = closed[-1][4]
        out["distance_to_high"] = hi - closed[-1][4]
        out["distance_to_low"] = closed[-1][4] - lo
    return out

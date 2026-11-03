"""Read bars from (and draw plans on) the TradingView Desktop chart on this
computer, through its Chrome DevTools port. Standard library only.

TradingView Desktop has to be started with remote debugging on, e.g. the
TradingView MCP's `tv_launch`, or on a Mac:
    open -a TradingView --args --remote-debugging-port=9222
Windows:
    "%LOCALAPPDATA%\\Programs\\TradingView\\TradingView.exe" --remote-debugging-port=9222

What this module does to your chart:
  - reads the bars TradingView has loaded for the chart's symbol;
  - when asked for another symbol or timeframe, switches the chart, reads, and
    switches it back (config tradingview.switch_chart = false forbids that);
  - `draw_plan` adds a rectangle and price lines. It never places orders:
    TradingView here is a chart, not a broker.

The JavaScript paths are the ones the TradingView MCP uses
(github.com/tradesdontlie/tradingview-mcp, src/connection.js). They are
TradingView internals and can change with an app update.
"""

import base64
import json
import os
import socket
import struct
import time
import urllib.request

CHART = "window.TradingViewApi._activeChartWidgetWV.value()"
BARS = CHART + "._chartWidget.model().mainSeries().bars()"

RES = {1: "1", 3: "3", 5: "5", 15: "15", 30: "30", 60: "60", 240: "240", 1440: "1D"}


class TVError(RuntimeError):
    pass


# ---------------------------------------------------------------- a minimal websocket client (RFC 6455)

class _WebSocket:
    def __init__(self, url, timeout=10.0):
        if not url.startswith("ws://"):
            raise TVError("unexpected DevTools URL %r" % url)
        rest = url[5:]
        hostport, _, path = rest.partition("/")
        host, _, port = hostport.partition(":")
        self.sock = socket.create_connection((host, int(port or 80)), timeout=timeout)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        req = ("GET /%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
               "Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n") % (path, hostport, key)
        self.sock.sendall(req.encode("ascii"))
        head = b""
        while b"\r\n\r\n" not in head:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise TVError("DevTools closed the connection during the handshake")
            head += chunk
        status = head.split(b"\r\n", 1)[0]
        if b" 101 " not in status + b" ":
            raise TVError("DevTools refused the websocket: %s" % status.decode("latin-1"))
        self.buf = head.split(b"\r\n\r\n", 1)[1]

    def _read(self, n):
        while len(self.buf) < n:
            chunk = self.sock.recv(max(65536, n - len(self.buf)))
            if not chunk:
                raise TVError("DevTools connection closed")
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def _frame(self, opcode, payload):
        mask = os.urandom(4)
        n = len(payload)
        head = bytes([0x80 | opcode])
        if n < 126:
            head += bytes([0x80 | n])
        elif n < 65536:
            head += bytes([0x80 | 126]) + struct.pack(">H", n)
        else:
            head += bytes([0x80 | 127]) + struct.pack(">Q", n)
        body = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(head + mask + body)

    def send(self, text):
        self._frame(0x1, text.encode("utf-8"))

    def recv(self):
        parts = []
        while True:
            b1, b2 = self._read(2)
            fin, op = b1 & 0x80, b1 & 0x0F
            n = b2 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._read(8))[0]
            mask = self._read(4) if b2 & 0x80 else None
            data = self._read(n)
            if mask:
                data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
            if op == 0x8:
                raise TVError("DevTools closed the connection")
            if op == 0x9:
                self._frame(0xA, data)
                continue
            if op == 0xA:
                continue
            parts.append(data)
            if fin:
                return b"".join(parts).decode("utf-8")

    def close(self):
        try:
            self._frame(0x8, b"")
        except OSError:
            pass
        self.sock.close()


# ---------------------------------------------------------------- the chart

class Chart:
    """One connection to the TradingView chart page. Use as a context manager."""

    def __init__(self, port=None, host="127.0.0.1", timeout=10.0):
        self.port = int(port or os.environ.get("TV_CDP_PORT") or 9222)
        self.host = host
        self.timeout = timeout
        self.ws = None
        self.n = 0

    def __enter__(self):
        try:
            with urllib.request.urlopen("http://%s:%d/json/list" % (self.host, self.port), timeout=3) as r:
                targets = json.loads(r.read().decode("utf-8"))
        except OSError as e:
            raise TVError("TradingView is not reachable on port %d (%s). Start TradingView Desktop with "
                          "--remote-debugging-port=%d (see fx-scanner SKILL.md)." % (self.port, e, self.port))
        pages = [t for t in targets if t.get("type") == "page"]
        target = next((t for t in pages if "tradingview.com/chart" in t.get("url", "")), None) or \
            next((t for t in pages if "tradingview" in t.get("url", "").lower()), None)
        if not target or not target.get("webSocketDebuggerUrl"):
            raise TVError("TradingView is running but no chart is open; open a chart layout first")
        self.ws = _WebSocket(target["webSocketDebuggerUrl"], self.timeout)
        return self

    def __exit__(self, *exc):
        if self.ws:
            self.ws.close()
            self.ws = None

    def js(self, expression):
        """Evaluate JavaScript in the chart page and return its JSON value."""
        self.n += 1
        mid = self.n
        self.ws.send(json.dumps({"id": mid, "method": "Runtime.evaluate",
                                 "params": {"expression": expression, "returnByValue": True}}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") != mid:
                continue          # an event, or a reply to someone else
            if "error" in msg:
                raise TVError("DevTools error: %s" % msg["error"].get("message"))
            res = msg.get("result", {})
            if res.get("exceptionDetails"):
                d = res["exceptionDetails"]
                raise TVError("TradingView script error: %s" % ((d.get("exception") or {}).get("description") or d.get("text")))
            return (res.get("result") or {}).get("value")

    # ---- reading

    def state(self):
        s = self.js("(function(){var c=%s;var e={};try{e=c.symbolExt()||{};}catch(x){}"
                    "return {symbol:c.symbol(),pro_name:e.pro_name||null,resolution:c.resolution()};})()" % CHART)
        if not s:
            raise TVError("TradingView chart API not available; is a chart open?")
        return s

    def bars(self):
        """Every bar the chart has loaded: [(t, o, h, l, c, v)], t = bar start, UTC epoch seconds."""
        out = self.js("(function(){var b=%s;if(!b||typeof b.lastIndex!=='function')return null;var r=[];"
                      "for(var i=b.firstIndex();i<=b.lastIndex();i++){var v=b.valueAt(i);"
                      "if(v)r.push([v[0],v[1],v[2],v[3],v[4],v[5]||0]);}return r;})()" % BARS)
        if out is None:
            raise TVError("could not read bars; the chart may still be loading")
        return [(int(r[0]), float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[5])) for r in out if None not in r[:5]]

    # ---- switching

    def set_chart(self, symbol=None, resolution=None):
        if symbol:
            self.js("%s.setSymbol(%s, {})" % (CHART, json.dumps(symbol)))
        if resolution:
            self.js("%s.setResolution(%s, {})" % (CHART, json.dumps(resolution)))

    def wait_ready(self, symbol, resolution, timeout=15.0):
        """Wait until the chart shows `symbol` at `resolution` and its last bar stops changing."""
        deadline = time.time() + timeout
        last, stable = None, 0
        while time.time() < deadline:
            s = self.state()
            if same_symbol(s, symbol) and str(s["resolution"]) == str(resolution):
                info = self.js("(function(){var b=%s;if(!b||b.size()===0)return null;"
                               "return [b.size(), b.valueAt(b.firstIndex())[0]];})()" % BARS)
                if info and info == last:
                    stable += 1
                    if stable >= 2:
                        return True
                else:
                    stable = 0
                last = info
            time.sleep(0.3)
        raise TVError("TradingView did not finish loading %s %s within %ds" % (symbol, resolution, timeout))

    # ---- drawing

    def shape_ids(self):
        return self.js("%s.getAllShapes().map(function(s){return s.id;})" % CHART) or []

    def remove(self, ids):
        """Remove these drawings (ids the pack made earlier); returns how many went."""
        if not ids:
            return 0
        return self.js("(function(){var c=%s;var want=%s;var have=c.getAllShapes().map(function(s){return s.id;});"
                       "var n=0;want.forEach(function(id){if(have.indexOf(id)>=0){c.removeEntity(id);n++;}});return n;})()"
                       % (CHART, json.dumps([str(i) for i in ids])))

    def draw(self, shape, points, overrides=None, text=""):
        """Create one drawing; returns its id (found by comparing the chart's shapes before and after)."""
        pts = json.dumps([{"time": int(t), "price": float(p)} for t, p in points])
        opts = json.dumps({"shape": shape, "overrides": overrides or {}, "text": text})
        before = set(self.shape_ids())
        if len(points) == 1:
            self.js("(function(){var c=%s;var p=%s;c.createShape(p[0], %s);return null;})()" % (CHART, pts, opts))
        else:
            self.js("(function(){%s.createMultipointShape(%s, %s);return null;})()" % (CHART, pts, opts))
        for _ in range(10):
            new = [i for i in self.shape_ids() if i not in before]
            if new:
                return new[0]
            time.sleep(0.1)
        return None


def same_symbol(state, wanted):
    w = wanted.upper()
    got = {str(state.get("symbol") or "").upper(), str(state.get("pro_name") or "").upper()}
    return w in got or any(g.endswith(":" + w) or w.endswith(":" + g) for g in got if g)


def _step(bars):
    """The most common gap between bars, in seconds (None if too few)."""
    gaps = [b[0] - a[0] for a, b in zip(bars, bars[1:])]
    return max(set(gaps), key=gaps.count) if gaps else None


def resolution(tf_min):
    if tf_min not in RES:
        raise TVError("no TradingView resolution for %s-minute bars" % tf_min)
    return RES[tf_min]


def fetch(spec, tf_min=5, config=None):
    """Bars for `spec` from the TradingView chart. If the chart shows something
    else, switch it, read, and put it back (unless switch_chart is false)."""
    config = config or {}
    tvc = config.get("tradingview") or {}
    sym = spec.get("tradingview")
    if not sym:
        raise TVError("%s has no TradingView symbol; add \"tradingview\": \"EXCHANGE:SYMBOL\" in trader/instruments.json" % spec["symbol"])
    res = resolution(tf_min)
    with Chart(port=tvc.get("port")) as ch:
        before = ch.state()
        switched = not (same_symbol(before, sym) and str(before["resolution"]) == res)
        if switched and tvc.get("switch_chart", True) is False:
            raise TVError("the chart shows %s %s, not %s %s, and switch_chart is off" % (before["symbol"], before["resolution"], sym, res))
        try:
            if switched:
                ch.set_chart(sym if not same_symbol(before, sym) else None, res if str(before["resolution"]) != res else None)
                ch.wait_ready(sym, res)
            # right after a switch the chart can still hold the old timeframe's bars
            deadline = time.time() + 10
            while True:
                bars = ch.bars()
                if _step(bars) == tf_min * 60:
                    return bars
                if time.time() > deadline:
                    raise TVError("the chart's bars are %ss apart, not %s-minute bars" % (_step(bars), tf_min))
                time.sleep(0.5)
        finally:
            if switched:
                ch.set_chart(before.get("pro_name") or before["symbol"], before["resolution"])


PLAN_COLORS = {"range": "#2F75B5", "entry": "#9aa4b2", "stop": "#e5534b", "tp": "#2e9e6b"}


def draw_plan(plan, spec, window, config=None, fmt=str, replace_ids=None):
    """Draw the plan's range box, entry, stop and targets on the chart. Switches
    the chart to the plan's symbol and leaves it there. `replace_ids` = the
    drawings an earlier draw made (removed first; nothing else is touched).
    Returns (new ids, how many old ones were removed)."""
    config = config or {}
    sym = spec.get("tradingview")
    if not sym:
        raise TVError("%s has no TradingView symbol" % spec["symbol"])
    made = []
    with Chart(port=(config.get("tradingview") or {}).get("port")) as ch:
        st = ch.state()
        if not same_symbol(st, sym):
            ch.set_chart(sym, None)
            ch.wait_ready(sym, st["resolution"])
        removed = ch.remove(replace_ids or [])
        t0 = int(time_of(plan["signal_t"]))
        r = plan.get("range") or {}
        if r.get("high") is not None and r.get("low") is not None:
            made.append(ch.draw("rectangle", [(window["start"], r["high"]), (window["end"], r["low"])],
                                {"color": PLAN_COLORS["range"], "backgroundColor": "rgba(47,117,181,0.12)", "fillBackground": True, "linewidth": 1}))
        side = plan["side"].upper()
        made.append(ch.draw("horizontal_line", [(t0, plan["entry"])],
                            {"linecolor": PLAN_COLORS["entry"], "linewidth": 2, "showLabel": True,
                             "text": "Entry %s (%s %s)" % (fmt(plan["entry"]), plan["rule"]["setup"], side)}))
        made.append(ch.draw("horizontal_line", [(t0, plan["stop"])],
                            {"linecolor": PLAN_COLORS["stop"], "linewidth": 2, "showLabel": True,
                             "text": "Stop %s (%s)" % (fmt(plan["stop"]), plan["rule"]["stop"])}))
        for i, t in enumerate(plan["targets"], 1):
            made.append(ch.draw("horizontal_line", [(t0, t["price"])],
                                {"linecolor": PLAN_COLORS["tp"], "linewidth": 1, "showLabel": True,
                                 "text": "TP%d %s (%gR)" % (i, fmt(t["price"]), t["r"])}))
    return [m for m in made if m], removed


def time_of(iso_text):
    import datetime as _dt
    return _dt.datetime.fromisoformat(iso_text.replace("Z", "+00:00")).timestamp()

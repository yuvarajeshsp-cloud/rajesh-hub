"""TradingView source: a fake TradingView DevTools endpoint (HTTP /json/list plus a
websocket that answers Runtime.evaluate) stands in for TradingView Desktop.

The bars it serves for OANDA:XAUUSD are real: OANDA gold 5-minute bars from
TradingView on 2 Nov 2026, 08:00-09:35 New York (tests/fixtures).
"""

import base64
import contextlib
import hashlib
import io
import json
import os
import re
import shutil
import socket
import socketserver
import struct
import sys
import tempfile
import threading
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "fx-core"))

from fxcore import bars as B, instruments as I, store, tradingview as TV  # noqa: E402
from test_pack import load_script  # noqa: E402

scan = load_script("fx-scanner/scan.py")
planc = load_script("fx-entry-exit/plan.py")

GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def real_gold():
    with open(os.path.join(HERE, "fixtures", "XAUUSD-oanda-5m-2026-11-02.csv")) as f:
        return [list(b) for b in B.parse_csv_text(f.read())]


class FakeTV:
    """Just enough of TradingView Desktop's DevTools endpoint."""

    def __init__(self, data):
        self.data = data                      # {(symbol, resolution): [[t,o,h,l,c,v], ...]}
        self.symbol, self.resolution = "OANDA:XAUUSD", "15"
        self.shapes, self.switches, self.calls = [], [], 0
        fake = self

        class Handler(socketserver.BaseRequestHandler):
            def handle(self):
                fake._serve(self.request)

        self.srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Handler)
        self.srv.daemon_threads = True
        self.port = self.srv.server_address[1]
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def close(self):
        self.srv.shutdown()
        self.srv.server_close()

    # ---- the page

    def evaluate(self, expr):
        self.calls += 1
        m = re.search(r"\.setSymbol\((\"[^\"]*\")", expr)
        if m:
            self.symbol = json.loads(m.group(1))
            self.switches.append(("symbol", self.symbol))
            return None
        m = re.search(r"\.setResolution\((\"[^\"]*\")", expr)
        if m:
            self.resolution = json.loads(m.group(1))
            self.switches.append(("resolution", self.resolution))
            return None
        if "createMultipointShape" in expr or "createShape" in expr:
            dec = json.JSONDecoder()
            pts = dec.raw_decode(expr, expr.index('[{"time"'))[0]
            opts = dec.raw_decode(expr, expr.index('{"shape"'))[0]
            self.shapes.append((opts["shape"], pts, opts["overrides"]))
            return "shape%d" % len(self.shapes)
        bars = self.data.get((self.symbol, self.resolution), [])
        if "symbolExt" in expr:
            return {"symbol": self.symbol, "pro_name": self.symbol, "resolution": self.resolution}
        if "b.size()===0" in expr:
            return [len(bars), bars[0][0]] if bars else None
        if "lastIndex" in expr:
            return bars
        raise AssertionError("unexpected expression: " + expr[:80])

    # ---- the wire

    def _serve(self, sock):
        head = b""
        while b"\r\n\r\n" not in head:
            chunk = sock.recv(4096)
            if not chunk:
                return
            head += chunk
        line = head.split(b"\r\n", 1)[0].decode()
        if line.startswith("GET /json/list"):
            body = json.dumps([
                {"type": "service_worker", "url": "https://www.tradingview.com/sw.js"},
                {"type": "page", "url": "https://www.tradingview.com/chart/abc/",
                 "webSocketDebuggerUrl": "ws://127.0.0.1:%d/devtools/page/X" % self.port}]).encode()
            sock.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: %d\r\n\r\n" % len(body) + body)
            return
        key = re.search(rb"Sec-WebSocket-Key: (\S+)", head).group(1).decode()
        acc = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest())
        sock.sendall(b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                     b"Sec-WebSocket-Accept: " + acc + b"\r\n\r\n")
        f = sock.makefile("rb")
        while True:
            hdr = f.read(2)
            if len(hdr) < 2:
                return
            op, n = hdr[0] & 0x0F, hdr[1] & 0x7F
            if n == 126:
                n = struct.unpack(">H", f.read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", f.read(8))[0]
            assert hdr[1] & 0x80, "client frames must be masked"
            mask = f.read(4)
            data = bytes(b ^ mask[i % 4] for i, b in enumerate(f.read(n)))
            if op == 0x8:
                return
            if op == 0xA:
                self.pongs = getattr(self, "pongs", 0) + 1
                continue
            msg = json.loads(data)
            value = self.evaluate(msg["params"]["expression"])
            # an unrelated event and a ping first, as Chrome sends them
            self._send(sock, 0x1, json.dumps({"method": "Page.frameNavigated", "params": {}}).encode())
            self._send(sock, 0x9, b"hi")
            reply = json.dumps({"id": msg["id"], "result": {"result": {"type": "object", "value": value}}}).encode()
            half = len(reply) // 2               # fragmented reply
            self._send(sock, 0x1, reply[:half], fin=False)
            self._send(sock, 0x0, reply[half:])

    @staticmethod
    def _send(sock, op, payload, fin=True):
        n = len(payload)
        head = bytes([(0x80 if fin else 0) | op])
        head += bytes([n]) if n < 126 else (bytes([126]) + struct.pack(">H", n) if n < 65536 else bytes([127]) + struct.pack(">Q", n))
        sock.sendall(head + payload)


def run(fn, argv):
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        rc = fn(argv)
    return rc, buf.getvalue()


class TestTradingView(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="fxtv_")
        os.environ["FX_TRADER_DIR"] = os.path.join(self.dir, "trader")
        os.environ.pop("FX_OFFLINE", None)
        gold = real_gold()
        big = [[1700000000 + 300 * i, 1.1, 1.2, 1.0, 1.15 + i * 1e-6, 10] for i in range(2500)]   # > 64 KB reply
        self.tv = FakeTV({("OANDA:XAUUSD", "15"): gold[::3], ("OANDA:XAUUSD", "5"): gold, ("OANDA:EURUSD", "5"): big})
        cfg = json.load(open(os.path.join(ROOT, "fx-risk", "config.example.json")))
        cfg["tradingview"]["port"] = self.tv.port
        store.write_json(store.path("config.json"), cfg)
        self.cfg = store.load_config()

    def tearDown(self):
        self.tv.close()
        shutil.rmtree(self.dir, ignore_errors=True)
        os.environ.pop("FX_TRADER_DIR", None)

    def test_reads_switches_and_restores(self):
        bars = TV.fetch(I.get("XAUUSD"), 5, self.cfg)
        self.assertEqual(len(bars), 20)
        self.assertEqual(bars[-2], (1793629800, 3947.995, 3957.18, 3946.585, 3957.07, 9974.0))
        # it switched the 15-minute chart to 5 minutes, read, and put it back
        self.assertEqual(self.tv.switches, [("resolution", "5"), ("symbol", "OANDA:XAUUSD"), ("resolution", "15")])
        self.assertEqual((self.tv.symbol, self.tv.resolution), ("OANDA:XAUUSD", "15"))

    def test_other_symbol_and_large_reply(self):
        bars = TV.fetch(I.get("EURUSD"), 5, self.cfg)
        self.assertEqual(len(bars), 2500)
        self.assertEqual((self.tv.symbol, self.tv.resolution), ("OANDA:XAUUSD", "15"))

    def test_no_switch_when_forbidden(self):
        cfg = store.deep_merge(self.cfg, {"tradingview": {"switch_chart": False}})
        with self.assertRaises(TV.TVError):
            TV.fetch(I.get("XAUUSD"), 5, cfg)
        self.assertEqual(self.tv.switches, [])

    def test_unreachable(self):
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
        s.close()
        cfg = store.deep_merge(self.cfg, {"tradingview": {"port": port}})
        with self.assertRaises(TV.TVError) as e:
            TV.fetch(I.get("XAUUSD"), 5, cfg)
        self.assertIn("remote-debugging-port", str(e.exception))

    def test_scanner_and_plan_on_real_gold(self):
        rc, out = run(scan.main, ["tv"])
        self.assertEqual(rc, 0, out)
        self.assertIn("CONNECTED: chart shows OANDA:XAUUSD", out)
        self.assertIn("pack instrument: XAUUSD", out)
        rc, out = run(scan.main, ["--symbols", "XAUUSD", "--range", "ny", "--setup", "both", "--source", "tradingview",
                                  "--now", "2026-11-02 20:08", "--write"])
        self.assertEqual(rc, 0, out)
        self.assertIn("LONG at 09:35 NY (20:05 IST), close 3957.07", out)
        self.assertIn("3897.11-3950.73", out)
        rc, out = run(planc.main, ["make", "XAUUSD", "--range", "ny", "--source", "cache", "--now", "2026-11-02 20:08", "--write"])
        self.assertEqual(rc, 0, out)
        pl = store.read_json(store.path("plan.json"))
        self.assertEqual((pl["entry"], pl["stop"]), (3957.07, 3923.92))
        self.assertEqual([t["price"] for t in pl["targets"]], [3990.22, 4023.37, 4056.52])
        rc, out = run(planc.main, ["draw"])
        self.assertEqual(rc, 0, out)
        kinds = [s[0] for s in self.tv.shapes]
        self.assertEqual(kinds, ["rectangle"] + ["horizontal_line"] * 5)
        box = self.tv.shapes[0][1]
        self.assertEqual([(p["time"], p["price"]) for p in box], [(1793625600, 3950.73), (1793627400, 3897.11)])
        self.assertEqual([s[1][0]["price"] for s in self.tv.shapes[1:]], [3957.07, 3923.92, 3990.22, 4023.37, 4056.52])
        self.assertIn("Stop 3923.92", self.tv.shapes[2][2]["text"])


if __name__ == "__main__":
    unittest.main()

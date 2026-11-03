"""TradingView source: a fake TradingView DevTools endpoint (HTTP /json/list plus a
websocket that answers Runtime.evaluate) stands in for TradingView Desktop.

The bars it serves for OANDA:XAUUSD are real: OANDA gold 5-minute bars from
TradingView on 2 Nov 2026, 08:00-09:35 New York (tests/fixtures).
"""

import contextlib
import io
import json
import os
import shutil
import socket
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "fx-core"))

from fxcore import bars as B, instruments as I, store, tradingview as TV  # noqa: E402
from test_pack import load_script  # noqa: E402
from _faketv import FakeTV  # noqa: E402

scan = load_script("fx-scanner/scan.py")
planc = load_script("fx-entry-exit/plan.py")

def real_gold():
    with open(os.path.join(HERE, "fixtures", "XAUUSD-oanda-5m-2026-11-02.csv")) as f:
        return [list(b) for b in B.parse_csv_text(f.read())]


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
        rc, out = run(planc.main, ["make", "XAUUSD", "--setup", "break", "--range", "ny", "--source", "cache", "--now", "2026-11-02 20:08", "--write"])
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
        # a second draw replaces the pack's six drawings and leaves the user's own alone
        self.tv.shapes.insert(0, ("trend_line", [], {}, "mine"))
        rc, out = run(planc.main, ["draw"])
        self.assertEqual(rc, 0, out)
        self.assertIn("removed the 6 drawings", out)
        self.assertEqual(len(self.tv.shapes), 7)
        self.assertEqual(self.tv.shapes[0][3], "mine")
        rc, out = run(planc.main, ["draw", "--keep"])
        self.assertEqual(len(self.tv.shapes), 13)


if __name__ == "__main__":
    unittest.main()

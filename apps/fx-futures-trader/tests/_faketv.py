"""A fake TradingView Desktop DevTools endpoint (HTTP /json/list plus a websocket
that answers Runtime.evaluate). Used by the tests and by the Trading Console's
--demo mode. Not used against a real TradingView."""

import base64
import hashlib
import json
import re
import socketserver
import struct
import threading

GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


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
        if "removeEntity" in expr:
            dec = json.JSONDecoder()
            want = dec.raw_decode(expr, expr.index("var want=") + len("var want="))[0]
            before = len(self.shapes)
            self.shapes = [x for x in self.shapes if x[3] not in want]
            return before - len(self.shapes)
        if "getAllShapes" in expr and "create" not in expr:
            return [x[3] for x in self.shapes]
        if "createMultipointShape" in expr or "createShape" in expr:
            dec = json.JSONDecoder()
            pts = dec.raw_decode(expr, expr.index('[{"time"'))[0]
            opts = dec.raw_decode(expr, expr.index('{"shape"'))[0]
            self.next_id = getattr(self, "next_id", 0) + 1
            self.shapes.append((opts["shape"], pts, opts["overrides"], "s%d" % self.next_id))
            return None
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

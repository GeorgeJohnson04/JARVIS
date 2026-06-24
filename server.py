"""
J.A.R.V.I.S. interface server
==============================
A zero-dependency local server that streams Claude Code's actions to a
real-time HUD in your browser.

  * GET  /            -> the HUD (static files from ./public)
  * GET  /stream      -> Server-Sent Events stream of live activity
  * POST /event       -> ingest a single activity event (used by hooks/demo)
  * POST /clear       -> wipe the on-screen console

Run:  python server.py        (then open http://localhost:4321)
"""

import json
import os
import queue
import sys
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

PORT = int(os.environ.get("JARVIS_PORT", "4321"))
ROOT = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(ROOT, "public")

# Live SSE subscribers + a small replay buffer so a fresh browser tab
# immediately sees recent context instead of a blank screen.
_clients = []
_clients_lock = threading.Lock()
_history = deque(maxlen=250)

MIME = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
}


def broadcast(event):
    """Stamp an event and fan it out to every connected HUD."""
    event.setdefault("id", f"{int(time.time() * 1000)}-{os.urandom(3).hex()}")
    event.setdefault("ts", int(time.time() * 1000))
    _history.append(event)
    with _clients_lock:
        targets = list(_clients)
    for q in targets:
        try:
            q.put_nowait(event)
        except Exception:
            pass


def _sse(event):
    return ("data: " + json.dumps(event) + "\n\n").encode("utf-8")


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):  # silence default request logging
        pass

    # ----- helpers -------------------------------------------------------
    def _send(self, code, body=b"", ctype="text/plain; charset=utf-8"):
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        try:
            self.wfile.write(body)
        except OSError:
            pass

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", "0")
        self.end_headers()

    # ----- routing -------------------------------------------------------
    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/stream":
            return self._stream()
        return self._static(path)

    def do_POST(self):
        path = urlparse(self.path).path
        # Always read the full body so a keep-alive connection isn't left
        # with leftover bytes that corrupt the next request on the socket.
        length = int(self.headers.get("Content-Length", 0) or 0)
        raw = self.rfile.read(length) if length else b""
        if path == "/event":
            try:
                broadcast(json.loads(raw or b"{}"))
                return self._send(200, "ok")
            except Exception:
                return self._send(400, "bad json")
        if path == "/clear":
            _history.clear()
            broadcast({"type": "system", "kind": "clear", "title": "Console cleared"})
            return self._send(200, "ok")
        return self._send(404, "not found")

    # ----- SSE stream ----------------------------------------------------
    def _stream(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()

        q = queue.Queue()
        with _clients_lock:
            snapshot = list(_history)
            _clients.append(q)
        try:
            self.wfile.write(b"retry: 2000\n\n")
            for e in snapshot:
                self.wfile.write(_sse(e))
            self.wfile.flush()
            while True:
                try:
                    e = q.get(timeout=15)
                    self.wfile.write(_sse(e))
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")  # keep the pipe warm
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            with _clients_lock:
                if q in _clients:
                    _clients.remove(q)

    # ----- static files --------------------------------------------------
    def _static(self, path):
        if path == "/":
            path = "/index.html"
        # prevent directory traversal
        safe = os.path.normpath(path).lstrip("\\/").replace("..", "")
        full = os.path.join(PUBLIC, *safe.split("/"))
        if not os.path.isfile(full):
            return self._send(404, "not found")
        ext = os.path.splitext(full)[1].lower()
        try:
            with open(full, "rb") as f:
                body = f.read()
        except OSError:
            return self._send(404, "not found")
        self._send(200, body, MIME.get(ext, "application/octet-stream"))


def main():
    try:  # never let a console codepage crash startup
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    os.makedirs(PUBLIC, exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    server.daemon_threads = True
    banner = f"""
  +--------------------------------------------------+
  |   J . A . R . V . I . S .   interface online     |
  |                                                  |
  |   ->  http://localhost:{PORT}{' ' * (25 - len(str(PORT)))}|
  |                                                  |
  |   Streaming Claude Code activity in real time.   |
  |   Press Ctrl+C to shut down.                     |
  +--------------------------------------------------+
"""
    print(banner)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  J.A.R.V.I.S. going offline. Goodbye, sir.\n")
        server.shutdown()


if __name__ == "__main__":
    main()

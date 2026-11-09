"""Tiny HTTP server: POST /convert with a .pptx body, returns the PDF."""
import os
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BYTES = 50 * 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self._reply(200, b"ok", "text/plain")

    def do_POST(self):
        if self.path != "/convert":
            return self._reply(404, b"not found", "text/plain")
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BYTES:
            return self._reply(413, b"bad size", "text/plain")
        with tempfile.TemporaryDirectory() as tmp:
            src = os.path.join(tmp, "deck.pptx")
            with open(src, "wb") as f:
                remaining = length
                while remaining:
                    chunk = self.rfile.read(min(remaining, 1 << 20))
                    if not chunk:
                        break
                    f.write(chunk)
                    remaining -= len(chunk)
            try:
                subprocess.run(
                    ["soffice", "--headless", "--norestore", f"-env:UserInstallation=file://{tmp}/profile",
                     "--convert-to", "pdf", "--outdir", tmp, src],
                    check=True, timeout=180, capture_output=True,
                )
            except subprocess.CalledProcessError as e:
                return self._reply(500, e.stderr[-500:] or b"convert failed", "text/plain")
            except subprocess.TimeoutExpired:
                return self._reply(504, b"convert timed out", "text/plain")
            out = os.path.join(tmp, "deck.pdf")
            if not os.path.exists(out):
                return self._reply(500, b"no output", "text/plain")
            with open(out, "rb") as f:
                self._reply(200, f.read(), "application/pdf")

    def _reply(self, status, body, ctype):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()

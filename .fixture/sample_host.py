from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from time import sleep


class PracticeHost(SimpleHTTPRequestHandler):
    def do_GET(self):
        path = self.path.partition("?")[0]
        if path.endswith("geometry.svg"):
            sleep(.22)
        try:
            super().do_GET()
        except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError):
            pass

    def end_headers(self):
        if self.path.partition("?")[0].endswith(".svg"):
            self.send_header("Cache-Control", "public, max-age=86400")
        super().end_headers()


if __name__ == "__main__":
    public = Path(__file__).resolve().parent / "release"
    handler = partial(PracticeHost, directory=str(public))
    with ThreadingHTTPServer(("127.0.0.1", 8765), handler) as host:
        print("http://127.0.0.1:8765/", flush=True)
        host.serve_forever()

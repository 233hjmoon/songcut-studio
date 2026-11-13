import socket
import subprocess
import sys
import time
import unittest
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]

class NoConsoleTests(unittest.TestCase):
    def test_server_serves_requests_without_standard_streams(self):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        code = 'import sys,runpy; sys.stdout=None; sys.stderr=None; sys.argv=["server.py","--port",sys.argv[1]]; runpy.run_path("server.py",run_name="__main__")'
        process = subprocess.Popen([sys.executable, "-B", "-c", code, str(port)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            deadline = time.monotonic() + 3
            error = None
            while time.monotonic() < deadline:
                try:
                    with urlopen(f"http://127.0.0.1:{port}/", timeout=1) as response:
                        self.assertEqual(response.status, 200)
                        self.assertIn(b"<!doctype html>", response.read().lower())
                    error = None
                    break
                except (OSError, ConnectionError) as exc:
                    error = exc
                    if process.poll() is not None:
                        break
                    time.sleep(.1)
            self.assertIsNone(error, f"server returned no HTTP response: {error}")
            self.assertIsNone(process.poll(), "server exited prematurely")
            with urlopen(f"http://127.0.0.1:{port}/api/status", timeout=2) as response:
                self.assertEqual(response.status, 200)
        finally:
            process.terminate()
            process.wait(timeout=5)

if __name__ == "__main__":
    unittest.main()

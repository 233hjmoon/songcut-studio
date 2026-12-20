"""Private loopback transport for the Windows host; stdio belongs to the host."""
import os
from pathlib import Path
import secrets
import sys
import threading
from http.cookies import SimpleCookie, CookieError
from urllib.parse import urlsplit, unquote

ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
sys.path.insert(0, str(ROOT))
os.environ["SONGCUT_FFMPEG"] = str(ROOT / "runtime/ffmpeg/ffmpeg.exe")
import server as backend

key = secrets.token_hex(32)
class PrivateHandler(backend.Handler):
    def parse_request(self):
        if not super().parse_request():
            return False
        host = "127.0.0.1:%d" % self.server.server_port
        try:
            cookies = SimpleCookie(self.headers.get("Cookie", ""))
            permitted = (
                self.headers.get("Host") == host
                and self.headers.get("Origin", "http://" + host) == "http://" + host
                and "sc_session" in cookies
                and secrets.compare_digest(cookies["sc_session"].value, key)
            )
        except (CookieError, TypeError, ValueError):
            permitted = False
        if not permitted:
            self.send_error(403)
            return False
        base = unquote(urlsplit(self.path).path).replace("\\", "/")
        if base.startswith("/api/"):
            if base.rstrip("/") == "/api/shutdown":
                self.send_error(403)
                return False
        elif base != "/":
            try:
                rel = Path(self.translate_path(self.path)).resolve().relative_to(ROOT)
                if not ((len(rel.parts)==1 and rel.suffix.lower() in
                         {".js",".html",".css",".json",".png",".wav",".txt"}) or
                        (len(rel.parts)==2 and rel.parts[0]=="rain-fonts" and
                         rel.suffix.lower() in {".ttf",".otf",".txt"})):
                    raise ValueError
            except (OSError, ValueError):
                self.send_error(404)
                return False
        return True

    def end_headers(self):
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        super().end_headers()

    def log_message(self,*args):
        pass

    def guess_type(self,path):
        # File associations in the Windows registry vary by machine.
        return {".js":"text/javascript",".css":"text/css",".html":"text/html",
                ".json":"application/json",".ttf":"font/ttf",".wav":"audio/wav"}.get(
                    Path(path).suffix.lower()) or super().guess_type(path)

def run():
    if not backend.find_ffmpeg() or not Path(os.environ["SONGCUT_FFMPEG"]).is_file():
        raise RuntimeError("FFmpeg missing")
    # Keep the lifetime pipe private. FFmpeg can otherwise block while polling
    # the same stdin pipe that the shutdown watcher is reading on Windows.
    import ctypes, msvcrt
    ctl = os.fdopen(os.dup(sys.stdin.fileno()), "rb", buffering=0)
    with open(os.devnull,"rb") as null:
        os.dup2(null.fileno(), sys.stdin.fileno(), inheritable=False)
    set_handle=ctypes.WinDLL("kernel32",use_last_error=True).SetStdHandle
    set_handle.argtypes=(ctypes.c_ulong, ctypes.c_void_p)
    if not set_handle(-10, msvcrt.get_osfhandle(0)):
        raise ctypes.WinError(ctypes.get_last_error())
    port=int(sys.argv[1])
    try:
        instance=backend.SingleInstanceServer(("127.0.0.1",port or 18772),PrivateHandler)
    except OSError:
        if port:
            print("PORT_IN_USE",flush=True)
            return
        instance=backend.SingleInstanceServer(("127.0.0.1",0),PrivateHandler)
    with instance:
        def watch():
            try:
                ctl.read(1)
            finally:
                backend.shutdown_studio(instance)
        threading.Thread(target=watch,daemon=True).start()
        threading.Thread(target=backend.reap_stale_jobs,daemon=True).start()
        print("READY",instance.server_port,key,flush=True)
        instance.serve_forever(poll_interval=.1)
if __name__ == "__main__":
    run()

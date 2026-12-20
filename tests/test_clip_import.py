import hashlib
import http.client
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import time
import unittest

import server

FFMPEG = Path(__file__).resolve().parents[1] / "runtime/ffmpeg/ffmpeg.exe"


@unittest.skipUnless(FFMPEG.is_file(), "Requires bundled FFmpeg and FFprobe")
class RecordingImportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.prior = os.environ.get("SONGCUT_FFMPEG")
        os.environ["SONGCUT_FFMPEG"] = str(FFMPEG)
        cls.http = server.SingleInstanceServer(("127.0.0.1", 0), server.Handler)
        cls.thread = threading.Thread(target=cls.http.serve_forever,daemon=True)
        cls.thread.start()
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temp.name)

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.thread.join()
        cls.temp.cleanup()
        if cls.prior is None:
            del os.environ["SONGCUT_FFMPEG"]
        else:
            os.environ["SONGCUT_FFMPEG"] = cls.prior

    def request(self, route, data=None, headers=None, expected=200):
        port = self.http.server_port
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
        try:
            h = {"Origin": "http://localhost:"+str(port), **(headers or {})}
            if isinstance(data, dict):
                data = json.dumps(data).encode()
                h["Content-Type"] = "application/json"
            conn.request("GET" if data is None else "POST", route, data, h)
            res = conn.getresponse()
            raw = res.read()
            self.assertEqual(res.status,expected,(route,raw[:200]))
            if "application/json" in res.getheader("Content-Type",""):
                return json.loads(raw)
            return raw,dict(res.getheaders())
        finally:
            conn.close()

    def new(self,ext):
        job = self.request("/api/waveforms",{"kind":"source","container":ext})
        route = "/api/waveforms/"+job["id"]
        self.addCleanup(self.request,route+"/cancel",b"")
        return route

    def wait_state(self,route):
        for _ in range(200):
            res = self.request(route+"/status")
            if res["state"] in ("done","error","cancelled","ready"):
                return res
            time.sleep(.06)
        self.fail("preparation timed out")

    def make(self,ext,v="libx264",a="aac"):
        path=self.root/("source."+ext)
        cmd = [str(FFMPEG),"-v","error","-nostdin","-y","-f","lavfi","-i","testsrc2=s=160x90:r=25:d=2"]
        if a:
            cmd.extend(["-f","lavfi","-i","sine=f=220:d=2","-c:a",a])
        subprocess.run(cmd+["-c:v",v,str(path)],check=True,timeout=20)
        return path.read_bytes()

    def test_copy_range_wave_and_cut(self):
        for ext in ("flv","mkv","ts"):
            with self.subTest(ext=ext):
                raw=self.make(ext)
                route=self.new(ext)
                self.request(route+"/media",raw)
                self.request(route+"/prepare",b"")
                status=self.wait_state(route)
                self.assertEqual(status["state"],"ready",status)
                self.assertEqual(status["conversion"],"copy")
                url=route+"/preview.mp4"
                buf,h=self.request(url,headers={"Range":"bytes=0-23"},expected=206)
                self.assertIn(b"ftyp",buf)
                self.assertEqual(len(buf),24)
                self.assertEqual(h["Content-Type"],"video/mp4")
                self.assertTrue(h["Content-Range"].startswith("bytes 0-23/"))
                whole,_=self.request(url)
                self.assertEqual(self.request(url,headers={"Range":"bytes=-12"},expected=206)[0],whole[-12:])
                self.request(url,headers={"Range":"bytes=999999999-"},expected=416)
                self.request(route+"/finish",b"")
                self.assertTrue(self.wait_state(route)["waveform"]["hasAudio"])
                segment=self.request("/api/clips",{"start":.2,"end":1.3,"waveformSources":{"source":route.split("/")[-1]}})
                self.assertTrue(segment["sourceReady"])
                clip="/api/clips/"+segment["id"]
                self.request(clip+"/finish",b"")
                self.assertEqual(self.wait_state(clip)["state"],"done")
                self.assertGreater(len(self.request(clip+"/download")[0]),1000)
                self.assertEqual(hashlib.sha256((self.root/("source."+ext)).read_bytes()).digest(),hashlib.sha256(raw).digest())

    def test_compatibility_and_silent_video(self):
        for v,a,conversion in (("libx264","pcm_s16le","audio"),("mpeg4","aac","video"),("mpeg4","pcm_s16le","both"),("libx264",None,"copy")):
            with self.subTest(conversion=conversion):
                route=self.new("mkv")
                self.request(route+"/media",self.make("mkv",v,a))
                self.request(route+"/prepare",b"")
                status=self.wait_state(route)
                self.assertEqual(status.get("conversion"),conversion,status)
                self.assertEqual(status["state"],"ready")
                self.request(route+"/finish",b"")
                self.assertEqual(self.wait_state(route)["waveform"]["hasAudio"],bool(a))

    def test_invalid_and_cancelled_input(self):
        self.request("/api/waveforms",{"kind":"source","container":"other"},expected=400)
        route=self.new("flv")
        self.request(route+"/media",b"bad data")
        self.request(route+"/prepare",b"")
        self.assertEqual(self.wait_state(route)["state"],"error")
        self.request(route+"/preview.mp4",expected=404)
        route=self.new("ts")
        self.request(route+"/media",self.make("ts"))
        self.request(route+"/prepare",b"")
        self.request(route+"/cancel",b"")
        self.assertEqual(self.wait_state(route)["state"],"cancelled")
        self.request(route+"/preview.mp4",expected=404)

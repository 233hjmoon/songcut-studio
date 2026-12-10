import io
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from direct_video import direct_video_command
from layout_fast_export import build_fast_assets, build_fast_command
from studio_fonts import StudioFonts
import server


class ExportReliabilityTests(unittest.TestCase):
    def test_production_subtitle_graph_uses_task_font_directory(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            job = {
                "path": path, "source": path / "media.mp4", "duration": 1,
                "use_video": False, "project": {"theme": "flow-player", "lyrics": []},
            }
            assets = build_fast_assets(job)
            job["fonts"] = StudioFonts(sizes={"lyric": 150})
            command = build_fast_command(job, "ffmpeg", 30, assets)
            self.assertNotIn("fontsdir=", command[command.index("-filter_complex") + 1])
            job["fonts"] = StudioFonts({"lyric": "sample"}, {"sample": (path / "sample.ttf", "Sample")})
            for fps in (30, 60):
                command = build_fast_command(job, "ffmpeg", fps, assets)
                graph = command[command.index("-filter_complex") + 1]
                self.assertIn("ass=layout-lyrics.ass:fontsdir=fonts", graph)
                self.assertIn("ass=layout-progress.ass:fontsdir=fonts", graph)
            job.update(use_video=True, placement={"dx": 0, "dy": 0, "dw": 643, "dh": 643})
            command = direct_video_command(job, "ffmpeg")
            self.assertIn("ass=lyrics.ass:fontsdir=fonts", command[command.index("-filter_complex") + 1])

    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        self.recording = root / "recording.webm"
        self.recording.touch()
        self.job = {
            "path": root, "state": "recording", "lock": threading.Lock(),
            "uploading": False, "recorded_chunks": 0, "recorded_bytes": 0,
        }
        self.handler = object.__new__(server.Handler)

    def chunk(self, data, length=None, on_response=lambda *_: None):
        self.handler.headers = {"Content-Length": str(len(data) if length is None else length)}
        self.handler.rfile = io.BytesIO(data)
        self.handler._send_json = on_response
        self.handler._append_recording_chunk(self.job)

    def finish(self, **summary):
        body = json.dumps(summary).encode()
        self.handler.headers = {"Content-Length": str(len(body))}
        self.handler.rfile = io.BytesIO(body)
        self.handler._finish_recording(self.job)

    def test_finish_can_start_during_last_chunk_acknowledgment(self):
        calls = []

        def on_response(status, payload):
            calls.append((status, payload))
            if "received" in payload:
                self.assertFalse(self.job["uploading"])
                self.assertEqual(self.recording.read_bytes(), b"abc")
                self.finish(chunks=1, bytes=3)

        with patch.object(server, "find_ffmpeg", return_value="ffmpeg"), patch.object(server, "convert_recording_job") as convert:
            self.chunk(b"abc", on_response=on_response)
            self.job["thread"].join(timeout=2)
            convert.assert_called_once()
        self.assertEqual(self.job["state"], "converting")
        self.assertEqual(calls, [(200, {"received": 3}), (200, {"state": "converting"})])

    def test_empty_and_mismatched_recordings_are_distinguished(self):
        with self.assertRaisesRegex(ValueError, "浏览器未录到有效数据"):
            self.finish(chunks=0, bytes=0)
        self.chunk(b"abc")
        with self.assertRaisesRegex(ValueError, "录制片段数量或字节数不匹配"):
            self.finish(chunks=2, bytes=4)
        self.assertEqual(self.job["state"], "recording")

    def test_aborted_append_rolls_back_before_retry(self):
        self.chunk(b"abc")
        with self.assertRaisesRegex(ValueError, "录制片段上传中断"):
            self.chunk(b"de", length=3)
        self.assertFalse(self.job["uploading"])
        self.assertEqual(self.recording.read_bytes(), b"abc")
        self.chunk(b"def")
        self.assertEqual(self.recording.read_bytes(), b"abcdef")
        self.assertEqual((self.job["recorded_chunks"], self.job["recorded_bytes"]), (2, 6))


if __name__ == "__main__":
    unittest.main()

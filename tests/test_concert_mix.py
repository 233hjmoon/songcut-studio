from array import array
from math import sin, cos, hypot, tau
from pathlib import Path
import os
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch

from clip_media import precise_clip_command
from concert_mix import save_result, validate_mix

FFMPEG = Path(os.environ.get("SONGCUT_FFMPEG", Path(__file__).resolve().parents[1] / "runtime/ffmpeg/ffmpeg.exe"))


def block(**kw):
    return dict({"at": 0, "offset": 0, "len": 1, "track": 0, "gain": 1,
                 "fi": 0, "fo": 0, "points": []}, **kw)


class ConcertTests(unittest.TestCase):
    def test_invalid_parameters(self):
        for fields in ({"track": True}, {"offset": 2}, {"len": float("inf")}, {"gain": float("nan")},
                       {"at": 1.5}, {"fo": -1}, {"fi": 1.1}, {"points": [[0, 1], [0, 0]]},
                       {"points": [[1, 1.5]]}, {"points": [[1, 0], [.5, .1]]}):
            with self.subTest(**fields), self.assertRaises(ValueError):
                validate_mix([block(**fields)], 2, 2)
        with self.assertRaises(ValueError):
            validate_mix([block()] * 129, 2, 2)

    def test_results_stay_in_batch_and_never_overwrite(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(Path, "home", return_value=Path(folder)):
            job = {"path": Path(folder), "lock": threading.Lock(), "state": "done"}
            with self.assertRaises(ValueError):
                save_result(job, "../other", "name")
            batch = "20260101-123456-bead0001"
            for value in (b"A", b"B"):
                (Path(folder) / "output.mp4").write_bytes(value)
                job["state"] = "done"
                path = save_result(job, batch, "../演唱/会?")
                self.assertEqual(path.parent, Path(folder) / "Downloads" / "歌切制作台" / batch)
            self.assertEqual(sorted(p.read_bytes() for p in path.parent.glob("*.mp4")), [b"A", b"B"])

    @unittest.skipUnless(FFMPEG.exists(), "no bundled FFmpeg")
    def test_audio_after_seek_gap_and_fades(self):
        # The original changes from 440 Hz to 660 Hz across the removed region.
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            source, extra = path / "video.mkv", path / "extra.wav"

            def run(args):
                return subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                      check=True, timeout=45).stdout
            def make(*args):
                return run([str(FFMPEG), "-v", "error", "-nostdin", *args])

            make("-f", "lavfi", "-i", "color=s=96x54:r=30:d=4",
                 "-f", "lavfi", "-i", r"aevalsrc=0.12*sin(2*PI*if(lt(t\,2)\,440\,660)*t):d=4",
                 "-c:v", "libx264", "-c:a", "pcm_s16le", str(source))
            make("-f", "lavfi", "-i", "sine=f=880:d=2", str(extra))
            items = [block(), block(at=1, offset=2),
                     block(track=2, at=.3, len=1.6, fi=.2, fo=.2,
                           points=[[0, 1], [.6, 1], [.8, 0], [1, 1]])]
            job = dict(path=path, source=source, clip_start=1, clip_source_duration=3,
                       duration=2, kept=[(1, 2), (3, 4)], mix2=extra, mix=validate_mix(items, 2, 3))
            run(precise_clip_command(FFMPEG, job, True))
            data = array("h", make("-i", str(path / "output.mp4"), "-vn", "-ac", "1", "-ar", "8000",
                                   "-f", "s16le", "pipe:1"))
            def amplitude(t, freq):
                samples = data[int(8000*t):int(8000*t)+400]
                return hypot(*(sum(x*fn(tau*freq*i/8000) for i, x in enumerate(samples))
                               for fn in (sin, cos))) / 400
            self.assertAlmostEqual(len(data) / 8000, 2, delta=.04)
            self.assertGreater(amplitude(.8, 440), 800)
            self.assertLess(amplitude(1.2, 440), 150)
            self.assertGreater(amplitude(1.2, 660), 800)
            full = amplitude(.65, 880)
            self.assertGreater(full, 800)
            for t in (.1, .3, 1.08, 1.85):
                self.assertLess(amplitude(t, 880), .32 * full)

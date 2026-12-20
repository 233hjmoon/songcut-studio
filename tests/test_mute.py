from array import array
from math import cos, sin, tau, hypot
from pathlib import Path
import subprocess
import tempfile
import unittest
from concert_mix import validate_mix, validate_mutes
from clip_media import clip_job_command

FF = Path(__file__).resolve().parents[1] / "runtime/ffmpeg/ffmpeg.exe"


class MuteTests(unittest.TestCase):
    def test_bounds(self):
        for data in [True, [], [[], []], "x"] + [[m, [], []] for m in (
                [[0, 0]], [[0, 4]], [[False, 1]], [[0, float("nan")]], [[1, 2], [.5, .7]])]:
            with self.assertRaises(ValueError):
                validate_mutes(data, 2)
        self.assertFalse(validate_mutes(None, 2))

    @unittest.skipUnless(FF.exists(), "no bundled FFmpeg")
    def test_silence_and_independent_tracks(self):
        def run(cmd):
            result = subprocess.run(cmd, capture_output=True, timeout=30)
            self.assertEqual(result.returncode, 0, result.stderr)
            return result.stdout

        def ff(*args):
            return run([str(FF), "-v", "error", "-nostdin", *args])

        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            src = path / "in.mkv"
            ff("-f", "lavfi", "-i", "color=s=96x54:r=30:d=4", "-f", "lavfi", "-i", "sine=f=440:d=4",
               "-c:v", "libx264", "-c:a", "pcm_s16le", str(src))
            for f in (880, 1320):
                ff("-f", "lavfi", "-i", f"sine=f={f}:d=3", str(path / f"{f}.wav"))
            job = dict(path=path, source=src, duration=2, clip_start=1, clip_source_duration=2,
                       kept=[(1, 3)], mutes=validate_mutes([[[.4, .8]], [], []], 2))

            def check(freq, muted, audible):
                samples = array("h", ff("-i", str(path / "output.mp4"), "-vn", "-ac", "1",
                                        "-ar", "8000", "-f", "s16le", "pipe:1"))
                self.assertAlmostEqual(len(samples)/8000, 2, delta=.04)

                def amp(t):
                    window = samples[int(t*8000):int(t*8000)+400]
                    return hypot(*(sum(x*fn(tau*freq*i/8000) for i, x in enumerate(window))
                                   for fn in (sin, cos))) / 400
                self.assertLess(amp(muted), 80)
                for t in audible:
                    self.assertGreater(amp(t), 700)

            run(clip_job_command(job, FF))
            check(440, .5, [.2, 1.1])
            run(clip_job_command(dict(job, ordered=True, kept=[(2, 3), (1, 2)]), FF))
            check(440, .5, [.2, 1.1])
            run(clip_job_command(dict(job, accompaniment=path/"880.wav", accompaniment_start=.15), FF))
            check(880, .5, [.2, 1.1])
            blocks = [dict(track=i, at=.1, offset=.2, len=1.8, gain=.9, fi=.1, fo=.1, points=[]) for i in range(3)]
            job.update(mix=validate_mix(blocks, 2, 2), mix1=path/"880.wav", mix2=path/"1320.wav",
                       mutes=validate_mutes([[[.4, .8]], [[.9, 1.3]], [[1.4, 1.8]]], 2))
            run(clip_job_command(job, FF))
            check(440, .5, [1, 1.5])
            check(880, 1, [.5, 1.5])
            check(1320, 1.5, [.5, 1])

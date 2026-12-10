from array import array
from io import BytesIO
import unittest

from pathlib import Path
from tempfile import TemporaryDirectory

from clip_waveform import SAMPLE_RATE, bucket_peaks, build_peak_index, indexed_window


class ClipWaveformTests(unittest.TestCase):
    def test_zoom_separates_transients_in_same_overview_bin(self):
        samples = array("h", [0]) * (6*SAMPLE_RATE)
        samples[3*SAMPLE_RATE + 100] = 24000
        samples[3*SAMPLE_RATE + 2500] = -32000
        with TemporaryDirectory() as folder:
            job = {"path": Path(folder), "duration": 6, "state": "analysing"}
            build_peak_index(job, BytesIO(samples.tobytes()))
            overview = indexed_window(job, 0, 6, 2)
            detail = indexed_window(job, 3, 4, 80)
        self.assertEqual(sum(v > .5 for v in overview["peaks"]), 1)
        self.assertEqual(sum(v > .5 for v in detail["peaks"]), 2)
        self.assertLessEqual(detail["step"], .02)

    def test_silence_and_negative_peaks(self):
        data = array("h", [0, 0, 1024, -16384, 32767, -32768, 0])
        self.assertEqual(list(bucket_peaks(BytesIO(data.tobytes()), 2)), [0, .5, 1, 0])

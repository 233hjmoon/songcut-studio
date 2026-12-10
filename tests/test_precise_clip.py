from pathlib import Path
import unittest

from clip_media import kept_ranges, precise_clip_command


class PreciseClipTests(unittest.TestCase):
    def test_kept_ranges_use_source_time_and_sorted_cuts(self):
        self.assertEqual(kept_ranges(12, 19, [[16, 17], [13.5, 14]]),
                         [(12, 13.5), (14, 16), (17, 19)])

    def test_invalid_cuts(self):
        for cuts in ([[11, 13]], [[13, 15], [14, 16]], [[12, 16]],
                     [[14, 19]], [[13, 12]], [[13, 13.02]], [[float("nan"), 16]]):
            with self.subTest(cuts=cuts), self.assertRaises(ValueError):
                kept_ranges(12, 19, cuts)

    def test_replacement_maps_only_accompaniment_audio(self):
        job = {"path": Path("test"), "source": "capture.mp4", "clip_start": 10,
               "clip_source_duration": 5, "duration": 4, "kept": [(10, 12), (13, 15)],
               "accompaniment": "instrumental.wav", "accompaniment_start": .375}
        args = precise_clip_command("ffmpeg", job, original_audio=True)
        graph = args[args.index("-filter_complex") + 1]
        self.assertIn("[1:a:0]", graph)
        self.assertNotIn("[0:a:0]", graph)
        self.assertIn("concat=n=2:v=1:a=0", graph)
        self.assertIn("trim=start=3.000000:end=5.000000", graph)
        self.assertIn("0.375000", args)

    def test_delayed_accompaniment_inserts_silence_without_negative_input_seek(self):
        job = {"path": Path("test"), "source": "capture.mp4", "clip_start": 4,
               "clip_source_duration": 3, "duration": 3, "kept": [(4, 7)],
               "accompaniment": "instrumental.wav", "accompaniment_start": -.32}
        args = precise_clip_command("ffmpeg", job, original_audio=True)
        self.assertIn("adelay=320:all=1", args[args.index("-filter_complex") + 1])
        self.assertNotIn("-0.320000", args)

    def test_without_accompaniment_the_original_audio_is_cut_too(self):
        job = {"path": Path("test"), "source": "capture.mp4", "clip_start": 0,
               "clip_source_duration": 5, "duration": 3, "kept": [(0, 1), (3, 5)]}
        args = precise_clip_command("ffmpeg", job, original_audio=True)
        graph = args[args.index("-filter_complex") + 1]
        self.assertIn("[0:a:0]", graph)
        self.assertIn("concat=n=2:v=1:a=1", graph)

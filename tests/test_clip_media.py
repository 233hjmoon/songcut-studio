from pathlib import Path
import unittest

from clip_media import parse_clip_bounds, clip_command


class ClipMediaTests(unittest.TestCase):
    def test_bounds_position_and_length(self):
        self.assertEqual(parse_clip_bounds(7200.125, 7320.625), (7200.125, 120.5))
        for first, last in ((5, 4), (-1, 1), (0, .01), (0, 3601), (float("nan"), 1), (1, float("inf"))):
            with self.subTest(first=first, last=last), self.assertRaises(ValueError):
                parse_clip_bounds(first, last)

    def test_command_reencodes_at_precise_start_and_preserves_optional_audio(self):
        directory = Path("test-clip")
        args = clip_command("ffmpeg", directory / "source.media", directory / "output.mp4", 20.125, 1.25)
        self.assertLess(args.index("-ss"), args.index("-i"))
        self.assertEqual(args[args.index("-ss") + 1], "20.125000")
        self.assertEqual(args[args.index("-t") + 1], "1.250000")
        self.assertIn("libx264", args)
        self.assertIn("0:a:0?", args)

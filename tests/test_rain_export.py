from pathlib import Path
import unittest
import server
from unittest.mock import patch
import launch_font_extension as launcher


class RainExportTests(unittest.TestCase):
    def test_audio_is_from_the_song_and_rain_is_not_reencoded(self):
        for fps in (30, 60):
            cmd = server.recording_command(dict(path=Path('test'), duration=4.1, rain_fps=fps), 'ffmpeg')
            self.assertEqual(cmd[cmd.index('-r') + 1], str(fps))
            self.assertIn('1:a:0', cmd)
            self.assertIn(str(Path('test')/'source.media'),cmd)
            self.assertEqual(cmd[cmd.index('-c:v')+1], 'copy')
            self.assertEqual(cmd[cmd.index('-t')+1], '4.100000')

    def test_only_rain_realtime_recording_is_trimmed(self):
        job=dict(path=Path('test'), duration=4.1)
        self.assertNotIn('-t',server.recording_command(job,'ffmpeg'))
        cmd=server.recording_command(dict(job,rain_record=True),'ffmpeg')
        self.assertIn('-t',cmd)
        self.assertIn('0:a:0?',cmd)

    def test_launcher_rejects_server_without_rain(self):
        old=dict(studioBuild=launcher.BUILD_ID,waveformDetail=1,fontSizeEngine=1,
                 liubaiEngine=1,orderedClipEngine=1,hydrogenLyricLayout=2)
        with patch.object(launcher,'read_local_status',return_value=old):
            self.assertFalse(launcher.is_pilot())


from io import BytesIO
import json
import unittest
from unittest.mock import patch

import launch_font_extension as launcher


def reply(data):
    return BytesIO(json.dumps(data).encode())


class LauncherRuntimeTests(unittest.TestCase):
    def test_new_files_do_not_make_old_running_server_current(self):
        def request(url, **_):
            if url.endswith("/font-extension-info.json"):
                return reply({"id": "songcut-concert-rc6"})
            return reply({"studioBuild": launcher.BUILD_ID, "waveformDetail": 1, "orderedClipEngine": 1, "fontSizeEngine": 1})

        with patch.object(launcher, "urlopen", side_effect=request):
            self.assertFalse(launcher.is_pilot())

    def test_pre_import_server_needs_restart(self):
        old = {"studioBuild": launcher.BUILD_ID, "concertEngine": 1, "waveformEngine": 1,
               "waveformDetail": 1, "fontSizeEngine": 1, "orderedClipEngine": 1,
               "hydrogenLyricLayout": 2, "liubaiEngine": 1, "rainEngine": 1, "lyricSearchEngine": 1}
        with patch.object(launcher, "read_local_status", return_value=old):
            self.assertFalse(launcher.is_pilot())

    def test_current_process_reports_runtime_build(self):
        def request(url, **_):
            return reply({"id": "songcut-concert-rc6"} if url.endswith(".json") else
                         {"studioBuild": "songcut-concert-rc6", "concertEngine": 1, "recordingImport": 1, "muteRegions": 1, "clipTools": 1, "waveformEngine": 1, "waveformDetail": 1,
                          "fontSizeEngine": 1, "orderedClipEngine": 1, "hydrogenLyricLayout": 2, "liubaiEngine": 1, "rainEngine": 1, "lyricSearchEngine": 1})

        with patch.object(launcher, "urlopen", side_effect=request):
            self.assertTrue(launcher.is_pilot())

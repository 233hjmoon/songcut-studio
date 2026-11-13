import unittest
from unittest.mock import patch
import server

class MergedExportTests(unittest.TestCase):
    def test_custom_30fps_reports_missing_ass_support_before_creating_job(self):
        class FakeRequest:
            def _read_json(self):
                return {'duration':2,'times':[0],'useVideo':False,
                        'project':{'theme':'flow-player','lyrics':[],
                                   'layouts':{'flow-player':{'cover':{'x':30}}}}}
        with patch.object(server,'find_ffmpeg',return_value='ffmpeg'), patch.object(server,'ffmpeg_supports_ass',return_value=False):
            with self.assertRaisesRegex(ValueError,'ASS'):
                server.Handler._create_job(FakeRequest())

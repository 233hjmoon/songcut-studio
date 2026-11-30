"""Run only the isolated layout pilot, never the stable 8771 server."""
from pathlib import Path
import os
import runpy
import sys

root = Path(__file__).resolve().parent
os.chdir(root)
os.environ['SONGCUT_FFMPEG'] = str(root / 'runtime' / 'ffmpeg' / 'ffmpeg.exe')
sys.path.insert(0, str(root))
if '--port' not in sys.argv:
    sys.argv.extend(['--port', '8771'])
runpy.run_path(str(root / 'server.py'), run_name='__main__')

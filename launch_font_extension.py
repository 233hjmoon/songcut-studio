"""Open the isolated pilot using its bundled runtime."""
from pathlib import Path
import ctypes
import json
import socket
import subprocess
import time
import webbrowser
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
PORT = 8772
URL = f'http://localhost:{PORT}/'
LOCAL_URL = f'http://127.0.0.1:{PORT}/'
BUILD_ID = 'songcut-concert-rc6'


def read_local_status(path):
    try:
        with urlopen(LOCAL_URL + path, timeout=1) as response:
            result = json.load(response)
        return result if isinstance(result, dict) else {}
    except (OSError, ValueError):
        return {}


def is_pilot():
    status = read_local_status('api/status')
    required = {'studioBuild': BUILD_ID, 'concertEngine': 1, 'recordingImport': 1, 'muteRegions': 1, 'clipTools': 1, 'waveformDetail': 1, 'fontSizeEngine': 1, 'liubaiEngine': 1,
                'orderedClipEngine': 1, 'hydrogenLyricLayout': 2, 'rainEngine': 1, 'lyricSearchEngine': 1}
    return all(status.get(key) == version for key, version in required.items())


def main():
    if is_pilot():
        webbrowser.open(URL)
        return
    with socket.socket() as sock:
        if sock.connect_ex(('127.0.0.1', PORT)) == 0:
            identity = read_local_status('font-extension-info.json').get('id', '')
            if isinstance(identity, str) and identity.startswith('songcut-'):
                raise RuntimeError('8772 仍在运行旧后台。请先保存项目，在旧页面右上角关闭制作台，再双击启动录播剪辑 2.5。')
            raise RuntimeError('8772 端口已被其他程序占用。请关闭占用程序后再启动录播剪辑 2.5。')
    logs = ROOT / 'logs'
    logs.mkdir(exist_ok=True)
    with (logs / 'server.log').open('ab') as log:
        process = subprocess.Popen(
            [str(ROOT / 'runtime/python/python.exe'), '-B', str(ROOT / 'portable_launcher.py')],
            cwd=ROOT, stdout=log, stderr=log,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        )
    for _ in range(60):
        if is_pilot():
            webbrowser.open(URL)
            return
        if process.poll() is not None:
            break
        time.sleep(.2)
    raise RuntimeError('录播剪辑 2.5启动失败，请查看录播剪辑 2.5目录 logs/server.log。')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        ctypes.windll.user32.MessageBoxW(None, str(exc), '歌切制作台 · 录播剪辑 2.5', 0x10)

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
PORT = 8771
URL = f'http://localhost:{PORT}/'


def is_pilot():
    try:
        with urlopen(URL + 'font-extension-info.json', timeout=1) as response:
            return json.load(response).get('id') == 'songcut-font-studio-v3'
    except (OSError, ValueError):
        return False


def main():
    if is_pilot():
        webbrowser.open(URL)
        return
    with socket.socket() as sock:
        if sock.connect_ex(('127.0.0.1', PORT)) == 0:
            raise RuntimeError('8771 端口已被其他程序占用。请先关闭占用程序，再打开字体扩展版。稳定版仍可正常使用。')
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
    raise RuntimeError('字体扩展版启动失败，请查看字体扩展版目录 logs/server.log。')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        ctypes.windll.user32.MessageBoxW(None, str(exc), '歌切制作台 · 字体扩展版', 0x10)

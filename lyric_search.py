"""Online lyric lookup for Songcut Studio. No account, local library or audio access.

Adapted from jitwxs/163MusicLyrics, commit 91bb32e0cbb3f89ab3cbdbbfe0995a68bee2cfb8.
Copyright 2017 jitwxs@foxmail.com. Apache License 2.0, see 163MusicLyrics-LICENSE.txt.
Modified by Songcut Studio: Python port of single-track link handling, Soda's
guest track lookup, translation selection and KRC line conversion. No C# runtime,
login, SDK impersonation, song download or persistent search cache.
"""
import base64
import html
import json
import re
import threading
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

_NAMES = {"netease": "网易云音乐", "lrclib": "LRCLIB", "qq": "QQ 音乐", "soda": "汽水音乐"}
_ORIGINS = {
    "netease": "https://music.163.com",
    "lrclib": "https://lrclib.net",
    "soda": "https://beta-luna.douyin.com",
    "qq": "https://c.y.qq.com"
}
_LIMIT = 4 * 1024 * 1024
_CLIENT = "SongcutStudio/1.0 (https://github.com/233hjmoon/songcut-studio)"
_SLOTS = threading.BoundedSemaphore(4)


class LookupFailed(Exception):
    """A message safe to display without sending raw URLs or payloads to the browser."""


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def _fetch(source, path, **params):
    url = _ORIGINS[source] + path + ("?" + urlencode(params) if params else "")
    req = Request(url, headers={"User-Agent": _CLIENT, "Accept": "application/json", "Accept-Encoding": "identity"})
    try:
        with build_opener(_NoRedirect).open(req, timeout=8) as response:
            raw = response.read(_LIMIT + 1)
        if len(raw) > _LIMIT:
            raise LookupFailed("返回的内容过大，请缩小搜索范围。")
        return json.loads(raw)
    except HTTPError as exc:
        exc.close()
        if exc.code == 429:
            raise LookupFailed("请求过于频繁，请稍后再试。") from None
        if exc.code in (401, 403):
            raise LookupFailed("平台需要登录或拒绝了访问，请换来源或导入本地 LRC。") from None
        if exc.code == 404:
            raise LookupFailed("没有找到该单曲，请核对链接。") from None
        raise LookupFailed(_NAMES[source] + "暂时无法提供歌词，请稍后重试。") from None
    except (OSError, HTTPException, ValueError, RecursionError):
        raise LookupFailed("无法获取" + _NAMES[source] + "的数据，请检查网络或更换来源。") from None


def _text(v):
    return v.strip() if isinstance(v, str) else ""


def _dict(v):
    return v if isinstance(v, dict) else {}


def _list(v):
    return v if isinstance(v, list) else []


def _valid(source, ident):
    pattern = r'[A-Za-z0-9]{8,32}' if source == 'qq' else r'[0-9]{1,24}'
    return source in _NAMES and bool(re.fullmatch(pattern, ident))


def _names(artists):
    return " / ".join(n for a in _list(artists) if (n := _text(_dict(a).get('name'))))


def _song(src, ident, name, artist="", album="", seconds=0):
    return dict(source=src, id=str(ident), title=_text(name)[:180] or _NAMES[src] + " · " + str(ident),
                artist=_text(artist)[:240], album=_text(album)[:180], duration=seconds)


def _duration(value, unit=1000):
    return round(value / unit, 3) if isinstance(value, (int, float)) and 0 < value < 86400 * unit else 0


def _resolve(q):
    # Only extract an identifier. Never let a pasted URL become an HTTP request.
    prefix = re.fullmatch(r'(163|qq|soda|lrclib)\s*[:：]\s*([a-zA-Z0-9]+)', q, re.I)
    if prefix:
        source = prefix[1].lower()
        return ("netease" if source == "163" else source), prefix[2]
    link = re.search(r'https?://[^\s<>，。》）】]+', q, re.I)
    if not link:
        if '://' in q or re.match(r'^(?:https?|file|data|javascript):', q, re.I):
            raise ValueError("请输入支持的单曲链接。")
        return None
    url = urlsplit(link[0].rstrip(".,;!)]"))
    host = url.hostname
    if host in ("music.163.com", "y.music.163.com", "m.music.163.com"):
        part = urlsplit(url.fragment) if url.fragment.startswith("/song") else url
        if part.path.rstrip("/") in ("/song", "/m/song", "/m/song/detail"):
            return "netease", parse_qs(part.query).get("id", [""])[0]
    if host in ("y.qq.com", "i.y.qq.com"):
        mid = re.search(r"/(?:songDetail|song)/([a-zA-Z0-9]+)(?:\.html)?/?$", url.path, re.I)
        if mid:
            return "qq", mid[1]
        return "qq", parse_qs(url.query).get('songmid', [''])[0]
    if host in ("qishui.douyin.com", "music.douyin.com", "www.qishui.com", "qishui.com"):
        key = parse_qs(url.query).get("track_id", [""])[0]
        if not key:
            match = re.search(r"/track/(\d+)/?$", url.path)
            key = match[1] if match else ""
        return "soda", key
    raise ValueError("请粘贴网易云、QQ 或汽水的单曲完整链接。暂不支持短链、专辑和歌单。")


def _search(source, query):
    if source == "lrclib":
        result = _fetch(source, "/api/search", q=query)
        if not isinstance(result, list):
            raise LookupFailed("LRCLIB 暂时无法查询。")
        for item in result:
            item = _dict(item)
            if item.get('instrumental'):
                continue
            yield {**_song(source, item.get("id"), item.get("trackName"), item.get("artistName"),
                           item.get("albumName"), _duration(item.get("duration"), 1)),
                   "type": "有时间轴" if _text(item.get('syncedLyrics')) else "纯文本"}
    elif source == "netease":
        data = _dict(_fetch(source, "/api/search/get/web", s=query, type=1, limit=20, offset=0))
        if data.get('code') != 200 or not isinstance(data.get('result'), dict):
            raise LookupFailed("网易云未开放本次搜索。可粘贴单曲完整链接，或选择 LRCLIB。")
        for song in _list(data["result"].get("songs")):
            song = _dict(song)
            yield _song(source, song.get('id'), song.get('name'), _names(song.get('artists') or song.get('ar')),
                        _dict(song.get("album") or song.get("al")).get("name"),
                        _duration(song.get("duration") or song.get("dt")))
    else:
        raise ValueError("请选择网易云或 LRCLIB 进行关键词搜索。")


def _soda_lrc(content):
    # Adapted from VerbatimLyricUtils.ConvertSodaMusicKrc. Keep milliseconds.
    lines = []
    for line in content.splitlines():
        match = re.match(r'^\[(\d{1,9}),\d{1,9}\](.*)', line.strip())
        if not match:
            lines.append(line)
            continue
        start = int(match[1])
        minutes, ms = divmod(start, 60000)
        prefix = f'{minutes:02d}' if minutes < 60 else f'{minutes // 60:02d}:{minutes % 60:02d}'
        body = re.sub(r'<\d+,\d+,\d+>', '', match[2])
        if body.strip():
            lines.append(f'[{prefix}:{ms // 1000:02d}.{ms % 1000:03d}]{body}')
    return '\n'.join(lines)


def _qq_text(v):
    value = _text(v)
    if value and not value.startswith('['):
        try:
            value = base64.b64decode(value, validate=True).decode('utf-8')
        except (ValueError, UnicodeError):
            pass
    return html.unescape(value)


def _lookup(src, key):
    if not _valid(src, key):
        raise ValueError("无法识别单曲编号。请展开分享短链，再复制完整的单曲链接。")
    song = _song(src, key, "")
    trans = ""
    if src == 'lrclib':
        data = _dict(_fetch(src, "/api/get/" + key))
        song = _song(src, key, data.get("trackName"), data.get("artistName"), data.get("albumName"),
                     _duration(data.get("duration"), 1))
        raw = _text(data.get('syncedLyrics')) or _text(data.get('plainLyrics'))
    elif src == 'netease':
        data = _dict(_fetch(src, "/api/song/lyric", id=key, lv=-1, tv=-1, kv=-1))
        if data.get('code') != 200:
            raise LookupFailed("网易云未提供这首歌的歌词，请换来源或导入本地 LRC。")
        raw = _text(_dict(data.get('lrc')).get("lyric"))
        trans = _text(_dict(data.get('tlyric')).get("lyric"))
    elif src == 'soda':
        data = _dict(_fetch(src, "/luna/h5/seo_track", device_platform="web", track_id=key))
        track = _dict(_dict(data.get('seo_track')).get('track'))
        if str(track.get('id')) != key:
            raise LookupFailed("汽水音乐未返回该单曲。请核对完整链接或更换来源。")
        song = _song(src, key, track.get('name'), _names(track.get('artists')),
                     _dict(track.get('album')).get('name'), _duration(track.get('duration')))
        detail = _dict(data.get("lyric"))
        raw = _soda_lrc(_text(detail.get('content')))
        translations = _dict(detail.get('translations'))
        trans = _text(translations.get('cn')) or next((_text(v) for v in translations.values() if _text(v)), '')
    else:
        data = _dict(_fetch(src, '/lyric/fcgi-bin/fcg_query_lyric_new.fcg',
                            songmid=key, format="json", nobase64=1, inCharset="utf8", outCharset="utf-8"))
        if data.get('code') != 0:
            raise LookupFailed("QQ 音乐未提供这首歌的歌词，请换来源或导入本地 LRC。")
        raw, trans = _qq_text(data.get('lyric')), _qq_text(data.get('trans'))
    if not raw or raw.strip() in ("纯音乐，请欣赏", "纯音乐，请您欣赏"):
        raise LookupFailed("未找到可导入的歌词，可能是纯音乐或平台限制。")
    if len(raw) + len(trans) > 256000:
        raise LookupFailed("歌词过长，请改用本地 LRC。")
    return {"song": song, "original": raw, "translation": trans}


def request_lyrics(action, data):
    if not _SLOTS.acquire(blocking=False):
        raise LookupFailed("当前查询较多，请稍后再试。")
    try:
        source = _text(data.get('source'))
        if action == "lookup":
            return _lookup(source, _text(data.get("id")))
        q = _text(data.get("q"))
        if not q or len(q) > 2048 or action != 'search':
            raise ValueError("请填写关键词或单曲链接。")
        resolved = _resolve(q)
        if resolved:
            return _lookup(*resolved)
        if len(q) > 128:
            raise ValueError("关键词最多 128 个字符。")
        songs = []
        seen = set()
        for item in _search(source, q):
            if _valid(source, item["id"]) and item['id'] not in seen:
                songs.append(item)
                seen.add(item["id"])
                if len(songs) == 20:
                    break
        return {'songs': songs}
    finally:
        _SLOTS.release()


"""Job-local fonts shared by Pillow and libass."""

import hashlib
import io
import re
import struct

from PIL import ImageFont
from renderer import font


FONT_LIMIT = 32 * 1024 * 1024
ROLES = {
    "lyric", "translation", "title", "artist", "album", "footer", "time",
    "decoration", "coverLabel", "tags", "description",
}


def assignments(value):
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise ValueError("字体设置格式无效")
    return {
        role: identifier for role, identifier in value.items()
        if role in ROLES and isinstance(identifier, str) and re.fullmatch(r"[a-f0-9]{64}", identifier)
    }


def checksum(data):
    padded = bytes(data) + bytes(-len(data) % 4)
    return sum(word[0] for word in struct.iter_unpack(">I", padded)) & 0xffffffff


def alias_font(data, name):
    """Give the job-local copy a unique family so libass selects this exact face."""
    signature, count = struct.unpack_from(">4sH", data)
    if signature not in (b"\x00\x01\x00\x00", b"OTTO") or not 1 <= count <= 256:
        raise ValueError("字体格式无效")
    tables = {}
    for index in range(count):
        record = 12 + index * 16
        tag, _, offset, length = struct.unpack_from(">4sIII", data, record)
        if offset + length > len(data):
            raise ValueError("字体数据不完整")
        tables[tag] = (record, offset, length)
    name_record, _, _ = tables[b"name"]
    _, head, head_length = tables[b"head"]
    if head_length < 12:
        raise ValueError("字体数据不完整")
    values = {1: name, 2: "Regular", 3: name, 4: name, 6: name, 16: name, 17: "Regular"}
    names = bytearray(struct.pack(">3H", 0, len(values), 6 + 12 * len(values)))
    strings = bytearray()
    for kind, value in values.items():
        encoded = value.encode("utf-16-be")
        names.extend(struct.pack(">6H", 3, 1, 0x409, kind, len(encoded), len(strings)))
        strings.extend(encoded)
    names.extend(strings)
    result = bytearray(data)
    result.extend(bytes(-len(result) % 4))
    struct.pack_into(">3I", result, name_record + 4, checksum(names), len(result), len(names))
    result.extend(names)
    result.extend(bytes(-len(result) % 4))
    struct.pack_into(">I", result, head + 8, 0)
    struct.pack_into(">I", result, head + 8, (0xb1b0afba - checksum(result)) & 0xffffffff)
    return result


def save_face(directory, identifier, data):
    if hashlib.sha256(data).hexdigest() != identifier:
        raise ValueError("字体文件不完整或校验失败")
    directory.mkdir(exist_ok=True)
    path = directory / (identifier + (".otf" if data.startswith(b"OTTO") else ".ttf"))
    try:
        name = "Songcut_" + identifier[:32]
        renamed = alias_font(data, name)
        if ImageFont.truetype(io.BytesIO(renamed), 24).getname()[0] != name:
            raise ValueError("字体名称校验失败")
        path.write_bytes(renamed)
    except (OSError, struct.error, KeyError, ValueError) as exc:
        raise ValueError("本机无法读取这款 TTF / OTF 字体") from exc
    return path, name


class StudioFonts:
    def __init__(self, selected=None, uploaded=None, sizes=None):
        self.sizes = sizes or {}
        self.faces = {role: uploaded[identifier] for role, identifier in (selected or {}).items()}
        self._data = {}
        self._sizes = {}

    def pil(self, role, default, size):
        size = self.size(role, size)
        face = self.faces.get(role)
        if not face:
            return font(default, size)
        path = face[0]
        if path not in self._data:
            self._data[path] = path.read_bytes()
        key = (path, size)
        if key not in self._sizes:
            self._sizes[key] = ImageFont.truetype(io.BytesIO(self._data[path]), size)
        return self._sizes[key]

    def ass(self, role, default="Microsoft YaHei"):
        face = self.faces.get(role)
        return face[1] if face else default

    def size(self, role, base):
        return max(1, int(base * self.sizes.get(role, 100) / 100 + .5))


def font_sizes(value):
    if not isinstance(value, dict):
        return {}
    return {role: min(150, max(50, size)) for role, size in value.items()
            if role in ROLES and type(size) is int and size != 100}

"""Independent industrial player layout shared by Pillow and ASS exports."""
from __future__ import annotations

import base64
import io
import math
import re
from functools import lru_cache

from PIL import Image, ImageColor, ImageDraw, ImageFilter

ART = {"x": 78, "y": 130, "size": 420}
LYRICS = {"x": 574, "text_x": 602, "width": 1294, "text_width": 1238,
          "top": 116, "bottom": 1000, "focus": 302}
DEFAULT_GRADIENT = ["#14283b", "#293d4c", "#594636"]
WHITE = "#eff1f3"
PALETTE = {
    "background": "#14283b", "cover_start": (8, 20, 35), "cover_middle": (31, 58, 78),
    "cover_end": (89, 70, 54), "cover_ring": (239, 241, 243, 100), "cover_text": WHITE,
    "progress": WHITE, "muted": "#c4ced5", "empty": "#becbd5", "title": WHITE,
    "active_text": "#111820", "idle_text": WHITE,
}


def bounded(value, low, high, fallback):
    try:
        number = float(value)
        return min(high, max(low, number)) if math.isfinite(number) else fallback
    except (TypeError, ValueError):
        return fallback


def normalize_settings(project):
    colors = project.get("hydrogenBackgroundColors")
    return {
        "hydrogenAppearance": "light" if project.get("hydrogenAppearance") == "light" else "dark",
        "hydrogenBackgroundColors": [c.lower() for c in colors]
        if isinstance(colors, list) and len(colors) == 3 and all(isinstance(c, str) and re.fullmatch(r"#[\da-fA-F]{6}", c) for c in colors)
        else list(DEFAULT_GRADIENT),
        "hydrogenBrightness": bounded(project.get("hydrogenBrightness"), .6, 1.4, 1),
        "hydrogenGradientStrength": bounded(project.get("hydrogenGradientStrength"), 0, 1, 1),
    }


def _mix(left, right, fraction):
    return [a + (b - a) * fraction for a, b in zip(left, right)]


def _rounded(values):
    return tuple(min(255, max(0, math.floor(v + .5))) for v in values)


def gradient_colors_from_pixels(pixels):
    all_colors, cool, warm = [], [], []
    for i in range(0, len(pixels) - 3, 4):
        red, green, blue, alpha = pixels[i:i+4]
        light = (red + green + blue) / 3
        if alpha < 180 or light < 12 or light > 244:
            continue
        color = (red, green, blue)
        all_colors.append(color)
        if blue > red * 1.1 or green > red * 1.1:
            cool.append(color)
        if red > blue * 1.1 and red > green * .9:
            warm.append(color)
    if not all_colors:
        return list(DEFAULT_GRADIENT)
    groups = [cool or all_colors, all_colors, warm or all_colors]
    colors = []
    for group, base, amount in zip(groups, [(8, 20, 35), (31, 43, 53), (45, 35, 29)], [.4, .3, .4]):
        average = [sum(c[i] for c in group) / len(group) for i in range(3)]
        colors.append("#" + "".join(f"{c:02x}" for c in _rounded(_mix(base, average, amount))))
    return colors


def sample_cover(project):
    try:
        uri = project.get("coverData", "")
        with Image.open(io.BytesIO(base64.b64decode(uri.split(",", 1)[1], validate=True))) as image:
            pixels = image.convert("RGBA").resize((32, 32), Image.Resampling.BILINEAR).tobytes()
            return gradient_colors_from_pixels(pixels)
    except (IndexError, ValueError, OSError):
        return list(DEFAULT_GRADIENT)


def display_colors(project):
    settings = normalize_settings(project)
    # Older/imported JSON without a saved sample can still use its own cover.
    if "hydrogenBackgroundColors" not in project:
        settings["hydrogenBackgroundColors"] = sample_cover(project)
    if settings["hydrogenAppearance"] == "light":
        return [_rounded([v + (settings["hydrogenBrightness"]-1)*50 for v in
                          _mix((225,241,244),_mix(ImageColor.getrgb(c),(225,241,244),.87),
                               settings["hydrogenGradientStrength"])])
                for c in settings["hydrogenBackgroundColors"]]
    return [_rounded([v * settings["hydrogenBrightness"] for v in
                      _mix((40, 46, 54), ImageColor.getrgb(c), settings["hydrogenGradientStrength"])])
            for c in settings["hydrogenBackgroundColors"]]


def background(project):
    colors = display_colors(project)
    small = Image.new("RGB", (192, 108))
    for y in range(108):
        for x in range(192):
            t = (x * 10 * 1920 + y * 10 * 1080) / (1920**2 + 1080**2)
            left, right, part = (colors[0], colors[1], t / .56) if t < .56 else (colors[1], colors[2], (t - .56) / .44)
            small.putpixel((x, y), _rounded(_mix(left, right, min(1, part))))
    image = small.resize((1920, 1080), Image.Resampling.BILINEAR).convert("RGBA")
    panel = Image.new("RGBA", image.size)
    ImageDraw.Draw(panel).rectangle((48, 92, 533, 1019),
                                   fill=(255,255,255,51) if project.get("hydrogenAppearance") == "light" else (239,241,243,9))
    image.alpha_composite(panel)
    return image


def wrap_text(value, measure, width, max_lines=2):
    rows, line = [], ""
    for char in str(value or "").replace("\r", ""):
        if char != "\n" and measure(line + char) <= width:
            line += char
            continue
        if len(rows) == max_lines - 1:
            while line and measure(line + "…") > width:
                line = line[:-1]
            rows.append(line + "…")
            return rows
        rows.append(line)
        line = "" if char == "\n" else char
    rows.append(line)
    return rows


def prepare_lyrics(lines, parse_time, font, fonts=None):
    main_font = fonts.pil("lyric", "sans_bold", 28) if fonts else font("sans_bold", 28)
    sub_font = fonts.pil("translation", "sans", 18) if fonts else font("sans", 18)
    sizes = fonts.sizes if fonts else {}
    main_step = math.ceil(34 * sizes.get('lyric', 100) / 100)
    sub_step = math.ceil(24 * sizes.get('translation', 100) / 100)
    rows, offset = [], 0
    for index, line in enumerate(lines):
        main = wrap_text(line.get("text") or "（空白歌词）", main_font.getlength, LYRICS["text_width"]/1.08)
        translation = wrap_text(line.get("translation", ""), sub_font.getlength, LYRICS["text_width"]/1.08, 1)[0]
        height = max(88, 24 + math.ceil((len(main) * main_step + (sub_step if translation else 0)) * 1.08))
        rows.append({"index": index, "time": parse_time(line.get("time", 0)), "main": main,
                     "translation": translation, "main_step": main_step, "height": height, "offset": offset})
        offset += height
    return rows


def lyric_layout(prepared, seconds, scrolling=True):
    selected, start, origin, target = -1, 0, 0, 0
    ease = lambda p: 1 - (1 - max(0, min(1, p))) ** 3
    for row in prepared:
        if row["time"] > seconds:
            break
        origin += (target - origin) * ease((row["time"] - start) / .3)
        target, start, selected = row["offset"], row["time"], row["index"]
    anchor = origin + (target - origin) * ease((seconds - start) / .3) if scrolling else target
    visible = []
    for row in prepared:
        top = LYRICS["focus"] + row["offset"] - anchor
        center = top + row["height"] / 2
        alpha = max(0, min(1, (center - LYRICS["top"]) / 55, (LYRICS["bottom"] - center) / 55))
        if top + row["height"] > LYRICS["top"] and top < LYRICS["bottom"] and alpha > 0:
            active = row["index"] == selected
            next_time = prepared[row["index"]+1]["time"] if row["index"]+1 < len(prepared) else None
            fill = ease((seconds - row["time"]) / .3) if active else 0
            if not active and next_time is not None and seconds >= next_time:
                fill = ease((next_time - row["time"]) / .3) * (1 - ease((seconds - next_time) / .3))
            visible.append({**row, "top": top, "alpha": alpha, "active": active,
                            "fill": fill, "blur": 0 if active else 2,
                            "depth": fill, "scale": 1+.08*fill, "lift": 4*fill})
    return {"selected": selected, "anchor": anchor, "rows": visible}


def _text(draw, value, x, y, size, font, width=None, color=WHITE, bold=False, mono=False):
    chosen = font("time" if mono else "sans_bold" if bold else "sans", size)
    value = wrap_text(value, chosen.getlength, width, 1)[0] if width else str(value)
    draw.text((x, y), value, font=chosen, fill=color, anchor="lt")


def _corner(draw, x, y, dx, dy, length=43, color=WHITE):
    draw.line([(x + dx * length, y), (x, y), (x, y + dy * length)], fill=color, width=2)


def theme_ink(project):
    if project.get("hydrogenAppearance") == "light":
        return {"ink":"#101c23","muted":"#4b606a","idle":"#304853","sub":"#5a707a"}
    return {"ink":WHITE,"muted":"#c4ced5","idle":WHITE,"sub":"#c4ced5"}


def make_base(project, duration, use_video, artwork, font):
    image = background(project)
    draw = ImageDraw.Draw(image)
    palette = theme_ink(project)
    ink, muted = palette["ink"],palette["muted"]
    for x, y in [(48,92),(534,92),(48,1020),(534,1020)]:
        draw.rectangle((x-8,y-8,x+7,y+7), fill=ink)
    for x, y in [(574,92),(1868,92),(574,1020),(1868,1020)]:
        draw.rectangle((x-8,y-8,x+8,y+8), outline=ink, width=1)
    if use_video:
        draw.rectangle((78,130,497,549), fill=(0,0,0,0))
    else:
        draw.rectangle((78,130,497,549), fill="#172631")
        image.alpha_composite(artwork.resize((420,420), Image.Resampling.LANCZOS), (78,130))
    for x,y,dx,dy in [(64,116,1,1),(512,116,-1,1),(64,564,1,-1),(512,564,-1,-1)]:
        _corner(draw,x,y,dx,dy,color=ink)
    _text(draw,project.get("artist") or "主播名称",48,26,32,font,310,ink,bold=True)
    title = project.get("title") or "未命名歌曲"
    header_font = font("sans_bold",16)
    header_title = wrap_text(re.sub(r"\s+"," ",str(title)).strip() or "未命名歌曲",header_font.getlength,316,1)[0]
    header_width = max(100,math.ceil(header_font.getlength(header_title))+44)
    for x,y,dx,dy in [(398,30,1,1),(398,58,1,-1),(398+header_width,30,-1,1),(398+header_width,58,-1,-1)]:
        _corner(draw,x,y,dx,dy,7,color=ink)
    header_ink = Image.new("RGBA",(math.ceil(header_font.getlength(header_title))+8,40))
    ImageDraw.Draw(header_ink).text((4,4),header_title,font=header_font,fill=ink,anchor="lt")
    header_box = header_ink.getchannel("A").point(lambda alpha:255 if alpha >= 128 else 0).getbbox()
    if header_box:
        image.alpha_composite(header_ink,(math.floor(398+header_width/2-(header_box[0]+header_box[2])/2+.5),
                                         math.floor(44-(header_box[1]+header_box[3])/2+.5)))
    title_size = 32
    while title_size > 22 and font("sans_bold",title_size).getlength(title) > 402:
        title_size -= 1
    draw.rectangle((78,588,82,622),fill=ink)
    _text(draw,title,96,588,title_size,font,402,ink,bold=True)
    metadata = " / ".join(str(value) for value in [project.get("artist") or "未填写主播",project.get("album")] if value)
    _text(draw,metadata,78,642,14,font,420,muted)
    draw.rectangle((78,724,497,740),outline=ink,width=1)
    draw.line([(185,804),(150,825),(185,846)],fill=ink,width=2)
    draw.line([(395,804),(430,825),(395,846)],fill=ink,width=2)
    draw.rectangle((278,802,279,847),fill=ink)
    draw.rectangle((307,802,308,847),fill=ink)
    draw.rectangle((78,908,497,924),outline=ink,width=1)
    draw.rectangle((79,909,496,923),fill=ink)
    _text(draw,"VOLUME",78,930,15,font,color=ink,mono=True)
    _text(draw,"100",464,930,15,font,color=ink,mono=True)
    _text(draw,project.get("footer") or "CREATED LOCALLY",78,1041,13,font,650,muted,mono=True)
    _text(draw,"1920 x 1080 / LYRIC VIDEO",1564,1041,13,font,300,muted,mono=True)
    return image


@lru_cache(maxsize=64)
def _lyric_text_layer(main, translation, dark, blur, main_font, sub_font, main_step, height, light=False):
    """Cache small glyph layers; never blur the full video frame or the white bar."""
    ink = Image.new("RGBA", (LYRICS["width"]+12, height+12))
    draw = ImageDraw.Draw(ink)
    for index, line in enumerate(main):
        draw.text((34,16+index*main_step),line,font=main_font,anchor="lt",fill="#111820" if dark else "#304853" if light else WHITE)
    if translation:
        draw.text((34,18+len(main)*main_step),translation,font=sub_font,anchor="lt",fill="#17202a" if dark else "#5a707a" if light else "#c4ced5")
    return ink.filter(ImageFilter.GaussianBlur(blur)) if blur else ink


def _lyric_ink(row, dark, font, light=False, fonts=None):
    main = fonts.pil('lyric','sans_bold',28) if fonts else font('sans_bold',28)
    sub = fonts.pil('translation','sans',18) if fonts else font('sans',18)
    ink = _lyric_text_layer(tuple(row["main"]),row["translation"],dark,row["blur"],main,sub,row["main_step"],row["height"],light)
    if row["scale"] != 1:
        ink = ink.resize((round(ink.width*row["scale"]),round(ink.height*row["scale"])),Image.Resampling.LANCZOS)
    if row["alpha"] < 1:
        ink = ink.copy()
        ink.putalpha(ink.getchannel("A").point(lambda a: round(a*row["alpha"])))
    return ink


def _composite_clipped(target, ink, left, top, clip):
    box = (max(left,clip[0]),max(top,clip[1]),min(left+ink.width,clip[2]),min(top+ink.height,clip[3]))
    if box[2] > box[0] and box[3] > box[1]:
        target.alpha_composite(ink.crop((box[0]-left,box[1]-top,box[2]-left,box[3]-top)),(box[0],box[1]))


@lru_cache(maxsize=48)
def _card_shadow(width, height, depth):
    shadow = Image.new("RGBA",(width+40,height+60))
    ImageDraw.Draw(shadow).rectangle((20,20+round(10*depth),19+width,19+height+round(10*depth)),
                                    fill=(0,0,0,round(115*depth)))
    return shadow.filter(ImageFilter.GaussianBlur(8*depth))


def _draw_card(layer,row,width,top):
    height,depth = row["height"]-10,row["depth"]
    shadow = _card_shadow(width,height,round(depth,3))
    if row["alpha"] < 1:
        shadow = shadow.copy()
        shadow.putalpha(shadow.getchannel("A").point(lambda a:round(a*row["alpha"])))
    _composite_clipped(layer,shadow,554,top-20,(574,116,1868,1000))
    draw = ImageDraw.Draw(layer)
    side = round(3*depth)
    if side:
        draw.rectangle((574,top+height,573+width,top+height+side-1),fill=(158,171,184,round(255*depth*row["alpha"])))
    draw.rectangle((574,top,573+width,top+height-1),fill=(*ImageColor.getrgb(WHITE),round(255*row["alpha"])))
    draw.line((574,top,573+width,top),fill=(255,255,255,round(255*depth*row["alpha"])),width=1)
    draw.line((574,top+height-1,573+width,top+height-1),fill=(126,146,164,round(89*depth*row["alpha"])),width=1)


def draw_frame(image, rows, project, seconds, duration, font, format_time, fonts=None):
    draw = ImageDraw.Draw(image)
    light = project.get("hydrogenAppearance") == "light"
    palette = theme_ink(project)
    progress = max(0, min(1, seconds / max(duration, .001)))
    if progress:
        draw.rectangle((79,725,79+max(1,round(418*progress))-1,739),fill=palette["ink"])
    _text(draw,format_time(seconds),78,698,18,font,color=palette["ink"],mono=True)
    total = format_time(duration)
    _text(draw,total,498-font("time",18).getlength(total),698,18,font,color=palette["ink"],mono=True)
    layer = Image.new("RGBA",image.size)
    ld = ImageDraw.Draw(layer)
    if not rows:
        _text(ld,"导入歌词后，会在这里逐句显示",602,314,28,font,color=palette["muted"])
    for row in lyric_layout(rows,seconds,project.get("lyricDisplay") == "scroll")["rows"]:
        fill_width = round(LYRICS["width"] * row["fill"])
        top = round(row["top"]-row["lift"])
        if fill_width > 0:
            _draw_card(layer,row,fill_width,top)
        left = round(602-34*row["scale"])
        ink_top = round(top+10-16*row["scale"])
        _composite_clipped(layer,_lyric_ink(row,row["fill"] == 1,font,light,fonts),left,ink_top,(574,116,1868,1000))
        if fill_width > 0 and row["fill"] < 1:
            ink = _lyric_ink(row,True,font,light,fonts)
            _composite_clipped(layer,ink,left,ink_top,(574,max(116,top),574+fill_width,min(1000,top+row["height"]-10)))
    image.alpha_composite(layer.crop((574,116,1868,1000)),(574,116))
    return image

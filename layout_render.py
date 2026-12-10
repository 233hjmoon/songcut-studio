"""Transparent component layers for the isolated free-layout pilot.

Only custom layouts enter this renderer. Original exports retain their fast path.
The shared JSON defines transform origins, never a clipping rectangle.
"""
from pathlib import Path
import base64, io, json, math, re
from PIL import Image, ImageDraw, ImageColor, ImageOps, ImageFilter, ImageEnhance
from renderer import (FrameRenderer, THEME_PALETTES, font, label, cover_image,
                      placeholder_art, parse_time, format_time, vinyl_seconds_per_turn)
import hydrogen_theme
import center_record
from hydrogen_theme import _text, _corner, wrap_text

WIDTH, HEIGHT = 1920, 1080
SCHEMA = json.loads(Path(__file__).with_name('layout-schema.json').read_text(encoding='utf-8-sig'))['themes']
SCHEMA['center-record'] = {key:{'x':0,'y':0,'width':WIDTH,'height':HEIGHT} for key in ('cover','arm','info','lyrics','progress')}

def finite(value, default, low, high):
    try:
        number = float(value)
        return min(high, max(low, number)) if math.isfinite(number) else default
    except (TypeError, ValueError):
        return default

def normalize_layout(project):
    theme = project.get('theme')
    layouts = project.get('layouts')
    values = layouts.get(theme, {}) if isinstance(layouts, dict) else {}
    if not isinstance(values, dict): values = {}
    result = {}
    for key in SCHEMA.get(theme, {}):
        value = values.get(key, {})
        if theme == 'vinyl-player' and key == 'arm' and values.get('arm') is None and 'cover' in result:
            cover = result['cover']; origin = SCHEMA[theme]['cover']; arm = SCHEMA[theme]['arm']
            value = {'x':cover['x']+(origin['x']-arm['x'])*(1-cover['scale']),
                     'y':cover['y']+(origin['y']-arm['y'])*(1-cover['scale']),
                     'scale':cover['scale'], 'visible':cover['visible']}
        if not isinstance(value, dict): value = {}
        result[key] = {'x': finite(value.get('x'),0,-1920,1920),
                       'y': finite(value.get('y'),0,-1080,1080),
                       'scale': finite(value.get('scale'),1,.25,2),
                       'visible': value.get('visible') is not False}
    return result

def has_custom_layout(project):
    identity = {'x':0, 'y':0, 'scale':1, 'visible':True}
    return any(value != identity for value in normalize_layout(project).values())

def transform_layer(layer, bounds, transform):
    result = Image.new('RGBA', (WIDTH, HEIGHT))
    if not transform['visible']: return result
    box = layer.getchannel('A').getbbox()
    if not box: return result
    scale = transform['scale']
    ink = layer.crop(box)
    if scale != 1:
        ink = ink.resize((max(1,round(ink.width*scale)), max(1,round(ink.height*scale))),Image.Resampling.LANCZOS)
    x = round(bounds['x']+transform['x']+(box[0]-bounds['x'])*scale)
    y = round(bounds['y']+transform['y']+(box[1]-bounds['y'])*scale)
    # Pillow alpha_composite clips negative and off-frame destination coordinates.
    result.alpha_composite(ink,(x,y))
    return result

def transformed_art(source, transform):
    value = transform if isinstance(transform,dict) else {}
    width,height = source.size
    scale = finite(value.get('scale'),1,1,3)
    side = min(width,height)/scale
    max_x,max_y = (width/side-1)/2,(height/side-1)/2
    x=finite(value.get('x'),0,-max_x,max_x)
    y=finite(value.get('y'),0,-max_y,max_y)
    left,top=width/2-side*(.5+x),height/2-side*(.5+y)
    return source.crop((left,top,left+side,top+side)).convert('RGBA').resize((643,643),Image.Resampling.LANCZOS)

class LayoutRenderer(FrameRenderer):
    def __init__(self, project, duration, use_video, fonts=None):
        self.project=project
        self.custom_fonts=fonts
        self.duration=duration
        self.use_video=use_video
        self.external_vinyl_art=False
        self.theme=project['theme']
        self.layout=normalize_layout(project)
        self.lyrics=sorted(project.get('lyrics',[]),key=lambda line:parse_time(line.get('time',0)))
        self.colors=THEME_PALETTES[self.theme]
        self.artwork=cover_image(project.get('coverData',''),project.get('coverTransform')) or self._placeholder(self.theme)
        self._hydrogen_rows=hydrogen_theme.prepare_lyrics(self.lyrics, parse_time, font, self.custom_fonts)
        self.background=self._make_background()
        prefix={'flow-player':'flow','vinyl-player':'vinyl','hydrogen-player':'hydrogen','center-record':'center'}[self.theme]
        self.painters={key:getattr(self,'_paint_'+prefix+'_'+key) for key in self.layout}
        self.static={}
        for key in self.layout:
            if key not in ('cover','progress','lyrics'):
                self.static[key]=transform_layer(self.painters[key](),SCHEMA[self.theme][key],self.layout[key])

    def _make_background(self):
        if self.theme=='center-record':
            stops=center_record.colors(self.project);small=Image.new('RGBA',(1,270))
            for y in range(270):
                t=y/269
                if t < .55:a,b,p=stops[0],stops[1],t/.55
                else:a,b,p=stops[1],(5,7,12),(t-.55)/.45
                small.putpixel((0,y),tuple(round(x+(z-x)*p) for x,z in zip(a,b))+(255,))
            return small.resize((WIDTH,HEIGHT),Image.Resampling.BILINEAR)
        if self.theme=='hydrogen-player':
            image=hydrogen_theme.background(self.project)
            ink=hydrogen_theme.theme_ink(self.project)['ink']
            draw=ImageDraw.Draw(image)
            for x,y in [(48,92),(534,92),(48,1020),(534,1020)]:
                draw.rectangle((x-8,y-8,x+7,y+7),fill=ink)
            for x,y in [(574,92),(1868,92),(574,1020),(1868,1020)]:
                draw.rectangle((x-8,y-8,x+8,y+8),outline=ink,width=1)
            return image
        if self.theme=='vinyl-player': return self._vinyl_background()
        return self._flow_background()

    def _paint_center_cover(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT));draw=ImageDraw.Draw(image)
        draw.ellipse((686,136,1234,684),fill=(0,0,0,55))
        draw.ellipse((700,150,1220,670),fill='#0c0d10',outline='#303036',width=3)
        for n in range(50):
            r=169+n*1.75; shade=29 if n%5==0 else 20
            draw.ellipse((960-r,410-r,960+r,410+r),outline=(shade,shade,shade+2,255),width=1)
        return image

    def _paint_center_arm(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT));draw=ImageDraw.Draw(image)
        draw.line([(960,34),(980,135),(1001,188),(1094,270)],fill='#f6f4f1',width=12,joint='curve')
        draw.ellipse((944,18,976,50),fill='#f8f7f5')
        draw.polygon([(1083,254),(1101,251),(1127,273),(1110,291)],fill='#f8f7f5')
        return image

    def _paint_center_info(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT));draw=ImageDraw.Draw(image)
        for role,value,y,size,color in [('title',self.project.get('title') or '未命名歌曲',715,44,'#f4f1ef'),('artist',self.project.get('artist') or '未填写主播',778,25,'#b8abb0')]:
            chosen=self.text_font(role,'sans',size);text=hydrogen_theme.wrap_text(value,chosen.getlength,1000,1)[0]
            draw.text((960,y),text,font=chosen,fill=color,anchor='mt')
        return image

    def _paint_center_lyrics(self, seconds=0): return Image.new('RGBA',(WIDTH,HEIGHT))
    def _paint_center_progress(self, seconds=0): return Image.new('RGBA',(WIDTH,HEIGHT))

    def render(self, seconds, video_frame=None):
        image=self.background.copy()
        if video_frame is not None:
            self.artwork=transformed_art(video_frame,self.project.get('videoTransform'))
            if self.theme=='flow-player':
                ambient=ImageOps.fit(video_frame.convert('RGBA'),(480,270),Image.Resampling.BILINEAR)
                ambient=ImageEnhance.Color(ambient.filter(ImageFilter.GaussianBlur(12))).enhance(.75)
                image=ambient.resize((WIDTH,HEIGHT),Image.Resampling.BILINEAR)
                image.alpha_composite(self.background)
        for key,transform in self.layout.items():
            if not transform['visible']:continue
            layer=self.static.get(key)
            if layer is None:
                layer=transform_layer(self.painters[key](seconds),SCHEMA[self.theme][key],transform)
            image.alpha_composite(layer)
        return image

    def _vinyl_background(self, seconds=0):
        colors = self.project.get("vinylBackgroundColors")
        if not (isinstance(colors, list) and len(colors) == 3 and all(
                isinstance(value, str) and len(value) == 7 and value.startswith("#") for value in colors)):
            colors = ["#102553", "#183d79", "#5b71bd"]
        image = None
        if self.project.get("vinylBackgroundMode") == "custom-image":
            data_uri = self.project.get("vinylBackgroundData", "")
            if data_uri and "," in data_uri:
                try:
                    raw = base64.b64decode(data_uri.split(",", 1)[1], validate=True)
                    with Image.open(io.BytesIO(raw)) as source:
                        image = ImageOps.fit(source.convert("RGBA"), (WIDTH, HEIGHT), Image.Resampling.LANCZOS)
                    image = Image.alpha_composite(image, Image.new("RGBA", (WIDTH, HEIGHT), (5, 13, 29, 59)))
                except (ValueError, OSError):
                    image = None
        if image is None:
            stops = [ImageColor.getrgb(value) for value in colors]
            low = Image.new("RGBA", (480, 270))
            pixels = low.load()
            for y in range(270):
                for x in range(480):
                    position = ((x / 479) * WIDTH * WIDTH + (y / 269) * HEIGHT * HEIGHT) / (WIDTH * WIDTH + HEIGHT * HEIGHT)
                    if position <= .56:
                        first, second, part = stops[0], stops[1], position / .56
                    else:
                        first, second, part = stops[1], stops[2], (position - .56) / .44
                    pixels[x, y] = tuple(round(a + (b - a) * part) for a, b in zip(first, second)) + (255,)
            image = low.resize((WIDTH, HEIGHT), Image.Resampling.BILINEAR)

        return image

    def _flow_background(self, seconds=0):
        stops = [ImageColor.getrgb(value) for value in
                 hydrogen_theme.normalize_settings(self.project)["hydrogenBackgroundColors"]]
        wash = Image.new("RGBA",(480,270))
        pixels = wash.load()
        for y in range(270):
            for x in range(480):
                position = (x * 4 * WIDTH + y * 4 * HEIGHT) / (WIDTH**2 + HEIGHT**2)
                if position < .56:
                    first,second,amount=stops[0],stops[1],position/.56
                else:
                    first,second,amount=stops[1],stops[2],(position-.56)/.44
                pixels[x,y]=tuple(round(a+(b-a)*min(1,amount)) for a,b in zip(first,second))+(204,)
        wash=wash.resize((WIDTH,HEIGHT),Image.Resampling.BILINEAR)
        if self.use_video:
            image=wash
        else:
            artwork = cover_image(self.project.get("coverData", ""))
            ambient=Image.new("RGBA",(WIDTH,HEIGHT),(23,38,49,255))
            if artwork is not None:
                source=ImageOps.fit(artwork,(WIDTH,HEIGHT),Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(45))
                source=ImageEnhance.Color(source).enhance(.75)
                ambient.alpha_composite(source)
            image=Image.alpha_composite(ambient,wash)

        return image

    def _paint_flow_cover(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        artwork=self.artwork.resize((560,560),Image.Resampling.LANCZOS)
        draw.rectangle((94,126,653,685),fill=(23,38,49,255))
        image.alpha_composite(artwork,(94,126))
        draw.rounded_rectangle((93,125,655,687),radius=12,outline=self.colors['cover_border'],width=2)
        return image

    def _paint_flow_info(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        label(draw, (96, 730), self.project.get("title") or "未命名歌曲", self.text_font("title", "sans_bold", 22), self.colors["title"], 560)
        label(draw, (96, 762), self.project.get("artist") or "未填写主播", self.text_font("artist", "sans", 18), self.colors["artist"], 370)
        label(draw, (654, 762), self.project.get("album") or "歌回切片 / SIDE A", self.text_font("album", "sans_bold", 17), self.colors["album"], 270, anchor="rs")
        return image

    def _paint_flow_controls(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        draw.rectangle((176, 850, 180, 872), fill=(255, 255, 255, 225))
        draw.polygon(((214, 849), (192, 860), (214, 871)), fill=(255, 255, 255, 225))
        draw.ellipse((331, 831, 389, 889), fill=(255, 248, 244, 245))
        draw.polygon(((354, 847), (354, 873), (373, 860)), fill="#403541")
        draw.polygon(((508, 849), (530, 860), (508, 871)), fill=(255, 255, 255, 235))
        draw.rectangle((542, 850, 546, 872), fill=(255, 255, 255, 235))
        return image

    def _paint_flow_footer(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        label(draw, (96, 1030), self.project.get("footer") or "", self.text_font("footer", "sans_bold", 14), (255, 255, 255, 210), 520)
        return image

    def _paint_flow_progress(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        draw.rectangle((96,820,654,823),fill=(255,255,255,95))
        draw.rectangle((96,950,654,954),fill=(255,255,255,120))
        progress = max(0, min(1, seconds / max(self.duration, 1)))
        draw.rectangle((96, 820, 96 + round(558 * progress), 823), fill=(255, 255, 255, 245))
        label(draw, (96, 810), format_time(seconds), self.text_font("time", "time", 18), self.colors["muted"])
        label(draw, (654, 810), "−" + format_time(max(0, self.duration - seconds)), self.text_font("time", "time", 18), self.colors["muted"], anchor="rs")
        draw.rectangle((96, 950, 96 + round(558 * progress), 954), fill=(255, 255, 255, 245))
        draw.ellipse((88 + round(558 * progress), 944, 104 + round(558 * progress), 960), fill=(255, 255, 255, 240))
        return image

    def _paint_flow_lyrics(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        self._draw_player_lyrics(image,seconds)
        return image

    def _paint_vinyl_cover(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        disc = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
        d = ImageDraw.Draw(disc)
        d.ellipse((294, 254, 806, 766), fill=(3, 8, 19, 84))
        d.ellipse((303, 263, 797, 757), fill="#111724")
        d.ellipse((310, 270, 790, 750), fill="#10141d")
        for index in range(47):
            radius = round(166 + index * 1.62)
            d.ellipse((550-radius, 510-radius, 550+radius, 510+radius),
                      outline=(167, 191, 226, 26 if index % 4 == 0 else 12), width=1)
        image.alpha_composite(disc)
        art=self.artwork.resize((300,300),Image.Resampling.LANCZOS)
        period=vinyl_seconds_per_turn(self.project.get('vinylSecondsPerTurn'))
        art=art.rotate(-360*((max(0,seconds)%period)/period),resample=Image.Resampling.BICUBIC)
        mask=Image.new('L',(300,300));ImageDraw.Draw(mask).ellipse((0,0,299,299),fill=255)
        image.paste(art,(400,360),mask)
        draw = ImageDraw.Draw(image)
        draw.ellipse((399, 359, 701, 661), outline=(241, 230, 208, 188), width=5)
        return image

    def _paint_vinyl_arm(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        draw.line(((448, 185), (610, 300), (735, 327)), fill="#e7e9ed", width=17, joint="curve")
        draw.ellipse((430, 167, 466, 203), fill="#dce1e9")
        draw.ellipse((440, 177, 456, 193), fill="#1c2536")
        draw.rectangle((728, 314, 768, 341), fill="#f6f7f8")
        return image

    def _paint_vinyl_info(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        label(draw, (1055, 170), self.project.get("title") or "未命名歌曲", self.text_font("title", "sans_bold", 48), self.colors["title"], 670)
        label(draw, (1058, 220), self.project.get("artist") or "未填写主播", self.text_font("artist", "sans", 25), self.colors["artist"], 665)
        label(draw, (1058, 258), self.project.get("album") or "歌回切片", self.text_font("album", "sans", 20), self.colors["album"], 670)
        return image

    def _paint_vinyl_controls(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        draw.polygon(((876, 994), (854, 1008), (876, 1022)), fill=(255, 250, 244, 230))
        draw.rectangle((850, 995, 854, 1022), fill=(255, 250, 244, 230))
        draw.ellipse((927, 975, 993, 1041), fill="#fffaf4")
        draw.rectangle((950, 993, 957, 1023), fill="#223657")
        draw.rectangle((964, 993, 971, 1023), fill="#223657")
        draw.polygon(((1044, 994), (1066, 1008), (1044, 1022)), fill=(255, 250, 244, 230))
        draw.rectangle((1067, 995, 1071, 1022), fill=(255, 250, 244, 230))
        return image

    def _paint_vinyl_footer(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        label(draw, (110, 1022), self.project.get("footer") or "", self.text_font("footer", "sans", 18), (238, 246, 255, 148), 500)
        return image

    def _paint_vinyl_progress(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        draw.rectangle((110,946,1810,949),fill=(244,249,255,102))
        progress = max(0, min(1, seconds / max(self.duration, 1)))
        draw.rectangle((110, 946, 110 + round(1700 * progress), 949), fill=self.colors["progress"])
        x = 110 + round(1700 * progress)
        draw.ellipse((x - 7, 940, x + 7, 954), fill=self.colors["progress"])
        label(draw, (110, 922), format_time(seconds), self.text_font("time", "time", 20), self.colors["muted"])
        label(draw, (1810, 922), format_time(self.duration), self.text_font("time", "time", 20), self.colors["muted"], anchor="rs")
        return image

    def _paint_vinyl_lyrics(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        self._draw_vinyl_lyrics(image,seconds)
        return image

    def _paint_hydrogen_cover(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        project=self.project; duration=self.duration
        palette=hydrogen_theme.theme_ink(project); ink=palette['ink']; muted=palette['muted']
        title=project.get('title') or '未命名歌曲'
        draw.rectangle((78,130,497,549),fill='#172631')
        image.alpha_composite(self.artwork.resize((420,420),Image.Resampling.LANCZOS),(78,130))
        for x,y,dx,dy in [(64,116,1,1),(512,116,-1,1),(64,564,1,-1),(512,564,-1,-1)]:
            _corner(draw,x,y,dx,dy,color=ink)
        return image

    def _hydrogen_font(self, role):
        return lambda default, size: self.text_font(role, default, size)

    def _paint_hydrogen_header(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        project=self.project; duration=self.duration
        palette=hydrogen_theme.theme_ink(project); ink=palette['ink']; muted=palette['muted']
        title=project.get('title') or '未命名歌曲'
        _text(draw,project.get("artist") or "主播名称",48,26,32,self._hydrogen_font("artist"),310,ink,bold=True)
        title = project.get("title") or "未命名歌曲"
        header_font = self.text_font("title","sans_bold",16)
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
        return image

    def _paint_hydrogen_info(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        project=self.project; duration=self.duration
        palette=hydrogen_theme.theme_ink(project); ink=palette['ink']; muted=palette['muted']
        title=project.get('title') or '未命名歌曲'
        title_size = 32
        while title_size > 22 and self.text_font("title","sans_bold",title_size).getlength(title) > 402:
            title_size -= 1
        draw.rectangle((78,588,82,622),fill=ink)
        _text(draw,title,96,588,title_size,self._hydrogen_font("title"),402,ink,bold=True)
        metadata = " / ".join(str(value) for value in [project.get("artist") or "未填写主播",project.get("album")] if value)
        if self.custom_fonts and {"artist", "album"} & (self.custom_fonts.faces.keys() | self.custom_fonts.sizes.keys()):
            artist = project.get("artist") or "未填写主播"
            artist_font = self.text_font("artist", "sans", 14)
            _text(draw,artist,78,642,14,self._hydrogen_font("artist"),420,muted)
            x = round(78 + artist_font.getlength(artist + " "))
            if project.get("album") and x < 498:
                _text(draw,"/ " + project["album"],x,642,14,self._hydrogen_font("album"),498-x,muted)
        else:
            _text(draw,metadata,78,642,14,font,420,muted)
        return image

    def _paint_hydrogen_controls(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        project=self.project; duration=self.duration
        palette=hydrogen_theme.theme_ink(project); ink=palette['ink']; muted=palette['muted']
        title=project.get('title') or '未命名歌曲'
        draw.line([(185,804),(150,825),(185,846)],fill=ink,width=2)
        draw.line([(395,804),(430,825),(395,846)],fill=ink,width=2)
        draw.rectangle((278,802,279,847),fill=ink)
        draw.rectangle((307,802,308,847),fill=ink)
        return image

    def _paint_hydrogen_volume(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        project=self.project; duration=self.duration
        palette=hydrogen_theme.theme_ink(project); ink=palette['ink']; muted=palette['muted']
        title=project.get('title') or '未命名歌曲'
        draw.rectangle((78,908,497,924),outline=ink,width=1)
        draw.rectangle((79,909,496,923),fill=ink)
        _text(draw,"VOLUME",78,930,15,self._hydrogen_font("decoration"),color=ink,mono=True)
        _text(draw,"100",464,930,15,self._hydrogen_font("decoration"),color=ink,mono=True)
        return image

    def _paint_hydrogen_footer(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        project=self.project; duration=self.duration
        palette=hydrogen_theme.theme_ink(project); ink=palette['ink']; muted=palette['muted']
        title=project.get('title') or '未命名歌曲'
        _text(draw,project.get("footer") or "CREATED LOCALLY",78,1041,13,self._hydrogen_font("footer"),650,muted,mono=True)
        _text(draw,"1920 x 1080 / LYRIC VIDEO",1564,1041,13,self._hydrogen_font("decoration"),300,muted,mono=True)
        return image

    def _paint_hydrogen_progress(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        project=self.project; duration=self.duration
        palette=hydrogen_theme.theme_ink(project); ink=palette['ink']; muted=palette['muted']
        title=project.get('title') or '未命名歌曲'
        draw.rectangle((78,724,497,740),outline=ink,width=1)
        progress = max(0, min(1, seconds / max(duration, .001)))
        if progress:
            draw.rectangle((79,725,79+max(1,round(418*progress))-1,739),fill=palette["ink"])
        _text(draw,format_time(seconds),78,698,18,self._hydrogen_font("time"),color=palette["ink"],mono=True)
        total = format_time(duration)
        _text(draw,total,498-self.text_font("time","time",18).getlength(total),698,18,self._hydrogen_font("time"),color=palette["ink"],mono=True)
        return image

    def _paint_hydrogen_lyrics(self, seconds=0):
        image=Image.new('RGBA',(WIDTH,HEIGHT))
        draw=ImageDraw.Draw(image)
        hydrogen_theme.draw_frame(image,self._hydrogen_rows,self.project,seconds,self.duration, font, format_time, self.custom_fonts)
        image.paste((0,0,0,0),(0,0,574,1080))
        return image



class ProcessSet:
    """Cancellation handle covering both encoder and decoder, including late starts."""
    def __init__(self):
        import threading
        self.lock=threading.Lock()
        self.processes=[]
        self.cancelled=False

    def add(self,process):
        with self.lock:
            self.processes.append(process)
            if self.cancelled and process.poll() is None: process.terminate()
        return process

    def poll(self):
        with self.lock:
            return None if any(p.poll() is None for p in self.processes) or not self.processes else 0

    def terminate(self):
        with self.lock:
            self.cancelled=True
            for p in self.processes:
                if p.poll() is None: p.terminate()

    def finish(self):
        import subprocess
        self.terminate()
        for p in self.processes:
            try:p.wait(timeout=5)
            except subprocess.TimeoutExpired:p.kill();p.wait(timeout=5)


def decoder_size(source,ffmpeg):
    import subprocess
    ffprobe=Path(ffmpeg).with_name('ffprobe.exe' if str(ffmpeg).lower().endswith('.exe') else 'ffprobe')
    result=subprocess.run([str(ffprobe),'-v','error','-select_streams','v:0','-show_streams','-of','json',str(source)],
                          capture_output=True,text=True,timeout=30,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    if result.returncode:raise ValueError('无法读取视频尺寸')
    streams=json.loads(result.stdout).get('streams',[])
    if not streams:raise ValueError('素材中没有视频轨道')
    stream=streams[0];w=int(stream['width']);h=int(stream['height'])
    rotation=stream.get('tags',{}).get('rotate',0)
    for data in stream.get('side_data_list',[]):
        if 'rotation' in data:rotation=data['rotation']
    if abs(round(float(rotation)))%180==90:w,h=h,w
    if w<=0 or h<=0:raise ValueError('视频尺寸无效')
    ratio=min(1,1920/w,1080/h)
    return max(2,round(w*ratio)),max(2,round(h*ratio))


def render_layout_job(job,ffmpeg,fps,attach,cleanup):
    """Render customized layouts at the requested FPS without temporary PNG sequences."""
    import subprocess, time
    processes=ProcessSet()
    encoder=decoder=None
    logs=[]
    try:
        if job['state']=='cancelled':return
        attach(job,processes)
        renderer=LayoutRenderer(job['project'],job['duration'],job['use_video'])
        with job['lock']:
            if job['state']=='cancelled':return
            job['state']='rendering'
        flags=getattr(subprocess,'CREATE_NO_WINDOW',0)
        encoder_log=(job['path']/'layout-encode.log').open('w+b');logs.append(encoder_log)
        command=[ffmpeg,'-hide_banner','-loglevel','error','-y','-f','rawvideo','-pixel_format','rgb24',
                 '-video_size','1920x1080','-framerate',str(fps),'-i','pipe:0','-i',str(job['source']),
                 '-map','0:v:0','-map','1:a:0?','-c:v','libx264','-preset','veryfast','-crf','18',
                 '-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-t',f"{job['duration']:.6f}",
                 '-movflags','+faststart',str(job['path']/'output.mp4')]
        encoder=processes.add(subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,
                    stderr=encoder_log,creationflags=flags,cwd=job['path']))
        size=None;last_frame=None;decoder_eof=False
        if job['use_video']:
            size=decoder_size(job['source'],ffmpeg)
            decoder_log=(job['path']/'layout-decode.log').open('w+b');logs.append(decoder_log)
            decode=[ffmpeg,'-hide_banner','-loglevel','error','-i',str(job['source']),'-an','-vf',
                    f'fps={fps},scale={size[0]}:{size[1]}:flags=bicubic,setsar=1',
                    '-t',f"{job['duration']:.6f}",'-f','rawvideo','-pix_fmt','rgb24','pipe:1']
            decoder=processes.add(subprocess.Popen(decode,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,
                                stderr=decoder_log,creationflags=flags))
        frame_count=max(1,math.ceil(job['duration']*fps))
        for index in range(frame_count):
            if job['state']=='cancelled':return
            if decoder and not decoder_eof:
                frame_size=size[0]*size[1]*3
                # Buffered reads from the FFmpeg pipe may return a short chunk.
                chunks=[];remaining=frame_size
                while remaining:
                    data=decoder.stdout.read(remaining)
                    if not data:break
                    chunks.append(data);remaining-=len(data)
                if not remaining:
                    last_frame=Image.frombytes('RGB',size,b''.join(chunks))
                else:
                    if remaining != frame_size or decoder.wait(timeout=30)!=0 or last_frame is None:
                        raise ValueError('视频解码失败或素材没有可用画面')
                    decoder_eof=True
            image=renderer.render(index/fps,last_frame)
            encoder.stdin.write(image.convert('RGB').tobytes())
            job['progress']=.95*(index+1)/frame_count
        encoder.stdin.close();encoder.stdin=None
        if encoder.wait(timeout=180)!=0:
            encoder_log.seek(0)
            raise ValueError('视频编码失败：'+encoder_log.read()[-1200:].decode('utf-8',errors='replace'))
        if not (job['path']/'output.mp4').is_file():raise ValueError('没有生成视频文件')
        with job['lock']:
            if job['state']=='cancelled':return
            job['progress']=1
            job['state']='done'
            job['terminal_at']=time.monotonic()
    except Exception as exc:
        with job['lock']:
            if job['state']!='cancelled':
                job['state']='error';job['terminal_at']=time.monotonic()
                job['error']='自定义布局合成失败：'+str(exc)[-900:]
    finally:
        processes.finish()
        for log in logs:log.close()
        if encoder and encoder.stdin:
            try:encoder.stdin.close()
            except OSError:pass
        if decoder and decoder.stdout:decoder.stdout.close()
        with job['lock']:
            job['process']=None;done=job['state']=='done'
        cleanup(job,keep_output=done)

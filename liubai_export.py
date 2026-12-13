"""Liubai: cached artwork and synchronized libass lyrics for the layered encoder."""
import base64
import io
import math
import re
from pathlib import Path
from PIL import Image
from direct_video import ASS_HEADER, _label
from layout_render import normalize_layout
from studio_fonts import StudioFonts


def number(value, lo, hi):
    n = float(value)
    if not math.isfinite(n) or not lo <= n <= hi:
        raise ValueError("留白画面参数超出范围")
    return n


def raster(value, size):
    if not value.startswith('data:image/png;base64,'):
        raise ValueError('留白图层格式错误')
    with Image.open(io.BytesIO(base64.b64decode(value.split(',', 1)[1], validate=True)), formats=['PNG']) as image:
        if image.size != size:
            raise ValueError('留白图层大小不符')
        return image.convert('RGBA')


def lyrics(path, data, box, fonts, duration, transform):
    events = []
    align = {'left':0, 'center':.5, 'right':1}[data['align']]
    zoom = transform['scale']
    x = box['x'] + transform['x'] + align * box['width'] * zoom
    ink = data['ink']
    if not re.fullmatch(r'#[0-9a-fA-F]{6}', ink):
        raise ValueError('歌词颜色无效')
    # CSS uses the em square. libass uses the sum of the ascender and descender.
    metrics = {}
    for role, name in [('lyric', 'sans_bold'), ('translation','sans')]:
        font = fonts.pil(role, name, 100)
        metrics[role] = (fonts.ass(role), sum(font.getmetrics()) / font.size, font)
    for line in data['rows']:
        height = number(line['height'], 1, 10000)
        px = number(line['px'], 1, 200)
        sub_size = number(line['subSize'], 1, 200)
        sub = line['sub']
        face, ratio, _ = metrics['lyric']
        sub_face, sub_ratio, sub_font = metrics['translation']
        if sub:
            sub_width = sub_font.getlength(sub) * sub_size / sub_font.size
            sub_size *= min(1, box['width']/max(1,sub_width))
        rows = [(r['text'],number(r['w'],0,2000),number(r['offset'],0,1e7)) for r in line['rows']]
        for a,b,y10,scale1000,alpha255,blur10,fill,dim255 in line['events']:
            start = int(number(a,0,360010))
            end = min(int(number(b,0,360010)),math.ceil(duration*100))
            y = box['y'] + transform['y'] + (number(y10,-100000,100000) / 10 - box['y']) * zoom
            scale = number(scale1000,1,1000) / 1000 * zoom
            alpha = number(alpha255,0,255) / 255
            dim = number(dim255,0,255) / 255
            blur = number(blur10,0,100) / 10 * zoom
            top = -height / 2 + px*.6
            for text,width,offset in rows:
                left = x - align*width*scale
                cy = y+(top-px*.10)*scale
                args = (events,start,end,text,round(left,2),round(cy,2),round(px*ratio,2),ink)
                style = dict(bold=True, font_name=face, alignment=4, scale=scale, blur=blur)
                _label(*args,alpha*dim,**style)
                if fill > offset:
                    edge = left+(fill-offset)*scale
                    if fill >= offset+width-.5:
                        _label(*args,alpha,layer=3,**style)
                    else:
                        feather=px*scale*.36
                        start_x=0
                        for step,weight in ((-1,1),(-.5,.875),(0,.625),(.5,.375),(1,.125)):
                            end_x=max(0,min(1920,round(edge+step*feather)))
                            if end_x>start_x:
                                _label(*args,alpha*weight,layer=3,clip=(start_x,0,end_x,1080),**style)
                            start_x=end_x
                top += px*1.23
            if sub:
                _label(events,start,end,sub,round(x,2),round(y+(height/2-line['subSize']*.78)*scale,2),
                       round(sub_size*sub_ratio,2),ink,alpha*.75,alignment=4+round(2*align),
                       font_name=sub_face,scale=scale,blur=blur)
            if len(events)>1400000:
                raise ValueError('留白歌词数据过长，请分段合成')
    path.write_text(ASS_HEADER+'\n'.join(events)+'\n',encoding='utf-8-sig')


def build_assets(job):
    path = Path(job['path'])
    project = job['project']
    data = project.get('liubaiRender')
    if not data:
        raise ValueError('缺少留白图层，请刷新页面后重新合成')
    layout = normalize_layout(project)
    bounds = {key:{axis:int(number(data['bounds'][key][axis], -1920 if axis in ('x','y') else 1,1920))
                   for axis in ('x','y','width','height')} for key in ('cover','lyrics')}
    raster(data['background'], (1920,1080)).save(path/'layout-background.png')
    box = bounds['cover']
    size = box['width']
    trans = layout['cover']
    layers = {}
    dynamic = trans['visible'] and job['use_video']
    if trans['visible']:
        image = raster(data['artwork'],(size,size))
        if dynamic:
            image.getchannel('A').save(path/'layout-cover-mask.png')
        else:
            width = max(1, round(size*trans['scale']))
            if width!=size:
                image=image.resize((width,width),Image.Resampling.LANCZOS)
            layer=Image.new('RGBA',(1920,1080))
            layer.alpha_composite(image,(round(box['x']+trans['x']),round(box['y']+trans['y'])))
            layers['cover']='layout-layer-cover.png'
            layer.save(path/layers['cover'])
    if layout['lyrics']['visible']:
        lyrics(path/'layout-lyrics.ass',data,bounds['lyrics'],job.get('fonts') or StudioFonts(),job['duration'],layout['lyrics'])
    return dict(layout=layout,bounds=bounds,layers=layers,dynamic_cover=dynamic,
                cover_box=(box['x'],box['y'],size),adaptive_groups=[])


"""Centered record layout for static frames and offline rendering."""
import math
from PIL import Image, ImageColor, ImageDraw, ImageFilter
import hydrogen_theme

LABEL = (800, 250, 320)

def lyric_motion(lines, seconds, parse_time):
    selected=-1
    for index,line in enumerate(lines):
        if parse_time(line.get("time",0)) > seconds:
            break
        selected=index
    if selected < 0:
        return []
    def ease(value):
        return 1-(1-max(0,min(1,value)))**3
    rows=[]
    for index in range(selected):
        start=parse_time(lines[index].get("time",0))
        end=parse_time(lines[index+1].get("time",0))
        if end <= start or seconds >= end+.3:
            continue
        entered=ease((end-start)/.3)
        exited=ease((seconds-end)/.3)
        rows.append({"line":lines[index],"alpha":entered*(1-exited),
                     "offset":72*(1-entered)*(1-exited)-72*exited})
    current_time=parse_time(lines[selected].get("time",0))
    progress=ease((seconds-current_time)/.3)
    rows.append({"line":lines[selected],"alpha":progress,"offset":72*(1-progress)})
    return rows

def colors(project):
    return hydrogen_theme.display_colors({**project, "hydrogenAppearance":"dark"})

def accent(project):
    sample = colors(project)[1]
    return tuple(min(255, round(v * 2.4 + 65)) for v in sample)

def make_base(project, use_video, artwork, external, font):
    stops = colors(project)
    small = Image.new("RGB",(1,270))
    for y in range(270):
        t=y/269
        if t < .55:
            a,b,p=stops[0],stops[1],t/.55
        else:
            a,b,p=stops[1],(5,7,12),(t-.55)/.45
        small.putpixel((0,y),tuple(round(x+(z-x)*p) for x,z in zip(a,b)))
    image=small.resize((1920,1080),Image.Resampling.BILINEAR).convert("RGBA")
    shadow=Image.new("RGBA",image.size)
    ImageDraw.Draw(shadow).ellipse((686,136,1234,684),fill=(0,0,0,55))
    image.alpha_composite(shadow)
    d=ImageDraw.Draw(image)
    d.ellipse((700,150,1220,670),fill="#0c0d10",outline="#303036",width=3)
    for n in range(50):
        r=169+n*1.75
        shade=29 if n%5==0 else 20
        d.ellipse((960-r,410-r,960+r,410+r),outline=(shade,shade,shade+2,255),width=1)
    art=Image.new("RGBA",(320,320),(23,38,49,255))
    art.alpha_composite(artwork.resize((320,320),Image.Resampling.LANCZOS))
    mask=Image.new("L",(320,320),0)
    ImageDraw.Draw(mask).ellipse((0,0,319,319),fill=255)
    if use_video or external:
        image.paste((0,0,0,0),(800,250,1120,570),mask)
    else:
        image.paste(art,(800,250),mask)
    d=ImageDraw.Draw(image)
    d.line([(960,34),(980,135),(1001,188),(1094,270)],fill="#f6f4f1",width=12,joint="curve")
    d.ellipse((944,18,976,50),fill="#f8f7f5")
    d.polygon([(1083,254),(1101,251),(1127,273),(1110,291)],fill="#f8f7f5")
    def center(value,y,size,color,maxwidth):
        chosen=font("sans",size)
        text=hydrogen_theme.wrap_text(value,chosen.getlength,maxwidth,1)[0]
        d.text((960,y),text,font=chosen,fill=color,anchor="mt")
    center(project.get("title") or "未命名歌曲",715,44,"#f4f1ef",1000)
    center(project.get("artist") or "未填写主播",778,25,"#b8abb0",1000)
    return image,art

def draw_frame(image, art, project, lyrics, seconds, duration, external, use_video, font, parse_time):
    if not use_video and not external:
        period=project.get("vinylSecondsPerTurn",40)
        try: period=max(5,min(80,float(period)))
        except (ValueError,TypeError): period=40
        if not math.isfinite(period): period=40
        rotated=art.rotate(-360*(max(0,seconds)%period)/period,resample=Image.Resampling.BICUBIC)
        mask=Image.new("L",(320,320),0)
        ImageDraw.Draw(mask).ellipse((1,1,318,318),fill=255)
        image.paste(rotated,(800,250),mask)
    lyric_layer=Image.new("RGBA",(1920,220))
    for row in lyric_motion(lyrics,seconds,parse_time):
        row_layer=Image.new("RGBA",lyric_layer.size)
        d=ImageDraw.Draw(row_layer)
        selected=row["line"]
        for value,y,size,color in [(selected.get("text") or "（空白歌词）",862,31,"#ece3e5"),
                                    (selected.get("translation",""),910,20,"#b8a9ae")]:
            if value:
                chosen=font("sans",size)
                text=hydrogen_theme.wrap_text(value,chosen.getlength,1400,1)[0]
                d.text((960,round(y-800+row["offset"])),text,font=chosen,
                       fill=(*ImageColor.getrgb(color),round(255*row["alpha"])),anchor="mt")
        lyric_layer.alpha_composite(row_layer)
    image.alpha_composite(lyric_layer,(0,800))
    progress=max(0,min(1,seconds/max(duration,.001)))
    if progress:
        width=round(1920*progress)
        glow=Image.new("RGBA",(1920,40))
        gd=ImageDraw.Draw(glow)
        gd.rectangle((0,22,width,26),fill=(*accent(project),180))
        glow=glow.filter(ImageFilter.GaussianBlur(8))
        ImageDraw.Draw(glow).rectangle((0,23,width,24),fill=(*accent(project),210))
        image.alpha_composite(glow,(0,1055))
    return image

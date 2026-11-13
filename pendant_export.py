"""FFmpeg helpers for timed, transparent media overlays."""
import math, re
import subprocess


def active_pendants(project):
    theme = project.get('theme')
    values = project.get('pendants', {})
    items = values.get(theme, []) if isinstance(values, dict) else []
    return [p for p in items if isinstance(p, dict) and p.get('visible') is not False]


def _finite(value, default, low, high):
    try:
        value=float(value)
        return max(low,min(high,value)) if math.isfinite(value) else default
    except (ValueError,TypeError): return default


def add_inputs(command, items, sources, index, fps, codecs=None, duration=None):
    inputs={}
    for item in items:
        ident=item['id']; mime=item.get('mime','')
        if ident not in sources: raise ValueError('挂件素材没有完整上传')
        if mime == 'image/gif': command.extend(['-stream_loop','-1','-ignore_loop','1'])
        elif mime.startswith('image/'): command.extend(['-loop','1','-framerate',str(fps)])
        else:
            command.extend(['-stream_loop','-1'])
            codec=(codecs or {}).get(ident)
            if mime=='video/webm' and codec in ('vp8','vp9'):
                command.extend(['-c:v','libvpx-vp9' if codec=='vp9' else 'libvpx'])
        if duration is not None: command.extend(['-t',f'{duration:.6f}'])
        command.extend(['-threads','1','-i',str(sources[ident])]);inputs[ident]=index;index+=1
    return inputs,index


def apply_layer(graph, current, items, inputs, layer, fps):
    for item in items:
        if item.get('layer','top') != layer: continue
        ident=item['id'];index=inputs[ident];n=sum(']overlay=' in line and '[pendant_out_' in line for line in graph)
        width=round(_finite(item.get('width'),300,1,3840));height=round(_finite(item.get('height'),300,1,2160))
        x=_finite(item.get('x'),960,-1920,3840);y=_finite(item.get('y'),540,-1080,2160)
        angle=_finite(item.get('angle'),0,-3600,3600)
        start=_finite(item.get('start'),0,0,3600);end=_finite(item.get('end'),3600,start,3600)
        if item.get('squash') is True:
            wide=max(width,round(width*1.2))
            width_expr=f'max(1,min({wide},floor({width}*(1.1-0.1*cos(4*PI*t))+0.5)))'
            height_expr=f'max(1,min({height},floor({height}*(0.8+0.2*cos(4*PI*t))+0.5)))'
            geometry=(f"format=rgba,scale=w='{width_expr}':h='{height_expr}':"
                      f"eval=frame:flags=lanczos,pad={wide}:{height}:(ow-iw)/2:oh-ih:color=black@0:eval=frame")
        else:
            geometry=f'scale={width}:{height}:flags=lanczos,format=rgba'
        graph.append(f'[{index}:v]setpts=PTS-STARTPTS,fps={fps},{geometry},rotate={angle:g}*PI/180:ow=rotw(iw):oh=roth(ih):c=none[pendant_image_{n}]')
        out=f'pendant_out_{n}'
        graph.append(f'[{current}][pendant_image_{n}]overlay={x:g}-overlay_w/2:{y:g}-overlay_h/2:format=auto:enable=\'gte(t,{start:g})*lt(t,{end:g})\'[{out}]')
        current=out
    return current


def has_audio(ffmpeg, path):
    probe=subprocess.run([str(ffmpeg),'-hide_banner','-i',str(path)],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                         text=True,encoding='utf-8',errors='replace',timeout=20,
                         creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    return 'Audio:' in probe.stdout


def detect_video_codec(ffmpeg, path):
    probe=subprocess.run([str(ffmpeg),'-hide_banner','-i',str(path)],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                         text=True,encoding='utf-8',errors='replace',timeout=20,
                         creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    match=re.search(r'Video:\s*(vp8|vp9)\b',probe.stdout,re.IGNORECASE)
    return match.group(1).lower() if match else None


def add_audio_mix(graph, items, inputs, sources, source, ffmpeg, duration):
    streams=[]
    if has_audio(ffmpeg,source):
        graph.append('[1:a]asetpts=PTS-STARTPTS[pendant_audio_main]');streams.append('pendant_audio_main')
    for item in items:
        if item.get('muted',True) or not str(item.get('mime','')).startswith('video/'): continue
        if not has_audio(ffmpeg,sources[item['id']]): continue
        start=_finite(item.get('start'),0,0,3600);end=_finite(item.get('end'),duration,start,duration)
        label='pendant_audio_'+str(len(streams))
        graph.append(f"[{inputs[item['id']]}:a]asetpts=PTS-STARTPTS,volume='if(gte(t,{start:g})*lt(t,{end:g}),1,0)':eval=frame[{label}]")
        streams.append(label)
    if not streams:return None
    if len(streams)==1:return streams[0]
    graph.append(''.join(f'[{label}]' for label in streams)+f'amix=inputs={len(streams)}:duration=longest:normalize=0[pendant_mixed_audio]')
    return 'pendant_mixed_audio'

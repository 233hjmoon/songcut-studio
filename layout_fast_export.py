"""FFmpeg composition of independently positioned layout layers.

Python prepares still component images once; FFmpeg handles video, rotation and
timed ASS overlays. No source video frames pass through Python.
"""
from pathlib import Path
import math
from PIL import Image, ImageDraw
from layout_render import LayoutRenderer, SCHEMA, transform_layer
from direct_video import ass_filter, write_ass
from renderer import vinyl_seconds_per_turn
import hydrogen_theme
from pendant_export import active_pendants, add_inputs, apply_layer, add_audio_mix, detect_video_codec

WIDTH, HEIGHT = 1920, 1080

def _rail(theme, project):
    image=Image.new('RGBA',(WIDTH,HEIGHT)); draw=ImageDraw.Draw(image)
    if theme=='flow-player':
        draw.rectangle((96,820,654,823),fill=(255,255,255,95))
        draw.rectangle((96,950,654,954),fill=(255,255,255,120))
    elif theme=='vinyl-player':
        draw.rectangle((110,946,1810,949),fill=(244,249,255,102))
    elif theme=='hydrogen-player':
        draw.rectangle((78,724,497,740),outline=hydrogen_theme.theme_ink(project)['ink'],width=1)
    return image

def build_fast_assets(job, contrast=None):
    path=Path(job['path']); project=job['project']; theme=project['theme']
    if theme=='liubai':
        from liubai_export import build_assets
        return build_assets(job)
    renderer=LayoutRenderer(project,job['duration'],job['use_video'],fonts=job.get('fonts'))
    layout=renderer.layout; bounds=SCHEMA[theme]
    renderer.background.save(path/'layout-background.png')
    write_ass(project,job['duration'],path/'layout-lyrics.ass',only='lyrics',contrast=contrast,fonts=job.get('fonts'))
    write_ass(project,job['duration'],path/'layout-progress.ass',only='progress',fonts=job.get('fonts'))
    dynamic_cover = bool(layout['cover']['visible'] and (job['use_video'] or theme in ('vinyl-player','center-record')))
    if dynamic_cover:
        if theme=='flow-player': box=(94,126,560); radius=12
        elif theme=='hydrogen-player': box=(78,130,420); radius=0
        elif theme=='center-record': box=(800,250,320); radius=-1
        else: box=(400,360,300); radius=-1
        size=box[2]; mask=Image.new('L',(size,size)); draw=ImageDraw.Draw(mask)
        if radius<0: draw.ellipse((0,0,size-1,size-1),fill=255)
        elif radius: draw.rounded_rectangle((0,0,size-1,size-1),radius=radius,fill=255)
        else: draw.rectangle((0,0,size-1,size-1),fill=255)
        mask.save(path/'layout-cover-mask.png')
        if not job['use_video']:
            backing=Image.new('RGBA',(size,size),'#172631')
            backing.alpha_composite(renderer.artwork.resize((size,size),Image.Resampling.LANCZOS))
            backing.convert('RGB').save(path/'layout-cover-source.png')
    else: box=None
    layers={}
    for key,trans in layout.items():
        if not trans['visible'] or key=='lyrics': continue
        if key=='progress':
            image=_rail(theme,project)
        else:
            image=renderer.painters[key](0)
            if key=='cover' and dynamic_cover:
                x,y,size=box
                mask=Image.open(path/'layout-cover-mask.png').convert('L')
                image.paste((0,0,0,0),(x,y,x+size,y+size),mask)
                if theme=='vinyl-player':
                    ImageDraw.Draw(image).ellipse((399,359,701,661),outline=(241,230,208,188),width=5)
        name=f'layout-layer-{key}.png'
        transform_layer(image,bounds[key],trans).save(path/name)
        layers[key]=name
    # Precombine consecutive still layers once while preserving their order.
    # The animated cover, lyric and progress overlays remain at their own depth.
    adaptive_groups = job.get('adaptive_groups', {})
    for group, values in adaptive_groups.items():
        (path/f'layout-contrast-{group}.raw').write_bytes(b''.join(bytes([round(max(0,min(1,v))*255)])*4 for v in values))
    batches={}; pending=[]
    def flush():
        if not pending:return
        if len(pending)==1:
            batches[pending[0]]=layers[pending[0]]
        else:
            combined=Image.new('RGBA',(WIDTH,HEIGHT))
            for item in pending:
                with Image.open(path/layers[item]) as layer:combined.alpha_composite(layer.convert('RGBA'))
            name=f'layout-batch-{len(batches)}.png';combined.save(path/name)
            batches[pending[-1]]=name
        pending.clear()
    pendant_layers={item.get('layer','top') for item in active_pendants(project)}
    for key,trans in layout.items():
        if key in pendant_layers:flush()
        if not trans['visible']:continue
        if key=='cover' and dynamic_cover:flush()
        if key in adaptive_groups:flush()
        if key in ('lyrics','progress'):flush()
        if key in layers:pending.append(key)
        if key=='progress' or key in adaptive_groups:flush()
    flush();layers=batches
    return {'layout':layout,'bounds':bounds,'layers':layers,'cover_box':box,'dynamic_cover':dynamic_cover,'adaptive_groups':list(adaptive_groups)}

def build_fast_command(job,ffmpeg,fps,assets):
    path=Path(job['path']);project=job['project'];theme=project['theme'];duration=job['duration']
    cmd=[str(ffmpeg),'-hide_banner','-loglevel','error','-y','-filter_complex_threads','1',
         '-loop','1','-framerate',str(fps),'-t',f'{duration:.6f}','-threads','1','-i',str(path/'layout-background.png'),'-threads','1','-i',str(job['source'])]
    index=2; inputs={}
    if job.get('background'):
        inputs['background_video']=index;index+=1
        cmd+=['-stream_loop','-1','-t',f'{duration:.6f}','-threads','1','-i',str(job['background'])]
    for group in assets.get('adaptive_groups', []):
        inputs['contrast_'+group]=index;index+=1
        cmd+=['-f','rawvideo','-pixel_format','gray','-video_size','2x2','-framerate','5','-i',str(path/f'layout-contrast-{group}.raw')]
    for key,name in assets['layers'].items():
        inputs[key]=index;index+=1;cmd+=['-loop','1','-framerate',str(fps),'-t',f'{duration:.6f}','-threads','1','-i',str(path/name)]
    if assets['dynamic_cover']:
        inputs['mask']=index;index+=1;cmd+=['-loop','1','-framerate',str(fps),'-t',f'{duration:.6f}','-threads','1','-i',str(path/'layout-cover-mask.png')]
        if not job['use_video']:
            inputs['cover_source']=index;index+=1;cmd+=['-loop','1','-framerate',str(fps),'-t',f'{duration:.6f}','-threads','1','-i',str(path/'layout-cover-source.png')]
    pendants=active_pendants(project)
    sources=job.get('pendant_sources',{})
    codecs={p['id']:detect_video_codec(ffmpeg,sources[p['id']]) for p in pendants if p.get('mime')=='video/webm' and p['id'] in sources}
    pendant_inputs,index=add_inputs(cmd,pendants,sources,index,fps,codecs,duration)
    graph=[]
    if theme in ('flow-player','vinyl-player') and job.get('background'):
        bg=inputs['background_video']
        from auto_lyrics import background_blur
        radius=background_blur(project)
        blur_filter=f',gblur=sigma={radius:g}' if radius else ''
        graph.append(f'[{bg}:v]fps={fps},scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1{blur_filter},format=rgba[base0]')
        if assets['dynamic_cover'] and job['use_video']:graph.append('[1:v]null[cover_src]')
    elif theme=='flow-player' and job['use_video']:
        if assets['dynamic_cover']:graph.append('[1:v]split=2[ambient_src][cover_src]')
        else:graph.append('[1:v]null[ambient_src]')
        graph.append(f'[ambient_src]tpad=stop_mode=clone:stop_duration={duration:.6f},fps={fps},scale=480:270:force_original_aspect_ratio=increase:flags=bilinear,crop=480:270,boxblur=6:2,scale=1920:1080:flags=bilinear,eq=saturation=0.75[ambient]')
        graph.append('[ambient][0:v]overlay=0:0:format=auto[base0]')
    else:
        graph.append('[0:v]format=rgba[base0]')
        if assets['dynamic_cover'] and job['use_video']:graph.append('[1:v]null[cover_src]')
    for group in assets.get('adaptive_groups', []):
        count = 2 if group == 'progress' and group in assets['layers'] else 1
        mask_src=inputs['contrast_'+group]
        graph.append(f'[{mask_src}:v]scale=1920:1080:flags=neighbor,format=gray,split={count}' + ''.join(f'[contrast_{group}_{i}]' for i in range(count)))
    contrast_count={group:0 for group in assets.get('adaptive_groups', [])}
    def adapt(layer,group):
        if group not in contrast_count:return layer
        number=contrast_count[group];contrast_count[group]+=1
        base=f'contrast_layer_{group}_{number}'
        graph.append(f'[{layer}]format=gbrap,split=2[{base}_light][{base}_tmp]')
        graph.append(f'[{base}_tmp]lutrgb=r=negval:g=negval:b=negval[{base}_dark]')
        graph.append(f'[{base}_light][{base}_dark][contrast_{group}_{number}]maskedmerge,format=rgba[{base}_out]')
        return base+'_out'
    current='base0'; counter=0
    def overlay(layer,x=0,y=0):
        nonlocal current,counter
        counter+=1;out=f'base{counter}'
        graph.append(f'[{current}][{layer}]overlay={x}:{y}:format=auto:eof_action=repeat[{out}]');current=out
    def add_ass(key):
        nonlocal current
        if theme=='liubai':
            graph.append(f'[{current}]{ass_filter("layout-lyrics.ass",job)}[liubai_text]')
            current='liubai_text'
            return
        transform=assets['layout'][key];box=assets['bounds'][key];scale=transform['scale']
        width=max(2,round(WIDTH*scale));height=max(2,round(HEIGHT*scale))
        x=round(box['x']+transform['x']-box['x']*scale);y=round(box['y']+transform['y']-box['y']*scale)
        graph.append(f'color=c=black@0:s=1920x1080:r={fps}:d={duration:.6f},format=rgba,{ass_filter(f"layout-{key}.ass", job)}:alpha=1,scale={width}:{height}:flags=bilinear[ass_{key}]')
        overlay(adapt('ass_'+key,key),x,y)
    for key,trans in assets['layout'].items():
        current=apply_layer(graph,current,pendants,pendant_inputs,key,fps)
        if not trans['visible']:continue
        if key=='cover' and assets['dynamic_cover']:
            x,y,size=assets['cover_box'];t=trans;bounds=assets['bounds']['cover']
            if job['use_video']:
                pos=job['placement'];w=max(643,round(pos['dw']));h=max(643,round(pos['dh']))
                cx=min(w-643,max(0,round(-pos['dx'])));cy=min(h-643,max(0,round(-pos['dy'])))
                graph.append(f'[cover_src]tpad=stop_mode=clone:stop_duration={duration:.6f},fps={fps},scale={w}:{h}:flags=lanczos,setsar=1,crop=643:643:{cx}:{cy},scale={size}:{size}:flags=lanczos,format=rgb24[cover_pixels]')
            else:graph.append(f'[{inputs["cover_source"]}:v]format=rgb24[cover_pixels]')
            src='cover_pixels'
            if theme in ('vinyl-player','center-record'):
                period=vinyl_seconds_per_turn(project.get('vinylSecondsPerTurn'))
                graph.append(f'[{src}]rotate=2*PI*t/{period:g}:ow={size}:oh={size}:fillcolor=black[cover_rotated]');src='cover_rotated'
            graph.append(f'[{inputs["mask"]}:v]format=gray[cover_mask]')
            scaled=max(2,round(size*t['scale']))
            graph.append(f'[{src}][cover_mask]alphamerge,format=rgba,scale={scaled}:{scaled}:flags=lanczos[cover_video]')
            px=round(bounds['x']+t['x']+(x-bounds['x'])*t['scale']);py=round(bounds['y']+t['y']+(y-bounds['y'])*t['scale'])
            overlay('cover_video',px,py)
        if key in inputs:overlay(adapt(str(inputs[key])+':v',key))
        if key in ('lyrics','progress'):add_ass(key)
    current=apply_layer(graph,current,pendants,pendant_inputs,'top',fps)
    audio=add_audio_mix(graph,pendants,pendant_inputs,job.get('pendant_sources',{}),job['source'],ffmpeg,duration) if pendants else None
    graph.append(f'[{current}]format=yuv420p[v]')
    cmd+=['-filter_complex',';'.join(graph),'-map','[v]','-map',('['+audio+']') if audio else '1:a:0?',
          '-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-r',str(fps),
          '-c:a','aac','-b:a','192k','-t',f'{duration:.6f}','-movflags','+faststart',
          '-progress','pipe:1','-nostats',str(path/'output.mp4')]
    return cmd

def render_fast_job(job, ffmpeg, fps, attach_process, clean_job_files):
    import subprocess, time
    process=None; tail=[]
    try:
        if job['state']=='cancelled':return
        contrast = None
        if job.get('background') and job['project'].get('theme') in ('flow-player', 'vinyl-player'):
            from auto_lyrics import sample_background_groups
            from layout_render import normalize_layout
            layout=normalize_layout(job['project'])
            groups=['lyrics'] + [group for group in ('info','progress','controls','footer') if layout[group]['visible']]
            samples=sample_background_groups(ffmpeg,job['background'],job['duration'],job['project'],groups)
            contrast=samples.pop('lyrics')
            job['adaptive_groups']=samples
        assets=build_fast_assets(job, contrast)
        if job['state']=='cancelled':return
        with job['lock']:
            if job['state']=='cancelled':return
            job['state']='rendering';job['progress']=.03
        command=build_fast_command(job,ffmpeg,fps,assets)
        process=subprocess.Popen(command,cwd=job['path'],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                                 text=True,encoding='utf-8',errors='replace',creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        attach_process(job,process)
        for raw in process.stdout:
            line=raw.strip();tail.append(line);tail=tail[-10:]
            if line.startswith('out_time_us='):
                try:job['progress']=.03+.97*min(1,int(line.split('=',1)[1])/1_000_000/job['duration'])
                except ValueError:pass
        result=process.wait()
        if result or not (job['path']/'output.mp4').is_file():
            raise ValueError('视频合成失败：'+' '.join(tail[-5:])[-900:])
        with job['lock']:
            if job['state']=='cancelled':return
            job['state']='done';job['progress']=1;job['terminal_at']=time.monotonic()
        clean_job_files(job,keep_output=True)
    except Exception as exc:
        with job['lock']:
            if job['state']!='cancelled':
                job['state']='error';job['terminal_at']=time.monotonic();job['error']='布局合成失败：'+str(exc)[-900:]
    finally:
        if process and process.poll() is None:
            process.terminate()
            try:process.wait(timeout=5)
            except subprocess.TimeoutExpired:process.kill();process.wait(timeout=5)
        if process and process.stdout:
            process.stdout.close()
        with job['lock']:
            job['process']=None;done=job['state']=='done'
        if not done:clean_job_files(job)

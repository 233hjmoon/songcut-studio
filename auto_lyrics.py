"""Sample a background and choose a stable contrast for flow-player lyrics."""
import math
import subprocess

RATE = 5

def background_blur(project):
    try:
        key = 'vinylBackgroundBlur' if project.get('theme') == 'vinyl-player' else 'flowBackgroundBlur'
        value = float(project.get(key, 0))
    except (TypeError, ValueError):
        return 0.0
    return min(30.0, max(0.0, value)) if math.isfinite(value) else 0.0

def timeline(samples, rate=RATE):
    state = None
    amount = 0.0
    result = []
    for sample in samples:
        brightness = sample / 255
        if brightness >= .58: state = 1
        elif brightness <= .42: state = 0
        elif state is None: state = 1 if brightness >= .5 else 0
        if not result: amount = float(state)
        else: amount += (state - amount) * (1 - math.exp(-1 / rate / .25))
        result.append(amount)
    return result

def sample_rectangle(project, group='lyrics'):
    from layout_render import normalize_layout, SCHEMA
    theme = 'vinyl-player' if project.get('theme') == 'vinyl-player' else 'flow-player'
    spec = SCHEMA[theme][group]
    transform = normalize_layout(project)[group]
    scale = transform['scale']
    if group == 'lyrics' and theme == 'flow-player':
        sx, sy, w, h = 810, 460, 950, 110
    elif group == 'lyrics':
        sx, sy, w, h = 1058, 500, 650, 110
    else:
        sx, sy, w, h = spec['x'], spec['y'], spec['width'], spec['height']
    x = spec['x'] + transform['x'] + (sx - spec['x']) * scale
    y = spec['y'] + transform['y'] + (sy - spec['y']) * scale
    w *= scale; h *= scale
    left = max(0, min(319, int(x / 6)))
    top = max(0, min(179, int(y / 6)))
    right = max(left + 1, min(320, int((x + w) / 6)))
    bottom = max(top + 1, min(180, int((y + h) / 6)))
    return left, top, right - left, bottom - top

def sample_background(ffmpeg, path, duration, project, group='lyrics'):
    left, top, width, height = sample_rectangle(project, group)
    blur = background_blur(project) / 6
    blur_filter = f'gblur=sigma={blur:.4f},' if blur else ''
    vf = (f'fps={RATE},scale=320:180:force_original_aspect_ratio=increase,'
          f'crop=320:180,{blur_filter}crop={width}:{height}:{left}:{top},scale=1:1:flags=area,format=gray')
    result = subprocess.run([str(ffmpeg), '-v', 'error', '-stream_loop', '-1', '-i', str(path),
                             '-t', f'{duration:.6f}', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'],
                            capture_output=True, timeout=max(30, min(1800, duration * 3 + 30)),
                            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if result.returncode or not result.stdout:
        raise ValueError('背景亮度分析失败，请检查背景素材')
    return timeline(result.stdout)


def sample_background_groups(ffmpeg, path, duration, project, groups):
    if not groups: return {}
    if len(groups) == 1: return {groups[0]: sample_background(ffmpeg, path, duration, project, groups[0])}
    blur = background_blur(project) / 6
    blur_filter = f',gblur=sigma={blur:.4f}' if blur else ''
    labels = ''.join(f'[sample{i}]' for i in range(len(groups)))
    filters = [f'[0:v]fps={RATE},scale=320:180:force_original_aspect_ratio=increase,crop=320:180{blur_filter},split={len(groups)}{labels}']
    for i, group in enumerate(groups):
        left, top, width, height = sample_rectangle(project, group)
        filters.append(f'[sample{i}]crop={width}:{height}:{left}:{top},scale=1:1:flags=area,format=gray[pixel{i}]')
    filters.append(''.join(f'[pixel{i}]' for i in range(len(groups))) + f'hstack=inputs={len(groups)}[out]')
    result = subprocess.run([str(ffmpeg), '-v', 'error', '-stream_loop', '-1', '-i', str(path), '-t', f'{duration:.6f}',
                             '-filter_complex', ';'.join(filters), '-map', '[out]', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'],
                            capture_output=True, timeout=max(30, min(1800, duration * 3 + 30)),
                            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if result.returncode or not result.stdout or len(result.stdout) % len(groups):
        raise ValueError('背景亮度分析失败，请检查背景素材')
    return {group: timeline(result.stdout[index::len(groups)]) for index, group in enumerate(groups)}

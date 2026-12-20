"""Prepare one accurately cut video clip for the studio."""

import json
from concert_mix import mixed_command, mute_filter
from clip_tools import gain_filter, master, splice
import math
from pathlib import Path
import subprocess


def parse_clip_bounds(start, end):
    if isinstance(start, bool) or isinstance(end, bool):
        raise ValueError("剪辑时间无效")
    start, end = float(start), float(end)
    if not math.isfinite(start) or not math.isfinite(end) or not 0 <= start < end:
        raise ValueError("剪辑起点必须早于终点")
    duration = round(end - start, 6)
    if not 0.1 <= duration <= 3600:
        raise ValueError("片段长度须在 0.1 秒到 60 分钟之间")
    return start, duration


def clip_command(ffmpeg, source, target, start, duration):
    return [
        str(ffmpeg), "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
        "-ss", f"{start:.6f}", "-i", str(source), "-t", f"{duration:.6f}",
        "-map", "0:V:0", "-map", "0:a:0?", "-sn", "-dn",
        "-vf", "setpts=PTS-STARTPTS,pad=ceil(iw/2)*2:ceil(ih/2)*2",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k",
        "-map_chapters", "-1", "-movflags", "+faststart", "-abort_on", "empty_output",
        "-progress", "pipe:1", "-nostats", str(target),
    ]


def kept_ranges(start, end, cuts):
    """Convert non-overlapping source-time removals to intervals to keep."""
    if not isinstance(cuts, list) or len(cuts) > 24:
        raise ValueError("单个选段最多删除 24 个区间")
    removed = []
    for cut in cuts:
        if not isinstance(cut, list) or len(cut) != 2:
            raise ValueError("删除区间格式无效")
        first, length = parse_clip_bounds(*cut)
        removed.append((first, round(first + length, 6)))
    result = []
    cursor = start
    for first, last in sorted(removed):
        if round(first - cursor, 6) < .1 or round(end - last, 6) < .1:
            raise ValueError("删除区间须在选段内且互不重叠，每个保留段至少 0.1 秒")
        result.append((cursor, first))
        cursor = last
    result.append((cursor, end))
    return result


def media_info(probe, source, label):
    result = subprocess.run(
        [str(probe), "-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", str(source)],
        capture_output=True, encoding="utf-8", errors="replace", timeout=20,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if result.returncode:
        raise ValueError("本机无法读取" + label)
    meta = json.loads(result.stdout)
    kinds = {stream.get("codec_type") for stream in meta.get("streams", [])}
    raw_duration = meta.get("format", {}).get("duration")
    duration = None if raw_duration in (None, "N/A") else float(raw_duration)
    return kinds, duration


def clip_graph(cmd, graph, job, video, audio):
    mask = mute_filter(job, 0, 0, job["duration"]) if audio else ""
    if audio:
        mask += gain_filter(job, 0, 0, job["duration"]) + master(job)
    if mask:
        graph.append(f"{audio}anull{mask}[masked]")
        audio = "[masked]"
        script = job["path"] / "mute.ffgraph"
        script.write_text(";".join(graph), encoding="ascii")
        cmd.extend(["-filter_complex_script", str(script)])
    else:
        cmd.extend(["-filter_complex", ";".join(graph)])
    if not job.get("listen"):
        cmd.extend(["-map", video])
    if audio:
        cmd.extend(["-map", audio, "-c:a", "aac", "-b:a", "192k"])


def precise_clip_command(ffmpeg, job, original_audio):
    start = job["clip_start"]
    duration = job["duration"]
    slices = job["kept"]
    accompaniment = job.get("accompaniment")
    video_enabled = not job.get("listen")
    keep_original = original_audio and not accompaniment and "mix" not in job
    cmd = [str(ffmpeg), "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
           "-ss", f"{start:.6f}", "-t", f'{job["clip_source_duration"]:.6f}', "-i", str(job["source"])]
    if not video_enabled and not keep_original and not accompaniment and "mix" not in job:
        raise ValueError("这份录播没有可试听的音轨")
    graph = []
    concat_inputs = []
    count = len(slices)
    if count > 1:
        if video_enabled:
            graph.append(f"[0:v:0]split={count}" + "".join(f"[vs{i}]" for i in range(count)))
        if keep_original:
            graph.append(f"[0:a:0]asplit={count}" + "".join(f"[as{i}]" for i in range(count)))
    for i, (first, last) in enumerate(slices):
        video = f"[vs{i}]" if count > 1 else "[0:v:0]"
        video_label = f"v{i}" if count > 1 else "vout"
        if video_enabled:
            graph.append(f"{video}trim=start={first - start:.6f}:end={last - start:.6f},"
                         f"setpts=PTS-STARTPTS,pad=ceil(iw/2)*2:ceil(ih/2)*2[{video_label}]")
            concat_inputs.append(f"[{video_label}]")
        if keep_original:
            audio = f"[as{i}]" if count > 1 else "[0:a:0]"
            audio_label = f"a{i}" if count > 1 else "aout"
            fade = splice(job, last-first, i>0, i<count-1)
            graph.append(f"{audio}atrim=start={first - start:.6f}:end={last - start:.6f},asetpts=PTS-STARTPTS{fade}[{audio_label}]")
            concat_inputs.append(f"[{audio_label}]")
    if count > 1 and concat_inputs:
        # Coupled concat pads sound to the next video frame at each edit.
        # Concatenate independently so sub-frame cuts match the audio preview.
        if video_enabled and keep_original and (job.get("sound") or job.get("gains")):
            graph.append("".join(concat_inputs[::2]) + f"concat=n={count}:v=1:a=0[vout]")
            graph.append("".join(concat_inputs[1::2]) + f"concat=n={count}:v=0:a=1[aout]")
        else:
            graph.append("".join(concat_inputs) + f"concat=n={count}:v={int(video_enabled)}:a={int(keep_original)}" +
                         ("[vout]" if video_enabled else "") + ("[aout]" if keep_original else ""))
    if accompaniment:
        offset = job["accompaniment_start"]
        delay = f"adelay={round(-offset * 1000)}:all=1," if offset < 0 else ""
        cmd.extend(["-ss", f'{max(0, offset):.6f}', "-t", f"{duration:.6f}", "-i", str(accompaniment)])
        graph.append(f"[1:a:0]asetpts=PTS-STARTPTS,{delay}apad=whole_dur={duration:.6f},atrim=duration={duration:.6f}[aout]")
    if "mix" in job:
        mixed_command(cmd, job, graph, original_audio)
    else:
        clip_graph(cmd, graph, job, "[vout]", "[aout]" if keep_original or accompaniment else None)
    return cmd + [
        "-t", f"{duration:.6f}", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
        "-pix_fmt", "yuv420p", "-fps_mode", "vfr", "-map_chapters", "-1", "-movflags", "+faststart",
        "-abort_on", "empty_output", "-progress", "pipe:1", "-nostats", str(job["path"] / "output.mp4"),
    ]


def ordered_ranges(start, end, spans):
    if not isinstance(spans, list) or not 1 <= len(spans) <= 64:
        raise ValueError("一次可应用 1 到 64 个录播片段")
    ranges = []
    for span in spans:
        if not isinstance(span, list) or len(span) != 2:
            raise ValueError("录播片段格式无效")
        first, length = parse_clip_bounds(*span)
        last = round(first + length, 6)
        if first < start - .000001 or last > end + .000001:
            raise ValueError("编辑片段超出选段")
        ranges.append((first, last))
    if sum(b-a for a,b in ranges) > 3600.000001:
        raise ValueError("编辑后的选段最长为 60 分钟")
    return ranges


def ordered_clip_command(job, ffmpeg, audio):
    # Seek each occurrence separately so repeated and reversed excerpts never
    # require retaining the intervening decoded footage in memory.
    cmd = [str(ffmpeg), "-hide_banner", "-loglevel", "error", "-nostdin", "-y"]
    graph, labels = [], []
    for i, (a,b) in enumerate(job["kept"]):
        cmd.extend(["-threads","1","-ss",f"{a:.6f}","-t",f"{b-a:.6f}","-i",str(job["source"])])
        graph.append(f"[{i}:v:0]setpts=PTS-STARTPTS,pad=ceil(iw/2)*2:ceil(ih/2)*2[v{i}]")
        labels.append(f"[v{i}]")
        if audio:
            fade = splice(job, b-a, i>0, i<len(job["kept"])-1)
            graph.append(f"[{i}:a:0]asetpts=PTS-STARTPTS{fade}[a{i}]")
            labels.append(f"[a{i}]")
    if audio and (job.get("sound") or job.get("gains")):
        graph.append("".join(labels[::2]) + f"concat=n={len(job['kept'])}:v=1:a=0[v]")
        graph.append("".join(labels[1::2]) + f"concat=n={len(job['kept'])}:v=0:a=1[a]")
    else:
        graph.append("".join(labels) + f"concat=n={len(job['kept'])}:v=1:a={int(audio)}[v]" + ("[a]" if audio else ""))
    cmd.extend(["-filter_complex_threads", "1"])
    clip_graph(cmd, graph, job, "[v]", "[a]" if audio else None)
    return cmd + ["-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p",
                  "-fps_mode","vfr","-movflags","+faststart","-progress","pipe:1","-nostats",str(job["path"]/"output.mp4")]


def clip_job_command(job, ffmpeg):
    probe = Path(ffmpeg).with_name("ffprobe.exe")
    source_kinds = set()
    start = job["clip_start"]
    source_duration = job.get("clip_source_duration", job["duration"])
    precise = any(job.get(k) for k in ("listen","sound","gains","mutes")) or "mix" in job or len(job.get("kept", ())) > 1 or job.get("accompaniment")
    if probe.is_file():
        source_kinds, duration = media_info(probe, job["source"], "这份录播")
        if duration is not None and (start >= duration or start + source_duration > duration + .05):
            raise ValueError("选段超出了录播时长")
    elif precise:
        raise ValueError("精剪需要内置 FFprobe，请从开发版启动脚本打开制作台")
    if job.get("ordered"):
        if "video" not in source_kinds:
            raise ValueError("无法读取录播画面，请检查素材及内置 FFprobe")
        return ordered_clip_command(job, ffmpeg, "audio" in source_kinds)
    if precise:
        if "video" not in source_kinds:
            raise ValueError("录播中没有视频轨")
        if job.get("accompaniment"):
            audio_kinds, audio_duration = media_info(probe, job["accompaniment"], "这份伴奏")
            if "audio" not in audio_kinds:
                raise ValueError("伴奏文件中没有音轨")
            if audio_duration is not None and job["accompaniment_start"] >= audio_duration:
                raise ValueError("伴奏起点超出了音频时长")
        return precise_clip_command(ffmpeg, job, "audio" in source_kinds)
    return clip_command(ffmpeg, job["source"], job["path"] / "output.mp4", start, job["duration"])

"""Build a bounded, local FFmpeg audio edit list from song-relative blocks."""
import math
from pathlib import Path
import re
import shutil
from clip_tools import gain_filter, master, splice


def scalar(value, lo, hi):
    if type(value) not in (int, float) or not math.isfinite(value) or not lo <= value <= hi:
        raise ValueError("混音参数或时间不在有效范围内")
    return round(value, 6)


def validate_mix(data, duration, source_length):
    if not isinstance(data, list) or len(data) > 128:
        raise ValueError("每首歌最多 128 个声音片段")
    results = []
    for item in data:
        if not isinstance(item, dict):
            raise ValueError("音轨片段格式无效")
        track = item.get("track")
        if type(track) is not int or track not in range(3):
            raise ValueError("音轨无效")
        at = scalar(item.get("at"), 0, duration)
        offset = scalar(item.get("offset"), 0, 604800)
        length = scalar(item.get("len"), .009, duration + .001)
        if at + length > duration + .001 or (not track and offset + length > source_length + .001):
            raise ValueError("音频片段超出了歌曲或素材范围")
        volume = scalar(item.get("gain"), 0, 1)
        fade_in = scalar(item.get("fi"), 0, length + .001)
        fade_out = scalar(item.get("fo"), 0, length + .001)
        nodes = item.get("points")
        if not isinstance(nodes, list) or len(nodes) > 32:
            raise ValueError("每块最多 32 个包络点")
        points = []
        for pair in nodes:
            if not isinstance(pair, list) or len(pair) != 2:
                raise ValueError("音量点格式无效")
            t, v = scalar(pair[0], 0, length), scalar(pair[1], 0, 1)
            if points and points[-1][0] >= t:
                raise ValueError("音量点时间重复或乱序")
            points.append((t, v))
        results.append((track, at, offset, length, volume, fade_in, fade_out, points))
    return results


def validate_mutes(data, duration):
    if data is None:
        return None
    if not isinstance(data, list) or len(data) != 3:
        raise ValueError("静音轨道格式无效")
    tracks = []
    for lane in data:
        if not isinstance(lane, list) or len(lane) > 1024:
            raise ValueError("静音区域过多或格式无效")
        ranges = []
        for row in lane:
            if not isinstance(row, list) or len(row) != 2:
                raise ValueError("静音区间格式无效")
            a, b = (scalar(t, 0, duration + .001) for t in row)
            if a >= b or (ranges and ranges[-1][1] >= a):
                raise ValueError("静音区间重叠或时间无效")
            ranges.append((a, b))
        tracks.append(ranges)
    return tracks if any(tracks) else None


def mute_filter(job, track, at, length):
    if not job.get("mutes"):
        return ""
    # Select the nearest span with a balanced expression. Apply the same
    # sample-accurate 6 ms ramps as preview, before delaying each block.
    spans = [(a-at, b-at) for a, b in job["mutes"][track]
             if b > at-.006 and a < at+length+.006]
    if not spans:
        return ""

    def distance(rows):
        if len(rows) == 1:
            a, b = rows[0]
            return f"max({a:.6f}-t,t-({b:.6f}))"
        k = len(rows)//2
        midpoint = (rows[k-1][1]+rows[k][0])/2
        return f"if(lt(t,{midpoint:.6f}),{distance(rows[:k])},{distance(rows[k:])})"

    return f",aeval=exprs='val(ch)*clip(({distance(spans)})/0.006,0,1)':c=same"


def envelope(points):
    if not points:
        return "1"
    expression = f"{points[-1][1]:.6f}"
    for (t, v), (u, w) in reversed(list(zip(points, points[1:]))):
        interp = f"{v:.6f}+({w-v:.6f})*max(0,t-{t:.6f})/{u-t:.6f}"
        expression = f"if(lt(t,{u:.6f}),{interp},{expression})"
    return expression


def mixed_command(cmd, job, graph, original_audio):
    # Video filters are already assembled by precise_clip_command. Use one
    # decoder per source, then trim blocks on independent branches.
    blocks = [(i, row) for i, row in enumerate(job["mix"]) if row[0] or original_audio]
    duration = job["duration"]
    outputs = []
    n = 0
    for track in sorted({row[0] for _, row in blocks}):
        if track:
            n += 1
            cmd.extend(["-i", str(job[f"mix{track}"])])
        active = [(i, row) for i, row in blocks if row[0] == track]
        names = [f"[raw{i}]" for i, _ in active]
        graph.append(f"[{n}:a:0]aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,asplit={len(active)}" + "".join(names))
        for i, (_, at, offset, length, gain, fi, fo, points) in active:
            chain = (f"[raw{i}]atrim=start={offset:.6f}:duration={length:.6f},asetpts=PTS-STARTPTS,"
                     f"asetnsamples=n=240:p=0,volume='{gain:.6f}*({envelope(points)})':eval=frame")
            if fi:
                chain += f",afade=t=in:d={fi:.6f}"
            if fo:
                chain += f",afade=t=out:st={max(0,length-fo):.6f}:d={fo:.6f}"
            chain += splice(job, length, at > .0005, at+length < duration-.0005)
            chain += gain_filter(job, track, at, length)
            chain += mute_filter(job, track, at, length)
            graph.append(chain + f",adelay={round(at*48000)}S:all=1[out{i}]")
            outputs.append(f"[out{i}]")
    graph.append(f"anullsrc=r=48000:cl=stereo:d={duration:.6f}[silence]")
    graph.append("".join(outputs) + f"[silence]amix=inputs={len(outputs)+1}:normalize=0:duration=longest,"
                 f"alimiter=limit=0.98:level=0:latency=1,atrim=duration={duration:.6f}{master(job)}[aout]")
    # The Windows command line is limited. Keep the numeric graph in the job dir.
    script = job["path"] / "mix.ffgraph"
    script.write_text(";".join(graph), encoding="ascii")
    cmd.extend(["-filter_complex_script", str(script)])
    if not job.get("listen"):
        cmd.extend(["-map", "[vout]"])
    cmd.extend(["-map", "[aout]", "-c:a", "aac", "-b:a", "192k"])


def save_result(job, batch, filename):
    # Only local, completed MP4 jobs; no caller-controlled filesystem paths.
    if not isinstance(batch, str) or not re.fullmatch(r"\d{8}-\d{6}-[a-f0-9]{8}", batch):
        raise ValueError("无效的批次标识")
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", str(filename))[:70].strip(". ") or "歌曲"
    folder = Path.home() / "Downloads" / "歌切制作台" / batch
    folder.mkdir(exist_ok=True, parents=True)
    with job["lock"]:
        if job["state"] != "done" or job.get("downloading"):
            raise ValueError("歌曲还未就绪或已保存")
        for i in range(1000):
            dst = folder / ("歌切-" + name + (f"-{i}" if i else "") + ".mp4")
            try:
                target = dst.open("xb")
            except FileExistsError:
                continue
            try:
                with target, (job["path"] / "output.mp4").open("rb") as stream:
                    shutil.copyfileobj(stream, target, 1024*1024)
            except Exception:
                dst.unlink(missing_ok=True)
                raise
            job["state"] = "delivered"
            return dst
    raise ValueError("输出目录已满")

"""Local recording ingest. Only work on a copy in a waveform job directory."""
import json
import math
import re
import shutil
import subprocess
import time
from pathlib import Path

from clip_media import media_info

CONTAINERS = ("flv", "mkv", "ts", "mts", "m2ts")
INPUT_OPTIONS = ["-protocol_whitelist", "file", "-format_whitelist",
                 "flv,live_flv,matroska,webm,mpegts", "-analyzeduration", "12000000", "-probesize", "16000000"]
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def inspect_streams(probe, source):
    result = subprocess.run(
        [str(probe), "-v", "error", *INPUT_OPTIONS, "-show_entries",
         "format=duration:stream=index,codec_name,codec_type,pix_fmt,profile:stream_disposition=attached_pic",
         "-of", "json", str(source)], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        creationflags=NO_WINDOW, timeout=60)
    if result.returncode:
        raise ValueError("无法读取这份录播，文件可能损坏、未写完或格式不匹配。")
    data = json.loads(result.stdout)
    streams = data.get("streams", [])
    video = next((s for s in streams if s.get("codec_type") == "video"
                  and not s.get("disposition", {}).get("attached_pic")), None)
    if video is None:
        raise ValueError("录播没有可用的视频轨道。")
    audio = next((s for s in streams if s.get("codec_type") == "audio"), None)
    seconds = data.get("format", {}).get("duration")
    return video, audio, float(seconds) if seconds not in ("N/A", None) else 0


def prepare(job, ffmpeg, attach):
    source = job["source"]
    probe = Path(ffmpeg).with_name("ffprobe.exe")
    video, audio, seconds = inspect_streams(probe, source)
    if job["state"] == "cancelled":
        return
    if seconds > 604800:
        raise ValueError("录播时长超过 7 天。")
    encode_video = video.get("codec_name") != "h264" or video.get("pix_fmt") not in ("yuv420p", "yuvj420p")
    encode_audio = audio is not None and (audio.get("codec_name") != "aac" or
                                         audio.get("profile") not in ("LC", "HE-AAC", "HE-AACv2", None))
    job["conversion"] = (("copy", "audio"), ("video", "both"))[encode_video][encode_audio]
    if not encode_video and not encode_audio and shutil.disk_usage(job["path"]).free < source.stat().st_size:
        raise ValueError("临时磁盘空间不足，请释放空间后再导入。")
    target = job["path"] / "preview.mp4"
    args = [ffmpeg, "-v", "error", "-nostdin", "-y", "-fflags", "+genpts", *INPUT_OPTIONS,
            "-i", str(source), "-map", "0:"+str(video["index"]), "-map_chapters", "-1", "-map_metadata", "-1"]
    if encode_video:
        args.extend(["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
                     "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-fps_mode", "vfr"])
    else:
        args.extend(["-c:v", "copy"])
    if audio:
        args.extend(["-map", "0:"+str(audio["index"])])
        args.extend(["-c:a", "aac", "-b:a", "192k", "-ac", "2"] if encode_audio else ["-c:a", "copy"])
    args.extend(["-movflags", "+faststart", "-abort_on", "empty_output", "-progress", "pipe:1",
                 "-nostats", str(target)])
    with (job["path"] / "prepare.log").open("wb") as log, subprocess.Popen(
            args, stdout=subprocess.PIPE, stderr=log, creationflags=NO_WINDOW) as proc:
        attach(job, proc)
        for line in proc.stdout:
            key, _, value = line.strip().partition(b"=")
            if key == b"out_time_us" and value.isdigit() and seconds > 0:
                job["progress"] = min(.99, int(value) / (1e6 * seconds))
        code = proc.wait()
    if job["state"] == "cancelled":
        return
    if code:
        if shutil.disk_usage(job["path"]).free < 1024*1024:
            raise ValueError("临时磁盘空间不足，请释放空间后重试。")
        raise ValueError("本机 FFmpeg 无法生成预览，请检查录播是否完整或磁盘空间是否足够。")
    kinds, length = media_info(probe, target, "预览视频")
    if ("video" not in kinds or (audio and "audio" not in kinds)
            or not length or not math.isfinite(length) or not 0 < length <= 604800):
        raise ValueError("生成的视频时长或音视频轨道无效。")
    source.unlink()  # temporary upload only
    with job["lock"]:
        if job["state"] != "cancelled":
            job.update(source=target, duration=length, preview=True, progress=1, state="ready")


def serve_preview(handler, job, cleanup):
    """Support independent range readers for the viewer and mixer without a full browser blob."""
    with job["lock"]:
        if not job.get("preview") or job["state"] in ("cancelled", "expired"):
            raise ValueError("预览尚未就绪或已清理")
        stream = job["source"].open("rb")
        job["readers"] = job.get("readers", 0) + 1
        job["terminal_at"] = time.monotonic()
    try:
        size = stream.seek(0, 2)
        start, end = 0, size-1
        header = handler.headers.get("Range")
        if header:
            match = re.fullmatch(r"bytes=(\d{0,20})-(\d{0,20})", header.strip())
            if match and any(match.groups()):
                left, right = match.groups()
                start = int(left) if left else max(0, size-int(right))
                if left and right:
                    end = min(end, int(right))
            if not match or not any(match.groups()) or start > end:
                handler.send_response(416)
                handler.send_header("Content-Range", f"bytes */{size}")
                handler.send_header("Content-Length", "0")
                handler.end_headers()
                return
        handler.send_response(206 if header else 200)
        handler.send_header("Content-Type", "video/mp4")
        handler.send_header("Cache-Control", "private, no-store")
        handler.send_header("Cross-Origin-Resource-Policy", "same-origin")
        handler.send_header("Accept-Ranges", "bytes")
        if header:
            handler.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        remaining = end-start+1
        handler.send_header("Content-Length", str(remaining))
        handler.end_headers()
        stream.seek(start)
        handler.connection.settimeout(30)
        while remaining and job["state"] != "cancelled":
            chunk = stream.read(min(256*1024, remaining))
            if not chunk:
                break
            handler.wfile.write(chunk)
            remaining -= len(chunk)
    except (ConnectionError, TimeoutError):
        pass  # Normal when seeking or changing the active recording.
    finally:
        stream.close()
        with job["lock"]:
            job["readers"] -= 1
            discard = not job["readers"] and job["state"] == "cancelled"
        if discard:
            cleanup(job)

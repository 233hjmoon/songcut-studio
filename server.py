"""Local song-cut editor and offline FFmpeg composition service."""

from __future__ import annotations

import atexit
import json
import math
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time as clock
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote, urlparse


ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from renderer import FrameRenderer, parse_time, vinyl_seconds_per_turn
from direct_video import direct_video_command, write_ass
from concert_mix import validate_mix, validate_mutes, save_result
from clip_media import clip_job_command, kept_ranges, parse_clip_bounds, ordered_ranges
from clip_tools import candidates, validate_audio
from clip_waveform import analyze_waveform, detailed_window
import clip_import
from layout_render import has_custom_layout
from layout_fast_export import render_fast_job
from studio_fonts import FONT_LIMIT, StudioFonts, assignments, font_sizes, save_face
from pendant_export import active_pendants
from lyric_search import LookupFailed, request_lyrics

JOBS: dict[str, dict] = {}
JOBS_LOCK = threading.Lock()
KNOWN_FFMPEG = [
    Path(r"C:\Program Files\Shutter Encoder\app\Library\ffmpeg.exe"),
    Path(r"C:\Program Files (x86)\Lenovo\LegionZone\2.0.29.9292\SEGamingAI\services\editor\ffmpeg.exe"),
]


def find_ffmpeg() -> str | None:
    configured = os.environ.get("SONGCUT_FFMPEG")
    if configured and Path(configured).is_file():
        return configured
    found = shutil.which("ffmpeg")
    if found:
        return found
    return next((str(path) for path in KNOWN_FFMPEG if path.is_file()), None)


@lru_cache(maxsize=4)
def ffmpeg_supports_ass(ffmpeg: str) -> bool:
    try:
        result = subprocess.run(
            [ffmpeg, "-hide_banner", "-filters"], capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=10,
        )
        return result.returncode == 0 and any(
            len(parts := line.split()) > 1 and parts[1] == "ass"
            for line in result.stdout.splitlines()
        )
    except (OSError, subprocess.TimeoutExpired):
        return False


def probe_video_source(path: Path, ffmpeg: str) -> tuple[int, int]:
    executable = Path(ffmpeg)
    sibling = executable.with_name("ffprobe.exe" if executable.suffix.lower() == ".exe" else "ffprobe")
    ffprobe = str(sibling) if sibling.is_file() else shutil.which("ffprobe")
    if not ffprobe:
        raise ValueError("当前 FFmpeg 缺少 ffprobe，无法检查导入视频")
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    try:
        result = subprocess.run(
            [ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries",
             "stream=width,height", "-of", "json", str(path)],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
            timeout=20, creationflags=flags,
        )
        streams = json.loads(result.stdout).get("streams", []) if result.returncode == 0 else []
        width = int(streams[0].get("width", 0)) if streams else 0
        height = int(streams[0].get("height", 0)) if streams else 0
        if width <= 0 or height <= 0:
            raise ValueError("导入的素材没有可用的视频画面，请重新选择视频文件")
        decoded = subprocess.run(
            [ffmpeg, "-hide_banner", "-loglevel", "error", "-i", str(path),
             "-map", "0:v:0", "-frames:v", "1", "-f", "null", os.devnull],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
            timeout=20, creationflags=flags,
        )
        if decoded.returncode != 0:
            raise ValueError("导入的视频无法解码，请换一个可正常播放的视频文件")
        return width, height
    except (OSError, subprocess.TimeoutExpired, json.JSONDecodeError, TypeError, ValueError) as exc:
        if isinstance(exc, ValueError) and str(exc).startswith("导入"):
            raise
        raise ValueError("视频检查失败，请确认文件完整且格式可播放") from exc


def write_manifest(job_path: Path, times: list[float], duration: float) -> Path:
    lines = ["ffconcat version 1.0"]
    for index, time in enumerate(times):
        next_time = times[index + 1] if index + 1 < len(times) else duration
        lines.append(f"file 'frames/{index:06d}.png'")
        lines.append(f"duration {next_time - time:.6f}")
    lines.append(f"file 'frames/{len(times) - 1:06d}.png'")
    path = job_path / "manifest.ffconcat"
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


def compose_command(job: dict, ffmpeg: str) -> list[str]:
    path = job["path"]
    source = job["source"]
    command = [
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
        "-safe", "0", "-f", "concat", "-i", str(path / "manifest.ffconcat"),
        "-i", str(source),
    ]
    if job["use_video"]:
        placement = job["placement"]
        width = max(643, round(placement["dw"]))
        height = max(643, round(placement["dh"]))
        crop_x = min(width - 643, max(0, round(-placement["dx"])))
        crop_y = min(height - 643, max(0, round(-placement["dy"])))
        if job.get("project", {}).get("theme") == "flow-player":
            filters = (
                "[0:v]fps=30,format=rgba[art];"
                "[1:v]split=2[ambient_src][sharp_src];"
                "[ambient_src]scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,"
                "crop=1920:1080,boxblur=24:12,eq=saturation=0.75[ambient];"
                f"[sharp_src]scale={width}:{height}:flags=lanczos,setsar=1,"
                f"crop=643:643:{crop_x}:{crop_y},scale=560:560:flags=lanczos[sharp];"
                "[ambient][sharp]overlay=94:126[backdrop];"
                "[backdrop][art]overlay=0:0:shortest=1:format=auto,format=yuv420p[v]"
            )
        elif job.get("project", {}).get("theme") in ("vinyl-player","center-record"):
            period = vinyl_seconds_per_turn(job.get("project", {}).get("vinylSecondsPerTurn"))
            centered = job.get("project", {}).get("theme") == "center-record"
            size,x,y = (320,800,250) if centered else (300,400,360)
            filters = (
                "[0:v]fps=30,format=rgba[art];"
                f"[1:v]scale={width}:{height}:flags=lanczos,setsar=1,"
                f"crop=643:643:{crop_x}:{crop_y},scale={size}:{size}:flags=lanczos,setpts=PTS-STARTPTS,"
                f"rotate=2*PI*t/{period:g}:ow={size}:oh={size}:fillcolor=black,"
                f"pad=1920:1080:{x}:{y}:black[base];"
                "[base][art]overlay=0:0:shortest=1:format=auto,format=yuv420p[v]"
            )
        elif job.get("project", {}).get("theme") == "hydrogen-player":
            filters = (
                "[0:v]fps=30,format=rgba[art];"
                f"[1:v]scale={width}:{height}:flags=lanczos,setsar=1,"
                f"crop=643:643:{crop_x}:{crop_y},scale=420:420:flags=lanczos,"
                "pad=1920:1080:78:130:black[base];"
                "[base][art]overlay=0:0:shortest=1:format=auto,format=yuv420p[v]"
            )
        else:
            filters = (
                "[0:v]fps=30,format=rgba[art];"
                f"[1:v]scale={width}:{height}:flags=lanczos,setsar=1,"
                f"crop=643:643:{crop_x}:{crop_y},"
                "pad=1920:1080:92:145:black[base];"
                "[base][art]overlay=0:0:shortest=1:format=auto,format=yuv420p[v]"
            )
    else:
        if job.get("project", {}).get("theme") in ("vinyl-player","center-record"):
            period = vinyl_seconds_per_turn(job.get("project", {}).get("vinylSecondsPerTurn"))
            centered = job.get("project", {}).get("theme") == "center-record"
            size,x,y = (320,800,250) if centered else (300,400,360)
            command += ["-loop", "1", "-framerate", "30", "-i", str(path / "vinyl_art.png")]
            filters = (
                "[0:v]fps=30,format=rgba[art];"
                f"[2:v]fps=30,format=rgba,setpts=PTS-STARTPTS,rotate=2*PI*t/{period:g}:"
                f"ow={size}:oh={size}:fillcolor=black,pad=1920:1080:{x}:{y}:black[cover];"
                "[cover][art]overlay=0:0:shortest=1:format=auto,format=yuv420p[v]"
            )
        else:
            filters = "[0:v]fps=30,format=yuv420p[v]"
    command += [
        "-filter_complex", filters,
        "-map", "[v]", "-map", "1:a:0?",
        "-c:v", "libx264", "-preset", "medium", "-crf", "16",
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
        "-t", f"{job['duration']:.6f}", "-movflags", "+faststart",
        "-progress", "pipe:1", "-nostats", str(path / "output.mp4"),
    ]
    return command


def recording_command(job: dict, ffmpeg: str) -> list[str]:
    path = job["path"]
    if job.get("rain_fps"):
        # Annex B baseline, no B-frames. The browser has already drawn the glyphs.
        return [
            ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
            "-fflags", "+genpts", "-r", str(job["rain_fps"]), "-f", "h264",
            "-i", str(path / "recording.webm"), "-i", str(path / "source.media"),
            "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy",
            "-c:a", "aac", "-b:a", "192k", "-t", f"{job['duration']:.6f}",
            "-movflags", "+faststart", "-progress", "pipe:1", "-nostats",
            str(path / "output.mp4"),
        ]
    return [
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(path / "recording.webm"),
        "-map", "0:v:0", "-map", "0:a:0?",
        *(["-t", f"{job['duration']:.6f}"] if job.get("rain_record") else []),
        "-vf", "fps=30,scale=1920:1080:flags=lanczos,format=yuv420p",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
        "-c:a", "aac", "-b:a", "192k",
        "-movflags", "+faststart", "-progress", "pipe:1", "-nostats",
        str(path / "output.mp4"),
    ]


def clean_job_files(job: dict, keep_output: bool = False) -> None:
    path = job["path"]
    if keep_output:
        shutil.rmtree(path / "frames", ignore_errors=True)
        for face in (path / "fonts").glob("*"):
            face.unlink(missing_ok=True)
        job.pop("fonts", None)
        for name in ("source.media", "accompaniment.media", "background.media", "manifest.ffconcat", "recording.webm", "static.png", "vinyl_art.png", "lyrics.ass", "layout-encode.log", "layout-decode.log"):
            (path / name).unlink(missing_ok=True)
        for temporary in path.glob("layout-*"):
            if temporary.is_file(): temporary.unlink(missing_ok=True)
        for temporary in path.glob("pendant-*.media"):
            if temporary.is_file(): temporary.unlink(missing_ok=True)
    else:
        shutil.rmtree(path, ignore_errors=True)


def cancel_job(job: dict, *, discard_done=False) -> None:
    with job["lock"]:
        state = job["state"]
        if state in {"cancelled", "delivered", "expired"} or (not discard_done and state in {"done", "error"}):
            return
        job["state"] = "cancelled"
        job["terminal_at"] = clock.monotonic()
        process = job.get("process")
        thread = job.get("thread")
        cleanup_now = not job.get("uploading") and (not thread or not thread.is_alive() or state in {"done", "error"})
    if process and process.poll() is None:
        process.terminate()
    if cleanup_now:
        clean_job_files(job)


def shutdown_studio(server: ThreadingHTTPServer) -> None:
    with JOBS_LOCK:
        jobs = list(JOBS.values())
    for job in jobs:
        cancel_job(job)
    server.shutdown()


def attach_process(job: dict, process: subprocess.Popen) -> None:
    with job["lock"]:
        job["process"] = process
        cancelled = job["state"] == "cancelled"
    if cancelled and process.poll() is None:
        process.terminate()


def prepare_recording(job, ffmpeg):
    try:
        if job["state"] != "cancelled":
            clip_import.prepare(job, ffmpeg, attach_process)
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        with job["lock"]:
            if job["state"] != "cancelled":
                message = str(exc) if isinstance(exc, ValueError) else "录播处理失败，请检查内置 FFmpeg、FFprobe 和临时磁盘空间。"
                job.update(state="error", error=message)
    finally:
        with job["lock"]:
            if job["state"] != "analysing":
                job.update(process=None, terminal_at=clock.monotonic())
            discard = job["state"] in ("cancelled", "error")
        if discard:
            clean_job_files(job)


def render_waveform_job(job: dict, ffmpeg: str) -> None:
    try:
        if job["state"] == "cancelled":
            return
        waveform = analyze_waveform(job, ffmpeg, attach_process)
        with job["lock"]:
            if job["state"] != "cancelled":
                job["waveform"] = waveform
                job["progress"] = 1
                job["state"] = "done"
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        with job["lock"]:
            if job["state"] != "cancelled":
                job["state"] = "error"
                job["error"] = str(exc)
    finally:
        with job["lock"]:
            job["process"] = None
            job["terminal_at"] = clock.monotonic()
            cancelled = job["state"] == "cancelled"
        if cancelled:
            clean_job_files(job)


def link_waveform_media(job, kind, token, output_key=None):
    if not isinstance(token, str) or not re.fullmatch(r"[a-f0-9]{24}", token):
        return False
    with JOBS_LOCK:
        cached = JOBS.get(token)
    if not cached or cached.get("mode") != "waveform" or cached.get("kind") != kind:
        return False
    with cached["lock"]:
        if cached["state"] in {"cancelled", "expired"} or cached["uploading"] or "source" not in cached:
            return False
        target = job["path"] / ((output_key or kind) + ".media")
        try:
            os.link(cached["source"], target)
        except OSError:
            return False
        if cached["terminal_at"] is not None:
            cached["terminal_at"] = clock.monotonic()
    job[output_key or kind] = target
    return True


def render_job(job: dict, ffmpeg: str) -> None:
    if job["project"].get("theme")=="liubai" or has_custom_layout(job["project"]) or job.get("background") or active_pendants(job['project']) or (
        job.get("uploaded_fonts") and job["project"].get("theme") in ("flow-player", "vinyl-player", "hydrogen-player", "center-record")
    ) or (
        job["project"].get("fontSizes") and job["project"].get("theme") in ("hydrogen-player", "center-record")
    ):
        return render_fast_job(job, ffmpeg, 30, attach_process, clean_job_files)
    output_tail: list[str] = []
    try:
        if job["state"] == "cancelled":
            return
        external_vinyl_art = job["project"].get("theme") in ("vinyl-player","center-record") and not job["use_video"]
        renderer = FrameRenderer(job["project"], job["duration"], job["use_video"],
                                 external_vinyl_art=external_vinyl_art, fonts=job.get("fonts"))
        if external_vinyl_art:
            renderer._vinyl_art.save(job["path"] / "vinyl_art.png")
        for index, time in enumerate(job["times"]):
            if job["state"] == "cancelled":
                return
            renderer.render(time).save(job["path"] / "frames" / f"{index:06d}.png", compress_level=1)
            job["progress"] = 0.5 * (index + 1) / len(job["times"])
        write_manifest(job["path"], job["times"], job["duration"])
        with job["lock"]:
            if job["state"] == "cancelled":
                return
            job["state"] = "rendering"
        command = compose_command(job, ffmpeg)
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        process = subprocess.Popen(
            command, cwd=job["path"], stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, text=True, encoding="utf-8",
            errors="replace", creationflags=flags,
        )
        attach_process(job, process)
        for raw in process.stdout:
            line = raw.strip()
            output_tail.append(line)
            output_tail = output_tail[-8:]
            if line.startswith("out_time_us="):
                try:
                    job["progress"] = 0.5 + 0.5 * min(1, int(line.split("=", 1)[1]) / 1_000_000 / job["duration"])
                except ValueError:
                    pass
        result = process.wait()
        if result or not (job["path"] / "output.mp4").is_file():
            with job["lock"]:
                if job["state"] == "cancelled":
                    return
                job["state"] = "error"
                job["terminal_at"] = clock.monotonic()
                job["error"] = "FFmpeg 合成失败：" + " ".join(output_tail[-5:])[-700:]
        else:
            clean_job_files(job, keep_output=True)
            with job["lock"]:
                if job["state"] == "cancelled":
                    return
                job["progress"] = 1
                job["state"] = "done"
                job["terminal_at"] = clock.monotonic()
    except Exception as exc:
        with job["lock"]:
            if job["state"] != "cancelled":
                job["state"] = "error"
                job["terminal_at"] = clock.monotonic()
                job["error"] = "合成服务出错：" + str(exc)
    finally:
        with job["lock"]:
            job["process"] = None
            done = job["state"] == "done"
        if not done:
            clean_job_files(job)


def convert_recording_job(job: dict, ffmpeg: str, command_builder=recording_command, label="录制视频转换") -> None:
    output_tail: list[str] = []
    try:
        if job["state"] == "cancelled":
            return
        command = command_builder(job, ffmpeg)
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        process = subprocess.Popen(
            command, cwd=job["path"], stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, text=True, encoding="utf-8",
            errors="replace", creationflags=flags,
        )
        attach_process(job, process)
        for raw in process.stdout:
            line = raw.strip()
            output_tail.append(line)
            output_tail = output_tail[-8:]
            if line.startswith("out_time_us="):
                try:
                    job["progress"] = min(1, int(line.split("=", 1)[1]) / 1_000_000 / job["duration"])
                except ValueError:
                    pass
        process.stdout.close()
        result = process.wait()
        if result or not (job["path"] / "output.mp4").is_file():
            with job["lock"]:
                if job["state"] == "cancelled":
                    return
                job["state"] = "error"
                job["terminal_at"] = clock.monotonic()
                job["error"] = label + " MP4 失败：" + " ".join(output_tail[-5:])[-700:]
        else:
            clean_job_files(job, keep_output=True)
            with job["lock"]:
                if job["state"] == "cancelled":
                    return
                job["progress"] = 1
                job["state"] = "done"
                job["terminal_at"] = clock.monotonic()
    except Exception as exc:
        with job["lock"]:
            if job["state"] != "cancelled":
                job["state"] = "error"
                job["terminal_at"] = clock.monotonic()
                job["error"] = label + "出错：" + str(exc)
    finally:
        with job["lock"]:
            job["process"] = None
            done = job["state"] == "done"
        if not done:
            clean_job_files(job)


def render_direct_video_job(job: dict, ffmpeg: str) -> None:
    if job["project"].get("theme")=="liubai" or has_custom_layout(job["project"]) or job.get("background") or active_pendants(job['project']) or (
        job.get("uploaded_fonts") and job["project"].get("theme") in ("flow-player", "vinyl-player", "hydrogen-player", "center-record")
    ) or (
        job["project"].get("fontSizes") and job["project"].get("theme") in ("hydrogen-player", "center-record")
    ):
        return render_fast_job(job, ffmpeg, 60, attach_process, clean_job_files)
    output_tail: list[str] = []
    try:
        if job["state"] == "cancelled":
            return
        FrameRenderer(job["project"], job["duration"], True, fonts=job.get("fonts")).base.save(
            job["path"] / "static.png", compress_level=1,
        )
        if job["state"] == "cancelled":
            return
        write_ass(job["project"], job["duration"], job["path"] / "lyrics.ass", fonts=job.get("fonts"))
        if job["state"] == "cancelled":
            return
        with job["lock"]:
            if job["state"] == "cancelled":
                return
            job["progress"] = 0.05
            job["state"] = "rendering"
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        process = subprocess.Popen(
            direct_video_command(job, ffmpeg), cwd=job["path"], stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace",
            creationflags=flags,
        )
        attach_process(job, process)
        for raw in process.stdout:
            line = raw.strip()
            output_tail.append(line)
            output_tail = output_tail[-8:]
            if line.startswith("out_time_us="):
                try:
                    job["progress"] = 0.05 + 0.95 * min(1, int(line.split("=", 1)[1]) / 1_000_000 / job["duration"])
                except ValueError:
                    pass
        result = process.wait()
        if result or not (job["path"] / "output.mp4").is_file():
            with job["lock"]:
                if job["state"] == "cancelled":
                    return
                job["state"] = "error"
                job["terminal_at"] = clock.monotonic()
                job["error"] = "60 帧视频直合失败：" + " ".join(output_tail[-5:])[-700:]
        else:
            clean_job_files(job, keep_output=True)
            with job["lock"]:
                if job["state"] == "cancelled":
                    return
                job["progress"] = 1
                job["state"] = "done"
                job["terminal_at"] = clock.monotonic()
    except Exception as exc:
        with job["lock"]:
            if job["state"] != "cancelled":
                job["state"] = "error"
                job["terminal_at"] = clock.monotonic()
                job["error"] = "视频直合服务出错：" + str(exc)
    finally:
        with job["lock"]:
            job["process"] = None
            done = job["state"] == "done"
        if not done:
            clean_job_files(job)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def _send_json(self, code: int, payload: dict) -> None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length < 1 or length > 32_000_000:
            raise ValueError("请求数据大小无效")
        value = json.loads(self.rfile.read(length))
        if not isinstance(value, dict):
            raise ValueError("请求格式无效")
        return value

    def _job(self, parts: list[str]) -> dict:
        if len(parts) < 3:
            raise ValueError("缺少合成任务编号")
        with JOBS_LOCK:
            job = JOBS.get(parts[2])
        if job is None:
            raise ValueError("合成任务不存在")
        return job

    def do_GET(self) -> None:
        parts = urlparse(self.path).path.strip("/").split("/")
        if parts == ["api", "status"]:
            return self._send_json(200, {"available": bool(find_ffmpeg()), "engine": "FFmpeg 直合 / 浏览器实时录制", "layoutEngine": "ffmpeg-layered-v1", "backgroundBlurEngine": 1, "backgroundUIContrastEngine": 1, "vinylVideoBackgroundEngine": 1, "pendantEngine": 1, "pendantMotionEngine": 2, "fontExportEngine": 1, "fontSizeEngine": 1, "rainEngine": 1, "liubaiEngine": 1, "lyricSearchEngine": 1, "hydrogenLyricLayout": 2, "concertEngine": 1, "recordingImport": 1, "muteRegions": 1, "clipTools": 1, "clipEngine": 1, "precisionClipEngine": 1, "waveformEngine": 1, "waveformDetail": 1, "clipAudioDelay": 1, "orderedClipEngine": 1, "studioBuild": "songcut-concert-rc6"})
        if len(parts) == 4 and parts[:2] == ["api", "waveforms"] and parts[3] in ("status","preview.mp4"):
            try:
                job = self._job(parts)
                if job.get("mode") != "waveform":
                    raise ValueError("任务类型不匹配")
                if parts[3] == "preview.mp4":
                    return clip_import.serve_preview(self, job, clean_job_files)
                with job["lock"]:
                    reply = {"state": job["state"], "progress": job["progress"], "error": job.get("error", "")}
                    if job.get("container"):
                        reply.update(conversion=job.get("conversion"), duration=job["duration"])
                    if job["state"] == "done":
                        reply["waveform"] = job["waveform"]
                return self._send_json(200, reply)
            except ValueError as exc:
                return self._send_json(404, {"error": str(exc)})
        if len(parts) == 4 and parts[:2] in (["api", "jobs"], ["api", "recordings"], ["api", "direct-video"], ["api", "clips"]):
            try:
                job = self._job(parts)
                if (parts[1] == "clips") != (job.get("mode") == "clip"):
                    raise ValueError("任务类型不匹配")
                if parts[3] == "status":
                    return self._send_json(200, {
                        "state": job["state"], "progress": job["progress"],
                        "error": job.get("error", ""),
                    })
                if parts[3] == "download" and job["state"] == "done":
                    with job["lock"]:
                        if job["state"] != "done":
                            return self._send_json(410, {"error": "下载已过期，请重新合成"})
                        if job.get("downloading"):
                            return self._send_json(409, {"error": "视频正在下载"})
                        job["downloading"] = True
                    completed = False
                    try:
                        output = job["path"] / "output.mp4"
                        suffix = "-选段.mp4" if job.get("mode") == "clip" else "-歌词视频.mp4"
                        name = quote(job["filename"] + suffix)
                        self.send_response(200)
                        self.send_header("Content-Type", "audio/mp4" if job.get("listen") else "video/mp4")
                        self.send_header("Content-Length", str(output.stat().st_size))
                        self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{name}")
                        self.end_headers()
                        with output.open("rb") as stream:
                            shutil.copyfileobj(stream, self.wfile)
                        completed = True
                    finally:
                        if completed:
                            with job["lock"]:
                                job["state"] = "delivered"
                            clean_job_files(job)
                            with JOBS_LOCK:
                                JOBS.pop(job["id"], None)
                        else:
                            with job["lock"]:
                                job["downloading"] = False
                    return
            except ValueError as exc:
                return self._send_json(404, {"error": str(exc)})
        if parts[0] == "api":
            return self._send_json(404, {"error": "接口不存在"})
        return super().do_GET()

    def do_POST(self) -> None:
        origin = self.headers.get("Origin", "")
        port = self.server.server_port
        if origin and origin not in {f"http://localhost:{port}", f"http://127.0.0.1:{port}"}:
            return self._send_json(403, {"error": "只允许本机页面调用合成服务"})
        parts = urlparse(self.path).path.strip("/").split("/")
        try:
            if len(parts) == 3 and parts[:2] == ["api", "lyrics"] and parts[2] in {"search", "lookup"}:
                if origin not in {f"http://localhost:{port}", f"http://127.0.0.1:{port}"}:
                    return self._send_json(403, {"error": "仅制作台本机页面可以搜索歌词。"})
                if self.headers.get_content_type() != "application/json" or int(self.headers.get("Content-Length", "0")) > 16384:
                    return self._send_json(400, {"error": "歌词搜索请求格式或长度无效。"})
                try:
                    reply = request_lyrics(parts[2], self._read_json())
                except LookupFailed as exc:
                    return self._send_json(502, {"error": str(exc)})
                return self._send_json(200, reply)
            if parts == ["api", "gif-preview"]:
                return self._convert_gif_preview()
            if parts == ["api", "pendant-gif"]:
                return self._decode_pendant_gif()
            if parts == ["api", "shutdown"]:
                if origin not in {f"http://localhost:{port}", f"http://127.0.0.1:{port}"}:
                    return self._send_json(403, {"error": "只允许制作台页面关闭本机服务"})
                self._send_json(200, {"state": "stopping"})
                threading.Thread(target=shutdown_studio, args=(self.server,), daemon=True).start()
                return
            if parts == ["api", "jobs"]:
                return self._create_job()
            if parts[:2] == ["api", "waveforms"]:
                return self._waveform_request(parts)
            if len(parts) == 4 and parts[0] == "api" and parts[1] in ("clips", "recordings") and parts[3] == "store":
                if not origin or self.headers.get_content_type() != "application/json":
                    return self._send_json(403, {"error": "请使用本机歌单导出。"})
                job = self._job(parts)
                data = self._read_json()
                if job.get("mode") not in ("clip", "recording"):
                    raise ValueError("本任务不能存入歌单")
                if job.get("listen"):
                    raise ValueError("试听文件无法用作成片")
                path = save_result(job, data.get("batch"), data.get("filename"))
                clean_job_files(job)
                with JOBS_LOCK:
                    JOBS.pop(job["id"], None)
                return self._send_json(200, {"file": str(path), "folder": str(path.parent)})
            if parts == ["api", "clips"]:
                return self._create_clip_job()
            if len(parts) == 4 and parts[:2] == ["api", "clips"]:
                job = self._job(parts)
                if job.get("mode") != "clip":
                    raise ValueError("任务类型不匹配")
                if parts[3] == "media":
                    return self._upload_media(job)
                if parts[3] == "accompaniment":
                    if not job.get("replace_audio"):
                        raise ValueError("该剪辑任务未设置替换伴奏")
                    return self._upload_media(job, key="accompaniment", filename="accompaniment.media", limit=1_000_000_000)
                if parts[3] == "finish":
                    return self._finish_clip(job)
                if parts[3] == "cancel":
                    cancel_job(job)
                    return self._send_json(200, {"state": job["state"]})
            if parts == ["api", "recordings"]:
                return self._create_recording()
            if parts == ["api", "direct-video"]:
                return self._create_direct_video()
            if len(parts) >= 4 and parts[:2] == ["api", "jobs"]:
                job = self._job(parts)
                if parts[3] == "fonts" and len(parts) == 5:
                    return self._upload_font(job, parts[4])
                if parts[3] == "pendants" and len(parts) == 5:
                    return self._upload_pendant(job, parts[4])
                if parts[3] == "background" and len(parts) == 4:
                    return self._upload_background(job)
                if parts[3] == "media" and len(parts) == 4:
                    return self._upload_media(job)
                if parts[3] == "finish" and len(parts) == 4:
                    return self._finish(job)
                if parts[3] == "cancel" and len(parts) == 4:
                    cancel_job(job)
                    return self._send_json(200, {"state": job["state"]})
            if len(parts) >= 4 and parts[:2] == ["api", "recordings"]:
                job = self._job(parts)
                if parts[3] == "media" and len(parts) == 4 and job.get("rain_fps"):
                    return self._upload_media(job, expected_state="recording")
                if parts[3] == "chunk" and len(parts) == 4:
                    return self._append_recording_chunk(job)
                if parts[3] == "finish" and len(parts) == 4:
                    return self._finish_recording(job)
                if parts[3] == "cancel" and len(parts) == 4:
                    cancel_job(job)
                    return self._send_json(200, {"state": job["state"]})
            if len(parts) >= 4 and parts[:2] == ["api", "direct-video"]:
                job = self._job(parts)
                if job.get("mode") != "direct-video":
                    raise ValueError("任务类型不匹配")
                if parts[3] == "fonts" and len(parts) == 5:
                    return self._upload_font(job, parts[4])
                if parts[3] == "pendants" and len(parts) == 5:
                    return self._upload_pendant(job, parts[4])
                if len(parts) != 4: raise ValueError("请求地址无效")
                if parts[3] == "background":
                    return self._upload_background(job)
                if parts[3] == "media":
                    return self._upload_media(job)
                if parts[3] == "finish":
                    return self._finish_direct_video(job)
                if parts[3] == "cancel":
                    cancel_job(job)
                    return self._send_json(200, {"state": job["state"]})
            return self._send_json(404, {"error": "接口不存在"})
        except (ValueError, KeyError, TypeError) as exc:
            return self._send_json(400, {"error": str(exc)})
        except Exception as exc:
            return self._send_json(500, {"error": "本机服务出错：" + str(exc)})

    def _create_job(self) -> None:
        ffmpeg = find_ffmpeg()
        if not ffmpeg:
            raise ValueError("找不到 FFmpeg，请安装或设置 SONGCUT_FFMPEG")
        value = self._read_json()
        duration = float(value["duration"])
        times = [float(item) for item in value["times"]]
        if not 0 < duration <= 3600 or not 1 <= len(times) <= 25000:
            raise ValueError("歌曲时长或画面数量不在支持范围内")
        if times[0] != 0 or any(not math.isfinite(t) or t < 0 or t >= duration for t in times):
            raise ValueError("画面时间点无效")
        if any(right <= left for left, right in zip(times, times[1:])):
            raise ValueError("画面时间点必须递增")
        use_video = value.get("useVideo") is True
        project = value.get("project")
        if not isinstance(project, dict) or not isinstance(project.get("lyrics", []), list):
            raise ValueError("项目信息无效")
        project["fonts"] = assignments(project.get("fonts"))
        project["fontSizes"] = font_sizes(project.get("fontSizes"))
        if (project.get("theme")=="liubai" or has_custom_layout(project) or active_pendants(project) or project["fonts"] or project["fontSizes"]) and not ffmpeg_supports_ass(ffmpeg):
            raise ValueError("当前 FFmpeg 缺少 ASS 歌词叠加功能，请更换支持 libass 的 FFmpeg")
        placement = value.get("placement")
        if use_video and (not isinstance(placement, dict) or any(
            not math.isfinite(float(placement[key])) for key in ("dx", "dy", "dw", "dh")
        )):
            raise ValueError("视频位置无效")
        filename = "".join(ch for ch in str(value.get("filename", "歌切视频")) if ch not in '\\/:*?"<>|')[:60] or "歌切视频"
        job_id = secrets.token_hex(12)
        path = Path(tempfile.mkdtemp(prefix="songcut-"))
        (path / "frames").mkdir()
        job = {
            "id": job_id, "path": path, "duration": duration, "times": times,
            "use_video": use_video, "placement": placement, "project": project, "filename": filename,
            "state": "preparing", "progress": 0, "process": None,
            "lock": threading.Lock(), "thread": None, "uploading": False,
            "created_at": clock.monotonic(), "terminal_at": None,
        }
        with JOBS_LOCK:
            JOBS[job_id] = job
        self._send_json(200, {"id": job_id})

    def _waveform_request(self, parts):
        if parts == ["api", "waveforms"]:
            data = self._read_json()
            kind = data.get("kind")
            container = data.get("container")
            if container is not None and (kind != "source" or container not in clip_import.CONTAINERS):
                raise ValueError("录播容器类型无效")
            duration = 0 if container else float(data["duration"])
            if kind not in ("source", "accompaniment") or (not container and (not math.isfinite(duration) or not 0 < duration <= 604800)):
                raise ValueError("波形素材类型或时长无效")
            if not find_ffmpeg():
                raise ValueError("找不到 FFmpeg，无法生成波形")
            job_id = secrets.token_hex(12)
            job = {
                "id": job_id, "mode": "waveform", "kind": kind, "duration": duration, "container": container,
                "path": Path(tempfile.mkdtemp(prefix="songcut-wave-")),
                "state": "preparing", "progress": 0, "process": None, "thread": None,
                "lock": threading.Lock(), "uploading": False,
                "created_at": clock.monotonic(), "terminal_at": None,
            }
            with JOBS_LOCK:
                JOBS[job_id] = job
            return self._send_json(200, {"id": job_id})
        if len(parts) != 4:
            raise ValueError("波形接口不存在")
        job = self._job(parts)
        if job.get("mode") != "waveform":
            raise ValueError("任务类型不匹配")
        if parts[3] == "prepare":
            ffmpeg = find_ffmpeg()
            if not ffmpeg:
                raise ValueError("找不到 FFmpeg，无法处理录播")
            with job["lock"]:
                if not job.get("container") or job["state"] != "preparing" or job["uploading"] or "source" not in job:
                    raise ValueError("请先完整载入录播")
                job["state"] = "converting"
                job["thread"] = threading.Thread(target=prepare_recording, args=(job, ffmpeg), daemon=True)
                job["thread"].start()
            return self._send_json(200, {"state":"converting"})
        if parts[3] == "keep-alive":
            with job["lock"]:
                if job["state"] != "done":
                    raise ValueError("波形缓存不可用")
                job["terminal_at"] = clock.monotonic()
            return self._send_json(200, {"state": "done"})
        if parts[3] == "segments":
            req = self._read_json()
            with job["lock"]:
                info = candidates(job, req)
                job["terminal_at"] = clock.monotonic()
            return self._send_json(200, info)
        if parts[3] == "detail":
            req = self._read_json()
            with job["lock"]:
                if job["state"] != "done" or not job["waveform"]["hasAudio"]:
                    raise ValueError("请先完成波形分析")
                job["terminal_at"] = clock.monotonic()
                data = detailed_window(job, float(req["start"]), float(req["end"]), int(req["columns"]), find_ffmpeg())
            return self._send_json(200, data)
        if parts[3] == "media":
            limit = 8_000_000_000 if job["kind"] == "source" else 1_000_000_000
            return self._upload_media(job, limit=limit)
        if parts[3] == "finish":
            ffmpeg = find_ffmpeg()
            if not ffmpeg:
                raise ValueError("找不到 FFmpeg，无法生成波形")
            with job["lock"]:
                expected = "ready" if job.get("container") else "preparing"
                if job["state"] != expected or job["uploading"] or "source" not in job:
                    raise ValueError("请先上传完整素材")
                job["progress"] = 0
                job["state"] = "analysing"
                job["thread"] = threading.Thread(target=render_waveform_job, args=(job, ffmpeg), daemon=True)
                job["thread"].start()
            return self._send_json(200, {"state": "analysing"})
        if parts[3] == "cancel":
            cancel_job(job, discard_done=True)
            return self._send_json(200, {"state": job["state"]})
        raise ValueError("波形接口不存在")


    def _create_clip_job(self) -> None:
        if not find_ffmpeg():
            raise ValueError("找不到 FFmpeg，无法剪辑录播")
        request = self._read_json()
        start, source_duration = parse_clip_bounds(request.get("start"), request.get("end"))
        ordered = "ordered" in request
        ranges = (ordered_ranges(start, start + source_duration, request["ordered"]) if ordered
                  else kept_ranges(start, start + source_duration, request.get("cuts", [])))
        if ordered and (request.get("accompaniment") or request.get("cuts")):
            raise ValueError("音画编辑使用录播原声")
        duration = round(sum(last - first for first, last in ranges), 6)
        audio = validate_audio(request, duration)
        mutes = validate_mutes(request.get("mutes"), duration)
        replace_audio = request.get("accompaniment") is True
        offset = float(request.get("accompanimentStart", 0)) if replace_audio else 0
        if not math.isfinite(offset) or offset <= -duration:
            raise ValueError("伴奏起点无效")
        name = Path(str(request.get("filename") or "录播")).stem
        name = "".join(char for char in name if char not in r'\/:*?"<>|' and ord(char) >= 32)[:80] or "录播"
        job_id = secrets.token_hex(12)
        job = {
            "id": job_id, "mode": "clip", "path": Path(tempfile.mkdtemp(prefix="songcut-clip-")),
            "clip_start": start, "clip_source_duration": source_duration, "duration": duration, "filename": name,
            "kept": ranges, "ordered": ordered, "replace_audio": replace_audio, "accompaniment_start": offset,
            "state": "preparing", "progress": 0, "process": None,
            "lock": threading.Lock(), "thread": None, "uploading": False,
            "created_at": clock.monotonic(), "terminal_at": None,
        }
        job.update(audio)
        if mutes:
            job["mutes"] = mutes
        if "mix" in request:
            try:
                if ordered or replace_audio:
                    raise ValueError("混音不能叠加旧版替换伴奏或音画重排")
                job["mix"] = validate_mix(request["mix"], duration, source_duration)
                tokens = request.get("tracks", {})
                for index in {item[0] for item in job["mix"] if item[0]}:
                    if not isinstance(tokens,dict) or not link_waveform_media(job,"accompaniment",tokens.get(str(index)),f"mix{index}"):
                        raise ValueError("音轨缓存已失效，请重新载入相应音频")
            except Exception:
                clean_job_files(job)
                raise
        cache = request.get("waveformSources")
        cache = cache if isinstance(cache, dict) else {}
        source_ready = link_waveform_media(job, "source", cache.get("source"))
        if not source_ready and cache.get("prepared"):
            clean_job_files(job)
            raise ValueError("预览缓存已失效，请重新选择原录播后再剪辑。")
        accompaniment_ready = replace_audio and link_waveform_media(job, "accompaniment", cache.get("accompaniment"))
        with JOBS_LOCK:
            JOBS[job_id] = job
        self._send_json(200, {"id": job_id, "sourceReady": source_ready, "accompanimentReady": accompaniment_ready})

    def _finish_clip(self, job: dict) -> None:
        ffmpeg = find_ffmpeg()
        if not ffmpeg:
            raise ValueError("找不到 FFmpeg，无法剪辑录播")
        with job["lock"]:
            if job["state"] != "preparing" or job["uploading"] or "source" not in job:
                raise ValueError("请先完整上传录播")
            if job["replace_audio"] and "accompaniment" not in job:
                raise ValueError("请先完整上传伴奏")
            job["state"] = "converting"
            job["thread"] = threading.Thread(
                target=convert_recording_job, args=(job, ffmpeg, clip_job_command, "录播剪辑"), daemon=True,
            )
            job["thread"].start()
        self._send_json(200, {"state": "converting"})

    def _create_recording(self) -> None:
        if not find_ffmpeg():
            raise ValueError("找不到 FFmpeg，无法把实时录制转换为 MP4")
        value = self._read_json()
        duration = float(value["duration"])
        if not math.isfinite(duration) or not 0 < duration <= 3600:
            raise ValueError("歌曲时长不在支持范围内")
        filename = "".join(ch for ch in str(value.get("filename", "歌切视频")) if ch not in '\\/:*?"<>|')[:60] or "歌切视频"
        job_id = secrets.token_hex(12)
        rain_fps = value.get("rainFps")
        if rain_fps is not None and (type(rain_fps) is not int or rain_fps not in (30,60)):
            raise ValueError("雨落成诗仅支持 30 或 60 帧")
        path = Path(tempfile.mkdtemp(prefix="songcut-record-"))
        (path / "recording.webm").touch()
        job = {
            "id": job_id, "path": path, "duration": duration, "filename": filename,
            "state": "recording", "mode": "recording", "progress": 0, "process": None,
            "recorded_chunks": 0, "recorded_bytes": 0, "rain_fps": rain_fps,
            "rain_record": value.get("rainRecord") is True,
            "lock": threading.Lock(), "thread": None, "uploading": False,
            "created_at": clock.monotonic(), "terminal_at": None,
        }
        with JOBS_LOCK:
            JOBS[job_id] = job
        self._send_json(200, {"id": job_id})

    def _create_direct_video(self) -> None:
        ffmpeg = find_ffmpeg()
        if not ffmpeg:
            raise ValueError("找不到 FFmpeg，请安装或设置 SONGCUT_FFMPEG")
        if not ffmpeg_supports_ass(ffmpeg):
            raise ValueError("当前 FFmpeg 缺少 ASS 歌词叠加功能，请更换支持 libass 的 FFmpeg")
        value = self._read_json()
        duration = float(value["duration"])
        if not math.isfinite(duration) or not 0 < duration <= 3600:
            raise ValueError("歌曲时长不在支持范围内")
        project = value.get("project")
        if value.get("useVideo") is not True or not isinstance(project, dict) or project.get("visualSource") != "video":
            raise ValueError("视频直合需要导入视频，并选择视频作为画面来源")
        if not isinstance(project.get("lyrics", []), list):
            raise ValueError("项目信息无效")
        project["fonts"] = assignments(project.get("fonts"))
        project["fontSizes"] = font_sizes(project.get("fontSizes"))
        for line in project.get("lyrics", []):
            if not isinstance(line, dict) or not re.fullmatch(r"\d+(?::\d{1,2}){0,2}(?:\.\d{1,3})?", str(line.get("time", ""))):
                raise ValueError("歌词时间格式无效，请检查时间戳")
            timestamp = parse_time(line["time"])
            if not math.isfinite(timestamp) or timestamp < 0 or timestamp >= duration:
                raise ValueError("歌词时间不能超出视频时长")
        placement = value.get("placement")
        if not isinstance(placement, dict):
            raise ValueError("视频位置无效")
        try:
            placement = {key: float(placement[key]) for key in ("dx", "dy", "dw", "dh")}
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError("视频位置无效") from exc
        if any(not math.isfinite(number) for number in placement.values()) or not 643 <= placement["dw"] <= 20000 or not 643 <= placement["dh"] <= 20000:
            raise ValueError("视频位置无效")
        filename = "".join(ch for ch in str(value.get("filename", "歌切视频")) if ch not in '\\/:*?"<>|')[:60] or "歌切视频"
        job_id = secrets.token_hex(12)
        path = Path(tempfile.mkdtemp(prefix="songcut-direct-"))
        job = {
            "id": job_id, "path": path, "duration": duration, "filename": filename,
            "mode": "direct-video", "project": project, "placement": placement,
            "use_video": True, "state": "preparing", "progress": 0, "process": None,
            "lock": threading.Lock(), "thread": None, "uploading": False,
            "created_at": clock.monotonic(), "terminal_at": None,
        }
        with JOBS_LOCK:
            JOBS[job_id] = job
        self._send_json(200, {"id": job_id})

    def _append_recording_chunk(self, job: dict) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        if not 1 <= length <= 64_000_000:
            raise ValueError("录制片段大小无效")
        with job["lock"]:
            if job["state"] != "recording" or job["uploading"]:
                raise ValueError("录制任务已结束或片段仍在写入")
            offset = job["recorded_bytes"]
            job["uploading"] = True
        written = False
        try:
            remaining = length
            with (job["path"] / "recording.webm").open("r+b") as stream:
                if stream.seek(0, os.SEEK_END) != offset:
                    raise ValueError("录制文件大小与已接收字节数不匹配")
                try:
                    while remaining:
                        chunk = self.rfile.read(min(1024 * 1024, remaining))
                        if not chunk:
                            raise ValueError("录制片段上传中断")
                        stream.write(chunk)
                        remaining -= len(chunk)
                    stream.flush()
                except (OSError, ValueError):
                    stream.truncate(offset)
                    raise
            written = True
        finally:
            with job["lock"]:
                cancelled = job["state"] == "cancelled"
                if written and not cancelled:
                    job["recorded_chunks"] += 1
                    job["recorded_bytes"] += length
                job["uploading"] = False
            if cancelled:
                clean_job_files(job)
        if cancelled:
            raise ValueError("录制已停止")
        self._send_json(200, {"received": length})

    def _finish_recording(self, job: dict) -> None:
        expected = self._read_json() if int(self.headers.get("Content-Length", "0")) else None
        with job["lock"]:
            if job["state"] != "recording":
                raise ValueError("录制任务已结束")
            if job["uploading"]:
                raise ValueError("最后一个录制片段仍在写入")
            if job.get("rain_fps") and "source" not in job:
                raise ValueError("没有收到歌曲素材")
            recorded_bytes = job["recorded_bytes"]
            if not job["recorded_chunks"] or not recorded_bytes:
                raise ValueError("浏览器未录到有效数据")
            if expected is not None and (
                type(expected.get("chunks")) is not int
                or type(expected.get("bytes")) is not int
                or (expected["chunks"], expected["bytes"]) != (job["recorded_chunks"], recorded_bytes)
            ):
                raise ValueError("录制片段数量或字节数不匹配")
            recording = job["path"] / "recording.webm"
            if not recording.is_file() or recording.stat().st_size != recorded_bytes:
                raise ValueError("录制文件大小与已接收字节数不匹配")
            job["state"] = "converting"
            job["thread"] = threading.Thread(target=convert_recording_job, args=(job, find_ffmpeg()), daemon=True)
            job["thread"].start()
        self._send_json(200, {"state": "converting"})

    def _decode_pendant_gif(self) -> None:
        import base64, io
        from PIL import Image, ImageSequence
        length = int(self.headers.get("Content-Length", "0"))
        if not 1 <= length <= 64 * 1024 * 1024:
            raise ValueError("GIF 文件大小无效或超过 64 MB")
        data = self.rfile.read(length)
        if len(data) != length or data[:6] not in (b"GIF87a", b"GIF89a"):
            raise ValueError("GIF 文件无效")
        frames, delays = [], []
        with Image.open(io.BytesIO(data)) as image:
            if image.width * image.height * getattr(image, 'n_frames', 1) > 120_000_000:
                raise ValueError("GIF 帧数或尺寸过大，请缩小素材后重试")
            for frame in ImageSequence.Iterator(image):
                if len(frames) >= 600: raise ValueError("GIF 超过 600 帧，请缩短素材后重试")
                output = io.BytesIO()
                frame.convert('RGBA').save(output, format='PNG')
                frames.append('data:image/png;base64,' + base64.b64encode(output.getvalue()).decode('ascii'))
                delays.append(max(.01, float(frame.info.get('duration', 100)) / 1000))
        if not frames: raise ValueError("GIF 没有画面")
        self._send_json(200, {'frames': frames, 'delays': delays})

    def _convert_gif_preview(self) -> None:
        ffmpeg = find_ffmpeg()
        if not ffmpeg: raise ValueError("需要 FFmpeg 才能读取 GIF 背景")
        length = int(self.headers.get("Content-Length", "0"))
        if not 1 <= length <= 256 * 1024 * 1024:
            raise ValueError("GIF 文件大小无效或超过 256 MB")
        data = self.rfile.read(length)
        if len(data) != length or data[:6] not in (b"GIF87a", b"GIF89a"):
            raise ValueError("GIF 文件无效")
        with tempfile.TemporaryDirectory(prefix="songcut-gif-") as temp:
            directory = Path(temp); source = directory / "background.gif"; output = directory / "preview.mp4"
            source.write_bytes(data)
            result = subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-ignore_loop", "1", "-i", str(source), "-an", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output)], capture_output=True, timeout=120, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            if result.returncode != 0 or not output.exists(): raise ValueError("GIF 转换失败，请检查文件")
            payload = output.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(payload)

    def _upload_font(self, job: dict, identifier: str) -> None:
        if identifier not in job["project"].get("fonts", {}).values():
            raise ValueError("字体不在合成任务中")
        length = int(self.headers.get("Content-Length", "0"))
        if not 1 <= length <= FONT_LIMIT:
            raise ValueError("字体文件大小无效")
        with job["lock"]:
            if job["state"] != "preparing" or job["uploading"]:
                raise ValueError("合成任务已开始或正在上传")
            job["uploading"] = True
        try:
            data = self.rfile.read(length)
            if len(data) != length:
                raise ValueError("字体上传中断")
            face = save_face(job["path"] / "fonts", identifier, data)
            with job["lock"]:
                if job["state"] != "preparing":
                    raise ValueError("合成已停止")
                job.setdefault("uploaded_fonts", {})[identifier] = face
        finally:
            with job["lock"]:
                job["uploading"] = False
                cancelled = job["state"] == "cancelled"
            if cancelled:
                clean_job_files(job)
        if cancelled:
            raise ValueError("合成已停止")
        self._send_json(200, {"received": length})

    @staticmethod
    def _finish_fonts(job):
        selected = job["project"].get("fonts", {})
        uploaded = job.get("uploaded_fonts", {})
        if not set(selected.values()).issubset(uploaded):
            raise ValueError("请先上传项目所用字体")
        if selected:
            names = [face[1] for face in uploaded.values()]
            if len({name.lower() for name in names}) != len(names):
                raise ValueError("项目包含内部名称相同的字体，请只保留其中一款")
        sizes = job["project"].get("fontSizes")
        if selected or sizes:
            job["fonts"] = StudioFonts(selected, uploaded, sizes)

    def _upload_pendant(self, job: dict, number: str) -> None:
        items = active_pendants(job['project'])
        if not number.isdigit() or not 0 <= int(number) < len(items): raise ValueError('挂件编号无效')
        index=int(number); item=items[index]
        if not re.fullmatch(r'[A-Za-z0-9-]{1,120}', str(item.get('id',''))): raise ValueError('挂件标识无效')
        if item.get('mime') not in ('image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm','video/ogg','video/quicktime'):
            raise ValueError('挂件格式不支持')
        with job['lock']:
            if job['state'] != 'preparing' or job['uploading']: raise ValueError('合成任务已经开始')
            job['uploading']=True
        try:
            length=int(self.headers.get('Content-Length','0'))
            if not 1 <= length <= 512 * 1024 * 1024: raise ValueError('挂件大小无效或超过 512 MB')
            target=job['path']/f'pendant-{index}.media'
            with target.open('wb') as output:
                remaining=length
                while remaining:
                    block=self.rfile.read(min(1024*1024,remaining))
                    if not block: raise ValueError('挂件上传中断')
                    output.write(block);remaining-=len(block)
            with job['lock']:
                if job['state']=='cancelled': raise ValueError('合成已停止')
                job.setdefault('pendant_sources',{})[item['id']]=target
        finally:
            with job['lock']:
                job['uploading']=False;cancelled=job['state']=='cancelled'
            if cancelled: clean_job_files(job)
        if cancelled:
            raise ValueError("合成已停止")
        self._send_json(200,{'received':length})

    def _upload_background(self, job: dict) -> None:
        if job["project"].get("theme") not in ("flow-player", "vinyl-player"):
            raise ValueError("背景视频仅支持流光播放器和黑胶歌词")
        ffmpeg = find_ffmpeg()
        if not ffmpeg or not ffmpeg_supports_ass(ffmpeg):
            raise ValueError("当前 FFmpeg 缺少歌词合成支持")
        with job["lock"]:
            if job["state"] != "preparing" or job["uploading"]:
                raise ValueError("合成任务已开始")
            job["uploading"] = True
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 1 or length > 8_000_000_000:
                raise ValueError("背景素材大小无效")
            target = job["path"] / "background.media"
            with target.open("wb") as stream:
                remaining = length
                while remaining:
                    chunk = self.rfile.read(min(1024 * 1024, remaining))
                    if not chunk: raise ValueError("背景素材上传中断")
                    stream.write(chunk)
                    remaining -= len(chunk)
            probe_video_source(target, ffmpeg)
            with job["lock"]:
                if job["state"] == "cancelled": raise ValueError("合成已停止")
                job["background"] = target
        finally:
            with job["lock"]:
                job["uploading"] = False
                cancelled = job["state"] == "cancelled"
            if cancelled: clean_job_files(job)
        if cancelled:
            raise ValueError("合成已停止")
        self._send_json(200, {"received": length})

    def _upload_media(self, job: dict, *, key="source", filename="source.media", limit=8_000_000_000, expected_state="preparing") -> None:
        with job["lock"]:
            if job["state"] != expected_state or job["uploading"]:
                raise ValueError("合成任务已经结束")
            job["uploading"] = True
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 1 or length > limit:
                raise ValueError("素材文件大小无效")
            source = job["path"] / filename
            remaining = length
            with source.open("wb") as stream:
                while remaining:
                    chunk = self.rfile.read(min(1024 * 1024, remaining))
                    if not chunk:
                        raise ValueError("素材上传中断")
                    stream.write(chunk)
                    remaining -= len(chunk)
            with job["lock"]:
                cancelled = job["state"] == "cancelled"
                if not cancelled:
                    job[key] = source
            if cancelled:
                raise ValueError("合成已停止")
        finally:
            with job["lock"]:
                job["uploading"] = False
                cancelled = job["state"] == "cancelled"
            if cancelled:
                clean_job_files(job)
        if cancelled:
            raise ValueError("合成已停止")
        self._send_json(200, {"received": length})

    def _finish(self, job: dict) -> None:
        with job["lock"]:
            if job["state"] != "preparing" or "source" not in job or job["uploading"]:
                raise ValueError("请先上传素材")
            self._finish_fonts(job)
            job["state"] = "drawing"
            job["thread"] = threading.Thread(target=render_job, args=(job, find_ffmpeg()), daemon=True)
            job["thread"].start()
        self._send_json(200, {"state": "drawing"})

    def _finish_direct_video(self, job: dict) -> None:
        with job["lock"]:
            if job["state"] != "preparing" or "source" not in job or job["uploading"]:
                raise ValueError("请先完整上传视频素材")
            self._finish_fonts(job)
            job["state"] = "validating"
        try:
            probe_video_source(job["source"], find_ffmpeg())
        except ValueError as exc:
            with job["lock"]:
                if job["state"] != "cancelled":
                    job["state"] = "error"
                    job["terminal_at"] = clock.monotonic()
                    job["error"] = str(exc)
            clean_job_files(job)
            raise
        with job["lock"]:
            if job["state"] == "cancelled":
                raise ValueError("合成已停止")
            job["state"] = "preparing-overlay"
            job["thread"] = threading.Thread(
                target=render_direct_video_job, args=(job, find_ffmpeg()), daemon=True,
            )
            job["thread"].start()
        self._send_json(200, {"state": "preparing-overlay"})


class SingleInstanceServer(ThreadingHTTPServer):
    request_queue_size = 64
    allow_reuse_address = False


def reap_stale_jobs() -> None:
    while True:
        clock.sleep(60)
        now = clock.monotonic()
        with JOBS_LOCK:
            jobs = list(JOBS.values())
        for job in jobs:
            with job["lock"]:
                state = job["state"]
                terminal_at = job.get("terminal_at")
                stale = (
                    state in {"done", "error", "cancelled", "ready"}
                    and terminal_at is not None and now - terminal_at > 900
                ) or (state in {"preparing", "recording"} and now - job["created_at"] > 1800)
                thread = job.get("thread")
                if not stale or job.get("uploading") or job.get("downloading") or job.get("readers") or (thread and thread.is_alive()):
                    continue
                job["state"] = "expired"
            with JOBS_LOCK:
                if JOBS.get(job["id"]) is job:
                    JOBS.pop(job["id"], None)
            clean_job_files(job)


def cleanup_jobs() -> None:
    with JOBS_LOCK:
        jobs = list(JOBS.values())
    for job in jobs:
        shutil.rmtree(job["path"], ignore_errors=True)


atexit.register(cleanup_jobs)


if __name__ == "__main__":
    # pythonw.exe has no console streams; http.server requires stderr for
    # request logging and otherwise closes connections without responding.
    for stream_name in ("stdout", "stderr"):
        if getattr(sys, stream_name) is None:
            setattr(sys, stream_name, open(os.devnull, "w", encoding="utf-8"))
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8772)
    args = parser.parse_args()
    server = SingleInstanceServer(("127.0.0.1", args.port), Handler)
    threading.Thread(target=reap_stale_jobs, daemon=True).start()
    print(f"歌切制作台已启动：http://localhost:{args.port}/", flush=True)
    print("视频可选择 60 帧视频直合、30 帧直接合成或浏览器实时录制。", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

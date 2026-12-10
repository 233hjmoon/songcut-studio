"""Compute compact envelope peaks for the two waveform tracks."""

from array import array
import math
from pathlib import Path
import subprocess
import sys

from clip_media import media_info

SAMPLE_RATE = 6000
BUCKET_LIMIT = 2400


def bucket_peaks(stream, block_samples):
    while chunk := stream.read(block_samples * 2):
        samples = array("h")
        samples.frombytes(chunk[:len(chunk) & ~1])
        if not samples:
            return
        if sys.byteorder != "little":
            samples.byteswap()
        yield round(max(abs(min(samples)), max(samples)) / 32768, 4)


FINE = 60
COARSE = 3600


def build_peak_index(job, stream):
    """Read decoded mono PCM once; keep 10 ms and 600 ms peaks on disk."""
    count = 0
    with (job["path"] / "fine.peaks").open("wb") as fine, (job["path"] / "coarse.peaks").open("wb") as coarse:
        while raw := stream.read(COARSE * 32 * 2):
            if job["state"] == "cancelled":
                return 0
            pcm = array("h")
            pcm.frombytes(raw)
            if sys.byteorder != "little":
                pcm.byteswap()
            values = array("H")
            for i in range(0, len(pcm), FINE):
                group = pcm[i:i+FINE]
                values.append(max(-min(group), max(group)))
            values.tofile(fine)
            stride = COARSE // FINE
            array("H", (max(values[i:i+stride]) for i in range(0,len(values),stride))).tofile(coarse)
            count += len(pcm)
            job["progress"] = min(.99, count / (SAMPLE_RATE * job["duration"]))
    return count


def indexed_window(job, start, end, columns):
    samples_per_column = (end-start)*SAMPLE_RATE/columns
    unit, name = (COARSE, "coarse") if samples_per_column >= COARSE else (FINE, "fine")
    stride = max(1, math.floor(samples_per_column / unit))
    first = math.floor(start*SAMPLE_RATE/unit)
    last = math.ceil(end*SAMPLE_RATE/unit)
    with (job["path"] / (name+".peaks")).open("rb") as f:
        f.seek(first*2)
        data = array("H")
        data.frombytes(f.read(2*(last-first)))
    return {"start": first*unit/SAMPLE_RATE, "step": stride*unit/SAMPLE_RATE,
            "hasAudio": True, "peaks": [max(data[i:i+stride])/32768 for i in range(0,len(data),stride)]}


def detailed_window(job, start, end, columns, ffmpeg):
    if not (0 <= start < end <= job["duration"] and 64 <= columns <= 8192):
        raise ValueError("波形视野参数无效")
    if (end-start)/columns >= FINE/SAMPLE_RATE:
        return indexed_window(job, start, end, columns)
    # At high magnification seek to the source, including transients lost by a coarse peak.
    from io import BytesIO
    rate = 48000
    block = max(1, math.floor((end-start)*rate/columns))
    cmd = [str(ffmpeg), "-v","error","-nostdin","-ss",f"{start:.8f}","-i",str(job["source"]),
           "-t",f"{end-start:.8f}","-map","0:a:0","-vn","-sn","-dn","-ac","1","-ar",str(rate),"-f","s16le","pipe:1"]
    audio = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                           creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0), check=True, timeout=40)
    return {"start":start, "step":block/rate, "hasAudio":True, "peaks":list(bucket_peaks(BytesIO(audio.stdout),block))}


def analyze_waveform(job, ffmpeg, on_process):
    probe = Path(ffmpeg).with_name("ffprobe.exe")
    if not probe.is_file():
        raise ValueError("生成波形需要内置 FFprobe")
    source = str(job["source"])
    kinds, _ = media_info(probe, source, "这份素材")
    block_samples = max(1, math.ceil(SAMPLE_RATE * job["duration"] / BUCKET_LIMIT))
    span = block_samples / SAMPLE_RATE
    if "audio" not in kinds:
        return {"peaks": [], "step": span, "hasAudio": False}
    cmd = [
        str(ffmpeg), "-hide_banner", "-loglevel", "error", "-nostdin", "-i", source,
        "-t", f'{job["duration"]:.6f}', "-map", "0:a:0", "-vn", "-sn", "-dn",
        "-af", f"aresample={SAMPLE_RATE}:async=1:first_pts=0", "-ac", "1",
        "-f", "s16le", "pipe:1",
    ]
    process = subprocess.Popen(
        cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    try:
        on_process(job, process)
        with process.stdout as stream:
            count = build_peak_index(job, stream)
        if job["state"] == "cancelled":
            return None
        if process.wait() or not count:
            raise ValueError("无法生成这份音轨的波形")
        return indexed_window(job, 0, count/SAMPLE_RATE, BUCKET_LIMIT)
    finally:
        if process.poll() is None:
            process.terminate()
            process.wait()

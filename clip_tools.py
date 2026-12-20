"""Recording 2.5. Local peak segmentation and bounded audio-only filters."""
from array import array
import math


def suggest(peaks, duration, minimum, gap):
    """Estimate a sustained bed of music from half-second peak distributions.

    The low quantile suppresses speech transients over a quieter background.
    Bridge short breath pauses; return source times, never modify the edit list.
    """
    if type(minimum) is not int or not 5 <= minimum <= 600 or type(gap) is not int or not 1 <= gap <= 30:
        raise ValueError("分段参数不在有效范围内")
    cells = []
    for i in range(0, len(peaks), 50):
        window = sorted(peaks[i:i+50])
        floor = window[len(window)//5]
        high = window[4*len(window)//5]
        cells.append((floor, high))
    if not cells:
        return []
    floors = sorted(x for x, _ in cells)
    bed, strong = floors[len(cells)//6], floors[int(len(cells)*.85)]
    # A recording may begin/end inside a song, or consist of continuous music.
    threshold = max(38, min(strong*.45, max(bed*1.65, strong*.13)))
    highs = sorted(x for _, x in cells)
    # The upper quantile also needs to rise. In speech with background music
    # the persistent bed alone may already exceed the low-quantile threshold.
    presence = max(80,highs[int(len(cells)*.85)]*.43)
    active = [low >= threshold and low >= high*.072 and high >= presence for low, high in cells]
    # Require sustained activity, not just a gap between two loud noises.
    counts = [0]
    for x in active:
        counts.append(counts[-1]+int(x))
    runs = []
    for i, on in enumerate(active):
        a, b = max(0,i-3), min(len(active),i+4)
        if not on or (counts[b]-counts[a]) < .75*(b-a):
            continue
        if runs and runs[-1][1]>=i:
            runs[-1][1]=i+1
        else:
            runs.append([i,i+1])
    # Recover edge cells discarded by the sustained-activity check before
    # measuring gaps, so the user setting describes actual quiet seconds.
    joined=[]
    for a,b in runs:
        for _ in range(2):
            if a and active[a-1]:
                a-=1
            if b<len(active) and active[b]:
                b+=1
        if joined and a-joined[-1][1] < gap*2:
            joined[-1][1] = b
        else:
            joined.append([a,b])
    result = []
    for a,b in joined:
        if (b-a)/2 < minimum or (counts[b]-counts[a]) < .57*(b-a):
            continue
        pad = min(.75,gap*.4)
        first, last = max(0,a*.5-pad), min(duration,b*.5+pad)
        if last-first >= minimum:
            result.append([round(first,3),round(last,3)])
    return result


def candidates(job, req):
    if job["kind"] != "source" or job["state"] != "done" or not job["waveform"]["hasAudio"]:
        raise ValueError("请等待录播原声波形生成完毕")
    peaks = array("H")
    peaks.frombytes((job["path"]/"fine.peaks").read_bytes())
    rows = suggest(peaks, job["duration"], req.get("minimum",45), req.get("gap",5))
    usable = [row for row in rows if row[1]-row[0] <= 3600]
    return {"rows":usable[:200], "long":len(rows)-len(usable), "more":max(0,len(usable)-200)}


def validate_audio(data, duration):
    sound = data.get("sound", {})
    keys = {"normalize","denoise","voice","limit","smooth"}
    if not isinstance(sound,dict) or any(k not in keys or type(v) is not bool for k,v in sound.items()):
        raise ValueError("声音优化设置无效")
    result = {}
    if any(sound.values()):
        result["sound"] = sound
    lanes = data.get("gains",[[],[],[]])
    if not isinstance(lanes,list) or len(lanes)!=3:
        raise ValueError("区间音量轨道无效")
    for items in lanes:
        if not isinstance(items,list) or len(items)>1024:
            raise ValueError("单轨区间音量数量超限")
        last = 0
        for row in items:
            if not isinstance(row,list) or len(row)!=3 or any(type(x) not in (int,float) or not math.isfinite(x) for x in row):
                raise ValueError("音量区域格式无效")
            a,b,db = row
            if not last<=a<b<=duration+.001 or not -36<=db<=12 or b-a<.00099:
                raise ValueError("区间音量超出范围或重叠")
            last = b
    if any(lanes):
        result["gains"] = lanes
    if type(data.get("listen",False)) is not bool:
        raise ValueError("试听类型无效")
    if data.get("listen"):
        if "ordered" in data:
            raise ValueError("音画重排不支持单独请求音频")
        result["listen"] = True
    return result


def gain_filter(job, track, at, length):
    """Per-sample ramps at the edges. Song time is translated to block time."""
    if not job.get("gains"):
        return ""
    items = [(a-at,b-at,10**(db/20)) for a,b,db in job["gains"][track] if a<at+length and b>at]
    if not items:
        return ""

    def expression(rows):
        if len(rows)==1:
            a,b,level=rows[0]
            ramp=min(.008,(b-a)/2)
            return f"(1+({level-1:.8f})*clip(min(t-({a:.6f}),{b:.6f}-t)/{ramp:.7f},0,1))"
        i=len(rows)//2
        return f"if(lt(t,{rows[i][0]:.6f}),{expression(rows[:i])},{expression(rows[i:])})"

    return f",aeval=exprs='val(ch)*{expression(items)}':c=same"


def splice(job, length, left, right):
    """Fade into and out of internal edits without moving any samples."""
    if not job.get("sound",{}).get("smooth"):
        return ""
    d=min(.018,length/2)
    return ((f",afade=t=in:d={d:.6f}" if left else "") +
            (f",afade=t=out:st={length-d:.6f}:d={d:.6f}" if right else ""))


def master(job):
    opt=job.get("sound",{})
    filters=[]
    if opt.get("denoise"):
        filters += ["aresample=48000","apad=pad_len=1200","afftdn=nr=7:nf=-45:tn=1:gs=5","atrim=start=0.025","asetpts=PTS-STARTPTS"]
    if opt.get("voice"):
        filters += ["highpass=f=70","equalizer=f=2600:t=q:w=0.9:g=2.5"]
    if opt.get("normalize"):
        filters += ["loudnorm=I=-16:TP=-1.5:LRA=11","aresample=48000"]
    if opt.get("limit"):
        filters.append("alimiter=limit=0.89125:attack=5:release=80:level=0:latency=1")
    if not filters:
        return ""
    duration=job["duration"]
    filters += ["asetpts=N/SR/TB",f"apad=whole_dur={duration:.6f}",f"atrim=duration={duration:.6f}","asetpts=N/SR/TB"]
    return ","+",".join(filters)

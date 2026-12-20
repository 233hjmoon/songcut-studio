from array import array
from pathlib import Path
from tempfile import TemporaryDirectory
import math
import subprocess
import unittest
from clip_tools import suggest, validate_audio
from clip_media import clip_job_command
from concert_mix import validate_mix

FF = Path(__file__).resolve().parents[1] / "runtime/ffmpeg/ffmpeg.exe"


class Assist(unittest.TestCase):
    def test_gap_music_chat_silence_and_pause(self):
        # fine.peaks uses unsigned 10ms values
        song = [9000, 6000, 17000, 2300, 7000]*20
        chat = [300]*55 + [9500]*28 + [400]*17
        quiet = [50]*100
        pcm = chat*20 + song*25 + quiet + song*25 + chat*17 + song*44 + quiet*8
        result = suggest(array('H', pcm), len(pcm)/100, 30, 4)
        self.assertEqual(len(result), 2)
        for (a,b), (l,r) in zip(result, [(20,71),(88,132)]):
            self.assertAlmostEqual(a,l,delta=2)
            self.assertAlmostEqual(b,r,delta=2)
        self.assertEqual(suggest(array('H', quiet*100), 100, 30, 4), [])
        self.assertEqual(suggest(array('H', chat*100), 100, 30, 4), [])
        self.assertEqual(suggest(array('H', song*12), 12, 30, 4), [])
        self.assertEqual(len(suggest(array('H', song*80), 80, 30, 4)),1)

    def test_four_hours_and_chat_with_background_music(self):
        import random
        r = random.Random(7)
        def bed(seconds):
            return array("H", (int(r.uniform(1400,3500)+(r.randrange(5000) if i%155>90 else 0))
                               for i in range(seconds*100)))
        def music(level,seconds):
            return array("H", (int(level*min(1,r.lognormvariate(-.8,.53))) for i in range(seconds*100)))
        track=bed(60)+music(14500,120)+bed(75)+music(9500,190)+bed(40)
        rows=suggest(track,485,45,5)
        self.assertEqual(len(rows),2)
        for row,expected in zip(rows,[[60,180],[255,445]]):
            for value,start in zip(row,expected):
                self.assertAlmostEqual(value,start,delta=3)
        full=(bed(30)+music(13800,210))*60
        rows=suggest(full,14400,45,5)
        self.assertEqual(len(rows),60)
        self.assertAlmostEqual(rows[-1][0],14190,delta=3)

    def test_invalid_processing(self):
        for cfg in ({"gains": [[]]}, {"gains":[[[0,1,14]],[],[]]}, {"sound":{"voice":1}},
                    {"sound":{"filter":"test"}},{"gains":[[],[],[[1,8,-2]]]}, {"listen":"yes"}):
            with self.assertRaises(ValueError):
                validate_audio(cfg, 4)
        self.assertFalse(validate_audio({}, 4))

    @unittest.skipUnless(FF.exists(), "bundled FFmpeg missing")
    def test_no_drift_at_unaligned_cuts_and_tail(self):
        with TemporaryDirectory() as tmp:
            path=Path(tmp)
            src=path/"pulse.mkv"
            # 100 ms video frames, arbitrary audio edits, an impulse near the end.
            subprocess.run([FF,"-v","error","-f","lavfi","-i","color=s=96x54:r=10:d=6",
                            "-f","lavfi","-i",r"aevalsrc=if(eq(n\,285600)\,0.8\,0.004*sin(440*PI*t)):s=48000:d=6",
                            "-c:v","libx264","-c:a","pcm_s16le",src],check=True,timeout=25)
            job=dict(path=path,source=src,clip_start=0,clip_source_duration=6,duration=5.62,
                     kept=[(0,1.31),(1.5,3.21),(3.4,6)],
                     sound=dict(smooth=True,normalize=True,limit=True,denoise=True,voice=True))
            for listen in (True, False):
                cmd=clip_job_command(dict(job,listen=listen),FF)
                r=subprocess.run(cmd,timeout=35,capture_output=True)
                self.assertEqual(r.returncode,0,r.stderr)
                raw=array('h',subprocess.check_output([FF,"-v","error","-i",path/"output.mp4",
                                                        "-vn","-ac","1","-ar","48000","-f","s16le","-"]))
                self.assertGreater(max(raw),4000)
                self.assertAlmostEqual(raw.index(max(raw))/48000,5.57,delta=.003)

    @unittest.skipUnless(FF.exists(), "bundled FFmpeg missing")
    def test_actual_audio_and_video(self):
        def run(*args):
            v = subprocess.run(args, capture_output=True, timeout=40)
            self.assertEqual(v.returncode,0,v.stderr[-600:])
            return v.stdout
        with TemporaryDirectory() as tmp:
            path=Path(tmp)
            src=path/"a.mkv"
            run(FF,"-v","error","-f","lavfi","-i","color=s=96x54:r=30:d=6","-f","lavfi","-i",
                "sine=f=440:d=6:r=48000","-c:v","libx264","-c:a","pcm_s16le",src)
            base=dict(path=path,source=src,clip_start=0,clip_source_duration=6,duration=5,kept=[(0,2),(3,6)])
            def check(job,options):
                run(*clip_job_command({**job,**validate_audio(options,5)},FF))
                out=path/"output.mp4"
                streams=run(FF.with_name("ffprobe.exe"),"-v","error","-show_entries","stream=codec_type","-of","csv=p=0",out)
                self.assertEqual(b"video" in streams,not options.get("listen",False))
                data=array("h",run(FF,"-v","error","-i",out,"-vn","-ac","1","-ar","48000","-f","s16le","-"))
                self.assertAlmostEqual(len(data)/48000,5,delta=.04)
                def rms(t,n=4800):
                    samples=data[int(48000*t):int(48000*t)+n]
                    return math.sqrt(sum(x*x for x in samples)/n)
                return rms
            config=dict(sound={"smooth":True},gains=[[[.5,1.5,-12],[3,4,6]],[],[]])
            blocks=[dict(track=0,at=a,offset=t,len=d,fi=0,fo=0,gain=1,points=[]) for a,t,d in ((0,0,2),(2,3,3))]
            mix={**base,"mix":validate_mix(blocks,5,6)}
            for job in (base,mix,{**base,"ordered":True}):
                for listen in ([False] if job.get("ordered") else [False,True]):
                    level=check(job,dict(config,listen=listen))
                    self.assertAlmostEqual(level(.8)/level(.2),.251,delta=.04)
                    self.assertAlmostEqual(level(3.2)/level(.2),2,delta=.12)
                    self.assertLess(level(1.999,96),.25*level(.2))
            fx={"normalize":True,"denoise":True,"voice":True,"limit":True,"smooth":True}
            for job in (base,mix,{**base,"accompaniment":src,"accompaniment_start":.1}):
                a=check(job,dict(sound=fx,listen=True))
                b=check(job,dict(sound=fx))
                self.assertGreater(a(.4),400)
                self.assertAlmostEqual(a(.4)/b(.4),1,delta=.04)
                self.assertGreater(a(4.6),400)

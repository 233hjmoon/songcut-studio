import io
import base64
import tempfile
import unittest
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw
from renderer import FrameRenderer
from direct_video import direct_video_command, write_ass
from server import compose_command

ROOT = Path(__file__).resolve().parents[1]

class CenterRecordTests(unittest.TestCase):
    def test_lyric_motion_visible_in_frames_and_direct_video(self):
        from center_record import lyric_motion
        from renderer import parse_time
        p=self.project()
        rows=lyric_motion(p["lyrics"],2.1,parse_time)
        self.assertEqual(len(rows),2)
        self.assertTrue(0 < rows[0]["alpha"] < 1 and rows[0]["offset"] < 0)
        self.assertTrue(0 < rows[1]["alpha"] < 1 and rows[1]["offset"] > 0)
        self.assertEqual(len(lyric_motion(p["lyrics"],2.4,parse_time)),1)
        fast=[{"time":0,"text":"A"},{"time":.1,"text":"B"},{"time":.2,"text":"C"}]
        before=lyric_motion(fast,.099999,parse_time)[0]
        after=lyric_motion(fast,.100001,parse_time)[0]
        self.assertLess(abs(before["offset"]-after["offset"]),.01)
        self.assertTrue(any(row["line"]["text"]=="A" for row in lyric_motion(fast,.200001,parse_time)))
        renderer=FrameRenderer(p,8,False)
        before=renderer.render(2).convert("RGB").crop((400,820,1520,960))
        during=renderer.render(2.1).convert("RGB").crop((400,820,1520,960))
        self.assertIsNotNone(ImageChops.difference(before,during).getbbox())
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            ass=write_ass(p,8,Path(folder)/"lyrics.ass").read_text(encoding="utf-8")
            events=[line for line in ass.splitlines() if "0:00:02.10," in line]
            self.assertTrue(any("第一句" in line and r"\alpha&H" in line for line in events))
            self.assertTrue(any("第二句" in line and r"\alpha&H" in line for line in events))

    def project(self):
        image = Image.new("RGB",(300,300),"#d02c20")
        ImageDraw.Draw(image).rectangle((0,0,140,140),fill="#233d91")
        stream = io.BytesIO()
        image.save(stream,"PNG")
        return {"theme":"center-record","title":"雨停之后","artist":"夜航电台",
                "coverData":"data:image/png;base64,"+base64.b64encode(stream.getvalue()).decode(),
                "hydrogenBackgroundColors":["#421214","#34222d","#14283b"],
                "vinylSecondsPerTurn":40,"lyrics":[{"time":0,"text":"第一句"},{"time":2,"text":"第二句"}]}

    def test_cover_rotates_while_arm_remains_fixed_and_lyrics_change(self):
        renderer=FrameRenderer(self.project(),8,False)
        a,b=renderer.render(1).convert("RGB"),renderer.render(3).convert("RGB")
        self.assertIsNotNone(ImageChops.difference(a.crop((800,250,1120,570)),b.crop((800,250,1120,570))).getbbox())
        self.assertIsNone(ImageChops.difference(a.crop((930,20,1100,220)),b.crop((930,20,1100,220))).getbbox())
        self.assertIsNotNone(ImageChops.difference(a.crop((450,840,1470,950)),b.crop((450,840,1470,950))).getbbox())

    def test_direct_exports_use_centered_rotating_art_and_lyric(self):
        p=self.project()
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            path=Path(folder)
            job={"path":path,"source":path/"in.mp4","project":p,"duration":8,"use_video":True,
                 "placement":{"dx":0,"dy":0,"dw":643,"dh":643}}
            for command in (compose_command(job,"ffmpeg"),direct_video_command(job,"ffmpeg")):
                graph=" ".join(map(str,command))
                self.assertIn("rotate=2*PI*t/40",graph)
                self.assertIn("800:250",graph)
            ass=write_ass(p,8,path/"lyrics.ass").read_text(encoding="utf-8")
            self.assertIn("第一句",ass)
            self.assertIn("第二句",ass)
            self.assertNotIn("Consolas",ass)

    def test_direct_lyrics_with_milliseconds_do_not_skip_lines(self):
        p=self.project()
        p["lyrics"]=[{"time":"00:01.001","text":"甲"},{"time":"00:02.001","text":"乙"},
                     {"time":"00:03.001","text":"丙"}]
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            ass=write_ass(p,4,Path(folder)/"lyrics.ass").read_text(encoding="utf-8")
            for value in ("甲","乙","丙"):
                self.assertIn(value,ass)
            self.assertIn("0:00:01.01",ass)

    def test_transparent_cover_has_same_backing_in_frames_and_video(self):
        image=Image.new("RGBA",(32,32),(255,0,0,0))
        stream=io.BytesIO()
        image.save(stream,"PNG")
        p=self.project()
        p["coverData"]="data:image/png;base64,"+base64.b64encode(stream.getvalue()).decode()
        for external in (False,True):
            renderer=FrameRenderer(p,8,False,external_vinyl_art=external)
            self.assertEqual(renderer._vinyl_art.getpixel((160,160)),(23,38,49,255))
            if not external:
                self.assertEqual(renderer.render(.5).getpixel((960,410)),(23,38,49,255))

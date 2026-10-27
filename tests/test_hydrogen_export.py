import base64
import io
from pathlib import Path
import sys
import tempfile
import unittest

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from renderer import FrameRenderer
from direct_video import direct_video_command, write_ass
from server import compose_command


def cover(color):
    stream = io.BytesIO()
    Image.new('RGB', (64,64), color).save(stream,'PNG')
    return 'data:image/png;base64,' + base64.b64encode(stream.getvalue()).decode()


class HydrogenExportTests(unittest.TestCase):
    def test_header_frame_follows_title_and_centers_visible_glyphs(self):
        for title in ["那么骄傲","Arknights","长歌名测试"*20]:
            for appearance in ["light","dark"]:
                image=FrameRenderer({"theme":"hydrogen-player","hydrogenAppearance":appearance,
                                     "title":title},4,False).base
                crop=image.crop((390,20,770,68)).convert("RGB")
                if appearance == "light":
                    mask=crop.convert("L").point(lambda n:255 if n<100 else 0)
                else:
                    mask=crop.convert("L").point(lambda n:255 if n>180 else 0)
                bounds=mask.getbbox()
                left,right=bounds[0],bounds[2]-1
                glyphs=mask.crop((left+10,0,right-9,48)).getbbox()
                glyph_center_x=left+10+(glyphs[0]+glyphs[2]-1)/2
                self.assertLessEqual(abs(glyph_center_x-(left+right)/2),2)
                self.assertLessEqual(abs((glyphs[1]+glyphs[3]-1)/2-24),1)
                if title == "那么骄傲":
                    self.assertLess(right-left,140)

    def test_light_palette_compact_title_and_outline_controls(self):
        project={"theme":"hydrogen-player","hydrogenAppearance":"light","title":"SHORT SONG","artist":"主播",
                 "lyrics":[{"time":0,"text":"CURRENT"},{"time":2,"text":"NEXT"}]}
        renderer=FrameRenderer(project,4,False)
        frame=renderer.render(1)
        self.assertGreater(min(frame.getpixel((1800,800))[:3]),170)
        self.assertLess(max(frame.getpixel((48,92))[:3]),70)
        # Title has moved directly beneath the cover; the former filled arrow is now hollow.
        crop=frame.crop((95,585,450,625)).convert("L")
        self.assertLess(crop.getextrema()[0],70)
        self.assertGreater(min(frame.getpixel((178,825))[:3]),170)
        self.assertLess(frame.crop((148,823,154,828)).convert("L").getextrema()[0],100)
        # Playback indicators and idle lyric ink must also stay dark in ASS exports.
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            text=write_ass(project,4,Path(folder)/"lyrics.ass").read_text(encoding="utf-8")
            self.assertIn(r"\pos(79,725)",text)
            event=next(line for line in text.splitlines() if "NEXT" in line)
            self.assertIn(r"\c&H534830&",event)

    def test_two_line_lyric_and_accented_translation_fit_raised_face(self):
        from renderer import font, parse_time
        from hydrogen_theme import prepare_lyrics, lyric_layout, _lyric_ink
        lines = [{"time":0,"text":"长歌词"*30,"translation":"ÁÅÉŷg"}]
        prepared = prepare_lyrics(lines,parse_time,font)
        row = lyric_layout(prepared,.5,False)["rows"][0]
        self.assertEqual(len(row["main"]),2)
        ink = _lyric_ink(row,True,font)
        bottom = 10 - 16*row["scale"] + ink.getbbox()[3]
        self.assertLessEqual(bottom+2,row["height"]-10)

    def test_current_card_has_lifted_face_thin_side_and_shadow(self):
        renderer = FrameRenderer({"theme":"hydrogen-player","lyrics":[{"time":0,"text":"当前歌词突出"}]},3,False)
        frame = renderer.render(1)
        self.assertGreater(min(frame.getpixel((1800,299))[:3]),220)
        side = frame.getpixel((1800,377))[:3]
        self.assertTrue(all(120 < channel < 220 for channel in side))
        self.assertLess(sum(frame.getpixel((1700,388))[:3]),sum(renderer.base.getpixel((1700,388))[:3]))
        crop=frame.crop((590,304,1050,370)).convert("L")
        bounds=crop.point(lambda n:255 if n<80 else 0).getbbox()
        from renderer import font
        self.assertGreater(bounds[2]-bounds[0],font("sans_bold",28).getlength("当前歌词突出")*1.04)

    def test_60fps_focus_text_has_same_forward_scale(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            text=write_ass({"theme":"hydrogen-player","lyrics":[{"time":0,"text":"当前句"},{"time":2,"text":"下一句"}]},
                           3,Path(folder)/"lyrics.ass").read_text(encoding="utf-8")
            events=[line for line in text.splitlines() if "0:00:00.30," in line]
            self.assertTrue(any("当前句" in line and r"\fscx108.00" in line and r"\fscy108.00" in line for line in events))
            self.assertTrue(any("下一句" in line and r"\fscx108.00" not in line for line in events))

    def test_previous_white_bar_retracts_when_next_line_starts(self):
        renderer = FrameRenderer({"theme":"hydrogen-player","lyricDisplay":"timeline","lyrics":[
            {"time":0,"text":"上一句"},{"time":2,"text":"下一句"}]},4,False)
        self.assertGreater(min(renderer.render(2).getpixel((1800,217))[:3]),220)
        partial = renderer.render(2.075)
        self.assertGreater(min(partial.getpixel((600,217))[:3]),220)
        self.assertLess(max(partial.getpixel((1800,217))[:3]),150)
        self.assertLess(max(renderer.render(2.4).getpixel((600,217))[:3]),150)

    def test_only_current_lyric_is_sharp_in_rendered_pixels_and_ass(self):
        project = {"theme":"hydrogen-player","lyricDisplay":"timeline","lyrics":[
            {"time":0,"text":"清晰的歌词测试","translation":"CURRENT"},
            {"time":2,"text":"清晰的歌词测试","translation":"NEXT"}]}
        frame = FrameRenderer(project,4,False).render(1).convert("L")
        def edges(box):
            crop = frame.crop(box)
            diff = ImageChops.difference(crop.crop((1,0,crop.width,crop.height)),
                                         crop.crop((0,0,crop.width-1,crop.height)))
            return sum(i*n for i,n in enumerate(diff.histogram()))
        self.assertGreater(edges((600,312,950,345)), edges((600,400,950,433))*1.8)
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            text = write_ass(project,4,Path(folder)/"lyrics.ass").read_text(encoding="utf-8")
            events = [line for line in text.splitlines() if "0:00:00.30," in line]
            self.assertTrue(any("NEXT" in line and r"\blur2.00" in line for line in events))
            self.assertTrue(any("CURRENT" in line and r"\blur" not in line for line in events))

    def test_active_background_wipes_left_to_right_then_resets(self):
        renderer = FrameRenderer({"theme":"hydrogen-player","lyricDisplay":"timeline",
                                  "lyrics":[{"time":1,"text":"第一句"},{"time":2,"text":"第二句"}]},4,False)
        partial = renderer.render(1.075)
        self.assertGreater(min(partial.getpixel((600,305))[:3]),220)
        self.assertLess(max(partial.getpixel((1800,305))[:3]),150)
        self.assertGreater(min(renderer.render(1.4).getpixel((1800,305))[:3]),220)
        self.assertLess(max(renderer.render(2).getpixel((600,305))[:3]),150)

    def test_60fps_wipe_animates_first_line_even_in_timeline_mode(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            path = Path(folder)/"lyrics.ass"
            text = write_ass({"theme":"hydrogen-player","lyricDisplay":"timeline","lyrics":[
                {"time":1,"text":"第一句"}]},2,path).read_text(encoding="utf-8")
            self.assertIn("0:00:01.02",text)
            partial = [line for line in text.splitlines() if "0:00:01.02," in line and "m 0 0 l " in line and "574," in line]
            self.assertTrue(partial)
            self.assertTrue(any("l 1294 " not in line for line in partial))

    def test_transparent_cover_uses_same_solid_backing_as_preview(self):
        stream = io.BytesIO()
        Image.new("RGBA", (32,32), (255,0,0,0)).save(stream,"PNG")
        project = {"theme":"hydrogen-player","coverData":"data:image/png;base64,"+
                   base64.b64encode(stream.getvalue()).decode()}
        image = FrameRenderer(project,4,False).base
        self.assertEqual(image.getpixel((290,340))[:3],(23,38,49))

    def test_cover_colors_drive_background_and_video_hole_uses_new_frame(self):
        warm = FrameRenderer({'theme':'hydrogen-player','coverData':cover('#dc5a1e')}, 4, False).base
        cool = FrameRenderer({'theme':'hydrogen-player','coverData':cover('#1446dc')}, 4, False).base
        self.assertNotEqual(warm.getpixel((1800,800)), cool.getpixel((1800,800)))
        video = FrameRenderer({'theme':'hydrogen-player'},4,True).base
        self.assertEqual(video.getpixel((90,150))[3],0)
        self.assertEqual(video.getpixel((600,510))[3],255)

    def test_header_uses_artist_and_lyrics_wait_for_first_timestamp(self):
        project = {'theme':'hydrogen-player','artist':'夜航电台','lyrics':[{'time':2,'text':'第一句'}]}
        renderer = FrameRenderer(project,4,False)
        other = FrameRenderer({**project,'artist':'另外一位主播'},4,False)
        self.assertIsNotNone(ImageChops.difference(renderer.base.convert('RGB'),other.base.convert('RGB')).crop((40,20,380,80)).getbbox())
        early, active = renderer.render(1),renderer.render(2.4)
        self.assertLess(max(early.getpixel((1800,310))[:3]),150)
        self.assertGreater(min(active.getpixel((1800,310))[:3]),220)

    def test_both_video_modes_place_scaled_art_at_same_location(self):
        job = {'path':ROOT,'source':ROOT/'dummy.mp4','project':{'theme':'hydrogen-player'},
               'duration':4,'use_video':True,'placement':{'dx':-100,'dy':-40,'dw':843,'dh':843}}
        for command in [direct_video_command(job,'ffmpeg'),compose_command(job,'ffmpeg')]:
            graph = command[command.index('-filter_complex')+1]
            self.assertIn('scale=420:420',graph)
            self.assertIn('78:130',graph)
            self.assertIn('crop=643:643:100:40',graph)

    def test_60fps_lyrics_include_white_strip_and_transition_samples(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            path = Path(folder)/'lyrics.ass'
            project = {'theme':'hydrogen-player','lyricDisplay':'scroll','lyrics':[
                {'time':1,'text':'第一句','translation':'FIRST'}, {'time':2,'text':'第二句'}]}
            text = write_ass(project,3,path).read_text(encoding='utf-8')
            self.assertIn('第一句',text)
            self.assertIn('&HF3F1EF&',text)
            self.assertIn('m 0 0 l 1294',text)
            self.assertIn('0:00:02.02',text)


if __name__ == '__main__': unittest.main()

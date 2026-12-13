import base64
import io
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from PIL import Image
from layout_fast_export import build_fast_assets, build_fast_command


def raster(size):
    data = io.BytesIO()
    Image.new("RGBA", size, (127, 20, 80, 185)).save(data, format='PNG')
    return "data:image/png;base64," + base64.b64encode(data.getvalue()).decode()


class LiubaiTests(unittest.TestCase):
    def make_job(self, path, video):
        layout = {"cover":{"x":-5,"scale":1.5},"lyrics":{"x":25,"scale":1.25}}
        project = {"theme":"liubai","layouts":{"liubai":layout}, "liubaiRender":{
            "artwork":raster((100,100)), "background":raster((1920,1080)),
            "bounds":{"cover":{"x":30,"y":20,"width":100,"height":100},
                      "lyrics":{"x":400,"y":300,"width":1000,"height":420}},
            "align":"left","ink":"#ffffff","rows":[{
                "sub":"翻译","subSize":24,"px":60,"height":100,
                "rows":[{"text":"早安","w":120,"offset":0}],
                "events":[[0,25,5400,1000,255,0,55,82]]}]}}
        return {"path":path,"duration":1,"project":project,"use_video":video,
                "placement":{"dx":0,"dy":0,"dw":643,"dh":643},"source":path/"source.media"}

    def test_sweep_and_transform(self):
        with TemporaryDirectory() as temp:
            job=self.make_job(Path(temp),False)
            assets=build_fast_assets(job)
            self.assertFalse(assets["dynamic_cover"])
            events=(job["path"]/"layout-lyrics.ass").read_text(encoding="utf-8-sig")
            for value in ("早安","翻译",r"\clip(",r"\pos(425.0,",r"\fscx125.00"):
                self.assertIn(value,events)
            with Image.open(job["path"]/"layout-layer-cover.png") as layer:
                self.assertEqual(layer.getbbox(),(25,20,175,170))

    def test_video_mask_and_hidden_lyrics(self):
        with TemporaryDirectory() as temp:
            path=Path(temp)
            job=self.make_job(path,True)
            job["project"]["layouts"]["liubai"]["lyrics"]["visible"]=False
            assets=build_fast_assets(job)
            with Image.open(path/"layout-cover-mask.png") as mask:
                self.assertEqual(mask.getpixel((20,15)),185)
            command=build_fast_command(job,"ffmpeg",60,assets)
            graph=command[command.index("-filter_complex")+1]
            self.assertIn("alphamerge",graph)
            self.assertNotIn("ass=",graph)
            self.assertFalse((path/"layout-lyrics.ass").exists())


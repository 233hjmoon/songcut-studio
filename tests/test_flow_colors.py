import base64
import io
import unittest
from pathlib import Path
from PIL import Image
from renderer import FrameRenderer
from direct_video import direct_video_command
from server import compose_command


def cover(color):
    stream=io.BytesIO()
    Image.new("RGB",(64,64),color).save(stream,"PNG")
    return "data:image/png;base64,"+base64.b64encode(stream.getvalue()).decode()


class FlowColorsTests(unittest.TestCase):
    def test_transparent_cover_keeps_preview_backing(self):
        stream=io.BytesIO()
        Image.new("RGBA",(32,32),(255,0,0,0)).save(stream,"PNG")
        p={"theme":"flow-player","coverData":"data:image/png;base64,"+base64.b64encode(stream.getvalue()).decode(),
           "hydrogenBackgroundColors":["#4a1516","#51221e","#392321"]}
        self.assertEqual(FrameRenderer(p,3,False).base.getpixel((374,406)),(23,38,49,255))

    def test_cover_colors_change_ambient_gradient(self):
        red={"theme":"flow-player","coverData":cover("#d42e1c"),
             "hydrogenBackgroundColors":["#4a1516","#51221e","#392321"]}
        blue={"theme":"flow-player","coverData":cover("#183bd4"),
              "hydrogenBackgroundColors":["#101c49","#1b2550","#262d52"]}
        warm=FrameRenderer(red,3,False).base.getpixel((1700,150))
        cool=FrameRenderer(blue,3,False).base.getpixel((1700,150))
        self.assertGreater(warm[0],warm[2])
        self.assertGreater(cool[2],cool[0])

    def test_video_overlay_and_graph_do_not_reapply_fixed_pink(self):
        red={"theme":"flow-player","hydrogenBackgroundColors":["#4a1516","#51221e","#392321"]}
        blue={"theme":"flow-player","hydrogenBackgroundColors":["#101c49","#1b2550","#262d52"]}
        warm=FrameRenderer(red,3,True).base.getpixel((1700,150))
        cool=FrameRenderer(blue,3,True).base.getpixel((1700,150))
        self.assertGreater(warm[0],warm[2])
        self.assertGreater(cool[2],cool[0])
        job={"path":Path("."),"source":Path("input.mp4"),"duration":3,"project":blue,"use_video":True,
             "placement":{"dx":0,"dy":0,"dw":643,"dh":643}}
        for command in (compose_command(job,"ffmpeg"),direct_video_command(job,"ffmpeg")):
            self.assertNotIn("0x392a3a"," ".join(map(str,command)))

import unittest
from pathlib import Path
from layout_fast_export import build_fast_command
class BackgroundBlurTests(unittest.TestCase):
 def command(self,blur):
  project={'theme':'flow-player','flowBackgroundBlur':blur}
  job={'path':Path('job'),'source':Path('audio.wav'),'background':Path('background.mp4'),'project':project,'duration':3,'use_video':False}
  return build_fast_command(job,'ffmpeg',30,{'layers':{},'dynamic_cover':False,'layout':{},'bounds':{}})
 def test_zero_keeps_background_sharp(self):
  cmd=self.command(0);self.assertNotIn('gblur=',cmd[cmd.index('-filter_complex')+1])
 def test_nonzero_blurs_only_background(self):
  cmd=self.command(12);graph=cmd[cmd.index('-filter_complex')+1];self.assertIn('gblur=sigma=12',graph);self.assertIn('1:a:0?',cmd)
if __name__=='__main__': unittest.main()

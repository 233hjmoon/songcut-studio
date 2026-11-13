import unittest
from pathlib import Path
from layout_fast_export import build_fast_command
class BackgroundExportTests(unittest.TestCase):
 def test_vinyl_background_is_looped(self):
  job={'path':Path('job'),'source':Path('song.wav'),'background':Path('bg.gif'),'project':{'theme':'vinyl-player'},'duration':3,'use_video':False}
  assets={'layers':{},'dynamic_cover':False,'layout':{},'bounds':{}}
  cmd=build_fast_command(job,'ffmpeg',30,assets)
  graph=cmd[cmd.index('-filter_complex')+1]
  self.assertIn('crop=1920:1080',graph)
  self.assertIn('-stream_loop',cmd)
 def test_dynamic_background_is_looped_and_not_mixed_with_audio(self):
  job={'path':Path('job'),'source':Path('source.mp4'),'background':Path('background.gif'),'project':{'theme':'flow-player'},'duration':3,'use_video':False}
  assets={'layers':{},'dynamic_cover':False,'layout':{},'bounds':{}}
  cmd=build_fast_command(job,'ffmpeg',30,assets)
  self.assertIn('-stream_loop',cmd)
  graph=cmd[cmd.index('-filter_complex')+1]
  self.assertIn('crop=1920:1080',graph)
  self.assertIn('1:a:0?',cmd)
if __name__=='__main__': unittest.main()

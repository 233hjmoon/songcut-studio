import unittest
from auto_lyrics import timeline, sample_rectangle
class AutoLyricTests(unittest.TestCase):
 def test_bright_dark_and_hysteresis(self):
  values=timeline([220,128,128,20],5)
  self.assertEqual(values[0],1)
  self.assertEqual(values[1],1)
  self.assertLess(values[-1],1)
  self.assertGreater(values[-1],0)
 def test_group_rectangle_follows_each_layout_transform(self):
  project={'theme':'flow-player','layouts':{'flow-player':{'info':{'x':120,'y':30,'scale':1}}}}
  info=sample_rectangle(project,'info'); lyrics=sample_rectangle(project,'lyrics')
  self.assertGreater(info[0],15)
  self.assertGreater(info[1],100)
  self.assertGreater(lyrics[0],100)
  self.assertNotEqual(info,lyrics)
 def test_vinyl_uses_its_own_lyrics_area(self):
  flow=sample_rectangle({'theme':'flow-player'},'lyrics')
  vinyl=sample_rectangle({'theme':'vinyl-player'},'lyrics')
  self.assertGreater(vinyl[0],flow[0])
  self.assertNotEqual(vinyl,flow)
 def test_empty(self):
  self.assertEqual(timeline([],5),[])
if __name__=='__main__': unittest.main()

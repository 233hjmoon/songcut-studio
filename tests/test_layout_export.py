import base64, io, unittest, copy
from PIL import Image
from layout_render import LayoutRenderer, has_custom_layout, normalize_layout, transform_layer

class VinylArmTests(unittest.TestCase):
    def test_legacy_cover_transform_migrates_to_arm(self):
        p={'theme':'vinyl-player','layouts':{'vinyl-player':{'cover':{'x':100,'y':-30,'scale':1.5,'visible':False}}}}
        layout=normalize_layout(p)
        self.assertEqual(layout['arm'],{'x':175,'y':-30.5,'scale':1.5,'visible':False})

    def test_arm_and_record_are_separate_render_layers(self):
        p={'theme':'vinyl-player','lyrics':[],'layouts':{'vinyl-player':{'cover':{'visible':False},'arm':{'visible':True}}}}
        frame=LayoutRenderer(p,3,False)
        self.assertTrue(frame._paint_vinyl_arm().getchannel('A').getbbox())
        self.assertTrue(frame.layout['arm']['visible'])
        self.assertFalse(frame.layout['cover']['visible'])


def art(color):
    s=io.BytesIO(); Image.new('RGB',(64,64),color).save(s,'PNG')
    return 'data:image/png;base64,'+base64.b64encode(s.getvalue()).decode()

class LayoutExportTests(unittest.TestCase):
    def test_defaults_and_bad_values(self):
        p={'theme':'flow-player','layouts':{'flow-player':{'cover':{'scale':float('inf'),'x':float('nan')}}}}
        self.assertFalse(has_custom_layout(p))
        p['layouts']['flow-player']['cover']={'visible':False}
        self.assertTrue(has_custom_layout(p))
        self.assertFalse(normalize_layout(p)['cover']['visible'])

    def test_transparent_layer_transform_preserves_background(self):
        image=Image.new('RGBA',(1920,1080)); image.putpixel((100,100),(255,0,0,255))
        moved=transform_layer(image,{'x':100,'y':100},{'x':50,'y':20,'scale':2,'visible':True})
        self.assertEqual(moved.getpixel((10,10)),(0,0,0,0))
        self.assertGreater(moved.getpixel((150,120))[3],0)
        self.assertEqual(moved.getpixel((100,100))[3],0)

    def test_hide_and_move_cover_all_themes(self):
        for theme in ('flow-player','vinyl-player','hydrogen-player'):
            with self.subTest(theme=theme):
                p={'theme':theme,'coverData':art('#ff0000'),'lyrics':[],'layouts':{theme:{'cover':{'visible':False}}}}
                r=LayoutRenderer(p,2,False)
                hidden=r.render(.4)
                p['layouts'][theme]['cover']={'x':100,'y':20,'scale':.7,'visible':True}
                moved=LayoutRenderer(p,2,False).render(.4)
                self.assertNotEqual(hidden.tobytes(),moved.tobytes())
                self.assertEqual(hidden.getpixel((1900,50)),moved.getpixel((1900,50)))

    def test_video_changes_and_flow_background_survives_hidden_cover(self):
        p={'theme':'flow-player','layouts':{'flow-player':{'cover':{'visible':False}}},'lyrics':[]}
        r=LayoutRenderer(p,2,True)
        a=r.render(.3,Image.new('RGB',(320,180),'red'))
        b=r.render(.4,Image.new('RGB',(320,180),'blue'))
        self.assertNotEqual(a.getpixel((1800,50)),b.getpixel((1800,50)))

if __name__=='__main__':unittest.main()

class LayoutVideoIntegrationTests(unittest.TestCase):
    def test_real_videos_three_themes_at_30_and_60_fps(self):
        import subprocess, tempfile, threading, json
        from pathlib import Path
        from server import render_job, render_direct_video_job
        ff=Path(__file__).resolve().parents[1]/'runtime/ffmpeg/ffmpeg.exe'
        if not ff.is_file():self.skipTest('Bundled FFmpeg unavailable')
        with tempfile.TemporaryDirectory(prefix='layout-export-qa-',dir=Path(__file__).resolve().parents[1]) as temporary:
            root=Path(temporary);source=root/'fixture.mp4'
            subprocess.run([str(ff),'-v','error','-y','-f','lavfi','-i','testsrc2=size=320x180:rate=30:duration=0.4',
                            '-f','lavfi','-i','sine=frequency=440:duration=0.6','-c:v','libx264','-c:a','aac',str(source)],check=True)
            for theme in ('flow-player','vinyl-player','hydrogen-player'):
                for fps in (30,60):
                    with self.subTest(theme=theme,fps=fps):
                        path=root/(theme+str(fps));path.mkdir();media=path/'source.media';media.write_bytes(source.read_bytes())
                        project={'theme':theme,'visualSource':'video','lyrics':[{'time':'0','text':'测试歌词'}],
                                 'layouts':{theme:{'cover':{'x':70,'y':15,'scale':.75},'controls':{'visible':False}}}}
                        job={'path':path,'source':media,'duration':.6,'project':project,'use_video':True,
                             'lock':threading.Lock(),'state':'drawing','progress':0,'process':None,
                             'placement':{'dx':-250,'dy':0,'dw':1143,'dh':643}}
                        (render_job if fps==30 else render_direct_video_job)(job,str(ff))
                        self.assertEqual(job['state'],'done',job.get('error'))
                        result=subprocess.run([str(ff.with_name('ffprobe.exe')),'-v','error','-show_streams','-of','json',str(path/'output.mp4')],capture_output=True,text=True,check=True)
                        streams=json.loads(result.stdout)['streams'];video=next(s for s in streams if s['codec_type']=='video')
                        self.assertEqual(video['r_frame_rate'],str(fps)+'/1')
                        self.assertEqual(int(video['nb_frames']),round(.6*fps))
                        self.assertTrue(any(s['codec_type']=='audio' for s in streams))
                        self.assertEqual({f.name for f in path.iterdir()},{'output.mp4'})


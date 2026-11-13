import tempfile,unittest,base64,io,subprocess,threading,shutil
from pathlib import Path
from unittest.mock import patch
from PIL import Image,ImageChops,ImageStat
from layout_fast_export import build_fast_assets,build_fast_command

class LayoutFastTests(unittest.TestCase):
    def test_generates_non_raw_video_graph_for_three_themes(self):
        for theme in ('flow-player','vinyl-player','hydrogen-player'):
            with self.subTest(theme=theme), tempfile.TemporaryDirectory(dir=Path.cwd()) as td:
                path=Path(td)
                project={'theme':theme,'lyrics':[{'time':'00:00.10','text':'歌词'}],
                         'layouts':{theme:{'cover':{'x':60,'scale':.8},'lyrics':{'y':50},'progress':{'visible':False}}}}
                job={'path':path,'source':path/'source.media','duration':1,'use_video':True,'project':project,
                     'placement':{'dx':0,'dy':0,'dw':643,'dh':643}}
                assets=build_fast_assets(job)
                command=build_fast_command(job,'ffmpeg',60,assets)
                graph=command[command.index('-filter_complex')+1]
                self.assertIn('ass=',graph)
                self.assertNotIn('rawvideo',command)
                self.assertTrue((path/'layout-lyrics.ass').is_file())
                self.assertTrue((path/'layout-background.png').is_file())

    def test_transparent_vinyl_cover_keeps_preview_backing(self):
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as td:
            path=Path(td);data=io.BytesIO();Image.new('RGBA',(10,10),(0,0,0,0)).save(data,'PNG')
            project={'theme':'vinyl-player','lyrics':[], 'coverData':'data:image/png;base64,'+base64.b64encode(data.getvalue()).decode(),
                     'layouts':{'vinyl-player':{'cover':{'x':15}}}}
            job={'path':path,'source':path/'source.media','duration':1,'use_video':False,'project':project}
            build_fast_assets(job)
            with Image.open(path/'layout-cover-source.png') as image:self.assertEqual(image.getpixel((150,150)),(23,38,49))

    def test_real_video_keeps_arm_visibility_without_python_frame_rendering(self):
        from server import render_job,render_direct_video_job
        ff=Path(__file__).resolve().parents[1]/'runtime/ffmpeg/ffmpeg.exe'
        if not ff.is_file():self.skipTest('Bundled FFmpeg unavailable')
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as td:
            root=Path(td);source=root/'source.mp4'
            subprocess.run([str(ff),'-v','error','-y','-f','lavfi','-i','testsrc2=size=320x180:rate=30:duration=0.3',
                            '-f','lavfi','-i','sine=frequency=440:duration=0.3','-c:v','libx264','-c:a','aac',str(source)],check=True)
            for fps in (30,60):
                frames=[]
                for visible in (True,False):
                    path=root/f'{fps}-{visible}';path.mkdir();media=path/'source.media';shutil.copyfile(source,media)
                    project={'theme':'vinyl-player','visualSource':'video','lyrics':[],
                             'layouts':{'vinyl-player':{'cover':{'x':20},'arm':{'visible':visible}}}}
                    job={'path':path,'source':media,'duration':.2,'times':[0,.1],'use_video':True,'project':project,
                         'placement':{'dx':-250,'dy':0,'dw':1143,'dh':643},
                         'lock':threading.Lock(),'state':'drawing','progress':0,'process':None}
                    with patch('layout_render.LayoutRenderer.render',side_effect=AssertionError('unexpected frame rendering')):
                        (render_job if fps==30 else render_direct_video_job)(job,str(ff))
                    self.assertEqual(job['state'],'done',job.get('error'))
                    self.assertEqual({x.name for x in path.iterdir()},{'output.mp4'})
                    result=subprocess.run([str(ff),'-v','error','-i',str(path/'output.mp4'),'-frames:v','1',
                                           '-f','image2pipe','-vcodec','png','pipe:1'],capture_output=True,check=True)
                    frames.append(Image.open(io.BytesIO(result.stdout)).convert('RGB'))
                difference=ImageChops.difference(frames[0],frames[1]).crop((410,150,790,355))
                self.assertGreater(max(ImageStat.Stat(difference).mean),1.0)


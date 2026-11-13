import unittest
import io, tempfile, subprocess, shutil, threading
import math,struct
from pathlib import Path
from PIL import Image
from pendant_export import active_pendants, add_inputs, apply_layer


class PendantExportTests(unittest.TestCase):
    def test_short_compositions_finish_reliably_with_pendant_layers(self):
        from layout_fast_export import build_fast_assets,build_fast_command
        ffmpeg=shutil.which('ffmpeg')
        if not ffmpeg:self.skipTest('FFmpeg unavailable')
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            path=Path(directory);source=path/'source.media';image=path/'pendant-0.media'
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','sine=duration=0.4',
                            '-c:a','pcm_s16le','-f','wav',str(source)],check=True)
            Image.new('RGBA',(20,20),(255,0,0,255)).save(image,format='PNG')
            item={'id':'p','mime':'image/png','layer':'info','width':100,'height':100,'x':1000,'y':500,
                  'angle':0,'start':0,'end':None,'visible':True,'muted':True}
            project={'theme':'flow-player','lyrics':[],'pendants':{'flow-player':[item]}}
            job={'path':path,'source':source,'duration':.3,'times':[0,.1],'use_video':False,'project':project,
                 'pendant_sources':{'p':image},'lock':threading.Lock(),'state':'drawing','progress':0,'process':None}
            assets=build_fast_assets(job)
            for enabled in (False,True):
                item['squash']=enabled
                command=build_fast_command(job,ffmpeg,30,assets)
                for _ in range(2):
                    result=subprocess.run(command,cwd=path,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=20)
                    self.assertEqual(result.returncode,0,result.stdout.decode('utf-8','replace')[-1000:])

    def test_squash_animation_is_rendered_and_bottom_stays_fixed(self):
        from server import render_job
        ffmpeg=shutil.which('ffmpeg')
        if not ffmpeg:self.skipTest('FFmpeg unavailable')
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            path=Path(directory);source=path/'source.media';image=path/'pendant-0.media'
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','sine=duration=1',
                            '-c:a','pcm_s16le','-f','wav',str(source)],check=True)
            Image.new('RGBA',(20,20),(255,0,0,255)).save(image,format='PNG')
            item={'id':'squash','mime':'image/png','layer':'top','width':200,'height':200,'x':1300,'y':600,
                  'angle':0,'start':0,'end':None,'visible':True,'muted':True,'squash':True}
            project={'theme':'flow-player','lyrics':[],'pendants':{'flow-player':[item]}}
            job={'path':path,'source':source,'duration':.8,'times':[0,.1],'use_video':False,'project':project,
                 'pendant_sources':{'squash':image},'lock':threading.Lock(),'state':'drawing','progress':0,'process':None}
            render_job(job,ffmpeg);self.assertEqual(job['state'],'done',job.get('error'))
            def frame(t):
                result=subprocess.run([ffmpeg,'-v','error','-ss',str(t),'-i',str(path/'output.mp4'),'-frames:v','1',
                                       '-f','image2pipe','-vcodec','png','pipe:1'],capture_output=True,check=True)
                return Image.open(io.BytesIO(result.stdout)).convert('RGB')
            normal,middle,squashed,restored=frame(.01),frame(.125),frame(.25),frame(.52)
            def red(image,xy):r,g,b=image.getpixel(xy);return r>180 and g<80 and b<80
            self.assertTrue(red(normal,(1300,520)))
            self.assertFalse(red(middle,(1300,520)))
            self.assertTrue(red(middle,(1300,550)))
            self.assertFalse(red(normal,(1195,650)))
            self.assertTrue(red(middle,(1195,650)))
            self.assertFalse(red(squashed,(1300,550)))
            self.assertFalse(red(squashed,(1300,520)))
            self.assertTrue(red(squashed,(1185,650)))
            self.assertTrue(red(squashed,(1300,690)))
            self.assertTrue(red(restored,(1300,520)))

    def test_rotated_squash_is_rendered_in_60fps_video(self):
        from server import render_direct_video_job
        ffmpeg=shutil.which('ffmpeg')
        if not ffmpeg:self.skipTest('FFmpeg unavailable')
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            path=Path(directory);source=path/'source.media';image=path/'pendant-0.media'
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','color=c=blue:s=160x90:r=30:d=1',
                            '-f','lavfi','-i','sine=duration=1','-c:v','libx264','-c:a','aac','-f','mp4',str(source)],check=True)
            Image.new('RGBA',(20,20),(255,0,0,255)).save(image,format='PNG')
            item={'id':'squash','mime':'image/png','layer':'top','width':200,'height':200,'x':1300,'y':600,
                  'angle':90,'start':0,'end':None,'visible':True,'muted':True,'squash':True}
            project={'theme':'flow-player','visualSource':'video','lyrics':[],'pendants':{'flow-player':[item]}}
            job={'path':path,'source':source,'duration':.8,'use_video':True,'project':project,
                 'placement':{'dx':0,'dy':0,'dw':1143,'dh':643},'pendant_sources':{'squash':image},
                 'lock':threading.Lock(),'state':'drawing','progress':0,'process':None}
            render_direct_video_job(job,ffmpeg);self.assertEqual(job['state'],'done',job.get('error'))
            def frame(t):
                result=subprocess.run([ffmpeg,'-v','error','-ss',str(t),'-i',str(path/'output.mp4'),'-frames:v','1',
                                       '-f','image2pipe','-vcodec','png','pipe:1'],capture_output=True,check=True)
                return Image.open(io.BytesIO(result.stdout)).convert('RGB')
            normal,squashed=frame(.01),frame(.25)
            def red(image,xy):r,g,b=image.getpixel(xy);return r>180 and g<80 and b<80
            self.assertTrue(red(normal,(1380,600)))
            self.assertFalse(red(squashed,(1380,600)))
            self.assertTrue(red(squashed,(1260,490)))
            self.assertTrue(red(squashed,(1210,600)))

    def test_animated_gif_and_transparent_video_can_squash(self):
        from server import render_job
        ffmpeg=shutil.which('ffmpeg')
        if not ffmpeg:self.skipTest('FFmpeg unavailable')
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            root=Path(directory);png=root/'sticker.png';gif=root/'sticker.gif';webm=root/'sticker.webm';audio=root/'song.wav'
            Image.new('RGBA',(20,20),(255,0,0,255)).save(png)
            Image.new('RGB',(20,20),'red').save(gif,save_all=True,append_images=[Image.new('RGB',(20,20),'red')],duration=300,loop=0)
            subprocess.run([ffmpeg,'-v','error','-y','-loop','1','-framerate','10','-i',str(png),'-t','0.4',
                            '-c:v','libvpx-vp9','-pix_fmt','yuva420p',str(webm)],check=True)
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','sine=duration=0.6',str(audio)],check=True)
            for kind,original in [('image/gif',gif),('video/webm',webm)]:
                with self.subTest(kind=kind):
                    path=root/('gif' if kind=='image/gif' else 'webm');path.mkdir();source=path/'source.media';media=path/'pendant-0.media'
                    shutil.copyfile(audio,source);shutil.copyfile(original,media)
                    item={'id':'p','mime':kind,'layer':'top','width':200,'height':200,'x':1300,'y':600,
                          'angle':0,'start':0,'end':None,'visible':True,'muted':True,'squash':True}
                    project={'theme':'flow-player','lyrics':[],'pendants':{'flow-player':[item]}}
                    job={'path':path,'source':source,'duration':.5,'times':[0,.1],'use_video':False,'project':project,
                         'pendant_sources':{'p':media},'lock':threading.Lock(),'state':'drawing','progress':0,'process':None}
                    render_job(job,ffmpeg);self.assertEqual(job['state'],'done',job.get('error'))
                    result=subprocess.run([ffmpeg,'-v','error','-ss','0.25','-i',str(path/'output.mp4'),'-frames:v','1',
                                           '-f','image2pipe','-vcodec','png','pipe:1'],capture_output=True,check=True)
                    frame=Image.open(io.BytesIO(result.stdout)).convert('RGB')
                    r,g,b=frame.getpixel((1185,650));self.assertGreater(r,180);self.assertLess(g,80)
                    r,g,b=frame.getpixel((1300,520));self.assertFalse(r>180 and g<80 and b<80)

    def test_layers_remain_ordered_and_hidden_items_are_skipped(self):
        project={'theme':'flow-player','pendants':{'flow-player':[
            {'id':'a','layer':'cover','visible':True},
            {'id':'b','layer':'top','visible':False},
            {'id':'c','layer':'cover','visible':True}]}}
        self.assertEqual([p['id'] for p in active_pendants(project)],['a','c'])

    def test_video_overlay_preserves_alpha_rotation_and_time(self):
        item={'id':'one','layer':'cover','width':120,'height':80,'x':90,'y':130,'angle':45,'start':1.5,'end':3}
        graph=[]
        current=apply_layer(graph,'base',[item],{'one':2},'cover',30)
        joined=';'.join(graph)
        self.assertIn('format=rgba',joined)
        self.assertIn('rotate=',joined)
        self.assertIn('gte(t,1.5)*lt(t,3)',joined)
        self.assertIn('90-overlay_w/2',joined)
        self.assertEqual(current,'pendant_out_0')

    def test_input_streams_loop_with_media_specific_flags(self):
        cmd=[]
        items=[{'id':'a','mime':'image/png'},{'id':'b','mime':'image/gif'},{'id':'c','mime':'video/mp4'}]
        inputs,index=add_inputs(cmd,items,{'a':'a.png','b':'b.gif','c':'c.mp4'},2,30)
        self.assertEqual(inputs,{'a':2,'b':3,'c':4})
        self.assertEqual(index,5)
        self.assertIn('-ignore_loop',cmd)
        self.assertIn('-stream_loop',cmd)

    def test_real_export_places_image_between_cover_and_info(self):
        from server import render_job
        ffmpeg=shutil.which('ffmpeg')
        if not ffmpeg:self.skipTest('FFmpeg unavailable')
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            path=Path(directory); source=path/'source.media'; image=path/'pendant-0.media'
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','sine=frequency=440:duration=0.4',
                            '-c:a','pcm_s16le','-f','wav',str(source)],check=True)
            Image.new('RGBA',(20,20),(255,0,0,255)).save(image,format='PNG')
            item={'id':'test','mime':'image/png','layer':'info','width':100,'height':100,
                  'x':1000,'y':500,'angle':0,'start':0,'end':None,'visible':True,'muted':True}
            project={'theme':'flow-player','lyrics':[],'pendants':{'flow-player':[item]}}
            job={'path':path,'source':source,'duration':.3,'times':[0,.1],'use_video':False,'project':project,
                 'pendant_sources':{'test':image},'lock':threading.Lock(),'state':'drawing','progress':0,'process':None}
            render_job(job,ffmpeg)
            self.assertEqual(job['state'],'done',job.get('error'))
            result=subprocess.run([ffmpeg,'-v','error','-i',str(path/'output.mp4'),'-frames:v','1','-f','image2pipe','-vcodec','png','pipe:1'],capture_output=True,check=True)
            rgb=Image.open(io.BytesIO(result.stdout)).convert('RGB').getpixel((1000,500))
            self.assertGreater(rgb[0],200);self.assertLess(rgb[1],40)

    def test_all_themes_export_timed_pendant_with_audio(self):
        from server import render_job,render_direct_video_job
        ffmpeg=shutil.which('ffmpeg')
        if not ffmpeg:self.skipTest('FFmpeg unavailable')
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            root=Path(directory);video=root/'input.mp4';audio=root/'song.wav';sticker=root/'sticker.png'
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','color=c=blue:s=160x90:r=30:d=0.3',
                            '-f','lavfi','-i','sine=frequency=440:duration=0.3','-c:v','libx264','-c:a','aac','-shortest',str(video)],check=True)
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','sine=frequency=440:duration=0.3',str(audio)],check=True)
            Image.new('RGBA',(20,20),(255,0,0,255)).save(sticker)
            for theme in ('flow-player','vinyl-player','hydrogen-player','center-record'):
                for fps in (30,60):
                    with self.subTest(theme=theme,fps=fps):
                        path=root/f'{theme}-{fps}';path.mkdir();source=path/'source.media';shutil.copyfile(video if fps==60 else audio,source)
                        img=path/'pendant-0.media';shutil.copyfile(sticker,img)
                        item={'id':'test','mime':'image/png','layer':'info','width':100,'height':100,'x':1300,'y':600,
                              'angle':0,'start':0,'end':None,'visible':True,'muted':True}
                        project={'theme':theme,'visualSource':'video','lyrics':[],'pendants':{theme:[item]}}
                        job={'path':path,'source':source,'duration':.2,'times':[0,.1],'use_video':fps==60,'project':project,
                             'placement':{'dx':0,'dy':0,'dw':1143,'dh':643},'pendant_sources':{'test':img},
                             'lock':threading.Lock(),'state':'drawing','progress':0,'process':None}
                        (render_job if fps==30 else render_direct_video_job)(job,ffmpeg)
                        self.assertEqual(job['state'],'done',job.get('error'))
                        result=subprocess.run([ffmpeg,'-v','error','-i',str(path/'output.mp4'),'-frames:v','1','-f','image2pipe','-vcodec','png','pipe:1'],capture_output=True,check=True)
                        rgb=Image.open(io.BytesIO(result.stdout)).convert('RGB').getpixel((1300,600))
                        self.assertGreater(rgb[0],200);self.assertLess(rgb[1],45)

    def test_unmuted_video_audio_is_mixed_only_during_its_display_time(self):
        from server import render_job
        ffmpeg=shutil.which('ffmpeg')
        if not ffmpeg:self.skipTest('FFmpeg unavailable')
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            path=Path(directory);source=path/'source.media';video=path/'pendant-0.media'
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','sine=frequency=440:duration=0.6',
                            '-c:a','pcm_s16le','-f','wav',str(source)],check=True)
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','color=c=green:s=64x64:r=15:d=0.6',
                            '-f','lavfi','-i','sine=frequency=880:duration=0.6','-c:v','libx264','-c:a','aac','-f','mp4',str(video)],check=True)
            item={'id':'clip','mime':'video/mp4','layer':'top','width':80,'height':80,'x':1000,'y':500,
                  'angle':0,'start':.2,'end':.45,'visible':True,'muted':False}
            project={'theme':'flow-player','lyrics':[],'pendants':{'flow-player':[item]}}
            job={'path':path,'source':source,'duration':.55,'times':[0,.1],'use_video':False,'project':project,
                 'pendant_sources':{'clip':video},'lock':threading.Lock(),'state':'drawing','progress':0,'process':None}
            render_job(job,ffmpeg);self.assertEqual(job['state'],'done',job.get('error'))
            output=subprocess.run([ffmpeg,'-v','error','-i',str(path/'output.mp4'),'-vn','-ac','1','-ar','44100','-f','s16le','pipe:1'],capture_output=True,check=True).stdout
            samples=struct.unpack('<'+'h'*(len(output)//2),output)
            def amplitude(start,end,hz):
                first,last=int(start*44100),int(end*44100);part=samples[first:last]
                re=sum(v*math.cos(2*math.pi*hz*(first+i)/44100) for i,v in enumerate(part))
                im=sum(v*math.sin(2*math.pi*hz*(first+i)/44100) for i,v in enumerate(part))
                return math.hypot(re,im)/len(part)
            self.assertGreater(amplitude(.25,.38,880),amplitude(.03,.15,880)*4+100)

    def test_transparent_webm_keeps_alpha_during_export(self):
        from server import render_job
        from PIL import ImageDraw
        ffmpeg=shutil.which('ffmpeg')
        if not ffmpeg:self.skipTest('FFmpeg unavailable')
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            path=Path(directory);source=path/'source.media';video=path/'pendant-0.media';png=path/'alpha.png'
            picture=Image.new('RGBA',(100,100),(0,0,0,0));ImageDraw.Draw(picture).rectangle((30,30,70,70),fill=(255,0,0,255));picture.save(png)
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','sine=duration=0.3','-c:a','pcm_s16le','-f','wav',str(source)],check=True)
            subprocess.run([ffmpeg,'-v','error','-y','-loop','1','-framerate','10','-i',str(png),'-t','0.3',
                            '-c:v','libvpx-vp9','-pix_fmt','yuva420p','-f','webm',str(video)],check=True)
            item={'id':'alpha','mime':'video/webm','layer':'top','width':200,'height':200,'x':1000,'y':500,
                  'angle':0,'start':0,'end':None,'visible':True,'muted':True}
            project={'theme':'flow-player','lyrics':[],'pendants':{'flow-player':[item]}}
            job={'path':path,'source':source,'duration':.2,'times':[0,.1],'use_video':False,'project':project,
                 'pendant_sources':{'alpha':video},'lock':threading.Lock(),'state':'drawing','progress':0,'process':None}
            render_job(job,ffmpeg);self.assertEqual(job['state'],'done',job.get('error'))
            result=subprocess.run([ffmpeg,'-v','error','-i',str(path/'output.mp4'),'-frames:v','1','-f','image2pipe','-vcodec','png','pipe:1'],capture_output=True,check=True)
            frame=Image.open(io.BytesIO(result.stdout)).convert('RGB')
            red=frame.getpixel((1000,500));corner=frame.getpixel((910,410));outside=frame.getpixel((890,410))
            self.assertGreater(red[0],200)
            self.assertLess(sum(abs(a-b) for a,b in zip(corner,outside)),45)

    def test_gif_animation_follows_timeline(self):
        from server import render_job
        ffmpeg=shutil.which('ffmpeg')
        if not ffmpeg:self.skipTest('FFmpeg unavailable')
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            path=Path(directory);source=path/'source.media';gif=path/'pendant-0.media'
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','sine=duration=2','-c:a','pcm_s16le','-f','wav',str(source)],check=True)
            first=Image.new('RGB',(32,32),'red');second=Image.new('RGB',(32,32),'lime')
            first.save(gif,format='GIF',save_all=True,append_images=[second],duration=[400,600],loop=0)
            item={'id':'gif','mime':'image/gif','layer':'top','width':120,'height':120,'x':1000,'y':500,
                  'angle':0,'start':0,'end':None,'visible':True,'muted':True}
            project={'theme':'flow-player','lyrics':[],'pendants':{'flow-player':[item]}}
            job={'path':path,'source':source,'duration':1.8,'times':[0,.1],'use_video':False,'project':project,
                 'pendant_sources':{'gif':gif},'lock':threading.Lock(),'state':'drawing','progress':0,'process':None}
            render_job(job,ffmpeg);self.assertEqual(job['state'],'done',job.get('error'))
            def pixel(t):
                result=subprocess.run([ffmpeg,'-v','error','-ss',str(t),'-i',str(path/'output.mp4'),'-frames:v','1','-f','image2pipe','-vcodec','png','pipe:1'],capture_output=True,check=True)
                return Image.open(io.BytesIO(result.stdout)).convert('RGB').getpixel((1000,500))
            early,late,looped=pixel(.15),pixel(.65),pixel(1.15)
            self.assertGreater(early[0],early[1]+100)
            self.assertGreater(late[1],late[0]+100)
            self.assertGreater(looped[0],looped[1]+100)

    def test_pendant_export_with_dynamic_background_and_auto_contrast(self):
        from server import render_job
        ffmpeg=shutil.which('ffmpeg')
        if not ffmpeg:self.skipTest('FFmpeg unavailable')
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            path=Path(directory);source=path/'source.media';bg=path/'background.media';image=path/'pendant-0.media'
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','sine=duration=0.5','-c:a','pcm_s16le','-f','wav',str(source)],check=True)
            subprocess.run([ffmpeg,'-v','error','-y','-f','lavfi','-i','color=c=white:s=160x90:r=10:d=0.5','-c:v','libx264','-f','mp4',str(bg)],check=True)
            Image.new('RGBA',(20,20),(255,0,0,255)).save(image,format='PNG')
            item={'id':'p','mime':'image/png','layer':'lyrics','width':100,'height':100,'x':1300,'y':600,
                  'angle':0,'start':0,'end':None,'visible':True,'muted':True}
            project={'theme':'flow-player','lyrics':[],'pendants':{'flow-player':[item]}}
            job={'path':path,'source':source,'background':bg,'duration':.4,'times':[0,.1],'use_video':False,'project':project,
                 'pendant_sources':{'p':image},'lock':threading.Lock(),'state':'drawing','progress':0,'process':None}
            render_job(job,ffmpeg)
            self.assertEqual(job['state'],'done',job.get('error'))

if __name__=='__main__': unittest.main()

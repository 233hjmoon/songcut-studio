using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

internal sealed partial class StudioWindow {
    void Note(string msg){File.AppendAllText(Path.Combine(Desktop.Data,"test.txt"),msg+"\r\n",Encoding.UTF8);}
    Task<string> JS(string exp){return view.CoreWebView2.ExecuteScriptAsync(exp);}
    async Task Until(string condition,int sec){
        for(int i=0;i<sec*8;i++){
            if(await JS("!!("+condition+")")=="true")return;
            await Task.Delay(125);
        }
        throw new Exception("Timeout "+condition+" "+await JS("[id('clip-status').textContent,id('export-status').textContent,window.testErrors]"));
    }
    async Task FileSent(string suffix) {
        string name=Path.Combine(Desktop.Data,"export"+suffix);
        for(int i=0;i<320;i++){
            if(File.Exists(name)&&new FileInfo(name).Length>0&&downloads==0){Note("Export "+suffix+" "+new FileInfo(name).Length);return;}
            await Task.Delay(150);
        }
        throw new Exception("No output "+suffix+" "+await JS("[id('export-status').textContent,window.testErrors]"));
    }
    async Task Inject(string path,string input,string mime){
        string text=Convert.ToBase64String(File.ReadAllBytes(path));
        await JS("window.bin='';");
        for(int i=0;i<text.Length;i+=160000)await JS("bin+='"+text.Substring(i,Math.Min(text.Length-i,160000))+"';true");
        await JS("(()=>{const file=new File([Uint8Array.from(atob(bin),c=>c.charCodeAt(0))],'桌面测试"+Path.GetExtension(path)+"',{type:'"+mime+"'});const d=new DataTransfer();d.items.add(file);const el=id('"+input+"');el.files=d.files;el.dispatchEvent(new Event('change',{bubbles:true}));window.bin='';})()");
    }
    async Task Verify(){
        Note("Start build test. Process "+service.Child.Id);
        await JS("window.id=k=>document.getElementById(k); window.testErrors=[]; addEventListener('error',e=>testErrors.push(e.message));window.clickId=k=>id(k).click();");
        await Task.Delay(550);
        Note("Tabs "+await JS("[id('workspace-clip-tab').textContent,id('workspace-timing-tab').textContent,id('workspace-studio-tab').textContent]"));
        if(File.Exists(Path.Combine(Desktop.Data,"saved.marker"))){
            string title=await JS("id('song-title').value");
            Note("Draft "+title);
            if(title!="\"Studio-25\"")throw new Exception("Draft missing");
            Close();return;
        }
        await JS("clickId('workspace-clip-tab')");
        await Inject(Path.Combine(Desktop.Root,"sample.flv"),"clip-file","video/x-flv");
        await Until("!id('cc-smart').disabled && !id('clip-start').disabled",45);
        Note("FLV "+await JS("id('clip-status').textContent"));
        await JS("clickId('cc-smart')");
        await Until("!id('ct-rescan').disabled && document.querySelectorAll('.ct-row').length>0",30);
        Note("Detected "+await JS("document.querySelectorAll('.ct-row').length"));
        await JS("clickId('ct-close');clickId('workspace-timing-tab');");
        await Task.Delay(260);
        await Until("!id('workspace-timing').hidden",4);
        await JS("clickId('workspace-studio-tab');");
        await Task.Delay(350);
        await Inject(Path.Combine(Desktop.Root,"sample.wav"),"media-input","audio/wav");
        await Until("id('audio-source').duration>0 && isFinite(id('audio-source').duration)",12);
        await JS("id('song-title').value='Studio-25';id('song-title').dispatchEvent(new Event('input',{bubbles:true}));clickId('project-save')");
        await FileSent(".json");
        await JS("clickId('export-png')");
        await FileSent(".png");
        await JS("id('export-mode').value='direct';id('export-mode').dispatchEvent(new Event('change'));clickId('export-video')");
        await FileSent(".mp4");
        File.Move(Path.Combine(Desktop.Data,"export.mp4"),Path.Combine(Desktop.Data,"direct30.mp4"));
        await Until("!id('export-video').disabled",4);
        await Inject(Path.Combine(Desktop.Root,"sample.mp4"),"video-input","video/mp4");
        await Until("id('video-source').videoWidth>0 && isFinite(id('video-source').duration)",8);
        await JS("id('export-mode').value='video-direct';id('export-mode').dispatchEvent(new Event('change'));clickId('export-video')");
        await FileSent(".mp4");
        File.Move(Path.Combine(Desktop.Data,"export.mp4"),Path.Combine(Desktop.Data,"direct60.mp4"));
        await Until("!id('export-video').disabled",4);
        await JS("id('export-mode').value='record';id('export-mode').dispatchEvent(new Event('change'));clickId('export-video')");
        await FileSent(".mp4");
        File.Move(Path.Combine(Desktop.Data,"export.mp4"),Path.Combine(Desktop.Data,"recorded.mp4"));
        Note("UI errors "+await JS("window.testErrors"));
        File.WriteAllText(Path.Combine(Desktop.Data,"saved.marker"),"first run");
        await JS("clickId('shutdown-studio')");
    }
}

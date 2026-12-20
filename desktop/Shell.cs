using System;
using System.Drawing;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
[assembly:AssemblyTitle("歌切制作台")]
[assembly:AssemblyProduct("Songcut Studio Desktop")]
[assembly:AssemblyVersion("2.5.0.0")]
[assembly:AssemblyFileVersion("2.5.0.0")]

internal static class Desktop {
    internal const string Title = "歌切制作台   ·   桌面版 2.5";
    internal static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    internal static string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SongcutStudio","Desktop25");
    internal static string Id = @"Local\SongcutStudio.Desktop25.";
    [STAThread]
    public static int Main() {
#if VERIFY
        Data = Environment.GetEnvironmentVariable("SONGCUT_VERIFY");
        if (String.IsNullOrEmpty(Data)) return 2;
        Id+="Verify.";
#endif
        bool owner;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try {
            using (var mutex = new Mutex(true, Id+"Single", out owner))
            using (var activate = new EventWaitHandle(false, EventResetMode.AutoReset, Id+"Activate")) {
                if (!owner) { activate.Set(); return 0; }
                Directory.CreateDirectory(Data);
                using (var window = new StudioWindow(activate)) Application.Run(window);
            }
            return Environment.ExitCode;
        } catch (Exception ex) {
            Error("桌面版无法启动，请将压缩包中的文件完整解压后重试。",ex);
            return 1;
        }
    }
    internal static void Error(string message,Exception ex) {
        try { File.WriteAllText(Path.Combine(Data,"last-error.txt"),DateTime.Now+" "+message+"\r\n"+ex.ToString(),Encoding.UTF8); } catch {}
#if VERIFY
        Environment.ExitCode=1;
#else
        MessageBox.Show(message+"\r\n\r\n"+ex.Message,Title,MessageBoxButtons.OK,MessageBoxIcon.Warning);
#endif
    }
}

// Tie only the local service and its transcoders to the host lifetime.
internal sealed class ProcessGroup : IDisposable {
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr a, string n);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr h,int c,IntPtr p,uint len);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr h, IntPtr p);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    IntPtr handle;
    public void Attach(Process p) {
        handle=CreateJobObject(IntPtr.Zero,null);
        if(handle==IntPtr.Zero) return;
        // JOBOBJECT_EXTENDED_LIMIT_INFORMATION on x64, LimitFlags at offset 16.
        IntPtr buf=Marshal.AllocHGlobal(144);
        try {
            Marshal.Copy(new byte[144],0,buf,144);
            Marshal.WriteInt32(buf,16,0x2000);
            if(!SetInformationJobObject(handle,9,buf,144) || !AssignProcessToJobObject(handle,p.Handle)) Dispose();
        } finally { Marshal.FreeHGlobal(buf); }
    }
    public void Dispose() {if(handle!=IntPtr.Zero){CloseHandle(handle);handle=IntPtr.Zero;}}
}

internal sealed class Service : IDisposable {
    public Process Child;
    public string Url;
    public string Key;
    public bool Stopping;
    readonly ProcessGroup group=new ProcessGroup();
    readonly StringBuilder errors=new StringBuilder();
    public async Task Start() {
        string app=Path.Combine(Desktop.Root,"app"), cfg=Path.Combine(Desktop.Data,"port.txt");
#if VERIFY
        app=Path.Combine(Desktop.Root,"Songcut-Desktop","app");
#endif
        int port=0;
        if(File.Exists(cfg) && (!Int32.TryParse(File.ReadAllText(cfg),out port) || port<1024 || port>65535))
            throw new Exception("桌面端口记录损坏，请检查 "+cfg);
        var psi=new ProcessStartInfo(Path.Combine(app,@"runtime\python\python.exe"),"-I -B desktop_server.py "+port);
        psi.WorkingDirectory=app;psi.UseShellExecute=false;psi.CreateNoWindow=true;
        psi.RedirectStandardInput=true;psi.RedirectStandardOutput=true;psi.RedirectStandardError=true;
        Child=new Process();Child.StartInfo=psi;
        Child.ErrorDataReceived+=delegate(object s,DataReceivedEventArgs e){
            if(!String.IsNullOrEmpty(e.Data))lock(errors)if(errors.Length<2048)errors.AppendLine(e.Data);
        };
        Child.Start();
        group.Attach(Child);Child.BeginErrorReadLine();
        Task<string> read=Child.StandardOutput.ReadLineAsync();
        if(await Task.WhenAny(read,Task.Delay(20000))!=read)throw new TimeoutException("本机服务启动超时。");
        string first=await read;
        if(first=="PORT_IN_USE")throw new Exception("桌面版专用端口 "+port+" 暂被占用。请稍后重试，当前工程不会被清除。");
        string[] cols=(first??"").Split(' ');
        if(cols.Length!=3||cols[0]!="READY"||!Int32.TryParse(cols[1],out port)||port<1024||port>65535||cols[2].Length!=64)
            throw new Exception("未收到本机服务的启动信号。"+errors.ToString());
        Url="http://127.0.0.1:"+port+"/";Key=cols[2];
        if(!File.Exists(cfg))File.WriteAllText(cfg,port.ToString());
    }
    public void Dispose(){
        if(Stopping)return;Stopping=true;
        if(Child!=null){
            try{Child.StandardInput.Close();}catch{}
            try{if(!Child.WaitForExit(4500))Child.Kill();}catch{}
            Child.Dispose();
        }
        group.Dispose();
    }
}
internal sealed partial class StudioWindow : Form {
    readonly Service service=new Service();
    readonly WebView2 view=new WebView2();
    readonly Label splash=new Label();
    readonly RegisteredWaitHandle repeat;
    readonly System.Windows.Forms.Timer exitTimer=new System.Windows.Forms.Timer{Interval=18000};
    bool ready,closing,allowClose,started,retried;
    int downloads;
    [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr hwnd);
    public StudioWindow(EventWaitHandle activate) {
        Text=Desktop.Title+"   正在启动"; AutoScaleMode=AutoScaleMode.Dpi;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition=FormStartPosition.CenterScreen;MinimumSize=new Size(960,640);
        Size=new Size(1460,920);WindowState=FormWindowState.Maximized;
        BackColor=Color.FromArgb(247,248,249);
        view.Dock=DockStyle.Fill;Controls.Add(view);
        splash.Dock=DockStyle.Fill;splash.TextAlign=ContentAlignment.MiddleCenter;
        splash.Font=new Font("Microsoft YaHei UI",17,FontStyle.Bold);
        splash.ForeColor=Color.FromArgb(28,32,37);splash.Text="歌切制作台\r\n\r\n正在准备工作区…";
        Controls.Add(splash);splash.BringToFront();
        repeat=ThreadPool.RegisterWaitForSingleObject(activate,delegate(object state,bool timedOut){
            try{BeginInvoke((Action)delegate{
                if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Maximized;
                Show();Activate();SetForegroundWindow(Handle);
            });}catch(InvalidOperationException){}
        },null,Timeout.Infinite,false);
        Shown+=Begin;
        FormClosing+=RequestClose;
        FormClosed+=delegate{
            repeat.Unregister(null);exitTimer.Dispose();view.Dispose();service.Dispose();
        };
        exitTimer.Tick+=delegate{if(closing)FinishOrWarn(false);};
#if VERIFY
        ShowInTaskbar=false;WindowState=FormWindowState.Normal;StartPosition=FormStartPosition.Manual;
        Location=new Point(-6000,-4000);ClientSize=new Size(1520,950);
#endif
    }
    void Fail(string message,Exception ex) {
        if(allowClose||IsDisposed)return;
        allowClose=true;Desktop.Error(message,ex);Close();
    }
    async void Begin(object sender,EventArgs e){
        try{
            try{CoreWebView2Environment.GetAvailableBrowserVersionString();}
            catch(WebView2RuntimeNotFoundException){throw new Exception("本机需要 Microsoft Edge WebView2 Runtime。安装地址见桌面版使用说明。");}
            await service.Start();
            if(allowClose||IsDisposed)return;
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Desktop.Data,"WebView"));
            if(allowClose||IsDisposed)return;
            await view.EnsureCoreWebView2Async(env);
            if(allowClose||IsDisposed)return;
            var core=view.CoreWebView2;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.IsSwipeNavigationEnabled=false;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.NewWindowRequested+=delegate(object s,CoreWebView2NewWindowRequestedEventArgs ev){ev.Handled=true;};
            core.NavigationStarting+=delegate(object s,CoreWebView2NavigationStartingEventArgs ev){
                if(!ev.Uri.StartsWith(service.Url,StringComparison.Ordinal))ev.Cancel=true;
            };
            core.WebMessageReceived+=Message;
            core.PermissionRequested+=delegate(object s,CoreWebView2PermissionRequestedEventArgs ev){
#if VERIFY
                Note("Permission requested "+ev.PermissionKind+" "+ev.Uri);
#endif
                if(ev.PermissionKind==CoreWebView2PermissionKind.MultipleAutomaticDownloads &&
                   new Uri(ev.Uri).GetLeftPart(UriPartial.Authority)+"/"==service.Url){
                    ev.SavesInProfile=false;
                    ev.State=CoreWebView2PermissionState.Allow;
                    ev.Handled=true;
                }
            };
            core.DownloadStarting+=SaveDownload;
            core.NavigationCompleted+=Loaded;
            core.ProcessFailed+=delegate(object s,CoreWebView2ProcessFailedEventArgs ev){
                if(ev.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited||ev.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited)
                    BeginInvoke((Action)(()=>Fail("窗口组件意外退出，请重新启动。",new Exception(ev.ProcessFailedKind.ToString()))));
            };
            var cm=core.CookieManager;
            var cookie=cm.CreateCookie("sc_session",service.Key,"127.0.0.1","/");
            cookie.IsHttpOnly=true; cookie.SameSite=CoreWebView2CookieSameSiteKind.Lax;
            cm.AddOrUpdateCookie(cookie);
            bool cookieReady=false;
            for(int i=0;i<30&&!cookieReady;i++){
                if(allowClose)return;
                foreach(var current in await cm.GetCookiesAsync(service.Url))
                    if(current.Name=="sc_session" && current.Value==service.Key)cookieReady=true;
                if(!cookieReady)await Task.Delay(100);
            }
            if(!cookieReady)throw new Exception("工作区连接尚未就绪，请稍后重试。");
            service.Child.Exited+=delegate{
                if(service.Stopping||allowClose||IsDisposed)return;
                try{BeginInvoke((Action)delegate{
                    if(!ready){Fail("制作台服务已退出。",new Exception("请检查可用内存和程序文件。"));return;}
                    Text="后台已停止，请保存工程后重启  ·  歌切制作台";
                });}catch(InvalidOperationException){}
            };
            service.Child.EnableRaisingEvents=true;
            await core.AddScriptToExecuteOnDocumentCreatedAsync(@"window.scBootErrors=[];
                addEventListener('error',e=>{if(scBootErrors.length<5) scBootErrors.push(e.message||'resource')},true);
                addEventListener('unhandledrejection',e=>{if(scBootErrors.length<5) scBootErrors.push(String(e.reason))});");
            if(!allowClose)core.Navigate(service.Url);
        }catch(Exception ex){Fail("无法打开歌切制作台。",ex);}
    }
    async void Loaded(object sender,CoreWebView2NavigationCompletedEventArgs e) {
        if(started||allowClose)return;
        started=true;
        try {
            if(!e.IsSuccess||e.HttpStatusCode!=200)throw new Exception(e.WebErrorStatus+" HTTP "+e.HttpStatusCode);
            var core=view.CoreWebView2;
            string ok="false";
            for(int i=0;i<150 && !allowClose;i++){
                ok=await core.ExecuteScriptAsync("!!document.getElementById('cc-smart') && typeof window.songcutPrepareExit==='function' && typeof window.songcutFlushConcert==='function'");
                if(ok=="true")break;
                await Task.Delay(100);
            }
            if(allowClose)return;
            if(ok!="true" && !retried){
                // Only retry before exposing an editable page. Never reload a live project.
                retried=true;started=false;splash.Text="正在重新连接工作区…";core.Reload();return;
            }
            if(ok!="true"){
                string detail=await core.ExecuteScriptAsync("[document.readyState,!!document.getElementById('cc-smart'),typeof songcutPrepareExit,typeof songcutFlushConcert,window.scBootErrors.slice(0,5)]");
                throw new Exception("制作台界面加载不完整，请检查 app 文件夹。"+detail);
            }
            ready=true;Text=Desktop.Title;splash.Hide();view.Focus();
#if VERIFY
            await Verify();
#endif
        }catch(Exception ex){Fail("工作区启动检查失败。",ex);}
    }
    void Message(object sender,CoreWebView2WebMessageReceivedEventArgs ev) {
        if(!ev.Source.StartsWith(service.Url,StringComparison.Ordinal))return;
        string m;
        try{m=ev.TryGetWebMessageAsString();}catch{return;}
        BeginInvoke((Action)delegate{
            if(allowClose)return;
            if(m=="request-exit")Close();
            if(closing&&(m=="saved"||m=="save-failed"))FinishOrWarn(m=="saved");
        });
    }
    void RequestClose(object sender,FormClosingEventArgs e){
        if(allowClose||!ready||e.CloseReason==CloseReason.WindowsShutDown||e.CloseReason==CloseReason.TaskManagerClosing){allowClose=true;return;}
        e.Cancel=true;if(closing)return;
#if !VERIFY
        if(downloads!=0){MessageBox.Show(this,"文件正在保存，请等待保存完成。",Desktop.Title);return;}
        if(MessageBox.Show(this,"退出将停止当前剪辑和合成。请先另存重要工程并保留原素材。\r\n\r\n保存本机草稿并退出桌面版？",Desktop.Title,MessageBoxButtons.OKCancel,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.OK)return;
#endif
        closing=true;splash.Text="正在保存草稿…";splash.Show();splash.BringToFront();exitTimer.Start();
        try{view.CoreWebView2.PostWebMessageAsString("exit");}
        catch{BeginInvoke((Action)(()=>FinishOrWarn(false)));}
    }
    void FinishOrWarn(bool saved) {
        exitTimer.Stop();
        if(!saved){
#if VERIFY
            Fail("草稿写入失败",new Exception("save"));return;
#else
            if(MessageBox.Show(this,"无法确认草稿已保存。建议取消退出，先手动保存工程。仍要退出吗？",Desktop.Title,MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){
                closing=false;splash.Hide();view.Focus();return;
            }
#endif
        }
        allowClose=true;Close();
    }


    void SaveDownload(object sender,CoreWebView2DownloadStartingEventArgs ev) {
        var defer=ev.GetDeferral();
#if VERIFY
        Note("Download "+Path.GetExtension(ev.ResultFilePath));
#endif
        ev.Handled=true;
        BeginInvoke((Action)delegate{
            try{
                string suggested=Path.GetFileName(ev.ResultFilePath);
                string ext=Path.GetExtension(suggested).ToLowerInvariant();
                if(ext!=".json" && ext!=".mp4" && ext!=".png" && ext!=".lrc" && ext!=".txt" && ext!=".srt" && ext!=".wav" && ext!=".webm" && ext!=".zip"){
                    ev.Cancel=true;Notify("未保存，请检查文件格式。");return;
                }
                string destination;
#if VERIFY
                destination=Path.Combine(Desktop.Data,"export"+ext);
#else
                using(var save=new SaveFileDialog()){
                    save.Title="保存到电脑";save.FileName=suggested;
                    save.DefaultExt=ext.Substring(1);save.Filter=ext.Substring(1).ToUpperInvariant()+" 文件|*"+ext;
                    save.RestoreDirectory=true;save.OverwritePrompt=true;
                    if(save.ShowDialog(this)!=DialogResult.OK){ev.Cancel=true;Notify("已取消保存");return;}
                    destination=save.FileName;
                    if(!String.Equals(Path.GetExtension(destination),ext,StringComparison.OrdinalIgnoreCase)){
                        ev.Cancel=true;Notify("扩展名需保持为 "+ext);return;
                    }
                }
#endif
                ev.ResultFilePath=destination;
                var op=ev.DownloadOperation;downloads++;
                bool done=false;
                Action check=delegate {
                    if(done||op.State==CoreWebView2DownloadState.InProgress)return;
                    done=true;downloads--;
                    if(op.State==CoreWebView2DownloadState.Completed)Notify("已保存 "+Path.GetFileName(destination));
                    else Notify("保存未完成，请检查磁盘空间和文件权限。");
                };
                op.StateChanged+=delegate{check();};
                check();
            }catch(Exception ex){ev.Cancel=true;Notify("保存失败 "+ex.Message);}
            finally{defer.Complete();}
        });
    }
    void Notify(string status){
        if(IsDisposed||allowClose)return;
        Text=Desktop.Title+"    |    "+status;
        try { view.CoreWebView2.PostWebMessageAsString("file:"+status); }catch(InvalidOperationException){}
#if VERIFY
        File.AppendAllText(Path.Combine(Desktop.Data,"test.txt"),status+Environment.NewLine);
#endif
    }
}

from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib, shutil, sys

root=Path(__file__).resolve().parent
src=root.parent
dst=root/'Songcut-Desktop'
bin=dst/'app'
def adjust(f,orig,new):
    assert f.count(orig)==1,orig[:80]
    return f.replace(orig,new)
def stage():
    if not (src/'runtime/python/python.exe').is_file() or not (src/'runtime/ffmpeg/ffmpeg.exe').is_file():
        raise SystemExit("请先将同版网页版便携包的 runtime 目录放到源码根目录")
    bin.mkdir(parents=True,exist_ok=True)
    for f in src.iterdir():
        if f.is_dir() and f.name in ('runtime','rain-fonts'):
            shutil.copytree(f,bin/f.name,dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__','*.pyc','*.pyo','*.log'))
        if (f.is_file() and f.suffix.lower() in ('.js','.css','.html','.png','.wav','.py','.txt','.json','.md')
                and f.name not in ('portable_launcher.py','launch_font_extension.py','close_font_extension.py','close_studio.py')):
            shutil.copyfile(f,bin/f.name)
    sdk = root/'webview2.zip'
    assert hashlib.sha256(sdk.read_bytes()).hexdigest().upper()=='5EA526BBD728ADDA0DA4D31219267E96460494A427E4894C4E09D9F320F4B9AA'
    with ZipFile(sdk) as z:
        for f in ['lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt','NOTICE.txt']:
            target=bin/('WebView2-'+f) if f.endswith('.txt') else dst/Path(f).name
            target.write_bytes(z.read(f))
        (root/'core.xml').write_bytes(z.read('lib/net462/Microsoft.Web.WebView2.Core.xml'))
    adapt()
def adapt():
    shutil.copyfile(root/'desktop_server.py',bin/'desktop_server.py')
    data=(src/'server.py').read_text('utf8')
    (bin/'server.py').write_text(data.replace('ffmpeg, "-hide_banner"', 'ffmpeg, "-nostdin", "-hide_banner"'),'utf8')
    (dst/'桌面版使用说明.txt').write_text((root/'readme.txt').read_text('utf-8'),encoding='utf-8-sig')
    for js in ('app.js','clip-panel.js','clip-tools-ui.js','concert-desk.js'):
        code=(src/js).read_text('utf8')
        for word in ('8772 网页版','8772 剪辑开发版','8772 开发版','8772 制作台','8772 版'):
            code=code.replace(word,'桌面版')
        code=code.replace("当前浏览器","当前运行环境").replace("浏览器不支持","运行环境不支持").replace("浏览器存储","桌面版存储")
        if js=='app.js':
            a=code.index('  async function closeStudio() {')
            b=code.index('  const contrastCanvas',a)
            code=code[:a]+(root/'bridge.js').read_text('utf8')+'\n\n'+code[b:]
            code=code.replace('项目 JSON 已保存。歌曲文件需要下次重新导入。','请选择项目保存位置。歌曲文件需要下次重新导入。').replace('已导出当前画面 PNG。','正在保存当前画面 PNG…').replace('当前编排画面已导出。','正在保存编排画面…').replace('正在下载。','正在保存。')
        if js=='concert-desk.js':
            code=adjust(code,' function store(){',' window.songcutFlushConcert = store;\n function store(){')
            code=adjust(code,'   db("put",key,doc).then(()=>{if(version===seq)set("autosave","已存本机")}).catch(()=>{if(version===seq)set("autosave","请另存工程")});',
                '   return db("put",key,doc).then(()=>{if(version===seq)set("autosave","已存本机");return true}).catch(()=>{if(version===seq)set("autosave","请另存工程");return false});')
        (bin/js).write_text(code,'utf8')
    page=(src/'index.html').read_text('utf8')
    page=page.replace('title="关闭制作台及本地服务"','title="退出桌面版"')
    page=page.replace('要继续使用，请重新双击“启动网页版.bat”，然后刷新页面。','要继续使用，请重新打开歌切制作台。')
    (bin/'index.html').write_text(page,'utf8')

def pack():
    out=root/'Songcut-Studio-2.5-Desktop-Windows-x64.zip'
    assert (dst/'歌切制作台.exe').stat().st_size>8000
    with ZipFile(out,'w',compression=ZIP_DEFLATED,compresslevel=6) as z:
        for f in sorted(dst.rglob('*')):
            if not f.is_file():continue
            if f.suffix.lower()=='.bat' and 'runtime' in f.parts:continue
            assert f.suffix not in ('.log','.bat','.pyc','.pdb','.flv','.mp4') and not any(p.lower() in {'logs','__pycache__','webview','userdata','tests','.git'} for p in f.parts),f
            z.write(f,'歌切制作台-桌面版/'+f.relative_to(dst).as_posix())
    with ZipFile(out) as z:
        assert z.testzip() is None
        print('Archive verified',len(z.namelist()),out.stat().st_size,hashlib.sha256(out.read_bytes()).hexdigest())
if __name__=='__main__':
    {'stage':stage,'adapt':adapt,'pack':pack}[sys.argv[1]]()

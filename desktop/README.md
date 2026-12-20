# Windows 桌面窗口

构建需要 Windows x64、.NET Framework 4.8、PowerShell 7 和 Python 3.10 或更新版本。运行窗口需要 WebView2 Runtime。

1. 把同版网页版便携包里的 runtime 文件夹放在源码根目录，与 server.py 同级。
2. 从源码根目录进入 desktop，在 PowerShell 7 运行以下命令。脚本会核对 WebView2 SDK 的 SHA-256。每次发布请在干净的目录构建。

```powershell
Invoke-WebRequest https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3537.50/microsoft.web.webview2.1.0.3537.50.nupkg -OutFile webview2.zip
python package.py stage
./build.ps1
python package.py pack
```

应用在 Songcut-Desktop 文件夹里。Verify.exe 仅用于开发自测，不进入便携包。测试代码需要另备测试视频及临时配置文件夹。
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
if(!(Test-Path studio.ico)){& ./MakeIcon.ps1}
$csc="$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$refs=@('/nologo','/codepage:65001','/optimize+','/platform:x64','/target:winexe','/win32manifest:Desktop.manifest','/win32icon:studio.ico','/r:System.dll','/r:System.Core.dll','/r:System.Drawing.dll','/r:System.Windows.Forms.dll','/r:Songcut-Desktop\Microsoft.Web.WebView2.Core.dll','/r:Songcut-Desktop\Microsoft.Web.WebView2.WinForms.dll')
& $csc @refs '/out:Songcut-Desktop\歌切制作台.exe' Shell.cs
if($LASTEXITCODE){throw "Release compile failed"}
if(Test-Path Verify.cs){
  & $csc @refs /define:VERIFY /out:Verify.exe Shell.cs Verify.cs
  if($LASTEXITCODE){throw "Self test compile failed"}
  Get-ChildItem -Path Songcut-Desktop -Filter *.dll | Copy-Item -Destination .
}

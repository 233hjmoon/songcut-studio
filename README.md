# 歌切制作台 · RC2

在本机剪辑录播、对齐歌词，制作 16∶9 歌词视频。

## Windows 快速开始

1. 在 [RC2 下载页](https://github.com/233hjmoon/songcut-studio/releases/tag/v2026.12.13-rc.2) 下载 **Songcut-Studio-20261213-RC2-Windows-x64.zip**。便携包已包含 Python、Pillow、FFmpeg 和 FFprobe。
2. 如果旧版仍在运行，请先保存项目并关闭旧版。把新包完整解压到独立目录，双击 **启动字体扩展版.bat**。浏览器会打开 [本机制作台](http://localhost:8771/)。建议使用新版 Chrome 或 Edge。
3. 直接进入「歌切制作」导入片段，或在「录播剪辑」拖选波形、试听，再将选段送入制作台。
4. 设置主题、歌词和字体，试听对轴后导出 MP4。关闭时点击页面的关闭按钮或双击 **关闭字体扩展版.bat**。

## 新主题

**雨落成诗** 适合先导入歌词再选片段。打开空白项目，选中此主题后点击「载入示例」，即可试听 12 秒的伞面动画。文字随水渍晕开，退场时从笔画不同位置向下消散。视频只取声音。详见[主题操作与字体许可](雨落成诗.md)。

**留白** 以封面和歌词为主。可从五种搭配开始调整，搭配柔和滚动、逐字流光或单句沉浸三种歌词动效。

继续阅读[使用说明](使用说明.md)和[字体与录播剪辑说明](多字体开发版说明.md)。升级前请保存项目 JSON，并保留原始音视频。

## 从源码运行

GitHub 自动生成的 Source code 归档没有 Windows 运行环境。请准备 Python 3.13、FFmpeg 和 FFprobe，将两个可执行文件加入 PATH，然后在项目目录运行以下命令。

    python -m pip install -r requirements.txt
    python server.py --port 8771

在浏览器打开 http://localhost:8771/ 。便携包中的双击启动脚本依赖 runtime 目录。

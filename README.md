# 歌切制作台 RC5.1 · 雾窗

## 选一个版本下载

两个版本都在 Windows 10 / 11 x64 本机运行，完整解压后使用。都包含 Python、Pillow、FFmpeg、FFprobe 和主题字体。只需下载其中一个。

| 版本 | 适合谁 | 解压后双击 |
| --- | --- | --- |
| [Windows 桌面版](https://github.com/233hjmoon/songcut-studio/releases/download/v2026.12.31-rc.5.1/Songcut-Studio-2.5-Desktop-Windows-x64.zip) | 想直接打开独立窗口 | **歌切制作台.exe** |
| [本地网页版](https://github.com/233hjmoon/songcut-studio/releases/download/v2026.12.31-rc.5.1/Songcut-Studio-2.5-Web-Windows-x64.zip) | 习惯使用 Chrome 或 Edge | **启动网页版.bat** |

桌面版依赖系统的 .NET Framework 4.8 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。请保留 EXE 旁边的 DLL 和 app 文件夹。桌面版目前未签名。

网页版会打开 http://localhost:8772/ 。用完请点击右上角的关闭按钮或运行「关闭网页版.bat」。GitHub 自动生成的 Source code 文件提供源码，不含便携运行环境。

## 新主题「雾窗」

窗上的雾气被轻轻擦开，歌词从水痕里浮现。连续的短句共用一次擦雾，停顿时雾气慢慢回来。

![雾窗实机预览，晚风有回音](https://raw.githubusercontent.com/233hjmoon/songcut-studio/v2026.12.31-rc.5.1/docs/mist-preview.jpg)

打开 **歌切制作 → 主题 → 雾窗**。空白项目会自动播放示例。

- 在「素材」勾选「用导入的视频作背景」，框选歌词位置。取消「整窗起雾」，只在歌词附近留雾。
- 可选六向随机或固定方向，调整擦雾范围、速度和雾量。支持中、英、日歌词及译文。
- 可单独保存当前帧的透明雾层 PNG。视频导出为带背景的 MP4，支持 30 帧、60 帧及主题编排。

[雾窗使用说明](https://github.com/233hjmoon/songcut-studio/blob/v2026.12.31-rc.5.1/雾窗.md) · [主题编排](https://github.com/233hjmoon/songcut-studio/blob/v2026.12.31-rc.5.1/主题编排.md)

## 冬日来信

在「歌切制作」的主题菜单中选择「冬日来信」。导入直播录播后，在「素材」勾选「用导入的视频作背景」，点击「框选区域」，就能把歌词放到主播和聊天栏之间的空白处。

- **雪花凝成歌词**　可选雪人积雪或手写薄霜两种质感。原文支持中文、英文、日文和混排，也可搭配译文。
- **自由框选**　拖动、缩放或用方向键微调。歌词和译文默认在框内居中，也可以让每句在框内随机出现。范围和落点随项目保存。
- **三种积雪效果**　关闭积雪、只在底部积雪，或让雪在片尾铺满全屏。底部积雪的高度上限可在画面高度的 5% 到 20% 之间调整。
- **片尾署名**　保留背景时，歌名和翻唱者显示在歌词框内。铺满全屏时，署名显示在雪面中央。

[冬日来信使用说明](https://github.com/233hjmoon/songcut-studio/blob/v2026.12.31-rc.5.1/冬日来信.md) · [主题编排](https://github.com/233hjmoon/songcut-studio/blob/v2026.12.31-rc.5.1/主题编排.md)

## 录播剪辑 2.5

- **录播到歌单**　直接导入 FLV、MKV、TS 或 MP4。智能分段根据音量和停顿给出候选片段，可试听首尾、修正切点、填写歌名后加入歌单。
- **分轨混音**　调整原声、伴奏和附加音轨。拖选区间可单独调节音量或静音。声音优化支持统一响度、峰值保护、接缝淡化、轻度降噪和人声增强，可切换原声与效果试听。
- **批量导出**　勾选多首歌曲导出混音 MP4，也可送到歌词对轴和歌切制作，按段落编排主题。

## 升级提醒

先在旧版保存工程并保留原始素材，再解压到新目录。桌面版和网页版独立保存本机草稿，切换时请导入对应的项目 JSON 或剪辑工程，并按提示重新选择素材。使用同一端口的旧网页版需先退出。

[录播剪辑与批量切片](https://github.com/233hjmoon/songcut-studio/blob/v2026.12.31-rc.5.1/录播剪辑2.0.md) · [歌词对轴](https://github.com/233hjmoon/songcut-studio/blob/v2026.12.31-rc.5.1/歌词对轴.md)

## 从源码运行

安装 Python 3.10 或更新版本，安装 FFmpeg 和 FFprobe 并加入 PATH，在仓库根目录执行以下命令。启动后在浏览器打开 http://localhost:8772/ 。

    python -m pip install -r requirements.txt
    python server.py --port 8772

[桌面窗口构建方式](desktop/README.md) · [使用说明](使用说明.md)

部分歌词检索逻辑改编自 jitwxs/163MusicLyrics，附[许可文本](163MusicLyrics-LICENSE.txt)和[修改说明](在线歌词与开源说明.md)。音视频在本机处理，在线歌词搜索需要联网。

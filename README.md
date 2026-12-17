# 歌切制作台 · RC3

剪一首歌，找准歌词时间，再选择画面的节奏。Windows x64 便携版已内置 Python、Pillow、FFmpeg、FFprobe 和雨落成诗使用的三款字体。

## 开始使用

1. 先保存项目 JSON，并保留音视频原件。若旧版还在运行，请在旧页面右上角关闭制作台。
2. 从 [GitHub Releases](https://github.com/233hjmoon/songcut-studio/releases) 下载 **Songcut-Studio-20261217-RC3-Windows-x64.zip**，完整解压到新目录。请保留 runtime 文件夹。
3. 双击 **启动字体扩展版.bat**。浏览器会打开 [本机制作台](http://localhost:8771/)。建议使用新版 Chrome 或 Edge。
4. 在「录播剪辑」拖选波形，试听后把片段送入「歌切制作」。也可直接在制作台导入剪好的素材。用完后点击页面的关闭按钮或双击 **关闭字体扩展版.bat**。

## RC3 更新

- [在线歌词](在线歌词与开源说明.md)　按歌名或歌手搜索，或粘贴支持的单曲链接。先核对时间，再选择追加、替换或只补空白翻译。在线查询依赖网络和第三方服务，本地 TXT 和 LRC 导入仍然可用。
- [电玩街机](电玩街机.md)　打砖块、方块贪吃蛇、音符推箱子、落字消除。四种玩法可以单选或自动串烧。点「换一组动作」改变布局，动作编号随项目保存。没有额外游戏音效。
- [雨落成诗](雨落成诗.md)　先导入歌词，再选歌曲。打开「画面」，换上图片、视频或 GIF，调节背景压暗程度，框选区域让每句歌词随机出现。静态图片和布局随项目保存，重新打开时需补选歌曲和动态背景。

## 其他说明

可导出 PNG、30 或 60 帧 MP4，也支持实时录制。请参考[使用说明](使用说明.md)和[字体与录播剪辑说明](多字体开发版说明.md)。

GitHub 的 Source code 归档不含运行环境。要从源码运行，准备 Python 3.13，将 FFmpeg 与 FFprobe 加入 PATH，在源码目录运行以下命令。

    python -m pip install -r requirements.txt
    python server.py --port 8771

部分歌词查询逻辑改编自 jitwxs/163MusicLyrics，随附[许可文本](163MusicLyrics-LICENSE.txt)与[修改说明](在线歌词与开源说明.md)。

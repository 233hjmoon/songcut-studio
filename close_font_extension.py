from urllib.request import Request, urlopen
import json
try:
    with urlopen("http://127.0.0.1:8772/font-extension-info.json",timeout=3) as response:
        if json.load(response).get("id") != "songcut-concert-rc6":
            raise ValueError("不同的服务正在使用端口")
    request=Request("http://127.0.0.1:8772/api/shutdown",data=b"",headers={"Origin":"http://localhost:8772"},method="POST")
    with urlopen(request,timeout=5) as response:
        if response.status != 200: raise ValueError("关闭失败")
    print("录播剪辑 2.5已关闭。")
except (OSError,ValueError) as error:
    print("录播剪辑 2.5未运行或关闭失败：",error)

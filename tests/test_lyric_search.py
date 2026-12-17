import unittest
from unittest.mock import patch

import lyric_search as ls


class LyricSearchTests(unittest.TestCase):
    def test_soda_krc_and_translation(self):
        reply = {"seo_track":{"track":{"id":"891234", "name":"样本", "duration":21500}},
                 "lyric":{"content":"[12950,2000]<0,30,0>示<30,30,0>例\n[15521,800]乙",
                          "translations":{"en":"Other", "cn":"[00:12.95]翻译甲"}}}
        with patch.object(ls, "_fetch", return_value=reply) as get:
            result = ls.request_lyrics("search", {"source":"netease","q":"分享 https://qishui.douyin.com/share/music?track_id=891234&x=1"})
        get.assert_called_once_with('soda', '/luna/h5/seo_track', device_platform="web", track_id="891234")
        self.assertEqual(result["original"], "[00:12.950]示例\n[00:15.521]乙")
        self.assertEqual(result["translation"], "[00:12.95]翻译甲")
        self.assertEqual(result["song"]["duration"], 21.5)

    def test_exact_and_share_links(self):
        for key, expected in [
            ("https://music.163.com/#/song?id=826361", ("netease", "826361")),
            ("https://y.music.163.com/m/song?id=826361&xyz=demo", ("netease", "826361")),
            ("https://y.qq.com/n/ryqq/songDetail/ABCDEF01234567", ("qq", "ABCDEF01234567")),
            ("https://y.qq.com/n/yqq/song/ABCDEF01234567.html", ("qq", "ABCDEF01234567")),
            ("soda:891234", ("soda", "891234"))]:
            self.assertEqual(ls._resolve(key),expected)

    def test_no_untrusted_urls(self):
        with patch.object(ls, "_fetch") as get:
            for q in ["http://127.0.0.1:8888/q","https://music.163.com.invalid/song?id=3",
                      "https://user@localhost/song?id=1","https://music.163.com/song?id=bad",
                      "https://qishui.douyin.com/s/abcdef", "file:///test", "https://music.163.com/playlist?id=321"]:
                with self.assertRaises(ValueError):
                    ls.request_lyrics('search', {"source":"lrclib","q":q})
            for key in ["abc","../song","7?d=5","7/1234"]:
                with self.assertRaises(ValueError):
                    ls.request_lyrics("lookup", {"source":"netease","id":key})
            get.assert_not_called()

    def test_qq_and_netease(self):
        for src,key,response in [
            ('qq','ABCDEF01234567',{'code':0,'lyric':'[00:12.95]A&amp;B','trans':'[00:12.95]译文'}),
            ('netease','313131',{'code':200,'lrc':{'lyric':'[00:12.95]A&B'},'tlyric':{'lyric':'[00:12.95]译文'}})]:
            with patch.object(ls,'_fetch',return_value=response):
                v=ls.request_lyrics("lookup", {"source":src,"id":key})
                self.assertEqual(v['original'],'[00:12.95]A&B')
                self.assertEqual(v['translation'],'[00:12.95]译文')

    def test_no_result_or_blocked(self):
        with patch.object(ls,'_fetch',return_value={'code':200,'result':{'songCount':0}}):
            self.assertEqual(ls.request_lyrics("search",{"source":"netease","q":"空样本"}),{'songs':[]})
        with patch.object(ls,'_fetch',return_value={'code':403}):
            with self.assertRaises(ls.LookupFailed):
                ls.request_lyrics("search",{"source":"netease","q":"空样本"})

    def test_lrc_metadata_and_plain(self):
        reply={"id":4,"trackName":"样本","artistName":"甲","plainLyrics":"首段\n尾段","duration":155}
        with patch.object(ls,"_fetch",return_value=[reply,reply,{'id':2,'instrumental':True}]):
            items=ls.request_lyrics("search",{"source":"lrclib","q":"样本"})['songs']
            self.assertEqual(len(items),1)
            self.assertNotIn("plainLyrics",items[0])
            self.assertEqual(items[0]['type'],'纯文本')
        with patch.object(ls,'_fetch',return_value=reply):
            self.assertEqual(ls.request_lyrics('lookup',items[0])['original'],"首段\n尾段")


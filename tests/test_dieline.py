"""刀板图端点测试:0201 参数化 → SVG 预览 + DXF 下载(1:1 毫米)。

对齐 boxblanks 参考(免费参数化 FEFCO 刀板图,SVG/DXF 导出);复用 PackAgent structure 引擎。
"""
from app import app

client = app.test_client()


def test_dieline_0201_blank_size():
    """200×150×80 / B 楞 / 不补偿 Profile → 735×230 刀板。"""
    r = client.post("/api/dieline", json={"L_mm": 200, "W_mm": 150, "H_mm": 80, "flute": "B"})
    d = r.get_json()
    assert d["ok"]
    assert d["data"]["blank"] == [735.0, 230.0]
    assert d["data"]["n_crease"] == 12          # 完整闭合几何:4 竖 + 8 横(上下各4段绕开槽口)
    assert d["data"]["n_cut"] > 20
    assert d["data"]["flap_depth"] == 75.0      # W/2 = 150/2,供 3D 折叠预览
    assert d["data"]["glue_flap"] == 35.0
    assert "<svg" in d["data"]["svg"]
    assert d["data"]["dxf_url"].startswith("/api/dieline/download/")
    assert d["data"]["errors"] == []


def test_dieline_missing_dims():
    assert client.post("/api/dieline", json={"L_mm": 200}).status_code == 400


def test_dieline_min_size_guard():
    """最小面板/摇盖校验 → 400(确定性几何错误,不产刀板)。"""
    r = client.post("/api/dieline", json={"L_mm": 10, "W_mm": 10, "H_mm": 10})
    assert r.status_code == 400


def test_dieline_glue_flap_override():
    """粘口覆盖 Profile 默认:blank_w = glue + 2L + 2W。"""
    r = client.post("/api/dieline", json={"L_mm": 200, "W_mm": 150, "H_mm": 80, "glue_flap": 50})
    assert r.get_json()["data"]["blank"][0] == 50 + 2 * 200 + 2 * 150


def test_dieline_dxf_download():
    r = client.post("/api/dieline", json={"L_mm": 200, "W_mm": 150, "H_mm": 80})
    url = r.get_json()["data"]["dxf_url"]
    dl = client.get(url)
    assert dl.status_code == 200
    assert b"SECTION" in dl.data[:100] and b"ENDSEC" in dl.data  # ASCII DXF 结构
    assert b"CUT" in dl.data and b"CREASE" in dl.data            # CUT 红 / CREASE 蓝 图层


def test_dieline_download_missing():
    assert client.get("/api/dieline/download/nope.dxf").status_code == 404

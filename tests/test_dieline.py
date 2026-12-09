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


def test_dieline_types_endpoint():
    """盒型清单:0201 + 7 种折叠卡纸盒,含参数声明。"""
    d = client.get("/api/dieline/types").get_json()
    assert d["ok"]
    ids = [t["id"] for t in d["box_types"]]
    assert "FEFCO_0201" in ids and "RECTANGULAR" in ids and "SLEEVE" in ids
    rect = next(t for t in d["box_types"] if t["id"] == "RECTANGULAR")
    assert {"L_mm", "W_mm", "H_mm", "top_flap", "bottom_flap"} <= set(rect["params"])


def test_dieline_carton_rectangular():
    """矩形纸盒 100×80×150 → blank 宽 = 粘口 + 2*(depth+width) = 15+2*(100+80)=375。"""
    r = client.post("/api/dieline", json={
        "L_mm": 100, "W_mm": 80, "H_mm": 150,
        "box_type": "RECTANGULAR", "glue_flap": 15, "top_flap": 40, "bottom_flap": 40,
    })
    d = r.get_json()
    assert d["ok"]
    assert d["data"]["box_type"] == "FOLD_CARTON"
    assert d["data"]["blank"] == [375.0, 230.0]   # 15+2*(100+80), 40+150+40
    assert d["data"]["n_crease"] == 12
    assert "<svg" in d["data"]["svg"]
    assert d["data"]["errors"] == []


def test_dieline_carton_sleeve_no_flaps():
    """套筒无摇盖:无上下折线。"""
    r = client.post("/api/dieline", json={
        "L_mm": 100, "W_mm": 80, "H_mm": 150, "box_type": "SLEEVE", "glue_flap": 15,
    })
    d = r.get_json()
    assert d["ok"]
    assert d["data"]["blank"][1] == 150.0          # 仅 body 高
    assert d["data"]["n_crease"] == 4              # 1 粘口 + 3 面板间,无上下折线


def test_dieline_carton_mailer_5_panels():
    """邮递盒 5 面板:宽 = 粘口 + 2*0.45h + 2*w + h。"""
    r = client.post("/api/dieline", json={
        "L_mm": 100, "W_mm": 80, "H_mm": 150, "box_type": "MAILER", "glue_flap": 15,
    })
    d = r.get_json()
    assert d["ok"]
    assert d["data"]["blank"][0] == 15 + 2 * (0.45 * 150) + 2 * 80 + 150
    assert d["data"]["n_crease"] == 15             # 1+4+5+5


def test_dieline_carton_unknown_style():
    r = client.post("/api/dieline", json={"L_mm": 100, "W_mm": 80, "H_mm": 150, "box_type": "NO_SUCH"})
    assert r.status_code == 400


def test_dieline_reject_nan_inf():
    """NaN/inf 尺寸必须 400(否则生成非法刀板)。"""
    import math
    for v in (float("nan"), float("inf"), float("-inf")):
        assert client.post("/api/dieline", json={"L_mm": v, "W_mm": 150, "H_mm": 80}).status_code == 400
        assert client.post(
            "/api/dieline", json={"L_mm": 100, "W_mm": v, "H_mm": 150, "box_type": "RECTANGULAR"}
        ).status_code == 400


def test_dieline_reject_non_scalar_box_type():
    assert client.post("/api/dieline", json={"L_mm": 100, "W_mm": 80, "H_mm": 150, "box_type": ["x"]}).status_code == 400
    r = client.post("/api/dieline", json={"L_mm": 100, "W_mm": 80, "H_mm": 150, "box_type": ""})
    assert r.status_code == 400
    assert "未知盒型" in r.get_json()["error"]

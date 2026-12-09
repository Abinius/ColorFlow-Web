"""刀板图生成:盒型参数 → 0201 或折叠卡纸盒展开 DXF/SVG。

- FEFCO_0201(瓦楞):复用 PackAgent structure 引擎(完整 0201 闭合几何)作为几何事实源。
- 折叠卡纸盒(7 种 style):移植自 perspective-dieline-generator 的 createCarton,
  产出 PackAgent 兼容 DielineModel,走同一 render_svg/dxf_out 链路。
"""
from __future__ import annotations

import math

from packagent.structure import boxlib
from packagent.structure import validate as struct_validate
from packagent.structure.dxf_out import write_dxf
from packagent.structure.spec import BoxSpec
from packagent.structure.svg_out import render_svg

from services import carton

DEFAULT_PROFILE = "factory_a_v1"
DEFAULT_TEMPLATE = "0201_dev_1"
DEFAULT_GLUE_CARTON = 15.0

# box_type(大写) → carton style(小写)
CARTON_BOX_TYPES = {s.upper(): s for s in carton.STYLES}


def _pos_num(v, name):
    """正有限数校验:NaN/inf/非数值/≤0 一律拒绝(NaN 比较恒 False,会绕过 min 守卫)。"""
    try:
        f = float(v)
    except (TypeError, ValueError):
        raise ValueError(f"{name} 非数值") from None
    if not math.isfinite(f) or f <= 0:
        raise ValueError(f"{name} 必须为正有限数")
    return f


def _panels_3d(ann):
    """从 annotations 提取 3D 折叠描述符:面板宽序列 + 摇盖深 + 高 + 颜色主题。

    展开态(p=0)与平面刀板稿拓扑一致:面板沿 X 依次排列,上下摇盖深度来自 flap_depth。
    制造尺寸 mfg=[a,b,c]:0201/普通卡纸盒面板宽 [a,b,a,b]、高 c;邮递盒 5 面板
    [0.45c,b,c,b,0.45c]。theme 驱动前端配色(瓦楞/各卡纸盒型不同)。
    """
    a, b, c = (float(x) for x in ann["manufacturing_dims_mm"])
    flap = float(ann.get("flap_depth_mm") or 0)
    glue = float(ann.get("glue_flap_mm") or 0)
    box_type = ann.get("box_type")
    style = ann.get("style")
    if box_type == "FEFCO_0201":
        widths, theme = [a, b, a, b], "corrugated"
    elif style == "mailer":
        widths, theme = [0.45 * c, b, c, b, 0.45 * c], "mailer"
    else:
        widths, theme = [a, b, a, b], (style or "carton")
    return {
        "height": c,
        "glue": glue,
        "flap": flap,
        "widths": widths,
        "theme": theme,
    }


def build_dieline(
    L,
    W,
    H,
    *,
    flute="B",
    box_type="FEFCO_0201",
    glue_flap=None,
    profile_id=DEFAULT_PROFILE,
    material="corrugated",
    gsm=None,
    dimension_semantics="inner",
    top_flap=None,
    bottom_flap=None,
):
    """盒型参数 → (DielineModel, profile, svg_text)。

    FEFCO_0201:L/W/H 为内尺寸 mm;glue_flap 可覆盖 Profile 默认;规则来自 FactoryProfile。
    折叠卡纸盒:L=depth、W=width、H=height(长宽高),style 由 box_type 决定;
    top_flap/bottom_flap 缺省取 depth/2。
    """
    if not isinstance(box_type, str):
        raise ValueError("box_type 非法")
    if box_type != "FEFCO_0201" and box_type not in CARTON_BOX_TYPES:
        raise ValueError(f"未知盒型 {box_type!r}")
    L, W, H = _pos_num(L, "L_mm"), _pos_num(W, "W_mm"), _pos_num(H, "H_mm")

    if box_type in CARTON_BOX_TYPES:
        style = CARTON_BOX_TYPES[box_type]
        model = carton.build_carton(
            float(W), float(H), float(L),
            style=style,
            glue_flap=float(glue_flap) if glue_flap else DEFAULT_GLUE_CARTON,
            top_flap=float(top_flap) if top_flap else None,
            bottom_flap=float(bottom_flap) if bottom_flap else None,
        )
        model.annotations["panels_3d"] = _panels_3d(model.annotations)
        return model, {}, render_svg(model)

    profile = boxlib.load_profile(profile_id)
    if glue_flap:
        profile = {
            **profile,
            "rules": {**(profile.get("rules") or {}), "glue_flap_mm": float(glue_flap)},
        }
    spec = BoxSpec(
        box_type=box_type,
        L_mm=float(L),
        W_mm=float(W),
        H_mm=float(H),
        dimension_semantics=dimension_semantics,
        material=material,
        flute=flute,
        gsm=gsm,
        template_version=DEFAULT_TEMPLATE,
        profile=profile,
    )
    model = boxlib.build_dieline(spec)
    model = struct_validate.validate_dieline(model, profile)
    model.annotations["panels_3d"] = _panels_3d(model.annotations)
    return model, profile, render_svg(model)

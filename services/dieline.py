"""刀板图生成:盒型参数 → 0201 展开 DXF/SVG。

结合 boxblanks.com 参考(免费参数化 FEFCO/ECMA 刀板图生成器,SVG/DXF/1:1 PDF 导出,无需注册):
本模块复用 PackAgent structure 引擎(完整 0201 闭合几何)作为几何事实源,不另起炉灶。
"""
from __future__ import annotations

from packagent.structure import boxlib
from packagent.structure import validate as struct_validate
from packagent.structure.dxf_out import write_dxf
from packagent.structure.spec import BoxSpec
from packagent.structure.svg_out import render_svg

DEFAULT_PROFILE = "factory_a_v1"
DEFAULT_TEMPLATE = "0201_dev_1"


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
):
    """盒型参数 → (DielineModel, profile, svg_text)。

    L/W/H 为内尺寸 mm;glue_flap 可覆盖 Profile 默认;其余规则(开槽/最小面板/楞向)
    均来自版本化 FactoryProfile,不在代码里写死。
    """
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
    return model, profile, render_svg(model)

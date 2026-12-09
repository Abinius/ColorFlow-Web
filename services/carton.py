"""折叠卡纸盒刀板(Folding carton)几何——移植自 perspective-dieline-generator 的 createCarton。

参考仓库一个参数化生成器 + style 开关,覆盖 7 种折叠卡纸盒:
  rectangular / cube / straight_tuck / reverse_tuck / sleeve / mailer / triangular
产出与 PackAgent 一致的 DielineModel(segments CUT/CREASE + bbox + net_blank_area + annotations),
复用 packagent.structure 的 render_svg / dxf_out,保持同一导出链路。

坐标约定(与参考一致,y 向下):x=0 为粘口外缘,panel 从左到右,
body 高 [topFlap, topFlap+height],上摇盖 y∈[0,topFlap],下摇盖 y∈[bodyBottom, +bottomFlap]。
"""
from __future__ import annotations

import math

from packagent.structure.spec import DielineModel, Segment, signed_area

STYLES = ("rectangular", "cube", "straight_tuck", "reverse_tuck", "sleeve", "mailer", "triangular")

# 摇盖锥度上限(参考: panelWidth*0.18, 上限 8mm)
_MAX_TAPER = 8.0


def _taper(panel_width: float) -> float:
    return min(panel_width * 0.18, _MAX_TAPER)


def _build_ring(
    panels: list[tuple[float, float]],
    height: float,
    top_flap: float,
    bottom_flap: float,
    *,
    glue: float,
    triangular: bool = False,
    reverse_bottom: bool = False,
    mailer: bool = False,
) -> tuple[list[tuple[float, float]], list[Segment]]:
    """构造外轮廓 ring(闭合)+ CUT 段;panels 为 (width, role_index)。"""
    # 各 panel 的 x 起点
    sx = []
    x = glue
    for w, _ in panels:
        sx.append(x)
        x += w
    body_end = x
    body_y = top_flap
    body_bot = top_flap + height
    top_b = body_y - top_flap          # 0
    bot_b = body_bot + bottom_flap

    creases: list[Segment] = []
    # 粘口压线(glue fold) + 面板间竖向压线
    creases.append(Segment((glue, body_y), (glue, body_bot), "CREASE", {"role": "glue_joint"}))
    for i in range(1, len(panels)):
        creases.append(Segment((sx[i], body_y), (sx[i], body_bot), "CREASE", {"role": "panel_joint"}))

    ring: list[tuple[float, float]] = []

    # 上边缘:从左到右,越过每个上摇盖
    if top_flap > 0:
        for i, (w, _) in enumerate(panels):
            inset = _taper(w) if (triangular or (not mailer and i % 2 == 0)) else 0.0
            ring.append((sx[i], body_y))
            if triangular:
                ring.append((sx[i] + w / 2, top_b))
            else:
                ring.append((sx[i] + inset, top_b))
                ring.append((sx[i] + w - inset, top_b))
            ring.append((sx[i] + w, body_y))
    else:
        ring += [(glue, body_y), (body_end, body_y)]

    # 右边缘
    ring.append((body_end, body_bot))

    # 下边缘:从右到左,越过每个下摇盖
    if bottom_flap > 0:
        for i in range(len(panels) - 1, -1, -1):
            w, _ = panels[i]
            base = _taper(w) if (triangular or (not mailer and i % 2 == 0)) else 0.0
            bi = (_taper(w) if (reverse_bottom and i % 2 == 1) else base)
            ring.append((sx[i] + w, body_bot))
            ring.append((sx[i] + w - bi, bot_b))
            ring.append((sx[i] + bi, bot_b))
            ring.append((sx[i], body_bot))
    else:
        ring.append((body_end, body_bot))
        ring.append((glue, body_bot))

    # 粘口(左侧梯形,从 body 底部到顶部)
    ring.append((glue, body_bot))
    ring.append((0.0, body_bot - 5.0))
    ring.append((0.0, body_y + 5.0))
    ring.append((glue, body_y))

    # 水平压线:上下折线(每个 panel 一条)
    if top_flap > 0:
        for i, (w, _) in enumerate(panels):
            creases.append(Segment((sx[i], body_y), (sx[i] + w, body_y), "CREASE", {"role": "flap_fold_top"}))
            creases.append(Segment((sx[i], body_bot), (sx[i] + w, body_bot), "CREASE", {"role": "flap_fold_bottom"}))
    return ring, creases


def build_carton(
    width: float,
    height: float,
    depth: float,
    *,
    style: str = "rectangular",
    glue_flap: float = 15.0,
    top_flap: float | None = None,
    bottom_flap: float | None = None,
) -> DielineModel:
    style = style or "rectangular"
    if style not in STYLES:
        raise ValueError(f"未知折叠卡纸盒 style: {style!r},可用: {list(STYLES)}")
    if style == "cube":
        height = depth = width
    if style == "sleeve":
        top_flap = bottom_flap = 0.0
    if top_flap is None:
        top_flap = depth * 0.5
    if bottom_flap is None:
        bottom_flap = depth * 0.5
    if min(width, height, depth) <= 0 or glue_flap <= 0 or not math.isfinite(glue_flap):
        raise ValueError("尺寸与粘口必须为正")
    if not all(math.isfinite(x) for x in (width, height, depth, top_flap, bottom_flap)):
        raise ValueError("尺寸必须为有限数")
    if top_flap < 0 or bottom_flap < 0:
        raise ValueError("摇盖深度不可为负")

    mailer = style == "mailer"
    triangular = style == "triangular"
    reverse_bottom = style == "reverse_tuck"
    if mailer:
        panels = [(height * 0.45, 0), (width, 1), (height, 2), (width, 3), (height * 0.45, 4)]
    else:
        panels = [(depth, 0), (width, 1), (depth, 2), (width, 3)]

    ring, creases = _build_ring(
        panels, height, float(top_flap), float(bottom_flap),
        glue=glue_flap, triangular=triangular, reverse_bottom=reverse_bottom, mailer=mailer,
    )
    # 去重相邻重复点
    clean: list[tuple[float, float]] = []
    for p in ring:
        if not clean or clean[-1] != p:
            clean.append(p)
    if clean and clean[0] == clean[-1]:
        clean.pop()

    cut = [Segment(a, b, "CUT", {"role": "outer_contour"}) for a, b in zip(clean, clean[1:] + clean[:1])]
    segments = cut + creases

    minx = min(p[0] for p in clean)
    miny = min(p[1] for p in clean)
    maxx = max(p[0] for p in clean)
    maxy = max(p[1] for p in clean)
    blank_w = maxx - minx
    blank_h = maxy - miny

    annotations = {
        "units": "mm",
        "box_type": "FOLD_CARTON",
        "style": style,
        "template_version": "fold_carton_v1",
        "profile_id": "folding_carton",
        "dimension_semantics": "inner",
        "inner_dims_mm": [depth, width, height],
        "manufacturing_dims_mm": [depth, width, height],
        "flap_depth_mm": float(top_flap),
        "glue_flap_mm": glue_flap,
        "expected_blank_mm": [blank_w, blank_h],
        "material": "cardboard",
        "grain_direction": "grain_parallel_to_L",
        "closure": style,
    }
    return DielineModel(
        segments=segments,
        layers=["CUT", "CREASE"],
        bbox=(minx, miny, maxx, maxy),
        net_blank_area=abs(signed_area(clean)),
        layout_footprint=(blank_w, blank_h),
        grain_direction="grain_parallel_to_L",
        warnings=[],
        errors=[],
        annotations=annotations,
    )

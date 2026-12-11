# ColorFlow Web - AI 矢量描图 + Pantone 色彩管理

from flask import Flask, render_template, request, jsonify, Response, send_file
import os
import base64
import io
import tempfile
import logging
import time
import threading
import uuid

from services.dieline import build_dieline, DEFAULT_PROFILE, write_dxf

from PIL import Image
from colorflow_sdk import ColorFlowSDK
from colorflow_sdk.exceptions import ValidationError
from mcp_print.tools.colors import pantone_to_cmyk

app = Flask(__name__, template_folder="templates", static_folder="static")
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024  # 10MB

# === 日志配置：便于排查 "Failed to fetch" 等异常 ===
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("colorflow")

# === CORS 支持：允许浏览器跨域请求（解决 "TypeError: Failed to fetch"） ===
@app.after_request
def add_cors_headers(response):
    """为所有响应添加 CORS 头，允许浏览器跨域访问 API"""
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = (
        "Content-Type, x-api-key, Authorization"
    )
    return response


@app.before_request
def handle_preflight():
    """处理 CORS preflight OPTIONS 请求"""
    if request.method == "OPTIONS":
        return Response(status=204)

# Initialize SDK（output_dir 可通过 COLORFLOW_OUTPUT_DIR 环境变量覆盖）
sdk = ColorFlowSDK(output_dir=os.getenv("COLORFLOW_OUTPUT_DIR", "/tmp/colorflow-output"))

_START_TIME = time.time()  # 进程启动时间戳（供 /healthz 上报 uptime）


@app.route("/healthz", methods=["GET"])
def healthz():
    """轻量健康检查：返回 200 表示进程存活。

    不触发 SDK/抠图模型加载（避免探针拖慢冷启动），仅检查进程级依赖导入。
    Docker HEALTHCHECK / K8s livenessProbe / readinessProbe 可直接使用。
    该端点不经 /api/* 鉴权，供负载均衡 / 容器编排探针访问。
    """
    checks = {}
    try:
        import colorflow_sdk  # noqa: F401
        checks["colorflow_sdk"] = True
    except Exception as e:
        checks["colorflow_sdk"] = str(e)
    try:
        import rembg  # noqa: F401
        checks["rembg"] = True
    except Exception as e:
        checks["rembg"] = str(e)
    try:
        import reportlab  # noqa: F401
        checks["reportlab"] = True
    except Exception as e:
        checks["reportlab"] = str(e)
    return jsonify({
        "status": "ok",
        "pid": os.getpid(),
        "uptime_s": round(time.time() - _START_TIME, 1),
        "checks": checks,
    })


# 允许的图片类型
ALLOWED_CONTENT_TYPES = {"image/png", "image/jpeg", "image/webp", "image/bmp"}

# API Key 认证：通过 KeyStore 管理（支持从 UI 生成/撤销）；COLORFLOW_API_KEY 环境变量向后兼容
from colorflow_keys import keystore

# Key 管理端点白名单（不需要已有 key 即可访问 — bootstrap 模式）
_KEY_MGMT_PATHS = {"/api/keys/generate", "/api/keys"}


@app.before_request
def require_api_key():
    """保护 /api/* 路由：已配置 Key 时，请求必须携带正确的 x-api-key 头。"""
    if not request.path.startswith("/api/"):
        return  # 页面 / 与静态资源保持公开

    # Key 管理端点的特殊处理
    if request.path in _KEY_MGMT_PATHS:
        # 如果还没有任何 key → 允许首次生成（bootstrap）
        if not keystore.has_any():
            return
        # 已有 key → 必须携带有效 key 才能管理
        api_key = request.headers.get("x-api-key", "")
        if keystore.verify(api_key):
            return
        return jsonify({"error": "Unauthorized: missing or invalid API key"}), 401

    # 普通业务端点
    if not keystore.has_any():
        return  # 无 key → 开放（本地开发模式）

    api_key = request.headers.get("x-api-key", "")
    if keystore.verify(api_key):
        return
    return jsonify({"error": "Unauthorized: missing or invalid API key"}), 401


def _int_arg(value, default):
    """解析 int 表单/查询参数，非法值返回默认值（不抛异常）"""
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _float_arg(value, default):
    """解析 float 表单/查询参数，非法值返回默认值"""
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _require_hex(hex_color):
    """校验 HEX 颜色格式（#RRGGBB），非法则返回 None"""
    if not hex_color:
        return None
    if not hex_color.startswith("#"):
        hex_color = "#" + hex_color
    if len(hex_color) != 7:
        return None
    try:
        int(hex_color[1:], 16)
    except ValueError:
        return None
    return hex_color.upper()


def _get_uploaded_image():
    """校验并读取上传图片（魔数校验，不信任浏览器 Content-Type）。

    Returns:
        (image_bytes, image_format) 成功；失败时返回 (None, (error_response, status))。
    """
    if "image" not in request.files:
        return None, (jsonify({"error": "No image provided"}), 400)

    file = request.files["image"]
    if not file.filename:
        return None, (jsonify({"error": "Empty file"}), 400)

    raw = file.read()
    if not raw:
        return None, (jsonify({"error": "Empty file"}), 400)

    # 魔数校验：以文件头判断真实格式，不信任浏览器声明的 Content-Type
    image_format = _sniff_image_format(raw)
    if image_format is None:
        return None, (
            jsonify({"error": "Unsupported file type: not a valid PNG/JPEG/WebP/BMP"}),
            415,
        )
    return (raw, image_format), None


# 文件头魔数（前几个字节即可判定真实格式）
_MAGIC_BYTES = {
    b"\x89PNG": "png",
    b"\xff\xd8\xff": "jpeg",
    b"RIFF": "webp",   # WebP 以 RIFF....WEBP 开头
    b"BM": "bmp",
}


def _sniff_image_format(raw: bytes):
    """根据文件头魔数判定图片格式，无法识别返回 None。"""
    for magic, fmt in _MAGIC_BYTES.items():
        if raw.startswith(magic):
            # WebP 需进一步确认第 8-12 字节为 WEBP
            if fmt == "webp" and raw[8:12] != b"WEBP":
                continue
            return fmt
    return None


def _trace_parameters():
    """从表单读取描图参数（非法值回退默认值）"""
    # mode 由 SDK 校验（仅接受 color/grey/human），非法值由 SDK 抛 ValidationError → 400
    mode = request.form.get("mode", "color").strip() or "color"

    colormode = request.form.get("colormode", "rgb8").strip() or "rgb8"
    VALID_COLORMODES = ("rgb8", "rgb16", "mono", "grey", "grey16")
    if colormode not in VALID_COLORMODES:
        colormode = "rgb8"

    hierarchical = request.form.get("hierarchical", "stacked").strip() or "stacked"
    VALID_HIER = ("flat", "stacked")
    if hierarchical not in VALID_HIER:
        hierarchical = "stacked"

    lt_raw = request.form.get("length_threshold", "").strip()
    if lt_raw == "":
        length_threshold = 2.0
    else:
        try:
            length_threshold = max(0.1, min(100.0, float(lt_raw)))
        except (ValueError, TypeError):
            length_threshold = 2.0

    return {
        "mode": mode,
        "colormode": colormode,
        "hierarchical": hierarchical,
        "length_threshold": length_threshold,
        "filter_speckle": _int_arg(request.form.get("filter_speckle"), 4),
        "color_precision": _int_arg(request.form.get("color_precision"), 6),
        "layer_difference": _int_arg(request.form.get("layer_difference"), 64),
        "corner_threshold": _int_arg(request.form.get("corner_threshold"), 60),
        "path_precision": _int_arg(request.form.get("path_precision"), 7),
        "ignore_white": request.form.get("ignore_white", "0") in ("1", "true", "yes"),
    }


# === 忽略白色：SVG 后处理 ===
#
# VTracer 不支持透明 PNG（alpha 像素会被压成黑色，见 colorflow_sdk/cutout.py
# composite_on_background 注释），因此「先把输入图白色抠掉再描」走不通。
# 但 VTracer 输出的 SVG 自身没有显式 background，白色区域其实是一个
# fill="rgb(255,255,255)" 的底层 <path>——把它移除，SVG 自然就透明。
#
# 容差默认 16：JPEG 压缩会让纯白背景变成 #F0F0F0 上下，需要一定宽容度。
import re as _re
import xml.etree.ElementTree as _ET

_ET.register_namespace("", "http://www.w3.org/2000/svg")
_ET.register_namespace("xlink", "http://www.w3.org/1999/xlink")

_RGB_RE = _re.compile(r"rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)", _re.I)
_HEX_RE = _re.compile(r"#([0-9a-f]{3}|[0-9a-f]{6})\b", _re.I)


def _parse_svg_color(value):
    """解析 'rgb(R,G,B)' / '#RRGGBB' / '#RGB' / 'white' → (R,G,B) 元组；不支持的格式返回 None"""
    if not value:
        return None
    v = value.strip().lower()
    if v == "white":
        return (255, 255, 255)
    m = _RGB_RE.match(v)
    if m:
        return (int(m.group(1)), int(m.group(2)), int(m.group(3)))
    m = _HEX_RE.match(v)
    if m:
        h = m.group(1)
        if len(h) == 3:
            h = "".join(c * 2 for c in h)
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
    return None


def _strip_white_paths(svg_bytes, tolerance=16):
    """移除 SVG 中 fill 为白色 / 近白（容差内）的 path 元素，返回新字节"""
    try:
        root = _ET.fromstring(svg_bytes)
    except _ET.ParseError:
        return svg_bytes  # 解析失败 → 原样返回，不影响主流程

    def is_near_white(v):
        c = _parse_svg_color(v)
        return c is not None and all(ch >= 255 - tolerance for ch in c)

    for parent in root.iter():
        to_remove = [ch for ch in parent if is_near_white(ch.get("fill", ""))]
        for ch in to_remove:
            parent.remove(ch)

    out = io.BytesIO()
    _ET.ElementTree(root).write(out, encoding="utf-8", xml_declaration=True)
    return out.getvalue()


@app.route("/")
def index():
    resp = render_template("index.html", rembg_models=rembg_models_with_availability())
    # no-cache：改版后浏览器不再显示旧页面（开发清单 P1-2.1）
    return Response(resp, headers={
        "Cache-Control": "no-cache, no-store, must-revalidate",
        "Pragma": "no-cache",
        "Expires": "0",
    })


@app.route("/api/health", methods=["GET"])
def health_check():
    """健康检查：返回服务状态"""
    return jsonify({
        "status": "ok",
        "version": "1.0",
    })


# VTracer mode 只接受 color / grey / human；抠图模式内部强制走 color 描图
# colormode 已加入透传：SDK 在输入侧用 ImageOps 补偿（灰度/二值/posterize）
_TRACE_SDK_KEYS = (
    "filter_speckle",
    "color_precision",
    "layer_difference",
    "corner_threshold",
    "path_precision",
    "colormode",
    "hierarchical",
    "length_threshold",
)


def _trace_svg(image_bytes, image_format, params):
    """按参数生成 SVG 字节：mode=cutout 走 rembg 抠图+描图，否则走 VTracer 描图。

    抠图时自动去除白色底层路径（rembg 输出为透明底 PNG，SDK 会先合成白底再
    描图，需后处理去掉白底），因此忽略 ignore_white 开关（必然透明）。
    """
    mode = params.get("mode", "color")
    ignore_white = params.pop("ignore_white", False)

    if mode == "cutout":
        trace_kwargs = {k: params[k] for k in _TRACE_SDK_KEYS if k in params}
        trace_kwargs["mode"] = "color"  # VTracer 不接受 cutout
        # 抠图精度参数
        cutout_params = _cutout_parameters()
        cutout_model = cutout_params.pop("model", "silueta")
        rgba = _rembg_cutout(image_bytes, model=cutout_model, **cutout_params)

        white_bg = Image.new("RGB", rgba.size, (255, 255, 255))
        white_bg.paste(rgba, mask=rgba.split()[3])
        flat_buf = io.BytesIO()
        white_bg.save(flat_buf, format="PNG")
        svg_bytes = sdk.trace_bytes(flat_buf.getvalue(), image_format="png", **trace_kwargs)
        return _strip_white_paths(svg_bytes), True  # 抠图恒透明
    else:
        svg_bytes = sdk.trace_bytes(
            image_bytes,
            image_format=image_format,
            **params,
        )
        if ignore_white:
            svg_bytes = _strip_white_paths(svg_bytes)
        return svg_bytes, False


# === rembg 抠图（session 缓存） ===
#
# 背景：cutout_image() 每次调用都会 new_session() 重新加载 42MB ONNX 模型，
# 在服务器上会导致每次抠图耗时数秒 + 内存峰值高，低配服务器易超时/崩溃，
# 前端表现为 "TypeError: Failed to fetch"（连接被重置，不是 HTTP 错误）。
# 解决：全局缓存 rembg session，模型只加载一次，后续请求直接复用。

_rembg_sessions: dict = {}
_rembg_session_errors: dict = {}  # 模型名 -> (异常, 失败时间戳)
_rembg_session_lock = threading.Lock()
_REMBG_RETRY_AFTER_SECONDS = 15  # 可恢复失败后重试间隔（模型文件就位/网络恢复后自动生效）


def _is_deterministic_failure(e: Exception) -> bool:
    """确定性失败（重试无意义）：模型不受支持 / 无 session 类。"""
    msg = str(e).lower()
    return "not supported" in msg or "no session class" in msg


_rembg_imported = None
_rembg_import_lock = threading.Lock()


def _rembg_import():
    """导入并返回 (remove, new_session)：线程安全，且只导入一次。

    两个坑在冻结环境里都踩到过：
      1) `from rembg import remove` 会把真实错误盖成一句
         "cannot import name 'remove' from 'rembg'"；
      2) rembg 首次导入很慢（要拉 onnxruntime / pymatting / numba，实测数秒），
         而流水线会**并发**发起请求，后到的线程会看到半初始化的 rembg.bg 模块，
         同样报 "cannot import name 'remove' from 'rembg.bg'"。
    所以这里：加锁串行化首次导入；子模块导入失败时回退到包属性（同一个函数对象）。
    """
    global _rembg_imported
    if _rembg_imported is not None:
        return _rembg_imported

    with _rembg_import_lock:
        if _rembg_imported is not None:  # 双检：等锁期间可能已被其它线程导入
            return _rembg_imported
        try:
            from rembg.bg import remove
            from rembg.session_factory import new_session
        except Exception:
            logger.exception("导入 rembg 子模块失败，回退到包属性")
            import rembg

            logger.error(
                "rembg 模块状态: __file__=%s 是包=%s 有 remove=%s 有 new_session=%s",
                getattr(rembg, "__file__", None),
                hasattr(rembg, "__path__"),
                hasattr(rembg, "remove"),
                hasattr(rembg, "new_session"),
            )
            remove = rembg.remove
            new_session = rembg.new_session
        _rembg_imported = (remove, new_session)
        logger.info("rembg 导入完成: remove=%r new_session=%r", remove, new_session)
        return _rembg_imported


def _get_rembg_session(model="silueta"):
    """获取（并缓存）rembg session，按模型名分表缓存，避免每次请求重新加载。

    失败处理分两类：
      - 确定性失败（模型不支持）：永久缓存，重试无意义；
      - 可恢复失败（模型文件缺失 / 网络下载超时等）：按冷却期重试，
        模型文件就位或网络恢复后自动成功，不再永久卡在错误状态。
    """
    with _rembg_session_lock:
        if model in _rembg_sessions:
            return _rembg_sessions[model]

        cached = _rembg_session_errors.get(model)
        if cached:
            exc, failed_at = cached
            if _is_deterministic_failure(exc) or time.time() - failed_at < _REMBG_RETRY_AFTER_SECONDS:
                raise exc
            # 冷却期已过 → 落入下方重新尝试加载
            _rembg_session_errors.pop(model, None)

        new_session = _rembg_import()[1]

        try:
            _rembg_sessions[model] = new_session(model)
            _rembg_session_errors.pop(model, None)  # 加载成功则清除历史错误
            return _rembg_sessions[model]
        except Exception as e:
            _rembg_session_errors[model] = (e, time.time())
            raise


def _rembg_cutout(image_bytes, model="silueta", **kwargs):
    """位图字节 → rembg 抠图 → 透明底 RGBA PIL Image（复用缓存 session，精度参数透传）"""
    remove = _rembg_import()[0]

    session = _get_rembg_session(model)
    result = remove(image_bytes, session=session, **kwargs)
    return _bio_open_rgba(result)


# rembg 支持的模型（剔除需下载才能用/需 API 的模型）。是否**本地可用**由
# _rembg_model_available 判断：随包附带、用户模型目录或 rembg 缓存里有 .onnx 才算可用；
# 没有则会尝试联网下载（u2net_human_seg 约 168MB），冻结环境常常下不动。
REMBG_MODELS = [
    ("silueta", "通用 · 快速"),
    ("u2net_human_seg", "人像 · 精细"),
]


def _rembg_model_dir():
    """rembg 查找与下载模型的目录（与 rembg 内部取值一致）。

    默认落到随包 models/（serve.py / start.bat 同约定）：模型已随包且目录可写；
    用户主目录在部分受限环境被拦，故不默认 ~/.u2net。
    """
    if os.environ.get("U2NET_HOME"):
        return os.environ["U2NET_HOME"]
    bundled = os.path.join(os.path.dirname(os.path.abspath(__file__)), "models")
    return bundled if os.path.isdir(bundled) else os.path.expanduser("~/.u2net")


def _rembg_model_available(name):
    """模型文件是否已在本地。不在则需联网下载，失败时要给出可操作的提示。"""
    try:
        return os.path.isfile(os.path.join(_rembg_model_dir(), f"{name}.onnx"))
    except Exception:
        return False


def rembg_models_with_availability():
    """给前端用的模型清单：[{id, label, available}]"""
    return [
        {"id": mid, "label": label, "available": _rembg_model_available(mid)}
        for mid, label in REMBG_MODELS
    ]


def _cutout_parameters():
    """从表单读取抠图精度参数（非法值回退 rembg 默认值）"""
    # 模型名校验：非法模型回退 silueta
    model = request.form.get("model", "silueta").strip() or "silueta"
    VALID_REMBG_MODELS = {m[0] for m in REMBG_MODELS}
    if model not in VALID_REMBG_MODELS:
        model = "silueta"

    params = {
        "model": model,
        "alpha_matting": request.form.get("alpha_matting", "0") in ("1", "true", "yes"),
        "alpha_matting_foreground_threshold": _int_arg(
            request.form.get("alpha_matting_foreground_threshold"), 240
        ),
        "alpha_matting_background_threshold": _int_arg(
            request.form.get("alpha_matting_background_threshold"), 10
        ),
        "alpha_matting_erode_size": _int_arg(
            request.form.get("alpha_matting_erode_size"), 10
        ),
        "decontaminate": request.form.get("decontaminate", "0") in ("1", "true", "yes"),
        "post_process_mask": request.form.get("post_process_mask", "0") in ("1", "true", "yes"),
    }
    params["alpha_matting_foreground_threshold"] = max(10, min(255, params["alpha_matting_foreground_threshold"]))
    params["alpha_matting_background_threshold"] = max(0, min(245, params["alpha_matting_background_threshold"]))
    params["alpha_matting_erode_size"] = max(1, min(20, params["alpha_matting_erode_size"]))
    return params


def _bio_open_rgba(data):
    return Image.open(io.BytesIO(data)).convert("RGBA")


@app.route("/api/cutout", methods=["POST"])
def cutout_api():
    """位图抠图：上传图片 → rembg 移除背景 → 透明 PNG（base64）"""
    upload, err = _get_uploaded_image()
    if err:
        return err

    image_bytes, _image_format = upload

    params = _cutout_parameters()
    model = params.pop("model", "silueta")

    try:
        rgba = _rembg_cutout(image_bytes, model=model, **params)  # 复用缓存 session + 精度参数
        buf = io.BytesIO()
        rgba.save(buf, format="PNG")
        png_bytes = buf.getvalue()
        return jsonify(
            {
                "success": True,
                "png_base64": base64.b64encode(png_bytes).decode("utf-8"),
                "size": len(png_bytes),
                "width": rgba.width,
                "height": rgba.height,
                "model": model,
            }
        )
    except ValidationError as e:
        return jsonify({"error": str(e)}), 400
    except (ValueError, OSError) as e:
        err = str(e)
        if "No session class" in err:
            return jsonify({"error": f"模型 '{model}' 在当前 rembg 版本中不受支持，请换用 silueta"}), 500
        if "Invalid argument" in err or "Errno 22" in err:
            return jsonify({"error": f"模型 '{model}' 加载失败（可能缓存损坏），建议换用 silueta 或重启服务"}), 500
        return jsonify({"error": err}), 500
    except Exception as e:
        err = str(e)
        # 模型没随包附带时会先尝试联网下载；下载失败（无网络/超时）必须给出可操作的提示，
        # 否则用户只能看到一句底层异常（例如 numba 的 locator 报错）
        if not _rembg_model_available(model):
            return (
                jsonify(
                    {
                        "error": (
                            f"模型 '{model}' 本地不存在，自动下载失败：{err}。"
                            f"可改用 silueta，或手动把 {model}.onnx 放到 {_rembg_model_dir()} 后重试"
                        )
                    }
                ),
                500,
            )
        return jsonify({"error": err}), 500


@app.route("/api/cutout/models", methods=["GET"])
def cutout_models_api():
    """抠图模型清单与本地可用性（前端据此禁用未下载的模型）"""
    return jsonify({
        "models": rembg_models_with_availability(),
        "model_dir": _rembg_model_dir(),
    })


@app.route("/api/trace", methods=["POST"])
def trace_image():
    """位图 → SVG 矢量描图（mode=cutout 时为抠图）"""
    upload, err = _get_uploaded_image()
    if err:
        return err

    image_bytes, image_format = upload
    params = _trace_parameters()

    try:
        svg_bytes, _is_cutout = _trace_svg(image_bytes, image_format, params)
        # Return as base64 for easier JS handling
        b64 = base64.b64encode(svg_bytes).decode("utf-8")
        return jsonify(
            {
                "success": True,
                "svg_base64": b64,
                "size": len(svg_bytes),
            }
        )
    except ValidationError as e:
        logger.warning("trace_image 参数校验失败: %s", e)
        return jsonify({"error": str(e)}), 400
    except (ValueError, OSError) as e:
        err = str(e)
        model = request.form.get("model", "silueta").strip() or "silueta"
        if "No session class" in err:
            return jsonify({"error": f"模型 '{model}' 在当前 rembg 版本中不受支持，请换用 silueta"}), 500
        if "Invalid argument" in err or "Errno 22" in err:
            return jsonify({"error": f"模型 '{model}' 加载失败（可能缓存损坏），建议换用 silueta 或重启服务"}), 500
        logger.exception("trace_image 描图失败")
        return jsonify({"error": err}), 500
    except Exception as e:
        logger.exception("trace_image 描图失败（可能导致浏览器 Failed to fetch）")
        return jsonify({"error": f"描图失败: {type(e).__name__}"}), 500


@app.route("/api/trace/colors", methods=["POST"])
def trace_colors():
    """一键流水线：位图 → SVG → 提取主色 → Pantone 匹配（含 ΔE）"""
    upload, err = _get_uploaded_image()
    if err:
        return err

    image_bytes, image_format = upload
    params = _trace_parameters()

    try:
        svg_bytes, _is_cutout = _trace_svg(image_bytes, image_format, params)
    except ValidationError as e:
        return jsonify({"error": str(e)}), 400
    except (ValueError, OSError) as e:
        err = str(e)
        model = request.form.get("model", "silueta").strip() or "silueta"
        if "No session class" in err:
            return jsonify({"error": f"模型 '{model}' 在当前 rembg 版本中不受支持，请换用 silueta"}), 500
        if "Invalid argument" in err or "Errno 22" in err:
            return jsonify({"error": f"模型 '{model}' 加载失败（可能缓存损坏），建议换用 silueta 或重启服务"}), 500
        return jsonify({"error": err}), 500
    except Exception as e:
        return jsonify({"error": str(e)}), 500

    try:
        from services.pipeline import build_palette
        palette = build_palette(svg_bytes, top_n=5)
        return jsonify({
            "success": True,
            "svg_base64": base64.b64encode(svg_bytes).decode("utf-8"),
            "size": len(svg_bytes),
            "palette": palette,
            "color_count": len(palette),
        })
    except Exception as e:
        app.logger.exception("trace_colors 调色板构建失败")
        return jsonify({"error": f"调色板构建失败: {type(e).__name__}"}), 500


@app.route("/api/pantone/match", methods=["POST"])
def match_pantone():
    """HEX → Pantone 匹配"""
    data = request.get_json()
    if not data:
        return jsonify({"error": "Invalid JSON body"}), 400
    hex_color = _require_hex(data.get("hex_color", "").strip())
    if not hex_color:
        return jsonify({"error": "Invalid hex_color. Expected format: #RRGGBB"}), 400

    try:
        from services.color_match import match as pantone_match
        matches = pantone_match(hex_color)
        return jsonify({"success": True, "matches": matches})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/pantone/lookup", methods=["GET"])
def pantone_lookup():
    """Pantone 名称精确查询"""
    name = request.args.get("name", "").strip()
    if not name:
        return jsonify({"error": "No name provided"}), 400

    try:
        result = pantone_to_cmyk(name)
        return jsonify(
            {
                "success": True,
                "result": result,
            }
        )
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/pantone/colors", methods=["GET"])
def list_colors():
    """获取所有 Pantone 颜色（分页）"""
    page = _int_arg(request.args.get("page"), 1)
    limit = _int_arg(request.args.get("limit"), 50)
    search = request.args.get("search", "").strip()

    # 分页参数边界约束
    page = max(page, 1)
    limit = min(max(limit, 1), 200)

    try:
        from services.color_list import list_colors as color_list_svc
        result = color_list_svc(page=page, limit=limit, search=search)
        return jsonify({"success": True, **result})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/cost/quote", methods=["POST"])
def cost_quote():
    """印刷报价"""
    data = request.get_json()
    if not data:
        return jsonify({"error": "Invalid JSON body"}), 400
    try:
        from services.cost import quote as cost_quote_svc
        payload = cost_quote_svc(
            width_mm=float(data.get("width", 210)),
            height_mm=float(data.get("height", 297)),
            quantity=int(data.get("qty", 1000)),
            num_colors=int(data.get("colors", 4)),
            paper_gsm=float(data.get("gsm", 120)),
            print_method=data.get("method", "offset"),
        )
        return jsonify({"success": True, "result": payload})
    except (ValueError, TypeError) as e:
        return jsonify({"error": f"Invalid input: {e}"}), 400
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/print/export", methods=["POST"])
def export_print():
    """位图 → 生产印刷级 CMYK PDF 下载（export_print SDK 前端入口）"""
    upload, err = _get_uploaded_image()
    if err:
        return err

    image_bytes, image_format = upload
    width_mm = _float_arg(request.form.get("width_mm"), 0)
    height_mm = _float_arg(request.form.get("height_mm"), 0)
    bleed_mm = _float_arg(request.form.get("bleed_mm"), 3.0)
    mode = request.form.get("mode", "color")

    if width_mm <= 0 or height_mm <= 0:
        return jsonify({"error": "width_mm / height_mm 必须大于 0"}), 400
    if bleed_mm < 0:
        return jsonify({"error": "bleed_mm 不能为负"}), 400

    tmp_in, pdf_out = None, None
    try:
        with tempfile.NamedTemporaryFile(
            suffix=f".{image_format}", delete=False
        ) as tmp:
            tmp.write(image_bytes)
            tmp_in = tmp.name

        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
            pdf_out = tmp.name

        sdk.export_print(
            tmp_in,
            pdf_out,
            width_mm=width_mm,
            height_mm=height_mm,
            bleed_mm=bleed_mm,
            mode=mode,
        )
    except ValidationError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        if tmp_in and os.path.exists(tmp_in):
            os.unlink(tmp_in)

    with open(pdf_out, "rb") as f:
        pdf_bytes = f.read()
    if os.path.exists(pdf_out):
        os.unlink(pdf_out)

    return Response(
        pdf_bytes,
        mimetype="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="colorflow_print.pdf"',
        },
    )


# === 刀板图(Dieline)===

# 前端可选的盒型及其参数(0201 瓦楞 + 7 种折叠卡纸盒,参数由后端声明,单一来源)
DIELINE_BOX_TYPES = [
    {"id": "FEFCO_0201", "label": "0201 普通箱(瓦楞)", "params": ["L_mm", "W_mm", "H_mm", "flute", "material", "glue_flap"]},
    {"id": "RECTANGULAR", "label": "矩形纸盒", "params": ["L_mm", "W_mm", "H_mm", "glue_flap", "top_flap", "bottom_flap"]},
    {"id": "CUBE", "label": "立方体盒", "params": ["L_mm", "W_mm", "H_mm", "glue_flap", "top_flap", "bottom_flap"]},
    {"id": "STRAIGHT_TUCK", "label": "直扣底纸盒", "params": ["L_mm", "W_mm", "H_mm", "glue_flap", "top_flap", "bottom_flap"]},
    {"id": "REVERSE_TUCK", "label": "反扣底纸盒", "params": ["L_mm", "W_mm", "H_mm", "glue_flap", "top_flap", "bottom_flap"]},
    {"id": "SLEEVE", "label": "套筒(无摇盖)", "params": ["L_mm", "W_mm", "H_mm", "glue_flap"]},
    {"id": "MAILER", "label": "邮递盒", "params": ["L_mm", "W_mm", "H_mm", "glue_flap", "top_flap", "bottom_flap"]},
    {"id": "TRIANGULAR", "label": "三角封口盒", "params": ["L_mm", "W_mm", "H_mm", "glue_flap", "top_flap", "bottom_flap"]},
]


@app.route("/api/dieline/types", methods=["GET"])
def dieline_types():
    """可用盒型及参数清单(前端据此渲染表单)。"""
    return jsonify({"ok": True, "box_types": DIELINE_BOX_TYPES})


def _dieline_out_dir() -> str:
    d = os.path.join(os.getenv("COLORFLOW_OUTPUT_DIR", "/tmp/colorflow-output"), "dieline")
    os.makedirs(d, exist_ok=True)
    return d


@app.route("/api/dieline", methods=["POST"])
def dieline():
    """盒型参数 → 0201 刀板图:SVG 预览 + DXF 下载(1:1 毫米)。

    复用 PackAgent structure(完整 0201 闭合几何),对齐 boxblanks 参数化 SVG/DXF 导出。
    """
    data = request.get_json(silent=True) or request.form
    try:
        L, W, H = float(data.get("L_mm")), float(data.get("W_mm")), float(data.get("H_mm"))
    except (TypeError, ValueError):
        return jsonify({"error": "缺少或非法的 L_mm/W_mm/H_mm"}), 400
    try:
        model, profile, svg = build_dieline(
            L, W, H,
            flute=data.get("flute", "B"),
            box_type=data.get("box_type", "FEFCO_0201"),
            glue_flap=data.get("glue_flap") or None,
            profile_id=data.get("profile_id", DEFAULT_PROFILE),
            material=data.get("material", "corrugated"),
            gsm=data.get("gsm"),
            top_flap=data.get("top_flap") or None,
            bottom_flap=data.get("bottom_flap") or None,
        )
    except Exception as e:  # noqa: BLE001 —— 确定性几何错误/未知盒型,直接反馈
        return jsonify({"error": f"刀板图生成失败: {e}"}), 400

    name = f"dieline_{int(time.time())}_{uuid.uuid4().hex[:6]}.dxf"
    dxf_path = os.path.join(_dieline_out_dir(), name)
    write_dxf(model, profile, dxf_path)

    ann = model.annotations
    return jsonify({
        "ok": True,
        "data": {
            "box_type": ann.get("box_type"),
            "blank": ann.get("expected_blank_mm"),
            "inner_dims": ann.get("inner_dims_mm"),
            "manufacturing_dims": ann.get("manufacturing_dims_mm"),
            "flap_depth": ann.get("flap_depth_mm"),
            "glue_flap": ann.get("glue_flap_mm"),
            "panels_3d": ann.get("panels_3d"),
            "net_blank_area_mm2": round(model.net_blank_area, 2),
            "layout_footprint_mm": list(model.layout_footprint),
            "grain_direction": ann.get("grain_direction"),
            "n_cut": len(model.cut_segments()),
            "n_crease": len(model.crease_segments()),
            "errors": model.errors,
            "warnings": model.warnings,
            "svg": svg,
            "dxf_url": f"/api/dieline/download/{name}",
        },
    })


@app.route("/api/dieline/download/<name>", methods=["GET"])
def dieline_download(name):
    """下载已生成的 DXF(1:1 毫米,CUT 红 / CREASE 蓝)。"""
    p = os.path.join(_dieline_out_dir(), os.path.basename(name))
    if not os.path.exists(p):
        return jsonify({"error": "DXF 不存在,请重新生成"}), 404
    return send_file(p, as_attachment=True, download_name=name)


# === API Key 管理 ===


@app.route("/api/keys/generate", methods=["POST"])
def generate_key():
    """生成新 API Key（明文仅返回一次）"""
    data = request.get_json(silent=True) or {}
    name = data.get("name", "")
    entry = keystore.generate(name=name)
    return jsonify({
        "success": True,
        "key": entry["key"],  # 明文，仅此一次
        "key_id": entry["key_id"],  # 非敏感 id，供前端撤销定位
        "name": entry["name"],
        "created_at": entry["created_at"],
    })


@app.route("/api/keys", methods=["GET"])
def list_keys():
    """列出所有 Key（脱敏）"""
    keys = keystore.list_all()
    return jsonify({"success": True, "keys": keys, "count": len(keys)})


@app.route("/api/keys/<path:key_id>", methods=["DELETE"])
def revoke_key(key_id):
    """撤销指定 Key"""
    if keystore.revoke(key_id):
        return jsonify({"success": True, "revoked": key_id[:8] + "****"})
    return jsonify({"error": "Key not found"}), 404


# === Pantone 色卡 / 匹配报告 PDF 导出 ===


# ============================================================
# 3D 灰度图生成（高度图 / 位移贴图）
# ============================================================
#
# 将任意彩色位图转换为 3D 建模用灰度 PNG：
#   - 灰度转换 + 反色（3D 中黑=低/白=高，或反过来）
#   - 对比度增强、Gamma 校正
#   - 高斯模糊平滑
#   - 自动级别（归一化亮度范围）
#   - 8-bit / 16-bit 位深输出（16-bit 精度更高，适合高精度位移贴图）
#   - 直方图数据（前端渲染亮度分布图）
#
# 典型用途：Blender displacement map / Photoshop 深度通道 / 3D 打印模型


def _clamp(v, lo, hi):
    return max(lo, min(hi, v))


@app.route("/api/grayscale3d", methods=["POST"])
def grayscale3d_api():
    """位图 → 3D 灰度 PNG（高度图 / 位移贴图）

    Form 参数：
        image              图片文件（PNG/JPG/WebP/BMP，≤10MB）
        invert             1=反色（黑=低 白=高）, 0=正色（默认 0）
        contrast           对比度 0.5-3.0（默认 1.0）
        gamma              Gamma 校正 0.5-2.0（默认 1.0）
        smooth             平滑半径（高斯模糊半径）0-5（默认 0）
        auto_levels        1=自动级别（归一化亮度）, 0=不处理（默认 0）
        bit_depth          输出位深: 8 或 16（默认 8）
    """
    upload, err = _get_uploaded_image()
    if err:
        return err

    image_bytes, _image_format = upload

    invert = request.form.get("invert", "0") in ("1", "true", "yes")
    contrast = _float_arg(request.form.get("contrast"), 1.0)
    contrast = _clamp(contrast, 0.5, 3.0)
    gamma = _float_arg(request.form.get("gamma"), 1.0)
    gamma = _clamp(gamma, 0.5, 2.0)
    smooth = _float_arg(request.form.get("smooth"), 0.0)
    smooth = _clamp(smooth, 0.0, 5.0)
    auto_levels = request.form.get("auto_levels", "0") in ("1", "true", "yes")
    bit_depth = _int_arg(request.form.get("bit_depth"), 8)
    bit_depth = 16 if bit_depth == 16 else 8

    try:
        from services.grayscale3d import generate as grey3d_generate

        result = grey3d_generate(
            image_bytes=image_bytes,
            invert=invert,
            contrast=contrast,
            gamma=gamma,
            smooth=smooth,
            auto_levels=auto_levels,
            bit_depth=bit_depth,
            include_histogram=True,
        )

        return jsonify({
            "success": True,
            "png_base64": base64.b64encode(result.png_bytes).decode("utf-8"),
            "size": len(result.png_bytes),
            "width": result.width,
            "height": result.height,
            "bit_depth": result.bit_depth,
            "histogram": result.histogram,
            "hist_peak": result.hist_peak,
            "min_value": result.min_value,
            "max_value": result.max_value,
        })
    except Exception as e:
        return jsonify({"error": f"灰度图生成失败: {e}"}), 500


@app.route("/api/pantone/export", methods=["POST"])
def pantone_export_pdf():
    """生成色卡 / 匹配报告 / 主色提取报告 PDF（CMYK，印刷级）

    请求体 JSON:
      type: "swatch" (单个色卡) | "report" (匹配报告) | "palette" (主色提取报告)
      色卡模式: {type, name, hex, cmyk: [c,m,y,k], rgb: [r,g,b]}
      报告模式: {type, input_hex, matches: [{name, hex, cmyk, rgb, delta_e}]}
      主色报告模式: {type, svg_base64, palette: [{color:{hex,rgb,share}, pantone_matches:[...]}]}
    """
    data = request.get_json()
    if not data:
        return jsonify({"error": "Invalid JSON body"}), 400

    export_type = data.get("type", "swatch")
    try:
        from services.color_pdf import render_pantone_pdf
        pdf_bytes = render_pantone_pdf(export_type, data)
        filename = "colorflow_swatch.pdf"
        if export_type == "palette":
            filename = "colorflow_palette_report.pdf"
        elif export_type == "report":
            filename = "colorflow_match_report.pdf"
        return Response(
            pdf_bytes,
            mimetype="application/pdf",
            headers={"Content-Disposition": 'attachment; filename="{}"'.format(filename)},
        )
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": str(e)}), 500
# ============================================================
# 服务重启
# ============================================================


def _find_restart_script():
    """定位 restart.ps1，优先用当前文件所在目录"""
    import pathlib

    here = pathlib.Path(__file__).resolve().parent
    ps1 = here / "restart.ps1"
    if ps1.exists():
        return str(ps1)
    # fallback: cwd
    cwd_ps1 = pathlib.Path("restart.ps1")
    if cwd_ps1.exists():
        return str(cwd_ps1)
    return None


@app.route("/api/restart", methods=["POST"])
def restart_service():
    """触发服务重启：异步启动 restart.ps1，杀掉旧进程后拉起新实例"""
    ps1 = _find_restart_script()
    if not ps1:
        return jsonify({"error": "restart.ps1 脚本未找到"}), 404

    try:
        import subprocess

        # 用 powershell 启动脚本，detached 模式（不阻塞 Flask 响应）
        subprocess.Popen(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1],
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            cwd=os.path.dirname(ps1),
        )
        return jsonify({
            "success": True,
            "message": "重启已触发，服务将在 2 秒内恢复。",
        })
    except Exception as e:
        return jsonify({"error": f"重启失败: {e}"}), 500

if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.getenv("PORT", 5000)),
        debug=os.getenv("FLASK_DEBUG", "false").lower() == "true",
    )

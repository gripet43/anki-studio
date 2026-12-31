# -*- coding: utf-8 -*-
"""
Anki Studio — Shared Media Path Resolution & Storage Normalization Helpers
Resolves relative Anki media filenames (`<img src="foo.png">`) to `file:///.../collection.media/foo.png`
for WebView preview & WYSIWYG editing, and normalizes `file://` media URIs back into portable
Anki relative filenames (`src="foo.png"`) before saving notes to SQLite.
"""

from __future__ import annotations

import base64
import difflib
import html
from html.parser import HTMLParser
from functools import lru_cache
import mimetypes
from pathlib import Path
import re
import urllib.parse
import urllib.request
from typing import Any, Dict, List, NamedTuple, Tuple

IMG_TAG_RE = re.compile(r"<img\b[^>]*>", flags=re.I)
SCRIPT_OPEN_TAG_RE = re.compile(r"<script\b[^>]*>", flags=re.I)
IMG_SRC_ATTR_RE = re.compile(
    r'(\s|["\'])(src\s*=\s*)(?:(["\'])([^"\']*)\3|([^\s"\'=<>`]+))',
    flags=re.I,
)
DATA_ANKI_MEDIA_RE = re.compile(r'\bdata-anki-media\s*=\s*(["\'])([^"\']+)\1', flags=re.I)


def get_media_dir(col) -> str:
    """Safely resolves `col.media.dir()` as a string, or returns empty string."""
    if col is None:
        return ""
    try:
        if hasattr(col, "media") and hasattr(col.media, "dir"):
            return str(col.media.dir() or "").strip()
    except Exception:
        pass
    return ""


def get_media_base_url(media_dir: str) -> str:
    """Returns trailing-slash `file:///.../collection.media/` URI for WebView relative resolution."""
    if not media_dir:
        return ""
    try:
        uri = Path(media_dir).resolve().as_uri()
        return uri if uri.endswith("/") else f"{uri}/"
    except Exception:
        clean = media_dir.replace("\\", "/").rstrip("/")
        return f"file://{clean}/" if clean else ""


def get_media_http_base_url(mw=None) -> str:
    """解析 Anki 内置本地媒体服务器 HTTP 根路径。

    供 ``sandbox="allow-scripts"`` 的跨源 ``srcdoc`` iframe 加载图片、音频与
    ``@font-face`` 字体，避免不透明 origin 下 ``file://`` 子资源被 Chromium 拦截。
    """
    target_mw = mw
    if target_mw is None:
        try:
            import aqt

            target_mw = getattr(aqt, "mw", None)
        except Exception:
            target_mw = None
    if target_mw is None:
        return ""
    try:
        ms = getattr(target_mw, "mediaServer", None)
        if ms is not None and hasattr(ms, "getPort"):
            port = int(ms.getPort() or 0)
            if port > 0:
                loopback = ".".join(("127", "0", "0", "1"))
                return f"http://{loopback}:{port}/"
    except Exception:
        pass
    return ""


def _path_from_file_uri(uri: str) -> str:
    parsed = urllib.parse.urlparse(uri)
    if parsed.scheme.lower() != "file":
        return ""
    if parsed.netloc not in ("", "localhost"):
        return ""
    return urllib.request.url2pathname(parsed.path)


def _to_file_uri(media_dir: str, rel_name: str) -> str:
    clean_name = rel_name[2:] if rel_name.startswith("./") else rel_name
    abs_path = Path(media_dir) / clean_name
    try:
        return abs_path.resolve().as_uri()
    except Exception:
        return f"file://{abs_path}"


def _to_http_uri(http_base_url: str, rel_name: str) -> str:
    base = str(http_base_url or "").strip().rstrip("/")
    clean_name = rel_name[2:] if rel_name.startswith("./") else rel_name
    clean_name = clean_name.lstrip("/")
    quoted = urllib.parse.quote(clean_name, safe="/:@!$&'()*+,;=-._~")
    return f"{base}/{quoted}" if base else clean_name


def _resolve_media_filename(media_dir: str, raw_name: str) -> str:
    """Resolve an HTML media filename against ``media_dir`` without double-decoding literal ``%XX`` names.

    If ``raw_name`` (e.g. ``中文 图片 #1%20test.png``) literally exists inside ``media_dir``,
    preserve it verbatim so URL-quoting encodes ``%`` as ``%25``; otherwise fall back to
    ``urllib.parse.unquote(raw_name)`` for standard percent-encoded HTML references.
    """
    if not raw_name:
        return ""
    if media_dir:
        try:
            if (Path(media_dir) / raw_name).exists():
                return raw_name
        except OSError:
            pass
    return urllib.parse.unquote(raw_name)


def resolve_media_img_src_for_webview(
    raw_html: str, media_dir: str, http_base_url: str = ""
) -> str:
    """
    Rewrites relative `<img src="...">` attributes in `raw_html` to `file:///.../collection.media/...`
    (or local HTTP media server URL when `http_base_url` is provided) without altering Cloze syntax
    (`{{c1::...}}`) or `[sound:...]` tags.
    Also rescues stale cross-machine `file://` URLs if `data-anki-media` exists in `media_dir`.
    """
    if not raw_html or (not media_dir and not http_base_url):
        return raw_html or ""

    def _tag_replacer(tag_match):
        tag = tag_match.group(0)

        def _attr_replacer(src_match):
            lead, eq_part, quote, quoted_val, unquoted_val = src_match.groups()
            raw_src = quoted_val if quote is not None else unquoted_val
            src_clean = html.unescape(str(raw_src or "").strip())
            q = quote or '"'
            if not src_clean:
                return src_match.group(0)

            lower_src = src_clean.lower()
            if lower_src.startswith(("http://", "https://", "data:", "blob:", "/")):
                return src_match.group(0)

            if lower_src.startswith("file://"):
                local_p = _path_from_file_uri(src_clean)
                if local_p and Path(local_p).exists():
                    if http_base_url and media_dir:
                        try:
                            rel_p = (
                                Path(local_p)
                                .resolve()
                                .relative_to(Path(media_dir).resolve())
                                .as_posix()
                            )
                            uri = _to_http_uri(http_base_url, rel_p)
                            return f'{lead}{eq_part}{q}{html.escape(uri, quote=True)}{q}'
                        except Exception:
                            pass
                    return src_match.group(0)
                media_m = DATA_ANKI_MEDIA_RE.search(tag)
                if media_m and media_dir:
                    fallback_name = _resolve_media_filename(
                        media_dir, html.unescape(media_m.group(2).strip())
                    )
                    candidate = Path(media_dir) / fallback_name
                    if fallback_name and candidate.exists():
                        uri = (
                            _to_http_uri(http_base_url, fallback_name)
                            if http_base_url
                            else _to_file_uri(media_dir, fallback_name)
                        )
                        return f'{lead}{eq_part}{q}{html.escape(uri, quote=True)}{q}'
                return src_match.group(0)

            decoded_name = _resolve_media_filename(media_dir, src_clean)
            uri = (
                _to_http_uri(http_base_url, decoded_name)
                if http_base_url
                else _to_file_uri(media_dir, decoded_name)
            )
            return f'{lead}{eq_part}{q}{html.escape(uri, quote=True)}{q}'

        return IMG_SRC_ATTR_RE.sub(_attr_replacer, tag, count=1)

    rewritten = IMG_TAG_RE.sub(_tag_replacer, raw_html)

    # Also rewrite relative URLs inside <img srcset="..."> and <picture><source srcset="...">
    if "srcset" in rewritten.lower():
        def _srcset_tag_replacer(tag_match):
            tag = tag_match.group(0)

            def _srcset_attr_replacer(ss_match):
                lead, eq_part, quote, val = ss_match.groups()
                if not val:
                    return ss_match.group(0)
                parts = []
                changed = False
                for entry in val.split(","):
                    stripped = entry.strip()
                    if not stripped:
                        continue
                    tokens = stripped.split()
                    raw_u = html.unescape(tokens[0])
                    lower_u = raw_u.lower()
                    if lower_u.startswith(("http://", "https://", "//", "data:", "blob:", "file://", "/")):
                        parts.append(stripped)
                        continue
                    decoded_u = _resolve_media_filename(media_dir, raw_u)
                    new_u = (
                        _to_http_uri(http_base_url, decoded_u)
                        if http_base_url
                        else _to_file_uri(media_dir, decoded_u)
                    )
                    if new_u:
                        tokens[0] = html.escape(new_u, quote=True)
                        changed = True
                    parts.append(" ".join(tokens))
                if not changed:
                    return ss_match.group(0)
                return f"{lead}{eq_part}{quote}{', '.join(parts)}{quote}"

            return _MEDIA_SRCSET_ATTR_RE.sub(_srcset_attr_replacer, tag)

        rewritten = _MEDIA_EL_TAG_RE.sub(_srcset_tag_replacer, rewritten)

    return rewritten


def normalize_media_html_for_storage(raw_html: str, media_dir: str) -> str:
    """
    Normalizes `<img src="file:///.../collection.media/<name>">` back into portable Anki
    relative filenames (`<img src="<name>">`) before writing fields into Anki's SQLite database.
    """
    if not raw_html or not media_dir or "file://" not in raw_html.lower():
        return raw_html or ""

    try:
        resolved_media_root = Path(media_dir).resolve()
    except Exception:
        resolved_media_root = Path(media_dir)

    def _tag_replacer(tag_match):
        tag = tag_match.group(0)

        def _attr_replacer(src_match):
            lead, eq_part, quote, quoted_val, unquoted_val = src_match.groups()
            raw_src = quoted_val if quote is not None else unquoted_val
            src_clean = html.unescape(str(raw_src or "").strip())
            q = quote or '"'
            if not src_clean.lower().startswith("file://"):
                return src_match.group(0)

            local_p = _path_from_file_uri(src_clean)
            if not local_p:
                return src_match.group(0)

            try:
                rel_path = Path(local_p).resolve().relative_to(resolved_media_root)
                rel_name = rel_path.as_posix()
            except Exception:
                return src_match.group(0)

            if not rel_name or rel_name == ".":
                return src_match.group(0)
            return f'{lead}{eq_part}{q}{html.escape(rel_name, quote=True)}{q}'

        return IMG_SRC_ATTR_RE.sub(_attr_replacer, tag, count=1)

    return IMG_TAG_RE.sub(_tag_replacer, raw_html)


# ---------------------------------------------------------------------------
# Anki 原生 Image Occlusion
# ---------------------------------------------------------------------------

# Anki 原生 Image Occlusion 的 Occlusion 字段是**文本指令**，不是 SVG：
#
#   {{c1::image-occlusion:rect:left=.0361:top=.8137:width=.2539:height=.0147:oi=1}}
#
# 坐标是相对底图的 0–1 小数。同一个 ordinal 可以重复出现多次，Anki 会把它们合并成
# 一个 shapes 组（实测：同 ordinal ×3 → 1 个组 3 个 shape → 1 张卡）。这正好让
# 「一张图 = 一张卡」在原生格式里成立，同时保留每一个遮罩。
IO_SHAPE_RE = re.compile(r"\{\{c(\d+)::image-occlusion:([\w-]+):([^{}]*)\}\}", flags=re.I)

# 遮罩外框 + 里面那个已经被 Anki 渲染过的挖空 span。
# 卡片库与复习界面拿到的背面来自 ``card.render_output()``，字段里的
# ``{{c1::label}}`` 在那一刻就被 Anki 换成了
# ``<span class="cloze" data-ordinal="1">label</span>``（非当前 ord 的是
# ``cloze-inactive``）。下游的遮罩正则只认 ``{{cN::}}`` 原始写法，于是
# ``span.anki-io-rect`` 只剩 position:absolute 的空壳，标签文字以裸文本浮在图上——
# 也就是用户看到的「翻面后图上飘着 c1/c2/c3」。这里先把它还原成原始写法。
RENDERED_IO_RECT_RE = re.compile(
    r'(<span\b[^>]*\bclass\s*=\s*["\'][^"\']*\banki-io-rect\b[^"\']*["\'][^>]*>)'
    r'\s*<span\b([^>]*)>([\s\S]*?)</span>\s*'
    r'(</span>)',
    flags=re.I,
)
ORDINAL_ATTR_RE = re.compile(r'data-(?:ordinal|io-rect)\s*=\s*["\'](\d+)["\']', flags=re.I)


def restore_rendered_io_rects(raw_html: str) -> str:
    """把 Anki 渲染后的遮罩挖空 span 还原成 ``{{cN::label}}``。

    只处理 ``span.anki-io-rect`` 里面的那一层，别处的 cloze 一律不动，
    所以对普通挖空卡是彻底的空操作。已经是 ``{{cN::}}`` 原始写法的输入原样返回。
    """
    if not raw_html or "anki-io-rect" not in raw_html or "cloze" not in raw_html:
        return raw_html

    def _repl(m: re.Match) -> str:
        outer_open, inner_attrs, label, outer_close = m.group(1), m.group(2), m.group(3), m.group(4)
        if "cloze" not in inner_attrs.lower():
            return m.group(0)
        ord_m = ORDINAL_ATTR_RE.search(inner_attrs) or ORDINAL_ATTR_RE.search(outer_open)
        num = ord_m.group(1) if ord_m else "1"
        return f"{outer_open}{{{{c{num}::{label}}}}}{outer_close}"

    return RENDERED_IO_RECT_RE.sub(_repl, raw_html)



# Anki 原生 Image Occlusion 的 stock kind 常量（anki.notetypes_pb2.StockNotetype.KIND_IMAGE_OCCLUSION）。
NATIVE_IO_STOCK_KIND = 5

_IO_MODEL_NAME_KEYWORDS = (
    "image occlusion",
    "图片遮盖",
    "圖片遮蓋",
    "图像遮挡",
    "圖片遮擋",
    "图片遮挡",
    "画像穴埋め",
    "이미지 가리기",
)
_IO_HEADER_FIELD_NAMES = {
    "header",
    "标题",
    "標題",
    "ヘッダー",
    "머리글",
    "kopfzeile",
    "en-tête",
    "encabezado",
    "cabeçalho",
    "intestazione",
    "заголовок",
    "nagłówek",
    "başlık",
    "tiêu đề",
    "koptekst",
    "العنوان",
}


def is_image_occlusion_model(model: Any) -> bool:
    """语言无关地判断某个卡型是否为 Anki 原生（或兼容）图片遮盖卡型。

    非英文界面 Anki 创建的原生图片遮盖卡型会本地化卡型名与字段名（例如中文
    ``图片遮盖``、字段 ``遮盖 / 图片 / 标题 / 背面额外 / 注释``），不能只靠英文
    ``Image Occlusion`` 或 ``Occlusion`` / ``Image`` 硬编码识别。
    """
    if not isinstance(model, dict):
        return False
    try:
        if int(model.get("originalStockKind", 0) or 0) == NATIVE_IO_STOCK_KIND:
            return True
    except (TypeError, ValueError):
        pass
    name = str(model.get("name", "") or "").strip().lower()
    if any(kw in name for kw in _IO_MODEL_NAME_KEYWORDS):
        return True
    for tmpl in (model.get("tmpls") or []):
        if not isinstance(tmpl, dict):
            continue
        blob = (
            f"{tmpl.get('qfmt', '') or ''}\n{tmpl.get('afmt', '') or ''}"
        ).lower()
        if (
            "anki.imageocclusion" in blob
            or "image-occlusion-canvas" in blob
            or "image-occlusion-container" in blob
        ):
            return True
    fld_names = {
        str(f.get("name", "") or "").strip().lower()
        for f in (model.get("flds") or [])
        if isinstance(f, dict)
    }
    return "occlusion" in fld_names and "image" in fld_names


def _io_shape_props(raw: str) -> dict:
    """``left=.1:top=.2:width=.08:height=.06:oi=1`` → dict。"""
    props: dict = {}
    for part in raw.split(":"):
        if "=" not in part:
            continue
        key, value = part.split("=", 1)
        props[key.strip().lower()] = value.strip()
    return props


def _locate_native_io_field_indices(items: list[tuple[str, str]]) -> tuple[int, int, int]:
    """语言无关地定位原生 Image Occlusion 笔记的 ``(occ_idx, img_idx, header_idx)``。"""
    occ_idx = -1
    for idx, (_k, val) in enumerate(items):
        if val and IO_SHAPE_RE.search(val):
            occ_idx = idx
            break
    if occ_idx < 0:
        return -1, -1, -1

    img_idx = -1
    # 1. 优先精确匹配英文 Image 字段（兼顾 dict 键顺序任意的单测）
    for idx, (k, val) in enumerate(items):
        if idx == occ_idx:
            continue
        if k.strip().lower() == "image" and IMG_TAG_RE.search(val):
            img_idx = idx
            break
    # 2. 其次检查原生标准顺位（紧随遮盖字段之后）
    if img_idx < 0 and occ_idx + 1 < len(items):
        candidate = items[occ_idx + 1][1]
        if IMG_TAG_RE.search(candidate):
            img_idx = occ_idx + 1
    # 3. 兜底扫描其余任意包含 <img> 的字段
    if img_idx < 0:
        for idx, (_k, val) in enumerate(items):
            if idx == occ_idx:
                continue
            if IMG_TAG_RE.search(val):
                img_idx = idx
                break
    if img_idx < 0:
        return occ_idx, -1, -1

    header_idx = -1
    for idx, (k, val) in enumerate(items):
        if idx in (occ_idx, img_idx):
            continue
        if k.strip().lower() in _IO_HEADER_FIELD_NAMES:
            header_idx = idx
            break
    if header_idx < 0 and occ_idx == 0 and img_idx == 1 and len(items) >= 3:
        header_idx = 2

    return occ_idx, img_idx, header_idx


def _extract_native_io_fields(note) -> tuple[str, str, str]:
    """语言无关地从原生 Image Occlusion 笔记提取 ``(occlusion, image, header)``。

    中文/日文/德文/法文等非英文版 Anki 会将默认字段名本地化（如 ``遮盖`` / ``图片`` /
    ``标题``），因此不再硬编码 ``note["Occlusion"]`` / ``note["Image"]``。
    """
    if note is None or not hasattr(note, "items"):
        return "", "", ""
    try:
        items = [(str(k), str(v or "")) for k, v in note.items()]
    except Exception:
        return "", "", ""
    if not items:
        return "", "", ""

    occ_idx, img_idx, header_idx = _locate_native_io_field_indices(items)
    if occ_idx < 0 or img_idx < 0:
        return "", "", ""
    occlusion = items[occ_idx][1]
    image = items[img_idx][1].strip()
    if not image:
        return "", "", ""
    header = items[header_idx][1].strip() if header_idx >= 0 else ""
    return occlusion, image, header


def extract_native_io_extra_html(note) -> str:
    """提取原生 Image Occlusion 笔记的背面补充字段（``Back Extra / 背面额外 / Comments / 注释`` 等）。

    复习页翻面时，上方 ``frontAnswerHtml`` 已直接揭开图片遮罩并标出绿色答案框，
    下方答案区只应展示用户的文字/媒体补充说明，不再把裸底图重复渲染第二遍。
    """
    if note is None or not hasattr(note, "items"):
        return ""
    try:
        items = [(str(k), str(v or "")) for k, v in note.items()]
    except Exception:
        return ""
    if not items:
        return ""
    occ_idx, img_idx, header_idx = _locate_native_io_field_indices(items)
    if occ_idx < 0 or img_idx < 0:
        return ""
    skip = {occ_idx, img_idx}
    if header_idx >= 0:
        skip.add(header_idx)
    extras: list[str] = []
    for idx, (_k, val) in enumerate(items):
        if idx in skip:
            continue
        cleaned = val.strip()
        if not cleaned or cleaned in ("<br>", "<br/>", "<br />"):
            continue
        extras.append(f'<div class="anki-io-extra">{cleaned}</div>')
    return "".join(extras)


def _parse_io_polygon(props: dict) -> tuple[float, float, float, float, str] | None:
    """解析原生 IO ``polygon`` 形状的 ``points`` 顶点串为百分比包围盒与 ``clip-path``。"""
    raw_points = str(props.get("points", "") or "").strip()
    if not raw_points:
        return None
    pts: List[Tuple[float, float]] = []
    for pair in raw_points.split():
        if "," not in pair:
            continue
        x_s, y_s = pair.split(",", 1)
        try:
            pts.append((float(x_s), float(y_s)))
        except (TypeError, ValueError):
            continue
    if len(pts) < 3:
        return None
    min_x = min(p[0] for p in pts)
    max_x = max(p[0] for p in pts)
    min_y = min(p[1] for p in pts)
    max_y = max(p[1] for p in pts)
    span_x = max_x - min_x
    span_y = max_y - min_y
    if span_x <= 0 or span_y <= 0:
        return None
    try:
        left = float(props.get("left", min_x)) * 100
        top = float(props.get("top", min_y)) * 100
    except (TypeError, ValueError):
        return None
    width = span_x * 100
    height = span_y * 100
    rel_vertices = [
        f"{((px - min_x) / span_x) * 100:.2f}% {((py - min_y) / span_y) * 100:.2f}%"
        for px, py in pts
    ]
    return left, top, width, height, f"clip-path:polygon({','.join(rel_vertices)});"


def render_native_image_occlusion(note) -> tuple[str, str, str]:
    """把 Anki 原生 Image Occlusion 笔记转成插件自己的静态遮罩结构。

    原生遮盖字段是 ``{{cN::image-occlusion:rect:left=…:top=…:width=…:height=…}}``
    这样的文本指令（也支持 ``ellipse`` 与 ``polygon`` 及可选旋转角 ``angle``），
    坐标是 0–1 小数。Anki 官方复习界面会用 ``anki.imageOcclusion.setup()`` 把它画进
    canvas，而本插件的常规渲染链路不执行模板脚本，因此这里直接按内容与原生字段结构
    语言无关地提取字段并换算成百分比，生成 ``.anki-io-wrap`` + ``span.anki-io-rect``，
    复用既有的静态遮罩渲染链路。

    ``data-io-rect`` 与内层 ``{{cN::}}`` 都保留**原始 ordinal**（同一个组的多个遮罩共用
    同一个 N），不要改写成「第几个遮罩」。下游 ``_resolve_rich_html_and_audio`` 靠
    ``card.ord + 1`` 决定哪一组该露、哪一组该盖；一旦把组号抹成流水号，多组遮挡笔记的
    两张卡就会显示成同一片区域。

    返回 ``(front, back, title)``；不是原生遮挡卡时返回三个空串。
    """
    occlusion, image, header = _extract_native_io_fields(note)
    if not image or not occlusion:
        return "", "", ""

    spans = []
    occlude_flags = []
    for token in IO_SHAPE_RE.finditer(occlusion):
        num = token.group(1)
        shape_kind = (token.group(2) or "rect").strip().lower()
        props = _io_shape_props(token.group(3))
        extra_style = ""
        shape_attr = ""
        if shape_kind == "ellipse":
            try:
                left = float(props.get("left", 0)) * 100
                top = float(props.get("top", 0)) * 100
                width = float(props.get("rx", 0)) * 200
                height = float(props.get("ry", 0)) * 200
            except (TypeError, ValueError):
                continue
            shape_attr = ' data-io-shape="ellipse"'
        elif shape_kind == "polygon":
            parsed_poly = _parse_io_polygon(props)
            if parsed_poly is None:
                continue
            left, top, width, height, extra_style = parsed_poly
            shape_attr = ' data-io-shape="polygon"'
        elif shape_kind == "rect":
            try:
                left = float(props.get("left", 0)) * 100
                top = float(props.get("top", 0)) * 100
                width = float(props.get("width", 0)) * 100
                height = float(props.get("height", 0)) * 100
            except (TypeError, ValueError):
                continue
        else:
            # 诸如 `text` 标注节点本身不是矩形遮罩，跳过即可，避免干扰其它有效遮罩。
            continue

        if width <= 0 or height <= 0:
            continue
        left = max(0.0, min(99.0, left))
        top = max(0.0, min(99.0, top))
        width = max(0.5, min(100.0 - left, width))
        height = max(0.5, min(100.0 - top, height))

        angle_style = ""
        raw_angle = props.get("angle")
        if raw_angle is not None and raw_angle != "":
            try:
                angle_val = float(raw_angle)
                if abs(angle_val) >= 0.05:
                    angle_style = f"transform-origin:0 0;transform:rotate({angle_val:.2f}deg);"
            except (TypeError, ValueError):
                pass

        # `oi=1` 是 Anki 用来区分两种模式的唯一开关（原生编辑器由 hideAllGuessOne 直接决定
        # 写不写它）：带 oi 的遮罩在「不是当前这张卡」时也要盖住 → 隐藏全部、猜一个；
        # 不带 oi → 只盖当前这张卡的那组，其余组露出来 → 隐藏一个、猜一个。
        occlude_flags.append(str(props.get("oi", "")).strip().lower() in ("1", "true", "yes"))
        spans.append(
            f'<span class="anki-io-rect" data-io-rect="{num}"{shape_attr} '
            f'style="position:absolute;left:{left:.2f}%;top:{top:.2f}%;'
            f'width:{width:.2f}%;height:{height:.2f}%;{angle_style}{extra_style}">'
            f"{{{{c{num}::{num}}}}}</span>"
        )

    if not spans:
        return "", "", header

    # 全部形状都带 oi=1 才算「隐藏全部」；出现任何一个不带 oi 的，就按「隐藏一个」处理
    # （宁可少盖一块让人看见答案，也不要多盖一块把人挡死）。
    io_mode = "hide-all" if all(occlude_flags) else "hide-one"
    front = (
        f'<div class="anki-io-wrap" data-io-mode="{io_mode}" '
        'style="position:relative;display:inline-block;max-width:100%;line-height:0;'
        'border-radius:12px;overflow:hidden;">'
        f"{image}{''.join(spans)}</div>"
    )
    # 答案面直接给原图：原生 IO 答对后是移除全部遮罩
    return front, image, header


# ---------------------------------------------------------------------------
# 走 Anki 模板引擎渲染背面 & 日语振假名 / MDX 词典清洗
# ---------------------------------------------------------------------------

SCRIPT_BLOCK_RE = re.compile(r"<script\b[^>]*>[\s\S]*?</script\s*>", flags=re.I)
STYLE_BLOCK_RE = re.compile(r"<style\b[^>]*>[\s\S]*?</style\s*>", flags=re.I)
HINT_ANCHOR_RE = re.compile(
    r'<a\b[^>]*\bclass\s*=\s*["\']?hint\b[^>]*>[\s\S]*?</a\s*>', flags=re.I
)
HINT_ELEMENT_RE = re.compile(r'\bclass\s*=\s*["\']?hint\b', flags=re.I)
STYLE_ATTR_RE = re.compile(r"""\s+style\s*=\s*(?:"[^"]*"|'[^']*')""", flags=re.I)
DISPLAY_NONE_RE = re.compile(r"display\s*:\s*none", flags=re.I)
INLINE_HANDLER_RE = re.compile(
    r"""\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)""", flags=re.I
)
ANY_TAG_RE = re.compile(r"<[^>]+>")
# Anki 把 {{字段}} 里的音频渲染成 `[anki:play:a:0]` 这种「重播按钮」占位符，等着它自己的
# 复习界面把它换成按钮。我们不复刻那个按钮（音频走 audioFiles 自己的播放条），留着就是
# 页面上肉眼可见的一串 `[anki:play:a:0]`，所以直接删掉。
MEDIA_PLACEHOLDER_RE = re.compile(r"\[anki:(?:play|tts):[^\]]*\]", flags=re.I)
SOUND_TAG_RE = re.compile(r"\[sound:([^\]]+)\]")
CLOZE_RE = re.compile(r"\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}")
_CLOZE_OPEN_RE = re.compile(r"\{\{c(\d+)::", flags=re.I)


def iter_cloze_spans(text: str) -> list[tuple[int, int, str, str, str | None]]:
    """以栈深度解析顶层平衡的 Anki Cloze 片段 ``(start, end, ord_str, answer, hint)``。

    支持 Anki 2.1.56+ / 26.x 的嵌套挖空（如 ``{{c1::outer {{c2::inner}}}}``），避免单层
    非贪婪正则在内层 ``}}`` 处提前截断，同时与 Anki 原生 Rust 解析器保持一致：
    仅在顶层深度（``depth == 1``）识别第一个 ``::`` 作为提示分隔符。
    """
    if not text or "{{c" not in text.lower():
        return []
    spans: list[tuple[int, int, str, str, str | None]] = []
    n = len(text)
    cursor = 0
    while cursor < n:
        m = _CLOZE_OPEN_RE.search(text, cursor)
        if not m:
            break
        start = m.start()
        ord_str = m.group(1)
        body_start = m.end()
        pos = body_start
        depth = 1
        hint_sep = -1
        while pos < n and depth > 0:
            if text[pos : pos + 2] == "{{":
                nested = _CLOZE_OPEN_RE.match(text, pos)
                if nested:
                    depth += 1
                    pos = nested.end()
                    continue
            if text[pos : pos + 2] == "}}":
                depth -= 1
                if depth == 0:
                    close_pos = pos
                    end = pos + 2
                    if hint_sep != -1:
                        ans = text[body_start:hint_sep]
                        hint: str | None = text[hint_sep + 2 : close_pos]
                    else:
                        ans = text[body_start:close_pos]
                        hint = None
                    spans.append((start, end, ord_str, ans, hint))
                    cursor = end
                    break
                pos += 2
                continue
            if depth == 1 and hint_sep == -1 and text[pos : pos + 2] == "::":
                hint_sep = pos
                pos += 2
                continue
            pos += 1
        else:
            # 未闭合的残缺 `{{cN::...`：跳过开标签，避免吞掉后方合法挖空
            cursor = body_start
    return spans


def extract_cloze_ordinals(text: str) -> list[int]:
    """递归提取文本（含嵌套挖空）中全部正整数 Cloze 序号并去重排序。"""
    found: set[int] = set()

    def _walk(chunk: str) -> None:
        for _s, _e, ord_str, ans, hint in iter_cloze_spans(chunk):
            try:
                num = int(ord_str)
                if num >= 1:
                    found.add(num)
            except (TypeError, ValueError):
                pass
            if ans:
                _walk(ans)
            if hint:
                _walk(hint)

    if text:
        _walk(text)
    return sorted(found)


def strip_cloze_markup(text: str) -> str:
    """递归剥离所有（含嵌套）``{{cN::answer::hint}}`` 标记，仅保留纯答案文本。"""
    if not text or "{{c" not in text.lower():
        return text or ""
    spans = iter_cloze_spans(text)
    if not spans:
        return text
    out: list[str] = []
    last = 0
    for start, end, _ord, ans, _hint in spans:
        out.append(text[last:start])
        out.append(strip_cloze_markup(ans))
        last = end
    out.append(text[last:])
    return "".join(out)


def render_cloze_html(
    text: str, cloze_ord: int = 1, is_question_side: bool = False
) -> str:
    """递归将 Anki Cloze（含嵌套挖空）渲染为复习页安全 HTML。"""
    if not text or "{{c" not in text.lower():
        return text or ""
    spans = iter_cloze_spans(text)
    if not spans:
        return text
    target_idx = str(max(1, cloze_ord))
    out: list[str] = []
    last = 0
    for start, end, c_num, c_ans, c_hint in spans:
        out.append(text[last:start])
        if c_num == target_idx:
            if is_question_side:
                hint_label = strip_cloze_markup(c_hint) if c_hint else "..."
                out.append(f'<span class="anki-cloze-question">[{hint_label}]</span>')
            else:
                inner = render_cloze_html(c_ans, cloze_ord=cloze_ord, is_question_side=False)
                out.append(f'<span class="anki-cloze-answer">{inner}</span>')
        else:
            inner = render_cloze_html(
                c_ans, cloze_ord=cloze_ord, is_question_side=is_question_side
            )
            out.append(f'<span class="cloze-inactive" data-ordinal="{c_num}">{inner}</span>')
        last = end
    out.append(text[last:])
    return "".join(out)


def render_cloze_library_html(text: str) -> str:
    """递归将 Anki Cloze（含嵌套挖空）渲染为卡片库高亮摘要 HTML。"""
    if not text or "{{c" not in text.lower():
        return text or ""
    spans = iter_cloze_spans(text)
    if not spans:
        return text
    out: list[str] = []
    last = 0
    for start, end, _c_num, c_ans, _c_hint in spans:
        out.append(text[last:start])
        inner = strip_cloze_markup(c_ans)
        out.append(f'<span class="anki-cloze-lib">{inner}</span>')
        last = end
    out.append(text[last:])
    return "".join(out)

# 日语振假名标注 ` 漢字[かんじ]` / `10[じゅう]`（仅匹配假名读音，不误伤英语音标 [ə'bændən] 或汉语拼音 [ài]）
FURIGANA_BRACKET_RE = re.compile(
    r" ?([0-9\u4e00-\u9fff\u3400-\u4dbf々〆ヵヶ\u3040-\u309f\u30a0-\u30ff]+)\[([\u3040-\u309f\u30a0-\u30ffー～〜・、，\s]+)\]"
)
RUBY_RT_RE = re.compile(r"<rt\b[^>]*>[\s\S]*?</rt\s*>", flags=re.I)
RUBY_RP_RE = re.compile(r"<rp\b[^>]*>[\s\S]*?</rp\s*>", flags=re.I)
# MDX 词典字段内残留的索引标记（如 HSK1-6 `Từ Điển` 开头的 `` `1`爱`4` ``）
MDX_INDEX_MARKER_RE = re.compile(r"`\d+`")

# 模板自带的 <style> / <script> 块。沙盒渲染必须原样保留它们（那正是 Track B 要执行的
# 模板脚本与样式表），但在做振假名/标记清洗时又不能把块里的内容当正文处理——
# 否则 CSS 里的 `content: "山田[やまだ]"` 会被替换成 <ruby>、脚本里的字符串也会被改。
# 统一做法：先把这些块换成占位符，处理完正文再原样拼回。
PROTECTED_BLOCK_RE = re.compile(
    r"(<script\b[^>]*>[\s\S]*?</script\s*>|<style\b[^>]*>[\s\S]*?</style\s*>)",
    flags=re.I,
)
_PROTECTED_PLACEHOLDER = "\x00anki-studio-protected-block-%d\x00"


def _protect_style_and_script_blocks(text: str) -> Tuple[str, List[str]]:
    """把 ``<style>`` / ``<script>`` 块替换成占位符，返回 ``(masked_text, blocks)``。"""
    if not text:
        return text, []
    blocks: List[str] = []

    def _replace(match: "re.Match[str]") -> str:
        blocks.append(match.group(0))
        return _PROTECTED_PLACEHOLDER % (len(blocks) - 1)

    return PROTECTED_BLOCK_RE.sub(_replace, text), blocks


def _restore_style_and_script_blocks(text: str, blocks: List[str]) -> str:
    for index, block in enumerate(blocks):
        text = text.replace(_PROTECTED_PLACEHOLDER % index, block)
    return text
# N1-N5 蓝宝书倒计时空占位符 `<span class="timer" id="s2"...></span>`
TIMER_SPAN_RE = re.compile(
    r'<div\b[^>]*>\s*<span\b[^>]*\bclass\s*=\s*["\']?timer\b[^>]*>[\s\S]*?</span\s*>\s*</div\s*>',
    flags=re.I,
)
# Anki 标准正反面分割线 `<hr id=answer>` / `<hr id="answer">`
HR_ANSWER_RE = re.compile(r'<hr\b[^>]*\bid\s*=\s*["\']?answer["\']?[^>]*>', flags=re.I)
# eggrolls-JLPT10k 正面与背面容器
MAIN_FRONTSIDE_RE = re.compile(
    r'<main\b[^>]*\bid\s*=\s*["\']?FrontSide["\']?[^>]*>[\s\S]*?</main\s*>',
    flags=re.I,
)
MAIN_BACKSIDE_RE = re.compile(
    r'<main\b[^>]*\bid\s*=\s*["\']?BackSide["\']?[^>]*>',
    flags=re.I,
)
HIDDEN_VOCAB_AUDIO_DIV_RE = re.compile(
    r'<div\b[^>]*\bclass\s*=\s*["\'][^"\']*!hidden[^"\']*["\'][^>]*>[\s\S]*?</div\s*>',
    flags=re.I,
)
JLPT_TOP_BAR_RE = re.compile(
    r'<div\b[^>]*\bclass\s*=\s*["\']?Top["\']?[^>]*>[\s\S]*?</div\s*>',
    flags=re.I,
)
JLPT_SEARCH_LINK_RE = re.compile(
    r'<a\b[^>]*\bclass\s*=\s*["\']?Search["\']?[^>]*>[\s\S]*?</a\s*>',
    flags=re.I,
)
JLPT_SENT_TYPES_SCRIPT_RE = re.compile(
    r"function\s+getType\s*\([^)]*\)\s*\{\s*return\s*\[([^\]]*)\]",
    flags=re.I,
)
JLPT_VOCAB_POS_SCRIPT_RE = re.compile(
    r"['\"]VocabPoS['\"]\s*:\s*['\"]([^'\"]*)['\"]\s*\?",
    flags=re.I,
)


def convert_furigana_to_ruby(
    raw_html: str, strip_reading: bool = False, preserve_style_blocks: bool = False
) -> str:
    """将字段内的 Anki 日语振假名语法 `` 漢字[かな]`` 转为 ``<ruby>漢字<rt>かな</rt></ruby>`` 或纯汉字，并清理 MDX 标记。

    ``preserve_style_blocks=False``（默认，供普通展示/编辑路径使用）会剥掉内嵌
    ``<style>`` / ``<script>``——字段级的样式与脚本不该漏进插件界面。

    ``preserve_style_blocks=True`` 供 Track B 沙盒路径使用：先把 ``<style>`` /
    ``<script>`` 块提取成占位符，只对正文做振假名转换，最后原样拼回。**否则模板的
    样式表会在这一步被整段删掉**——沙盒 iframe 里就只剩无样式裸文本，而且这段删除
    是静默的，测试里只比对正文根本发现不了。
    """
    if not raw_html:
        return ""
    text = str(raw_html)
    protected_blocks: List[str] = []
    if preserve_style_blocks:
        text, protected_blocks = _protect_style_and_script_blocks(text)
    else:
        text = STYLE_BLOCK_RE.sub("", text)
        text = SCRIPT_BLOCK_RE.sub("", text)
    text = MDX_INDEX_MARKER_RE.sub("", text)
    if "[" in text and "]" in text:
        if strip_reading:
            text = FURIGANA_BRACKET_RE.sub(r"\1", text)
        else:
            text = FURIGANA_BRACKET_RE.sub(r"<ruby>\1<rt>\2</rt></ruby>", text)
    if protected_blocks:
        text = _restore_style_and_script_blocks(text, protected_blocks)
    return text


def _apply_jlpt_script_transforms(raw_html: str) -> str:
    """还原 ``eggrolls-JLPT10k`` 模板脚本中的 ``setType()`` 与顶栏清理逻辑。

    该卡包把词性 ``{{VocabPoS}}`` 与例句类型 ``{{SentType1..4}}`` 写在 ``<script>`` 里，
    由 ``setType()`` 动态往 ``.VocabPoS / .VocabPlus / .SentKanji / .SentFurigana / .SentDef``
    注入 ``<em lang='ja'>［名］</em>``、``［例］``、``［関］``、``［対］``、``［訳］``、``［補］``，
    而 CSS 的 ``.LabelIndent`` 预设了 ``-3em`` 悬挂缩进给这个标签留位置。若直接删脚本不补标签，
    词性与关联词/反义词标记会丢失且整段文字向左悬空错位。
    """
    if "CardSide" not in raw_html and "VocabPoS" not in raw_html:
        return raw_html

    sent_types = ["例", "例", "例", "例"]
    st_match = JLPT_SENT_TYPES_SCRIPT_RE.search(raw_html)
    if st_match:
        parsed_types = re.findall(r"['\"]([^'\"]*)['\"]", st_match.group(1))
        for idx, val in enumerate(parsed_types[:4]):
            clean_val = val.strip()
            if clean_val and not clean_val.startswith("{{"):
                sent_types[idx] = clean_val

    vocab_pos = "名"
    pos_match = JLPT_VOCAB_POS_SCRIPT_RE.search(raw_html)
    if pos_match:
        cand = pos_match.group(1).strip()
        if cand and not cand.startswith("{{"):
            vocab_pos = cand

    text = JLPT_TOP_BAR_RE.sub("", raw_html)
    text = JLPT_SEARCH_LINK_RE.sub("", text)

    def _inject_tag(pattern: str, prefix_fn):
        idx_box = [0]

        def _repl(m):
            open_tag, inner, close_tag = m.group(1), m.group(2), m.group(3)
            cur_idx = idx_box[0]
            idx_box[0] += 1
            plain_inner = ANY_TAG_RE.sub("", inner).strip()
            if not plain_inner or "<em" in inner:
                return m.group(0)
            label = prefix_fn(cur_idx)
            return f"{open_tag}<em lang=\"ja\">［{label}］</em>{inner}{close_tag}"

        return re.sub(pattern, _repl, text, flags=re.I)

    text = _inject_tag(
        r'(<h3\b[^>]*\bclass\s*=\s*["\'][^"\']*\bVocabPoS\b[^"\']*["\'][^>]*>)([\s\S]*?)(</h3\s*>)',
        lambda _: vocab_pos,
    )
    text = _inject_tag(
        r'(<h3\b[^>]*\bclass\s*=\s*["\'][^"\']*\bVocabPlus\b[^"\']*["\'][^>]*>)([\s\S]*?)(</h3\s*>)',
        lambda _: "補",
    )
    text = _inject_tag(
        r'(<h3\b[^>]*\bclass\s*=\s*["\'][^"\']*\bSentKanji\b[^"\']*["\'][^>]*>)([\s\S]*?)(</h3\s*>)',
        lambda i: sent_types[i] if i < len(sent_types) else "例",
    )
    text = _inject_tag(
        r'(<h3\b[^>]*\bclass\s*=\s*["\'][^"\']*\bSentFurigana\b[^"\']*["\'][^>]*>)([\s\S]*?)(</h3\s*>)',
        lambda i: sent_types[i] if i < len(sent_types) else "例",
    )
    text = _inject_tag(
        r'(<h3\b[^>]*\bclass\s*=\s*["\'][^"\']*\bSentDef\b[^"\']*["\'][^>]*>)([\s\S]*?)(</h3\s*>)',
        lambda _: "訳",
    )
    return text


_TRACK_A_DROP_WITH_CONTENT_TAGS = frozenset({
    "script",
    "style",
    "iframe",
    "frame",
    "frameset",
    "object",
    "embed",
    "applet",
    "noscript",
    "template",
    "noframes",
    "noembed",
    "foreignobject",
    "title",
    "textarea",
    "animate",
    "animatetransform",
    "animatemotion",
    "set",
    "handler",
    "listener",
})
_TRACK_A_DROP_TAG_ONLY = frozenset({
    "meta",
    "link",
    "base",
    "form",
    "html",
    "head",
    "body",
})
_TRACK_A_VOID_TAGS = frozenset({
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr",
})
_TRACK_A_URL_ATTRS = frozenset({
    "href",
    "xlink:href",
    "src",
    "action",
    "data",
    "poster",
    "background",
})
_TRACK_A_BLOCKED_ATTRS = frozenset({
    "srcdoc",
    "formaction",
    "dynsrc",
    "lowsrc",
    "ping",
})
_SAFE_ATTR_NAME_RE = re.compile(r"^[a-zA-Z_:][a-zA-Z0-9_.:-]*$")
_SAFE_DATA_IMAGE_RE = re.compile(
    r"^data:image/(?:png|jpeg|jpg|gif|webp|bmp|avif)(?:;[a-z0-9=_-]+)*,",
    flags=re.I,
)
_CSS_COMMENT_RE = re.compile(r"/\*[\s\S]*?\*/")
_UNSAFE_STYLE_RE = re.compile(
    r"(?:expression\s*\(|javascript\s*:|vbscript\s*:|@import\b|behavior\s*:|-moz-binding\s*:|"
    r"url\s*\(\s*[\"']?\s*(?:javascript|vbscript|data\s*:\s*(?:text/html|image/svg|application/)))",
    flags=re.I,
)


def _is_safe_track_a_url(raw_val: str) -> bool:
    """Allows safe relative, http(s), file, mailto, tel, and raster image data URIs."""
    if not raw_val:
        return True
    cleaned = re.sub(r"[\x00-\x20\x7f]+", "", str(raw_val))
    if not cleaned:
        return True
    lower = cleaned.lower()
    if lower.startswith("#") or lower.startswith("/"):
        return True
    colon_idx = lower.find(":")
    if colon_idx < 0:
        return True
    # Relative path containing a colon after '/', '?', or '#'
    for sep in ("/", "?", "#"):
        sep_idx = lower.find(sep)
        if 0 <= sep_idx < colon_idx:
            return True
    scheme = lower[:colon_idx]
    if scheme in ("http", "https", "file", "mailto", "tel"):
        return True
    if scheme == "data":
        return bool(_SAFE_DATA_IMAGE_RE.match(cleaned))
    return False


def _is_unsafe_inline_style(raw_style: str) -> bool:
    if not raw_style:
        return False
    # Strip CSS comments and backslash escapes that could split keywords like `java\script:`
    deobfuscated = _CSS_COMMENT_RE.sub("", str(raw_style)).replace("\\", "")
    return bool(_UNSAFE_STYLE_RE.search(deobfuscated))


class _TrackAHtmlSanitizer(HTMLParser):
    """HTMLParser-based sanitizer for Track A card HTML rendered in the privileged WebView."""

    def __init__(self, reveal_hints: bool = True) -> None:
        super().__init__(convert_charrefs=False)
        self._reveal_hints = reveal_hints
        self._drop_stack: List[str] = []
        self._parts: List[str] = []

    def _emit_start(self, tag: str, attrs: List[Tuple[str, Any]], self_closing: bool) -> None:
        tag_lower = tag.lower()
        is_void = tag_lower in _TRACK_A_VOID_TAGS
        if self._drop_stack:
            if not self_closing and not is_void and tag_lower == self._drop_stack[-1]:
                self._drop_stack.append(tag_lower)
            return

        if tag_lower in _TRACK_A_DROP_WITH_CONTENT_TAGS:
            if not self_closing and not is_void:
                self._drop_stack.append(tag_lower)
            return

        if tag_lower in _TRACK_A_DROP_TAG_ONLY:
            return

        attr_map = {str(k or "").lower(): ("" if v is None else str(v)) for k, v in attrs}
        class_tokens = set(attr_map.get("class", "").lower().split())
        id_val = attr_map.get("id", "").strip().lower()
        is_hint_el = "hint" in class_tokens

        if tag_lower == "a" and is_hint_el:
            if not self_closing:
                self._drop_stack.append("a")
            return
        if tag_lower == "span" and id_val == "timer":
            if not self_closing:
                self._drop_stack.append("span")
            return
        if tag_lower == "input" and id_val == "typeans":
            return
        if tag_lower == "use":
            use_href = (attr_map.get("href") or attr_map.get("xlink:href") or "").strip()
            if not use_href.startswith("#"):
                if not self_closing:
                    self._drop_stack.append("use")
                return

        cleaned_attrs: List[str] = []
        for raw_name, raw_val in attrs:
            if not raw_name:
                continue
            name_lower = raw_name.lower()
            if not _SAFE_ATTR_NAME_RE.match(name_lower):
                continue
            if name_lower.startswith("on") or name_lower in _TRACK_A_BLOCKED_ATTRS:
                continue
            if raw_val is None:
                cleaned_attrs.append(f" {name_lower}")
                continue
            val_str = str(raw_val)
            if name_lower in _TRACK_A_URL_ATTRS and not _is_safe_track_a_url(val_str):
                continue
            if name_lower == "style":
                if self._reveal_hints and is_hint_el and DISPLAY_NONE_RE.search(val_str):
                    continue
                if _is_unsafe_inline_style(val_str):
                    continue
            escaped_val = html.escape(val_str, quote=True)
            cleaned_attrs.append(f' {name_lower}="{escaped_val}"')

        suffix = " /" if self_closing else ""
        self._parts.append(f"<{tag_lower}{''.join(cleaned_attrs)}{suffix}>")

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Any]]) -> None:
        self._emit_start(tag, attrs, self_closing=False)

    def handle_startendtag(self, tag: str, attrs: List[Tuple[str, Any]]) -> None:
        self._emit_start(tag, attrs, self_closing=True)

    def handle_endtag(self, tag: str) -> None:
        tag_lower = tag.lower()
        if self._drop_stack:
            if tag_lower == self._drop_stack[-1]:
                self._drop_stack.pop()
            return
        if (
            tag_lower in _TRACK_A_DROP_WITH_CONTENT_TAGS
            or tag_lower in _TRACK_A_DROP_TAG_ONLY
            or tag_lower in _TRACK_A_VOID_TAGS
        ):
            return
        self._parts.append(f"</{tag_lower}>")

    def handle_data(self, data: str) -> None:
        if not self._drop_stack:
            self._parts.append(data)

    def handle_entityref(self, name: str) -> None:
        if not self._drop_stack:
            self._parts.append(f"&{name};")

    def handle_charref(self, name: str) -> None:
        if not self._drop_stack:
            self._parts.append(f"&#{name};")

    def handle_comment(self, data: str) -> None:
        return

    def handle_decl(self, decl: str) -> None:
        return

    def handle_pi(self, data: str) -> None:
        return

    def unknown_decl(self, data: str) -> None:
        return

    def get_html(self) -> str:
        return "".join(self._parts)


def sanitize_rendered_card_html(
    raw_html: str,
    reveal_hints: bool = True,
    *,
    normalize_whitespace: bool = True,
) -> str:
    """把 Anki 模板或原始字段 HTML 清理成能安全塞进特权 React innerHTML 的形态。

    基于标准库 :class:`html.parser.HTMLParser` 逐标签/逐属性重建，防止正则清洗被
    HTML5 斜杠分隔属性（``<img src=x/onerror=...>``）、属性值内 ``>``、同源
    ``<iframe srcdoc>``、SVG ``<animate onbegin>`` 或 ``javascript:`` 链接绕过。
    """
    if not raw_html:
        return ""

    text = _apply_jlpt_script_transforms(str(raw_html))
    text = MEDIA_PLACEHOLDER_RE.sub("", text)
    text = MDX_INDEX_MARKER_RE.sub("", text)

    parser = _TrackAHtmlSanitizer(reveal_hints=reveal_hints)
    parser.feed(text)
    parser.close()
    cleaned = parser.get_html()

    if normalize_whitespace:
        cleaned = normalize_rendered_whitespace(cleaned)

    if "<ruby" in cleaned:
        cleaned = re.sub(
            r"(?<=[\u3040-\u30ff\u4e00-\u9fff\u3400-\u4dbf</>])\s+(?=<ruby\b|<b\b[^>]*>\s*<ruby\b)",
            "",
            cleaned,
        )
        cleaned = re.sub(r"(<b\b[^>]*>)\s+(?=<ruby\b)", r"\1", cleaned)
    if "color" in cleaned.lower():
        cleaned = adapt_inline_colors_for_studio_theme(cleaned)
    return cleaned


def sanitize_card_fragment_html(raw_html: str, reveal_hints: bool = True) -> str:
    """清洗非沙盒卡片原始字段/摘要 HTML，保留纯文本换行同时剥离所有可执行载体。"""
    return sanitize_rendered_card_html(
        raw_html,
        reveal_hints=reveal_hints,
        normalize_whitespace=False,
    )


def strip_front_side_from_answer(answer_html: str, question_html: str = "") -> str:
    """剥离背面模板（``afmt``）开头重复的 ``{{FrontSide}}`` 或重复题干。

    Anki 官方模板通常在 ``afmt`` 顶部写 ``{{FrontSide}}<hr id=answer>``，因为原生界面翻面时
    整页替换；而 Anki Studio 在复习界面、卡片库与 Cmd+K 预览中，上方已常驻展示了卡片正面，
    下方再渲染整段 ``answer_text`` 会导致正面词条/大字号题干重复出现两次，甚至在卡片库三行摘要
    中把真正的释义挤出可视区。
    """
    if not answer_html:
        return ""

    text = answer_html.strip()

    # 1. 标准 `<hr id=answer>` / `<hr id="answer">` 分割线
    hr_match = HR_ANSWER_RE.search(text)
    if hr_match:
        after_hr = text[hr_match.end() :].strip()
        if plain_text_of(after_hr) or "<img" in after_hr.lower():
            return after_hr

    # 2. `eggrolls-JLPT10k` 的 `<main id="FrontSide">...</main>` + `<main id="BackSide">`
    if MAIN_FRONTSIDE_RE.search(text) and MAIN_BACKSIDE_RE.search(text):
        without_front = MAIN_FRONTSIDE_RE.sub("", text, count=1)
        without_front = HIDDEN_VOCAB_AUDIO_DIV_RE.sub("", without_front).strip()
        if plain_text_of(without_front) or "<img" in without_front.lower():
            return without_front

    # 3. `afmt` 直接以 `{{FrontSide}}` 开头（无 `<hr id=answer>`，如 Chinese Grammar Wiki `Translation`）
    q_clean = (question_html or "").strip()
    if q_clean and text.startswith(q_clean) and len(text) > len(q_clean):
        rest = text[len(q_clean) :].strip()
        rest = re.sub(
            r'^(?:<div\b[^>]*\bclass\s*=\s*["\']?spacer\w*["\']?[^>]*>\s*</div\s*>\s*|<hr\b[^>]*>\s*|<br\s*/?>\s*)+',
            "",
            rest,
            flags=re.I,
        ).strip()
        if plain_text_of(rest) or "<img" in rest.lower():
            return rest

    # 4. `CGW-ValidExample` / `CGW-InvalidExample`：正面末尾是 `<div class="hanzi">...</div>`，背面开头重复该块
    hanzi_m = re.match(
        r'^(\s*<div\b[^>]*\bclass\s*=\s*["\']?hanzi["\']?[^>]*>[\s\S]*?</div\s*>)',
        text,
        flags=re.I,
    )
    if hanzi_m and q_clean and hanzi_m.group(1).strip() in q_clean:
        rest = text[hanzi_m.end() :].strip()
        rest = re.sub(
            r'^(?:<div\b[^>]*\bclass\s*=\s*["\']?spacer\w*["\']?[^>]*>\s*</div\s*>\s*)+',
            "",
            rest,
            flags=re.I,
        ).strip()
        if plain_text_of(rest):
            return rest

    return text


NEWLINE_RUN_RE = re.compile(r"\s*\n\s*")
MULTI_SPACE_RE = re.compile(r"[ \t]{2,}")
_PRE_PROTECT_RE = re.compile(r"<(pre|textarea)\b[^>]*>[\s\S]*?</\1\s*>", flags=re.I)


def normalize_rendered_whitespace(raw_html: str) -> str:
    """把模板缩进压平，同时完整保留 ``<pre>`` 与 ``<textarea>`` 块内的原始换行与缩进。"""
    if not raw_html:
        return ""
    pre_blocks: List[str] = []

    def _stash_pre(match: re.Match) -> str:
        pre_blocks.append(match.group(0))
        return f"\x00ANKI_PRE_{len(pre_blocks) - 1}\x00"

    masked = _PRE_PROTECT_RE.sub(_stash_pre, raw_html) if "<pre" in raw_html.lower() or "<textarea" in raw_html.lower() else raw_html
    text = NEWLINE_RUN_RE.sub(" ", masked)
    text = MULTI_SPACE_RE.sub(" ", text).strip()
    for idx, block in enumerate(pre_blocks):
        text = text.replace(f"\x00ANKI_PRE_{idx}\x00", block)
    return text


CSS_IMPORT_RE = re.compile(
    r"@import\s+(?:url\(\s*)?[\"']?([^\"')\s;]+)[\"']?\s*\)?\s*;", flags=re.I
)
CSS_URL_RE = re.compile(r"url\(\s*(['\"]?)([^'\")]+)\1\s*\)", flags=re.I)
CSS_COMMENT_RE = re.compile(r"/\*[\s\S]*?\*/")
CSS_TAG_RE = re.compile(r"</?[a-zA-Z][^>]*>")
CSS_ROOT_SELECTOR_RE = re.compile(r"^(?:html|body|:root)\b", flags=re.I)
CSS_DISPLAY_NONE_RE = re.compile(r"display\s*:\s*none\s*(?:!\s*important\s*)?;?", flags=re.I)
CSS_HARSH_CARD_BG_RE = re.compile(
    r"background(?:-color)?\s*:\s*(?:green|#008000|#0f0)\s*(?:!\s*important\s*)?;?",
    flags=re.I,
)
CSS_TALL_MIN_HEIGHT_RE = re.compile(
    r"min-height\s*:\s*[3-9]\d\dpx\s*(?:!\s*important\s*)?;?",
    flags=re.I,
)
CSS_AT_SCOPED = ("@media", "@supports", "@container", "@layer", "@document")
CARD_ROOT_CLASS = "anki-native-card"
# 正面专用作用域根：与背面同时出现在页面上（如 Cmd+K 同时预览两面）时，
# 两份模板 CSS 的 display 规则互不干扰。必须与前端 CommandPaletteModal 的
# NATIVE_CARD_FRONT_ROOT 保持一致。
CARD_FRONT_ROOT_CLASS = "anki-native-card-front"

_NIGHT_CLASS_NAME_RE = r"\.(?:nightMode|night_mode|night-mode)(?![A-Za-z0-9_-])"
_CSS_NIGHT_TOKEN_RE = re.compile(_NIGHT_CLASS_NAME_RE, flags=re.I)
_CSS_NOT_NIGHT_RE = re.compile(
    r":not\(\s*" + _NIGHT_CLASS_NAME_RE + r"\s*\)",
    flags=re.I,
)
_CSS_NIGHT_COMPOUND_TOKEN_RE = re.compile(
    r":(?:is|where)\(\s*(?:" + _NIGHT_CLASS_NAME_RE + r"\s*(?:,\s*" + _NIGHT_CLASS_NAME_RE + r"\s*)*)\)"
    r"|" + _NIGHT_CLASS_NAME_RE,
    flags=re.I,
)
_CSS_BASIC_ROOT_SEL_RE = re.compile(
    r"^(?:html|body|:root|\.card|body\.card|div\.card|html\s+body(?:\.card)?|html\s*>\s*body(?:\.card)?)$",
    flags=re.I,
)
_CSS_CLOZE_ONLY_SEL_RE = re.compile(
    r"^(?:span|div)?\.(?:cloze|cloze-inactive)(?:\[[^\]]*\])?$",
    flags=re.I,
)
_CSS_BASIC_AUX_SEL_RE = re.compile(
    r"^(?:hr|(?:span|div)?\.(?:cloze|cloze-inactive)|\.typeGood|\.typeBad|\.typeMissed|#typeans)$",
    flags=re.I,
)
_CSS_BASIC_LIGHT_BG_VALUES = frozenset(
    {
        "white",
        "#fff",
        "#ffffff",
        "#fafafa",
        "#f9f9f9",
        "#f8f8f8",
        "#f8f9fa",
        "#f8fafc",
        "rgb(255,255,255)",
        "rgba(255,255,255,1)",
        "transparent",
        "inherit",
        "initial",
        "unset",
        "none",
    }
)
_CSS_BASIC_DARK_FG_VALUES = frozenset(
    {
        "black",
        "#000",
        "#000000",
        "#111",
        "#111111",
        "#1a1a1a",
        "#1d1d1f",
        "#222",
        "#222222",
        "#333",
        "#333333",
        "rgb(0,0,0)",
        "rgba(0,0,0,1)",
        "inherit",
        "initial",
        "unset",
        "currentcolor",
    }
)
_CSS_NEUTRAL_PROP_VALUES = frozenset(
    {"transparent", "inherit", "initial", "unset", "none", "currentcolor"}
)
_CSS_LEADING_AT_STATEMENT_RE = re.compile(
    r"^\s*@(?:charset|namespace)\b[^;]*;\s*",
    flags=re.I,
)


_HTML_COMMENT_OR_SCRIPT_RE = re.compile(
    r"<!--[\s\S]*?-->|(<script\b[^>]*>[\s\S]*?</script\s*>)",
    flags=re.I,
)
_OPAQUE_BASE64_RE = re.compile(r"^[A-Za-z0-9+/=_-]{64,}$")
_OPAQUE_HEX_RE = re.compile(r"^(?:[0-9a-f]{64,}|[0-9A-F]{64,})$")
_OPAQUE_TOKEN_SCAN_RE = re.compile(r"[A-Za-z0-9+/=_-]{64,}")
_URL_PREFIX_RE = re.compile(r"^(?:https?://|ftp://|mailto:|data:|file://|www\.)", flags=re.I)


def extract_model_css_script_html(
    raw_css: str, media_dir: str = "", http_base_url: str = ""
) -> str:
    """从模板 ``css`` 字段里抽出通过 ``</style><script>...</script><style>`` 注入的头部脚本。

    部分第三方卡包（如加密题库把 CryptoJS 打进卡型 CSS 末尾）依赖 Anki 原生将 ``css`` 包进
    ``<style>...</style>`` 的行为，借 ``</style><script>...`` 跳出样式表在 ``<head>`` 中提前执行。
    这里采用单遍扫描跳过外部 HTML 注释、保留脚本内部字面 ``<!--``，并改写相对路径脚本 ``src``。
    """
    if not raw_css or "<script" not in raw_css.lower():
        return ""
    blocks = [
        m.group(1).strip()
        for m in _HTML_COMMENT_OR_SCRIPT_RE.finditer(raw_css)
        if m.group(1)
    ]
    if not blocks:
        return ""
    joined = "\n".join(blocks)
    if media_dir or http_base_url:
        joined = resolve_media_script_src_for_sandbox(
            joined, media_dir, http_base_url=http_base_url
        )
    return joined.strip()


def has_model_css_script(raw_css: str) -> bool:
    """判断模板 ``css`` 字段是否包含可执行（非注释）的 ``<script>`` 块。"""
    return bool(extract_model_css_script_html(raw_css))


def model_has_script_code(model: Any) -> bool:
    """判断卡型模板（CSS 或任一正/反面模板）是否包含可执行 ``<script>`` 代码。"""
    if not isinstance(model, dict):
        return False
    if has_model_css_script(str(model.get("css") or "")):
        return True
    try:
        for tmpl in (model.get("tmpls") or []):
            if not isinstance(tmpl, dict):
                continue
            qfmt = str(tmpl.get("qfmt") or "").lower()
            afmt = str(tmpl.get("afmt") or "").lower()
            if "<script" in qfmt or "<script" in afmt:
                return True
    except Exception:
        return False
    return False


def _is_opaque_cipher_token(token: str) -> bool:
    if len(token) < 64:
        return False
    if _URL_PREFIX_RE.match(token):
        return False
    if _OPAQUE_HEX_RE.match(token) and len(token) % 2 == 0:
        if re.search(r"[0-9]", token) and re.search(r"[a-fA-F]", token):
            return len(set(token.lower())) >= 10
        return False
    if _OPAQUE_BASE64_RE.match(token):
        if (
            re.search(r"[A-Z]", token)
            and re.search(r"[a-z]", token)
            and re.search(r"[0-9]", token)
            and len(set(token)) >= 16
        ):
            return True
    return False


def looks_like_opaque_ciphertext(raw_text: str) -> bool:
    """判断文本是否主要是长段 Base64 / Hex 密文（如脚本运行时解密的题库字段）。

    刻意要求同时满足字符集、长度（>= 64）与高字符多样性，并排除 URL，
    仅用于配合脚本卡型避免把整屏密文乱码直接展示给用户。
    """
    if not raw_text or not isinstance(raw_text, str):
        return False
    plain = plain_text_of(raw_text) if "<" in raw_text else raw_text.strip()
    if len(plain) < 64:
        return False
    if _URL_PREFIX_RE.match(plain):
        return False
    tokens = plain.split()
    if not tokens:
        return False
    if len(tokens) == 1:
        if _is_opaque_cipher_token(tokens[0]):
            return True
    elif all(len(t) >= 32 for t in tokens[:-1]):
        # 兼容按固定列宽（如 64/76 字符）换行的多行 Base64/Hex 密文
        joined = "".join(tokens)
        if len(joined) >= 80 and _is_opaque_cipher_token(joined):
            return True
    # 兼容密文外层包了简短 JSON/分隔符前缀（密文占比 >= 70%）的场景
    non_ws_len = sum(len(t) for t in tokens)
    if non_ws_len >= 64:
        cipher_chars = 0
        for m in _OPAQUE_TOKEN_SCAN_RE.finditer(plain):
            start = m.start()
            prefix = plain[max(0, start - 10) : start].lower()
            if "://" in prefix or "data:" in prefix:
                continue
            cand = m.group(0)
            if _is_opaque_cipher_token(cand):
                cipher_chars += len(cand)
        if cipher_chars >= 64 and (cipher_chars / non_ws_len) >= 0.7:
            return True
    return False


def encrypted_card_placeholder(lang: str = "zh-CN") -> str:
    """加密/脚本动态生成卡片在纯文本回退区与卡片库列表中的简短友好占位文案。"""
    return (
        "加密卡片 · 由卡组脚本动态渲染"
        if lang == "zh-CN"
        else "Encrypted card · rendered by deck script"
    )


def extract_model_css_text(raw_css: str) -> str:
    """从模板 ``css`` 字段里抽出纯 CSS 文本。

    第三方卡包（尤其 2016 年前后与脚本加密题库）会把整段 HTML/JS 写进 css 字段里：
    ``</style>``、``<style>``、``<!-- 注释 -->``、甚至一段 ``<script>``。原样插进
    ``<style>`` 会让样式表在第一个 ``</style>`` 处提前闭合，后面的片段变成页面上的可见乱码。
    这里先单遍剥离注释与 ``<script>``，再模拟 Anki 原生外包 ``<style>...</style>`` 抽取所有样式块。
    """
    if not raw_css:
        return ""
    stripped = _HTML_COMMENT_OR_SCRIPT_RE.sub("", raw_css)
    wrapped = f"<style>{stripped}</style>"
    blocks = re.findall(r"<style\b[^>]*>([\s\S]*?)</style\s*>", wrapped, flags=re.I)
    text = "\n".join(blocks) if blocks else stripped
    text = SCRIPT_BLOCK_RE.sub("", text)
    text = CSS_TAG_RE.sub("", text)
    return CSS_COMMENT_RE.sub("", text).strip()


_FONT_EXT_MIME: Dict[str, str] = {
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".eot": "application/vnd.ms-fontobject",
}
_MAX_INLINE_FONT_BYTES = 32 * 1024 * 1024
_MEDIA_FONT_DATA_URI_CACHE: Dict[Tuple[str, int, int], str] = {}
_MEDIA_FONT_RAW_B64_CACHE: Dict[Tuple[str, int, int], Tuple[str, str]] = {}


def read_sandbox_font_base64(media_dir: str, rel_name: str) -> Optional[Dict[str, str]]:
    """按需读取 ``collection.media`` 中的单个字体文件并返回 ``{file, mime, base64}``（受路径越界与 32MB 上限保护）。"""
    candidate = _resolve_media_subpath(media_dir, rel_name)
    if candidate is None:
        return None
    mime = _FONT_EXT_MIME.get(candidate.suffix.lower())
    if not mime:
        return None
    clean_rel = str(rel_name or "").split("?")[0].split("#")[0].strip().strip("'\"")
    clean_rel = urllib.parse.unquote(clean_rel).replace("\\", "/")
    if clean_rel.startswith("./"):
        clean_rel = clean_rel[2:]
    clean_rel = clean_rel.lstrip("/")
    try:
        st = candidate.stat()
        if st.st_size <= 0 or st.st_size > _MAX_INLINE_FONT_BYTES:
            return None
        cache_key = (str(candidate), int(st.st_mtime_ns), int(st.st_size))
        cached = _MEDIA_FONT_RAW_B64_CACHE.get(cache_key)
        if cached is not None:
            cached_mime, b64_str = cached
            return {"file": clean_rel, "mime": cached_mime, "base64": b64_str}
        b64_str = base64.b64encode(candidate.read_bytes()).decode("ascii")
        if len(_MEDIA_FONT_RAW_B64_CACHE) >= 16:
            oldest_key = next(iter(_MEDIA_FONT_RAW_B64_CACHE))
            _MEDIA_FONT_RAW_B64_CACHE.pop(oldest_key, None)
        _MEDIA_FONT_RAW_B64_CACHE[cache_key] = (mime, b64_str)
        return {"file": clean_rel, "mime": mime, "base64": b64_str}
    except Exception:
        return None


def _resolve_media_subpath(media_dir: str, rel_name: str) -> Path | None:
    if not media_dir or not rel_name:
        return None
    raw = str(rel_name).split("?")[0].split("#")[0].strip().strip("'\"")
    if not raw or "\x00" in raw:
        return None
    decoded = urllib.parse.unquote(raw).replace("\\", "/")
    clean = decoded[2:] if decoded.startswith("./") else decoded
    clean = clean.lstrip("/")
    if not clean or ":" in clean:
        return None
    try:
        root = Path(media_dir).resolve()
        candidate = (root / clean).resolve()
        candidate.relative_to(root)
        if not candidate.is_file():
            return None
        return candidate
    except Exception:
        return None


def _inline_media_font_data_uri(media_dir: str, rel_name: str) -> str:
    """将 ``collection.media`` 内的自定义字体转为 Data URI（供显式请求内联的场景复用）。"""
    candidate = _resolve_media_subpath(media_dir, rel_name)
    if candidate is None:
        return ""
    mime = _FONT_EXT_MIME.get(candidate.suffix.lower())
    if not mime:
        return ""
    try:
        st = candidate.stat()
        if st.st_size <= 0 or st.st_size > _MAX_INLINE_FONT_BYTES:
            return ""
        cache_key = (str(candidate), int(st.st_mtime_ns), int(st.st_size))
        cached = _MEDIA_FONT_DATA_URI_CACHE.get(cache_key)
        if cached is not None:
            return cached
        raw_info = read_sandbox_font_base64(media_dir, rel_name)
        if not raw_info:
            return ""
        uri = f"data:{raw_info['mime']};base64,{raw_info['base64']}"
        if len(_MEDIA_FONT_DATA_URI_CACHE) >= 32:
            oldest_key = next(iter(_MEDIA_FONT_DATA_URI_CACHE))
            _MEDIA_FONT_DATA_URI_CACHE.pop(oldest_key, None)
        _MEDIA_FONT_DATA_URI_CACHE[cache_key] = uri
        return uri
    except Exception:
        return ""


def _read_media_css(media_dir: str, rel_name: str, cap: int = 262_144) -> str:
    """读取 ``collection.media`` 里的样式表（``@import`` 目标或 ``<link>``）。"""
    if not media_dir or not rel_name:
        return ""
    clean = rel_name.split("?")[0].split("#")[0].strip().strip("'\"")
    clean = clean[2:] if clean.startswith("./") else clean
    if not clean or clean.lower().startswith(("http://", "https://", "//", "data:")):
        return ""
    try:
        path = _resolve_media_subpath(media_dir, clean)
        if path is None or path.stat().st_size > cap:
            return ""
        return path.read_text(encoding="utf-8", errors="replace")
    except Exception:
        return ""


def _rewrite_css_urls(
    css_text: str,
    media_dir: str,
    http_base_url: str = "",
    *,
    inline_fonts_for_sandbox: bool = False,
) -> str:
    """把 CSS 里的相对 ``url(...)`` 改成本地 HTTP / ``file://``，沙盒模式下自动将本地字体转为 Data URI。"""
    if not css_text or (not media_dir and not http_base_url):
        return css_text

    def _repl(match):
        quote, raw = match.group(1), match.group(2).strip()
        if not raw or raw.startswith(("#", "/")) or raw.lower().startswith(
            ("data:", "http://", "https://", "file://", "//", "blob:")
        ):
            return match.group(0)
        q = quote or '"'
        if inline_fonts_for_sandbox and media_dir:
            suffix = Path(raw.split("?")[0].split("#")[0]).suffix.lower()
            if suffix in _FONT_EXT_MIME:
                font_uri = _inline_media_font_data_uri(media_dir, raw)
                if font_uri:
                    return f"url({q}{font_uri}{q})"
        decoded_raw = urllib.parse.unquote(raw)
        uri = (
            _to_http_uri(http_base_url, decoded_raw)
            if http_base_url
            else _to_file_uri(media_dir, decoded_raw)
        )
        return f"url({q}{uri}{q})"

    return CSS_URL_RE.sub(_repl, css_text)


def _split_top_level(text: str, sep: str = ",") -> list[str]:
    parts: list[str] = []
    buf: list[str] = []
    depth = 0
    in_quote: Optional[str] = None
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        if in_quote is not None:
            buf.append(ch)
            if ch == "\\" and i + 1 < n:
                buf.append(text[i + 1])
                i += 2
                continue
            if ch == in_quote:
                in_quote = None
            i += 1
            continue
        if ch in ('"', "'"):
            in_quote = ch
            buf.append(ch)
            i += 1
            continue
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth = max(0, depth - 1)
        if ch == sep and depth == 0:
            parts.append("".join(buf))
            buf = []
        else:
            buf.append(ch)
        i += 1
    parts.append("".join(buf))
    return [p.strip() for p in parts if p.strip()]


def _iter_css_style_rules(css_text: str):
    """遍历 CSS 中的常规样式规则 ``(prelude, body)``（递归展开容器 at-rule，跳过 print/@keyframes/@font-face）。"""
    buf: list[str] = []
    i, n = 0, len(css_text)
    in_quote: Optional[str] = None
    while i < n:
        ch = css_text[i]
        if in_quote is not None:
            buf.append(ch)
            if ch == "\\" and i + 1 < n:
                buf.append(css_text[i + 1])
                i += 2
                continue
            if ch == in_quote:
                in_quote = None
            i += 1
            continue
        if ch in ('"', "'"):
            in_quote = ch
            buf.append(ch)
            i += 1
            continue
        if ch == "{":
            prelude = "".join(buf).strip()
            buf = []
            depth = 1
            i += 1
            start = i
            body_quote: Optional[str] = None
            while i < n and depth:
                bch = css_text[i]
                if body_quote is not None:
                    if bch == "\\" and i + 1 < n:
                        i += 2
                        continue
                    if bch == body_quote:
                        body_quote = None
                    i += 1
                    continue
                if bch in ('"', "'"):
                    body_quote = bch
                    i += 1
                    continue
                if bch == "{":
                    depth += 1
                elif bch == "}":
                    depth -= 1
                i += 1
            body = css_text[start : i - 1] if depth == 0 else css_text[start:]
            if not prelude:
                continue
            if prelude.startswith("@"):
                low = prelude.lower()
                if low.startswith(CSS_AT_SCOPED) and not re.match(
                    r"^@media\s+(?:only\s+)?print\b", low
                ):
                    yield from _iter_css_style_rules(body)
            else:
                yield (prelude, body)
            continue
        if ch == "}":
            buf = []
            i += 1
            continue
        if ch == ";":
            buf.append(ch)
            if "".join(buf).strip().startswith("@"):
                buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1


def _parse_css_declarations(body: str) -> list[tuple[str, str]]:
    decls: list[tuple[str, str]] = []
    for chunk in _split_top_level(body, ";"):
        if ":" not in chunk:
            continue
        prop, val = chunk.split(":", 1)
        prop_clean = prop.strip().lower()
        val_clean = val.strip()
        if prop_clean and val_clean:
            decls.append((prop_clean, val_clean))
    return decls


def _strip_leading_root_selectors(sel: str) -> str:
    rest = sel.strip()
    while True:
        m = CSS_ROOT_SELECTOR_RE.match(rest)
        if not m:
            break
        after = rest[m.end() :].strip()
        if after.startswith(">") and CSS_ROOT_SELECTOR_RE.match(after[1:].strip()):
            rest = after[1:].strip()
        else:
            rest = after
    return rest


_PSEUDO_FUNC_START_RE = re.compile(r":(not|is|where)\(", flags=re.I)


def _find_matching_paren(text: str, open_idx: int) -> int:
    depth = 1
    i = open_idx + 1
    n = len(text)
    in_quote: Optional[str] = None
    while i < n and depth > 0:
        ch = text[i]
        if in_quote is not None:
            if ch == "\\" and i + 1 < n:
                i += 2
                continue
            if ch == in_quote:
                in_quote = None
            i += 1
            continue
        if ch in ('"', "'"):
            in_quote = ch
            i += 1
            continue
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                return i
        i += 1
    return -1


def _expand_night_selector_variants(sel: str) -> list[tuple[str, str]]:
    """Splits pseudo-function lists (`:not(...)`, `:is(...)`, `:where(...)`) containing night-mode tokens.

    Returns list of `(force_mode, rewritten_sel)` where `force_mode` is `'not-night'` or `''`
    (meaning inspect remaining selector for `.nightMode` tokens normally).
    """
    m = _PSEUDO_FUNC_START_RE.search(sel)
    while m:
        close_idx = _find_matching_paren(sel, m.end() - 1)
        if close_idx < 0:
            break
        fn_name = m.group(1).lower()
        args = _split_top_level(sel[m.end() : close_idx], ",")
        if any(_CSS_NIGHT_TOKEN_RE.search(a) for a in args):
            prefix = sel[: m.start()]
            suffix = sel[close_idx + 1 :]
            if fn_name == "not":
                other_args = [a for a in args if not _CSS_NIGHT_TOKEN_RE.search(a)]
                replacement = f":not({', '.join(other_args)})" if other_args else ""
                rewritten = f"{prefix}{replacement}{suffix}".strip()
                out: list[tuple[str, str]] = []
                for sub_mode, sub_sel in _expand_night_selector_variants(rewritten):
                    out.append((sub_mode or "not-night", sub_sel))
                return out or [("not-night", rewritten)]
            else:
                night_args = [a for a in args if _CSS_NIGHT_TOKEN_RE.search(a)]
                other_args = [a for a in args if not _CSS_NIGHT_TOKEN_RE.search(a)]
                out = []
                # Collapse pure/partial night-mode args into concrete branches
                seen_night: set[str] = set()
                for n_arg in night_args:
                    collapsed = _CSS_NIGHT_TOKEN_RE.sub(".nightMode", n_arg)
                    if collapsed in seen_night:
                        continue
                    seen_night.add(collapsed)
                    candidate = f"{prefix}{n_arg}{suffix}".strip()
                    out.extend(_expand_night_selector_variants(candidate))
                if other_args:
                    other_fn = f":{fn_name}({', '.join(other_args)})"
                    candidate_other = f"{prefix}{other_fn}{suffix}".strip()
                    out.extend(_expand_night_selector_variants(candidate_other))
                return out
        m = _PSEUDO_FUNC_START_RE.search(sel, close_idx + 1)
    return [("", sel)]


def _strip_night_tokens_preserving_boundary(sel: str) -> tuple[str, bool]:
    """Strips night-mode class tokens from `sel`, returning `(rest, had_ws_before_leading_colon)`."""
    first_match = _CSS_NIGHT_TOKEN_RE.search(sel)
    had_ws_before_colon = False
    if first_match:
        before = sel[: first_match.start()]
        after = sel[first_match.end() :]
        if after and after[0].isspace() and after.lstrip().startswith(":") and (
            not before.strip() or _CSS_BASIC_ROOT_SEL_RE.match(before.strip())
        ):
            had_ws_before_colon = True
    cleaned = _CSS_NIGHT_TOKEN_RE.sub("", sel)
    cleaned = _strip_leading_root_selectors(cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    return cleaned, had_ws_before_colon


def classify_card_css_dark_mode(css_text: str) -> str:
    """判定模板 CSS 在非兼容模式（Track A）深色主题下的适配级别。

    返回值：
    - ``"dark-aware"``：模板显式声明了有效的 ``.nightMode`` / ``.night_mode`` / ``.night-mode``
      深色样式（排除仅遗留一条 ``.nightMode .cloze`` 却对正文硬编码浅色/深字的老模板）；
      深色下撤掉白纸兜底，并把夜色选择器接入宿主 ``.dark``。
    - ``"basic"``：仅包含 Anki 默认 Basic / 极简排版规则（仅根 ``.card`` 设默认白底黑字，
      子元素无硬编码颜色或背景）；深色下撤掉白纸兜底并切换为透明底 + 宿主文字色。
    - ``"light-only"``：第三方浅色硬编码模板；深色下保留白纸兜底保护可读性。
    """
    if not css_text or not css_text.strip():
        return "light-only"
    clean_css = CSS_COMMENT_RE.sub("", css_text)
    has_any_rule = False
    has_any_night_rule = False
    has_broad_night_rule = False
    basic_safe = True
    has_cloze_color_without_night = False

    for prelude, body in _iter_css_style_rules(clean_css):
        decls = _parse_css_declarations(body)
        if not decls:
            continue
        has_any_rule = True
        for raw_sel in _split_top_level(prelude):
            for force_mode, sel in _expand_night_selector_variants(raw_sel):
                is_pos_night = force_mode != "not-night" and bool(_CSS_NIGHT_TOKEN_RE.search(sel))
                if is_pos_night:
                    has_any_night_rule = True
                    rem, _ = _strip_night_tokens_preserving_boundary(sel)
                    rem = re.sub(
                        r"^(?:div)?\.card(?:\s*>\s*|\s+)", "", rem, flags=re.I
                    ).strip()
                    rem = rem.lstrip(">").strip()
                    if not _CSS_CLOZE_ONLY_SEL_RE.match(rem):
                        has_broad_night_rule = True
                    continue

                norm_sel = sel.strip()
                if _CSS_BASIC_ROOT_SEL_RE.match(norm_sel):
                    for prop, val in decls:
                        val_low = re.sub(r"\s+", "", val.lower())
                        if prop in ("color", "background", "background-color"):
                            if "!important" in val_low:
                                basic_safe = False
                                break
                            if prop in ("background", "background-color"):
                                if (
                                    "url(" in val_low
                                    or "gradient(" in val_low
                                    or val_low not in _CSS_BASIC_LIGHT_BG_VALUES
                                ):
                                    basic_safe = False
                                    break
                            elif prop == "color":
                                if val_low not in _CSS_BASIC_DARK_FG_VALUES:
                                    basic_safe = False
                                    break
                        elif (
                            prop == "background-image"
                            and val_low not in _CSS_NEUTRAL_PROP_VALUES
                        ):
                            basic_safe = False
                            break
                elif _CSS_CLOZE_ONLY_SEL_RE.match(norm_sel):
                    for prop, val in decls:
                        val_low = re.sub(r"\s+", "", val.lower())
                        if prop in (
                            "color",
                            "background",
                            "background-color",
                            "background-image",
                        ):
                            if val_low not in _CSS_NEUTRAL_PROP_VALUES:
                                has_cloze_color_without_night = True
                elif _CSS_BASIC_AUX_SEL_RE.match(norm_sel):
                    continue
                else:
                    for prop, val in decls:
                        val_low = re.sub(r"\s+", "", val.lower())
                        if prop in (
                            "color",
                            "background",
                            "background-color",
                            "background-image",
                        ):
                            if val_low not in _CSS_NEUTRAL_PROP_VALUES:
                                basic_safe = False
                                break

    if has_broad_night_rule:
        return "dark-aware"
    if has_any_night_rule and basic_safe:
        return "dark-aware"
    if has_any_rule and basic_safe and not has_cloze_color_without_night:
        return "basic"
    return "light-only"


_NAMED_CSS_COLORS: Dict[str, Tuple[int, int, int]] = {
    "black": (0, 0, 0),
    "white": (255, 255, 255),
    "snow": (255, 250, 250),
    "ivory": (255, 255, 240),
    "whitesmoke": (245, 245, 245),
    "ghostwhite": (248, 248, 255),
    "floralwhite": (255, 250, 240),
    "linen": (250, 240, 230),
    "beige": (245, 245, 220),
    "gainsboro": (220, 220, 220),
    "lightgray": (211, 211, 211),
    "lightgrey": (211, 211, 211),
    "silver": (192, 192, 192),
    "darkgray": (169, 169, 169),
    "darkgrey": (169, 169, 169),
    "gray": (128, 128, 128),
    "grey": (128, 128, 128),
    "dimgray": (105, 105, 105),
    "dimgrey": (105, 105, 105),
    "slategray": (112, 128, 144),
    "slategrey": (112, 128, 144),
    "darkslategray": (47, 79, 79),
    "darkslategrey": (47, 79, 79),
    "red": (255, 0, 0),
    "darkred": (139, 0, 0),
    "crimson": (220, 20, 60),
    "firebrick": (178, 34, 34),
    "maroon": (128, 0, 0),
    "coral": (255, 127, 80),
    "tomato": (255, 99, 71),
    "orange": (255, 165, 0),
    "darkorange": (255, 140, 0),
    "gold": (255, 215, 0),
    "yellow": (255, 255, 0),
    "olive": (128, 128, 0),
    "green": (0, 128, 0),
    "darkgreen": (0, 100, 0),
    "forestgreen": (34, 139, 34),
    "seagreen": (46, 139, 87),
    "lime": (0, 255, 0),
    "teal": (0, 128, 128),
    "cyan": (0, 255, 255),
    "aqua": (0, 255, 255),
    "blue": (0, 0, 255),
    "darkblue": (0, 0, 139),
    "mediumblue": (0, 0, 205),
    "navy": (0, 0, 128),
    "royalblue": (65, 105, 225),
    "dodgerblue": (30, 144, 255),
    "steelblue": (70, 130, 180),
    "skyblue": (135, 206, 235),
    "lightblue": (173, 216, 230),
    "indigo": (75, 0, 130),
    "purple": (128, 0, 128),
    "darkviolet": (148, 0, 211),
    "magenta": (255, 0, 255),
    "fuchsia": (255, 0, 255),
    "pink": (255, 192, 203),
    "deeppink": (255, 20, 147),
    "brown": (165, 42, 42),
    "chocolate": (210, 105, 30),
}
_LIGHT_CANVAS_RGB: Tuple[int, int, int] = (255, 255, 255)
_DARK_CANVAS_RGB: Tuple[int, int, int] = (28, 30, 40)
_RGBA_RE = re.compile(
    r"^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$"
)
_BG_IMAGE_OR_GRADIENT_RE = re.compile(
    r"\b(?:url|linear-gradient|radial-gradient|conic-gradient)\s*\(", re.I
)
_NIGHT_SEL_CHECK_RE = re.compile(r"\.(?:nightMode|night_mode|night-mode)\b")
_PURE_ROOT_STRIP_NIGHT_RE = re.compile(r"(?:html|body)?\.(?:nightMode|night_mode|night-mode)\b")
_PURE_ROOT_STRIP_TAG_RE = re.compile(r"^(?:html|body|:root)(?=\s|>|$|\.|#|\[|:)", re.I)


def _parse_css_color_rgb(raw: str) -> Optional[Tuple[int, int, int]]:
    s = re.sub(r"!\s*important", "", raw or "", flags=re.I).strip().lower()
    if not s or s in ("transparent", "inherit", "currentcolor", "none") or s.startswith("var("):
        return None
    if s in _NAMED_CSS_COLORS:
        return _NAMED_CSS_COLORS[s]
    if s.startswith("#"):
        hx = s[1:]
        if len(hx) in (3, 4):
            try:
                return (int(hx[0] * 2, 16), int(hx[1] * 2, 16), int(hx[2] * 2, 16))
            except ValueError:
                return None
        if len(hx) in (6, 8):
            try:
                return (int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16))
            except ValueError:
                return None
        return None
    m = _RGBA_RE.match(s)
    if not m:
        return None
    if m.group(4) is not None:
        raw_a = m.group(4)
        try:
            alpha = float(raw_a[:-1]) / 100.0 if raw_a.endswith("%") else float(raw_a)
            if alpha <= 0.12:
                return None
        except ValueError:
            pass
    try:
        return (int(round(float(m.group(1)))), int(round(float(m.group(2)))), int(round(float(m.group(3)))))
    except ValueError:
        return None


def _extract_bg_color_rgb(val: str) -> Tuple[Optional[Tuple[int, int, int]], bool]:
    low = (val or "").strip().lower()
    if _BG_IMAGE_OR_GRADIENT_RE.search(low):
        return None, True
    direct = _parse_css_color_rgb(low)
    if direct is not None:
        return direct, False
    for tok in re.sub(r"!\s*important", "", low, flags=re.I).strip().split():
        rgb = _parse_css_color_rgb(tok)
        if rgb is not None:
            return rgb, False
    return None, False


def _relative_luminance(rgb: Tuple[int, int, int]) -> float:
    def _to_lin(v: int) -> float:
        c = max(0.0, min(255.0, float(v))) / 255.0
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    return 0.2126 * _to_lin(rgb[0]) + 0.7152 * _to_lin(rgb[1]) + 0.0722 * _to_lin(rgb[2])


def _contrast_ratio(a: Tuple[int, int, int], b: Tuple[int, int, int]) -> float:
    l1, l2 = _relative_luminance(a), _relative_luminance(b)
    return (max(l1, l2) + 0.05) / (min(l1, l2) + 0.05)


def _rgb_to_hsl(rgb: Tuple[int, int, int]) -> Tuple[float, float, float]:
    r, g, b = rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0
    mx, mn = max(r, g, b), min(r, g, b)
    l = (mx + mn) / 2.0
    if mx == mn:
        return 0.0, 0.0, l
    d = mx - mn
    s = d / (2.0 - mx - mn) if l > 0.5 else d / (mx + mn)
    if mx == r:
        h = (g - b) / d + (6.0 if g < b else 0.0)
    elif mx == g:
        h = (b - r) / d + 2.0
    else:
        h = (r - g) / d + 4.0
    return h / 6.0, s, l


def _hsl_to_rgb(h: float, s: float, l: float) -> Tuple[int, int, int]:
    if s == 0.0:
        v = int(round(l * 255.0))
        return (v, v, v)

    def _hue2rgb(p: float, q: float, t: float) -> float:
        if t < 0.0:
            t += 1.0
        if t > 1.0:
            t -= 1.0
        if t < 1.0 / 6.0:
            return p + (q - p) * 6.0 * t
        if t < 0.5:
            return q
        if t < 2.0 / 3.0:
            return p + (q - p) * (2.0 / 3.0 - t) * 6.0
        return p

    q = l * (1.0 + s) if l < 0.5 else l + s - l * s
    p = 2.0 * l - q
    return (
        int(round(_hue2rgb(p, q, h + 1.0 / 3.0) * 255.0)),
        int(round(_hue2rgb(p, q, h) * 255.0)),
        int(round(_hue2rgb(p, q, h - 1.0 / 3.0) * 255.0)),
    )


def _rgb_to_hex(rgb: Tuple[int, int, int]) -> str:
    return "#{:02x}{:02x}{:02x}".format(
        max(0, min(255, int(round(rgb[0])))),
        max(0, min(255, int(round(rgb[1])))),
        max(0, min(255, int(round(rgb[2])))),
    )


def _adjust_accent_for_canvas(
    rgb: Tuple[int, int, int],
    target_canvas: Tuple[int, int, int],
    direction: str,
    target_ratio: float,
) -> str:
    h, s, start_l = _rgb_to_hsl(rgb)
    lo = start_l if direction == "lighten" else 0.08
    hi = 0.88 if direction == "lighten" else start_l
    best = rgb
    for _ in range(12):
        mid = (lo + hi) / 2.0
        cand = _hsl_to_rgb(h, min(s, 0.88), mid)
        if _contrast_ratio(cand, target_canvas) >= target_ratio:
            best = cand
            if direction == "lighten":
                hi = mid
            else:
                lo = mid
        else:
            if direction == "lighten":
                lo = mid
            else:
                hi = mid
    return _rgb_to_hex(best)


def _parse_studio_css_decls(body: str) -> list[tuple[str, str, bool]]:
    result: list[tuple[str, str, bool]] = []
    cur: list[str] = []
    quote: Optional[str] = None
    paren_depth = 0

    def _flush() -> None:
        trimmed = "".join(cur).strip()
        cur.clear()
        if not trimmed or ":" not in trimmed:
            return
        colon = trimmed.index(":")
        if colon <= 0:
            return
        prop = trimmed[:colon].strip().lower()
        raw_val = trimmed[colon + 1 :].strip()
        if not prop or not raw_val:
            return
        important = bool(re.search(r"!\s*important\s*$", raw_val, flags=re.I))
        val = re.sub(r"!\s*important\s*$", "", raw_val, flags=re.I).strip() if important else raw_val
        result.append((prop, val, important))

    i, n = 0, len(body)
    while i < n:
        ch = body[i]
        if quote is not None:
            cur.append(ch)
            if ch == "\\" and i + 1 < n:
                i += 1
                cur.append(body[i])
            elif ch == quote:
                quote = None
            i += 1
            continue
        if ch in ('"', "'"):
            quote = ch
            cur.append(ch)
        elif ch == "(":
            paren_depth += 1
            cur.append(ch)
        elif ch == ")":
            paren_depth = max(0, paren_depth - 1)
            cur.append(ch)
        elif ch == ";" and paren_depth == 0:
            _flush()
        else:
            cur.append(ch)
        i += 1
    _flush()
    return result


def _format_studio_css_decls(decls: list[tuple[str, str, bool]]) -> str:
    if not decls:
        return ""
    return "; ".join(f"{p}: {v}{' !important' if imp else ''}" for p, v, imp in decls) + ";"


def _is_pure_root_selector(sel: str) -> bool:
    s = (sel or "").strip()
    if not s:
        return False
    s = _PURE_ROOT_STRIP_NIGHT_RE.sub("", s).strip()
    s = _PURE_ROOT_STRIP_TAG_RE.sub("", s).strip()
    s = _PURE_ROOT_STRIP_TAG_RE.sub("", s).strip()
    if s.startswith(">"):
        s = s[1:].strip()
    if not s:
        return True
    return bool(re.match(r"^\.card\d*$", s, flags=re.I))


def _normalize_child_rule_for_studio_theme(
    decls: list[tuple[str, str, bool]], scoped_selectors: list[str]
) -> Tuple[str, list[str]]:
    """Track A §5.5 child-element color normalization (parity with Studio Cards cardCssEngine.ts)."""
    dark_decls: list[tuple[str, str, bool]] = []
    color_idx = -1
    color_rgb: Optional[Tuple[int, int, int]] = None
    bg_idx = -1
    bg_rgb: Optional[Tuple[int, int, int]] = None
    bg_has_img = False
    has_box_chrome = False

    for idx, (prop, val, _imp) in enumerate(decls):
        if prop == "color":
            parsed = _parse_css_color_rgb(val)
            if parsed is not None:
                color_idx = idx
                color_rgb = parsed
        elif prop in ("background", "background-color"):
            rgb, has_img = _extract_bg_color_rgb(val)
            if rgb is not None or has_img:
                bg_idx = idx
                bg_rgb = rgb
                bg_has_img = has_img
        elif prop in ("border", "border-color", "border-left", "border-radius", "padding", "box-shadow"):
            has_box_chrome = True

    next_decls = list(decls)
    has_own_bg = bg_idx >= 0
    has_own_color = color_idx >= 0 and color_rgb is not None

    # Case A: Paired container (declares both background and text color) -> preserve pair
    if has_own_bg and has_own_color:
        return _format_studio_css_decls(next_decls), []

    # Case B: Text color without own background -> preserve semantic accents, rescue extreme grayscale
    if not has_own_bg and has_own_color and color_rgb is not None:
        orig_prop, orig_val, orig_imp = next_decls[color_idx]
        lum = _relative_luminance(color_rgb)
        spread = max(color_rgb) - min(color_rgb)
        if spread <= 36:
            if lum < 0.22:
                dark_decls.append(("color", "var(--text-primary)" if lum < 0.05 else "var(--text-secondary)", orig_imp))
            elif lum > 0.55:
                next_decls[color_idx] = (orig_prop, "var(--text-primary)" if lum > 0.72 else "var(--text-secondary)", orig_imp)
                dark_decls.append(("color", orig_val, orig_imp))
        else:
            if _contrast_ratio(color_rgb, _LIGHT_CANVAS_RGB) < 4.5:
                next_decls[color_idx] = (orig_prop, _adjust_accent_for_canvas(color_rgb, _LIGHT_CANVAS_RGB, "darken", 4.8), orig_imp)
            if _contrast_ratio(color_rgb, _DARK_CANVAS_RGB) < 4.5:
                dark_decls.append(("color", _adjust_accent_for_canvas(color_rgb, _DARK_CANVAS_RGB, "lighten", 4.6), orig_imp))

    # Case C: Unpaired high-luminance wrapper background -> strip in dark (and plain white in light)
    if has_own_bg and not has_own_color and not bg_has_img and bg_rgb is not None:
        lum = _relative_luminance(bg_rgb)
        if lum > 0.72:
            _bp, _bv, orig_bg_imp = next_decls[bg_idx]
            if not has_box_chrome and lum > 0.88:
                next_decls[bg_idx] = ("background-color", "transparent", orig_bg_imp)
            dark_decls.append(("background-color", "var(--bg-subtle)" if has_box_chrome else "transparent", orig_bg_imp))

    dark_rules: list[str] = []
    if dark_decls:
        dark_sels = [f".dark {s}" for s in scoped_selectors if not s.startswith(".dark ")]
        if dark_sels:
            dark_rules.append(f"{', '.join(dark_sels)}{{{_format_studio_css_decls(dark_decls)}}}")
    return _format_studio_css_decls(next_decls), dark_rules


_INLINE_COLOR_TAG_RE = re.compile(r"<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>", re.S)
_FONT_COLOR_ATTR_RE = re.compile(r'\bcolor\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'=<>`]+))', re.I)
_STYLE_ATTR_RE = re.compile(r'\bstyle\s*=\s*(?:"([^"]*)"|\'([^\']*)\')', re.I)


def _compute_dual_theme_fg(raw_color: str) -> Optional[Tuple[str, str]]:
    """Return ``(light_fg, dark_fg)`` when an unpaired foreground color fails WCAG contrast on light or dark canvas."""
    rgb = _parse_css_color_rgb(raw_color)
    if rgb is None:
        return None
    orig = raw_color.strip()
    lum = _relative_luminance(rgb)
    spread = max(rgb) - min(rgb)
    light_override: Optional[str] = None
    dark_override: Optional[str] = None

    if spread <= 36:
        if lum < 0.22:
            dark_override = "var(--text-primary)" if lum < 0.05 else "var(--text-secondary)"
        elif lum > 0.55:
            light_override = "var(--text-primary)" if lum > 0.72 else "var(--text-secondary)"
    else:
        if _contrast_ratio(rgb, _LIGHT_CANVAS_RGB) < 4.5:
            light_override = _adjust_accent_for_canvas(rgb, _LIGHT_CANVAS_RGB, "darken", 4.8)
        if _contrast_ratio(rgb, _DARK_CANVAS_RGB) < 4.5:
            dark_override = _adjust_accent_for_canvas(rgb, _DARK_CANVAS_RGB, "lighten", 4.6)

    if light_override is None and dark_override is None:
        return None
    return (light_override or orig, dark_override or orig)


def adapt_inline_colors_for_studio_theme(raw_html: str) -> str:
    """Adapt unpaired HTML inline ``<font color="...">`` and ``style="color:..."`` for both Light and Dark Studio themes.

    Leaves any element that declares its own ``background`` / ``background-color`` untouched
    so paired badges/callouts keep their author-designed contrast.
    """
    if not raw_html or "color" not in raw_html.lower():
        return raw_html

    def _tag_repl(m: re.Match) -> str:
        tag_name = m.group(1)
        attrs = m.group(2)
        if not attrs or "color" not in attrs.lower():
            return m.group(0)
        if "--anki-fg-l" in attrs or "--anki-fg-d" in attrs:
            return m.group(0)

        style_m = _STYLE_ATTR_RE.search(attrs)
        style_val = ""
        if style_m:
            style_val = html.unescape(style_m.group(1) if style_m.group(1) is not None else (style_m.group(2) or ""))
            # Paired container with explicit background -> preserve author contrast
            if re.search(r"\bbackground(?:-color|-image)?\s*:", style_val, re.I):
                return m.group(0)

        raw_color = ""
        if style_val:
            for prop, val, _imp in _parse_studio_css_decls(style_val):
                if prop == "color":
                    raw_color = val
        if not raw_color and tag_name.lower() == "font":
            fc_m = _FONT_COLOR_ATTR_RE.search(attrs)
            if fc_m:
                raw_color = html.unescape(fc_m.group(1) or fc_m.group(2) or fc_m.group(3) or "").strip()

        if not raw_color:
            return m.group(0)

        pair = _compute_dual_theme_fg(raw_color)
        if pair is None:
            return m.group(0)
        light_fg, dark_fg = pair
        var_patch = f"--anki-fg-l:{light_fg};--anki-fg-d:{dark_fg};"

        if style_m:
            sep = "" if (not style_val.strip() or style_val.rstrip().endswith(";")) else ";"
            next_style = f"{style_val}{sep}{var_patch}"
            new_attrs = attrs[: style_m.start()] + f'style="{html.escape(next_style, quote=True)}"' + attrs[style_m.end() :]
        else:
            new_attrs = f'{attrs} style="{html.escape(var_patch, quote=True)}"'
        return f"<{tag_name}{new_attrs}>"

    return _INLINE_COLOR_TAG_RE.sub(_tag_repl, raw_html)


def _build_dark_card_preamble(scope: str) -> str:
    """为 Track A（默认模式）生成 Studio 统一视觉基座规则（对齐 Studio Cards §5.5）。

    - 浅色（净白/暖纸）与深色模式下，根选择器一律撤除白纸框，背景归一 transparent、字色归一 var(--text-primary)；
    - 深色下将 ``.anki-cloze-*`` 配色变量还原为 Studio 深色主题语义 Token。
    """
    return (
        f"{scope}, {scope} > .card{{background:transparent;background-color:transparent;background-image:none;color:var(--text-primary);}}\n"
        f".dark {scope}{{background:transparent;color:var(--text-primary);"
        "--anki-native-cloze-q-bg:var(--brand-soft-strong);"
        "--anki-native-cloze-q-fg:var(--brand-text);"
        "--anki-native-cloze-q-border:var(--brand-border);"
        "--anki-native-cloze-a-bg:var(--status-success-soft);"
        "--anki-native-cloze-a-fg:var(--status-success);"
        "--anki-native-cloze-lib-fg:var(--brand-text);}\n"
        f".dark {scope} > .card{{background:transparent;background-color:transparent;background-image:none;color:var(--text-primary);}}"
    )


def _insert_after_leading_at_statements(scoped_css: str, preamble: str) -> str:
    """把暗色前导规则插在头部 ``@charset`` / ``@namespace`` 语句之后，保持 CSS 语法合法。"""
    if not preamble:
        return scoped_css
    pos = 0
    while True:
        m = _CSS_LEADING_AT_STATEMENT_RE.match(scoped_css, pos)
        if not m:
            break
        pos = m.end()
    if pos == 0:
        return f"{preamble}\n{scoped_css}"
    return f"{scoped_css[:pos]}{preamble}\n{scoped_css[pos:]}"


def _scope_single_selector(
    sel: str,
    scope: str,
    enable_dark_mode: bool = False,
    force_mode: str = "",
) -> str:
    if enable_dark_mode:
        has_not_night = force_mode == "not-night"
        has_pos_night = (not has_not_night) and bool(_CSS_NIGHT_TOKEN_RE.search(sel))
        if has_pos_night or has_not_night:
            if has_pos_night:
                theme_prefix = ".dark"
                rest, had_ws_before_colon = _strip_night_tokens_preserving_boundary(sel)
            else:
                theme_prefix = "html:not(.dark)"
                rest = _strip_leading_root_selectors(sel)
                rest = re.sub(r"\s{2,}", " ", rest).strip()
                had_ws_before_colon = False
            if not rest:
                return f"{theme_prefix} {scope} > .card"
            if rest.startswith(">"):
                after_gt = rest[1:].strip()
                if re.match(r"^(?:div)?\.card\b", after_gt, flags=re.I):
                    return f"{theme_prefix} {scope} > {after_gt}"
                return f"{theme_prefix} {scope} > .card > {after_gt}"
            if rest.startswith("::"):
                if had_ws_before_colon:
                    return f"{theme_prefix} {scope} {rest}"
                return f"{theme_prefix} {scope} > .card{rest}"
            if rest.startswith(":"):
                if had_ws_before_colon:
                    return f"{theme_prefix} {scope} {rest}"
                return f"{theme_prefix} {scope}{rest}"
            return f"{theme_prefix} {scope} {rest}"

    root = CSS_ROOT_SELECTOR_RE.match(sel)
    if root:
        rest = sel[root.end() :].strip()
        return f"{scope} {rest}" if rest else scope
    return f"{scope} {sel}"


def _scope_selector_list(
    selectors: str, scope: str, enable_dark_mode: bool = False
) -> str:
    scoped: list[str] = []
    seen: set[str] = set()
    for raw_sel in _split_top_level(selectors):
        variants = (
            _expand_night_selector_variants(raw_sel)
            if enable_dark_mode
            else [("", raw_sel)]
        )
        for force_mode, sel in variants:
            mapped = _scope_single_selector(
                sel, scope, enable_dark_mode=enable_dark_mode, force_mode=force_mode
            )
            if mapped not in seen:
                seen.add(mapped)
                scoped.append(mapped)
    return ", ".join(scoped) if scoped else scope


def scope_card_css(
    css_text: str,
    scope: str = f".{CARD_ROOT_CLASS}",
    reveal_hidden: bool = True,
    enable_dark_mode: bool = False,
    normalize_for_studio_theme: bool = False,
) -> str:
    """把模板 CSS 的每条选择器都收进 ``scope`` 之下，避免污染整个插件界面。

    只做一层花括号扫描：``@media`` / ``@supports`` 之类容器规则往里递归，
    ``@keyframes`` / ``@font-face`` 原样保留（它们的作用域本来就是全局）。

    ``reveal_hidden`` 会顺手删掉 ``display:none`` 声明。理由：模板里被 CSS 藏起来的
    段落（``#ext_collins{{display:none}}`` 这种）本来靠 ``onclick="toggle('collins')"``
    点开，而脚本在本插件的 WebView 里不执行、内联事件也已清掉——留着这条规则，用户
    就永远看不到柯林斯解释。宁可比原生界面长一点，也不能让内容锁死在不可达状态。

    ``enable_dark_mode=True`` 时，将模板中的 ``.nightMode`` / ``.night_mode`` /
    ``.night-mode``（以及 ``:not(.nightMode)``）改写为依托宿主 ``.dark`` 的作用域选择器，
    让声明了深色样式的模板在非兼容模式下也能随 Studio 明暗主题实时切换。
    """
    if not css_text:
        return ""

    out: list[str] = []
    buf: list[str] = []
    i, n = 0, len(css_text)
    in_quote: Optional[str] = None
    while i < n:
        ch = css_text[i]
        if in_quote is not None:
            buf.append(ch)
            if ch == "\\" and i + 1 < n:
                buf.append(css_text[i + 1])
                i += 2
                continue
            if ch == in_quote:
                in_quote = None
            i += 1
            continue
        if ch in ('"', "'"):
            in_quote = ch
            buf.append(ch)
            i += 1
            continue
        if ch == "{":
            prelude = "".join(buf).strip()
            buf = []
            depth = 1
            i += 1
            start = i
            body_quote: Optional[str] = None
            while i < n and depth:
                bch = css_text[i]
                if body_quote is not None:
                    if bch == "\\" and i + 1 < n:
                        i += 2
                        continue
                    if bch == body_quote:
                        body_quote = None
                    i += 1
                    continue
                if bch in ('"', "'"):
                    body_quote = bch
                    i += 1
                    continue
                if bch == "{":
                    depth += 1
                elif bch == "}":
                    depth -= 1
                i += 1
            body = css_text[start : i - 1] if depth == 0 else css_text[start:]
            if not prelude:
                continue
            if prelude.startswith("@"):
                if prelude.lower().startswith(CSS_AT_SCOPED):
                    out.append(
                        f"{prelude}{{{scope_card_css(body, scope, reveal_hidden, enable_dark_mode=enable_dark_mode, normalize_for_studio_theme=normalize_for_studio_theme)}}}"
                    )
                else:
                    out.append(f"{prelude}{{{body}}}")
            else:
                if reveal_hidden:
                    body = CSS_DISPLAY_NONE_RE.sub("", body)
                body = CSS_HARSH_CARD_BG_RE.sub("", body)
                body = CSS_TALL_MIN_HEIGHT_RE.sub("", body)
                if not body.strip():
                    continue
                scoped_sel_str = _scope_selector_list(
                    prelude, scope, enable_dark_mode=enable_dark_mode
                )
                if not normalize_for_studio_theme:
                    out.append(f"{scoped_sel_str}{{{body}}}")
                    continue

                decls = _parse_studio_css_decls(body)
                if not decls:
                    continue
                raw_sels = [s for s in _split_top_level(prelude) if s.strip()]
                if raw_sels and all(_is_pure_root_selector(s) for s in raw_sels):
                    filtered = [
                        d for d in decls
                        if d[0] not in ("background", "background-color", "background-image", "color")
                    ]
                    if filtered:
                        out.append(f"{scoped_sel_str}{{{_format_studio_css_decls(filtered)}}}")
                    continue
                if any(_NIGHT_SEL_CHECK_RE.search(s) for s in raw_sels):
                    out.append(f"{scoped_sel_str}{{{_format_studio_css_decls(decls)}}}")
                    continue

                scoped_sel_list = [s.strip() for s in scoped_sel_str.split(",") if s.strip()]
                primary_body, dark_rules = _normalize_child_rule_for_studio_theme(decls, scoped_sel_list)
                if primary_body:
                    out.append(f"{scoped_sel_str}{{{primary_body}}}")
                out.extend(dark_rules)
            continue
        if ch == "}":
            buf = []
            i += 1
            continue
        if ch == ";":
            # @charset / @namespace 这类以分号结束的 at 语句必须单独输出并断开：
            # 若留在缓冲区里，它会和下一条选择器粘成 "prelude"，被当成 at-rule
            # 原样跳过——JLPT10k 的模板 CSS 开头就是 @charset "UTF-8";，导致紧跟的
            # .\!hidden{display:none!important} 既没作用域化、也没被揭开隐藏。
            buf.append(ch)
            prelude = "".join(buf).strip()
            if prelude.startswith("@"):
                out.append(prelude)
                buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1

    tail = "".join(buf).strip()
    if tail.startswith("@"):
        out.append(tail if tail.endswith(";") else f"{tail};")
    return "\n".join(out)


@lru_cache(maxsize=32)
def build_card_css(
    raw_css: str,
    media_dir: str,
    scope: str = f".{CARD_ROOT_CLASS}",
    http_base_url: str = "",
    reveal_hidden: bool = True,
) -> str:
    """模板 CSS → 可直接注入的、带作用域的样式表。

    ``@import`` 的目标（如柯林斯词典的 ``_collins_c.css``）会被展开并排到最前面，
    保持与 Anki 原生的层叠顺序一致——否则打开复习界面时那段样式要等文件加载才到，
    会先闪一下无样式的内容。
    """
    text = extract_model_css_text(raw_css)
    if not text:
        return ""

    parts: list[str] = []
    for name in CSS_IMPORT_RE.findall(text):
        imported = _read_media_css(media_dir, name)
        if not imported:
            continue
        _sub_imports, sub_rest = _split_css_imports(extract_model_css_text(imported))
        parts.append(_rewrite_css_urls(sub_rest, media_dir, http_base_url=http_base_url))
    _imports, rest = _split_css_imports(text)
    parts.append(_rewrite_css_urls(rest, media_dir, http_base_url=http_base_url))

    merged = "\n".join(p for p in parts if p and p.strip())
    if not merged.strip():
        return ""
    dark_mode_tier = classify_card_css_dark_mode(merged)
    scoped = scope_card_css(
        merged,
        scope,
        reveal_hidden=reveal_hidden,
        enable_dark_mode=True,
        normalize_for_studio_theme=True,
    )
    if scoped or dark_mode_tier:
        scoped = _insert_after_leading_at_statements(
            scoped, _build_dark_card_preamble(scope)
        )
    return scoped


_FONT_FACE_BLOCK_RE = re.compile(r"@font-face\s*\{([^}]*)\}", flags=re.I)
_FONT_FACE_FAMILY_RE = re.compile(r"\bfont-family\s*:\s*([^;\n]+)", flags=re.I)
_FONT_FACE_STYLE_RE = re.compile(r"\bfont-style\s*:\s*([^;\n]+)", flags=re.I)
_FONT_FACE_WEIGHT_RE = re.compile(r"\bfont-weight\s*:\s*([^;\n]+)", flags=re.I)
_FONT_FACE_STRETCH_RE = re.compile(r"\bfont-stretch\s*:\s*([^;\n]+)", flags=re.I)
_FONT_FACE_UNICODE_RANGE_RE = re.compile(r"\bunicode-range\s*:\s*([^;\n]+)", flags=re.I)
_FONT_FACE_SRC_URL_RE = re.compile(
    r"""url\(\s*(?:(['"])([^'"]+)\1|([^)"'\s]+))\s*\)""",
    flags=re.I,
)


def _strip_css_quotes(val: str) -> str:
    clean = str(val or "").strip()
    if len(clean) >= 2 and clean[0] == clean[-1] and clean[0] in ("'", '"'):
        clean = clean[1:-1].strip()
    return clean


def _dedupe_font_specs(items: List[Dict[str, str]]) -> Tuple[Dict[str, str], ...]:
    seen: set[Tuple[str, str, str, str, str]] = set()
    out: List[Dict[str, str]] = []
    for item in items:
        key = (
            item.get("family", ""),
            item.get("file", ""),
            item.get("style", ""),
            item.get("weight", ""),
            item.get("unicodeRange", ""),
        )
        if key in seen:
            continue
        seen.add(key)
        out.append(dict(item))
    return tuple(out)


@lru_cache(maxsize=128)
def extract_sandbox_font_faces(
    css_text: str, media_dir: str
) -> Tuple[str, Tuple[Dict[str, str], ...]]:
    """提取 CSS 内引用本地媒体字体文件的 ``@font-face`` 声明并从 CSS 文本中剔除，避免每卡重复内联 MB 级 Base64 字体或触发沙盒 403 请求。"""
    if not css_text or "@font-face" not in css_text.lower() or not media_dir:
        return css_text or "", ()

    collected: List[Dict[str, str]] = []

    def _replace_font_face(match: re.Match) -> str:
        body = match.group(1) or ""
        fam_m = _FONT_FACE_FAMILY_RE.search(body)
        if not fam_m:
            return match.group(0)
        family_raw = fam_m.group(1).split(",")[0]
        family = _strip_css_quotes(family_raw)
        if not family:
            return match.group(0)

        local_file: str = ""
        for url_m in _FONT_FACE_SRC_URL_RE.finditer(body):
            raw_url = (url_m.group(2) or url_m.group(3) or "").strip()
            if not raw_url:
                continue
            low = raw_url.lower()
            if low.startswith(("data:", "http://", "https://", "file://", "blob:", "//", "/")):
                continue
            clean_url = raw_url.split("?")[0].split("#")[0].strip()
            decoded = urllib.parse.unquote(clean_url).replace("\\", "/")
            if decoded.startswith("./"):
                decoded = decoded[2:]
            decoded = decoded.lstrip("/")
            if Path(decoded).suffix.lower() not in _FONT_EXT_MIME:
                continue
            candidate = _resolve_media_subpath(media_dir, decoded)
            if candidate is None:
                continue
            try:
                st = candidate.stat()
                if st.st_size <= 0 or st.st_size > _MAX_INLINE_FONT_BYTES:
                    continue
            except Exception:
                continue
            local_file = decoded
            break

        if not local_file:
            return match.group(0)

        spec: Dict[str, str] = {"family": family, "file": local_file}
        for key_name, pattern in (
            ("style", _FONT_FACE_STYLE_RE),
            ("weight", _FONT_FACE_WEIGHT_RE),
            ("stretch", _FONT_FACE_STRETCH_RE),
            ("unicodeRange", _FONT_FACE_UNICODE_RANGE_RE),
        ):
            m = pattern.search(body)
            if m:
                val = _strip_css_quotes(m.group(1))
                if val:
                    spec[key_name] = val
        collected.append(spec)
        return ""

    cleaned = _FONT_FACE_BLOCK_RE.sub(_replace_font_face, css_text)
    if not collected:
        return css_text, ()
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()
    return cleaned, _dedupe_font_specs(collected)


def _expand_sandbox_css_recursive(
    css_body: str,
    media_dir: str,
    http_base_url: str,
    *,
    seen: set[str],
    depth: int = 0,
    inline_fonts: bool = False,
    extracted_fonts: Optional[List[Dict[str, str]]] = None,
) -> str:
    imports, rest = _split_css_imports(css_body)
    parts: list[str] = []
    if depth < 2 and media_dir:
        for name in imports:
            clean_key = name.split("?")[0].split("#")[0].strip().strip("'\"")
            if not clean_key or clean_key in seen:
                continue
            seen.add(clean_key)
            imported = _read_media_css(media_dir, name)
            if not imported:
                continue
            parts.append(
                _expand_sandbox_css_recursive(
                    extract_model_css_text(imported),
                    media_dir,
                    http_base_url,
                    seen=seen,
                    depth=depth + 1,
                    inline_fonts=inline_fonts,
                    extracted_fonts=extracted_fonts,
                )
            )
    if not inline_fonts and media_dir:
        rest, fonts_found = extract_sandbox_font_faces(rest, media_dir)
        if fonts_found and extracted_fonts is not None:
            extracted_fonts.extend(fonts_found)
    parts.append(
        _rewrite_css_urls(
            rest,
            media_dir,
            http_base_url=http_base_url,
            inline_fonts_for_sandbox=inline_fonts,
        )
    )
    return "\n".join(p for p in parts if p and p.strip())


@lru_cache(maxsize=64)
def build_sandbox_card_css_and_fonts(
    raw_css: str, media_dir: str, http_base_url: str = ""
) -> Tuple[str, Tuple[Dict[str, str], ...]]:
    """生成轻量沙盒 CSS 并抽出自定义 ``@font-face`` 字体描述符（按卡型 LRU 缓存，不内联 MB 级字体数据）。"""
    text = extract_model_css_text(raw_css)
    if not text:
        return "", ()
    collected: List[Dict[str, str]] = []
    css_out = _expand_sandbox_css_recursive(
        text,
        media_dir,
        http_base_url,
        seen=set(),
        depth=0,
        inline_fonts=False,
        extracted_fonts=collected,
    ).strip()
    return css_out, _dedupe_font_specs(collected)


@lru_cache(maxsize=64)
def build_sandbox_card_css(
    raw_css: str, media_dir: str, http_base_url: str = "", *, inline_fonts: bool = False
) -> str:
    """供 Track B 沙盒 iframe 使用的完整模板 CSS（保留原始选择器与 display:none，展开 @import；默认剥离本地字体由父页面按需加载，传 ``inline_fonts=True`` 时兼容直接内联）。"""
    if not inline_fonts:
        return build_sandbox_card_css_and_fonts(raw_css, media_dir, http_base_url)[0]
    text = extract_model_css_text(raw_css)
    if not text:
        return ""
    return _expand_sandbox_css_recursive(
        text, media_dir, http_base_url, seen=set(), depth=0, inline_fonts=True
    ).strip()


def _split_css_imports(css_text: str) -> tuple[list[str], str]:
    names = CSS_IMPORT_RE.findall(css_text)
    return names, CSS_IMPORT_RE.sub("", css_text)


class NativeRender(NamedTuple):
    """一张卡走完 Anki 模板引擎之后的三样东西，外加它自己的作用域样式表。

    ``css`` 是**背面**用的样式表：会删掉模板里的 ``display:none``，把靠点击展开的
    段落（柯林斯详解、扩展例句）露出来，否则 WebView 不执行模板脚本就永远看不到。
    ``question_css`` 是**正面**用的同一份样式表，但保留 ``display:none``——原生正面
    本来就把这些段落藏着，露出来就会「正面多出一大段内容」。
    """

    question: str
    answer: str
    question_audio: List[str]
    answer_audio: List[str]
    css: str
    question_css: str = ""


def should_replace_front_on_flip(
    card, front_plain: str = "", full_answer_html: str = ""
) -> bool:
    """判断翻面时是否应该用 ``answer_text`` 整页替换正面。

    原生 Anki 翻面一律整页替换；在 Anki Studio 中，仅当 ``afmt`` 包含 ``{{FrontSide}}``
    或背面渲染结果已经包含正面题干文本（如部分作者直接在 ``afmt`` 开头重写 ``{{Word}}`` /
    ``<div class="hanzi">{{中文}}</div>``）时，才在翻面时隐藏上方常驻正面、整页切换为背面，
    彻底避免正面内容在翻面后上下重复两次。
    """
    try:
        tmpl = card.template() if hasattr(card, "template") else None
        if isinstance(tmpl, dict) and "{{FrontSide}}" in str(tmpl.get("afmt", "")):
            return True
    except Exception:
        pass
    try:
        note = card.note() if hasattr(card, "note") else None
        model = note.note_type() if (note is not None and hasattr(note, "note_type")) else None
        if isinstance(model, dict):
            tmpls = model.get("tmpls") or []
            ord_idx = int(getattr(card, "ord", 0) or 0)
            if 0 <= ord_idx < len(tmpls) and "{{FrontSide}}" in str(tmpls[ord_idx].get("afmt", "")):
                return True
    except Exception:
        pass

    clean_front = (front_plain or "").strip()
    if clean_front and full_answer_html:
        ans_plain = plain_text_of(full_answer_html)
        if clean_front in ans_plain:
            return True
    if not clean_front and full_answer_html and card is not None:
        try:
            q_html_raw = ""
            if hasattr(card, "render_output"):
                q_html_raw = _as_text(getattr(card.render_output(), "question_text", ""))
            ans_lower = full_answer_html.lower()
            for tag in IMG_TAG_RE.findall(q_html_raw):
                m_src = IMG_SRC_ATTR_RE.search(tag)
                if not m_src:
                    continue
                src_val = html.unescape(str(m_src.group(4) or m_src.group(5) or "").strip())
                if src_val and src_val.lower() in ans_lower:
                    return True
        except Exception:
            pass
    return False


def resolve_replace_front_on_flip(
    card,
    front_plain: str = "",
    native_answer: str = "",
    is_cloze: bool = False,
    is_image_occlusion: bool = False,
) -> bool:
    """复习与搜索两个服务共用的 ``replaceFrontOnFlip`` 判定。

    IO / Cloze 卡一律不整页替换：它们的“正面 / 背面”是同一张笔记的两种挖空视图，
    隐藏上方题干会直接丢掉当前挖空编号对应的提问面。搜索接口以前漏发这个字段，
    编辑器拿不到它就只能按普通卡处理，翻面预览会和复习界面不一致。
    """
    if is_cloze or is_image_occlusion:
        return False
    return should_replace_front_on_flip(card, front_plain, native_answer)


_NON_TRIVIAL_TMPL_TAG_RE = re.compile(r"<(?!/?(?:br|hr)\b)[a-zA-Z]", flags=re.I)
_NATIVE_CLOZE_OPEN_TAG_RE = re.compile(
    r'(<span\b[^>]*?\bclass\s*=\s*)(?:(["\'])([^"\']*\bcloze\b(?![-a-z])[^"\']*)\2|(cloze\b(?![-a-z])))([^>]*>)',
    flags=re.I,
)


def is_custom_styled_cloze_model(model: Any) -> bool:
    """判断挖空卡型是否携带自定义模板/样式（包括由标准卡型自动生成的伴生挖空卡型）。"""
    if not isinstance(model, dict) or int(model.get("type", 0) or 0) != 1:
        return False
    if model.get("anki_studio_companion_of"):
        return True
    for tmpl in (model.get("tmpls") or []):
        if not isinstance(tmpl, dict):
            continue
        blob = f"{tmpl.get('qfmt', '') or ''}\n{tmpl.get('afmt', '') or ''}"
        if _NON_TRIVIAL_TMPL_TAG_RE.search(blob):
            return True
    return False


def style_native_cloze_spans(raw_html: str, is_question_side: bool = True) -> str:
    """为 Anki 原生引擎渲染出的 ``<span class="cloze">`` 注入 Studio 胶囊高亮样式（保留内嵌 HTML）。"""
    if not raw_html or "cloze" not in raw_html.lower():
        return raw_html or ""
    extra_cls = "anki-cloze-question" if is_question_side else "anki-cloze-answer"

    def _repl(match: re.Match) -> str:
        prefix = match.group(1)
        quote = match.group(2) or '"'
        orig_cls = match.group(3) if match.group(3) is not None else (match.group(4) or "cloze")
        suffix = match.group(5)
        if "anki-cloze-question" in orig_cls or "anki-cloze-answer" in orig_cls:
            return match.group(0)
        return f"{prefix}{quote}{orig_cls} {extra_cls}{quote}{suffix}"

    return _NATIVE_CLOZE_OPEN_TAG_RE.sub(_repl, raw_html)


def split_native_cloze_answer(answer_html: str, question_html: str = "") -> Tuple[str, str, bool]:
    """拆分自定义挖空卡背面的正面揭示段与纯背面段，返回 ``(front_answer, back_only, replace_on_flip)``。"""
    if not answer_html:
        return "", "", False
    hr_m = HR_ANSWER_RE.search(answer_html)
    if hr_m:
        front_answer = answer_html[: hr_m.start()].strip()
        back_part = answer_html[hr_m.end() :].strip()
        has_back = bool(plain_text_of(back_part) or "<img" in back_part.lower())
        return front_answer, (back_part if has_back else ""), not has_back
    if 'class="cloze"' in answer_html or "class='cloze'" in answer_html or "class=cloze" in answer_html:
        return "", answer_html.strip(), True
    back_only = strip_front_side_from_answer(answer_html, question_html)
    return "", back_only, False


def render_native_card_sides(
    card, media_dir: str = "", strip_front_side: bool = True, raw_output=None, col=None
) -> NativeRender:
    """用 Anki 自己的模板引擎渲染正反两面，返回 :class:`NativeRender`。

    ``strip_front_side=True``（默认，供卡片库摘要与 Cmd+K 两段式预览使用）会调用
    :func:`strip_front_side_from_answer` 剥掉模板顶部重复的正面块；复习界面启用
    ``replaceFrontOnFlip`` 时传 ``strip_front_side=False``，由前端整页替换。
    """
    empty = NativeRender("", "", [], [], "")
    if card is None and raw_output is None:
        return empty
    output = raw_output
    if output is None:
        try:
            output = card.render_output()
        except Exception:
            return empty

    try:
        raw_q_text = _as_text(getattr(output, "question_text", ""))
        raw_a_text = _as_text(getattr(output, "answer_text", ""))
        if TYPE_ANS_TAG_RE.search(raw_q_text):
            raw_q_text = resolve_type_answer_tags(
                raw_q_text, card, is_question_side=True, col=col, for_sandbox=False
            )
        if TYPE_ANS_TAG_RE.search(raw_a_text):
            raw_a_text = resolve_type_answer_tags(
                raw_a_text, card, is_question_side=False, col=col, for_sandbox=False
            )
        # 正面保留 {{hint::…}} 的 display:none（不剧透），背面才揭开提示内容。
        question = sanitize_rendered_card_html(raw_q_text, reveal_hints=False)
        raw_answer_sanitized = sanitize_rendered_card_html(raw_a_text, reveal_hints=True)
        answer = (
            strip_front_side_from_answer(raw_answer_sanitized, question)
            if strip_front_side
            else raw_answer_sanitized
        )
        question_audio = _av_filenames(getattr(output, "question_av_tags", None))
        answer_audio = _av_filenames(getattr(output, "answer_av_tags", None))
        raw_css = _as_text(getattr(output, "css", ""))
        # 同一份模板 CSS 出两份作用域化结果：背面揭开隐藏段落，正面保留隐藏。
        page_css = build_card_css(raw_css, media_dir) if raw_css else ""
        question_css = (
            build_card_css(
                raw_css,
                media_dir,
                scope=f".{CARD_FRONT_ROOT_CLASS}",
                reveal_hidden=False,
            )
            if raw_css
            else ""
        )
    except Exception:
        return empty
    return NativeRender(question, answer, question_audio, answer_audio, page_css, question_css)


def _as_text(value) -> str:
    """模板渲染结果里的字段偶尔不是字符串（桩对象、None），统一兜成空串。"""
    return value if isinstance(value, str) else ""


def _av_filenames(tags) -> List[str]:
    names: List[str] = []
    for tag in tags or []:
        name = str(getattr(tag, "filename", "") or "").strip()
        if name and name not in names:
            names.append(name)
    return names


def extract_av_tokens(tags, *, card_id: Any = "", side: str = "q") -> List[str]:
    """提取音频文件名与原生 ``TTSTag``（编码为 ``anki-tts:<cardId>:<side>:<index>``）以保留正反面顺序。"""
    tokens: List[str] = []
    cid_str = str(card_id or "").strip()
    side_code = "a" if str(side or "").lower() == "a" else "q"
    for idx, tag in enumerate(tags or []):
        name = str(getattr(tag, "filename", "") or "").strip()
        if name:
            if name not in tokens:
                tokens.append(name)
            continue
        field_text = str(getattr(tag, "field_text", "") or "").strip()
        if field_text and cid_str:
            tts_tok = f"anki-tts:{cid_str}:{side_code}:{idx}"
            if tts_tok not in tokens:
                tokens.append(tts_tok)
    return tokens


def split_card_side_audio(
    native_question_audio: List[str],
    parsed_front_audio: List[str],
    native_answer_audio: List[str],
    parsed_back_audio: List[str],
) -> Tuple[List[str], List[str], List[str]]:
    """Split card audio into front-only, answer-only, and deduplicated combined lists."""
    front_files: List[str] = []
    for fname in list(native_question_audio or []) + list(parsed_front_audio or []):
        clean = str(fname or "").strip()
        if clean and clean not in front_files:
            front_files.append(clean)

    back_files: List[str] = []
    for fname in list(native_answer_audio or []) + list(parsed_back_audio or []):
        clean = str(fname or "").strip()
        # Exclude question-side sounds re-emitted on answer templates (e.g. Cloze `{{cloze:Text}}`)
        if clean and clean not in front_files and clean not in back_files:
            back_files.append(clean)

    combined: List[str] = list(front_files)
    for fname in back_files:
        if fname not in combined:
            combined.append(fname)

    return front_files, back_files, combined


def render_native_card_html(
    card, media_dir: str = ""
) -> tuple[str, list[str], str]:
    """只要背面：``(html, audio_files, css)``，见 :func:`render_native_card_sides`。"""
    sides = render_native_card_sides(card, media_dir)
    return sides.answer, sides.answer_audio, sides.css


ANKI_PLAY_TAG_RE = re.compile(r"\[anki:play:([^\]]+)\]", flags=re.I)
ANKI_TTS_TAG_RE = re.compile(r"\[anki:tts:[^\]]*\]", flags=re.I)


def resolve_media_script_src_for_sandbox(
    raw_html: str, media_dir: str = "", http_base_url: str = ""
) -> str:
    """将沙盒模板里的静态相对路径 ``<script src=\"_xxx.js\">`` 改写为本地媒体 HTTP/file URL。

    不依赖 ``<base href>``，避免破坏 ``href=\"#\"`` 锚点与内联 SVG ``url(#id)`` 引用。
    """
    if not raw_html or (not media_dir and not http_base_url):
        return raw_html or ""

    def _script_tag_replacer(tag_match: re.Match) -> str:
        tag = tag_match.group(0)

        def _attr_replacer(src_match: re.Match) -> str:
            lead, eq_part, quote, quoted_val, unquoted_val = src_match.groups()
            raw_src = quoted_val if quote is not None else unquoted_val
            src_clean = html.unescape(str(raw_src or "").strip())
            q = quote or '"'
            if not src_clean:
                return src_match.group(0)
            lower_src = src_clean.lower()
            if lower_src.startswith(("http://", "https://", "//", "data:", "blob:", "file://", "/")):
                return src_match.group(0)
            decoded_name = _resolve_media_filename(media_dir, src_clean)
            uri = (
                _to_http_uri(http_base_url, decoded_name)
                if http_base_url
                else _to_file_uri(media_dir, decoded_name)
            )
            return f'{lead}{eq_part}{q}{html.escape(uri, quote=True)}{q}'

        return IMG_SRC_ATTR_RE.sub(_attr_replacer, tag, count=1)

    return SCRIPT_OPEN_TAG_RE.sub(_script_tag_replacer, raw_html)


_JQUERY_USAGE_RE = re.compile(r"\bjquery\b|\$\s*[.(]", flags=re.I)
_MEDIA_EL_TAG_RE = re.compile(r"<(?:img|audio|video|source|track|embed|object)\b[^>]*>", flags=re.I)
_MEDIA_URL_ATTR_RE = re.compile(
    r'(\s|["\'])((?:src|poster|data)\s*=\s*)(?:(["\'])([^"\']*)\3|([^\s"\'=<>`]+))',
    flags=re.I,
)
_MEDIA_SRCSET_ATTR_RE = re.compile(
    r'(\s)(srcset\s*=\s*)(["\'])([^"\']*)\3',
    flags=re.I,
)
_LINK_STYLESHEET_TAG_RE = re.compile(r"<link\b[^>]*>", flags=re.I)
_LINK_REL_STYLESHEET_RE = re.compile(r'\brel\s*=\s*(?:["\']?stylesheet["\']?|\bstylesheet\b)', flags=re.I)
_LINK_HREF_RE = re.compile(
    r'(\bhref\s*=\s*)(?:(["\'])([^"\']*)\2|([^\s"\'=<>`]+))',
    flags=re.I,
)
_INLINE_STYLE_ATTR_RE = re.compile(r'(\bstyle\s*=\s*)(["\'])([\s\S]*?)\2', flags=re.I)
TYPE_ANS_TAG_RE = re.compile(r"\[\[type:((?:nc:)?(?:cloze:)?([^\]\r\n]+))\]\]", flags=re.I)


def _rewrite_relative_media_url(raw_url: str, media_dir: str, http_base_url: str) -> str:
    clean = html.unescape(str(raw_url or "").strip())
    if not clean:
        return ""
    lower = clean.lower()
    if clean.startswith("#") or lower.startswith(
        ("http://", "https://", "//", "data:", "blob:", "/")
    ):
        return ""
    if lower.startswith("file://"):
        local_p = _path_from_file_uri(clean)
        if local_p and Path(local_p).exists() and http_base_url and media_dir:
            try:
                rel_p = Path(local_p).resolve().relative_to(Path(media_dir).resolve()).as_posix()
                return _to_http_uri(http_base_url, rel_p)
            except Exception:
                return ""
        return ""
    decoded_name = _resolve_media_filename(media_dir, clean)
    return (
        _to_http_uri(http_base_url, decoded_name)
        if http_base_url
        else _to_file_uri(media_dir, decoded_name)
    )


def _rewrite_media_elements_for_sandbox(
    raw_html: str, media_dir: str, http_base_url: str
) -> str:
    if not raw_html or (not media_dir and not http_base_url):
        return raw_html

    def _tag_repl(tag_match: re.Match) -> str:
        tag = tag_match.group(0)

        def _srcset_repl(ss_match: re.Match) -> str:
            lead, eq_part, quote, val = ss_match.groups()
            candidates: List[str] = []
            changed = False
            for entry in val.split(","):
                stripped = entry.strip()
                if not stripped:
                    continue
                parts = stripped.split(None, 1)
                rewritten = _rewrite_relative_media_url(parts[0], media_dir, http_base_url)
                if rewritten:
                    changed = True
                    candidates.append(f"{rewritten} {parts[1]}" if len(parts) > 1 else rewritten)
                else:
                    candidates.append(stripped)
            if not changed:
                return ss_match.group(0)
            return f"{lead}{eq_part}{quote}{html.escape(', '.join(candidates), quote=True)}{quote}"

        def _attr_repl(attr_match: re.Match) -> str:
            lead, eq_part, quote, quoted_val, unquoted_val = attr_match.groups()
            raw_src = quoted_val if quote is not None else unquoted_val
            q = quote or '"'
            rewritten = _rewrite_relative_media_url(raw_src, media_dir, http_base_url)
            if not rewritten:
                return attr_match.group(0)
            return f"{lead}{eq_part}{q}{html.escape(rewritten, quote=True)}{q}"

        tag = _MEDIA_SRCSET_ATTR_RE.sub(_srcset_repl, tag)
        tag = _MEDIA_URL_ATTR_RE.sub(_attr_repl, tag)
        return tag

    return _MEDIA_EL_TAG_RE.sub(_tag_repl, raw_html)


def _inline_or_rewrite_links_for_sandbox(
    raw_html: str,
    media_dir: str,
    http_base_url: str,
    extracted_fonts: Optional[List[Dict[str, str]]] = None,
) -> str:
    if not raw_html or "<link" not in raw_html.lower():
        return raw_html

    def _repl(tag_match: re.Match) -> str:
        tag = tag_match.group(0)
        if not _LINK_REL_STYLESHEET_RE.search(tag):
            return tag
        href_m = _LINK_HREF_RE.search(tag)
        if not href_m:
            return tag
        eq_part, quote, q_val, uq_val = href_m.groups()
        raw_href = html.unescape(str((q_val if quote is not None else uq_val) or "").strip())
        if not raw_href or raw_href.startswith(("#", "/")) or raw_href.lower().startswith(
            ("http://", "https://", "//", "data:", "blob:", "file://")
        ):
            return tag
        if media_dir:
            css_content = _read_media_css(media_dir, raw_href)
            if css_content:
                resolved_css = _expand_sandbox_css_recursive(
                    extract_model_css_text(css_content),
                    media_dir,
                    http_base_url,
                    seen=set(),
                    depth=0,
                    inline_fonts=False,
                    extracted_fonts=extracted_fonts,
                )
                return f'<style data-anki-inlined-link="1">\n{resolved_css}\n</style>'
        if http_base_url:
            uri = _to_http_uri(http_base_url, urllib.parse.unquote(raw_href))
            q = quote or '"'
            new_href = f"{eq_part}{q}{html.escape(uri, quote=True)}{q}"
            return _LINK_HREF_RE.sub(lambda _m: new_href, tag, count=1)
        return tag

    return _LINK_STYLESHEET_TAG_RE.sub(_repl, raw_html)


def find_sandbox_preload_scripts(
    model: Any,
    media_dir: str = "",
    http_base_url: str = "",
    *,
    include_builtin_jquery: bool = False,
) -> List[str]:
    """按需为依赖 jQuery 的沙盒模板预载 ``_jquery.min.js``，并在原生环境下兜底预载 Anki 内置 jQuery 3.7.1。

    ``include_builtin_jquery=False`` 时保持“仅当 collection.media 存在自定义 _jquery 文件才返回”
    的严格离线合约；后端在真实 Anki `mediaServer` 可用时传入 ``include_builtin_jquery=True``。
    """
    if not isinstance(model, dict) or not http_base_url:
        return []
    if not media_dir and not include_builtin_jquery:
        return []
    try:
        parts: List[str] = [str(model.get("css") or "")]
        for tmpl in (model.get("tmpls") or []):
            if isinstance(tmpl, dict):
                parts.append(str(tmpl.get("qfmt") or ""))
                parts.append(str(tmpl.get("afmt") or ""))
        blob = "\n".join(parts)
    except Exception:
        return []
    lowered = blob.lower()
    if "<script" not in lowered:
        return []
    if not _JQUERY_USAGE_RE.search(blob) and "enhanced-cloze" not in lowered:
        return []
    if media_dir:
        media_root = Path(media_dir)
        for candidate in ("_jquery.min.js", "_jquery.js"):
            try:
                if (media_root / candidate).is_file():
                    return [_to_http_uri(http_base_url, candidate)]
            except Exception:
                continue
    if include_builtin_jquery:
        return [_to_http_uri(http_base_url, "_anki/js/vendor/jquery.min.js")]
    return []


def resolve_media_for_sandbox_with_fonts(
    raw_html: str, media_dir: str = "", http_base_url: str = ""
) -> Tuple[str, Tuple[Dict[str, str], ...]]:
    """为 Track B 沙盒 iframe 准备原始模板 HTML 并同时提取内嵌样式中的本地自定义字体列表。"""
    if not raw_html:
        return "", ()
    collected_fonts: List[Dict[str, str]] = []
    # 1. 先保护 <script> 块（只对标签头 <script src="..."> 做相对路径改写，绝不破坏 JS 字符串字面量）
    script_blocks: List[str] = []

    def _stash_script(match: re.Match) -> str:
        block = match.group(0)
        if media_dir or http_base_url:
            block = resolve_media_script_src_for_sandbox(
                block, media_dir, http_base_url=http_base_url
            )
        script_blocks.append(block)
        return f"\x00ANKI_SB_SCRIPT_{len(script_blocks) - 1}\x00"

    text = SCRIPT_BLOCK_RE.sub(_stash_script, str(raw_html))

    # 2. 展开本地 <link rel="stylesheet"> 并改写内联 <style> 与 style="...url(...)..."（不内联字体数据）
    text = _inline_or_rewrite_links_for_sandbox(
        text, media_dir, http_base_url, extracted_fonts=collected_fonts
    )

    def _style_repl(match: re.Match) -> str:
        full = match.group(0)
        open_end = full.find(">")
        close_start = full.rfind("<")
        if open_end < 0 or close_start <= open_end:
            return full
        css_body = full[open_end + 1 : close_start]
        if media_dir or http_base_url:
            css_body = _expand_sandbox_css_recursive(
                css_body,
                media_dir,
                http_base_url,
                seen=set(),
                depth=0,
                inline_fonts=False,
                extracted_fonts=collected_fonts,
            )
        return f"{full[: open_end + 1]}{css_body}{full[close_start:]}"

    style_blocks: List[str] = []

    def _stash_style(match: re.Match) -> str:
        style_blocks.append(_style_repl(match))
        return f"\x00ANKI_SB_STYLE_{len(style_blocks) - 1}\x00"

    text = STYLE_BLOCK_RE.sub(_stash_style, text)

    if media_dir or http_base_url:
        text = resolve_media_img_src_for_webview(text, media_dir, http_base_url=http_base_url)
        text = _rewrite_media_elements_for_sandbox(text, media_dir, http_base_url)
        text = _INLINE_STYLE_ATTR_RE.sub(
            lambda m: f"{m.group(1)}{m.group(2)}{_rewrite_css_urls(m.group(3), media_dir, http_base_url=http_base_url, inline_fonts_for_sandbox=False)}{m.group(2)}",
            text,
        )

    text = ANKI_PLAY_TAG_RE.sub(
        lambda m: (
            f'<a href="#" class="soundLink replay-button" data-anki-play="{html.escape(m.group(1).strip(), quote=True)}" '
            f'onclick="if(window.pycmd)window.pycmd(\x27play:{html.escape(m.group(1).strip())}\x27);return false;" '
            f'style="display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;'
            f'border-radius:999px;background:rgba(94,92,230,0.12);color:#5E5CE6;text-decoration:none;'
            f'font-size:11px;margin:0 4px;vertical-align:middle;">▶</a>'
        ),
        text,
    )
    text = ANKI_TTS_TAG_RE.sub("", text)

    for idx, block in enumerate(style_blocks):
        text = text.replace(f"\x00ANKI_SB_STYLE_{idx}\x00", block)
    for idx, block in enumerate(script_blocks):
        text = text.replace(f"\x00ANKI_SB_SCRIPT_{idx}\x00", block)

    text = convert_furigana_to_ruby(text, preserve_style_blocks=True)
    return text.strip(), _dedupe_font_specs(collected_fonts)


def resolve_media_for_sandbox(
    raw_html: str, media_dir: str = "", http_base_url: str = ""
) -> str:
    """为 Track B 沙盒 iframe 准备原始模板 HTML（保留 ``<script>``、内联 ``<style>``、``<link>`` 与全量媒体资源）。"""
    return resolve_media_for_sandbox_with_fonts(
        raw_html, media_dir, http_base_url=http_base_url
    )[0]


def compare_typed_answer_html(
    col, expected: str, provided: str, combining: bool = True
) -> str:
    """使用 Anki 原生 ``col.compare_answer`` 比对输入答案，无 ``col`` 时提供同构字符级 Diff 回退。"""
    exp_str = str(expected or "")
    prov_str = str(provided or "")
    if col is not None and hasattr(col, "compare_answer"):
        try:
            return str(col.compare_answer(exp_str, prov_str, combining=combining) or "")
        except TypeError:
            try:
                return str(col.compare_answer(exp_str, prov_str) or "")
            except Exception:
                pass
        except Exception:
            pass

    if not prov_str:
        return f'<code id="typeans"><span class="typeMissed">{html.escape(exp_str)}</span></code>'
    if prov_str == exp_str:
        return f'<code id="typeans"><span class="typeGood">{html.escape(exp_str)}</span></code>'

    sm = difflib.SequenceMatcher(None, prov_str, exp_str)
    typed_parts: List[str] = []
    corr_parts: List[str] = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        p_seg = html.escape(prov_str[i1:i2])
        e_seg = html.escape(exp_str[j1:j2])
        if tag == "equal":
            typed_parts.append(f'<span class="typeGood">{p_seg}</span>')
            corr_parts.append(f'<span class="typeGood">{e_seg}</span>')
        elif tag == "replace":
            if p_seg:
                typed_parts.append(f'<span class="typeBad">{p_seg}</span>')
            if e_seg:
                corr_parts.append(f'<span class="typeMissed">{e_seg}</span>')
        elif tag == "delete":
            if p_seg:
                typed_parts.append(f'<span class="typeBad">{p_seg}</span>')
        elif tag == "insert":
            if e_seg:
                corr_parts.append(f'<span class="typeMissed">{e_seg}</span>')
    return (
        f'<code id="typeans">{"".join(typed_parts)}'
        f'<br><span id="typearrow">&darr;</span><br>{"".join(corr_parts)}</code>'
    )


def _strip_expected_type_answer(raw_val: str) -> str:
    text = SOUND_TAG_RE.sub("", str(raw_val or ""))
    text = MEDIA_PLACEHOLDER_RE.sub("", text)
    text = SCRIPT_BLOCK_RE.sub("", text)
    text = STYLE_BLOCK_RE.sub("", text)
    text = RUBY_RT_RE.sub("", text)
    text = RUBY_RP_RE.sub("", text)
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    return html.unescape(text).strip()


def resolve_type_answer_tags(
    raw_html: str,
    card,
    *,
    is_question_side: bool,
    col=None,
    for_sandbox: bool = True,
) -> str:
    """将 Anki 原生 ``[[type:...]]`` / ``[[type:cloze:...]]`` / ``[[type:nc:...]]`` 标记转为输入框或比对槽。"""
    if not raw_html or "[[type:" not in raw_html.lower():
        return raw_html or ""

    note = None
    model: Dict[str, Any] = {}
    card_ord = 1
    if card is not None:
        try:
            card_ord = max(1, int(getattr(card, "ord", 0) or 0) + 1)
        except Exception:
            card_ord = 1
        try:
            note = card.note() if hasattr(card, "note") else None
        except Exception:
            note = None
        try:
            model = (
                note.note_type()
                if (note is not None and hasattr(note, "note_type"))
                else (card.note_type() if hasattr(card, "note_type") else {})
            ) or {}
        except Exception:
            model = {}

    flds_meta = model.get("flds") or []

    def _lookup_field(spec: str) -> tuple[str, bool, str, int, bool]:
        fld = spec.strip()
        combining = True
        is_cloze_type = False
        if fld.lower().startswith("nc:"):
            combining = False
            fld = fld[3:].strip()
        if fld.lower().startswith("cloze:"):
            is_cloze_type = True
            fld = fld[6:].strip()

        matched_meta = next(
            (f for f in flds_meta if isinstance(f, dict) and str(f.get("name", "")) == fld),
            None,
        )
        font_name = str((matched_meta or {}).get("font") or "Arial")
        try:
            font_size = int((matched_meta or {}).get("size") or 20)
        except (TypeError, ValueError):
            font_size = 20

        raw_field_val: str | None = None
        if note is not None:
            try:
                if hasattr(note, "__contains__") and fld in note:
                    raw_field_val = str(note[fld] or "")
                elif hasattr(note, "items"):
                    for k, v in note.items():
                        if str(k) == fld:
                            raw_field_val = str(v or "")
                            break
            except Exception:
                raw_field_val = None

        if raw_field_val is None:
            return "", combining, font_name, font_size, False

        if is_cloze_type:
            extracted = ""
            if col is not None and hasattr(col, "extract_cloze_for_typing"):
                try:
                    extracted = str(col.extract_cloze_for_typing(raw_field_val, card_ord) or "")
                except Exception:
                    extracted = ""
            if not extracted:
                ans_parts = [
                    strip_cloze_markup(ans)
                    for _s, _e, ord_s, ans, _h in iter_cloze_spans(raw_field_val)
                    if str(ord_s) == str(card_ord)
                ]
                extracted = ", ".join(p.strip() for p in ans_parts if p and p.strip())
            raw_field_val = extracted

        return _strip_expected_type_answer(raw_field_val), combining, font_name, font_size, True

    text = raw_html
    if not is_question_side:
        hr_m = HR_ANSWER_RE.search(text)
        if hr_m:
            before_hr = text[: hr_m.start()]
            after_hr = text[hr_m.end() :]
            if TYPE_ANS_TAG_RE.search(before_hr) and TYPE_ANS_TAG_RE.search(after_hr):
                text = TYPE_ANS_TAG_RE.sub("", before_hr) + text[hr_m.start() :]

    def _repl(match: re.Match) -> str:
        spec = match.group(1)
        expected_plain, combining, font_name, font_size, found = _lookup_field(spec)
        if not found or not expected_plain:
            return ""
        if not for_sandbox:
            if is_question_side:
                return ""
            return f'<code class="typeans">{html.escape(expected_plain)}</code>'
        safe_font = html.escape(font_name, quote=True)
        escaped_exp = html.escape(expected_plain, quote=True)
        comb_flag = "1" if combining else "0"
        if is_question_side:
            return (
                '<center>'
                f'<input type="text" id="typeans" data-anki-typeans="1" '
                f'data-typeans-expected="{escaped_exp}" '
                f'data-typeans-combining="{comb_flag}" '
                f'autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" '
                f'onkeypress="if(window._typeAnsPress)window._typeAnsPress(event);" '
                f"style=\"font-family: '{safe_font}', sans-serif; font-size: {font_size}px;\">"
                "</center>"
            )
        compared = compare_typed_answer_html(col, expected_plain, "", combining=combining)
        return (
            f'<div style="font-family: \'{safe_font}\', sans-serif; font-size: {font_size}px;">'
            f'<span id="anki-studio-typeans-slot" class="anki-typeans-slot" '
            f'data-typeans-expected="{escaped_exp}" '
            f'data-typeans-combining="{comb_flag}">{compared}</span>'
            "</div>"
        )

    return TYPE_ANS_TAG_RE.sub(_repl, text)


class SandboxRender(NamedTuple):
    """供 Track B 沙盒 iframe 渲染的正反面完整 HTML、未裁剪模板样式表、头部脚本与字体元数据。"""

    question: str
    answer: str
    css: str
    head_html: str = ""
    fonts: Tuple[Dict[str, str], ...] = ()


_SANDBOX_PROTECTED_BLOCK_RE = re.compile(
    r"(<script\b[^>]*>[\s\S]*?</script\s*>|<style\b[^>]*>[\s\S]*?</style\s*>)",
    flags=re.I,
)


def _render_sandbox_cloze_chunk(
    chunk: str, cloze_ord: int, is_question_side: bool
) -> str:
    spans = iter_cloze_spans(chunk)
    if not spans:
        return chunk
    target_idx = str(max(1, cloze_ord))
    out: list[str] = []
    last = 0
    for start, end, c_num, c_ans, c_hint in spans:
        out.append(chunk[last:start])
        if c_num == target_idx:
            if is_question_side:
                clean_hint = strip_cloze_markup(c_hint) if c_hint else ""
                hint_label = html.escape(clean_hint) if clean_hint else "..."
                clean_ans = strip_cloze_markup(c_ans)
                cloze_attr = html.escape(plain_text_of(clean_ans) or clean_ans, quote=True)
                out.append(
                    f'<span class="cloze" data-cloze="{cloze_attr}" '
                    f'data-ordinal="{c_num}">[{hint_label}]</span>'
                )
            else:
                inner = _render_sandbox_cloze_chunk(c_ans, cloze_ord, False)
                out.append(f'<span class="cloze" data-ordinal="{c_num}">{inner}</span>')
        else:
            inner = _render_sandbox_cloze_chunk(c_ans, cloze_ord, is_question_side)
            out.append(f'<span class="cloze-inactive" data-ordinal="{c_num}">{inner}</span>')
        last = end
    out.append(chunk[last:])
    return "".join(out)


def _render_literal_cloze_for_sandbox(
    raw_html: str, cloze_ord: int = 1, is_question_side: bool = True
) -> str:
    """为尚未转换的标准卡型保留字面 ``{{cN::...}}``（含嵌套挖空）时在兼容模式沙盒内渲染合法挖空状态，跳过脚本与样式块。"""
    if not raw_html or "{{c" not in raw_html.lower():
        return raw_html or ""
    if _NATIVE_CLOZE_OPEN_TAG_RE.search(raw_html):
        return raw_html
    parts = _SANDBOX_PROTECTED_BLOCK_RE.split(raw_html)
    for idx in range(0, len(parts), 2):
        if parts[idx] and "{{c" in parts[idx].lower():
            parts[idx] = _render_sandbox_cloze_chunk(parts[idx], cloze_ord, is_question_side)
    return "".join(parts)


def render_sandbox_card_sides(
    card, media_dir: str = "", http_base_url: str = "", raw_output=None, col=None
) -> SandboxRender:
    """使用 Anki 原生 ``card.render_output()`` 生成保留 ``<script>`` 与交互逻辑的沙盒 HTML。"""
    empty = SandboxRender("", "", "", "")
    if card is None and raw_output is None:
        return empty
    output = raw_output
    if output is None:
        try:
            output = card.render_output()
        except Exception:
            return empty
    try:
        q_raw = _as_text(getattr(output, "question_text", ""))
        a_raw = _as_text(getattr(output, "answer_text", ""))
        raw_css = _as_text(getattr(output, "css", ""))

        is_io_card = False
        card_cloze_ord = 1
        model_css = ""
        if card is not None:
            card_cloze_ord = max(1, int(getattr(card, "ord", 0) or 0) + 1)
            try:
                note_obj = card.note() if hasattr(card, "note") else None
                model_obj = (
                    note_obj.note_type()
                    if note_obj is not None and hasattr(note_obj, "note_type")
                    else None
                )
                if isinstance(model_obj, dict):
                    is_io_card = is_image_occlusion_model(model_obj)
                    model_css = _as_text(model_obj.get("css", ""))
            except Exception:
                is_io_card = False
                model_css = ""

        if (
            not is_io_card
            and "anki-io-rect" not in q_raw
            and not IO_SHAPE_RE.search(q_raw)
            and not IO_SHAPE_RE.search(a_raw)
        ):
            if CLOZE_RE.search(q_raw):
                q_raw = _render_literal_cloze_for_sandbox(
                    q_raw, cloze_ord=card_cloze_ord, is_question_side=True
                )
            if CLOZE_RE.search(a_raw):
                a_raw = _render_literal_cloze_for_sandbox(
                    a_raw, cloze_ord=card_cloze_ord, is_question_side=False
                )

        if "[[type:" in q_raw.lower():
            q_raw = resolve_type_answer_tags(
                q_raw, card, is_question_side=True, col=col, for_sandbox=True
            )
        if "[[type:" in a_raw.lower():
            a_raw = resolve_type_answer_tags(
                a_raw, card, is_question_side=False, col=col, for_sandbox=True
            )

        q_html, q_fonts = resolve_media_for_sandbox_with_fonts(
            q_raw, media_dir, http_base_url=http_base_url
        )
        a_html, a_fonts = resolve_media_for_sandbox_with_fonts(
            a_raw, media_dir, http_base_url=http_base_url
        )
        effective_css = raw_css or model_css
        css_out, css_fonts = (
            build_sandbox_card_css_and_fonts(effective_css, media_dir, http_base_url=http_base_url)
            if effective_css
            else ("", ())
        )
        all_fonts = _dedupe_font_specs(list(css_fonts) + list(q_fonts) + list(a_fonts))
        head_html = extract_model_css_script_html(
            raw_css, media_dir, http_base_url=http_base_url
        )
        if not head_html and model_css and model_css != raw_css:
            head_html = extract_model_css_script_html(
                model_css, media_dir, http_base_url=http_base_url
            )
        return SandboxRender(q_html, a_html, css_out, head_html, all_fonts)
    except Exception:
        return empty


METADATA_FIELD_LOWER = {
    "noteid",
    "note id",
    "id",
    "guid",
    "uuid",
    "link",
    "level",
    "suborder",
    "honorific",
    "index",
    "order",
    "序号",
    "编号",
    "audio",
    "vocabaudio",
    "vocabpitch",
    "vocabpos",
    "example type",
    "source url",
    "article title",
}


def pick_display_field(fields: Dict[str, str], rendered_front: str) -> str:
    """挑出“正面真正显示的那个字段”。

    Anki 的正面是模板算出来的，跟字段顺序没关系；插件却一直拿 ``fields[0]`` 当正面。
    对绝大多数卡包没问题（第一个字段就是主词），碰上 ``eggrolls-JLPT10k`` 或
    ``N1N2N3N4N5`` 这种把 ``NoteID`` / ``Note ID`` 排在第一位的卡包，正面就直接是一串 uuid。

    判定办法：按字段顺序找第一个“内容真的出现在模板正面里”的字段（通过 :func:`plain_text_of`
    自动剥除日语振假名方括号 ``漢字[かな]`` 与 ``<rt>`` 注音再比对）。若正面是蓝宝书的
    ``例文カード``（``class="sentenceexample"``），优先从例句字段中匹配。
    """
    if not fields:
        return ""
    first_key = next(iter(fields))
    probe_front = plain_text_of(rendered_front)
    if not probe_front:
        return first_key

    is_sentence_card = (
        "sentenceexample" in (rendered_front or "")
        and 'class="word"' not in (rendered_front or "")
    )

    candidate_items = list(fields.items())
    if is_sentence_card:
        example_items = [
            (k, v) for k, v in candidate_items if k.lower().startswith("example")
        ]
        other_items = [
            (k, v) for k, v in candidate_items if not k.lower().startswith("example")
        ]
        candidate_items = example_items + other_items

    for name, value in candidate_items:
        if name.strip().lower() in METADATA_FIELD_LOWER:
            continue
        probe = plain_text_of(value)
        if not probe:
            continue
        if probe in probe_front:
            return name
        probe_no_tilde = probe.lstrip("～〜~- ").strip()
        if len(probe_no_tilde) >= 2 and probe_no_tilde in probe_front:
            return name

    for name, value in fields.items():
        probe = plain_text_of(value)
        if probe and probe in probe_front:
            return name

    return first_key


_TEMPLATE_FIELD_TOKEN_RE = re.compile(r"\{\{([^{}]+)\}\}")
_TEMPLATE_FIELD_PREFIX_RE = re.compile(
    r"^(?:[#/^]|text:|type:|cloze:|hint:|tts:|furigana:)", flags=re.I
)
_TEMPLATE_SPECIAL_FIELDS = {
    "frontside",
    "tags",
    "deck",
    "subdeck",
    "card",
    "cardflag",
    "type",
    "notetype",
}


def card_template_dict(card) -> Dict[str, Any]:
    """取这张卡**自己的**模板，而不是 note type 的第一个模板。

    多模板卡型（日→中 / 中→日、正问 / 反问）的正面字段完全由 ``card.ord`` 指向的
    模板决定；只看 ``fields[0]`` 或 ``tmpls[0]`` 都会把另一条模板的字段当成正面，
    于是“多模板卡片”的正面渲染、整页翻面判定会串到另一条模板上。
    """
    if card is None:
        return {}
    try:
        template = card.template() if hasattr(card, "template") else None
        if isinstance(template, dict) and template:
            return template
    except Exception:
        pass
    try:
        note = card.note() if hasattr(card, "note") else None
        model = note.note_type() if (note is not None and hasattr(note, "note_type")) else None
        if isinstance(model, dict):
            tmpls = model.get("tmpls") or []
            ord_idx = int(getattr(card, "ord", 0) or 0)
            if 0 <= ord_idx < len(tmpls) and isinstance(tmpls[ord_idx], dict):
                return tmpls[ord_idx]
    except Exception:
        pass
    return {}


def template_field_references(qfmt: str) -> List[str]:
    """按出现顺序抽出模板正面 ``qfmt`` 引用到的字段名。

    去掉 ``{{text:字段}}`` / ``{{type:字段}}`` / ``{{#条件}}`` / ``{{/条件}}`` 这些修饰，
    过滤 ``FrontSide``、``Tags``、``Card`` 等特殊 token，保留真实的字段名。
    """
    refs: List[str] = []
    for raw in _TEMPLATE_FIELD_TOKEN_RE.findall(qfmt or ""):
        token = raw.strip()
        if not token:
            continue
        token = _TEMPLATE_FIELD_PREFIX_RE.sub("", token).strip()
        if not token or token.lower() in _TEMPLATE_SPECIAL_FIELDS:
            continue
        if token not in refs:
            refs.append(token)
    return refs


def resolve_front_field_name(
    fields: Dict[str, str], rendered_front: str, card=None
) -> str:
    """判定“这张卡当前模板的正面字段”，模板优先、内容比对兜底。

    为什么不能只靠 :func:`pick_display_field`：它按“字段内容出现在渲染正面里”猜，
    多模板卡型下两条模板共用的字段（例句、释义）会互相命中，猜到的未必是当前模板的
    正面。模板的 ``qfmt`` 才是 Anki 判定正面的真实依据——按它引用的字段顺序取第一个
    非空且确实出现在渲染结果里的字段，确定性强得多；模板不可用时再回落到内容比对。
    """
    if not fields:
        return ""
    if card is not None:
        template = card_template_dict(card)
        if template:
            references = template_field_references(str(template.get("qfmt", "") or ""))
            if references:
                probe_front = plain_text_of(rendered_front)
                for name in references:
                    if name not in fields:
                        continue
                    if name.strip().lower() in METADATA_FIELD_LOWER:
                        continue
                    probe = plain_text_of(fields.get(name, ""))
                    if not probe:
                        continue
                    if CLOZE_RE.search(fields.get(name, "") or ""):
                        return name
                    if not probe_front or probe in probe_front:
                        return name
    return pick_display_field(fields, rendered_front)


INLINE_FORMAT_TAG_RE = re.compile(
    r"</?(?:ruby|rb|rp|b|strong|i|em|u|s|font|sub|sup|mark|span)\b[^>]*>",
    flags=re.I,
)


def plain_text_of(raw_html: str) -> str:
    """HTML → 纯文本（去脚本/样式、去标签、去音频标记、去振假名读音、解实体、压空白），用来做文本比对与摘要。"""
    if not raw_html or not isinstance(raw_html, str):
        return ""
    text = SCRIPT_BLOCK_RE.sub(" ", raw_html)
    text = STYLE_BLOCK_RE.sub(" ", text)
    text = RUBY_RT_RE.sub("", text)
    text = RUBY_RP_RE.sub("", text)
    text = SOUND_TAG_RE.sub(" ", text)
    text = MEDIA_PLACEHOLDER_RE.sub(" ", text)
    text = MDX_INDEX_MARKER_RE.sub(" ", text)
    if "[" in text and "]" in text:
        text = FURIGANA_BRACKET_RE.sub(r"\1", text)
    text = strip_cloze_markup(text)
    text = INLINE_FORMAT_TAG_RE.sub("", text)
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def wrap_card_with_styles(html_text: str, css_text: str, front: bool = False) -> str:
    """把正文包进卡包作用域容器并挂上作用域样式表。

    里层那个 ``class="card"`` 不能省：模板 CSS 基本都以 ``.card{{color / font}}``
    打底，缺了它就只剩 Studio 深色主题的浅色文字，落到白底卡面上会看不清。

    ``front=True`` 时外层同时挂 ``anki-native-card-front``：正面的样式表是按这个
    作用域生成的（保留模板的 ``display:none``），背面用默认的 ``.anki-native-card``
    作用域（揭开隐藏内容）。两面同时出现在页面上时互不覆盖。
    """
    if not html_text:
        return html_text or ""
    if not css_text:
        return html_text
    return f"<style>{css_text}</style>" + wrap_card_html(html_text, front=front)


def wrap_card_html(html_text: str, front: bool = False) -> str:
    """只给正文套容器，不带样式表（样式由调用方在别处统一渲染一份）。"""
    if not html_text:
        return html_text or ""
    classes = f"{CARD_ROOT_CLASS} {CARD_FRONT_ROOT_CLASS}" if front else CARD_ROOT_CLASS
    return f'<div class="{classes}"><div class="card">{html_text}</div></div>'

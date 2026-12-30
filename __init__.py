# -*- coding: utf-8 -*-
"""
Anki Studio — Native Add-on Entry Point (Anki 26.x / Qt6)
Non-intrusively mounts the full-screen Modern Web UI over Anki's `mw.centralWidget()`,
connects the <2ms pycmd IPC bridge, listens to Anki native lifecycle hooks
(sync_did_finish, operation_did_execute, state_did_reset) for two-way live sync,
and provides a 3-Layer Anti-Lost Safety Net to switch seamlessly between Anki Studio and native Anki:
  1. Global Hotkey: `Ctrl+Opt+M` (macOS) / `Ctrl+Alt+M` (Windows/Linux) with ApplicationShortcut context
  2. Native Menu Bar & Tools Menu Actions: Top-level `Anki Studio` menu bar action (with official prism QIcon) + `切换 Anki Studio / 原生界面`
  3. Native Top Toolbar Permanent Button: `[ Anki Studio Logo 进入 Anki Studio (Ctrl+Opt+M) ]` injected via `top_toolbar_did_init_links`
"""

from __future__ import annotations

import json
import os
import secrets
import sys
import threading
import time
import weakref
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from .bridge.compat import collect_health, format_health_summary
from .bridge.day_rollover import read_day_timing, refresh_scheduler_if_needed
from .bridge.native_editor import NativeEditorController
from .bridge.profile_config import (
    read_profile_scoped_config,
    resolve_profile_key,
    write_profile_scoped_config,
)
from .bridge.router import BridgeRouter

ADDON_DIR = Path(__file__).resolve().parent
WEB_DIST_DIR = ADDON_DIR / "web"
CONFIG_FILE = ADDON_DIR / "config.json"
DEFAULT_CONFIG_FILE = ADDON_DIR / "config.default.json"

# Comfortable default & minimum workspace dimensions so Windows first-run (683x609)
# never crushes the multi-column modern dashboard into vertical single-character lines.
MODERN_DEFAULT_WIDTH = 1180
MODERN_DEFAULT_HEIGHT = 760
MODERN_MIN_WIDTH = 860
MODERN_MIN_HEIGHT = 600

# Localized strings for Anki's native Qt menus / toolbar safety-net entry across
# the 16 canonical languages supported by Anki Studio.
_NATIVE_UI_STRINGS: Dict[str, Tuple[str, str, str]] = {
    "zh-CN": (
        "切换 Anki Studio / 原生界面",
        "进入 Anki Studio",
        "点击立即返回 Anki Studio 现代工作区",
    ),
    "zh-TW": (
        "切換 Anki Studio / 原生介面",
        "進入 Anki Studio",
        "點擊立即返回 Anki Studio 現代工作區",
    ),
    "en": (
        "Switch Anki Studio / Native UI",
        "Enter Anki Studio",
        "Click to return to Anki Studio workspace",
    ),
    "ja": (
        "Anki Studio / ネイティブ画面を切り替え",
        "Anki Studio へ",
        "クリックして Anki Studio に戻る",
    ),
    "ko": (
        "Anki Studio / 기본 화면 전환",
        "Anki Studio로 이동",
        "클릭하여 Anki Studio 작업 공간으로 돌아가기",
    ),
    "es": (
        "Cambiar entre Anki Studio / interfaz nativa",
        "Ir a Anki Studio",
        "Haz clic para volver a Anki Studio",
    ),
    "fr": (
        "Basculer Anki Studio / interface native",
        "Aller vers Anki Studio",
        "Cliquer pour revenir à Anki Studio",
    ),
    "de": (
        "Zwischen Anki Studio / nativer Ansicht wechseln",
        "Zu Anki Studio",
        "Klicken, um zu Anki Studio zurückzukehren",
    ),
    "ru": (
        "Переключить Anki Studio / стандартный интерфейс",
        "В Anki Studio",
        "Нажмите, чтобы вернуться в Anki Studio",
    ),
    "pt-BR": (
        "Alternar Anki Studio / interface nativa",
        "Ir para Anki Studio",
        "Clique para voltar ao Anki Studio",
    ),
    "it": (
        "Passa tra Anki Studio / interfaccia nativa",
        "Vai ad Anki Studio",
        "Clicca per tornare ad Anki Studio",
    ),
    "ar": (
        "التبديل بين Anki Studio والواجهة الأصلية",
        "الانتقال إلى Anki Studio",
        "انقر للعودة إلى Anki Studio",
    ),
    "vi": (
        "Chuyển đổi Anki Studio / giao diện gốc",
        "Vào Anki Studio",
        "Nhấp để quay lại Anki Studio",
    ),
    "tr": (
        "Anki Studio / Yerel Arayüz Değiştir",
        "Anki Studio Moduna Geç",
        "Anki Studio çalışma alanına dönmek için tıklayın",
    ),
    "pl": (
        "Przełącz Anki Studio / natywny interfejs",
        "Przejdź do Anki Studio",
        "Kliknij, aby wrócić do Anki Studio",
    ),
    "nl": (
        "Wissel tussen Anki Studio / native interface",
        "Naar Anki Studio",
        "Klik om terug te keren naar Anki Studio",
    ),
}


def _get_native_toggle_shortcut_hint() -> str:
    """Return the human-readable native workspace toggle shortcut for the current OS."""
    return "Ctrl+Opt+M" if sys.platform.startswith("darwin") else "Ctrl+Alt+M"


def _get_native_ui_copy(lang: Optional[str]) -> Tuple[str, str, str]:
    """Return `(toggle_action_label, return_btn_label, return_btn_tooltip)` for `lang`."""
    return _NATIVE_UI_STRINGS.get(lang or "en", _NATIVE_UI_STRINGS["en"])


def _normalize_qt_wheel_phase(phase_obj: Any) -> Optional[str]:
    """Maps a Qt6 Qt.ScrollPhase enum or int value to 'begin' | 'update' | 'end' | 'momentum'."""
    if phase_obj is None:
        return None
    name = getattr(phase_obj, "name", None)
    if isinstance(name, str):
        mapping = {
            "ScrollBegin": "begin",
            "ScrollUpdate": "update",
            "ScrollEnd": "end",
            "ScrollMomentum": "momentum",
        }
        if name in mapping:
            return mapping[name]
    try:
        val = int(getattr(phase_obj, "value", phase_obj))
        return {
            1: "begin",
            2: "update",
            3: "end",
            4: "momentum",
        }.get(val)
    except Exception:
        text = str(phase_obj)
        for key, normalized in (
            ("ScrollBegin", "begin"),
            ("ScrollUpdate", "update"),
            ("ScrollEnd", "end"),
            ("ScrollMomentum", "momentum"),
        ):
            if key in text:
                return normalized
        return None


def _is_qt_no_scroll_phase(phase_obj: Any) -> bool:
    """Returns True when a Qt6 QWheelEvent reports Qt.ScrollPhase.NoScrollPhase (discrete mouse wheel on macOS)."""
    if phase_obj is None:
        return False
    name = getattr(phase_obj, "name", None)
    if isinstance(name, str):
        return name == "NoScrollPhase"
    try:
        return int(getattr(phase_obj, "value", phase_obj)) == 0
    except Exception:
        return "NoScrollPhase" in str(phase_obj)


def _qt_point_is_nonzero(pt: Any) -> bool:
    """Checks whether a Qt QPoint/tuple/object represents a non-zero (x, y) delta."""
    if pt is None:
        return False
    is_null = getattr(pt, "isNull", None)
    if callable(is_null):
        try:
            return not bool(is_null())
        except Exception:
            pass
    if isinstance(pt, (tuple, list)) and len(pt) >= 2:
        return bool(pt[0] or pt[1])
    x_fn = getattr(pt, "x", None)
    y_fn = getattr(pt, "y", None)
    if callable(x_fn) and callable(y_fn):
        try:
            return bool(x_fn() or y_fn())
        except Exception:
            pass
    return False


def _qt_point_xy(pt: Any) -> Tuple[int, int]:
    """Extracts integer (x, y) coordinates from a QPoint or 2-tuple safely."""
    if pt is None:
        return (0, 0)
    try:
        if hasattr(pt, "x") and hasattr(pt, "y"):
            return (int(pt.x()), int(pt.y()))
        if isinstance(pt, (tuple, list)) and len(pt) >= 2:
            return (int(pt[0]), int(pt[1]))
    except Exception:
        return (0, 0)
    return (0, 0)


def _is_qt_discrete_mouse_wheel(
    raw_phase: Any,
    pixel_delta: Any,
    angle_delta: Any,
    source: Any = None,
) -> bool:
    """Distinguishes a physical notched mouse wheel from macOS trackpad MayBegin/Cancelled zero-delta events.

    A physical external mouse wheel on macOS reports:
    - phase == NoScrollPhase
    - pixelDelta == (0, 0) (no precision pixel deltas)
    - angleDelta != (0, 0) (actual mechanical wheel step)
    - source != MouseEventSynthesizedBySystem
    """
    if not _is_qt_no_scroll_phase(raw_phase):
        return False
    if source is not None:
        src_name = getattr(source, "name", None)
        if src_name == "MouseEventSynthesizedBySystem":
            return False
        try:
            if int(getattr(source, "value", source)) == 1:
                return False
        except Exception:
            pass
    if _qt_point_is_nonzero(pixel_delta):
        return False
    return _qt_point_is_nonzero(angle_delta)


def _is_qt_linux_discrete_mouse_wheel(
    raw_phase: Any,
    pixel_delta: Any,
    angle_delta: Any,
    source: Any = None,
) -> bool:
    """Classifies a notched physical mouse wheel on Linux (Wayland & X11).

    In addition to `_is_qt_discrete_mouse_wheel`, requires standard 120-unit
    mechanical wheel detents so X11 trackpad drivers emitting fractional
    angleDeltas without pixelDelta are not misclassified as mice.
    """
    if not _is_qt_discrete_mouse_wheel(raw_phase, pixel_delta, angle_delta, source):
        return False
    ax, ay = _qt_point_xy(angle_delta)
    return (ax == 0 or abs(ax) % 120 == 0) and (ay == 0 or abs(ay) % 120 == 0)


def _is_qt_windows_discrete_mouse_wheel(
    raw_phase: Any,
    pixel_delta: Any,
    angle_delta: Any,
    source: Any = None,
) -> bool:
    """Classifies a notched physical mouse wheel on Windows before Chromium DPI/line scaling.

    Standard Windows mechanical mice send WM_MOUSEWHEEL / WM_MOUSEHWHEEL with
    NoScrollPhase, null pixelDelta, and angleDelta in exact multiples of WHEEL_DELTA (120),
    regardless of Windows display scaling (125%/150%) or 'lines to scroll' settings.
    """
    return _is_qt_linux_discrete_mouse_wheel(raw_phase, pixel_delta, angle_delta, source)


def _is_qt_windows_precision_touchpad_wheel(
    raw_phase: Any,
    pixel_delta: Any,
    angle_delta: Any,
    source: Any = None,
) -> bool:
    """Identifies Windows Precision Touchpad wheel streams (sub-120 angleDelta or pixelDelta)."""
    if not _is_qt_no_scroll_phase(raw_phase):
        return False
    if not _qt_point_is_nonzero(pixel_delta) and not _qt_point_is_nonzero(angle_delta):
        return False
    return not _is_qt_windows_discrete_mouse_wheel(raw_phase, pixel_delta, angle_delta, source)


def _read_windows_touchpad_natural_scroll(winreg_mod: Any = None) -> bool:
    """Reads Windows Precision Touchpad scrolling direction from HKCU registry.

    Per Microsoft's Precision Touchpad spec (`ScrollDirection` DWORD under
    `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\PrecisionTouchPad`):
    - 0 (or absent, Windows default): 'Down motion scrolls up' (natural scrolling -> True)
    - 1: 'Down motion scrolls down' (traditional scrolling -> False)
    """
    if winreg_mod is None:
        if not sys.platform.startswith("win"):
            return True
        try:
            import winreg as winreg_mod  # type: ignore[no-redef]
        except Exception:
            return True
    try:
        key_path = r"Software\Microsoft\Windows\CurrentVersion\PrecisionTouchPad"
        with winreg_mod.OpenKey(winreg_mod.HKEY_CURRENT_USER, key_path) as key:
            val, _ = winreg_mod.QueryValueEx(key, "ScrollDirection")
            return int(val) == 0
    except Exception:
        return True


# Official Anki Studio dual-facet open knowledge prism SVG (mirrors AnkiStudioLogo.tsx)
# styled in crisp dual-tone white for the native toolbar blue pill button.
_NATIVE_TOOLBAR_LOGO_SVG = (
    "<svg width='14' height='14' viewBox='0 0 24 24' fill='none' "
    "xmlns='http://www.w3.org/2000/svg' aria-hidden='true' "
    "style='display:block;flex-shrink:0;'>"
    "<path d='M 3 7.53 L 10.85 4.27 L 10.85 19.85 L 3 16.47 Z' "
    "fill='#FFFFFF' fill-opacity='0.6'/>"
    "<path d='M 13.15 4.15 L 21 7.53 L 21 16.47 L 13.15 19.85 Z' "
    "fill='#FFFFFF'/>"
    "</svg>"
)

# Official Anki Studio dual-facet open knowledge prism SVG (mirrors AnkiStudioLogo.tsx
# 'brand' variant: #A1C1E4 left / #3076C3 right) for the native Qt menu bar QAction icon,
# maintaining crisp contrast on both light and dark OS menu bars.
_NATIVE_MENUBAR_LOGO_SVG = (
    "<svg width='24' height='24' viewBox='0 0 24 24' fill='none' "
    "xmlns='http://www.w3.org/2000/svg'>"
    "<path d='M 3 7.53 L 10.85 4.27 L 10.85 19.85 L 3 16.47 Z' fill='#A1C1E4'/>"
    "<path d='M 13.15 4.15 L 21 7.53 L 21 16.47 L 13.15 19.85 Z' fill='#3076C3'/>"
    "</svg>"
)


def _build_menubar_logo_icon(
    svg_markup: str = _NATIVE_MENUBAR_LOGO_SVG,
    size: int = 16,
) -> Optional[Any]:
    """Builds a HiDPI QIcon from the official Anki Studio prism SVG, degrading cleanly without QtSvg."""
    if not svg_markup:
        return None
    try:
        from aqt.qt import QByteArray, QIcon, QPainter, QPixmap, Qt
    except Exception:
        return None

    svg_bytes = svg_markup.encode("utf-8")

    # Path 1: Prefer QSvgRenderer for crisp 2x HiDPI vector rasterization.
    svg_renderer_cls = None
    try:
        from aqt.qt import QSvgRenderer as _QSvgRenderer  # type: ignore[attr-defined]

        svg_renderer_cls = _QSvgRenderer
    except Exception:
        for mod_name in ("PyQt6.QtSvg", "PyQt5.QtSvg"):
            try:
                svg_mod = __import__(mod_name, fromlist=["QSvgRenderer"])
                svg_renderer_cls = getattr(svg_mod, "QSvgRenderer", None)
                if svg_renderer_cls is not None:
                    break
            except Exception:
                continue

    if svg_renderer_cls is not None:
        try:
            renderer = svg_renderer_cls(QByteArray(svg_bytes))
            is_valid = getattr(renderer, "isValid", None)
            if not callable(is_valid) or is_valid():
                px_size = max(16, int(size) * 2)
                pixmap = QPixmap(px_size, px_size)
                transparent = getattr(getattr(Qt, "GlobalColor", Qt), "transparent", 0)
                pixmap.fill(transparent)
                painter = QPainter(pixmap)
                try:
                    antialias = getattr(getattr(QPainter, "RenderHint", QPainter), "Antialiasing", None)
                    if antialias is not None and hasattr(painter, "setRenderHint"):
                        painter.setRenderHint(antialias, True)
                    renderer.render(painter)
                finally:
                    painter.end()
                if hasattr(pixmap, "setDevicePixelRatio"):
                    pixmap.setDevicePixelRatio(2.0)
                return QIcon(pixmap)
        except Exception:
            pass

    # Path 2: Fallback to Qt's built-in SVG imageformat plugin via QPixmap.loadFromData.
    try:
        pixmap = QPixmap()
        if hasattr(pixmap, "loadFromData") and pixmap.loadFromData(svg_bytes, "SVG"):
            is_null = getattr(pixmap, "isNull", None)
            if not callable(is_null) or not is_null():
                return QIcon(pixmap)
    except Exception:
        pass

    return None


def _atomic_write_json(path: Path, payload: Dict[str, Any]) -> None:
    """Atomically writes a JSON file via temp sibling + os.replace so readers never see truncated JSON."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.parent / f".{path.name}.{secrets.token_hex(4)}.tmp"
    raw_text = json.dumps(payload, ensure_ascii=False)
    try:
        with open(tmp_path, "w", encoding="utf-8") as handle:
            handle.write(raw_text)
            handle.flush()
            try:
                os.fsync(handle.fileno())
            except OSError:
                pass
        os.replace(tmp_path, path)
    except Exception:
        try:
            if tmp_path.exists():
                tmp_path.unlink()
        except OSError:
            pass
        raise


def _callable_accepts_positional_args(fn: Any) -> bool:
    """Returns True if `fn` accepts at least one positional argument."""
    try:
        import inspect
        sig = inspect.signature(fn)
    except (TypeError, ValueError):
        return False
    return any(
        p.kind in (
            inspect.Parameter.POSITIONAL_ONLY,
            inspect.Parameter.POSITIONAL_OR_KEYWORD,
            inspect.Parameter.VAR_POSITIONAL,
        )
        for p in sig.parameters.values()
    )


def _make_modern_on_prefs(orig_on_prefs: Any, host: Any):
    """Wraps AnkiQt.onPrefs safely without forwarding Qt's QAction.triggered(bool) arg."""
    orig_accepts_positional = _callable_accepts_positional_args(orig_on_prefs)

    def modern_on_prefs(*args, **kwargs):
        if host.is_modern_visible:
            host._emit_js_event("anki:open-settings", {})
            return None
        if args and not kwargs and not orig_accepts_positional:
            return orig_on_prefs()
        return orig_on_prefs(*args, **kwargs)

    return modern_on_prefs


class AnkiModernHost:
    """Manages the full-screen modern Anki WebEngine overlay, preferences persistence, and 3-layer native switch."""

    def __init__(self):
        self._config_lock = threading.RLock()
        self.webview: Optional[Any] = None
        self.is_modern_visible: bool = False
        self._pending_theme_sync: bool = False
        self._bulk_op_depth: int = 0
        self._webview_profile_key: Optional[str] = None
        self._webview_needs_profile_reset: bool = False
        self._sync_error_in_flight: Optional[str] = None
        self._sync_in_progress: bool = False
        self._startup_sync_seen: bool = False
        self._startup_sync_ok: bool = False
        self._startup_sync_finished_at_ms: int = 0
        self._orig_min_size: Optional[Any] = None
        self._orig_on_prefs: Optional[Any] = None
        self._rollover_shot_timer: Optional[Any] = None
        self._rollover_guard_timer: Optional[Any] = None
        self._app_state_signal_connected: bool = False
        self._last_focus_rollover_check: float = 0.0
        self._wheel_phase_filter: Optional[Any] = None
        self._wheel_filter_targets: Any = weakref.WeakSet()
        self._resize_filter: Optional[Any] = None
        self._resize_filter_targets: List[Any] = []
        self._did_initial_expand: bool = bool(
            self.get_config().get("windowInitialExpandDone", False)
        )
        # Populated once by `refresh_patch_health()` at the end of `initialize()`;
        # exposed to the frontend through `action_get_patch_health`.
        self.patch_health: Dict[str, Any] = {}
        self._native_editor = NativeEditorController(
            mw_getter=self._get_active_mw,
            on_closed=self._on_native_editor_closed,
            on_note_saved=self._on_native_editor_note_saved,
        )
        self.router = BridgeRouter(
            toggle_native_callback=self.toggle_modern_ui,
            config_getter=self.get_config,
            config_writer=self.write_config,
            health_getter=lambda: self.patch_health,
            open_native_editor_callback=self.open_native_note_editor,
            open_native_dialog_callback=self.open_native_dialog,
            sync_state_getter=self.get_startup_sync_state,
            vacation_progress_callback=self.emit_vacation_progress,
        )

    @staticmethod
    def _get_active_mw() -> Any:
        try:
            from aqt import mw
            return mw
        except Exception:
            return None

    def _read_raw_config(self) -> Dict[str, Any]:
        with self._config_lock:
            mw = self._get_active_mw()
            mgr = getattr(mw, "addonManager", None) if mw else None
            try:
                if mgr is not None:
                    cfg = mgr.getConfig(__name__)
                    if isinstance(cfg, dict):
                        return cfg
            except Exception:
                pass
            # Clean Git clones omit gitignored `config.json`, causing Anki's
            # `addonManager.getConfig()` to return None even when `meta.json` holds saved user config.
            # Merge `config.default.json` + `addonMeta()["config"]` so preferences persist seamlessly.
            fallback_cfg: Dict[str, Any] = {}
            for candidate in (DEFAULT_CONFIG_FILE, CONFIG_FILE):
                if candidate.exists():
                    try:
                        loaded = json.loads(candidate.read_text(encoding="utf-8"))
                        if isinstance(loaded, dict):
                            fallback_cfg.update(loaded)
                    except Exception:
                        pass
            if mgr is not None:
                try:
                    addon_id = (
                        mgr.addonFromModule(__name__)
                        if hasattr(mgr, "addonFromModule")
                        else __name__
                    )
                    meta = mgr.addonMeta(addon_id) if hasattr(mgr, "addonMeta") else None
                    if isinstance(meta, dict) and isinstance(meta.get("config"), dict):
                        fallback_cfg.update(meta["config"])
                except Exception:
                    pass
            return fallback_cfg

    def _write_raw_config(self, raw_cfg: Dict[str, Any]) -> None:
        with self._config_lock:
            mw = self._get_active_mw()
            try:
                mgr = getattr(mw, "addonManager", None) if mw else None
                if mgr is not None:
                    # Prefer atomic temp-file + os.replace write to meta.json so Anki's
                    # non-atomic open("w") truncation can never corrupt user preferences.
                    if (
                        hasattr(mgr, "_addonMetaPath")
                        and hasattr(mgr, "addonMeta")
                        and hasattr(mgr, "addonFromModule")
                    ):
                        addon_id = mgr.addonFromModule(__name__)
                        raw_meta_path = mgr._addonMetaPath(addon_id)
                        if raw_meta_path:
                            meta_path = Path(raw_meta_path)
                            if meta_path.parent.exists():
                                meta = mgr.addonMeta(addon_id)
                                if not isinstance(meta, dict):
                                    meta = {}
                                meta["config"] = raw_cfg
                                _atomic_write_json(meta_path, meta)
                                return
                    mgr.writeConfig(__name__, raw_cfg)
                    # config.json is the add-on's default/schema template. Runtime
                    # state (receipts, real card text, vacation snapshots) belongs in
                    # meta.json only, otherwise it ships inside the .ankiaddon.
                    return
            except Exception as e:
                print(f"[Anki Studio] writeConfig failed: {e}")
            # Outside the Anki runtime (unit tests / tooling) there is no
            # addonManager, so keep a local fallback for preferences round-tripping.
            try:
                _atomic_write_json(CONFIG_FILE, raw_cfg)
            except Exception:
                pass

    def get_config(self) -> Dict[str, Any]:
        with self._config_lock:
            mw = self._get_active_mw()
            raw_cfg = self._read_raw_config()
            return read_profile_scoped_config(
                raw_cfg,
                mw=mw,
                raw_writer=self._write_raw_config,
            )

    def _sync_webview_background_color(self, theme_override: Optional[str] = None) -> None:
        """Keep QWebEnginePage background synced with active theme to prevent white/dark resize flashes on Windows."""
        webview = getattr(self, "webview", None)
        if webview is None or not hasattr(webview, "page"):
            return
        try:
            page = webview.page()
            if page is None or not hasattr(page, "setBackgroundColor"):
                return
            from aqt.qt import QColor
            raw_theme = str(
                theme_override if theme_override is not None else (self.get_config() or {}).get("theme") or "auto"
            ).strip().lower()
            if raw_theme in ("dark", "oled"):
                is_dark_bg = True
            elif raw_theme == "light":
                is_dark_bg = False
            else:
                is_dark_bg = self._detect_host_dark_mode()
            bg_hex = "#131418" if is_dark_bg else "#F4F4F6"
            page.setBackgroundColor(QColor(bg_hex))
        except Exception:
            pass

    def write_config(self, new_cfg: Dict[str, Any]) -> Dict[str, Any]:
        with self._config_lock:
            mw = self._get_active_mw()
            raw_cfg = self._read_raw_config()
            saved = write_profile_scoped_config(
                raw_cfg,
                new_cfg,
                mw=mw,
                raw_writer=self._write_raw_config,
            )
        if isinstance(new_cfg, dict) and "theme" in new_cfg:
            self._sync_webview_background_color(theme_override=str(new_cfg.get("theme") or "auto"))
        return saved

    def _resolve_host_language(self) -> str:
        """Resolve the active UI language via DeckService (config preference or Anki locale)."""
        try:
            return self.router.deck_service._resolve_language()
        except Exception:
            return "en"

    @staticmethod
    def _detect_system_dark_mode() -> bool:
        """Detect OS dark appearance via Qt styleHints / palette, falling back to Anki night mode."""
        try:
            from aqt.qt import QGuiApplication, QPalette, Qt

            app = QGuiApplication.instance()
            if app is not None:
                style_hints = app.styleHints() if hasattr(app, "styleHints") else None
                if style_hints is not None and hasattr(style_hints, "colorScheme"):
                    scheme = style_hints.colorScheme()
                    if hasattr(Qt, "ColorScheme"):
                        if scheme == Qt.ColorScheme.Dark:
                            return True
                        if scheme == Qt.ColorScheme.Light:
                            return False
                palette = app.palette()
                if palette is not None:
                    win_color = palette.color(QPalette.ColorRole.Window)
                    if win_color.isValid():
                        return win_color.lightness() < 128
        except Exception:
            pass
        try:
            from aqt import mw

            if mw and getattr(mw, "pm", None) and hasattr(mw.pm, "night_mode"):
                return bool(mw.pm.night_mode())
        except Exception:
            pass
        return False

    @classmethod
    def _detect_host_dark_mode(cls) -> bool:
        """Detect active dark/night appearance preferring Anki's theme_manager so auto theme matches native Anki."""
        try:
            from aqt.theme import theme_manager

            if theme_manager is not None and hasattr(theme_manager, "night_mode"):
                return bool(theme_manager.night_mode)
        except Exception:
            pass
        return cls._detect_system_dark_mode()

    def initialize(self) -> None:
        try:
            from aqt import gui_hooks, mw
            from aqt.qt import QAction, QKeySequence, Qt
        except ImportError:
            # Outside Anki runtime (e.g., automated unit tests)
            return

        if mw is None:
            return

        # 1. Register pycmd IPC bridge listener (handles both modern_anki: and native toolbar return link)
        gui_hooks.webview_did_receive_js_message.append(self._on_js_message)

        # 2. Register profile loaded hook to mount Modern UI
        gui_hooks.main_window_did_init.append(self._on_main_window_init)
        # `main_window_did_init` 每次启动只触发一次；换用户档案（File → Switch Profile）
        # 会卸载并重新打开合集、重建主窗口的中央控件，之前挂上去的 webview 会随之被销毁。
        # 没有这个钩子的话，用户切一次档案就永久掉回原生界面，且再也切不回来。
        if hasattr(gui_hooks, "profile_did_open"):
            gui_hooks.profile_did_open.append(self._on_profile_did_open)

        # 3. Register two-way lifecycle & ecosystem hooks
        if hasattr(gui_hooks, "sync_will_start"):
            gui_hooks.sync_will_start.append(self._on_sync_will_start)
        if hasattr(gui_hooks, "sync_did_finish"):
            gui_hooks.sync_did_finish.append(self._on_sync_did_finish)
        if hasattr(gui_hooks, "operation_did_execute"):
            gui_hooks.operation_did_execute.append(self._on_operation_did_execute)
        if hasattr(gui_hooks, "state_did_reset"):
            gui_hooks.state_did_reset.append(self._on_state_did_reset)
        if hasattr(gui_hooks, "day_did_change"):
            gui_hooks.day_did_change.append(self._on_day_did_change)
        if hasattr(gui_hooks, "focus_did_change"):
            gui_hooks.focus_did_change.append(self._on_focus_did_change)
        if hasattr(gui_hooks, "profile_will_close"):
            gui_hooks.profile_will_close.append(self._on_profile_will_close)
        if hasattr(gui_hooks, "theme_did_change"):
            gui_hooks.theme_did_change.append(self._on_theme_did_change)
        self._ensure_rollover_watchers()
        self._schedule_next_rollover_shot()

        # 4. Layer 3 Safety Net: Inject prominent "[ Anki Studio Logo 进入 Anki Studio ]" button into Anki native top toolbar
        if hasattr(gui_hooks, "top_toolbar_did_init_links"):
            gui_hooks.top_toolbar_did_init_links.append(self._on_top_toolbar_init_links)

        # 5. Layer 1 & Layer 2 Safety Net: Tools menu action, Top Menu Bar action & Application-wide Hotkeys
        shortcut_hint = _get_native_toggle_shortcut_hint()
        toggle_label, _, _ = _get_native_ui_copy(self._resolve_host_language())
        # Qt swaps Ctrl/Meta on macOS: "Meta+Alt+M" is the documented ⌃⌥M there,
        # while other platforms need a literal "Ctrl+Alt+M". Using ApplicationShortcut
        # guarantees the shortcut works even when a child QWebEngineView holds or loses focus.
        shortcut_seq = QKeySequence(
            "Meta+Alt+M" if sys.platform.startswith("darwin") else "Ctrl+Alt+M"
        )
        action = QAction(f"{toggle_label} ({shortcut_hint})", mw)
        action.setShortcut(shortcut_seq)
        try:
            action.setShortcutContext(Qt.ShortcutContext.ApplicationShortcut)
        except Exception:
            pass
        action.triggered.connect(self.toggle_modern_ui)
        mw.form.menuTools.addAction(action)
        self._modern_toggle_action = action

        # Also mount a one-click top-level "Anki Studio" entry on the native menu bar
        # so users in Native UI on Windows/Linux can switch back with a single native menu click
        # even if QtWebEngine mouse input inside mw.toolbar.web is unavailable (e.g. QEMU VM).
        try:
            if hasattr(mw.form, "menubar") and mw.form.menubar is not None:
                menubar_action = QAction("Anki Studio", mw)
                menubar_icon = _build_menubar_logo_icon()
                if menubar_icon is not None:
                    menubar_action.setIcon(menubar_icon)
                    if hasattr(menubar_action, "setIconVisibleInMenu"):
                        menubar_action.setIconVisibleInMenu(True)
                menubar_action.setToolTip(f"{toggle_label} ({shortcut_hint})")
                menubar_action.triggered.connect(self.toggle_modern_ui)
                mw.form.menubar.addAction(menubar_action)
                self._menubar_toggle_action = menubar_action
        except Exception:
            pass

        # 6. Bridge native Tools -> Preferences (Ctrl+P / Cmd+,) to Modern Settings Modal when Modern UI is active
        self._patch_preferences_action()

        # 7. Suppress duplicate native Qt sync progress modal dialogs & tooltips while Modern UI is active
        self._patch_anki_dialogs()

        # 8. Runtime compatibility self-check: every patch above is non-fatal on
        #    failure, so record what actually applied before the user notices a
        #    regression as "native popups are back".
        self.refresh_patch_health(log=True)

    def _patch_preferences_action(self) -> None:
        """
        Ensures triggering Tools -> Preferences (`Ctrl+P` on Windows/Linux, `Cmd+,` on macOS)
        while Modern UI is visible opens Anki Studio's Settings Modal instead of doing nothing
        or opening an orphaned background dialog; preserves native Preferences when in Native UI.
        """
        host = self
        try:
            from aqt import mw
            from aqt.qt import Qt
            if mw is None:
                return
            pref_action = getattr(mw.form, "actionPreferences", None)
            if pref_action is not None:
                try:
                    pref_action.setShortcutContext(Qt.ShortcutContext.ApplicationShortcut)
                except Exception:
                    pass
            if hasattr(mw, "onPrefs") and not getattr(mw, "_anki_modern_prefs_patched", False):
                orig_on_prefs = mw.onPrefs
                self._orig_on_prefs = orig_on_prefs
                modern_on_prefs = _make_modern_on_prefs(orig_on_prefs, host)

                mw.onPrefs = modern_on_prefs
                if pref_action is not None:
                    try:
                        pref_action.triggered.disconnect()
                    except Exception:
                        pass
                    pref_action.triggered.connect(lambda _checked=False: modern_on_prefs())
                mw._anki_modern_prefs_patched = True
        except Exception:
            pass

    def _patch_anki_dialogs(self) -> None:
        """
        Non-intrusively silences Anki's duplicate native modal Qt progress dialogs
        and native tooltip popups when Modern UI is active, avoiding overwhelming dialog clutter.
        Standard native behavior resumes instantly when switching back to native Anki.
        """
        host = self
        try:
            from aqt.progress import ProgressManager
            if not getattr(ProgressManager, "_anki_modern_patched", False):
                orig_show_win = ProgressManager._showWin
                orig_set_busy = getattr(ProgressManager, "_set_busy_cursor", None)
                orig_restore = getattr(ProgressManager, "_restore_cursor", None)

                def silent_show_win(pm_self):
                    if host.is_modern_visible:
                        import time
                        pm_self._shown = time.monotonic()
                        return None
                    return orig_show_win(pm_self)

                def modern_set_busy_cursor(pm_self):
                    if host.is_modern_visible:
                        return None
                    if orig_set_busy:
                        return orig_set_busy(pm_self)

                def modern_restore_cursor(pm_self):
                    if host.is_modern_visible:
                        try:
                            from aqt import mw
                            if mw and hasattr(mw, "app") and mw.app:
                                while mw.app.overrideCursor():
                                    mw.app.restoreOverrideCursor()
                        except Exception:
                            pass
                        return None
                    if orig_restore:
                        return orig_restore(pm_self)

                ProgressManager._showWin = silent_show_win
                ProgressManager._set_busy_cursor = modern_set_busy_cursor
                ProgressManager._restore_cursor = modern_restore_cursor
                ProgressManager._anki_modern_patched = True
        except Exception:
            pass

        try:
            import aqt.utils
            import re

            if not getattr(aqt.utils, "_anki_modern_patched", False):
                orig_tooltip = aqt.utils.tooltip

                def modern_tooltip_interceptor(msg, *args, **kwargs):
                    if host.is_modern_visible:
                        try:
                            if hasattr(aqt.utils, "closeTooltip"):
                                aqt.utils.closeTooltip()
                            clean_text = re.sub(r"<[^>]*>", "", str(msg or "")).strip()
                            sync_ignore_terms = ("集合同步完成", "Collection synced", "同步已完成", "同步完成")
                            if clean_text in sync_ignore_terms:
                                return None
                            if clean_text:
                                host._emit_js_event("anki:toast", {"message": clean_text})
                        except Exception:
                            pass
                        return None
                    return orig_tooltip(msg, *args, **kwargs)

                aqt.utils.tooltip = modern_tooltip_interceptor
                self._modern_tooltip_interceptor = modern_tooltip_interceptor
                self._orig_tooltip = orig_tooltip

                for mod_name, mod in list(sys.modules.items()):
                    if mod:
                        if getattr(mod, "tooltip", None) is orig_tooltip:
                            try:
                                setattr(mod, "tooltip", modern_tooltip_interceptor)
                            except Exception:
                                pass
                aqt.utils._anki_modern_patched = True
        except Exception:
            pass

        try:
            import aqt.sync
            if not getattr(aqt.sync, "_anki_modern_sync_err_patched", False):
                orig_handle_sync_error = getattr(aqt.sync, "handle_sync_error", None)
                if callable(orig_handle_sync_error):
                    host = self

                    def modern_handle_sync_error(mw_arg, err, *args, **kwargs):
                        try:
                            host._sync_error_in_flight = str(err) if err is not None else "Sync error"
                        except Exception:
                            pass
                        return orig_handle_sync_error(mw_arg, err, *args, **kwargs)

                    aqt.sync.handle_sync_error = modern_handle_sync_error
                    for mod_name, mod in list(sys.modules.items()):
                        if mod and getattr(mod, "handle_sync_error", None) is orig_handle_sync_error:
                            try:
                                setattr(mod, "handle_sync_error", modern_handle_sync_error)
                            except Exception:
                                pass
                aqt.sync._anki_modern_sync_err_patched = True
        except Exception:
            pass

    def _build_patch_health(self) -> Dict[str, Any]:
        """Collects the runtime compatibility report without ever raising.

        All native surfaces are resolved defensively: outside the Anki runtime
        (unit tests / tooling) every `import aqt` below fails and the report
        simply records "module unavailable" instead of crashing.
        """
        mw = None
        gui_hooks = None
        try:
            from aqt import gui_hooks as _gui_hooks
            from aqt import mw as _mw

            gui_hooks = _gui_hooks
            mw = _mw
        except Exception:
            pass

        progress_manager = None
        utils_module = None
        sync_module = None
        try:
            from aqt.progress import ProgressManager as _ProgressManager

            progress_manager = _ProgressManager
        except Exception:
            pass
        try:
            import aqt.utils as _utils

            utils_module = _utils
        except Exception:
            pass
        try:
            import aqt.sync as _sync

            sync_module = _sync
        except Exception:
            pass

        return collect_health(
            mw=mw,
            progress_manager=progress_manager,
            utils_module=utils_module,
            sync_module=sync_module,
            gui_hooks=gui_hooks,
            host=self,
        )

    def refresh_patch_health(self, log: bool = False) -> Dict[str, Any]:
        """Rebuilds ``self.patch_health`` and logs a diagnostic block when degraded.

        A failed patch is deliberately non-fatal for the user, but it must not be
        invisible: degraded state prints once at startup, healthy state prints
        only in debug mode.
        """
        try:
            report = self._build_patch_health()
        except Exception as exc:  # pragma: no cover - defensive
            report = {
                "state": "unknown",
                "ankiVersion": {},
                "patches": [],
                "hooks": [],
                "summary": {"patches": [0, 0], "hooks": [0, 0]},
                "webview": {"mounted": False, "visible": False},
                "warnings": ["自检本身失败：%s" % (exc,)],
            }
        self.patch_health = report
        if log:
            try:
                degraded = report.get("state") != "ok"
                debug = bool(self.get_config().get("debug_mode", False))
                if degraded or debug:
                    print(format_health_summary(report))
            except Exception:
                pass
        return report

    def _on_top_toolbar_init_links(self, links: List[str], toolbar: Any) -> None:
        """
        Layer 3 Anti-Lost Safety Net:
        Injects a prominent pill button into Anki's native top toolbar (`mw.toolbar`)
        so users who switched to native Anki can always return to Anki Studio in a single click.
        """
        try:
            shortcut_hint = _get_native_toggle_shortcut_hint()
            _, return_label, return_tip = _get_native_ui_copy(
                self._resolve_host_language()
            )
            label_html = (
                "<span style='"
                "background:linear-gradient(135deg,#3076C3,#4D92DE);"
                "color:#FFFFFF;"
                "padding:4px 12px 4px 10px;"
                "border-radius:999px;"
                "font-weight:600;"
                "font-size:12px;"
                "box-shadow:0 2px 8px rgba(48,118,195,0.35);"
                "display:inline-flex;"
                "align-items:center;"
                "gap:6px;"
                "'>"
                f"{_NATIVE_TOOLBAR_LOGO_SVG}"
                f"<span>{return_label}</span>"
                "</span>"
            )
            link = toolbar.create_link(
                cmd="anki_modern_os_return",
                label=label_html,
                func=self.show_modern_ui,
                tip=f"{return_tip} ({shortcut_hint})",
                id="anki-studio-return-btn",
            )
            links.append(link)
        except Exception:
            pass

    def _emit_js_event(self, event_name: str, detail: Optional[Dict[str, Any]] = None) -> None:
        if self.webview is None or not self.is_modern_visible:
            return
        try:
            payload = json.dumps(detail or {}, ensure_ascii=False)
            script = (
                f"(function() {{"
                f"  try {{"
                f"    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {{"
                f"      window.dispatchEvent(new CustomEvent({json.dumps(event_name)}, {{ detail: {payload} }}));"
                f"    }}"
                f"  }} catch (e) {{}}"
                f"}})();"
            )
            self.webview.eval(script)
        except Exception:
            pass

    def emit_vacation_progress(self, payload: Dict[str, Any]) -> None:
        """Pushes live vacation/rescue progress to the SPA and briefly pumps paint events without re-entering user input."""
        self._emit_js_event("anki:vacation-progress", payload)
        self._bulk_op_depth += 1
        try:
            from aqt.qt import QCoreApplication, QEventLoop

            app = QCoreApplication.instance()
            if app is not None:
                flag_scope = getattr(QEventLoop, "ProcessEventsFlag", QEventLoop)
                exclude_input = getattr(flag_scope, "ExcludeUserInputEvents", None)
                if exclude_input is not None:
                    app.processEvents(exclude_input, 32)
        except Exception:
            pass
        finally:
            self._bulk_op_depth = max(0, self._bulk_op_depth - 1)

    def get_startup_sync_state(self) -> Dict[str, Any]:
        """Reports Anki's startup auto-sync status so the SPA can coordinate a single seamless sync transition."""
        auto_sync_expected = False
        collection_ready = False
        mw = self._get_active_mw()
        if mw is not None:
            collection_ready = getattr(mw, "col", None) is not None
            try:
                can_auto_sync_fn = getattr(mw, "can_auto_sync", None)
                if callable(can_auto_sync_fn) and bool(can_auto_sync_fn()):
                    auto_sync_expected = True
                else:
                    pm = getattr(mw, "pm", None)
                    if pm is not None:
                        sync_auth_fn = getattr(pm, "sync_auth", None)
                        has_sync_auth = bool(sync_auth_fn()) if callable(sync_auth_fn) else False
                        if has_sync_auth:
                            auto_sync_enabled_fn = getattr(pm, "auto_syncing_enabled", None)
                            auto_sync_fn = getattr(pm, "auto_sync", None)
                            if callable(auto_sync_enabled_fn):
                                auto_sync_expected = bool(auto_sync_enabled_fn())
                            elif callable(auto_sync_fn):
                                auto_sync_expected = bool(auto_sync_fn())
                            else:
                                profile_dict = getattr(pm, "profile", None)
                                if isinstance(profile_dict, dict):
                                    auto_sync_expected = bool(profile_dict.get("autoSync", True))
                                else:
                                    auto_sync_expected = True
            except Exception:
                pass
        return {
            "inProgress": bool(self._sync_in_progress),
            "autoSyncExpected": bool(auto_sync_expected),
            "collectionReady": bool(collection_ready),
            "completed": bool(self._startup_sync_seen and not self._sync_in_progress),
            "completedOk": bool(
                self._startup_sync_seen and not self._sync_in_progress and self._startup_sync_ok
            ),
            "completedAt": int(self._startup_sync_finished_at_ms or 0),
        }

    def _on_sync_will_start(self) -> None:
        """Triggered when AnkiWeb cloud sync initiates (including auto-sync on startup)."""
        self._sync_error_in_flight = None
        self._sync_in_progress = True
        self._startup_sync_seen = True
        self._emit_js_event("anki:sync-started", {"syncing": True})

    def _on_sync_did_finish(self) -> None:
        """Triggered when AnkiWeb cloud sync genuinely finishes."""
        self._sync_in_progress = False
        self._startup_sync_seen = True
        mw = None
        try:
            from aqt import mw
            if mw and hasattr(mw, "app") and mw.app:
                while mw.app.overrideCursor():
                    mw.app.restoreOverrideCursor()
        except Exception:
            pass

        sync_err = self._sync_error_in_flight
        self._sync_error_in_flight = None
        if sync_err:
            self._startup_sync_ok = False
            self._emit_js_event("anki:sync-finished", {"synced": False, "error": sync_err})
            return

        import time as _time
        from .bridge.deck_service import DeckService

        col = getattr(mw, "col", None) if mw is not None else None
        ls_ts = DeckService._get_last_sync_timestamp(col) if col is not None else None
        if ls_ts is not None and ls_ts <= 0:
            self._startup_sync_ok = False
            self._emit_js_event("anki:sync-finished", {"synced": False, "syncedAt": 0})
            return

        synced_at_ms = int(_time.time() * 1000)
        self._startup_sync_ok = True
        self._startup_sync_finished_at_ms = synced_at_ms
        if ls_ts is not None and ls_ts > 0:
            def _persist_sync_checked_ts(ts_ms: int = synced_at_ms) -> None:
                try:
                    profile_key = DeckService.resolve_profile_sync_key(mw)
                    cfg = self.get_config() or {}
                    checked_map = cfg.get("last_sync_checked_map")
                    next_map = dict(checked_map) if isinstance(checked_map, dict) else {}
                    prev_ts = int(next_map.get(profile_key, 0) or 0)
                    next_map[profile_key] = max(prev_ts, ts_ms)
                    self.write_config({"last_sync_checked_map": next_map})
                except Exception as e:
                    print(f"[Anki Studio] Failed to persist last_sync_checked_map: {e}")

            try:
                from aqt.qt import QTimer
                QTimer.singleShot(300, _persist_sync_checked_ts)
            except Exception:
                _persist_sync_checked_ts()

        self._emit_js_event("anki:sync-finished", {"synced": True, "syncedAt": synced_at_ms})
        self._emit_js_event("anki:collection-updated", {"source": "sync"})
        self._check_day_rollover(source="sync", force_reschedule=True)

    def _on_operation_did_execute(self, changes: Any, handler: Any) -> None:
        """Triggered when background operations mutate collection."""
        if handler is self.webview:
            return
        if self._native_editor.is_open:
            # Closing the native single-card editor emits a surgical `anki:native-editor-closed`
            # payload; defer full collection refresh so active review queues never hitch mid-edit.
            return
        self._emit_js_event("anki:collection-updated", {"source": "operation"})
        self._check_day_rollover(source="operation", force_reschedule=True)

    def open_native_note_editor(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Opens a standalone native Anki Editor dialog for the target card/note."""
        payload = data if isinstance(data, dict) else {}
        return self._native_editor.open_note(
            card_id=payload.get("cardId"),
            note_id=payload.get("noteId"),
            queued_sibling_card_ids=payload.get("queuedSiblingCardIds"),
            lang=self._resolve_host_language(),
        )

    def open_native_dialog(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Opens a single-point native Anki dialog without leaving Anki Studio."""
        from .bridge.native_dialogs import open_native_dialog as _open_native_dialog

        payload = data if isinstance(data, dict) else {}
        target = str(payload.get("target") or "").strip().lower()
        return _open_native_dialog(
            self._get_active_mw(),
            target,
            data=payload,
            search_service=self.router.search_service,
            orig_on_prefs=self._orig_on_prefs,
        )

    def _emit_native_editor_refresh(
        self,
        card_id: int,
        note_id: int,
        queued_sibling_card_ids: List[str],
        *,
        grab_focus: bool,
    ) -> None:
        if self._webview_needs_profile_reset:
            return
        mw = self._get_active_mw()
        if mw is None or getattr(mw, "col", None) is None:
            return
        if self.is_modern_visible:
            try:
                refresh_payload = self.router.build_card_refresh_payload(
                    card_id=card_id,
                    note_id=note_id,
                    queued_sibling_card_ids=queued_sibling_card_ids,
                    lang=self._resolve_host_language(),
                )
                self._emit_js_event("anki:native-editor-closed", refresh_payload)
            except Exception:
                self._emit_js_event(
                    "anki:native-editor-closed",
                    {"cardId": str(card_id or ""), "noteId": str(note_id or "")},
                )
            if grab_focus:
                try:
                    from aqt.qt import QTimer
                    QTimer.singleShot(0, lambda: self._sync_webview_geometry_and_focus(grab_focus=True))
                except Exception:
                    self._sync_webview_geometry_and_focus(grab_focus=True)

    def _on_native_editor_note_saved(
        self,
        card_id: int,
        note_id: int,
        queued_sibling_card_ids: List[str],
    ) -> None:
        """Refreshes a prior note in place when switching notes inside an open Native Editor."""
        self._emit_native_editor_refresh(
            card_id,
            note_id,
            queued_sibling_card_ids,
            grab_focus=False,
        )

    def _on_native_editor_closed(
        self,
        card_id: int,
        note_id: int,
        queued_sibling_card_ids: List[str],
    ) -> None:
        """Refreshes the edited card in place and restores keyboard focus to Anki Studio."""
        self._emit_native_editor_refresh(
            card_id,
            note_id,
            queued_sibling_card_ids,
            grab_focus=True,
        )

    def _hide_native_webviews(self, mw: Any) -> None:
        """Hides Anki's native toolbar, main webview, and bottom webview so they never overlap or steal input."""
        if mw is None:
            return
        toolbar = getattr(mw, "toolbar", None)
        if toolbar and getattr(toolbar, "web", None):
            try:
                toolbar.web.hide()
            except Exception:
                pass

        bottom_web = getattr(mw, "bottomWeb", None)
        if bottom_web is not None:
            try:
                bottom_web.hide()
            except Exception:
                pass

        main_web = getattr(mw, "web", None)
        if main_web is not None:
            try:
                main_web.hide()
            except Exception:
                pass

    @staticmethod
    def _sync_webview_rect(webview: Any, target: Any) -> None:
        """Updates webview geometry only when bounds differ to avoid redundant Windows LayoutRequest repaints."""
        if webview is None or target is None:
            return
        w, h = int(target.width()), int(target.height())
        if w <= 0 or h <= 0:
            return
        geom = webview.geometry() if hasattr(webview, "geometry") else None
        if (
            geom is None
            or int(geom.x()) != 0
            or int(geom.y()) != 0
            or int(geom.width()) != w
            or int(geom.height()) != h
        ):
            webview.setGeometry(0, 0, w, h)

    def _sync_webview_geometry_and_focus(self, grab_focus: bool = False) -> None:
        """Synchronizes Modern WebView bounds to its parent container and keeps it stacked on top."""
        if self.webview is None or not self.is_modern_visible:
            return
        try:
            from aqt import mw
            target = self.webview.parentWidget() if hasattr(self.webview, "parentWidget") else None
            if target is None:
                target = self.webview.parent() or mw
            self._sync_webview_rect(self.webview, target)
            already_visible = bool(hasattr(self.webview, "isVisible") and self.webview.isVisible())
            if not already_visible:
                self.webview.show()
            self.webview.raise_()
            if self._wheel_phase_filter is None or self.webview not in self._wheel_filter_targets:
                self._attach_wheel_phase_filter(self.webview)
            if grab_focus and not (hasattr(self.webview, "hasFocus") and self.webview.hasFocus()):
                self.webview.setFocus()
        except Exception:
            pass

    def _ensure_rollover_watchers(self) -> None:
        """Create Qt rollover timers and connect OS foreground activation signal."""
        try:
            from aqt.qt import QApplication, QTimer
        except Exception:
            return

        mw_obj = None
        try:
            from aqt import mw as mw_obj
        except Exception:
            mw_obj = None

        if self._rollover_shot_timer is None:
            try:
                shot = QTimer(mw_obj) if mw_obj is not None else QTimer()
                shot.setSingleShot(True)
                shot.timeout.connect(self._on_rollover_shot_timeout)
                self._rollover_shot_timer = shot
            except Exception:
                self._rollover_shot_timer = None

        if self._rollover_guard_timer is None:
            try:
                guard = QTimer(mw_obj) if mw_obj is not None else QTimer()
                guard.setSingleShot(False)
                guard.timeout.connect(self._on_rollover_guard_timeout)
                guard.start(60_000)
                self._rollover_guard_timer = guard
            except Exception:
                self._rollover_guard_timer = None

        if not self._app_state_signal_connected:
            try:
                app = QApplication.instance()
                if app is not None and hasattr(app, "applicationStateChanged"):
                    app.applicationStateChanged.connect(self._on_application_state_changed)
                    self._app_state_signal_connected = True
            except Exception:
                pass

    def _is_collection_busy(self, *, ignore_progress: bool = False) -> bool:
        """True while a background Anki task (sync or periodic backup) may hold the Rust collection mutex."""
        if getattr(self, "_sync_in_progress", False):
            return True
        if ignore_progress:
            return False
        mw = self._get_active_mw()
        progress = getattr(mw, "progress", None) if mw is not None else None
        busy_fn = getattr(progress, "busy", None) if progress is not None else None
        if callable(busy_fn):
            try:
                if busy_fn() is True:
                    return True
            except Exception:
                pass
        return False

    def _schedule_next_rollover_shot(self, *, ignore_progress: bool = False) -> None:
        """Arm the single-shot timer for `day_cutoff + 2s` (clamped for 32-bit Qt)."""
        timer = self._rollover_shot_timer
        if timer is None:
            return
        if getattr(self, "_bulk_op_depth", 0) > 0 or self._is_collection_busy(
            ignore_progress=ignore_progress
        ):
            return
        col = None
        try:
            from aqt import mw
            col = getattr(mw, "col", None) if mw is not None else None
        except Exception:
            col = None

        timing = read_day_timing(col)
        day_cutoff = int(timing.get("dayCutoff") or 0)
        if not timing.get("available") or day_cutoff <= 0:
            try:
                timer.stop()
            except Exception:
                pass
            return

        raw_delay_ms = int((day_cutoff + 2 - time.time()) * 1000)
        delay_ms = max(5000, min(raw_delay_ms, 7 * 86_400 * 1000))
        try:
            timer.start(delay_ms)
        except Exception:
            pass

    def _check_day_rollover(self, source: str = "timer", force_reschedule: bool = False) -> bool:
        """Refresh overdue scheduler cutoff, evaluate day rollover, and notify webview."""
        ignore_progress = source == "sync"
        if getattr(self, "_bulk_op_depth", 0) > 0 or self._is_collection_busy(
            ignore_progress=ignore_progress
        ):
            return False
        col = None
        try:
            from aqt import mw
            col = getattr(mw, "col", None) if mw is not None else None
        except Exception:
            col = None
        if col is None:
            return False

        refresh_scheduler_if_needed(col)
        timing = read_day_timing(col)
        res = self.router.day_tracker.evaluate(timing)
        changed = bool(res.get("changed"))
        if changed or force_reschedule:
            self._schedule_next_rollover_shot(ignore_progress=ignore_progress)
        if changed and self.is_modern_visible:
            self._emit_js_event(
                "anki:day-changed",
                {
                    "source": source,
                    "reason": res.get("reason", "rollover"),
                    "dayBoundary": timing,
                },
            )
        return changed

    def _on_rollover_shot_timeout(self) -> None:
        self._check_day_rollover(source="cutoff_timer", force_reschedule=True)

    def _on_rollover_guard_timeout(self) -> None:
        self._check_day_rollover(source="guard_timer")

    def _on_day_did_change(self, *args: Any) -> None:
        self._check_day_rollover(source="gui_hook", force_reschedule=True)

    def _on_focus_did_change(self, new_focus: Any = None, old_focus: Any = None) -> None:
        if new_focus is None:
            return
        now_mono = time.monotonic()
        if now_mono - self._last_focus_rollover_check < 2.0:
            return
        self._last_focus_rollover_check = now_mono
        self._check_day_rollover(source="focus")

    def _on_application_state_changed(self, state: Any) -> None:
        try:
            from aqt.qt import Qt
            active_state = getattr(
                getattr(Qt, "ApplicationState", None),
                "ApplicationActive",
                getattr(Qt, "ApplicationActive", None),
            )
            if active_state is not None and state != active_state:
                return
        except Exception:
            pass
        self._check_day_rollover(source="app_active")

    def _on_theme_did_change(self, *args: Any) -> None:
        """Pushes Anki/OS light-dark changes to the SPA immediately (works around QtWebEngine 6.12 stale matchMedia)."""
        self._sync_webview_background_color()
        is_dark = self._detect_host_dark_mode()
        if self.webview is not None and self.is_modern_visible:
            self._pending_theme_sync = False
            self._emit_js_event("anki:theme-changed", {"isDark": is_dark})
        elif self.webview is not None:
            self._pending_theme_sync = True

    def _on_profile_will_close(self, *args: Any) -> None:
        self._webview_needs_profile_reset = True
        self._sync_in_progress = False
        self._startup_sync_seen = False
        self._startup_sync_ok = False
        self._startup_sync_finished_at_ms = 0
        self._native_editor.close_if_open(force=True)
        if self._rollover_shot_timer is not None:
            try:
                self._rollover_shot_timer.stop()
            except Exception:
                pass
        self.router.day_tracker.reset()

    def _on_state_did_reset(self, *args: Any) -> None:
        """
        When Anki runs `mw.reset()`, native Anki re-shows `mw.toolbar.web` and `mw.web`.
        On Windows/Linux where `self.webview` lives inside `mw.centralWidget()`, we must
        immediately re-hide the native webviews and raise `self.webview` so native widgets
        never cover or steal mouse/keyboard input from Anki Studio.
        """
        self._check_day_rollover(source="reset", force_reschedule=True)
        if self.is_modern_visible:
            try:
                from aqt import mw
                self._hide_native_webviews(mw)
                should_grab = True
                try:
                    if hasattr(mw, "isActiveWindow") and callable(mw.isActiveWindow):
                        should_grab = bool(mw.isActiveWindow())
                except Exception:
                    should_grab = True
                self._sync_webview_geometry_and_focus(grab_focus=should_grab)
            except Exception:
                pass
            if not self._webview_needs_profile_reset:
                self._emit_js_event("anki:collection-updated", {"source": "reset"})

    def _on_main_window_init(self) -> None:
        cfg = self.get_config()
        if cfg.get("auto_launch_modern_ui", True):
            self.show_modern_ui()
        else:
            self._ensure_rollover_watchers()
            self._schedule_next_rollover_shot()

    def _on_profile_did_open(self) -> None:
        """换用户档案后把现代界面重新挂回去。

        档案切换会卸载旧合集并重建主窗口的中央控件，挂在旧父控件下的 webview
        已被 Qt 销毁。只在用户本来就处于现代界面时才重挂：切回原生是用户的显式
        选择，不该因为换了档案就被覆盖。启动时这个钩子会早于 main_window_did_init
        触发，那一次 is_modern_visible 还是 False，因此天然不会重复挂载。
        """
        self.router.day_tracker.reset()
        self._ensure_rollover_watchers()
        self._schedule_next_rollover_shot()
        if not self.is_modern_visible:
            return
        try:
            self.show_modern_ui()
        except Exception as e:
            print(f"[Anki Studio] re-mount after profile switch failed: {e}")

    @staticmethod
    def _apply_cocoa_immersive_titlebar(win_id: int, immersive: bool = True) -> bool:
        """
        Cross-platform safe macOS Cocoa titlebar styling:
        Applies NSWindowStyleMaskFullSizeContentView (1 << 15), transparent titlebar, and hidden title
        so the Modern UI seamlessly extends behind the native macOS traffic lights (🔴 🟡 🟢).
        Reverts safely back to standard window styling when returning to native Anki.
        """
        if not sys.platform.startswith("darwin"):
            return False
        try:
            import ctypes
            import ctypes.util

            objc = ctypes.cdll.LoadLibrary(ctypes.util.find_library("objc"))
            msg_id = ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)(("objc_msgSend", objc))
            sel = ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_char_p)(("sel_registerName", objc))

            sel_window = sel(b"window")
            ns_window = msg_id(win_id, sel_window)
            if not ns_window:
                return False

            msg_ulong = ctypes.CFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p, ctypes.c_void_p)(("objc_msgSend", objc))
            msg_set_ulong = ctypes.CFUNCTYPE(None, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_ulong)(("objc_msgSend", objc))
            msg_set_bool = ctypes.CFUNCTYPE(None, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_bool)(("objc_msgSend", objc))
            msg_set_long = ctypes.CFUNCTYPE(None, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_long)(("objc_msgSend", objc))

            sel_styleMask = sel(b"styleMask")
            sel_setStyleMask = sel(b"setStyleMask:")
            sel_setTransparent = sel(b"setTitlebarAppearsTransparent:")
            sel_setTitleVis = sel(b"setTitleVisibility:")
            sel_setMovable = sel(b"setMovableByWindowBackground:")

            curr_mask = msg_ulong(ns_window, sel_styleMask)
            full_size_mask = 1 << 15

            if immersive:
                msg_set_ulong(ns_window, sel_setStyleMask, curr_mask | full_size_mask)
                msg_set_bool(ns_window, sel_setTransparent, True)
                msg_set_long(ns_window, sel_setTitleVis, 1)  # NSWindowTitleHidden
                try:
                    msg_set_bool(ns_window, sel_setMovable, True)
                except Exception:
                    pass
            else:
                msg_set_ulong(ns_window, sel_setStyleMask, curr_mask & ~full_size_mask)
                msg_set_bool(ns_window, sel_setTransparent, False)
                msg_set_long(ns_window, sel_setTitleVis, 0)  # NSWindowTitleVisible
                try:
                    msg_set_bool(ns_window, sel_setMovable, False)
                except Exception:
                    pass
            return True
        except Exception:
            return False

    def _ensure_comfortable_window_size(self, mw: Any) -> None:
        """
        Ensures the host Anki window meets Modern UI minimum dimensions and expands
        tiny first-run windows (such as Windows default 683x609) to a comfortable desktop size.
        """
        if mw is None:
            return
        try:
            if self._orig_min_size is None and hasattr(mw, "minimumSize"):
                self._orig_min_size = mw.minimumSize()
            if hasattr(mw, "setMinimumSize"):
                mw.setMinimumSize(MODERN_MIN_WIDTH, MODERN_MIN_HEIGHT)

            is_max_or_full = (
                (hasattr(mw, "isMaximized") and mw.isMaximized())
                or (hasattr(mw, "isFullScreen") and mw.isFullScreen())
            )
            if not is_max_or_full and not self._did_initial_expand:
                curr_w = int(mw.width()) if hasattr(mw, "width") else MODERN_DEFAULT_WIDTH
                curr_h = int(mw.height()) if hasattr(mw, "height") else MODERN_DEFAULT_HEIGHT
                if curr_w < 1040 or curr_h < 680:
                    target_w = max(curr_w, MODERN_DEFAULT_WIDTH)
                    target_h = max(curr_h, MODERN_DEFAULT_HEIGHT)
                    # Clamp to available screen geometry so we never overflow small displays (e.g. 1280x800)
                    try:
                        screen = mw.screen() if hasattr(mw, "screen") else None
                        if screen is not None and hasattr(screen, "availableGeometry"):
                            avail = screen.availableGeometry()
                            avail_w, avail_h = int(avail.width()), int(avail.height())
                            if avail_w > 0 and avail_h > 0:
                                target_w = min(target_w, max(MODERN_MIN_WIDTH, avail_w - 40))
                                target_h = min(target_h, max(MODERN_MIN_HEIGHT, avail_h - 40))
                    except Exception:
                        pass
                    mw.resize(target_w, target_h)
                    # 只在真正改过窗口时落持久化标记：之后用户手动调小的尺寸不再被启动流程覆盖。
                    # 窗口本来就够大的用户不写标记，每次启动检查一次但不做任何 resize。
                    self._did_initial_expand = True
                    try:
                        self.write_config({"windowInitialExpandDone": True})
                    except Exception:
                        pass
        except Exception:
            pass

    def _ensure_webview(self) -> Any:
        from aqt import mw
        from aqt.qt import Qt, QUrl
        from aqt.webview import AnkiWebView

        # Mount directly to mw on macOS for full-height titlebar immersion, or centralWidget on other platforms
        target_parent = mw if (mw and sys.platform.startswith("darwin")) else (
            mw.centralWidget()
            if mw and hasattr(mw, "centralWidget") and mw.centralWidget()
            else mw
        )

        if self.webview is not None:
            # 换用户档案（File → Switch Profile）时 Anki 会重建主窗口的中央控件，
            # 挂在旧父控件下的 webview 会被 Qt 一并销毁。此后 self.webview 只是个
            # 悬空的 Python 壳，碰任何方法都会抛 RuntimeError("wrapped C/C++ object
            # ... has been deleted")。所以每次进来先探活，再对齐父控件。
            try:
                current_parent = self.webview.parent()
            except RuntimeError:
                self.webview = None
                self._wheel_phase_filter = None
                self._wheel_filter_targets = weakref.WeakSet()
            else:
                if target_parent is not None and current_parent is not target_parent:
                    try:
                        self.webview.setParent(target_parent)
                    except RuntimeError:
                        self.webview = None
                        self._wheel_phase_filter = None
                        self._wheel_filter_targets = weakref.WeakSet()
                if self.webview is not None:
                    return self.webview

        # Always start with a clean WheelPhaseFilter bound to the newly constructed WebView
        # so Windows/Linux profile switches never reuse a Qt-deleted C++ event filter.
        self._wheel_phase_filter = None
        self._wheel_filter_targets = weakref.WeakSet()

        self.webview = AnkiWebView(parent=target_parent)
        self._webview_profile_key = resolve_profile_key(mw)
        self._webview_needs_profile_reset = False
        self.webview.setObjectName("ankiModernOSWebView")
        try:
            self.webview.setFocusPolicy(Qt.FocusPolicy.StrongFocus)
            self.webview.setAttribute(Qt.WidgetAttribute.WA_InputMethodEnabled, True)
        except Exception:
            pass

        # Guardrail #2: Immediately set `page.open_links_externally = False` so `file://` URLs
        # never launch in the external browser
        page = self.webview.page()
        if page is not None:
            page.open_links_externally = False
            # Track B 沙盒 iframe 的图片/字体走本地媒体服务（http://127.0.0.1:<port>）。
            # 本插件的 SPA 是用 file:// 加载的，而 QtWebEngine 默认禁止 file:// 页面
            # 加载远程 URL——不打开这个开关，兼容模式下所有图片会静默变成破图
            # （默认模式用 file:// 媒体，不受该限制影响）。
            try:
                from aqt.qt import QWebEngineSettings

                page_settings = page.settings()
                page_settings.setAttribute(
                    QWebEngineSettings.WebAttribute.LocalContentCanAccessRemoteUrls, True
                )
                page_settings.setAttribute(
                    QWebEngineSettings.WebAttribute.LocalContentCanAccessFileUrls, True
                )
            except Exception:
                pass
            self._sync_webview_background_color()

        try:
            self.webview.set_bridge_command(self._on_bridge_direct_cmd, self)
        except Exception:
            pass

        cfg = self.get_config()
        debug_mode = bool(cfg.get("debug_mode", False)) or os.environ.get("ANKI_MODERN_DEBUG") == "1"
        dev_url = cfg.get("dev_server_url", "http://localhost:5173")
        index_file = WEB_DIST_DIR / "index.html"
        seeded_onboarding = ""
        try:
            seeded_onboarding = self.router._ensure_onboarding_seeded(cfg)
        except Exception:
            seeded_onboarding = ""
        boot_onboarding = seeded_onboarding == "pending"
        boot_accent = str(cfg.get("accent_color") or "indigo").strip().lower()
        if boot_accent not in ("indigo", "emerald", "cyan", "rose", "amber", "teal", "violet", "slate"):
            boot_accent = "indigo"
        boot_theme = str(cfg.get("theme") or "auto").strip().lower()
        if boot_theme == "oled":
            boot_theme = "dark"
        elif boot_theme not in ("auto", "light", "dark"):
            boot_theme = "auto"
        boot_night = "1" if self._detect_host_dark_mode() else "0"
        query_parts = [f"accent={boot_accent}", f"theme={boot_theme}", f"night={boot_night}"]
        if boot_onboarding:
            query_parts.insert(0, "onboarding=1")
        boot_query = "&".join(query_parts)

        if debug_mode and os.environ.get("ANKI_MODERN_DEV_SERVER") == "1":
            target_url = QUrl(dev_url)
            target_url.setQuery(boot_query)
            self.webview.load_url(target_url)
        elif index_file.exists():
            target_url = QUrl.fromLocalFile(str(index_file))
            target_url.setQuery(boot_query)
            self.webview.load_url(target_url)
        else:
            self.webview.setHtml(
                "<html><body style='background:#0A0A0D;color:#fff;font-family:sans-serif;padding:40px'>"
                "<h2>Anki Studio</h2><p>Web bundle not found. Run <code>npm run build</code> in frontend/.</p>"
                "</body></html>"
            )

        if self._resize_filter is not None:
            for prev_target in list(self._resize_filter_targets):
                try:
                    prev_target.removeEventFilter(self._resize_filter)
                except Exception:
                    pass
            self._resize_filter_targets = []
        resize_filter = self._create_resize_filter(mw)
        mw.installEventFilter(resize_filter)
        self._resize_filter_targets = [mw]
        if target_parent is not None and target_parent is not mw:
            try:
                target_parent.installEventFilter(resize_filter)
                self._resize_filter_targets.append(target_parent)
            except Exception:
                pass
        self._attach_wheel_phase_filter(self.webview)
        return self.webview

    def _attach_wheel_phase_filter(self, widget: Any) -> None:
        """Installs a read-only QWheelEvent phase observer on WebView and its child widgets."""
        if widget is None:
            return
        try:
            from aqt.qt import QEvent, QObject, QWidget
        except Exception:
            return

        host = self
        if self._wheel_phase_filter is not None:
            try:
                # Probe C++ QObject liveness; deleted filters raise RuntimeError on parent().
                _ = self._wheel_phase_filter.parent()
            except RuntimeError:
                self._wheel_phase_filter = None
                self._wheel_filter_targets = weakref.WeakSet()

        if self._wheel_phase_filter is None:
            state: Dict[str, Any] = {
                "phase": None,
                "begin_ts": None,
                "begin_wall": 0.0,
                "last_touchpad_wall": 0.0,
                "last_inverted": None,
                "win_dir_checked_wall": 0.0,
                "win_natural_scroll": True,
            }

            def _resolve_win_natural_scroll(now_mono: float) -> bool:
                if (now_mono - state["win_dir_checked_wall"]) >= 5.0:
                    state["win_natural_scroll"] = _read_windows_touchpad_natural_scroll()
                    state["win_dir_checked_wall"] = now_mono
                return bool(state["win_natural_scroll"])

            class WheelPhaseFilter(QObject):
                def eventFilter(self, obj, event):
                    ev_type = event.type()
                    if ev_type == QEvent.Type.ChildAdded and host.is_modern_visible:
                        try:
                            child = event.child() if hasattr(event, "child") else None
                            if child is not None:
                                host._attach_wheel_phase_filter(child)
                        except Exception:
                            pass
                        return False

                    if (
                        ev_type == QEvent.Type.Wheel
                        and host.webview is not None
                        and host.is_modern_visible
                    ):
                        try:
                            raw_phase = event.phase() if hasattr(event, "phase") else None
                            phase = _normalize_qt_wheel_phase(raw_phase)
                            is_win_host = sys.platform.startswith("win")
                            now = time.monotonic()
                            if phase is None:
                                # On macOS, Linux, and Windows, isolate external notched physical mouse
                                # wheels (NoScrollPhase + null pixelDelta + 120-unit angleDelta) from
                                # precision trackpad swipes before Chromium DPI/line scaling.
                                is_mac_host = sys.platform.startswith("darwin")
                                is_linux_host = sys.platform.startswith("linux")
                                if is_mac_host or is_linux_host or is_win_host:
                                    px_delta = (
                                        event.pixelDelta()
                                        if hasattr(event, "pixelDelta")
                                        else None
                                    )
                                    ang_delta = (
                                        event.angleDelta()
                                        if hasattr(event, "angleDelta")
                                        else None
                                    )
                                    ev_source = (
                                        event.source() if hasattr(event, "source") else None
                                    )
                                    if is_win_host:
                                        if _is_qt_windows_precision_touchpad_wheel(
                                            raw_phase, px_delta, ang_delta, ev_source
                                        ):
                                            state["last_touchpad_wall"] = now
                                            qt_inv = (
                                                bool(event.inverted())
                                                if hasattr(event, "inverted")
                                                else False
                                            )
                                            inverted = (
                                                True
                                                if qt_inv
                                                else _resolve_win_natural_scroll(now)
                                            )
                                            if (
                                                state["phase"] != "touchpad"
                                                or state["last_inverted"] != inverted
                                            ):
                                                state["phase"] = "touchpad"
                                                state["last_inverted"] = inverted
                                                host._emit_js_event(
                                                    "anki:wheel-phase",
                                                    {"phase": "touchpad", "inverted": inverted},
                                                )
                                        elif _is_qt_windows_discrete_mouse_wheel(
                                            raw_phase, px_delta, ang_delta, ev_source
                                        ):
                                            # Guard against a fast Precision Touchpad frame passing
                                            # through an exact 120-unit delta mid-swipe.
                                            in_touchpad_grace = (
                                                state["phase"] == "touchpad"
                                                and (now - state["last_touchpad_wall"]) < 0.45
                                            )
                                            if not in_touchpad_grace and state["phase"] != "mouse":
                                                state["phase"] = "mouse"
                                                state["last_inverted"] = False
                                                host._emit_js_event(
                                                    "anki:wheel-phase",
                                                    {"phase": "mouse", "inverted": False},
                                                )
                                        return False

                                    is_mouse = (
                                        _is_qt_discrete_mouse_wheel(
                                            raw_phase, px_delta, ang_delta, ev_source
                                        )
                                        if is_mac_host
                                        else _is_qt_linux_discrete_mouse_wheel(
                                            raw_phase, px_delta, ang_delta, ev_source
                                        )
                                    )
                                    if is_mouse:
                                        if state["phase"] != "mouse":
                                            state["phase"] = "mouse"
                                            inverted = (
                                                bool(event.inverted())
                                                if hasattr(event, "inverted")
                                                else False
                                            )
                                            host._emit_js_event(
                                                "anki:wheel-phase",
                                                {"phase": "mouse", "inverted": inverted},
                                            )
                                    elif is_linux_host and _qt_point_is_nonzero(px_delta):
                                        # Linux X11 precision trackpads send NoScrollPhase + pixelDelta:
                                        # unlock any prior mouse lock and sync OS natural scrolling direction
                                        # without forcing native ScrollEnd phase tracking.
                                        if state["phase"] != "touchpad":
                                            state["phase"] = "touchpad"
                                            inverted = (
                                                bool(event.inverted())
                                                if hasattr(event, "inverted")
                                                else False
                                            )
                                            host._emit_js_event(
                                                "anki:wheel-phase",
                                                {"phase": "touchpad", "inverted": inverted},
                                            )
                                return False
                            if phase == "update":
                                # If switching back from external mouse directly to ScrollUpdate,
                                # unlock JS trackpad handling immediately.
                                if state["phase"] == "mouse":
                                    state["phase"] = "update"
                                    qt_inv = (
                                        bool(event.inverted())
                                        if hasattr(event, "inverted")
                                        else False
                                    )
                                    inverted = (
                                        (True if qt_inv else _resolve_win_natural_scroll(now))
                                        if is_win_host
                                        else qt_inv
                                    )
                                    host._emit_js_event(
                                        "anki:wheel-phase",
                                        {"phase": "begin", "inverted": inverted},
                                    )
                                    return False
                                state["phase"] = "update"
                                return False

                            ts = int(event.timestamp()) if hasattr(event, "timestamp") else 0
                            if phase == "begin":
                                if ts and state["begin_ts"] == ts:
                                    return False
                                if not ts and state["phase"] == "begin" and (now - state["begin_wall"]) < 0.02:
                                    return False
                                state["begin_ts"] = ts if ts else None
                                state["begin_wall"] = now
                            elif state["phase"] == phase:
                                return False

                            state["phase"] = phase
                            qt_inv = (
                                bool(event.inverted()) if hasattr(event, "inverted") else False
                            )
                            inverted = (
                                (True if qt_inv else _resolve_win_natural_scroll(now))
                                if is_win_host
                                else qt_inv
                            )
                            host._emit_js_event(
                                "anki:wheel-phase",
                                {"phase": phase, "inverted": inverted},
                            )
                        except Exception:
                            pass
                    return False

            parent_obj = self.webview or widget
            self._wheel_phase_filter = WheelPhaseFilter(parent_obj)

        stack: List[Any] = [widget]
        try:
            if hasattr(widget, "focusProxy") and callable(widget.focusProxy):
                proxy = widget.focusProxy()
                if proxy is not None:
                    stack.append(proxy)
        except Exception:
            pass

        while stack:
            cur = stack.pop()
            if cur is None:
                continue
            try:
                if cur in self._wheel_filter_targets:
                    continue
                self._wheel_filter_targets.add(cur)
                cur.installEventFilter(self._wheel_phase_filter)
            except Exception:
                continue
            try:
                if hasattr(cur, "findChildren"):
                    for ch in cur.findChildren(QWidget):
                        if ch not in self._wheel_filter_targets:
                            stack.append(ch)
                if hasattr(cur, "children"):
                    for ch in cur.children():
                        if ch not in self._wheel_filter_targets:
                            stack.append(ch)
            except Exception:
                pass

    def _create_resize_filter(self, mw_obj):
        from aqt.qt import QEvent, QObject

        host = self

        class ResizeFilter(QObject):
            def eventFilter(self, obj, event):
                ev_type = event.type()
                if (
                    ev_type in (QEvent.Type.Resize, QEvent.Type.Show, QEvent.Type.LayoutRequest)
                    and host.webview
                    and host.is_modern_visible
                ):
                    try:
                        target = host.webview.parent() or mw_obj
                        host._sync_webview_rect(host.webview, target)
                    except RuntimeError:
                        host.webview = None
                        host._wheel_phase_filter = None
                        host._wheel_filter_targets = weakref.WeakSet()
                return False

        self._resize_filter = ResizeFilter(mw_obj)
        return self._resize_filter

    def show_modern_ui(self) -> None:
        from aqt import mw
        if mw is None:
            return

        self._ensure_comfortable_window_size(mw)
        prev_webview = self.webview
        web = self._ensure_webview()
        curr_profile_key = resolve_profile_key(mw)
        prev_profile_key = self._webview_profile_key
        reused_webview = prev_webview is not None and prev_webview is web
        profile_switched = reused_webview and (
            self._webview_needs_profile_reset
            or (bool(prev_profile_key) and curr_profile_key != prev_profile_key)
        )
        self._webview_profile_key = curr_profile_key
        self._webview_needs_profile_reset = False
        try:
            self._apply_cocoa_immersive_titlebar(int(mw.winId()), True)
            from .bridge.router import set_cocoa_traffic_lights_hidden
            set_cocoa_traffic_lights_hidden(int(mw.winId()), False)
        except Exception:
            pass

        self._hide_native_webviews(mw)

        try:
            self.is_modern_visible = True
            try:
                setattr(mw, "_anki_modern_os_visible", True)
            except Exception:
                pass
            self._sync_webview_geometry_and_focus(grab_focus=True)

            # Dismiss any stray native tooltip and ensure late-imported modules are patched
            try:
                import aqt.utils
                if hasattr(aqt.utils, "closeTooltip"):
                    aqt.utils.closeTooltip()
                if mw and hasattr(mw, "app") and mw.app:
                    while mw.app.overrideCursor():
                        mw.app.restoreOverrideCursor()
                if hasattr(self, "_modern_tooltip_interceptor") and hasattr(self, "_orig_tooltip"):
                    for mod_name, mod in list(sys.modules.items()):
                        if mod and getattr(mod, "tooltip", None) is self._orig_tooltip:
                            try:
                                setattr(mod, "tooltip", self._modern_tooltip_interceptor)
                            except Exception:
                                pass
            except Exception:
                pass

            self._sync_webview_background_color()
            if reused_webview and self._pending_theme_sync:
                self._pending_theme_sync = False
                self._emit_js_event("anki:theme-changed", {"isDark": self._detect_host_dark_mode()})
            self._ensure_rollover_watchers()
            self._check_day_rollover(source="show_modern_ui", force_reschedule=True)
            if profile_switched:
                self._emit_js_event(
                    "anki:profile-changed",
                    {"profileKey": curr_profile_key or ""},
                )
            else:
                self._emit_js_event("anki:collection-updated", {"source": "show_modern_ui"})
        except Exception as e:
            print(f"[Anki Studio] Error presenting Modern UI: {e}")

    def hide_modern_ui(self) -> None:
        from aqt import mw
        if mw is None:
            return

        try:
            from .bridge.router import set_cocoa_traffic_lights_hidden
            set_cocoa_traffic_lights_hidden(int(mw.winId()), False)
            self._apply_cocoa_immersive_titlebar(int(mw.winId()), False)
        except Exception:
            pass

        if self._orig_min_size is not None and hasattr(mw, "setMinimumSize"):
            try:
                mw.setMinimumSize(self._orig_min_size)
            except Exception:
                pass

        if self.webview is not None:
            try:
                self.webview.hide()
            except Exception:
                pass

        toolbar = getattr(mw, "toolbar", None)
        if toolbar:
            if getattr(toolbar, "web", None):
                try:
                    toolbar.web.show()
                except Exception:
                    pass
            # Redraw native toolbar so the injected `[ Anki Studio Logo 进入 Anki Studio ]` button is immediately visible
            if hasattr(toolbar, "draw"):
                try:
                    toolbar.draw()
                except Exception:
                    pass

        # Guardrail #1: Version-safe access to `bottomWeb`
        bottom_web = getattr(mw, "bottomWeb", None)
        if bottom_web is not None:
            try:
                bottom_web.show()
            except Exception:
                pass

        main_web = getattr(mw, "web", None)
        if main_web is not None:
            try:
                main_web.show()
                main_web.setFocus()
            except Exception:
                pass

        self.is_modern_visible = False
        try:
            setattr(mw, "_anki_modern_os_visible", False)
        except Exception:
            pass
        try:
            mw.reset()
        except Exception:
            pass

    def toggle_modern_ui(self) -> None:
        if self.is_modern_visible:
            self.hide_modern_ui()
        else:
            self.show_modern_ui()

    def _on_bridge_direct_cmd(self, cmd: str) -> Any:
        if cmd == "anki_modern_os_return":
            self.show_modern_ui()
            return None
        if isinstance(cmd, str) and cmd.startswith(BridgeRouter.PREFIX):
            return self.router.handle_pycmd(cmd)
        return None

    def _on_js_message(
        self, handled: Tuple[bool, Any], message: str, context: Any
    ) -> Tuple[bool, Any]:
        if message == "anki_modern_os_return":
            self.show_modern_ui()
            return (True, None)
        if isinstance(message, str) and message.startswith(BridgeRouter.PREFIX):
            reply = self.router.handle_pycmd(message)
            return (True, reply)
        return handled


# Initialize singleton host when loaded by Anki
host = AnkiModernHost()
host.initialize()

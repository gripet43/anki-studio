# -*- coding: utf-8 -*-
"""
Anki Studio — Bridge Router
Dispatches `modern_anki:<json_payload>` commands from the React Webview to domain services.
Supports preferences persistence (`get_preferences`, `save_preferences`), image paste
(`save_pasted_image`), audio playback (`play_audio`), and real AnkiWeb cloud sync (`sync`).
"""

from __future__ import annotations

import base64
import datetime
import json
from pathlib import Path
import sys
import time
import traceback
import re
import urllib.parse
from typing import Any, Callable, Dict, Optional, Tuple, Union

from .ai_skill_bundle import build_ai_skill_zip_bytes

MAX_SHARE_CARD_PNG_BYTES = 16 * 1024 * 1024
MAX_SHARE_CARD_B64_CHARS = 24 * 1024 * 1024


_COCOA_CHROME_CACHE: Optional[Any] = None


def set_cocoa_traffic_lights_hidden(win_id: int, hidden: bool) -> bool:
    """
    Cross-platform safe macOS helper: hides or restores the native NSWindow traffic-light
    buttons (Close=0, Miniaturize=1, Zoom=2) so Zen Mode renders without top-left chrome.
    Always returns False safely on non-macOS platforms, fullscreen windows, or mock windows.
    """
    global _COCOA_CHROME_CACHE
    if not sys.platform.startswith("darwin") or not win_id:
        return False
    try:
        if _COCOA_CHROME_CACHE is False:
            return False
        if _COCOA_CHROME_CACHE is None:
            import ctypes
            import ctypes.util

            lib_path = ctypes.util.find_library("objc")
            if not lib_path:
                _COCOA_CHROME_CACHE = False
                return False
            objc = ctypes.cdll.LoadLibrary(lib_path)
            sel = ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_char_p)(("sel_registerName", objc))
            _COCOA_CHROME_CACHE = {
                "msg_id": ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)(
                    ("objc_msgSend", objc)
                ),
                "msg_ulong": ctypes.CFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p, ctypes.c_void_p)(
                    ("objc_msgSend", objc)
                ),
                "msg_btn": ctypes.CFUNCTYPE(
                    ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_ulong
                )(("objc_msgSend", objc)),
                "msg_get_bool": ctypes.CFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)(
                    ("objc_msgSend", objc)
                ),
                "msg_set_bool": ctypes.CFUNCTYPE(
                    None, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_bool
                )(("objc_msgSend", objc)),
                "sel_window": sel(b"window"),
                "sel_style_mask": sel(b"styleMask"),
                "sel_std_btn": sel(b"standardWindowButton:"),
                "sel_is_hidden": sel(b"isHidden"),
                "sel_set_hidden": sel(b"setHidden:"),
            }

        cache = _COCOA_CHROME_CACHE
        ns_window = cache["msg_id"](int(win_id), cache["sel_window"])
        if not ns_window:
            return False

        # Never mutate traffic-light subviews while macOS owns the fullscreen titlebar chrome.
        style_mask = int(cache["msg_ulong"](ns_window, cache["sel_style_mask"]) or 0)
        if style_mask & (1 << 14):  # NSWindowStyleMaskFullScreen
            return False

        target_hidden = bool(hidden)
        touched = False
        for button_type in (0, 1, 2):  # NSWindowCloseButton, Miniaturize, Zoom
            btn = cache["msg_btn"](ns_window, cache["sel_std_btn"], button_type)
            if btn:
                curr_hidden = bool(cache["msg_get_bool"](btn, cache["sel_is_hidden"]))
                if curr_hidden != target_hidden:
                    cache["msg_set_bool"](btn, cache["sel_set_hidden"], target_hidden)
                touched = True
        return touched
    except Exception:
        return False


_COCOA_HAPTIC_CACHE: Optional[Any] = None
_COCOA_HAPTIC_GENERATION: int = 0

# Pulse schedules: tuple of (NSHapticFeedbackPattern code, delay_ms).
# AppKit NSHapticFeedbackPattern: 0 = Generic (heaviest), 1 = Alignment, 2 = LevelChange.
# Delays >= 45ms stay outside macOS Taptic Engine's ~30ms damping/coalescing window so each
# stroke lands crisply under two moving fingers instead of blurring into a single weak tap.
_HAPTIC_PULSE_SCHEDULES: Dict[str, Tuple[Tuple[int, int], ...]] = {
    "generic": ((0, 0),),
    "alignment": ((1, 0),),
    "level_change": ((2, 0),),
    "firm": ((0, 0), (0, 48)),
    "strong": ((0, 0), (0, 45), (0, 90)),
}


def trigger_cocoa_haptic_feedback(pattern: str = "alignment") -> bool:
    """Triggers macOS Taptic Engine haptic pulses via NSHapticFeedbackManager.

    Safe no-op on non-macOS platforms or machines without AppKit haptics.
    Uses explicit ARM64-safe `ctypes.CFUNCTYPE` signatures for `objc_msgSend`,
    firing immediately via `NSHapticFeedbackPerformanceTimeNow` (= 1).
    `"firm"` fires a crisp 2-pulse cadence (0ms / 48ms) for pull-down flip;
    `"strong"` fires a punchy 3-pulse cadence (0ms / 45ms / 90ms) for left/right rating.
    """
    global _COCOA_HAPTIC_CACHE, _COCOA_HAPTIC_GENERATION
    if not sys.platform.startswith("darwin"):
        return False

    raw = str(pattern or "alignment").strip().lower()
    schedule = _HAPTIC_PULSE_SCHEDULES.get(raw, _HAPTIC_PULSE_SCHEDULES["alignment"])

    try:
        import ctypes
        import ctypes.util

        if _COCOA_HAPTIC_CACHE is False:
            return False

        if _COCOA_HAPTIC_CACHE is None:
            objc_path = ctypes.util.find_library("objc")
            appkit_path = ctypes.util.find_library("AppKit")
            if not objc_path or not appkit_path:
                _COCOA_HAPTIC_CACHE = False
                return False
            objc = ctypes.cdll.LoadLibrary(objc_path)
            ctypes.cdll.LoadLibrary(appkit_path)

            sel_reg = ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_char_p)(
                ("sel_registerName", objc)
            )
            get_class = ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_char_p)(
                ("objc_getClass", objc)
            )
            msg_id = ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)(
                ("objc_msgSend", objc)
            )
            msg_perform = ctypes.CFUNCTYPE(
                None,
                ctypes.c_void_p,
                ctypes.c_void_p,
                ctypes.c_long,
                ctypes.c_ulong,
            )(("objc_msgSend", objc))

            mgr_cls = get_class(b"NSHapticFeedbackManager")
            if not mgr_cls:
                _COCOA_HAPTIC_CACHE = False
                return False

            _COCOA_HAPTIC_CACHE = {
                "msg_id": msg_id,
                "msg_perform": msg_perform,
                "mgr_cls": mgr_cls,
                "sel_default": sel_reg(b"defaultPerformer"),
                "sel_perform": sel_reg(b"performFeedbackPattern:performanceTime:"),
            }

        cache = _COCOA_HAPTIC_CACHE
        _COCOA_HAPTIC_GENERATION += 1
        gen = _COCOA_HAPTIC_GENERATION

        def _fire_once(code: int) -> bool:
            performer = cache["msg_id"](cache["mgr_cls"], cache["sel_default"])
            if not performer:
                return False
            # NSHapticFeedbackPerformanceTimeNow = 1 (fires immediately without waiting for DrawCompleted)
            cache["msg_perform"](performer, cache["sel_perform"], code, 1)
            return True

        first_code, _ = schedule[0]
        if not _fire_once(first_code):
            return False

        if len(schedule) > 1:
            try:
                from aqt.qt import QTimer

                for follow_code, delay_ms in schedule[1:]:
                    def _reinforce(c: int = follow_code, expected_gen: int = gen) -> None:
                        if _COCOA_HAPTIC_GENERATION != expected_gen:
                            return
                        try:
                            _fire_once(c)
                        except Exception:
                            pass

                    QTimer.singleShot(int(delay_ms), _reinforce)
            except Exception:
                pass
        return True
    except Exception:
        return False

from .analytics_service import AnalyticsService
from .day_rollover import DayRolloverTracker, read_day_timing, refresh_scheduler_if_needed
from .deck_service import DeckService
from .edit_service import EditService
from .profile_config import (
    ALLOWED_AVATAR_MIME_TO_EXT,
    AVATAR_PICK_MAX_DIMENSION,
    MAX_AVATAR_BYTES,
    MAX_AVATAR_PICK_BYTES,
    cleanup_profile_avatar_files,
    detect_image_mime_from_bytes,
    looks_like_svg_bytes,
    prepare_custom_avatar_storage,
    resolve_custom_avatar,
    resolve_profile_key,
)
from .review_service import ReviewService
from .search_service import SearchService
from .vacation_service import VacationService


def _avatar_picker_caption(lang: str) -> str:
    if lang == "zh-CN":
        return "选择头像图片"
    if lang == "zh-TW":
        return "選擇頭像圖片"
    return "Choose Avatar Image"


def _maybe_scale_avatar_with_qt(
    qt_mod: Any,
    raw_bytes: bytes,
    detected_mime: Optional[str],
) -> Tuple[Optional[str], bytes]:
    """Safely downscales or transcodes raster images via Qt `QImage`; falls back to original bytes on error."""
    if looks_like_svg_bytes(raw_bytes):
        return None, raw_bytes
    qimage_cls = getattr(qt_mod, "QImage", None)
    qbytearray_cls = getattr(qt_mod, "QByteArray", None)
    qbuffer_cls = getattr(qt_mod, "QBuffer", None)
    qiodevice_cls = getattr(qt_mod, "QIODevice", None)
    qt_cls = getattr(qt_mod, "Qt", None)
    if None in (qimage_cls, qbytearray_cls, qbuffer_cls, qiodevice_cls, qt_cls):
        return detected_mime, raw_bytes

    try:
        img = qimage_cls.fromData(raw_bytes)
        if img is None or img.isNull():
            return detected_mime, raw_bytes
        width = int(img.width())
        height = int(img.height())
        needs_scale = max(width, height) > AVATAR_PICK_MAX_DIMENSION
        needs_reencode = (
            needs_scale
            or not detected_mime
            or detected_mime not in ALLOWED_AVATAR_MIME_TO_EXT
            or len(raw_bytes) > MAX_AVATAR_BYTES
        )
        if not needs_reencode:
            return detected_mime, raw_bytes

        if needs_scale:
            aspect_scope = getattr(qt_cls, "AspectRatioMode", qt_cls)
            trans_scope = getattr(qt_cls, "TransformationMode", qt_cls)
            img = img.scaled(
                AVATAR_PICK_MAX_DIMENSION,
                AVATAR_PICK_MAX_DIMENSION,
                getattr(aspect_scope, "KeepAspectRatio"),
                getattr(trans_scope, "SmoothTransformation"),
            )
            if img is None or img.isNull():
                return detected_mime, raw_bytes

        has_alpha = bool(img.hasAlphaChannel()) if hasattr(img, "hasAlphaChannel") else False
        candidates = [("WEBP", "image/webp", 86)]
        if has_alpha:
            candidates.append(("PNG", "image/png", -1))
            candidates.append(("JPEG", "image/jpeg", 88))
        else:
            candidates.append(("JPEG", "image/jpeg", 88))
            candidates.append(("PNG", "image/png", -1))

        write_only = getattr(getattr(qiodevice_cls, "OpenModeFlag", qiodevice_cls), "WriteOnly")
        best_result: Optional[Tuple[str, bytes]] = None
        for fmt, fmt_mime, quality in candidates:
            ba = qbytearray_cls()
            buf = qbuffer_cls(ba)
            if not buf.open(write_only):
                continue
            ok = img.save(buf, fmt, quality) if quality >= 0 else img.save(buf, fmt)
            buf.close()
            if not ok:
                continue
            encoded = bytes(ba.data())
            if not encoded:
                continue
            if detect_image_mime_from_bytes(encoded, allow_bmp=False) != fmt_mime:
                continue
            if len(encoded) <= MAX_AVATAR_BYTES:
                return fmt_mime, encoded
            if best_result is None or len(encoded) < len(best_result[1]):
                best_result = (fmt_mime, encoded)

        if best_result is not None:
            return best_result
    except Exception:
        pass
    return detected_mime, raw_bytes


class BridgeRouter:
    """Central IPC router handling all `modern_anki:` pycmd calls."""

    PREFIX = "modern_anki:"

    def __init__(
        self,
        col_getter: Optional[Callable[[], Any]] = None,
        mw_getter: Optional[Callable[[], Any]] = None,
        toggle_native_callback: Optional[Callable[[], Any]] = None,
        config_getter: Optional[Callable[[], Dict[str, Any]]] = None,
        config_writer: Optional[Callable[[Dict[str, Any]], Dict[str, Any]]] = None,
        health_getter: Optional[Callable[[], Dict[str, Any]]] = None,
        avatars_dir: Optional[Union[str, Path]] = None,
        open_native_editor_callback: Optional[Callable[[Dict[str, Any]], Dict[str, Any]]] = None,
        open_native_dialog_callback: Optional[Callable[[Dict[str, Any]], Dict[str, Any]]] = None,
        sync_state_getter: Optional[Callable[[], Dict[str, Any]]] = None,
        vacation_progress_callback: Optional[Callable[[Dict[str, Any]], None]] = None,
    ):
        if col_getter is None:
            def default_col_getter():
                try:
                    from aqt import mw
                    return mw.col if mw else None
                except Exception:
                    return None
            col_getter = default_col_getter

        if mw_getter is None:
            def default_mw_getter():
                try:
                    from aqt import mw
                    return mw
                except Exception:
                    return None
            mw_getter = default_mw_getter

        self._get_col = col_getter
        self._get_mw = mw_getter
        self._toggle_native = toggle_native_callback
        self._open_native_editor = open_native_editor_callback
        self._open_native_dialog = open_native_dialog_callback
        self._get_config = config_getter or (lambda: {})
        self._write_config = config_writer or (lambda cfg: cfg)
        # Runtime compatibility report (Anki version + monkey-patch/hook status),
        # produced by `bridge/compat.py` and refreshed once at startup.
        self._get_health = health_getter or (lambda: {})
        self._get_sync_state = sync_state_getter
        self._avatars_dir = avatars_dir

        self.deck_service = DeckService(
            self._get_col,
            self._get_mw,
            self._get_config,
            avatars_dir=self._avatars_dir,
        )
        self.review_service = ReviewService(
            self._get_col, self._get_mw, lambda: self.deck_service._resolve_language()
        )
        self.edit_service = EditService(self._get_col)
        self.search_service = SearchService(
            self._get_col, lambda: self.deck_service._resolve_language()
        )
        self.review_service.search_service = self.search_service
        self.vacation_service = VacationService(
            self._get_col,
            self._get_mw,
            self._get_config,
            self._write_config,
            progress_callback=vacation_progress_callback,
        )
        self.deck_service.vacation_service = self.vacation_service
        self.analytics_service = AnalyticsService(
            self._get_config, self._write_config, self._get_mw
        )
        self.day_tracker = DayRolloverTracker()
        self._zen_chrome_gen = 0

    _RECONCILE_SKIP_ACTIONS = frozenset({
        "sync",
        "sync_collection",
        "get_startup_sync_state",
        "check_day_rollover",
        "get_preferences",
        "save_preferences",
        "track_analytics",
        "get_patch_health",
        "copy_to_clipboard",
        "set_zen_window_chrome",
        "trigger_haptic",
        "start_system_move",
        "move_window",
        "toggle_maximize",
    })

    def _is_collection_busy_in_background(self) -> bool:
        """True while Anki's background thread holds the Rust collection mutex (sync or auto-backup)."""
        if callable(self._get_sync_state):
            try:
                st = self._get_sync_state()
                if isinstance(st, dict) and st.get("inProgress"):
                    return True
            except Exception:
                pass
        mw = self._get_mw()
        progress = getattr(mw, "progress", None) if mw is not None else None
        busy_fn = getattr(progress, "busy", None) if progress is not None else None
        if callable(busy_fn):
            try:
                if busy_fn() is True:
                    return True
            except Exception:
                pass
        return False

    def handle_pycmd(self, command: str) -> Optional[str]:
        """
        Entry point invoked by Anki's webview_did_receive_js_message hook.
        Returns None if the message does not start with `modern_anki:`.
        Returns a JSON string `{"status": "success"|"error", "data": ..., "message": ...}`.
        """
        if not isinstance(command, str) or not command.startswith(self.PREFIX):
            return None

        raw_payload = command[len(self.PREFIX):]
        try:
            req = json.loads(raw_payload) if raw_payload else {}
            action = req.get("action", "")
            data = req.get("data") or {}

            # Single point of truth for vacation expiry and crash recovery: the
            # frontend never calls get_vacation_status, so reconcile before
            # dispatching collection-mutating/reading actions — but NEVER touch
            # `col` during an active background sync/backup (would deadlock the Qt
            # main thread on Rust's exclusive Collection mutex).
            if (
                action not in self._RECONCILE_SKIP_ACTIONS
                and not self._is_collection_busy_in_background()
            ):
                try:
                    self.vacation_service.reconcile_expired_vacation()
                    self.vacation_service.reconcile_safety_ticket()
                except Exception:
                    pass

            handler = getattr(self, f"action_{action}", None)
            if handler is None:
                return json.dumps(
                    {"status": "error", "message": f"Unknown action: {action}"},
                    ensure_ascii=False,
                )

            result = handler(data)
            return json.dumps(
                {"status": "success", "data": result},
                ensure_ascii=False,
            )
        except Exception as e:
            return json.dumps(
                {
                    "status": "error",
                    "message": str(e),
                    "trace": traceback.format_exc(),
                },
                ensure_ascii=False,
            )

    # ---- Dashboard, Statistics & Deck Actions ----

    def _ensure_onboarding_seeded(self, cfg: Optional[Dict[str, Any]] = None) -> str:
        """Seeds global `onboarding_completed_id` once: `'legacy'` for existing users, `'pending'` for fresh installs."""
        cur_cfg = cfg if isinstance(cfg, dict) else self._get_config()
        existing = self.deck_service._normalize_onboarding_id(cur_cfg)
        if existing:
            return existing
        seeded = (
            "legacy"
            if self.deck_service._has_existing_studio_footprint(cur_cfg)
            else "pending"
        )
        try:
            self._write_config({"onboarding_completed_id": seeded})
        except Exception:
            pass
        return seeded

    def action_get_dashboard(self, data: Dict[str, Any]) -> Dict[str, Any]:
        seeded_onboarding = self._ensure_onboarding_seeded()
        result = self.deck_service.get_dashboard(data)
        prefs = result.get("preferences")
        if isinstance(prefs, dict):
            prefs["onboardingCompletedId"] = seeded_onboarding
        day_boundary = result.get("dayBoundary")
        if isinstance(day_boundary, dict):
            self.day_tracker.observe(day_boundary)
        if callable(self._get_sync_state):
            try:
                sync_state = self._get_sync_state()
                if isinstance(sync_state, dict) and sync_state:
                    result["startupSync"] = sync_state
            except Exception:
                pass
        warning = self.vacation_service.safety_warning()
        if warning:
            result["safetyWarning"] = warning
        return result

    def action_get_startup_sync_state(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Lightweight zero-SQL probe for Anki's startup auto-sync state before fetching dashboard."""
        if callable(self._get_sync_state):
            try:
                sync_state = self._get_sync_state()
                if isinstance(sync_state, dict):
                    return sync_state
            except Exception:
                pass
        return {}

    def action_check_day_rollover(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Checks scheduler day boundary (`today`/`day_cutoff`) and reports rollover transitions."""
        if self._is_collection_busy_in_background():
            # Never call `col.sched.today` / `day_cutoff` while Anki's background
            # sync or auto-backup holds the Rust Collection mutex; doing so freezes
            # the Qt main thread for the entire duration of the network/backup op.
            return {
                "changed": False,
                "skippedDuringSync": True,
                "source": str(data.get("source") or "frontend"),
                "dayBoundary": {"available": False},
            }
        col = self._get_col()
        if col is not None:
            refresh_scheduler_if_needed(col)
        timing = read_day_timing(col)
        res = self.day_tracker.evaluate(
            timing,
            client_sched_today=data.get("schedToday"),
            client_day_cutoff=data.get("dayCutoff"),
        )
        res["source"] = str(data.get("source") or "frontend")
        return res

    def action_get_statistics(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.deck_service.get_statistics(data)

    def action_create_deck(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.deck_service.create_deck(data)

    def action_rename_deck(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.deck_service.rename_deck(data)

    def action_delete_deck(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.deck_service.delete_deck(data)

    def action_set_deck_suspended(self, data: Dict[str, Any]) -> Dict[str, Any]:
        res = self.deck_service.set_deck_suspended(data)
        if res.get("success") and res.get("affected", 0) > 0:
            try:
                self.search_service.invalidate_cache()
            except Exception:
                pass
        return res

    def action_get_deck_options(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.deck_service.get_deck_options(data)

    def action_save_deck_options(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.deck_service.save_deck_options(data)

    def action_trigger_native_import(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.deck_service.trigger_native_import(data)

    def action_trigger_native_export(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.deck_service.trigger_native_export(data)

    def action_run_maintenance(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.deck_service.run_maintenance_action(data)

    # ---- External Links ----

    _BLOCKED_EXTERNAL_SCHEMES = frozenset(
        {
            "javascript",
            "vbscript",
            "data",
            "file",
            "anki",
            "about",
            "blob",
            "chrome",
            "edge",
            "ms-msdt",
            "shell",
            "cmd",
            "powershell",
            "search-ms",
        }
    )
    _DEFAULT_ALLOWED_APP_SCHEMES = frozenset(
        {
            "eudic",
            "plecoapi",
            "goldendict",
            "mkdictionaries",
            "monokakido",
            "yomichan",
            "mailto",
            "obsidian",
            "zotero",
            "notion",
            "logseq",
            "remnote",
            "bear",
            "craftdocs",
            "craft",
            "heynote",
            "marginnote3app",
            "marginnote4app",
            "onenote",
            "evernote",
            "devonthink",
            "hook",
            "things",
            "ulysses",
            "roam",
            "siyuan",
            "flomo",
            "wolai",
            "yuque",
            "goodnotes",
            "notability",
        }
    )
    _VALID_SCHEME_RE = re.compile(r"^[a-z][a-z0-9+.-]{1,31}$")

    def _get_allowed_app_schemes(self) -> set:
        allowed = set(self._DEFAULT_ALLOWED_APP_SCHEMES)
        cfg = self._get_config() or {}
        extra = cfg.get("extra_allowed_url_schemes")
        if isinstance(extra, list):
            for raw in extra:
                if not isinstance(raw, str):
                    continue
                norm = raw.strip().rstrip(":").lower()
                if self._VALID_SCHEME_RE.match(norm) and norm not in self._BLOCKED_EXTERNAL_SCHEMES:
                    allowed.add(norm)
        allowed.difference_update(self._BLOCKED_EXTERNAL_SCHEMES)
        return allowed

    def action_open_external_url(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Opens an external http(s) link or allowlisted desktop app URI outside the SPA.

        The SPA is loaded from ``file://`` and sandboxed cards live in an opaque iframe;
        only safe web/dictionary/knowledge-base/mail schemes (plus optional user-configured
        ``extra_allowed_url_schemes``) are permitted, strictly blocking ``javascript:``,
        ``data:``, ``file:``, ``vbscript:``, ``anki:``, ``about:``, ``blob:``, etc.
        """
        url = str((data or {}).get("url", "") or "").strip()
        if not url or len(url) > 2048:
            return {"opened": False, "error": "invalid url"}
        parsed = urllib.parse.urlparse(url)
        scheme = parsed.scheme.lower()
        if not scheme or scheme in self._BLOCKED_EXTERNAL_SCHEMES:
            return {"opened": False, "error": "unsupported scheme"}
        if scheme in ("http", "https"):
            if not parsed.netloc:
                return {"opened": False, "error": "unsupported scheme"}
            try:
                from aqt.utils import openLink

                openLink(url)
                return {"opened": True}
            except Exception:
                pass
        elif scheme in self._get_allowed_app_schemes() and (parsed.netloc or parsed.path):
            try:
                from aqt import url_schemes

                open_scheme_fn = getattr(url_schemes, "open_url_if_supported_scheme", None)
                if callable(open_scheme_fn) and open_scheme_fn(url):
                    return {"opened": True}
            except Exception:
                pass
        else:
            return {"opened": False, "error": "unsupported scheme"}

        try:
            from PyQt6.QtCore import QUrl
            from PyQt6.QtGui import QDesktopServices

            QDesktopServices.openUrl(QUrl(url))
            return {"opened": True}
        except Exception as exc:
            return {"opened": False, "error": str(exc)}

    # ---- Runtime Compatibility / Diagnostics ----

    def action_get_patch_health(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Returns the startup patch/hook/version report (see bridge/compat.py).

        Surfaced for diagnostics: a failed monkey-patch is intentionally
        non-fatal, so this is the only way to tell whether the immersive shell
        actually took over Anki's native dialogs on this Anki/Qt build.
        """
        try:
            report = self._get_health()
        except Exception as exc:
            return {"state": "unknown", "error": str(exc), "warnings": []}
        return report if isinstance(report, dict) else {}

    # ---- User Preferences Persistence Actions (Part 3 #4) ----

    def _resolve_custom_avatar(self, cfg: Dict[str, Any]) -> Dict[str, Any]:
        return resolve_custom_avatar(cfg, avatars_dir=self._avatars_dir)

    def action_get_preferences(self, data: Dict[str, Any]) -> Dict[str, Any]:
        cfg = self._get_config()
        seeded_onboarding = self._ensure_onboarding_seeded(cfg)
        review_stage_width, review_content_scale = self.deck_service._normalize_review_display_prefs(cfg)
        col = None if self._is_collection_busy_in_background() else self._get_col()
        review_font_family, review_line_height, review_text_align = (
            self.deck_service._normalize_review_typography_prefs(cfg, col=col)
        )
        review_dock_position = self.deck_service._normalize_review_dock_position(cfg)
        auto_play_front_audio, auto_play_back_audio = self.deck_service._normalize_review_audio_prefs(cfg)
        zen_sound_enabled, zen_sfx_volume, zen_ambience_volume, zen_ambience = (
            self.deck_service._normalize_zen_audio_prefs(cfg)
        )
        return {
            "theme": self.deck_service._normalize_theme_mode(cfg.get("theme")),
            "accentColor": cfg.get("accent_color", "indigo"),
            "language": cfg.get("language", "auto"),
            "resolvedLanguage": self.deck_service._resolve_language(cfg.get("language")),
            "customNickname": cfg.get("custom_nickname", ""),
            "customAvatar": self._resolve_custom_avatar(cfg),
            "collapsedDeckIds": cfg.get("collapsed_deck_ids", []),
            "deckOrderIds": cfg.get("deck_order_ids", []),
            "sidebarCollapsed": self.deck_service._coerce_bool(cfg.get("sidebar_collapsed"), False),
            "compatMode": self.deck_service._resolve_compat_mode(cfg),
            "sandboxNoteTypeIds": [str(x) for x in (cfg.get("sandbox_notetype_ids") or [])],
            "showShortcutHints": bool(cfg.get("show_shortcut_hints", False)),
            "showIllustrations": self.deck_service._resolve_show_illustrations(cfg),
            "continuousCardCreation": bool(cfg.get("continuous_card_creation", False)),
            "showDashboardTips": self.deck_service._resolve_show_dashboard_tips(cfg),
            "tipsHiddenOn": self._tips_hidden_on(cfg),
            "answerButtonMode": str(cfg.get("answer_button_mode") or "binary"),
            "autoPlayFrontAudio": auto_play_front_audio,
            "autoPlayBackAudio": auto_play_back_audio,
            "cardAudioVolume": self.deck_service._normalize_audio_volume_prefs(cfg)[0],
            "reviewStageWidth": review_stage_width,
            "reviewContentScale": review_content_scale,
            "reviewFontFamily": review_font_family,
            "reviewLineHeight": review_line_height,
            "reviewTextAlign": review_text_align,
            "cardPaperStyle": self.deck_service._normalize_card_paper_style(cfg),
            "reviewDockPosition": review_dock_position,
            "reviewSwipeGestures": self.deck_service._resolve_review_swipe_gestures(cfg),
            "reviewSwipeLeftAction": self.deck_service._normalize_review_swipe_actions(cfg)[0],
            "reviewSwipeRightAction": self.deck_service._normalize_review_swipe_actions(cfg)[1],
            "mcqShuffleOptions": self.deck_service._normalize_mcq_prefs(cfg)[0],
            "reviewFeedbackSound": self.deck_service._normalize_mcq_prefs(cfg)[1],
            "reviewFeedbackSoundVolume": self.deck_service._normalize_audio_volume_prefs(cfg)[1],
            "showReviewRatingToast": self.deck_service._coerce_bool(
                cfg.get("show_review_rating_toast", True), True
            ),
            "showReviewMilestones": self.deck_service._coerce_bool(
                cfg.get("show_review_milestones", True), True
            ),
            "zenSoundEnabled": zen_sound_enabled,
            "zenSfxVolume": zen_sfx_volume,
            "zenAmbienceVolume": zen_ambience_volume,
            "zenAmbience": zen_ambience,
            "supportPrompt": self.deck_service._normalize_support_prompt(cfg),
            "lastSeenWhatsNewId": self.deck_service._normalize_whats_new_id(cfg),
            "onboardingCompletedId": seeded_onboarding,
            "quickGuideSeen": self.deck_service._coerce_bool(
                cfg.get("quick_guide_seen", False), False
            ),
            "studyGoalHintSeen": self.deck_service._resolve_study_goal_hint_seen(cfg),
            "envInfo": self.deck_service._resolve_platform_and_version(),
        }

    def action_save_preferences(self, data: Dict[str, Any]) -> Dict[str, Any]:
        data = data or {}
        patch: Dict[str, Any] = {}
        if "theme" in data:
            patch["theme"] = self.deck_service._normalize_theme_mode(data["theme"])
        if "accentColor" in data:
            patch["accent_color"] = data["accentColor"]
        if "language" in data:
            patch["language"] = data["language"]
        if "customNickname" in data:
            patch["custom_nickname"] = str(data["customNickname"]).strip()
        if "collapsedDeckIds" in data and isinstance(data["collapsedDeckIds"], list):
            patch["collapsed_deck_ids"] = [str(x) for x in data["collapsedDeckIds"]]
        if "deckOrderIds" in data and isinstance(data["deckOrderIds"], list):
            seen_order: set[str] = set()
            clean_order: List[str] = []
            for item in data["deckOrderIds"]:
                sid = str(item).strip()
                if sid and sid not in seen_order:
                    seen_order.add(sid)
                    clean_order.append(sid)
            patch["deck_order_ids"] = clean_order
        if "sidebarCollapsed" in data:
            patch["sidebar_collapsed"] = self.deck_service._coerce_bool(
                data["sidebarCollapsed"], False
            )
        if "compatMode" in data:
            compat_val = self.deck_service._coerce_bool(data["compatMode"], False)
            patch["compat_mode"] = compat_val
            patch["card_render_mode"] = "native" if compat_val else "minimal"
            patch["render_mode_v2_migrated"] = True
        if "sandboxNoteTypeIds" in data and isinstance(data["sandboxNoteTypeIds"], list):
            patch["sandbox_notetype_ids"] = [str(x) for x in data["sandboxNoteTypeIds"] if str(x).strip()]
        if "showShortcutHints" in data:
            patch["show_shortcut_hints"] = bool(data["showShortcutHints"])
        if "showIllustrations" in data:
            patch["show_illustrations"] = self.deck_service._coerce_bool(
                data["showIllustrations"], True
            )
        if "continuousCardCreation" in data:
            patch["continuous_card_creation"] = self.deck_service._coerce_bool(
                data["continuousCardCreation"], False
            )
        if "analyticsEnabled" in data:
            patch["analytics_enabled"] = bool(data["analyticsEnabled"])
        if "answerButtonMode" in data:
            mode = str(data["answerButtonMode"] or "binary").strip()
            patch["answer_button_mode"] = mode if mode in ("binary", "four") else "binary"
        if "autoPlayFrontAudio" in data:
            patch["auto_play_front_audio"] = self.deck_service._coerce_bool(
                data["autoPlayFrontAudio"], False
            )
        if "autoPlayBackAudio" in data:
            patch["auto_play_back_audio"] = self.deck_service._coerce_bool(
                data["autoPlayBackAudio"], True
            )
        if "reviewStageWidth" in data:
            width_mode = str(data["reviewStageWidth"] or "auto").strip()
            patch["review_stage_width"] = (
                width_mode if width_mode in ("standard", "auto", "wide", "full") else "auto"
            )
        if "reviewContentScale" in data:
            try:
                scale_val = int(data["reviewContentScale"])
            except (TypeError, ValueError):
                scale_val = 100
            patch["review_content_scale"] = (
                scale_val if scale_val in (70, 80, 90, 100, 115, 130, 150) else 100
            )
        has_typography_update = False
        if "reviewFontFamily" in data:
            ff_val = str(data["reviewFontFamily"] or "default").strip().lower()
            patch["review_font_family"] = (
                ff_val if ff_val in self.deck_service.VALID_FONT_FAMILIES else "default"
            )
            has_typography_update = True
        if "reviewLineHeight" in data:
            lh_val = str(data["reviewLineHeight"] or "normal").strip().lower()
            patch["review_line_height"] = (
                lh_val if lh_val in self.deck_service.VALID_LINE_HEIGHTS else "normal"
            )
            has_typography_update = True
        if "reviewTextAlign" in data:
            ta_val = str(data["reviewTextAlign"] or "auto").strip().lower()
            patch["review_text_align"] = (
                ta_val if ta_val in self.deck_service.VALID_TEXT_ALIGNS else "auto"
            )
            has_typography_update = True
        if "cardPaperStyle" in data:
            ps_val = str(data["cardPaperStyle"] or "note").strip().lower()
            patch["review_card_paper_style"] = (
                ps_val if ps_val in self.deck_service.VALID_CARD_PAPER_STYLES else "note"
            )
        if has_typography_update:
            patch["review_typography_updated_at"] = int(time.time() * 1000)
        if "reviewDockPosition" in data:
            dock_pos = str(data["reviewDockPosition"] or "bottom").strip().lower()
            patch["review_dock_position"] = "side" if dock_pos == "side" else "bottom"
        if "reviewSwipeGestures" in data:
            raw_swipe = data["reviewSwipeGestures"]
            if raw_swipe is None:
                patch["review_swipe_gestures"] = "auto"
            elif isinstance(raw_swipe, str) and raw_swipe.strip().lower() in ("", "auto"):
                patch["review_swipe_gestures"] = "auto"
            else:
                patch["review_swipe_gestures"] = self.deck_service._coerce_bool(
                    raw_swipe, sys.platform.lower() == "darwin"
                )
        if "reviewSwipeLeftAction" in data:
            patch["review_swipe_left_action"] = self.deck_service._normalize_review_swipe_action(
                data["reviewSwipeLeftAction"], "again"
            )
        if "reviewSwipeRightAction" in data:
            patch["review_swipe_right_action"] = self.deck_service._normalize_review_swipe_action(
                data["reviewSwipeRightAction"], "good"
            )
        if "showDashboardTips" in data:
            show_tips = self.deck_service._coerce_bool(data["showDashboardTips"], True)
            patch["show_dashboard_tips"] = show_tips
            patch["dashboard_tips_dismissed"] = not show_tips
            if show_tips and "tipsHiddenOn" not in data:
                patch["dashboard_tips_hidden_on"] = ""
        if "tipsHiddenOn" in data:
            hidden_on = str(data["tipsHiddenOn"] or "").strip()
            if hidden_on:
                try:
                    datetime.date.fromisoformat(hidden_on)
                except ValueError:
                    hidden_on = ""
            patch["dashboard_tips_hidden_on"] = hidden_on
        if "zenSoundEnabled" in data:
            patch["zen_sound_enabled"] = self.deck_service._coerce_bool(
                data["zenSoundEnabled"], True
            )
        if "mcqShuffleOptions" in data:
            patch["mcq_shuffle_options"] = self.deck_service._coerce_bool(
                data["mcqShuffleOptions"], True
            )
        if "reviewFeedbackSound" in data:
            patch["review_feedback_sound"] = self.deck_service._coerce_bool(
                data["reviewFeedbackSound"], False
            )
        if "cardAudioVolume" in data:
            try:
                card_vol = int(round(float(data["cardAudioVolume"])))
            except (TypeError, ValueError):
                card_vol = 100
            clamped_card_vol = max(0, min(100, card_vol))
            patch["card_audio_volume"] = clamped_card_vol
            self.review_service.apply_native_audio_volume(clamped_card_vol)
        if "reviewFeedbackSoundVolume" in data:
            try:
                fb_vol = int(round(float(data["reviewFeedbackSoundVolume"])))
            except (TypeError, ValueError):
                fb_vol = 60
            patch["review_feedback_sound_volume"] = max(0, min(100, fb_vol))
        if "showReviewRatingToast" in data:
            patch["show_review_rating_toast"] = self.deck_service._coerce_bool(
                data["showReviewRatingToast"], True
            )
        if "showReviewMilestones" in data:
            patch["show_review_milestones"] = self.deck_service._coerce_bool(
                data["showReviewMilestones"], True
            )
        if "zenSfxVolume" in data:
            try:
                sfx_val = float(data["zenSfxVolume"])
            except (TypeError, ValueError):
                sfx_val = 0.5
            patch["zen_sfx_volume"] = round(max(0.0, min(1.0, sfx_val)), 2)
        if "zenAmbienceVolume" in data:
            try:
                amb_val = float(data["zenAmbienceVolume"])
            except (TypeError, ValueError):
                amb_val = 0.5
            patch["zen_ambience_volume"] = round(max(0.0, min(1.0, amb_val)), 2)
        if "zenAmbience" in data:
            scene_val = str(data["zenAmbience"] or "silent").strip().lower()
            patch["zen_ambience"] = (
                scene_val if scene_val in ("silent", "rain", "wind", "warmth") else "silent"
            )
        if "supportPrompt" in data:
            norm = self.deck_service._normalize_support_prompt(
                {"support_prompt": data["supportPrompt"] if isinstance(data["supportPrompt"], dict) else {}}
            )
            saved_support_prompt: Dict[str, Any] = {
                "status": norm["status"],
                "prompt_count": norm["promptCount"],
                "last_prompted_at": norm["lastPromptedAt"],
                "last_version": norm["lastVersion"],
            }
            if norm.get("activeDays", 0) > 0:
                saved_support_prompt["active_days"] = norm["activeDays"]
            if norm.get("lastActiveDate"):
                saved_support_prompt["last_active_date"] = norm["lastActiveDate"]
            if norm.get("coreActionCount", 0) > 0:
                saved_support_prompt["core_action_count"] = norm["coreActionCount"]
            patch["support_prompt"] = saved_support_prompt
            cur_cfg = self._get_config()
            if isinstance(cur_cfg, dict):
                cur_cfg.pop("support_prompt_status", None)
        if "lastSeenWhatsNewId" in data:
            patch["last_seen_whats_new_id"] = str(data["lastSeenWhatsNewId"] or "").strip()[:64]
        if "onboardingCompletedId" in data:
            patch["onboarding_completed_id"] = str(data["onboardingCompletedId"] or "").strip()[:64]
        if "quickGuideSeen" in data:
            patch["quick_guide_seen"] = self.deck_service._coerce_bool(
                data["quickGuideSeen"], False
            )
        if "studyGoalHintSeen" in data:
            patch["study_goal_hint_seen"] = self.deck_service._coerce_bool(
                data["studyGoalHintSeen"], False
            )

        has_avatar_update = "customAvatar" in data
        prev_avatar: Any = None
        profile_key: Optional[str] = None
        newly_written_path: Optional[Path] = None
        if has_avatar_update:
            prev_cfg = self._get_config() or {}
            prev_avatar = prev_cfg.get("custom_avatar")
            profile_key = resolve_profile_key(self._get_mw())
            next_avatar_meta, newly_written_path = prepare_custom_avatar_storage(
                data["customAvatar"],
                profile_key=profile_key,
                avatars_dir=self._avatars_dir,
            )
            patch["custom_avatar"] = next_avatar_meta

        try:
            saved = self._write_config(patch)
        except Exception:
            if newly_written_path is not None:
                try:
                    if newly_written_path.exists():
                        newly_written_path.unlink()
                except OSError:
                    pass
            raise

        if has_avatar_update:
            cleanup_profile_avatar_files(
                self._avatars_dir,
                profile_key,
                old_meta=prev_avatar,
                keep_filename=newly_written_path.name if newly_written_path else None,
            )

        review_stage_width, review_content_scale = self.deck_service._normalize_review_display_prefs(saved)
        col = None if self._is_collection_busy_in_background() else self._get_col()
        if has_typography_update:
            eff_ff, eff_lh, eff_ta = self.deck_service._normalize_review_typography_prefs(saved, col=None)
            self.deck_service.write_typography_to_col_config(
                col,
                eff_ff,
                eff_lh,
                eff_ta,
                int(saved.get("review_typography_updated_at") or int(time.time() * 1000)),
            )
        review_font_family, review_line_height, review_text_align = (
            self.deck_service._normalize_review_typography_prefs(saved, col=col)
        )
        auto_play_front_audio, auto_play_back_audio = self.deck_service._normalize_review_audio_prefs(saved)
        zen_sound_enabled, zen_sfx_volume, zen_ambience_volume, zen_ambience = (
            self.deck_service._normalize_zen_audio_prefs(saved)
        )
        return {
            "saved": True,
            "preferences": {
                "theme": self.deck_service._normalize_theme_mode(saved.get("theme")),
                "accentColor": saved.get("accent_color", "indigo"),
                "language": saved.get("language", "auto"),
                "resolvedLanguage": self.deck_service._resolve_language(saved.get("language")),
                "customNickname": saved.get("custom_nickname", ""),
                "customAvatar": self._resolve_custom_avatar(saved),
                "collapsedDeckIds": saved.get("collapsed_deck_ids", []),
                "deckOrderIds": saved.get("deck_order_ids", []),
                "sidebarCollapsed": self.deck_service._coerce_bool(saved.get("sidebar_collapsed"), False),
                "compatMode": self.deck_service._resolve_compat_mode(saved),
                "sandboxNoteTypeIds": [str(x) for x in (saved.get("sandbox_notetype_ids") or [])],
                "showShortcutHints": bool(saved.get("show_shortcut_hints", False)),
                "showIllustrations": self.deck_service._resolve_show_illustrations(saved),
                "continuousCardCreation": bool(saved.get("continuous_card_creation", False)),
                "showDashboardTips": self.deck_service._resolve_show_dashboard_tips(saved),
                "tipsHiddenOn": self._tips_hidden_on(saved),
                "analyticsEnabled": bool(saved.get("analytics_enabled", True)),
                "answerButtonMode": str(saved.get("answer_button_mode") or "binary"),
                "autoPlayFrontAudio": auto_play_front_audio,
                "autoPlayBackAudio": auto_play_back_audio,
                "cardAudioVolume": self.deck_service._normalize_audio_volume_prefs(saved)[0],
                "reviewStageWidth": review_stage_width,
                "reviewContentScale": review_content_scale,
                "reviewFontFamily": review_font_family,
                "reviewLineHeight": review_line_height,
                "reviewTextAlign": review_text_align,
                "cardPaperStyle": self.deck_service._normalize_card_paper_style(saved),
                "reviewDockPosition": self.deck_service._normalize_review_dock_position(saved),
                "reviewSwipeGestures": self.deck_service._resolve_review_swipe_gestures(saved),
                "reviewSwipeLeftAction": self.deck_service._normalize_review_swipe_actions(saved)[0],
                "reviewSwipeRightAction": self.deck_service._normalize_review_swipe_actions(saved)[1],
                "mcqShuffleOptions": self.deck_service._normalize_mcq_prefs(saved)[0],
                "reviewFeedbackSound": self.deck_service._normalize_mcq_prefs(saved)[1],
                "reviewFeedbackSoundVolume": self.deck_service._normalize_audio_volume_prefs(saved)[1],
                "showReviewRatingToast": self.deck_service._coerce_bool(
                    saved.get("show_review_rating_toast", True), True
                ),
                "showReviewMilestones": self.deck_service._coerce_bool(
                    saved.get("show_review_milestones", True), True
                ),
                "zenSoundEnabled": zen_sound_enabled,
                "zenSfxVolume": zen_sfx_volume,
                "zenAmbienceVolume": zen_ambience_volume,
                "zenAmbience": zen_ambience,
                "supportPrompt": self.deck_service._normalize_support_prompt(saved),
                "lastSeenWhatsNewId": self.deck_service._normalize_whats_new_id(saved),
                "onboardingCompletedId": self.deck_service._normalize_onboarding_id(saved),
                "quickGuideSeen": self.deck_service._coerce_bool(
                    saved.get("quick_guide_seen", False), False
                ),
                "studyGoalHintSeen": self.deck_service._resolve_study_goal_hint_seen(saved),
            },
        }

    def action_pick_avatar_image(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Opens a native Qt file picker for raster avatar images (never SVG)."""
        data = data or {}
        lang = self.deck_service._resolve_language(data.get("language"))
        try:
            import aqt.qt as qt_mod
        except Exception:
            return {"picked": False, "unsupported": True}

        qfile_dialog = getattr(qt_mod, "QFileDialog", None)
        if qfile_dialog is None or not callable(getattr(qfile_dialog, "getOpenFileName", None)):
            return {"picked": False, "unsupported": True}

        qapp_cls = getattr(qt_mod, "QApplication", None)
        if qapp_cls is not None and callable(getattr(qapp_cls, "instance", None)):
            try:
                if qapp_cls.instance() is None:
                    return {"picked": False, "unsupported": True}
            except Exception:
                return {"picked": False, "unsupported": True}

        parent = None
        try:
            parent = self._get_mw()
        except Exception:
            parent = None

        caption = _avatar_picker_caption(lang)
        file_filter = "Images (*.png *.jpg *.jpeg *.webp *.gif *.bmp)"
        try:
            dialog_res = qfile_dialog.getOpenFileName(parent, caption, "", file_filter)
        except Exception as exc:
            return {"picked": False, "error": str(exc)}

        if isinstance(dialog_res, (tuple, list)):
            selected = str(dialog_res[0] or "").strip() if dialog_res else ""
        else:
            selected = str(dialog_res or "").strip()

        if not selected:
            return {"picked": False, "canceled": True}

        path = Path(selected)
        ext = path.suffix.lower()
        if ext in (".svg", ".svgz"):
            return {
                "picked": False,
                "error": "SVG images are not supported",
                "errorCode": "invalid_type",
            }
        if ext not in (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"):
            return {
                "picked": False,
                "error": "Unsupported image format",
                "errorCode": "invalid_type",
            }

        try:
            if not path.is_file():
                return {
                    "picked": False,
                    "error": "Selected file does not exist",
                    "errorCode": "read_failed",
                }
            file_size = path.stat().st_size
            if file_size <= 0:
                return {
                    "picked": False,
                    "error": "Selected image file is empty",
                    "errorCode": "decode_failed",
                }
            if file_size > MAX_AVATAR_PICK_BYTES:
                return {
                    "picked": False,
                    "error": f"Selected image exceeds {MAX_AVATAR_PICK_BYTES // (1024 * 1024)} MB limit",
                    "errorCode": "too_large",
                }
            raw_bytes = path.read_bytes()
        except OSError as exc:
            return {"picked": False, "error": str(exc), "errorCode": "read_failed"}

        if not raw_bytes:
            return {
                "picked": False,
                "error": "Selected image file is empty",
                "errorCode": "decode_failed",
            }
        if len(raw_bytes) > MAX_AVATAR_PICK_BYTES:
            return {
                "picked": False,
                "error": f"Selected image exceeds {MAX_AVATAR_PICK_BYTES // (1024 * 1024)} MB limit",
                "errorCode": "too_large",
            }
        if looks_like_svg_bytes(raw_bytes):
            return {
                "picked": False,
                "error": "SVG images are not supported",
                "errorCode": "invalid_type",
            }

        detected_mime = detect_image_mime_from_bytes(raw_bytes, allow_bmp=True)
        out_mime, out_bytes = _maybe_scale_avatar_with_qt(qt_mod, raw_bytes, detected_mime)
        if not out_mime or out_mime not in ALLOWED_AVATAR_MIME_TO_EXT:
            return {
                "picked": False,
                "error": "Invalid raster image header" if detected_mime is None else "Unsupported image format",
                "errorCode": "invalid_type",
            }

        b64 = base64.b64encode(out_bytes).decode("ascii")
        return {
            "picked": True,
            "dataUrl": f"data:{out_mime};base64,{b64}",
        }

    def action_save_share_card_png(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Opens a native OS Save-As dialog and writes the rendered PNG achievement card."""
        data = data or {}
        lang = self.deck_service._resolve_language(data.get("language"))
        raw_data_url = str(data.get("dataUrl") or "").strip()
        raw_filename = str(data.get("filename") or "anki-studio-achievement.png").strip()
        safe_name = Path(raw_filename).name or "anki-studio-achievement.png"
        if not safe_name.lower().endswith(".png"):
            safe_name = f"{safe_name}.png"

        if not raw_data_url.startswith("data:image/png;base64,"):
            return {"saved": False, "error": "Invalid PNG dataUrl"}

        b64_payload = raw_data_url.split(",", 1)[1]
        if len(b64_payload) > MAX_SHARE_CARD_B64_CHARS:
            return {"saved": False, "error": "Image too large"}

        try:
            png_bytes = base64.b64decode(b64_payload, validate=True)
        except Exception as exc:
            return {"saved": False, "error": str(exc)}

        if len(png_bytes) > MAX_SHARE_CARD_PNG_BYTES:
            return {"saved": False, "error": "Image too large"}

        if len(png_bytes) < 8 or png_bytes[:8] != b"\x89PNG\r\n\x1a\n":
            return {"saved": False, "error": "Invalid PNG header"}

        try:
            import aqt.qt as qt_mod
        except Exception:
            return {"saved": False, "unsupported": True}

        qfile_dialog = getattr(qt_mod, "QFileDialog", None)
        if qfile_dialog is None or not callable(getattr(qfile_dialog, "getSaveFileName", None)):
            return {"saved": False, "unsupported": True}

        qapp_cls = getattr(qt_mod, "QApplication", None)
        if qapp_cls is not None and callable(getattr(qapp_cls, "instance", None)):
            try:
                if qapp_cls.instance() is None:
                    return {"saved": False, "unsupported": True}
            except Exception:
                return {"saved": False, "unsupported": True}

        parent = None
        try:
            parent = self._get_mw()
        except Exception:
            parent = None

        default_dir = Path.home() / "Desktop"
        if not default_dir.is_dir():
            default_dir = Path.home() / "Downloads"
        if not default_dir.is_dir():
            default_dir = Path.home()
        default_path = str(default_dir / safe_name)

        caption = (
            "保存成就分享图片"
            if lang == "zh-CN"
            else "儲存成就分享圖片"
            if lang == "zh-TW"
            else "Save Achievement Image"
        )
        try:
            dialog_res = qfile_dialog.getSaveFileName(
                parent, caption, default_path, "PNG Images (*.png)"
            )
        except Exception as exc:
            return {"saved": False, "error": str(exc)}

        if isinstance(dialog_res, (tuple, list)):
            selected = str(dialog_res[0] or "").strip() if dialog_res else ""
        else:
            selected = str(dialog_res or "").strip()

        if not selected:
            return {"saved": False, "canceled": True}

        out_path = (
            Path(selected) if selected.lower().endswith(".png") else Path(f"{selected}.png")
        )

        try:
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(png_bytes)
            return {"saved": True, "path": str(out_path)}
        except OSError as exc:
            return {"saved": False, "error": str(exc)}

    def action_ensure_mcq_notetypes(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Idempotently registers Anki Studio Single Choice & Multiple Choice note types."""
        return self.edit_service.ensure_mcq_notetypes(data)

    def action_export_ai_card_skill(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Opens a native Save-As dialog and exports the portable AI batch card-maker Skill (.zip)."""
        data = data or {}
        lang = self.deck_service._resolve_language(data.get("language"))
        raw_filename = str(data.get("filename") or "anki-studio-card-maker.zip").strip()
        safe_name = Path(raw_filename).name or "anki-studio-card-maker.zip"
        if not safe_name.lower().endswith(".zip"):
            safe_name = f"{safe_name}.zip"

        zip_bytes = build_ai_skill_zip_bytes()

        try:
            import aqt.qt as qt_mod
        except Exception:
            return {"saved": False, "unsupported": True}

        qfile_dialog = getattr(qt_mod, "QFileDialog", None)
        if qfile_dialog is None or not callable(getattr(qfile_dialog, "getSaveFileName", None)):
            return {"saved": False, "unsupported": True}

        qapp_cls = getattr(qt_mod, "QApplication", None)
        if qapp_cls is not None and callable(getattr(qapp_cls, "instance", None)):
            try:
                if qapp_cls.instance() is None:
                    return {"saved": False, "unsupported": True}
            except Exception:
                return {"saved": False, "unsupported": True}

        parent = None
        try:
            parent = self._get_mw()
        except Exception:
            parent = None

        default_dir = Path.home() / "Downloads"
        if not default_dir.is_dir():
            default_dir = Path.home() / "Desktop"
        if not default_dir.is_dir():
            default_dir = Path.home()
        default_path = str(default_dir / safe_name)

        caption = (
            "导出 Anki Studio AI 批量制卡 Skill 包"
            if lang == "zh-CN"
            else "匯出 Anki Studio AI 批次製卡 Skill 包"
            if lang == "zh-TW"
            else "Export Anki Studio AI Card-Maker Skill (.zip)"
        )
        try:
            dialog_res = qfile_dialog.getSaveFileName(
                parent, caption, default_path, "ZIP Archives (*.zip)"
            )
        except Exception as exc:
            return {"saved": False, "error": str(exc)}

        if isinstance(dialog_res, (tuple, list)):
            selected = str(dialog_res[0] or "").strip() if dialog_res else ""
        else:
            selected = str(dialog_res or "").strip()

        if not selected:
            return {"saved": False, "canceled": True}

        out_path = (
            Path(selected) if selected.lower().endswith(".zip") else Path(f"{selected}.zip")
        )
        try:
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(zip_bytes)
            return {"saved": True, "path": str(out_path)}
        except OSError as exc:
            return {"saved": False, "error": str(exc)}

    def action_copy_image_to_clipboard(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Copies a PNG dataUrl directly to the native OS clipboard via Qt."""
        data = data or {}
        raw_data_url = str(data.get("dataUrl") or "").strip()
        if not raw_data_url.startswith("data:image/png;base64,"):
            return {"copied": False, "error": "Invalid PNG dataUrl"}
        b64_payload = raw_data_url.split(",", 1)[1]
        if len(b64_payload) > MAX_SHARE_CARD_B64_CHARS:
            return {"copied": False, "error": "Image too large"}
        try:
            png_bytes = base64.b64decode(b64_payload, validate=True)
            if len(png_bytes) > MAX_SHARE_CARD_PNG_BYTES:
                return {"copied": False, "error": "Image too large"}
            if len(png_bytes) < 8 or png_bytes[:8] != b"\x89PNG\r\n\x1a\n":
                return {"copied": False, "error": "Invalid PNG header"}

            from aqt.qt import QGuiApplication, QImage

            if callable(getattr(QGuiApplication, "instance", None)):
                if QGuiApplication.instance() is None:
                    return {"copied": False, "unsupported": True}

            img = QImage.fromData(png_bytes, "PNG")
            if img is None or img.isNull():
                return {"copied": False, "error": "Failed to decode PNG"}
            clip = QGuiApplication.clipboard()
            if clip is not None:
                clip.setImage(img)
                return {"copied": True}
        except Exception as exc:
            return {"copied": False, "error": str(exc)}
        return {"copied": False}

    @staticmethod
    def _tips_hidden_on(cfg: Dict[str, Any]) -> str:
        """首页小贴士的「今天不再显示」日期（YYYY-MM-DD）；永久关闭由 `show_dashboard_tips` 独立控制。"""
        return str((cfg or {}).get("dashboard_tips_hidden_on") or "").strip()

    def action_toggle_notetype_sandbox(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Toggles per-NoteType Track B Sandbox Compatibility Mode and persists in config."""
        notetype_id = str((data or {}).get("notetypeId", "") or "").strip()
        if not notetype_id:
            return {"saved": False, "sandboxNoteTypeIds": []}
        cfg = self._get_config()
        current_ids = [str(x) for x in (cfg.get("sandbox_notetype_ids") or []) if str(x).strip()]
        enabled_override = (data or {}).get("enabled")
        if isinstance(enabled_override, bool):
            should_enable = enabled_override
        else:
            should_enable = notetype_id not in current_ids

        if should_enable and notetype_id not in current_ids:
            current_ids.append(notetype_id)
        elif not should_enable and notetype_id in current_ids:
            current_ids = [x for x in current_ids if x != notetype_id]

        saved = self._write_config({"sandbox_notetype_ids": current_ids})
        final_ids = [str(x) for x in (saved.get("sandbox_notetype_ids") or current_ids)]
        return {
            "saved": True,
            "notetypeId": notetype_id,
            "enabled": notetype_id in final_ids,
            "sandboxNoteTypeIds": final_ids,
        }

    # ---- Review, Audio & FSRS Actions ----

    def action_start_review(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.start_review_session(data)

    def action_get_review_queue(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.get_review_queue(data)

    def action_preview_custom_study(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.preview_custom_study(data)

    def action_start_custom_study(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.start_custom_study(data)

    def action_answer_card(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.answer_card(data)

    def action_play_audio(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.play_audio(data)

    def action_stop_audio(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.stop_audio(data)

    def action_get_katex_font_css(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.get_katex_font_css(data)

    def action_get_sandbox_font_data(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.get_sandbox_font_data(data)

    def action_compare_typed_answer(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.compare_typed_answer(data)

    def action_read_sandbox_media(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.read_sandbox_media(data)

    def action_get_card_preview(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.get_card_preview(data)

    def action_render_editor_preview(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.edit_service.render_editor_preview(data, mw=self._get_mw())

    def action_get_card_debug_info(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Collects raw note/model/template/render diagnostics for a single card."""
        import platform as py_platform

        result = self.review_service.get_card_debug_info(data)
        cfg = self._get_config() or {}
        sandbox_ids = [str(x) for x in (cfg.get("sandbox_notetype_ids") or []) if str(x).strip()]
        review_stage_width, review_content_scale = self.deck_service._normalize_review_display_prefs(cfg)
        review_font_family, review_line_height, review_text_align = (
            self.deck_service._normalize_review_typography_prefs(
                cfg, col=None if self._is_collection_busy_in_background() else self._get_col()
            )
        )
        review_dock_position = self.deck_service._normalize_review_dock_position(cfg)
        auto_play_front_audio, auto_play_back_audio = self.deck_service._normalize_review_audio_prefs(cfg)

        qt_version = "unknown"
        try:
            from aqt.qt import QT_VERSION_STR

            qt_version = str(QT_VERSION_STR or "unknown")
        except Exception:
            pass

        patch_health: Dict[str, Any] = {}
        try:
            raw_health = self._get_health()
            if isinstance(raw_health, dict):
                patch_health = {
                    "state": raw_health.get("state"),
                    "warnings": raw_health.get("warnings", []),
                }
        except Exception:
            pass

        nt_id = str((result.get("noteTypeInfo") or {}).get("id") or "")
        result["runtime"] = {
            "envInfo": self.deck_service._resolve_platform_and_version(),
            "pythonVersion": py_platform.python_version(),
            "osDetail": py_platform.platform(),
            "qtVersion": qt_version,
            "patchHealth": patch_health,
            "configSnapshot": {
                "theme": self.deck_service._normalize_theme_mode(cfg.get("theme")),
                "accentColor": cfg.get("accent_color", "indigo"),
                "resolvedLanguage": self.deck_service._resolve_language(cfg.get("language")),
                "answerButtonMode": str(cfg.get("answer_button_mode") or "binary"),
                "showReviewRatingToast": self.deck_service._coerce_bool(
                    cfg.get("show_review_rating_toast", True), True
                ),
                "showReviewMilestones": self.deck_service._coerce_bool(
                    cfg.get("show_review_milestones", True), True
                ),
                "autoPlayFrontAudio": auto_play_front_audio,
                "autoPlayBackAudio": auto_play_back_audio,
                "cardAudioVolume": self.deck_service._normalize_audio_volume_prefs(cfg)[0],
                "reviewFeedbackSoundVolume": self.deck_service._normalize_audio_volume_prefs(cfg)[1],
                "reviewStageWidth": review_stage_width,
                "reviewContentScale": review_content_scale,
                "reviewFontFamily": review_font_family,
                "reviewLineHeight": review_line_height,
                "reviewTextAlign": review_text_align,
                "reviewDockPosition": review_dock_position,
                "reviewSwipeGestures": self.deck_service._resolve_review_swipe_gestures(cfg),
                "reviewSwipeLeftAction": self.deck_service._normalize_review_swipe_actions(cfg)[0],
                "reviewSwipeRightAction": self.deck_service._normalize_review_swipe_actions(cfg)[1],
                "compatMode": self.deck_service._resolve_compat_mode(cfg),
                "sandboxNoteTypeIds": sandbox_ids,
                "showIllustrations": self.deck_service._resolve_show_illustrations(cfg),
                "compatEnabledForCardNoteType": bool(
                    self.deck_service._resolve_compat_mode(cfg) or (nt_id and nt_id in sandbox_ids)
                ),
            },
        }
        return result

    # ---- Anonymous Usage Analytics ----

    def action_analytics_start(self, data: Dict[str, Any]) -> Dict[str, Any]:
        try:
            self.analytics_service.set_client_locale(str((data or {}).get("locale") or ""))
            return self.analytics_service.start()
        except Exception:
            return {"started": False}

    def action_analytics_track(self, data: Dict[str, Any]) -> Dict[str, Any]:
        try:
            event = str((data or {}).get("event") or "")
            if event == "review_session":
                return {"tracked": self.analytics_service.track_review_session(int(data.get("cards") or 0))}
            if event == "feature_use":
                return {"tracked": self.analytics_service.track_feature(str(data.get("feature") or ""))}
            return {"tracked": False}
        except Exception:
            return {"tracked": False}

    def action_undo(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.review_service.undo_last_action(data)

    # ---- Inline Edit, Media Paste & Quick Add Actions ----

    def action_get_note_types(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.edit_service.get_note_types(data)

    def action_check_duplicate(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.edit_service.check_duplicate_note(data)

    def action_update_card_inline(self, data: Dict[str, Any]) -> Dict[str, Any]:
        res = self.edit_service.update_card_inline(data)
        if not isinstance(res, dict) or not res.get("saved"):
            return res

        if res.get("convertedToCloze"):
            prev_mid = str(res.get("previousNotetypeId") or "").strip()
            new_mid = str(res.get("notetypeId") or "").strip()
            if prev_mid and new_mid and prev_mid != new_mid:
                try:
                    cfg = self._get_config() or {}
                    existing_ids = [
                        str(x).strip()
                        for x in (cfg.get("sandbox_notetype_ids") or [])
                        if str(x).strip()
                    ]
                    if prev_mid in existing_ids and new_mid not in existing_ids:
                        existing_ids.append(new_mid)
                        updated_cfg = self._write_config(
                            {"sandbox_notetype_ids": existing_ids}
                        )
                        res["sandboxNoteTypeIds"] = updated_cfg.get(
                            "sandbox_notetype_ids", existing_ids
                        )
                except Exception:
                    pass

        refresh_payload = self.build_card_refresh_payload(
            card_id=res.get("cardId"),
            note_id=res.get("noteId"),
            queued_sibling_card_ids=data.get("queuedSiblingCardIds"),
            lang=data.get("lang"),
        )
        for key in ("reviewCard", "siblingReviewCards", "libraryCard", "cardStyles", "cardFrontStyles"):
            if key in refresh_payload:
                res[key] = refresh_payload[key]

        return res

    def build_card_refresh_payload(
        self,
        card_id: Any,
        note_id: Any = None,
        queued_sibling_card_ids: Any = None,
        lang: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Serializes authoritative review/library/style updates for a single card (and queued siblings)."""
        out: Dict[str, Any] = {}
        cid_raw = str(card_id or "").strip()
        nid_raw = str(note_id or "").strip()
        if cid_raw.isdigit():
            out["cardId"] = cid_raw
        if nid_raw.isdigit():
            out["noteId"] = nid_raw

        try:
            col = self._get_col()
            if col is None:
                return out
            cid = int(cid_raw) if cid_raw.isdigit() else 0
            target_nid = int(nid_raw) if nid_raw.isdigit() else 0
            if cid <= 0 and target_nid > 0:
                try:
                    note = col.get_note(target_nid)
                    cids = note.card_ids() if hasattr(note, "card_ids") else []
                    if cids:
                        cid = int(cids[0])
                        out["cardId"] = str(cid)
                except Exception:
                    pass
            if cid <= 0:
                return out

            cfg = self._get_config() or {}
            resolved_lang = self.deck_service._resolve_language(
                lang or cfg.get("language") or "zh-CN"
            )
            pruned_ids: List[str] = []
            review_card = self.review_service._serialize_review_card(
                col, cid, lang=resolved_lang
            )
            if review_card:
                out["reviewCard"] = review_card
            else:
                try:
                    missing_base = col.get_card(cid) is None
                except Exception:
                    missing_base = True
                if missing_base:
                    pruned_ids.append(str(cid))

            if isinstance(queued_sibling_card_ids, list) and queued_sibling_card_ids:
                if target_nid <= 0:
                    try:
                        base_card = col.get_card(cid)
                        target_nid = int(getattr(base_card, "nid", 0) or 0)
                    except Exception:
                        target_nid = 0
                sibling_review_cards: Dict[str, Any] = {}
                seen_sibs = {cid}
                for raw_scid in queued_sibling_card_ids:
                    s_str = str(raw_scid or "").strip()
                    if not s_str.isdigit():
                        continue
                    scid = int(s_str)
                    if scid in seen_sibs:
                        continue
                    seen_sibs.add(scid)
                    if len(sibling_review_cards) >= 50:
                        break
                    try:
                        s_card = col.get_card(scid)
                        if s_card is None or (target_nid and int(getattr(s_card, "nid", 0) or 0) != target_nid):
                            pruned_ids.append(str(scid))
                            continue
                        sib_serialized = self.review_service._serialize_review_card(
                            col, scid, lang=resolved_lang
                        )
                        if sib_serialized:
                            sibling_review_cards[str(scid)] = sib_serialized
                        else:
                            pruned_ids.append(str(scid))
                    except Exception:
                        pruned_ids.append(str(scid))
                        continue
                if sibling_review_cards:
                    out["siblingReviewCards"] = sibling_review_cards
            if pruned_ids:
                out["prunedCardIds"] = pruned_ids

            media_dir = self.review_service._get_media_dir(col)
            style_sink: Dict[str, str] = {}
            front_style_sink: Dict[str, str] = {}
            library_card = self.search_service._serialize_library_card(
                col,
                cid,
                media_dir=media_dir,
                lang=resolved_lang,
                style_sink=style_sink,
                front_style_sink=front_style_sink,
            )
            if library_card:
                out["libraryCard"] = library_card
            if style_sink:
                out["cardStyles"] = style_sink
            if front_style_sink:
                out["cardFrontStyles"] = front_style_sink
        except Exception:
            pass
        return out

    def action_save_pasted_image(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.edit_service.save_pasted_image(data)

    def action_quick_add(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.edit_service.quick_add_card(data)

    def action_toggle_suspend(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.edit_service.toggle_suspend_card(data)

    def action_toggle_bury(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.edit_service.toggle_bury_card(data)

    def action_forget_cards(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.edit_service.forget_cards(data)

    def action_set_card_flag(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.edit_service.set_card_flag(data)

    def action_delete_cards(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.edit_service.delete_cards(data)

    # ---- Search & Faceted Library Actions ----

    def action_search_cards(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.search_service.search_cards(data)

    def action_select_filtered_card_ids(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.search_service.select_filtered_card_ids(data)

    def action_batch_action(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.search_service.batch_action(data)

    # ---- Native Host Escape & Cloud Sync Actions (#14 & Part 3 #5) ----

    def action_toggle_native_ui(self, data: Dict[str, Any]) -> Dict[str, Any]:
        if self._toggle_native:
            self._toggle_native()
        return {"switched": True}

    def action_open_native_editor(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Opens Anki's native single-card Editor dialog non-intrusively without leaving Anki Studio."""
        if not callable(self._open_native_editor):
            return {"opened": False, "error": "Native editor unavailable"}
        return self._open_native_editor(data or {})

    def action_open_native_dialog(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Opens a single-point native Anki dialog (browser / deck_options / stats / add / preferences / addons / notetypes)."""
        payload = data if isinstance(data, dict) else {}
        if callable(self._open_native_dialog):
            return self._open_native_dialog(payload)
        from .native_dialogs import open_native_dialog as _open_native_dialog

        return _open_native_dialog(
            self._get_mw(),
            str(payload.get("target") or "").strip().lower(),
            data=payload,
            search_service=self.search_service,
        )

    def action_sync(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Invokes Anki's native AnkiWeb cloud sync (`mw.on_sync_button_clicked` / `mw.onSync`)."""
        mw = self._get_mw()
        triggered_native = False
        requires_login = False
        media_sync_in_progress = False
        if mw is not None:
            try:
                pm = getattr(mw, "pm", None)
                sync_auth_fn = getattr(pm, "sync_auth", None) if pm is not None else None
                if callable(sync_auth_fn):
                    try:
                        if not sync_auth_fn():
                            requires_login = True
                    except Exception:
                        pass

                media_syncer = getattr(mw, "media_syncer", None)
                is_media_syncing = getattr(media_syncer, "is_syncing", None) if media_syncer is not None else None
                if callable(is_media_syncing):
                    try:
                        if is_media_syncing() is True:
                            media_sync_in_progress = True
                    except Exception:
                        pass

                if not media_sync_in_progress:
                    sync_fn = None
                    if hasattr(mw, "on_sync_button_clicked"):
                        sync_fn = mw.on_sync_button_clicked
                    elif hasattr(mw, "onSync"):
                        sync_fn = mw.onSync
                    elif hasattr(mw, "on_sync"):
                        sync_fn = mw.on_sync

                    if callable(sync_fn):
                        triggered_native = True
                        scheduled_async = False
                        try:
                            from aqt.qt import QCoreApplication, QTimer
                            if QCoreApplication.instance() is not None:
                                def _run_native_sync(fn=sync_fn) -> None:
                                    try:
                                        fn()
                                    except Exception as exc:
                                        print(f"[Anki Studio] Error triggering native sync: {exc}")
                                QTimer.singleShot(0, _run_native_sync)
                                scheduled_async = True
                        except Exception:
                            scheduled_async = False
                        if not scheduled_async:
                            sync_fn()
            except Exception as e:
                print(f"[Anki Studio] Error triggering native sync: {e}")

        if requires_login:
            return {
                "synced": False,
                "triggeredNativeSync": triggered_native,
                "requiresLogin": True,
                "syncedAt": 0,
            }

        # Do not return a synthetic pre-completion `syncedAt` while Anki's async
        # sync job is still running; `anki:sync-finished` carries the verified timestamp.
        return {
            "synced": triggered_native,
            "triggeredNativeSync": triggered_native,
            "asyncPending": triggered_native,
            "mediaSyncInProgress": media_sync_in_progress,
            "requiresLogin": False,
        }

    def action_sync_collection(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.action_sync(data)

    def action_copy_to_clipboard(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Copies text natively to the host OS clipboard via Qt."""
        text = str(data.get("text", "") or "")
        try:
            from aqt.qt import QGuiApplication
            clip = QGuiApplication.clipboard()
            if clip is not None:
                clip.setText(text)
                return {"copied": True, "length": len(text)}
        except Exception as e:
            print(f"[Anki Studio] Error writing to native clipboard: {e}")
        return {"copied": False}

    def action_move_window(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Moves the Anki window by the given delta (dx, dy)."""
        mw = self._get_mw()
        if mw is None:
            return {"moved": False}
        # Wayland forbids client-side top-level window moves (only startSystemMove is supported).
        try:
            from aqt.qt import QGuiApplication

            plat_name = str(QGuiApplication.platformName() or "").strip().lower()
            if plat_name.startswith("wayland"):
                return {"moved": False, "reason": "wayland_unsupported"}
        except Exception:
            pass
        try:
            dx = int(data.get("dx", 0))
            dy = int(data.get("dy", 0))
            if dx != 0 or dy != 0:
                mw.move(mw.x() + dx, mw.y() + dy)
            return {"moved": True, "x": mw.x(), "y": mw.y()}
        except Exception as e:
            return {"moved": False, "error": str(e)}

    def action_start_system_move(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Attempts native OS window drag (Qt 6.5+ startSystemMove on QWindow)."""
        mw = self._get_mw()
        if mw is None:
            return {"started": False}
        try:
            wh = mw.window().windowHandle() if hasattr(mw, "window") else None
            if wh and hasattr(wh, "startSystemMove"):
                res = wh.startSystemMove()
                return {"started": bool(res)}
        except Exception:
            pass
        return {"started": False}

    def action_toggle_maximize(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Toggles window maximize/restore on double-click (standard macOS behavior)."""
        mw = self._get_mw()
        if mw is None:
            return {"maximized": False}
        try:
            if hasattr(mw, "isMaximized") and mw.isMaximized():
                mw.showNormal()
            elif hasattr(mw, "showMaximized"):
                mw.showMaximized()
            return {"maximized": getattr(mw, "isMaximized", lambda: False)()}
        except Exception as e:
            return {"maximized": False, "error": str(e)}

    def action_set_zen_window_chrome(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Hides/restores macOS native traffic-light window buttons while in Zen Mode."""
        hidden = bool(data.get("hidden", False))
        mw = self._get_mw()
        if mw is None or not hasattr(mw, "winId"):
            return {"hidden": hidden, "applied": False}
        try:
            if hasattr(mw, "isFullScreen") and mw.isFullScreen():
                return {"hidden": hidden, "applied": False}
            raw_id = mw.winId()
            win_id = int(raw_id) if raw_id is not None else 0
            if not win_id:
                return {"hidden": hidden, "applied": False}
            self._zen_chrome_gen = getattr(self, "_zen_chrome_gen", 0) + 1
            gen = self._zen_chrome_gen
            scheduled = False
            try:
                from aqt.qt import QCoreApplication, QTimer

                if QCoreApplication.instance() is not None:
                    def _apply_chrome(
                        target_win_id: int = win_id,
                        target_hidden: bool = hidden,
                        target_gen: int = gen,
                    ) -> None:
                        if getattr(self, "_zen_chrome_gen", 0) != target_gen:
                            return
                        set_cocoa_traffic_lights_hidden(target_win_id, target_hidden)

                    QTimer.singleShot(0, _apply_chrome)
                    scheduled = True
            except Exception:
                scheduled = False
            if scheduled:
                return {"hidden": hidden, "applied": True, "deferred": True}
            applied = set_cocoa_traffic_lights_hidden(win_id, hidden)
            return {"hidden": hidden, "applied": bool(applied)}
        except Exception:
            return {"hidden": hidden, "applied": False}

    def action_trigger_haptic(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Triggers a macOS Taptic Engine feedback pulse when supported."""
        raw_pattern = str(data.get("pattern", "alignment") or "alignment").strip().lower()
        if raw_pattern not in {"alignment", "generic", "level_change", "firm", "strong"}:
            raw_pattern = "alignment"
        applied = trigger_cocoa_haptic_feedback(raw_pattern)
        return {"pattern": raw_pattern, "applied": bool(applied)}

    # ---- Vacation Mode & Anti-Avalanche Rescue Actions ----

    def action_get_vacation_status(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.vacation_service.get_vacation_status(data)

    def action_set_vacation(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.vacation_service.set_vacation(data)

    def action_end_vacation(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.vacation_service.end_vacation(data)

    def action_cancel_vacation(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.vacation_service.cancel_vacation(data)

    def action_restore_vacation_limits(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.vacation_service.restore_vacation_limits(data)

    def action_get_vacation_history(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.vacation_service.get_vacation_history(data)

    def action_rescue_backlog(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.vacation_service.rescue_backlog(data)

    def action_undo_rescue(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.vacation_service.undo_last_rescue(data)

    def action_get_rescue_history(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.vacation_service.get_rescue_history(data)

    def action_start_low_energy(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.vacation_service.start_low_energy_session(data)

    # ---- Study Countdown & Exam Pacing Actions ----

    def action_get_study_goals(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Returns profile-scoped study countdown goals and deck pacing calculations."""
        return {"studyGoals": self.deck_service.get_study_goals_snapshot()}

    def action_save_study_goals(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Validates, normalizes, persists profile-scoped study goals, and returns fresh pacing."""
        raw_goals = (data or {}).get("goals")
        normalized = DeckService.normalize_study_goals(raw_goals)
        self._write_config({"study_goals": normalized, "study_goal_hint_seen": True})
        return {
            "saved": True,
            "studyGoals": self.deck_service.get_study_goals_snapshot(),
        }

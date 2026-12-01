# -*- coding: utf-8 -*-
"""
Anki Studio — Non-Intrusive Native Single-Card Editor Dialog (Anki 26.x / Qt6)

Embeds Anki's real native `Editor` inside a lightweight standalone `QDialog`
with `EditorMode.EDIT_CURRENT` without touching `mw.reviewer.card`.
Prefers `aqt.editor_legacy.Editor` on Anki 26.08+ so third-party editor add-ons
(HyperTTS, AwesomeTTS, AnkiHub, Image Occlusion, etc.) continue to work seamlessly
even if the user has enabled Anki's experimental Svelte NewEditor.
"""

from __future__ import annotations

import importlib
from typing import Any, Callable, Dict, List, Optional, Tuple


GEOMETRY_KEY = "ankiStudioNativeNoteEditor"
SAVE_CLOSE_TIMEOUT_MS = 2000

_NATIVE_EDITOR_TITLES: Dict[str, str] = {
    "zh-CN": "原生编辑器 — Anki Studio",
    "zh-TW": "原生編輯器 — Anki Studio",
    "en": "Native Editor — Anki Studio",
    "ja": "ネイティブエディター — Anki Studio",
    "ko": "기본 편집기 — Anki Studio",
    "es": "Editor nativo — Anki Studio",
    "fr": "Éditeur natif — Anki Studio",
    "de": "Nativer Editor — Anki Studio",
    "ru": "Стандартный редактор — Anki Studio",
    "pt-BR": "Editor nativo — Anki Studio",
    "it": "Editor nativo — Anki Studio",
    "ar": "المحرر الأصلي — Anki Studio",
    "vi": "Trình chỉnh sửa gốc — Anki Studio",
    "tr": "Yerel Düzenleyici — Anki Studio",
    "pl": "Natywny edytor — Anki Studio",
    "nl": "Native editor — Anki Studio",
}


def resolve_native_editor_title(lang: Optional[str]) -> str:
    return _NATIVE_EDITOR_TITLES.get(lang or "en", _NATIVE_EDITOR_TITLES["en"])


def resolve_native_editor_classes() -> Tuple[Optional[Any], Optional[Any], bool]:
    """Resolves `(EditorClass, EditorMode, is_legacy_compatible)`.

    Anki 26.08+ split the editor into `aqt.editor.NewEditor` (incompatible with
    HyperTTS and most editor add-ons because `.note` was removed) and
    `aqt.editor_legacy.Editor`. Prefer the legacy `Editor` when available, then
    fall back to `aqt.editor.Editor` (Anki <26.08) and finally `aqt.editor.NewEditor`.
    """
    candidates = (
        ("aqt.editor_legacy", "Editor", True),
        ("aqt.editor", "Editor", True),
        ("aqt.editor", "NewEditor", False),
    )
    for mod_name, cls_name, is_legacy_compat in candidates:
        try:
            mod = importlib.import_module(mod_name)
        except Exception:
            continue
        editor_cls = getattr(mod, cls_name, None)
        if editor_cls is None:
            continue
        editor_mode = getattr(mod, "EditorMode", None)
        if editor_mode is None:
            try:
                legacy_mod = importlib.import_module("aqt.editor_legacy")
                editor_mode = getattr(legacy_mod, "EditorMode", None)
            except Exception:
                editor_mode = None
        if editor_mode is None:
            try:
                base_mod = importlib.import_module("aqt.editor")
                editor_mode = getattr(base_mod, "EditorMode", None)
            except Exception:
                editor_mode = None
        return editor_cls, editor_mode, is_legacy_compat
    return None, None, False


def _noop_cancel() -> None:
    return None


def _start_qt_watchdog(timeout_ms: int, on_timeout: Callable[[], None]) -> Callable[[], None]:
    """Starts a single-shot Qt timer when aqt.qt is available; returns a cancel callable."""
    try:
        from aqt.qt import QTimer
    except Exception:
        return _noop_cancel
    try:
        timer = QTimer()
        timer.setSingleShot(True)
        timer.timeout.connect(on_timeout)
        timer.start(max(1, int(timeout_ms)))
    except Exception:
        return _noop_cancel

    def _cancel() -> None:
        try:
            timer.stop()
        except Exception:
            pass
        try:
            timer.deleteLater()
        except Exception:
            pass

    return _cancel


def _save_editor_then(
    editor: Any,
    callback: Callable[[], None],
    *,
    timeout_ms: int = SAVE_CLOSE_TIMEOUT_MS,
    timer_factory: Optional[Callable[[int, Callable[[], None]], Callable[[], None]]] = None,
) -> Callable[[], None]:
    """Flushes unsaved editor edits via `call_after_note_saved` / `saveNow`, with watchdog fallback.

    Returns a `cancel()` handle that aborts pending completion and clears the timer.
    """
    finished = False
    cancel_timer: Callable[[], None] = _noop_cancel

    def _cancel() -> None:
        nonlocal finished
        finished = True
        try:
            cancel_timer()
        except Exception:
            pass

    def _finish() -> None:
        nonlocal finished
        if finished:
            return
        finished = True
        try:
            cancel_timer()
        except Exception:
            pass
        callback()

    if editor is None:
        _finish()
        return _noop_cancel

    def _on_timeout() -> None:
        if finished:
            return
        print(f"[Anki Studio] Native editor saveNow watchdog fired after {timeout_ms}ms; forcing close")
        _finish()

    if timeout_ms and timeout_ms > 0:
        if callable(timer_factory):
            try:
                cancel_timer = timer_factory(int(timeout_ms), _on_timeout) or _noop_cancel
            except Exception:
                cancel_timer = _noop_cancel
        else:
            cancel_timer = _start_qt_watchdog(timeout_ms, _on_timeout)

    for method_name in ("call_after_note_saved", "saveNow"):
        save_fn = getattr(editor, method_name, None)
        if callable(save_fn):
            try:
                save_fn(_finish)
                return _cancel
            except Exception:
                continue

    _finish()
    return _noop_cancel


def _create_native_editor_dialog(
    mw: Any,
    editor_cls: Any,
    editor_mode: Any,
    title: str,
    on_closed: Callable[[int, int, List[str]], None],
) -> Any:
    """Constructs a standalone Qt `QDialog` hosting Anki's native `Editor`."""
    from aqt.qt import (
        QDialog,
        QDialogButtonBox,
        Qt,
        QVBoxLayout,
        QWidget,
    )
    from aqt.utils import restoreGeom, saveGeom

    class _AnkiStudioNativeNoteEditorDialog(QDialog):
        def __init__(self) -> None:
            window_flag = getattr(getattr(Qt, "WindowType", Qt), "Window", None)
            if window_flag is not None:
                super().__init__(mw, window_flag)
            else:
                super().__init__(mw)
            self.mw = mw
            self._on_closed = on_closed
            self._card_id: int = 0
            self._note_id: int = 0
            self._queued_sibling_card_ids: List[str] = []
            self._closing: bool = False
            self._ready_to_close: bool = False
            self._cleaned_up: bool = False
            self._pending_save_cancel: Optional[Callable[[], None]] = None
            self._suppress_on_closed: bool = False

            self.setWindowTitle(title)
            self.resize(760, 560)
            try:
                restoreGeom(self, GEOMETRY_KEY)
            except Exception:
                pass

            layout = QVBoxLayout(self)
            layout.setContentsMargins(10, 10, 10, 10)
            layout.setSpacing(8)

            self._editor_container = QWidget(self)
            layout.addWidget(self._editor_container, 1)

            edit_current_mode = (
                getattr(editor_mode, "EDIT_CURRENT", None) if editor_mode is not None else None
            )
            if edit_current_mode is not None:
                self.editor = editor_cls(
                    mw,
                    self._editor_container,
                    self,
                    editor_mode=edit_current_mode,
                )
            else:
                self.editor = editor_cls(mw, self._editor_container, self)

            std_close = getattr(
                getattr(QDialogButtonBox, "StandardButton", QDialogButtonBox),
                "Close",
                None,
            )
            self._button_box = QDialogButtonBox(std_close, self) if std_close is not None else QDialogButtonBox(self)
            self._button_box.rejected.connect(self.close)
            self._button_box.accepted.connect(self.close)
            layout.addWidget(self._button_box)

        def load_target(
            self,
            note: Any,
            card: Optional[Any],
            card_id: int,
            note_id: int,
            queued_sibling_card_ids: List[str],
        ) -> None:
            self._card_id = int(card_id or 0)
            self._note_id = int(note_id or 0)
            self._queued_sibling_card_ids = list(queued_sibling_card_ids or [])
            try:
                self.editor.card = card
            except Exception:
                pass
            set_note_fn = getattr(self.editor, "set_note", None) or getattr(self.editor, "setNote", None)
            if callable(set_note_fn):
                try:
                    set_note_fn(note, focusTo=0)
                except TypeError:
                    set_note_fn(note)

        def _teardown_and_close(self) -> None:
            if self._cleaned_up:
                return
            self._cleaned_up = True
            self._closing = False
            cancel_fn = self._pending_save_cancel
            self._pending_save_cancel = None
            if callable(cancel_fn):
                try:
                    cancel_fn()
                except Exception:
                    pass
            try:
                saveGeom(self, GEOMETRY_KEY)
            except Exception:
                pass
            try:
                cleanup_fn = getattr(self.editor, "cleanup", None)
                if callable(cleanup_fn):
                    cleanup_fn()
            except Exception:
                pass
            cid = self._card_id
            nid = self._note_id
            sibs = list(self._queued_sibling_card_ids)
            suppress = self._suppress_on_closed
            self._ready_to_close = True
            try:
                super().close()
            except Exception:
                pass
            try:
                self.deleteLater()
            except Exception:
                pass
            if not suppress:
                try:
                    self._on_closed(cid, nid, sibs)
                except Exception:
                    pass

        def force_close(self, *, suppress_on_closed: bool = True) -> None:
            """Synchronously aborts any pending async save and closes the dialog immediately."""
            self._suppress_on_closed = bool(suppress_on_closed)
            cancel_fn = self._pending_save_cancel
            self._pending_save_cancel = None
            if callable(cancel_fn):
                try:
                    cancel_fn()
                except Exception:
                    pass
            self._teardown_and_close()

        def closeEvent(self, evt: Any) -> None:
            if self._ready_to_close:
                if evt is not None:
                    evt.accept()
                return
            if evt is not None:
                evt.ignore()
            if self._closing:
                return
            self._closing = True
            if self.mw is None or getattr(self.mw, "col", None) is None:
                self._teardown_and_close()
                return
            self._pending_save_cancel = _save_editor_then(self.editor, self._teardown_and_close)

        def reject(self) -> None:
            self.close()

    return _AnkiStudioNativeNoteEditorDialog()


class NativeEditorController:
    """Manages a single non-intrusive native Editor window for Anki Studio."""

    def __init__(
        self,
        mw_getter: Callable[[], Any],
        on_closed: Optional[Callable[[int, int, List[str]], None]] = None,
        on_note_saved: Optional[Callable[[int, int, List[str]], None]] = None,
        dialog_factory: Optional[Callable[..., Any]] = None,
        editor_resolver: Optional[Callable[[], Tuple[Optional[Any], Optional[Any], bool]]] = None,
    ) -> None:
        self._get_mw = mw_getter
        self._on_closed = on_closed
        self._on_note_saved = on_note_saved
        self._dialog_factory = dialog_factory or _create_native_editor_dialog
        self._resolve_editor = editor_resolver or resolve_native_editor_classes
        self._dialog: Optional[Any] = None
        self._session_token: int = 0

    @property
    def is_open(self) -> bool:
        if self._dialog is None:
            return False
        try:
            is_vis = getattr(self._dialog, "isVisible", None)
            return bool(is_vis()) if callable(is_vis) else True
        except RuntimeError:
            self._dialog = None
            return False

    @property
    def active_editor(self) -> Optional[Any]:
        if self._dialog is None:
            return None
        try:
            return getattr(self._dialog, "editor", None)
        except RuntimeError:
            self._dialog = None
            return None

    def _handle_dialog_closed(
        self,
        card_id: int,
        note_id: int,
        queued_sibling_card_ids: List[str],
        token: Optional[int] = None,
    ) -> None:
        if token is not None and token != self._session_token:
            return
        self._dialog = None
        if callable(self._on_closed):
            self._on_closed(card_id, note_id, queued_sibling_card_ids)

    def open_note(
        self,
        *,
        card_id: Any = None,
        note_id: Any = None,
        queued_sibling_card_ids: Optional[List[str]] = None,
        lang: Optional[str] = None,
    ) -> Dict[str, Any]:
        mw = self._get_mw()
        col = getattr(mw, "col", None) if mw is not None else None
        if mw is None or col is None:
            return {"opened": False, "error": "Anki collection unavailable"}

        cid = 0
        nid = 0
        try:
            cid = int(str(card_id).strip()) if str(card_id or "").strip().isdigit() else 0
        except Exception:
            cid = 0
        try:
            nid = int(str(note_id).strip()) if str(note_id or "").strip().isdigit() else 0
        except Exception:
            nid = 0

        card = None
        note = None
        if cid > 0:
            try:
                card = col.get_card(cid)
            except Exception:
                card = None
            if card is not None and nid <= 0:
                try:
                    nid = int(getattr(card, "nid", 0) or 0)
                except Exception:
                    nid = 0
        if nid > 0:
            try:
                note = col.get_note(nid)
            except Exception:
                note = None
        if note is None and card is not None:
            try:
                note = card.note()
                nid = int(getattr(note, "id", 0) or nid)
            except Exception:
                note = None

        if note is None:
            return {"opened": False, "error": "Note not found"}

        clean_sibs = [
            str(s).strip()
            for s in (queued_sibling_card_ids or [])
            if str(s or "").strip().isdigit()
        ]

        # Reuse existing open dialog cleanly by saving current edits before switching notes,
        # unless the existing dialog is already closing/cleaned up.
        if self._dialog is not None:
            try:
                _ = self._dialog.isVisible()
            except RuntimeError:
                self._dialog = None

        if self._dialog is not None and (
            getattr(self._dialog, "_closing", False)
            or getattr(self._dialog, "_cleaned_up", False)
        ):
            old_dlg = self._dialog
            self._session_token += 1
            self._dialog = None
            force_fn = getattr(old_dlg, "force_close", None)
            if callable(force_fn):
                try:
                    force_fn(suppress_on_closed=False)
                except Exception:
                    pass

        if self._dialog is not None:
            dlg = self._dialog
            prev_cid = int(getattr(dlg, "_card_id", 0) or 0)
            prev_nid = int(getattr(dlg, "_note_id", 0) or 0)
            prev_sibs = list(getattr(dlg, "_queued_sibling_card_ids", []) or [])

            def _switch_note() -> None:
                if self._dialog is not dlg:
                    return
                if (
                    (prev_cid or prev_nid)
                    and (prev_cid != cid or prev_nid != nid)
                    and callable(self._on_note_saved)
                ):
                    try:
                        self._on_note_saved(prev_cid, prev_nid, prev_sibs)
                    except Exception:
                        pass
                try:
                    dlg.load_target(note, card, cid, nid, clean_sibs)
                    dlg.show()
                    dlg.raise_()
                    dlg.activateWindow()
                except Exception:
                    pass

            _save_editor_then(getattr(dlg, "editor", None), _switch_note)
            return {
                "opened": True,
                "reused": True,
                "cardId": str(cid) if cid > 0 else "",
                "noteId": str(nid),
            }

        editor_cls, editor_mode, is_legacy_compat = self._resolve_editor()
        if editor_cls is None:
            return {"opened": False, "error": "Native Anki Editor unavailable"}

        title = resolve_native_editor_title(lang)
        self._session_token += 1
        session_token = self._session_token
        try:
            dlg = self._dialog_factory(
                mw,
                editor_cls,
                editor_mode,
                title,
                lambda c, n, s, tok=session_token: self._handle_dialog_closed(c, n, s, tok),
            )
            self._dialog = dlg
            dlg.load_target(note, card, cid, nid, clean_sibs)
            dlg.show()
            dlg.raise_()
            dlg.activateWindow()
        except Exception as exc:
            self._dialog = None
            return {"opened": False, "error": str(exc)}

        return {
            "opened": True,
            "reused": False,
            "legacyCompatible": bool(is_legacy_compat),
            "cardId": str(cid) if cid > 0 else "",
            "noteId": str(nid),
        }

    def close_if_open(self, *, force: bool = False) -> None:
        dlg = self._dialog
        if dlg is None:
            return
        if force:
            self._session_token += 1
            self._dialog = None
            force_fn = getattr(dlg, "force_close", None)
            if callable(force_fn):
                try:
                    force_fn(suppress_on_closed=True)
                    return
                except Exception:
                    pass
        try:
            dlg.close()
        except Exception:
            self._dialog = None

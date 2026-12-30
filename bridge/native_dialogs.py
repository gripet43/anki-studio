# -*- coding: utf-8 -*-
"""
Anki Studio — Single-Point Native Dialog Delegation (Anki 26.x / Qt6)

Opens individual native Anki dialogs (Browser, Deck Options, Stats, Add Cards,
Preferences, Add-ons, Manage Note Types) without forcing a full-screen switch
away from Anki Studio.
"""

from __future__ import annotations

import importlib
from typing import Any, Callable, Dict, Optional

VALID_NATIVE_DIALOG_TARGETS = (
    "browser",
    "deck_options",
    "stats",
    "add",
    "preferences",
    "addons",
    "notetypes",
)


def _bring_to_front(win: Any) -> None:
    if win is None:
        return
    for method in ("show", "raise_", "activateWindow"):
        fn = getattr(win, method, None)
        if callable(fn):
            try:
                fn()
            except Exception:
                pass


def _parse_int_deck_id(raw: Any) -> Optional[int]:
    if raw is None:
        return None
    text = str(raw).strip()
    if not text or text == "all":
        return None
    if text.isdigit():
        return int(text)
    return None


def _current_deck_id(mw: Any) -> Optional[int]:
    col = getattr(mw, "col", None) if mw is not None else None
    decks = getattr(col, "decks", None) if col is not None else None
    if decks is None:
        return None
    current_fn = getattr(decks, "current", None)
    if callable(current_fn):
        try:
            cur = current_fn()
            if isinstance(cur, dict) and cur.get("id") is not None:
                return int(cur["id"])
        except Exception:
            pass
    return None


def _select_deck(mw: Any, did: Optional[int]) -> None:
    if did is None or mw is None:
        return
    col = getattr(mw, "col", None)
    decks = getattr(col, "decks", None) if col is not None else None
    select_fn = getattr(decks, "select", None) if decks is not None else None
    if callable(select_fn):
        try:
            select_fn(int(did))
        except Exception:
            pass


def _import_dialogs_module() -> Optional[Any]:
    try:
        return importlib.import_module("aqt.dialogs")
    except Exception:
        return None


def _resolve_browser_query(mw: Any, data: Dict[str, Any], search_service: Any) -> str:
    raw_query = str(data.get("rawQuery") or "").strip()
    if raw_query:
        return raw_query
    col = getattr(mw, "col", None) if mw is not None else None
    if search_service is not None and col is not None and hasattr(search_service, "_build_anki_search_query"):
        try:
            return str(
                search_service._build_anki_search_query(
                    col,
                    raw_q=str(data.get("query") or ""),
                    status=str(data.get("status") or "all"),
                    tag=data.get("tag") or "all",
                    deck_id=data.get("deckId") or "all",
                    flag=str(data.get("flag") or "all"),
                )
                or ""
            ).strip()
        except Exception:
            pass
    return str(data.get("query") or "").strip()


def _open_browser(mw: Any, data: Dict[str, Any], search_service: Any) -> bool:
    query = _resolve_browser_query(mw, data, search_service)
    dialogs = _import_dialogs_module()
    if dialogs is not None and hasattr(dialogs, "open"):
        try:
            win = dialogs.open("Browser", mw)
            if win is not None:
                if query and hasattr(win, "search_for") and callable(win.search_for):
                    try:
                        win.search_for(query)
                    except Exception:
                        pass
                _bring_to_front(win)
                return True
        except Exception:
            pass
    on_browse = getattr(mw, "onBrowse", None)
    if callable(on_browse):
        on_browse()
        return True
    return False


def _open_deck_options(mw: Any, data: Dict[str, Any]) -> bool:
    did = _parse_int_deck_id(data.get("deckId"))
    if did is None:
        did = _current_deck_id(mw)

    if did is not None:
        try:
            deckoptions = importlib.import_module("aqt.deckoptions")
            show_fn = getattr(deckoptions, "show_options_for_deck", None)
            if callable(show_fn):
                show_fn(did)
                return True
        except Exception:
            pass

    dialogs = _import_dialogs_module()
    if dialogs is not None and hasattr(dialogs, "open"):
        try:
            win = dialogs.open("DeckOptions", mw, did=did) if did is not None else dialogs.open("DeckOptions", mw)
            if win is not None:
                _bring_to_front(win)
                return True
        except Exception:
            pass

    if did is not None:
        for method_name in ("on_deck_options", "onDeckConf"):
            fn = getattr(mw, method_name, None)
            if callable(fn):
                try:
                    fn(did)
                    return True
                except Exception:
                    continue

    _select_deck(mw, did)
    on_deck_options = getattr(mw, "onDeckOptions", None)
    if callable(on_deck_options):
        on_deck_options()
        return True
    return False


def _open_stats(mw: Any, data: Dict[str, Any]) -> bool:
    did = _parse_int_deck_id(data.get("deckId"))
    _select_deck(mw, did)
    dialogs = _import_dialogs_module()
    if dialogs is not None and hasattr(dialogs, "open"):
        for dialog_name in ("NewDeckStats", "DeckStats"):
            try:
                win = dialogs.open(dialog_name, mw)
                if win is not None:
                    _bring_to_front(win)
                    return True
            except Exception:
                continue
    on_stats = getattr(mw, "onStats", None)
    if callable(on_stats):
        on_stats()
        return True
    return False


def _open_add(mw: Any, data: Dict[str, Any]) -> bool:
    did = _parse_int_deck_id(data.get("deckId"))
    dialogs = _import_dialogs_module()
    if dialogs is not None and hasattr(dialogs, "open"):
        try:
            win = dialogs.open("AddCards", mw)
            if win is not None:
                if did is not None:
                    deck_chooser = getattr(win, "deck_chooser", None)
                    if deck_chooser is not None:
                        try:
                            deck_chooser.selected_deck_id = int(did)
                        except Exception:
                            pass
                _bring_to_front(win)
                return True
        except Exception:
            pass
    on_add = getattr(mw, "onAddCard", None)
    if callable(on_add):
        on_add()
        return True
    return False


def _open_preferences(mw: Any, orig_on_prefs: Optional[Callable[..., Any]]) -> bool:
    # CRITICAL: Never call patched mw.onPrefs() while Modern UI is visible —
    # __init__.py redirects it to Studio Settings and would recurse/misroute.
    if callable(orig_on_prefs):
        try:
            win = orig_on_prefs()
            _bring_to_front(win)
            return True
        except Exception:
            pass

    dialogs = _import_dialogs_module()
    if dialogs is not None and hasattr(dialogs, "open"):
        try:
            win = dialogs.open("Preferences", mw)
            if win is not None:
                _bring_to_front(win)
                return True
        except Exception:
            pass

    try:
        prefs_mod = importlib.import_module("aqt.preferences")
        prefs_cls = getattr(prefs_mod, "Preferences", None)
        if callable(prefs_cls):
            win = prefs_cls(mw)
            _bring_to_front(win)
            return True
    except Exception:
        pass
    return False


def _open_addons(mw: Any) -> bool:
    dialogs = _import_dialogs_module()
    if dialogs is not None and hasattr(dialogs, "open"):
        try:
            win = dialogs.open("AddonsDialog", mw)
            if win is not None:
                _bring_to_front(win)
                return True
        except Exception:
            pass
    on_addons = getattr(mw, "onAddons", None)
    if callable(on_addons):
        on_addons()
        return True
    return False


def _open_notetypes(mw: Any) -> bool:
    dialogs = _import_dialogs_module()
    if dialogs is not None and hasattr(dialogs, "open"):
        try:
            win = dialogs.open("Models", mw)
            if win is not None:
                _bring_to_front(win)
                return True
        except Exception:
            pass
    on_notetypes = getattr(mw, "onNoteTypes", None)
    if callable(on_notetypes):
        on_notetypes()
        return True
    return False


def open_native_dialog(
    mw: Any,
    target: str,
    *,
    data: Optional[Dict[str, Any]] = None,
    search_service: Any = None,
    orig_on_prefs: Optional[Callable[..., Any]] = None,
) -> Dict[str, Any]:
    """Dispatches a single-point native Anki dialog cleanly without raising."""
    norm_target = str(target or "").strip().lower()
    if norm_target not in VALID_NATIVE_DIALOG_TARGETS:
        return {"opened": False, "target": norm_target, "error": "Unsupported target"}
    if mw is None:
        return {"opened": False, "target": norm_target, "error": "Main window unavailable"}

    payload = data if isinstance(data, dict) else {}
    try:
        if norm_target == "browser":
            opened = _open_browser(mw, payload, search_service)
        elif norm_target == "deck_options":
            opened = _open_deck_options(mw, payload)
        elif norm_target == "stats":
            opened = _open_stats(mw, payload)
        elif norm_target == "add":
            opened = _open_add(mw, payload)
        elif norm_target == "preferences":
            opened = _open_preferences(mw, orig_on_prefs)
        elif norm_target == "addons":
            opened = _open_addons(mw)
        elif norm_target == "notetypes":
            opened = _open_notetypes(mw)
        else:
            opened = False

        if not opened:
            return {"opened": False, "target": norm_target, "error": "Native dialog unavailable"}
        return {"opened": True, "target": norm_target}
    except Exception as exc:
        return {"opened": False, "target": norm_target, "error": str(exc)}

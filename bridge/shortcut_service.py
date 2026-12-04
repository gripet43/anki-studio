from __future__ import annotations

import sys
from typing import Any, Dict, Iterable, List, Optional, Tuple


ALLOWED_SHORTCUT_ACTIONS = {
    "workspace.toggle_native_ui",
    "workspace.toggle_zen",
    "workspace.command_palette",
    "workspace.toggle_sidebar",
    "workspace.open_settings",
    "workspace.design_system",
    "workspace.quick_add",
    "workspace.sync",
    "review.flip_or_good",
    "review.hint",
    "review.replay_audio",
    "review.undo",
    "review.edit",
    "review.skip",
    "review.inspector",
    "review.rate_again",
    "review.rate_hard",
    "review.rate_good",
    "review.rate_easy",
    "review.flag_clear",
    "review.flag_1",
    "review.flag_2",
    "review.flag_3",
    "review.flag_4",
    "review.flag_5",
    "review.flag_6",
    "review.flag_7",
    "review.zoom_in",
    "review.zoom_out",
    "review.zoom_reset",
    "review.exit",
    "review.inline_save",
    "review.inline_cloze",
    "editor.save",
    "editor.cloze",
    "editor.bold",
    "editor.italic",
    "zen.start_review",
    "zen.exit",
}

NATIVE_FOLLOW_ACTIONS = {
    "workspace.open_settings",
    "review.flip_or_good",
    "review.replay_audio",
    "review.undo",
    "review.edit",
    "review.inspector",
}

_STATE_SHORTCUT_ACTIONS = {
    "onEnterKey": "review.flip_or_good",
    "replayAudio": "review.replay_audio",
    "undo": "review.undo",
    "onEditCurrent": "review.edit",
    "on_card_info": "review.card_info",
}

_QT_KEY_TOKENS = {
    "Backslash": "\\",
    "Comma": ",",
    "Equals": "=",
    "Plus": "+",
    "Minus": "-",
    "Space": "Space",
}


def normalize_shortcuts(value: Any) -> Dict[str, Any]:
    if not isinstance(value, dict):
        return {}
    normalized: Dict[str, Any] = {}
    for action_id, raw_keys in value.items():
        if action_id not in ALLOWED_SHORTCUT_ACTIONS:
            continue
        if raw_keys is None:
            normalized[action_id] = None
            continue
        if not isinstance(raw_keys, list):
            continue
        keys: List[str] = []
        for raw_key in raw_keys:
            if not isinstance(raw_key, str):
                continue
            key = raw_key.strip()
            if key and key not in keys:
                keys.append(key)
        normalized[action_id] = keys
    return normalized


def resolve_shortcut_bindings(config: Any) -> Dict[str, Any]:
    normalized = normalize_shortcuts(config.get("shortcuts") if isinstance(config, dict) else None)
    if isinstance(config, dict) and "workspace.toggle_native_ui" not in normalized:
        legacy = config.get("toggle_shortcut")
        if isinstance(legacy, str):
            normalized["workspace.toggle_native_ui"] = [legacy.strip()] if legacy.strip() else None
    return normalized


def normalize_follow_native(value: Any) -> List[str]:
    if not isinstance(value, list):
        return []
    result: List[str] = []
    for action_id in value:
        if isinstance(action_id, str) and action_id in NATIVE_FOLLOW_ACTIONS and action_id not in result:
            result.append(action_id)
    return result


def _sequence_text(sequence: Any) -> str:
    try:
        from aqt.qt import QKeySequence
        return str(sequence.toString(QKeySequence.SequenceFormat.PortableText) or "").strip()
    except Exception:
        try:
            return str(sequence.toString() or "").strip()
        except Exception:
            return ""


def _action_shortcuts(action: Any) -> List[str]:
    keys: List[str] = []
    try:
        sequences = action.shortcuts()
    except Exception:
        sequences = []
    if not sequences:
        try:
            single = action.shortcut()
            sequences = [single] if single is not None else []
        except Exception:
            sequences = []
    for sequence in sequences:
        text = _sequence_text(sequence)
        if text and text not in keys:
            keys.append(text)
    return keys


def _callable_name(callback: Any) -> str:
    target = callback
    for attr in ("__func__", "func"):
        candidate = getattr(callback, attr, None)
        if candidate is not None:
            target = candidate
            break
    return str(getattr(target, "__name__", "") or "")


def collect_native_shortcuts(
    mw: Any,
    state_shortcuts: Optional[Iterable[Tuple[Any, Any]]] = None,
) -> List[Dict[str, Any]]:
    if mw is None:
        return []

    collected: Dict[str, Dict[str, Any]] = {}

    def add(action_id: str, label: str, keys: Iterable[str]) -> None:
        clean_keys = [key for key in keys if key]
        if not clean_keys:
            return
        entry = collected.setdefault(action_id, {"actionId": action_id, "label": label, "shortcuts": []})
        for key in clean_keys:
            if key not in entry["shortcuts"]:
                entry["shortcuts"].append(key)

    try:
        from aqt.qt import QAction
    except Exception:
        QAction = None

    if QAction is not None and hasattr(mw, "findChildren"):
        try:
            actions = mw.findChildren(QAction)
        except Exception:
            actions = []
        for action in actions:
            try:
                action_id = str(action.objectName() or "").strip()
                if not action_id or action_id == "ankiStudioToggleModernUi":
                    continue
                label = str(action.text() or action.toolTip() or action_id).replace("&", "").strip()
                add(action_id, label or action_id, _action_shortcuts(action))
            except Exception:
                continue

    for key, callback in state_shortcuts or []:
        action_id = _STATE_SHORTCUT_ACTIONS.get(_callable_name(callback))
        if not action_id:
            continue
        try:
            from aqt.qt import QKeySequence
            text = _sequence_text(QKeySequence(key))
        except Exception:
            text = str(key)
        add(action_id, action_id, [text])

    return list(collected.values())


def _qt_key_token(token: str) -> str:
    return _QT_KEY_TOKENS.get(token, token)


def shortcut_to_qt(shortcut: str) -> str:
    source = str(shortcut or "").strip().replace("++", "+Plus")
    if not source:
        return ""
    parts = source.split("+")
    normalized: List[str] = []
    for part in parts:
        lower = part.strip().lower()
        if lower in ("mod", "primary"):
            normalized.append("Meta" if sys.platform.startswith("darwin") else "Ctrl")
        elif lower in ("cmd", "command", "meta", "super"):
            normalized.append("Meta")
        elif lower in ("ctrl", "control"):
            normalized.append("Ctrl")
        elif lower in ("alt", "option", "opt"):
            normalized.append("Alt")
        elif lower == "shift":
            normalized.append("Shift")
        else:
            normalized.append(_qt_key_token(part.strip()))
    return "+".join(normalized)


def apply_toggle_shortcut(mw: Any, shortcuts: Any) -> None:
    if mw is None:
        return
    try:
        from aqt.qt import QAction, QKeySequence
        action = next((
            item for item in mw.findChildren(QAction)
            if item.objectName() == "ankiStudioToggleModernUi"
        ), None)
        if action is None:
            return
        keys = [] if shortcuts is None else [shortcut_to_qt(key) for key in shortcuts]
        sequences = [QKeySequence(key) for key in keys if key]
        if hasattr(action, "setShortcuts"):
            action.setShortcuts(sequences)
        else:
            action.setShortcut(sequences[0] if sequences else QKeySequence())
    except Exception:
        return

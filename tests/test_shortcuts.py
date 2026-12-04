# -*- coding: utf-8 -*-
from __future__ import annotations

import sys
import types
import unittest
from unittest.mock import patch

from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

from anki_modern_os.bridge.shortcut_service import (  # noqa: E402
    apply_toggle_shortcut,
    collect_native_shortcuts,
    normalize_follow_native,
    normalize_shortcuts,
    resolve_shortcut_bindings,
    shortcut_to_qt,
)


class FakeSequence:
    def __init__(self, value=""):
        self.value = value

    def toString(self, *args):
        return self.value


class FakeAction:
    def __init__(self, object_name, text, shortcuts):
        self._object_name = object_name
        self._text = text
        self._shortcuts = shortcuts
        self.saved = []

    def objectName(self):
        return self._object_name

    def text(self):
        return self._text

    def toolTip(self):
        return ""

    def shortcuts(self):
        return self._shortcuts

    def setShortcuts(self, shortcuts):
        self.saved = shortcuts


class FakeMainWindow:
    def __init__(self, actions):
        self.actions = actions

    def findChildren(self, _type):
        return self.actions


class ShortcutNormalizationTests(unittest.TestCase):
    def test_normalizes_action_allowlist_and_disabled_bindings(self):
        normalized = normalize_shortcuts({
            "review.hint": [" Tab ", "Tab", "", 3],
            "review.undo": None,
            "unknown.action": ["X"],
        })
        self.assertEqual(normalized, {"review.hint": ["Tab"], "review.undo": None})
        self.assertEqual(normalize_shortcuts([]), {})

    def test_migrates_legacy_toggle_shortcut_without_overriding_new_binding(self):
        self.assertEqual(
            resolve_shortcut_bindings({"toggle_shortcut": "Ctrl+Alt+J"}),
            {"workspace.toggle_native_ui": ["Ctrl+Alt+J"]},
        )
        self.assertEqual(
            resolve_shortcut_bindings({
                "toggle_shortcut": "Ctrl+Alt+J",
                "shortcuts": {"workspace.toggle_native_ui": None},
            }),
            {"workspace.toggle_native_ui": None},
        )

    def test_normalizes_follow_native_allowlist(self):
        self.assertEqual(
            normalize_follow_native(["review.undo", "review.hint", "review.undo"]),
            ["review.undo"],
        )

    def test_converts_mod_for_current_platform(self):
        with patch.object(sys, "platform", "darwin"):
            self.assertEqual(shortcut_to_qt("Mod+Alt+M"), "Meta+Alt+M")
        with patch.object(sys, "platform", "win32"):
            self.assertEqual(shortcut_to_qt("Mod+Shift+Plus"), "Ctrl+Shift++")


class NativeShortcutTests(unittest.TestCase):
    def setUp(self):
        self.qt = types.ModuleType("aqt.qt")
        self.qt.QAction = FakeAction
        self.qt.QKeySequence = FakeSequence
        self.aqt = types.ModuleType("aqt")
        self.aqt.qt = self.qt
        self.modules = patch.dict(sys.modules, {"aqt": self.aqt, "aqt.qt": self.qt})
        self.modules.start()

    def tearDown(self):
        self.modules.stop()

    def test_collects_menu_and_reviewer_state_shortcuts(self):
        def onEnterKey():
            pass

        mw = FakeMainWindow([
            FakeAction("actionPreferences", "&Preferences", [FakeSequence("Ctrl+P")]),
            FakeAction("ankiStudioToggleModernUi", "Studio", [FakeSequence("Ctrl+Alt+M")]),
        ])
        collected = collect_native_shortcuts(mw, [("Space", onEnterKey)])
        by_id = {entry["actionId"]: entry for entry in collected}
        self.assertEqual(by_id["actionPreferences"]["shortcuts"], ["Ctrl+P"])
        self.assertNotIn("ankiStudioToggleModernUi", by_id)
        self.assertEqual(by_id["review.flip_or_good"]["shortcuts"], ["Space"])

    def test_applies_configured_toggle_action_shortcuts(self):
        toggle = FakeAction("ankiStudioToggleModernUi", "Studio", [])
        mw = FakeMainWindow([toggle])
        apply_toggle_shortcut(mw, ["Mod+Alt+M", "Mod+Shift+M"])
        self.assertEqual([sequence.value for sequence in toggle.saved], ["Meta+Alt+M", "Meta+Shift+M"] if sys.platform.startswith("darwin") else ["Ctrl+Alt+M", "Ctrl+Shift+M"])


if __name__ == "__main__":
    unittest.main()

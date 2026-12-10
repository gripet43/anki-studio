# -*- coding: utf-8 -*-
"""Unit tests for host dark-mode detection and live theme_did_change propagation (GitHub #15)."""

from __future__ import annotations

import sys
import types
import unittest
from unittest.mock import patch

from _addon_bootstrap import ensure_importable

ensure_importable()

from anki_modern_os import AnkiModernHost


class TestThemeSync(unittest.TestCase):
    def test_detect_host_dark_mode_prefers_theme_manager(self) -> None:
        fake_theme_mod = types.ModuleType("aqt.theme")
        fake_theme_mod.theme_manager = types.SimpleNamespace(night_mode=True)
        with patch.dict(sys.modules, {"aqt.theme": fake_theme_mod}):
            self.assertTrue(AnkiModernHost._detect_host_dark_mode())

        fake_theme_mod.theme_manager = types.SimpleNamespace(night_mode=False)
        with patch.dict(sys.modules, {"aqt.theme": fake_theme_mod}):
            self.assertFalse(AnkiModernHost._detect_host_dark_mode())

    def test_detect_host_dark_mode_falls_back_when_theme_manager_missing(self) -> None:
        with patch.dict(sys.modules, {"aqt.theme": None}):
            with patch.object(AnkiModernHost, "_detect_system_dark_mode", return_value=True):
                self.assertTrue(AnkiModernHost._detect_host_dark_mode())

    def test_on_theme_did_change_emits_when_visible_and_defers_when_hidden(self) -> None:
        host = AnkiModernHost()
        emitted = []
        bg_synced = []

        host.webview = object()
        host.is_modern_visible = True
        host._sync_webview_background_color = lambda *a, **kw: bg_synced.append(True)
        host._emit_js_event = lambda name, detail=None: emitted.append((name, detail))

        with patch.object(AnkiModernHost, "_detect_host_dark_mode", return_value=True):
            host._on_theme_did_change()

        self.assertEqual(len(bg_synced), 1)
        self.assertFalse(host._pending_theme_sync)
        self.assertEqual(emitted, [("anki:theme-changed", {"isDark": True})])

        # While hidden in native UI, mark pending sync instead of emitting prematurely
        host.is_modern_visible = False
        with patch.object(AnkiModernHost, "_detect_host_dark_mode", return_value=False):
            host._on_theme_did_change()

        self.assertEqual(len(bg_synced), 2)
        self.assertTrue(host._pending_theme_sync)
        self.assertEqual(len(emitted), 1)


if __name__ == "__main__":
    unittest.main()

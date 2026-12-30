# -*- coding: utf-8 -*-
"""Unit tests for single-point native dialog delegation (`bridge/native_dialogs.py`)."""

from __future__ import annotations

import sys
import types
import unittest
from unittest import mock

from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

from anki_modern_os.bridge.native_dialogs import (  # noqa: E402
    VALID_NATIVE_DIALOG_TARGETS,
    open_native_dialog,
)


class _FakeWindow:
    def __init__(self):
        self.calls = []
        self.deck_chooser = types.SimpleNamespace(selected_deck_id=None)

    def search_for(self, query):
        self.calls.append(("search_for", query))

    def show(self):
        self.calls.append(("show",))

    def raise_(self):
        self.calls.append(("raise_",))

    def activateWindow(self):
        self.calls.append(("activateWindow",))


class _FakeDecks:
    def __init__(self):
        self.selected = []

    def current(self):
        return {"id": 42, "name": "Current"}

    def select(self, did):
        self.selected.append(did)


class _FakeSearchService:
    def _build_anki_search_query(self, col, raw_q="", status="all", tag="all", deck_id="all", flag="all"):
        parts = []
        if raw_q:
            parts.append(raw_q)
        if status == "due":
            parts.append("is:due")
        if deck_id != "all":
            parts.append(f"did:{deck_id}")
        if tag != "all":
            parts.append(f'tag:"{tag}"')
        if flag != "all":
            parts.append(f"flag:{flag}")
        return " ".join(parts)


class _FakeMw:
    def __init__(self):
        self.col = types.SimpleNamespace(decks=_FakeDecks())
        self.called = []

    def onBrowse(self):
        self.called.append("onBrowse")

    def onDeckOptions(self):
        self.called.append("onDeckOptions")

    def onStats(self):
        self.called.append("onStats")

    def onAddCard(self):
        self.called.append("onAddCard")

    def onPrefs(self):
        self.called.append("patched_onPrefs_MUST_NOT_RUN")

    def onAddons(self):
        self.called.append("onAddons")

    def onNoteTypes(self):
        self.called.append("onNoteTypes")


class TestNativeDialogs(unittest.TestCase):
    def _install_fake_aqt(self, opened_windows):
        fake_dialogs = types.ModuleType("aqt.dialogs")

        def _open(name, *args, **kwargs):
            win = _FakeWindow()
            opened_windows.append((name, args, kwargs, win))
            return win

        fake_dialogs.open = _open

        fake_deckoptions = types.ModuleType("aqt.deckoptions")
        deckopt_calls = []
        fake_deckoptions.show_options_for_deck = lambda did: deckopt_calls.append(did)

        return fake_dialogs, fake_deckoptions, deckopt_calls

    def test_valid_targets_list(self):
        self.assertEqual(
            set(VALID_NATIVE_DIALOG_TARGETS),
            {"browser", "deck_options", "stats", "add", "preferences", "addons", "notetypes"},
        )

    def test_unknown_target_and_missing_mw(self):
        res_bad = open_native_dialog(_FakeMw(), "nonexistent")
        self.assertFalse(res_bad["opened"])
        res_none = open_native_dialog(None, "browser")
        self.assertFalse(res_none["opened"])

    def test_browser_uses_structured_query(self):
        opened = []
        fake_dialogs, fake_deckoptions, _ = self._install_fake_aqt(opened)
        mw = _FakeMw()
        with mock.patch.dict(sys.modules, {"aqt.dialogs": fake_dialogs, "aqt.deckoptions": fake_deckoptions}):
            res = open_native_dialog(
                mw,
                "browser",
                data={"query": "hello", "status": "due", "tag": "vocab", "deckId": "7", "flag": "1"},
                search_service=_FakeSearchService(),
            )
        self.assertTrue(res["opened"])
        self.assertEqual(opened[0][0], "Browser")
        self.assertIn(("search_for", 'hello is:due did:7 tag:"vocab" flag:1'), opened[0][3].calls)
        self.assertIn(("show",), opened[0][3].calls)
        self.assertIn(("activateWindow",), opened[0][3].calls)

    def test_deck_options_prefers_show_options_for_deck(self):
        opened = []
        fake_dialogs, fake_deckoptions, deckopt_calls = self._install_fake_aqt(opened)
        mw = _FakeMw()
        with mock.patch.dict(sys.modules, {"aqt.dialogs": fake_dialogs, "aqt.deckoptions": fake_deckoptions}):
            res = open_native_dialog(mw, "deck_options", data={"deckId": "123"})
        self.assertTrue(res["opened"])
        self.assertEqual(deckopt_calls, [123])

    def test_deck_options_falls_back_to_current_deck(self):
        opened = []
        fake_dialogs, fake_deckoptions, deckopt_calls = self._install_fake_aqt(opened)
        mw = _FakeMw()
        with mock.patch.dict(sys.modules, {"aqt.dialogs": fake_dialogs, "aqt.deckoptions": fake_deckoptions}):
            res = open_native_dialog(mw, "deck_options", data={})
        self.assertTrue(res["opened"])
        self.assertEqual(deckopt_calls, [42])

    def test_stats_and_add_and_addons_and_notetypes(self):
        opened = []
        fake_dialogs, fake_deckoptions, _ = self._install_fake_aqt(opened)
        mw = _FakeMw()
        with mock.patch.dict(sys.modules, {"aqt.dialogs": fake_dialogs, "aqt.deckoptions": fake_deckoptions}):
            self.assertTrue(open_native_dialog(mw, "stats", data={"deckId": "9"})["opened"])
            self.assertTrue(open_native_dialog(mw, "add", data={"deckId": "11"})["opened"])
            self.assertTrue(open_native_dialog(mw, "addons")["opened"])
            self.assertTrue(open_native_dialog(mw, "notetypes")["opened"])
        self.assertEqual(mw.col.decks.selected, [9])
        self.assertEqual([item[0] for item in opened], ["NewDeckStats", "AddCards", "AddonsDialog", "Models"])
        self.assertEqual(opened[1][3].deck_chooser.selected_deck_id, 11)

    def test_preferences_calls_orig_on_prefs_not_patched_mw_method(self):
        opened = []
        fake_dialogs, fake_deckoptions, _ = self._install_fake_aqt(opened)
        mw = _FakeMw()
        orig_calls = []
        with mock.patch.dict(sys.modules, {"aqt.dialogs": fake_dialogs, "aqt.deckoptions": fake_deckoptions}):
            res = open_native_dialog(
                mw,
                "preferences",
                orig_on_prefs=lambda: orig_calls.append("orig_ok") or _FakeWindow(),
            )
        self.assertTrue(res["opened"])
        self.assertEqual(orig_calls, ["orig_ok"])
        self.assertNotIn("patched_onPrefs_MUST_NOT_RUN", mw.called)

    def test_browser_fallback_when_dialogs_unavailable(self):
        mw = _FakeMw()
        with mock.patch("anki_modern_os.bridge.native_dialogs._import_dialogs_module", return_value=None):
            res = open_native_dialog(mw, "browser")
        self.assertTrue(res["opened"])
        self.assertEqual(mw.called, ["onBrowse"])


if __name__ == "__main__":
    unittest.main()

# -*- coding: utf-8 -*-
"""Unit tests for the non-intrusive native single-card editor controller & router action."""

from __future__ import annotations

import json
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import patch

ADDON_ROOT = Path(__file__).resolve().parent.parent
if str(ADDON_ROOT) not in sys.path:
    sys.path.insert(0, str(ADDON_ROOT))

from bridge.native_editor import (  # noqa: E402
    NativeEditorController,
    resolve_native_editor_classes,
    resolve_native_editor_title,
)
from bridge.router import BridgeRouter  # noqa: E402


class _FakeNote:
    def __init__(self, nid: int):
        self.id = nid


class _FakeCard:
    def __init__(self, cid: int, nid: int):
        self.id = cid
        self.nid = nid
        self._note = _FakeNote(nid)

    def note(self):
        return self._note


class _FakeCol:
    def __init__(self):
        self.cards = {101: _FakeCard(101, 201), 102: _FakeCard(102, 202)}
        self.notes = {201: self.cards[101]._note, 202: self.cards[102]._note}

    def get_card(self, cid: int):
        return self.cards[cid]

    def get_note(self, nid: int):
        return self.notes[nid]


class _FakeEditor:
    def __init__(self):
        self.card = None
        self.note = None
        self.save_calls = 0

    def call_after_note_saved(self, cb):
        self.save_calls += 1
        cb()


class _FakeDialog:
    def __init__(self, mw, editor_cls, editor_mode, title, on_closed):
        self.mw = mw
        self.editor_cls = editor_cls
        self.editor_mode = editor_mode
        self.title = title
        self._on_closed = on_closed
        self.editor = _FakeEditor()
        self.loaded = []
        self.visible = False
        self.raised = 0
        self.activated = 0

    def load_target(self, note, card, card_id, note_id, queued_sibling_card_ids):
        self.editor.card = card
        self.editor.note = note
        self.loaded.append((card_id, note_id, list(queued_sibling_card_ids)))

    def show(self):
        self.visible = True

    def isVisible(self):
        return self.visible

    def raise_(self):
        self.raised += 1

    def activateWindow(self):
        self.activated += 1

    def close(self):
        self.visible = False
        cid, nid, sibs = self.loaded[-1] if self.loaded else (0, 0, [])
        self._on_closed(cid, nid, sibs)


class NativeEditorTests(unittest.TestCase):
    def test_prefers_legacy_editor_on_anki_26(self):
        fake_legacy = types.ModuleType("aqt.editor_legacy")
        fake_legacy.Editor = type("LegacyEditor", (), {})
        fake_legacy.EditorMode = type("EditorMode", (), {"EDIT_CURRENT": 1})

        fake_new = types.ModuleType("aqt.editor")
        fake_new.NewEditor = type("NewEditor", (), {})

        def fake_import(name):
            if name == "aqt.editor_legacy":
                return fake_legacy
            if name == "aqt.editor":
                return fake_new
            raise ImportError(name)

        with patch("bridge.native_editor.importlib.import_module", side_effect=fake_import):
            cls, mode, is_legacy = resolve_native_editor_classes()

        self.assertIs(cls, fake_legacy.Editor)
        self.assertIs(mode, fake_legacy.EditorMode)
        self.assertTrue(is_legacy)

    def test_open_reuse_and_close_lifecycle(self):
        col = _FakeCol()
        mw = types.SimpleNamespace(col=col)
        closed_events = []
        created_dialogs = []

        def factory(mw_arg, editor_cls, editor_mode, title, on_closed):
            dlg = _FakeDialog(mw_arg, editor_cls, editor_mode, title, on_closed)
            created_dialogs.append(dlg)
            return dlg

        ctrl = NativeEditorController(
            mw_getter=lambda: mw,
            on_closed=lambda cid, nid, sibs: closed_events.append((cid, nid, sibs)),
            dialog_factory=factory,
            editor_resolver=lambda: (object, object, True),
        )

        res1 = ctrl.open_note(
            card_id="101",
            note_id="201",
            queued_sibling_card_ids=["109", "bad"],
            lang="zh-CN",
        )
        self.assertTrue(res1["opened"])
        self.assertFalse(res1["reused"])
        self.assertTrue(res1["legacyCompatible"])
        self.assertEqual(len(created_dialogs), 1)
        self.assertTrue(ctrl.is_open)
        self.assertEqual(created_dialogs[0].title, resolve_native_editor_title("zh-CN"))
        self.assertEqual(created_dialogs[0].editor.card.id, 101)
        self.assertEqual(created_dialogs[0].loaded[-1], (101, 201, ["109"]))

        # Opening a second note while open saves current edits and reuses the dialog.
        res2 = ctrl.open_note(card_id="102", note_id="202", lang="zh-CN")
        self.assertTrue(res2["opened"])
        self.assertTrue(res2["reused"])
        self.assertEqual(len(created_dialogs), 1)
        self.assertEqual(created_dialogs[0].editor.save_calls, 1)
        self.assertEqual(created_dialogs[0].loaded[-1], (102, 202, []))

        ctrl.close_if_open()
        self.assertFalse(ctrl.is_open)
        self.assertEqual(closed_events, [(102, 202, [])])

    def test_router_dispatches_open_native_editor(self):
        received = []
        router = BridgeRouter(
            col_getter=lambda: None,
            mw_getter=lambda: None,
            open_native_editor_callback=lambda payload: (
                received.append(payload) or {"opened": True, "cardId": payload.get("cardId")}
            ),
        )
        raw = router.handle_pycmd(
            'modern_anki:{"action":"open_native_editor","data":{"cardId":"101","noteId":"201"}}'
        )
        parsed = json.loads(raw)
        self.assertEqual(parsed["status"], "success")
        self.assertTrue(parsed["data"]["opened"])
        self.assertEqual(received, [{"cardId": "101", "noteId": "201"}])


if __name__ == "__main__":
    unittest.main()

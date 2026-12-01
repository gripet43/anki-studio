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
    _save_editor_then,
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
        self._card_id = int(card_id or 0)
        self._note_id = int(note_id or 0)
        self._queued_sibling_card_ids = list(queued_sibling_card_ids or [])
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

    def test_save_editor_then_watchdog_fires_once_and_cancel_aborts(self):
        class _HangingEditor:
            def call_after_note_saved(self, cb):
                # Simulates JS callback never arriving
                self._dropped_cb = cb

        scheduled = []

        def fake_timer_factory(ms, on_timeout):
            entry = {"ms": ms, "cb": on_timeout, "cancelled": False}
            scheduled.append(entry)
            return lambda: entry.__setitem__("cancelled", True)

        fired = []
        _save_editor_then(
            _HangingEditor(),
            lambda: fired.append("closed"),
            timeout_ms=1500,
            timer_factory=fake_timer_factory,
        )
        self.assertEqual(len(scheduled), 1)
        self.assertEqual(fired, [])
        # Fire watchdog timeout -> callback runs once & cancels timer handle
        scheduled[0]["cb"]()
        scheduled[0]["cb"]()
        self.assertEqual(fired, ["closed"])
        self.assertTrue(scheduled[0]["cancelled"])

        # Cancelling explicitly prevents later watchdog or late save callback from firing
        fired2 = []
        ed = _HangingEditor()
        cancel_fn = _save_editor_then(
            ed,
            lambda: fired2.append("closed"),
            timeout_ms=1500,
            timer_factory=fake_timer_factory,
        )
        cancel_fn()
        ed._dropped_cb()
        scheduled[1]["cb"]()
        self.assertEqual(fired2, [])
        self.assertTrue(scheduled[1]["cancelled"])

    def test_force_close_drops_stale_callback_and_open_skips_closing_dialog(self):
        col = _FakeCol()
        mw = types.SimpleNamespace(col=col)
        closed_events = []
        created_dialogs = []

        class _ForceableDialog(_FakeDialog):
            def __init__(self, *args):
                super().__init__(*args)
                self._closing = False
                self._cleaned_up = False
                self.force_closed_args = []

            def force_close(self, *, suppress_on_closed=True):
                self.force_closed_args.append(suppress_on_closed)
                self.visible = False
                self._cleaned_up = True
                if not suppress_on_closed:
                    cid, nid, sibs = self.loaded[-1] if self.loaded else (0, 0, [])
                    self._on_closed(cid, nid, sibs)

        def factory(mw_arg, editor_cls, editor_mode, title, on_closed):
            dlg = _ForceableDialog(mw_arg, editor_cls, editor_mode, title, on_closed)
            created_dialogs.append(dlg)
            return dlg

        ctrl = NativeEditorController(
            mw_getter=lambda: mw,
            on_closed=lambda cid, nid, sibs: closed_events.append((cid, nid, sibs)),
            dialog_factory=factory,
            editor_resolver=lambda: (object, object, True),
        )

        ctrl.open_note(card_id="101", note_id="201")
        dlg1 = created_dialogs[0]
        self.assertTrue(ctrl.is_open)

        # Simulate profile_will_close forcing close
        ctrl.close_if_open(force=True)
        self.assertFalse(ctrl.is_open)
        self.assertEqual(dlg1.force_closed_args, [True])
        self.assertEqual(closed_events, [])

        # A stale late on_closed from dlg1 must be dropped
        dlg1._on_closed(101, 201, [])
        self.assertEqual(closed_events, [])

        # Opening while a dialog is mid-_closing must spawn a fresh dialog, not reuse the dying one
        ctrl.open_note(card_id="101", note_id="201")
        dlg2 = created_dialogs[1]
        dlg2._closing = True
        res = ctrl.open_note(card_id="102", note_id="202")
        self.assertTrue(res["opened"])
        self.assertFalse(res["reused"])
        self.assertEqual(len(created_dialogs), 3)

    def test_reuse_invokes_on_note_saved_for_previous_note(self):
        col = _FakeCol()
        mw = types.SimpleNamespace(col=col)
        saved_events = []

        ctrl = NativeEditorController(
            mw_getter=lambda: mw,
            on_closed=lambda *_: None,
            on_note_saved=lambda cid, nid, sibs: saved_events.append((cid, nid, sibs)),
            dialog_factory=lambda *args: _FakeDialog(*args),
            editor_resolver=lambda: (object, object, True),
        )
        ctrl.open_note(card_id="101", note_id="201", queued_sibling_card_ids=["109"])
        ctrl.open_note(card_id="102", note_id="202")
        self.assertEqual(saved_events, [(101, 201, ["109"])])

    def test_save_share_card_png_preserves_dotted_filename(self):
        import base64
        import tempfile

        png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
        data_url = "data:image/png;base64," + base64.b64encode(png_bytes).decode("ascii")

        with tempfile.TemporaryDirectory(prefix="anki_share_png_") as td:
            chosen_prefix = str(Path(td) / "stats.v1.9")

            fake_qt = types.ModuleType("aqt.qt")
            fake_qt.QFileDialog = type(
                "QFileDialog",
                (),
                {"getSaveFileName": staticmethod(lambda *_args: (chosen_prefix, "PNG"))},
            )
            fake_qt.QApplication = type(
                "QApplication", (), {"instance": staticmethod(lambda: object())}
            )
            fake_aqt = types.ModuleType("aqt")
            fake_aqt.qt = fake_qt

            router = BridgeRouter(col_getter=lambda: None, mw_getter=lambda: None)
            with patch.dict(sys.modules, {"aqt": fake_aqt, "aqt.qt": fake_qt}), patch(
                "bridge.router.Path.home", return_value=Path(td)
            ):
                res = router.action_save_share_card_png(
                    {"dataUrl": data_url, "filename": "stats.v1.9.png", "language": "en"}
                )

            expected = Path(f"{chosen_prefix}.png")
            self.assertTrue(res["saved"])
            self.assertEqual(Path(res["path"]), expected)
            self.assertTrue(expected.is_file())
            self.assertEqual(expected.read_bytes(), png_bytes)

    def test_build_card_refresh_payload_emits_pruned_card_ids_on_deletion(self):
        col = _FakeCol()
        router = BridgeRouter(col_getter=lambda: col, mw_getter=lambda: None)
        router.review_service._serialize_review_card = (
            lambda _col, cid, lang=None: None if cid == 999 else {"id": str(cid)}
        )
        router.search_service._serialize_library_card = (
            lambda _col, cid, **kwargs: None if cid == 999 else {"id": str(cid)}
        )

        # Deleted sibling 999 alongside existing card 101
        payload_sib = router.build_card_refresh_payload(
            card_id="101", note_id="201", queued_sibling_card_ids=["999"]
        )
        self.assertEqual(payload_sib.get("prunedCardIds"), ["999"])

        # Deleted base card 999
        def fake_get_card(cid: int):
            if cid == 999:
                return None
            return col.cards[cid]

        col.get_card = fake_get_card
        payload_base = router.build_card_refresh_payload(card_id="999", note_id="201")
        self.assertEqual(payload_base.get("prunedCardIds"), ["999"])

        # Existing card returns serialized reviewCard and libraryCard without pruning
        payload_ok = router.build_card_refresh_payload(card_id="101", note_id="201")
        self.assertEqual(payload_ok.get("reviewCard"), {"id": "101"})
        self.assertEqual(payload_ok.get("libraryCard"), {"id": "101"})
        self.assertIsNone(payload_ok.get("prunedCardIds"))

    def test_share_card_ipc_size_guard_clipboard_and_headless_qt(self):
        import base64
        import bridge.router as br

        png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
        data_url = "data:image/png;base64," + base64.b64encode(png_bytes).decode("ascii")
        oversized_url = "data:image/png;base64," + ("A" * (br.MAX_SHARE_CARD_B64_CHARS + 4))

        router = BridgeRouter(col_getter=lambda: None, mw_getter=lambda: None)

        # Oversize rejection for save and clipboard
        save_big = router.action_save_share_card_png({"dataUrl": oversized_url})
        self.assertFalse(save_big["saved"])
        self.assertEqual(save_big["error"], "Image too large")

        copy_big = router.action_copy_image_to_clipboard({"dataUrl": oversized_url})
        self.assertFalse(copy_big["copied"])
        self.assertEqual(copy_big["error"], "Image too large")

        # Headless Qt guard returns unsupported=True instead of touching QFileDialog / clipboard
        fake_headless_qt = types.ModuleType("aqt.qt")
        fake_headless_qt.QFileDialog = type(
            "QFileDialog", (), {"getSaveFileName": staticmethod(lambda *_a: ("", ""))}
        )
        fake_headless_qt.QApplication = type(
            "QApplication", (), {"instance": staticmethod(lambda: None)}
        )
        fake_headless_qt.QGuiApplication = type(
            "QGuiApplication", (), {"instance": staticmethod(lambda: None)}
        )
        fake_headless_qt.QImage = type("QImage", (), {})
        fake_aqt = types.ModuleType("aqt")
        fake_aqt.qt = fake_headless_qt

        with patch.dict(sys.modules, {"aqt": fake_aqt, "aqt.qt": fake_headless_qt}):
            res_save_headless = router.action_save_share_card_png({"dataUrl": data_url})
            res_copy_headless = router.action_copy_image_to_clipboard({"dataUrl": data_url})
        self.assertEqual(res_save_headless, {"saved": False, "unsupported": True})
        self.assertEqual(res_copy_headless, {"copied": False, "unsupported": True})

        # Clipboard happy path with valid QImage & active QGuiApplication
        copied_images = []

        class _FakeImg:
            def isNull(self):
                return False

        class _FakeClip:
            def setImage(self, img):
                copied_images.append(img)

        fake_active_qt = types.ModuleType("aqt.qt")
        fake_active_qt.QGuiApplication = type(
            "QGuiApplication",
            (),
            {
                "instance": staticmethod(lambda: object()),
                "clipboard": staticmethod(lambda: _FakeClip()),
            },
        )
        fake_active_qt.QImage = type(
            "QImage", (), {"fromData": staticmethod(lambda _b, _fmt: _FakeImg())}
        )
        fake_active_aqt = types.ModuleType("aqt")
        fake_active_aqt.qt = fake_active_qt

        with patch.dict(sys.modules, {"aqt": fake_active_aqt, "aqt.qt": fake_active_qt}):
            res_copy_ok = router.action_copy_image_to_clipboard({"dataUrl": data_url})
        self.assertEqual(res_copy_ok, {"copied": True})
        self.assertEqual(len(copied_images), 1)


if __name__ == "__main__":
    unittest.main()

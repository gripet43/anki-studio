# -*- coding: utf-8 -*-
"""Regression tests for GitHub Issue #9 fixes:

1. `_make_modern_on_prefs` never forwards Qt's QAction.triggered(bool) arg to 0-arg AnkiQt.onPrefs(self).
2. `DeckService.get_dashboard` exposes `currentDeckId` from `col.decks.current()` (including deep sub-decks).
3. `ReviewService.get_review_queue` surfaces an explicit `error` when scheduled cards exist but all fail serialization.
4. `ReviewService._serialize_review_card` auto-routes JS-populated blank-front templates to Compat Mode (`needsSandbox=True`).
"""

from __future__ import annotations

import os
import tempfile
import unittest
from types import SimpleNamespace

from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

from anki_modern_os import _make_modern_on_prefs  # noqa: E402
from anki_modern_os.bridge.deck_service import DeckService  # noqa: E402
from anki_modern_os.bridge.review_service import ReviewService  # noqa: E402


class TestOnPrefsWrapper(unittest.TestCase):
    def test_zero_arg_bound_on_prefs_ignores_qt_checked_bool(self):
        calls = []
        emitted = []

        class FakeAnkiQt:
            def onPrefs(self):
                calls.append("native_prefs")
                return "opened"

        class FakeHost:
            is_modern_visible = False

            def _emit_js_event(self, event, payload):
                emitted.append((event, payload))

        mw = FakeAnkiQt()
        host = FakeHost()
        wrapped = _make_modern_on_prefs(mw.onPrefs, host)

        # Native UI visible: QAction.triggered(bool) passes `False`
        self.assertEqual(wrapped(False), "opened")
        self.assertEqual(wrapped(True), "opened")
        self.assertEqual(wrapped(), "opened")
        self.assertEqual(len(calls), 3)
        self.assertEqual(emitted, [])

        # Modern UI visible: emits open-settings without calling native onPrefs
        host.is_modern_visible = True
        self.assertIsNone(wrapped(False))
        self.assertEqual(len(calls), 3)
        self.assertEqual(emitted, [("anki:open-settings", {})])

    def test_wrapper_preserves_positional_args_if_orig_accepts_them(self):
        received = []

        class CustomAnkiQt:
            def onPrefs(self, tab=None):
                received.append(tab)
                return tab

        class FakeHost:
            is_modern_visible = False

            def _emit_js_event(self, event, payload):
                pass

        wrapped = _make_modern_on_prefs(CustomAnkiQt().onPrefs, FakeHost())
        self.assertEqual(wrapped("review"), "review")
        self.assertEqual(received, ["review"])


class TestDashboardCurrentDeckIdAndQueueError(unittest.TestCase):
    def test_dashboard_returns_deep_subdeck_current_deck_id(self):
        try:
            from anki.collection import Collection
        except Exception:
            self.skipTest("anki package not available in this Python environment")

        with tempfile.TemporaryDirectory() as td:
            col = Collection(os.path.join(td, "col.anki2"))
            try:
                n4_id = col.decks.id("Language Learning::JLPT::N1::N2::N3::N4")
                col.decks.select(n4_id)
                svc = DeckService(col_getter=lambda: col, config_getter=lambda: {})
                dash = svc.get_dashboard({"language": "en"})
                self.assertEqual(dash.get("currentDeckId"), str(n4_id))
            finally:
                col.close()

    def test_get_review_queue_surfaces_error_when_all_scheduled_cards_fail_serialization(self):
        class FakeQueued:
            cards = [SimpleNamespace(card=SimpleNamespace(id=101))]

        class FakeSched:
            today = 10
            day_cutoff = 9999999999

            def get_queued_cards(self, fetch_limit=100):
                return FakeQueued()

        class FakeDecks:
            def select(self, did):
                pass

        class FakeCol:
            sched = FakeSched()
            decks = FakeDecks()

            def get_card(self, cid):
                raise RuntimeError("corrupt template state")

        svc = ReviewService(col_getter=lambda: FakeCol(), lang_getter=lambda: "en")
        res = svc.get_review_queue({"deckId": "42"})
        self.assertEqual(res["cards"], [])
        self.assertEqual(res["totalDue"], 1)
        self.assertIn("corrupt template state", res.get("error", ""))

    def test_js_populated_blank_front_triggers_needs_sandbox(self):
        try:
            from anki.collection import Collection
        except Exception:
            self.skipTest("anki package not available in this Python environment")

        with tempfile.TemporaryDirectory() as td:
            col = Collection(os.path.join(td, "col.anki2"))
            try:
                did = col.decks.id("Japanese")
                mm = col.models
                model = mm.new("JS Kanji Blank Front")
                mm.add_field(model, mm.new_field("Kanji"))
                mm.add_field(model, mm.new_field("Meaning"))
                tmpl = mm.new_template("Card 1")
                tmpl["qfmt"] = (
                    '<div id="front-root"></div>'
                    '<script>document.getElementById("front-root").textContent = "{{Kanji}}";</script>'
                )
                tmpl["afmt"] = "{{FrontSide}}<hr id=answer><div>{{Meaning}}</div>"
                mm.add_template(model, tmpl)
                mm.add(model)

                note = col.new_note(model)
                note["Kanji"] = "訓"
                note["Meaning"] = "reading / instruction"
                col.add_note(note, did)
                cid = note.cards()[0].id

                svc = ReviewService(col_getter=lambda: col, lang_getter=lambda: "en")
                card_payload = svc._serialize_review_card(col, cid, "en", False)
                self.assertIsNotNone(card_payload)
                self.assertTrue(
                    card_payload["needsSandbox"],
                    "JS-populated blank-front template must auto-route to Compat Mode",
                )
            finally:
                col.close()


if __name__ == "__main__":
    unittest.main()

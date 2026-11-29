# -*- coding: utf-8 -*-
"""
Real Anki 26 FSRS End-to-End Test Suite for Issues #6 & #7:
Verifies unified Library Custom Study (`preset="library"`) against the genuine
Anki 26 Rust FSRS scheduler (`anki.collection.Collection` with `fsrs=True`):
  1. New card learning steps (`1m -> 10m -> graduate`), FSRS initialization,
     scoped `onlyIntradayLearning` continuation without deck leakage, and dashboard stats.
  2. Due review cards: Good increases FSRS stability/interval; Again lapses into
     intraday relearning with lower stability & higher difficulty, then re-graduates.
  3. Ahead / early review cards: FSRS honors actual elapsed days (`ivl_early < ivl_ontime`,
     `stability_early <= stability_ontime`) without creating any filtered deck.
  4. Multi-cloze siblings with `bury_new=True` and exhausted `new.perDay=0`:
     both siblings schedule cleanly under FSRS and complete learning steps.
  5. `libraryFilter` mode end-to-end on real SQLite collection (excludes suspended,
     updates real FSRS and `todayStats.completed`).
  6. Preview mode (`isPreviewOnly=True`): guarantees zero revlog & zero FSRS mutation.
  7. Native `undo_last_action()`: restores exact FSRS stability, difficulty, queue,
     lapses, due, ivl, and revlog count.
"""

from __future__ import annotations

import sys
import tempfile
import time
import unittest
from pathlib import Path

_TESTS_DIR = str(Path(__file__).resolve().parent)
if _TESTS_DIR not in sys.path:
    sys.path.insert(0, _TESTS_DIR)

from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

try:
    from anki.cards import FSRSMemoryState  # type: ignore
    from anki.collection import Collection  # type: ignore

    HAS_REAL_ANKI = True
except Exception:
    FSRSMemoryState = None  # type: ignore
    Collection = None  # type: ignore
    HAS_REAL_ANKI = False

from anki_modern_os.bridge.router import BridgeRouter  # noqa: E402


@unittest.skipUnless(HAS_REAL_ANKI, "Requires real Anki Python environment with FSRS backend")
class TestCustomStudyRealFSRS(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self._revlog_seq = 0
        self.col = Collection(str(Path(self._tmpdir.name) / "fsrs_custom_study.anki2"))
        # Backdate collection creation by 60 days so `col.sched.today == 60` and
        # Anki's Rust FSRS scheduler computes genuine non-saturated elapsed days
        # (`today - (due - ivl)`) for due, early, and overdue review cards.
        old_crt = int(time.time()) - 60 * 86400
        self.col.crt = old_crt
        self.col.db.execute("UPDATE col SET crt = ?", old_crt)
        self.col.set_config("fsrs", True)
        dconf = self.col.decks.config_dict_for_deck_id(1)
        dconf["new"]["delays"] = [1.0, 10.0]
        dconf["lapse"]["delays"] = [10.0]
        dconf["desiredRetention"] = 0.9
        self.col.decks.save(dconf)

        self.router = BridgeRouter(
            col_getter=lambda: self.col,
            mw_getter=lambda: None,
            config_getter=lambda: {},
            config_writer=lambda _u: {},
        )
        self.rev = self.router.review_service
        self.deck_svc = self.router.deck_service

    def tearDown(self):
        try:
            self.col.close()
        finally:
            self._tmpdir.cleanup()

    def _add_basic(self, front: str, back: str = "Ans", tags: list[str] | None = None, did: int = 1) -> int:
        model = self.col.models.by_name("Basic")
        note = self.col.new_note(model)
        note["Front"] = front
        note["Back"] = back
        if tags:
            note.tags = list(tags)
        self.col.add_note(note, did)
        return int(note.card_ids()[0])

    def _add_cloze(self, text: str, tags: list[str] | None = None, did: int = 1) -> list[int]:
        model = self.col.models.by_name("Cloze")
        note = self.col.new_note(model)
        note["Text"] = text
        if tags:
            note.tags = list(tags)
        self.col.add_note(note, did)
        return sorted(int(c) for c in note.card_ids())

    def _make_mature_fsrs_card(
        self,
        front: str,
        *,
        ivl: int,
        due_offset: int,
        stability: float,
        difficulty: float,
        tags: list[str] | None = None,
    ) -> int:
        cid = self._add_basic(front, f"Back {front}", tags=tags)
        card = self.col.get_card(cid)
        card.type = 2
        card.queue = 2
        card.reps = 3
        card.ivl = ivl
        card.due = self.col.sched.today + due_offset
        card.memory_state = FSRSMemoryState(stability=stability, difficulty=difficulty)
        self.col.update_card(card)

        elapsed_days = max(1, ivl - due_offset)
        self._revlog_seq += 1
        revlog_ts_ms = int((time.time() - elapsed_days * 86400) * 1000) + self._revlog_seq
        self.col.db.execute(
            "INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) "
            "VALUES (?, ?, -1, 3, ?, ?, 2500, 2000, 1)",
            revlog_ts_ms,
            cid,
            ivl,
            max(1, ivl // 2),
        )
        return cid

    def _assert_zero_filtered_decks(self):
        dyn_decks = [d for d in self.col.decks.all() if int(d.get("dyn", 0) or 0) != 0]
        self.assertEqual(dyn_decks, [], "Custom Study must never create temporary or permanent filtered decks")

    def test_01_new_card_learning_steps_fsrs_initialization_and_scoped_graduation(self):
        target_cid = self._add_basic("Target New Card")
        other_cids = [self._add_basic(f"Unrelated Deck Card {i}") for i in range(3)]

        started = self.rev.start_custom_study(
            {
                "preset": "library",
                "cardIds": [str(target_cid)],
                "sortOrder": "keep_order",
                "limit": "all",
                "isPreviewOnly": False,
            }
        )
        self.assertTrue(started["success"])
        self.assertFalse(started["isPreviewOnly"])
        self.assertEqual(started["cardIds"], [str(target_cid)])
        self.assertEqual(started["breakdown"], {"new": 1, "learning": 0, "dueReview": 0, "aheadReview": 0, "skippedSuspended": 0})

        # Step 1: 1st Good -> intraday learning step (10m) with initialized FSRS memory state
        ans1 = self.rev.answer_card({"cardId": str(target_cid), "ease": 3, "elapsedMs": 2400, "isPreviewOnly": False})
        self.assertTrue(ans1["answered"])
        self.assertEqual(ans1["updatedQueue"], 1)
        self.assertIn("predictions", ans1)

        c_step1 = self.col.get_card(target_cid)
        self.assertEqual(c_step1.queue, 1)
        self.assertEqual(c_step1.type, 1)
        self.assertIsNotNone(c_step1.memory_state)
        self.assertGreater(c_step1.memory_state.stability, 0.0)
        self.assertGreaterEqual(c_step1.memory_state.difficulty, 1.0)
        self.assertLessEqual(c_step1.memory_state.difficulty, 10.0)

        # Scoped continuation returns ONLY target_cid and NEVER pulls unrelated deck cards
        cont1 = self.rev.get_review_queue(
            {"deckId": "1", "cardIds": [str(target_cid)], "onlyIntradayLearning": True, "limit": 50}
        )
        self.assertEqual([c["id"] for c in cont1["cards"]], [str(target_cid)])
        for other in other_cids:
            self.assertNotIn(str(other), [c["id"] for c in cont1["cards"]])

        # Step 2: 2nd Good -> graduates cleanly to Review (queue=2, ivl>=1)
        ans2 = self.rev.answer_card({"cardId": str(target_cid), "ease": 3, "elapsedMs": 1900, "isPreviewOnly": False})
        self.assertTrue(ans2["answered"])
        self.assertEqual(ans2["updatedQueue"], 2)

        c_grad = self.col.get_card(target_cid)
        self.assertEqual(c_grad.queue, 2)
        self.assertEqual(c_grad.type, 2)
        self.assertGreaterEqual(c_grad.ivl, 1)
        self.assertEqual(c_grad.due, self.col.sched.today + c_grad.ivl)
        self.assertGreater(c_grad.memory_state.stability, 0.0)

        # Scoped continuation is now empty (clean session completion)
        cont2 = self.rev.get_review_queue(
            {"deckId": "1", "cardIds": [str(target_cid)], "onlyIntradayLearning": True, "limit": 50}
        )
        self.assertEqual(cont2["cards"], [])

        # Revlog & Dashboard stats accurately reflect both answers
        revlog_count = self.col.db.scalar("SELECT count(*) FROM revlog WHERE cid = ?", target_cid)
        self.assertEqual(revlog_count, 2)
        dash = self.deck_svc.get_dashboard({"language": "en"})
        self.assertEqual(dash["todayStats"]["completed"], 2)
        self._assert_zero_filtered_decks()

    def test_02_due_review_good_grows_stability_and_again_lapses_to_relearning(self):
        good_cid = self._make_mature_fsrs_card("Due Good", ivl=10, due_offset=0, stability=10.0, difficulty=5.0)
        lapse_cid = self._make_mature_fsrs_card("Due Again", ivl=10, due_offset=0, stability=10.0, difficulty=5.0)

        # Good on due review card grows FSRS stability & advances interval
        ans_good = self.rev.answer_card({"cardId": str(good_cid), "ease": 3, "elapsedMs": 2000, "isPreviewOnly": False})
        self.assertTrue(ans_good["answered"])
        c_good = self.col.get_card(good_cid)
        self.assertEqual(c_good.queue, 2)
        self.assertGreater(c_good.ivl, 10)
        self.assertGreater(c_good.memory_state.stability, 10.0)

        # Again on due review card drops FSRS stability, raises difficulty, enters relearning (queue=1)
        ans_again = self.rev.answer_card({"cardId": str(lapse_cid), "ease": 1, "elapsedMs": 3200, "isPreviewOnly": False})
        self.assertTrue(ans_again["answered"])
        self.assertEqual(ans_again["updatedQueue"], 1)
        self.assertIn("predictions", ans_again)
        c_lapse = self.col.get_card(lapse_cid)
        self.assertEqual(c_lapse.queue, 1)
        self.assertEqual(c_lapse.type, 3)
        self.assertEqual(c_lapse.lapses, 1)
        self.assertLess(c_lapse.memory_state.stability, 10.0)
        self.assertGreater(c_lapse.memory_state.difficulty, 5.0)

        # Scoped continuation brings back ONLY the lapsed relearning card
        cont = self.rev.get_review_queue(
            {"deckId": "1", "cardIds": [str(good_cid), str(lapse_cid)], "onlyIntradayLearning": True}
        )
        self.assertEqual([c["id"] for c in cont["cards"]], [str(lapse_cid)])

        # Passing relearning graduates lapse_cid back to queue=2
        ans_regrad = self.rev.answer_card({"cardId": str(lapse_cid), "ease": 3, "elapsedMs": 1800, "isPreviewOnly": False})
        self.assertTrue(ans_regrad["answered"])
        self.assertEqual(ans_regrad["updatedQueue"], 2)
        self.assertEqual(self.col.get_card(lapse_cid).queue, 2)

        cont_done = self.rev.get_review_queue(
            {"deckId": "1", "cardIds": [str(good_cid), str(lapse_cid)], "onlyIntradayLearning": True}
        )
        self.assertEqual(cont_done["cards"], [])
        self._assert_zero_filtered_decks()

    def test_03_early_ontime_and_overdue_reviews_follow_strict_fsrs_stability_curve(self):
        # Three identical mature cards (ivl=20, S=20, D=5):
        # - early_cid:   due = today + 15  (5 days elapsed — reviewed 15d early)
        # - ontime_cid:  due = today       (20 days elapsed — reviewed on time)
        # - overdue_cid: due = today - 15  (35 days elapsed — reviewed 15d overdue)
        early_cid = self._make_mature_fsrs_card("Early Review", ivl=20, due_offset=15, stability=20.0, difficulty=5.0)
        ontime_cid = self._make_mature_fsrs_card("OnTime Review", ivl=20, due_offset=0, stability=20.0, difficulty=5.0)
        overdue_cid = self._make_mature_fsrs_card("Overdue Review", ivl=20, due_offset=-15, stability=20.0, difficulty=5.0)

        preview = self.rev.preview_custom_study(
            {"preset": "library", "cardIds": [str(early_cid), str(ontime_cid), str(overdue_cid)], "limit": "all"}
        )
        self.assertEqual(
            preview["breakdown"],
            {"new": 0, "learning": 0, "dueReview": 2, "aheadReview": 1, "skippedSuspended": 0},
        )

        self.rev.answer_card({"cardId": str(early_cid), "ease": 3, "elapsedMs": 2000, "isPreviewOnly": False})
        self.rev.answer_card({"cardId": str(ontime_cid), "ease": 3, "elapsedMs": 2000, "isPreviewOnly": False})
        self.rev.answer_card({"cardId": str(overdue_cid), "ease": 3, "elapsedMs": 2000, "isPreviewOnly": False})

        c_early = self.col.get_card(early_cid)
        c_ontime = self.col.get_card(ontime_cid)
        c_overdue = self.col.get_card(overdue_cid)

        for c in (c_early, c_ontime, c_overdue):
            self.assertEqual(c.queue, 2)
            self.assertEqual(c.due, self.col.sched.today + c.ivl)

        # Genuine FSRS-6 retrievability curve: S_early < S_ontime < S_overdue, ivl_early < ivl_ontime < ivl_overdue
        self.assertGreater(c_early.memory_state.stability, 20.0)
        self.assertLess(c_early.memory_state.stability, c_ontime.memory_state.stability)
        self.assertLess(c_ontime.memory_state.stability, c_overdue.memory_state.stability)
        self.assertLess(c_early.ivl, c_ontime.ivl)
        self.assertLess(c_ontime.ivl, c_overdue.ivl)
        self._assert_zero_filtered_decks()

    def test_04_multi_cloze_siblings_succeed_with_bury_new_and_exhausted_daily_limit(self):
        # Exhaust daily new quota (perDay=0) AND enable sibling burying (bury=True)
        dconf = self.col.decks.config_dict_for_deck_id(1)
        dconf["new"]["perDay"] = 0
        dconf["new"]["bury"] = True
        self.col.decks.save(dconf)

        c1_id, c2_id = self._add_cloze("{{c1::Brouwer}} and {{c2::Kakutani}}")
        unrelated_cid = self._add_basic("Other card in same deck")

        started = self.rev.start_custom_study(
            {
                "preset": "library",
                "cardIds": [str(c1_id), str(c2_id)],
                "sortOrder": "keep_order",
                "limit": "all",
                "isPreviewOnly": False,
            }
        )
        self.assertEqual(started["cardIds"], [str(c1_id), str(c2_id)])

        # Answer c1 -> Anki sibling-buries c2 (queue=-2)
        a1 = self.rev.answer_card({"cardId": str(c1_id), "ease": 3, "elapsedMs": 1800, "isPreviewOnly": False})
        self.assertTrue(a1["answered"])
        self.assertEqual(self.col.get_card(c1_id).queue, 1)
        self.assertEqual(self.col.get_card(c2_id).queue, -2)

        # Answering c2 directly in the same selected session cleanly unburies & schedules it under FSRS
        a2 = self.rev.answer_card({"cardId": str(c2_id), "ease": 3, "elapsedMs": 1800, "isPreviewOnly": False})
        self.assertTrue(a2["answered"])
        self.assertEqual(a2["updatedQueue"], 1)
        self.assertEqual(self.col.get_card(c2_id).queue, 1)
        self.assertGreater(self.col.get_card(c2_id).memory_state.stability, 0.0)

        # Scoped continuation returns BOTH siblings despite new.perDay=0, excluding unrelated_cid
        cont = self.rev.get_review_queue(
            {"deckId": "1", "cardIds": [str(c1_id), str(c2_id)], "onlyIntradayLearning": True}
        )
        self.assertEqual(set(c["id"] for c in cont["cards"]), {str(c1_id), str(c2_id)})
        self.assertNotIn(str(unrelated_cid), [c["id"] for c in cont["cards"]])

        # Graduate both siblings
        self.rev.answer_card({"cardId": str(c1_id), "ease": 3, "elapsedMs": 1500, "isPreviewOnly": False})
        self.rev.answer_card({"cardId": str(c2_id), "ease": 3, "elapsedMs": 1500, "isPreviewOnly": False})
        self.assertEqual(self.col.get_card(c1_id).queue, 2)
        self.assertEqual(self.col.get_card(c2_id).queue, 2)
        self._assert_zero_filtered_decks()

    def test_05_library_filter_mode_real_fsrs_excludes_suspended_and_updates_stats(self):
        new_topo = self._add_basic("Topo New", tags=["topology"])
        due_topo = self._make_mature_fsrs_card("Topo Due", ivl=6, due_offset=0, stability=6.0, difficulty=4.5, tags=["topology"])
        susp_topo = self._add_basic("Topo Suspended", tags=["topology"])
        self.col.sched.suspend_cards([susp_topo])
        other_cid = self._add_basic("Unrelated Algebra", tags=["algebra"])

        # Clear revlog count baseline (due_topo had 1 setup review)
        baseline_completed = self.deck_svc.get_dashboard({"language": "en"})["todayStats"]["completed"]

        started = self.rev.start_custom_study(
            {
                "preset": "library",
                "libraryFilter": {
                    "query": "",
                    "status": "all",
                    "tag": "topology",
                    "deckId": "1",
                    "sortBy": "newest",
                },
                "sortOrder": "keep_order",
                "limit": "all",
                "isPreviewOnly": False,
            }
        )
        self.assertTrue(started["success"])
        self.assertEqual(set(started["cardIds"]), {str(new_topo), str(due_topo)})
        self.assertNotIn(str(susp_topo), started["cardIds"])
        self.assertNotIn(str(other_cid), started["cardIds"])
        self.assertEqual(started["breakdown"]["skippedSuspended"], 1)

        # Answer both matched cards with real FSRS
        self.rev.answer_card({"cardId": str(new_topo), "ease": 4, "elapsedMs": 1500, "isPreviewOnly": False})
        self.rev.answer_card({"cardId": str(due_topo), "ease": 3, "elapsedMs": 1800, "isPreviewOnly": False})

        self.assertEqual(self.col.get_card(new_topo).queue, 2)
        self.assertGreater(self.col.get_card(due_topo).memory_state.stability, 6.0)
        # Suspended card stays completely untouched
        self.assertEqual(self.col.get_card(susp_topo).queue, -1)
        self.assertEqual(self.col.db.scalar("SELECT count(*) FROM revlog WHERE cid = ?", susp_topo), 0)

        after_completed = self.deck_svc.get_dashboard({"language": "en"})["todayStats"]["completed"]
        self.assertEqual(after_completed, baseline_completed + 2)
        self._assert_zero_filtered_decks()

    def test_06_preview_only_mode_guarantees_zero_fsrs_and_zero_revlog_mutation(self):
        new_cid = self._add_basic("Preview New")
        mature_cid = self._make_mature_fsrs_card("Preview Mature", ivl=15, due_offset=5, stability=15.0, difficulty=5.2)

        def snap(cid: int):
            c = self.col.get_card(cid)
            ms = c.memory_state
            return (
                c.type,
                c.queue,
                c.due,
                c.ivl,
                c.reps,
                c.lapses,
                round(ms.stability, 4) if ms else None,
                round(ms.difficulty, 4) if ms else None,
                self.col.db.scalar("SELECT count(*) FROM revlog WHERE cid = ?", cid),
            )

        before_new = snap(new_cid)
        before_mature = snap(mature_cid)

        started = self.rev.start_custom_study(
            {"preset": "library", "cardIds": [str(new_cid), str(mature_cid)], "isPreviewOnly": True}
        )
        self.assertTrue(started["isPreviewOnly"])

        # Answering in preview mode must be a 100% DB no-op across all ratings
        for ease in (1, 2, 3, 4):
            r1 = self.rev.answer_card({"cardId": str(new_cid), "ease": ease, "elapsedMs": 2000, "isPreviewOnly": True})
            r2 = self.rev.answer_card({"cardId": str(mature_cid), "ease": ease, "elapsedMs": 2000, "isPreviewOnly": True})
            self.assertTrue(r1["previewOnly"])
            self.assertTrue(r2["previewOnly"])

        self.assertEqual(snap(new_cid), before_new)
        self.assertEqual(snap(mature_cid), before_mature)
        self._assert_zero_filtered_decks()

    def test_07_native_undo_restores_exact_fsrs_memory_state_and_revlog(self):
        cid = self._make_mature_fsrs_card("Undo FSRS Card", ivl=18, due_offset=0, stability=18.0, difficulty=4.8)
        before_c = self.col.get_card(cid)
        before_snap = (
            before_c.type,
            before_c.queue,
            before_c.due,
            before_c.ivl,
            before_c.lapses,
            round(before_c.memory_state.stability, 4),
            round(before_c.memory_state.difficulty, 4),
            self.col.db.scalar("SELECT count(*) FROM revlog WHERE cid = ?", cid),
        )

        # Lapse the card via Again -> mutates queue, lapses, stability, difficulty, revlog
        ans = self.rev.answer_card({"cardId": str(cid), "ease": 1, "elapsedMs": 2600, "isPreviewOnly": False})
        self.assertTrue(ans["answered"])
        mutated = self.col.get_card(cid)
        self.assertEqual(mutated.queue, 1)
        self.assertEqual(mutated.lapses, 1)
        self.assertLess(mutated.memory_state.stability, 18.0)

        # Native undo must restore every FSRS & scheduling attribute identically
        undo_res = self.rev.undo_last_action({"language": "en"})
        self.assertTrue(undo_res["undone"])
        restored = self.col.get_card(cid)
        after_snap = (
            restored.type,
            restored.queue,
            restored.due,
            restored.ivl,
            restored.lapses,
            round(restored.memory_state.stability, 4),
            round(restored.memory_state.difficulty, 4),
            self.col.db.scalar("SELECT count(*) FROM revlog WHERE cid = ?", cid),
        )
        self.assertEqual(after_snap, before_snap)
        self._assert_zero_filtered_decks()


if __name__ == "__main__":
    unittest.main()

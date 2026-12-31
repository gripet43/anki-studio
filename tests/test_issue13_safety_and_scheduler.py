# -*- coding: utf-8 -*-
"""Regression suite for GitHub Issue #13:
  1A: Rescue never touches relearning/learning/new/filtered-deck cards; defaults to overdue normal review cards.
  1B: Undo rescue skips cards reviewed after rescue (preserving newer schedule & revlog).
  1C: True pre-write WAL recovers cards even if process dies BEFORE rescue_history/receipt is written.
  2A: answer_card(fetchNextNative=True) aligns next card with native Anki v3 scheduler after Again.
  2B: Idempotent answerToken & optimistic expectedReps/expectedMod prevent duplicate revlog rows.
  2C: Global ('all') and normal parent deck queues exclude filtered decks; explicit filtered deck keeps native queue.
  3A: Backlog analysis excludes new/relearning cards and separates overdue vs today-due review counts.
"""
from __future__ import annotations

import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

ADDON_ROOT = Path(__file__).resolve().parent.parent
TESTS_DIR = Path(__file__).resolve().parent
for _p in (str(ADDON_ROOT), str(TESTS_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from bridge.review_service import ReviewService
from bridge.safety import (
    TICKET_KEY,
    begin_ticket,
    capture_schedule,
    partition_snapshot_conflicts,
    reconcile_pending_ticket,
)
from bridge.vacation_service import VacationService
from safety_harness import SafetyEnv

try:
    from anki.collection import Collection as RealCollection
    from anki.decks import DECK_DYN

    HAS_REAL_ANKI = True
except Exception:
    RealCollection = None
    DECK_DYN = 1
    HAS_REAL_ANKI = False


class TestIssue13SafetyEnv(unittest.TestCase):
    """Runs under any Python 3 interpreter using SafetyEnv (SQLite-backed)."""

    def test_1a_rescue_skips_relearning_and_defaults_to_overdue_only(self):
        env = SafetyEnv(1301, 0)
        conn = env.col.conn
        # today = 400 in SafetyEnv
        # 1) overdue normal review (queue=2, type=2, due=395) -> RESCUED
        # 2) today-due normal review (queue=2, type=2, due=400) -> SKIPPED by default, RESCUED with includeTodayDue=True
        # 3) relearning card (queue=1, type=3, due=1700000000, ivl=14) -> NEVER TOUCHED
        # 4) day-relearning card (queue=3, type=3, due=399, ivl=10) -> NEVER TOUCHED
        # 5) new card (queue=0, type=0, due=1) -> NEVER TOUCHED
        # 6) filtered deck review card (queue=2, type=2, due=395, odid=99) -> NEVER TOUCHED
        rows = [
            (7001, 8001, 1, 2, 2, 395, 12, 0),
            (7002, 8002, 1, 2, 2, 400, 15, 0),
            (7003, 8003, 1, 3, 1, 1700000000, 14, 0),
            (7004, 8004, 1, 3, 3, 399, 10, 0),
            (7005, 8005, 1, 0, 0, 1, 0, 0),
            (7006, 8006, 99, 2, 2, 395, 8, 99),
        ]
        for nid, cid, did, ctype, queue, due, ivl, odid in rows:
            conn.execute(
                "INSERT INTO notes VALUES (?, ?, 1, 0, 0, '', 'Q\x1fA', 'Q', 0, 0, '')",
                (nid, f"i13-{cid}"),
            )
            conn.execute(
                "INSERT INTO cards VALUES (?, ?, ?, 0, 0, 0, ?, ?, ?, ?, 2500, 3, 1, 0, 0, ?, 0, '')",
                (cid, nid, did, ctype, queue, due, ivl, odid),
            )
        conn.commit()

        # Simulate Anki's `is:due is:review` which in real Anki also returns relearning cards!
        orig_find_cards = env.col.find_cards
        env.col.find_cards = lambda q: [8001, 8002, 8003, 8004, 8006] if "is:review" in q else orig_find_cards(q)

        # 3A: backlog analysis must only count overdue normal review card (8001), plus todayDueReviewCount=1 (8002).
        backlog = env.router.vacation_service._analyze_backlog()
        self.assertEqual(backlog["overdueCount"], 1)
        self.assertEqual(backlog["totalDue"], 1)
        self.assertEqual(backlog["todayDueReviewCount"], 1)

        # Default rescue (includeTodayDue=False): only 8001 rescheduled.
        res = env.call("rescue_backlog", {"mode": "shift", "days": 4})
        self.assertTrue(res["data"]["success"])
        self.assertEqual(res["data"]["count"], 1)
        self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 8001").fetchone()[0], 404)
        self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 8002").fetchone()[0], 400)
        # Relearning cards untouched (queue, type, due, ivl preserved).
        self.assertEqual(
            conn.execute("SELECT queue, type, due, ivl FROM cards WHERE id = 8003").fetchone(),
            (1, 3, 1700000000, 14),
        )
        self.assertEqual(
            conn.execute("SELECT queue, type, due, ivl FROM cards WHERE id = 8004").fetchone(),
            (3, 3, 399, 10),
        )
        # New & filtered untouched.
        self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 8005").fetchone()[0], 1)
        self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 8006").fetchone()[0], 395)

        # Opt-in includeTodayDue=True rescues today-due normal review card (8002), still skips relearning/filtered.
        res2 = env.call("rescue_backlog", {"mode": "shift", "days": 2, "includeTodayDue": True})
        self.assertTrue(res2["data"]["success"])
        self.assertEqual(res2["data"]["count"], 1)
        self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 8002").fetchone()[0], 402)
        self.assertEqual(
            conn.execute("SELECT queue, type, due, ivl FROM cards WHERE id = 8003").fetchone(),
            (1, 3, 1700000000, 14),
        )

    def test_1b_undo_rescue_skips_cards_reviewed_after_rescue(self):
        env = SafetyEnv(1302, 0)
        conn = env.col.conn
        for idx, cid in enumerate((8101, 8102)):
            nid = 7101 + idx
            conn.execute(
                "INSERT INTO notes VALUES (?, ?, 1, 0, 0, '', 'Q\x1fA', 'Q', 0, 0, '')",
                (nid, f"i13-1b-{cid}"),
            )
            conn.execute(
                "INSERT INTO cards VALUES (?, ?, 1, 0, 0, 0, 2, 2, 395, 10, 2500, 3, 0, 0, 0, 0, 0, '')",
                (cid, nid),
            )
        conn.commit()

        res = env.call("rescue_backlog", {"mode": "shift", "days": 5})
        self.assertTrue(res["data"]["success"])
        self.assertEqual(res["data"]["count"], 2)

        # Simulate user reviewing card 8101 after rescue (reps 3 -> 4, due -> 420, ivl -> 20).
        conn.execute(
            "UPDATE cards SET reps = 4, due = 420, ivl = 20 WHERE id = 8101"
        )
        conn.commit()

        undo = env.call("undo_rescue", {})
        self.assertTrue(undo["data"]["success"])
        self.assertEqual(undo["data"]["count"], 1)
        self.assertEqual(undo["data"]["skippedConflictsCount"], 1)
        self.assertEqual(undo["data"]["conflictReasons"].get("8101"), "reviewed_after")
        # 8101 keeps its newer schedule; 8102 is restored to 395.
        self.assertEqual(
            conn.execute("SELECT due, ivl, reps FROM cards WHERE id = 8101").fetchone(),
            (420, 20, 4),
        )
        self.assertEqual(
            conn.execute("SELECT due, ivl, reps FROM cards WHERE id = 8102").fetchone(),
            (395, 10, 3),
        )

    def test_1c_pre_receipt_crash_recovers_from_wal(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            env = SafetyEnv(1303, 0)
            conn = env.col.conn
            for idx, cid in enumerate((8201, 8202)):
                nid = 7201 + idx
                conn.execute(
                    "INSERT INTO notes VALUES (?, ?, 1, 0, 0, '', 'Q\x1fA', 'Q', 0, 0, '')",
                    (nid, f"i13-1c-{cid}"),
                )
                conn.execute(
                    "INSERT INTO cards VALUES (?, ?, 1, 0, 0, 0, 2, 2, 394, 7, 2500, 2, 0, 0, 0, 0, 0, '')",
                    (cid, nid),
                )
            conn.commit()

            snapshot = capture_schedule(env.col, [8201, 8202])
            vac = env.router.vacation_service
            # Write WAL ticket BEFORE set_due_date; DO NOT write rescue_history or last_rescue_receipt.
            begin_ticket(
                vac._write_config,
                "rescue_backlog",
                "rescue_crash_pre_receipt",
                snapshot,
                snapshot_dir=tmpdir,
                started_ts_ms=int(time.time() * 1000),
            )
            # Mutate cards via set_due_date, then simulate immediate SIGKILL before receipt is written!
            env.col.sched.set_due_date([8201, 8202], "5")
            self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 8201").fetchone()[0], 405)
            self.assertEqual(vac._get_config().get("rescue_history", []), [])

            # Restart: reconcile_pending_ticket must recover both cards directly from WAL.
            rec = reconcile_pending_ticket(
                vac._get_config, vac._write_config, env.col, snapshot_dir=tmpdir
            )
            self.assertIsNotNone(rec)
            self.assertEqual(rec["state"], "recovered")
            self.assertEqual(rec["restored"], 2)
            self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 8201").fetchone()[0], 394)
            self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 8202").fetchone()[0], 394)
            # Finished ticket should no longer carry inline snapshot bloat.
            self.assertNotIn("scheduleSnapshot", vac._get_config().get(TICKET_KEY, {}))

    def test_2d_mod_bump_allows_answer_and_stale_attaches_native_next(self):
        import types
        from unittest.mock import patch

        class _FakeNote:
            def __init__(self, nid, text):
                self.id = nid
                self.mid = 1
                self.tags = []
                self._fields = {"Front": text, "Back": "Ans"}

            def items(self):
                return list(self._fields.items())

            def note_type(self):
                return {"id": 1, "name": "Basic", "type": 0, "css": "", "flds": [{"name": "Front"}, {"name": "Back"}], "tmpls": []}

        class _FakeCard:
            def __init__(self, cid, nid, reps=0, mod=100):
                self.id = cid
                self.nid = nid
                self.did = 1
                self.odid = 0
                self.ord = 0
                self.type = 2
                self.queue = 2
                self.due = 400
                self.ivl = 5
                self.reps = reps
                self.lapses = 0
                self.flags = 0
                self.mod = mod
                self._note = _FakeNote(nid, f"Q-{cid}")

            def note(self):
                return self._note

            def start_timer(self):
                return None

        class _FakeDb:
            def __init__(self, revlog_counts):
                self._revlog_counts = revlog_counts

            def first(self, sql, cid):
                return (self._revlog_counts.get(int(cid), 0), 0)

            def all(self, sql, *args):
                return []

        class _FakeDecks:
            def get(self, did, default=False):
                return {"id": int(did), "name": "Default", "dyn": 0}

            def select(self, did):
                return None

            def is_filtered(self, did):
                return False

        class _FakeBackend:
            def get_scheduling_states(self, cid):
                return {"cid": cid}

            def describe_next_states(self, states):
                return ["10m", "2d", "4d", "9d"]

        class _FakeSched:
            def __init__(self, cards_map):
                self._cards = cards_map
                self.queue_order = [1001, 1002]
                self.reps = 0

            def get_queued_cards(self, fetch_limit=10):
                entries = [types.SimpleNamespace(card=self._cards[cid]) for cid in self.queue_order[:fetch_limit]]
                return types.SimpleNamespace(cards=entries)

            def deck_due_tree(self):
                child = types.SimpleNamespace(
                    deck_id=1, new_count=0, learn_count=0, review_count=len(self.queue_order), children=[]
                )
                return types.SimpleNamespace(deck_id=0, children=[child])

            def build_answer(self, card, states, rating):
                return types.SimpleNamespace(card=card, rating=rating, milliseconds_taken=0)

            def answer_card(self, answer):
                c = answer.card
                c.reps += 1
                c.mod += 1
                if c.id in self.queue_order:
                    self.queue_order.remove(c.id)

        c1 = _FakeCard(1001, 2001, reps=0, mod=100)
        c2 = _FakeCard(1002, 2002, reps=2, mod=100)
        cards_map = {1001: c1, 1002: c2}
        # Simulate a reset card where revlog has 5 historical entries while cards.reps == 0
        col = types.SimpleNamespace(
            db=_FakeDb({1001: 5, 1002: 2}),
            decks=_FakeDecks(),
            sched=_FakeSched(cards_map),
            _backend=_FakeBackend(),
            get_card=lambda cid: cards_map[int(cid)],
        )
        svc = ReviewService(lambda: col)

        q = svc.get_review_queue({"deckId": "1", "limit": 10})
        first = q["cards"][0]
        self.assertEqual(first["reps"], 5)
        self.assertEqual(first["cardReps"], 0)

        # Simulate editing card content / flag during review (bumps card.mod, keeps card.reps=0)
        c1.mod = 999
        c1.flags = 1

        fake_v3 = types.ModuleType("anki.scheduler.v3")
        fake_v3.CardAnswer = types.SimpleNamespace(AGAIN=1, HARD=2, GOOD=3, EASY=4)
        fake_sched_pkg = types.ModuleType("anki.scheduler")
        fake_anki_pkg = types.ModuleType("anki")
        with patch.dict(
            sys.modules,
            {"anki": fake_anki_pkg, "anki.scheduler": fake_sched_pkg, "anki.scheduler.v3": fake_v3},
        ):
            ans = svc.answer_card({
                "cardId": "1001",
                "ease": 3,
                "elapsedMs": 1800,
                "answerToken": "1001:0:tok-edit",
                "expectedReps": first["cardReps"],
                "expectedMod": first["cardMod"],
                "fetchNextNative": True,
                "scopeDeckId": "1",
            })
            self.assertTrue(ans["answered"])
            self.assertFalse(ans.get("stale", False))
            self.assertTrue(ans.get("nativeNextResolved"))
            self.assertEqual(ans["nextCard"]["id"], "1002")

            # Genuine stale expectedReps with fetchNextNative=True must still return native nextCard to avoid deadlock
            stale_ans = svc.answer_card({
                "cardId": "1001",
                "ease": 3,
                "elapsedMs": 1800,
                "answerToken": "1001:0:tok-stale-2",
                "expectedReps": 0,
                "fetchNextNative": True,
                "scopeDeckId": "1",
            })
            self.assertFalse(stale_ans["answered"])
            self.assertTrue(stale_ans.get("stale"))
            self.assertTrue(stale_ans.get("nativeNextResolved"))
            self.assertEqual(stale_ans["nextCard"]["id"], "1002")

    def test_2e_answer_card_refreshes_expired_day_cutoff(self):
        import types
        from unittest.mock import patch

        class _FakeCard:
            def __init__(self, cid):
                self.id = cid
                self.nid = cid
                self.did = 1
                self.odid = 0
                self.ord = 0
                self.type = 2
                self.queue = 2
                self.due = 400
                self.ivl = 5
                self.reps = 1
                self.lapses = 0
                self.flags = 0
                self.mod = 100

            def start_timer(self):
                return None

        now_sec = int(time.time())
        events = []

        class _FakeSched:
            def __init__(self):
                self.today = 400
                self.day_cutoff = now_sec - 1800
                self.reps = 0

            def _update_cutoff(self):
                events.append("update_cutoff")
                self.today = 401
                self.day_cutoff = now_sec + 86400

            def build_answer(self, card, states, rating):
                events.append("build_answer")
                return types.SimpleNamespace(card=card, rating=rating, milliseconds_taken=0)

            def answer_card(self, answer):
                events.append("answer_card")
                answer.card.reps += 1

        card = _FakeCard(3001)
        col = types.SimpleNamespace(
            sched=_FakeSched(),
            _backend=types.SimpleNamespace(
                get_scheduling_states=lambda cid: {"cid": cid},
                describe_next_states=lambda states: ["10m", "2d", "4d", "9d"],
            ),
            get_card=lambda cid: card,
        )
        svc = ReviewService(lambda: col)

        fake_v3 = types.ModuleType("anki.scheduler.v3")
        fake_v3.CardAnswer = types.SimpleNamespace(AGAIN=1, HARD=2, GOOD=3, EASY=4)
        fake_sched_pkg = types.ModuleType("anki.scheduler")
        fake_anki_pkg = types.ModuleType("anki")
        with patch.dict(
            sys.modules,
            {"anki": fake_anki_pkg, "anki.scheduler": fake_sched_pkg, "anki.scheduler.v3": fake_v3},
        ):
            ans = svc.answer_card({
                "cardId": "3001",
                "ease": 3,
                "elapsedMs": 1500,
                "expectedReps": 1,
            })
        self.assertTrue(ans["answered"])
        self.assertEqual(col.sched.today, 401)
        self.assertEqual(events, ["update_cutoff", "build_answer", "answer_card"])


@unittest.skipUnless(HAS_REAL_ANKI, "Real anki.collection package not available")
class TestIssue13RealAnkiScheduler(unittest.TestCase):
    """End-to-end verification against real Anki Rust backend & v3 scheduler."""

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.col_path = os.path.join(self.tmpdir.name, "collection.anki2")
        self.col = RealCollection(self.col_path)
        self.cfg = {}
        self.review_svc = ReviewService(lambda: self.col)
        self.vac_svc = VacationService(
            lambda: self.col,
            config_getter=lambda: self.cfg,
            config_writer=lambda patch: (self.cfg.update(patch) or self.cfg),
            snapshots_dir=os.path.join(self.tmpdir.name, "snapshots"),
        )

    def tearDown(self):
        try:
            self.col.close()
        finally:
            self.tmpdir.cleanup()

    def _add_card(self, deck_id: int, front: str, back: str = "Ans"):
        model = self.col.models.by_name("Basic")
        note = self.col.new_note(model)
        note.fields[0] = front
        note.fields[1] = back
        self.col.add_note(note, deck_id)
        return note.cards()[0]

    def _make_overdue_review(self, card, days_overdue: int = 3, ivl: int = 10):
        card.type = 2
        card.queue = 2
        card.due = self.col.sched.today - days_overdue
        card.ivl = ivl
        card.reps = 3
        card.factor = 2500
        self.col.update_card(card)
        return self.col.get_card(card.id)

    def test_2a_and_2b_native_next_card_and_idempotent_answer(self):
        did = self.col.decks.id("StudyDeck")
        c1 = self._make_overdue_review(self._add_card(did, "Card 1"))
        c2 = self._make_overdue_review(self._add_card(did, "Card 2"))
        c3 = self._make_overdue_review(self._add_card(did, "Card 3"))

        # Check native queue head first
        q = self.review_svc.get_review_queue({"deckId": str(did), "limit": 10})
        self.assertEqual(len(q["cards"]), 3)
        first = q["cards"][0]
        second = q["cards"][1]

        # 2A: Answer first card with Again (1) -> card enters minute-step relearning (10m).
        # Native v3 scheduler should serve `second` next, NOT immediately repeat `first` ahead of due cards!
        token = f"{first['id']}:{first['reps']}:tok1"
        ans1 = self.review_svc.answer_card({
            "cardId": first["id"],
            "ease": 1,
            "elapsedMs": 2000,
            "answerToken": token,
            "expectedReps": first["reps"],
            "expectedMod": first["cardMod"],
            "fetchNextNative": True,
            "scopeDeckId": str(did),
        })
        self.assertTrue(ans1["answered"])
        self.assertTrue(ans1.get("nativeNextResolved"))
        self.assertIsNotNone(ans1.get("nextCard"))
        self.assertEqual(
            ans1["nextCard"]["id"],
            second["id"],
            "After Again with 10m step, nextCard must follow native v3 queue instead of repeating card 1",
        )

        # 2B: Re-submitting with the SAME answerToken must be ignored without writing a 2nd revlog row!
        revlog_count_before = self.col.db.scalar("SELECT count(*) FROM revlog WHERE cid = ?", int(first["id"]))
        self.assertEqual(revlog_count_before, 1)

        ans_dup = self.review_svc.answer_card({
            "cardId": first["id"],
            "ease": 1,
            "elapsedMs": 2000,
            "answerToken": token,
            "expectedReps": first["reps"],
            "fetchNextNative": True,
            "scopeDeckId": str(did),
        })
        self.assertTrue(ans_dup.get("duplicateIgnored"))
        self.assertEqual(
            self.col.db.scalar("SELECT count(*) FROM revlog WHERE cid = ?", int(first["id"])),
            1,
            "Duplicate answerToken must never write a second revlog row",
        )

        # 2B: Submitting with a NEW token but STALE expectedReps must be rejected as stale,
        # and when fetchNextNative=True it must attach nativeNextResolved + nextCard so frontend never deadlocks!
        ans_stale = self.review_svc.answer_card({
            "cardId": first["id"],
            "ease": 3,
            "elapsedMs": 2000,
            "answerToken": f"{first['id']}:newtok",
            "expectedReps": first["cardReps"],
            "fetchNextNative": True,
            "scopeDeckId": str(did),
        })
        self.assertFalse(ans_stale["answered"])
        self.assertTrue(ans_stale.get("stale"))
        self.assertTrue(ans_stale.get("nativeNextResolved"))
        self.assertEqual(ans_stale["nextCard"]["id"], second["id"])
        self.assertEqual(
            self.col.db.scalar("SELECT count(*) FROM revlog WHERE cid = ?", int(first["id"])),
            1,
        )

        # 2D: Editing note content during review (which bumps card.mod without changing card.reps)
        # must NOT trigger a false stale rejection when answering `second`.
        second_card = self.col.get_card(int(second["id"]))
        second_note = second_card.note()
        second_note.fields[0] = "Card 2 Edited During Review"
        self.col.update_note(second_note)
        self.col.set_user_flag_for_cards(1, [second_card.id])

        ans_after_edit = self.review_svc.answer_card({
            "cardId": second["id"],
            "ease": 3,
            "elapsedMs": 1800,
            "answerToken": f"{second['id']}:{second['cardReps']}:after-edit",
            "expectedReps": second["cardReps"],
            "expectedMod": second["cardMod"],
            "fetchNextNative": True,
            "scopeDeckId": str(did),
        })
        self.assertTrue(ans_after_edit["answered"])
        self.assertFalse(ans_after_edit.get("stale", False))
        self.assertTrue(ans_after_edit.get("nativeNextResolved"))
        self.assertIsNotNone(ans_after_edit.get("nextCard"))
        self.assertNotEqual(ans_after_edit["nextCard"]["id"], second["id"])

    def test_2c_filtered_deck_excluded_from_global_and_parent_sessions(self):
        parent_did = self.col.decks.id("ParentDeck")
        normal_card = self._make_overdue_review(self._add_card(parent_did, "Normal Due"))
        future_card = self._add_card(parent_did, "Future In Filtered")
        future_card.type = 2
        future_card.queue = 2
        future_card.due = self.col.sched.today + 30
        future_card.ivl = 30
        self.col.update_card(future_card)

        # Create a top-level filtered deck containing the future card (not due today).
        filt_did = self.col.decks.new_filtered("MyFilteredCram")
        filt_deck = self.col.decks.get(filt_did)
        filt_deck["terms"][0][0] = 'front:"Future In Filtered"'
        self.col.decks.save(filt_deck)
        self.col.sched.rebuild_filtered_deck(filt_did)

        # Global ('all') session must include normal_card and EXCLUDE future_card in filtered deck.
        all_q = self.review_svc.get_review_queue({"deckId": "all", "limit": 50})
        all_ids = [c["id"] for c in all_q["cards"]]
        self.assertIn(str(normal_card.id), all_ids)
        self.assertNotIn(str(future_card.id), all_ids)

        # Explicit filtered deck session MUST still work and return future_card!
        filt_q = self.review_svc.get_review_queue({"deckId": str(filt_did), "limit": 50})
        filt_ids = [c["id"] for c in filt_q["cards"]]
        self.assertIn(str(future_card.id), filt_ids)

    def test_1a_and_1b_real_anki_relearning_and_revlog_conflict(self):
        did = self.col.decks.id("RescueRealDeck")
        c_overdue = self._make_overdue_review(self._add_card(did, "Overdue 1"), days_overdue=4, ivl=12)
        c_overdue2 = self._make_overdue_review(self._add_card(did, "Overdue 2"), days_overdue=2, ivl=15)
        c_relearn = self._make_overdue_review(self._add_card(did, "Relearn Card"), days_overdue=3, ivl=20)
        # Put c_relearn into real relearning state via native scheduler Again!
        self.review_svc.answer_card({"cardId": str(c_relearn.id), "ease": 1, "elapsedMs": 1500})
        relearn_before = self.col.get_card(c_relearn.id)
        self.assertEqual(relearn_before.type, 3)
        self.assertIn(relearn_before.queue, (1, 3))

        # Run rescue_backlog -> must NOT touch c_relearn, must rescue c_overdue & c_overdue2.
        res = self.vac_svc.rescue_backlog({"mode": "shift", "days": 5, "deckId": str(did)})
        self.assertTrue(res["success"])
        self.assertEqual(res["count"], 2)
        relearn_after = self.col.get_card(c_relearn.id)
        self.assertEqual(relearn_after.type, relearn_before.type)
        self.assertEqual(relearn_after.queue, relearn_before.queue)
        self.assertEqual(relearn_after.ivl, relearn_before.ivl)
        self.assertEqual(relearn_after.due, relearn_before.due)

        # Now review c_overdue AFTER rescue, then undo_last_rescue -> c_overdue keeps new schedule, c_overdue2 reverts.
        time.sleep(0.01)
        ans = self.review_svc.answer_card({"cardId": str(c_overdue.id), "ease": 3, "elapsedMs": 1500})
        self.assertTrue(ans["answered"])
        reviewed_after = self.col.get_card(c_overdue.id)

        undo = self.vac_svc.undo_last_rescue()
        self.assertTrue(undo["success"])
        self.assertEqual(undo["count"], 1)
        self.assertEqual(undo["skippedConflictsCount"], 1)
        self.assertEqual(self.col.get_card(c_overdue.id).due, reviewed_after.due)
        self.assertEqual(self.col.get_card(c_overdue.id).reps, reviewed_after.reps)
        self.assertEqual(self.col.get_card(c_overdue2.id).due, self.col.sched.today - 2)

    def test_2e_edit_during_review_in_filtered_and_normal_decks(self):
        from bridge.edit_service import EditService
        from bridge.router import BridgeRouter

        router = BridgeRouter(col_getter=lambda: self.col)
        normal_did = self.col.decks.id("EditNormalDeck")
        c_norm = self._make_overdue_review(self._add_card(normal_did, "Normal Edit Card"))
        c_filt_src = self._make_overdue_review(self._add_card(normal_did, "Filtered Edit Card"))

        filt_did = self.col.decks.new_filtered("EditFilteredDeck")
        filt_deck = self.col.decks.get(filt_did)
        filt_deck["terms"][0][0] = 'front:"Filtered Edit Card"'
        self.col.decks.save(filt_deck)
        self.col.sched.rebuild_filtered_deck(filt_did)

        # Editing inside a filtered deck with its current filtered deckId must NOT raise FilteredDeckError.
        q_filt = router.action_start_review({"deckId": str(filt_did), "limit": 10})
        self.assertEqual(len(q_filt["cards"]), 1)
        fc = q_filt["cards"][0]
        upd_filt = router.action_update_card_inline({
            "cardId": fc["id"],
            "noteId": fc["noteId"],
            "deckId": fc["deckId"],
            "deckName": fc["deckName"],
            "front": "Filtered Edit Card Updated",
            "meaning": "Updated Back",
            "tags": ["filtered-edit"],
            "fields": {"Front": "Filtered Edit Card Updated", "Back": "Updated Back"},
        })
        self.assertTrue(upd_filt.get("saved"))
        c_filt_after = self.col.get_card(int(fc["id"]))
        self.assertEqual(c_filt_after.did, filt_did)
        self.assertEqual(c_filt_after.odid, normal_did)
        ans_filt = router.action_answer_card({
            "cardId": fc["id"],
            "ease": 3,
            "elapsedMs": 1500,
            "answerToken": f"{fc['id']}:filt-after-edit",
            "expectedReps": upd_filt["reviewCard"]["cardReps"],
            "fetchNextNative": True,
            "scopeDeckId": str(filt_did),
        })
        self.assertTrue(ans_filt.get("answered"))

        # Editing in a normal deck without changing deckId keeps card.did intact and answers cleanly.
        q_norm = router.action_start_review({"deckId": str(normal_did), "limit": 10})
        nc = next(c for c in q_norm["cards"] if c["id"] == str(c_norm.id))
        upd_norm = EditService(lambda: self.col).update_card_inline({
            "cardId": nc["id"],
            "noteId": nc["noteId"],
            "deckId": nc["deckId"],
            "deckName": nc["deckName"],
            "front": "Normal Edit Card Updated",
            "meaning": "Updated Normal Back",
            "tags": [],
            "suspended": False,
            "fields": {"Front": "Normal Edit Card Updated", "Back": "Updated Normal Back"},
        })
        self.assertTrue(upd_norm.get("saved"))
        self.assertEqual(self.col.get_card(c_norm.id).did, normal_did)
        ans_norm = router.action_answer_card({
            "cardId": nc["id"],
            "ease": 3,
            "elapsedMs": 1500,
            "answerToken": f"{nc['id']}:norm-after-edit",
            "expectedReps": nc["cardReps"],
            "fetchNextNative": True,
            "scopeDeckId": str(normal_did),
        })
        self.assertTrue(ans_norm.get("answered"))


if __name__ == "__main__":
    unittest.main()

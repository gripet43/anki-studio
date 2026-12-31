# -*- coding: utf-8 -*-
"""
Anki Studio - Card Safety, Round 1

Commercial-grade data-safety test layer. Runs the *real* BridgeRouter and its
services against a fully isolated synthetic collection, then compares the
entire card/note state field by field before and after an operation pair.

Coverage after Round 2 (L0 invariants + L4 golden-master round trip + safety shell):
  1. harness never touches the user's real collection
  2. the snapshot/diff engine itself is verified (meta-test)
  3. set_vacation -> cancel_vacation must be a zero-diff round trip
  4. rescue_backlog -> undo_rescue must now also be a zero-diff round trip
  5. random operation sequences preserve card/note/revlog invariants
  6. revlog history is append-only across every mutating action
  7. native undo merge / throttled backup / integrity check are wired in
  8. an orphaned operation ticket is reconciled after a simulated crash

Deliberately deferred to later rounds: Hypothesis stateful testing, fault
injection, kill -9 crash consistency, branch-coverage gating.
"""
from __future__ import annotations

import random
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import safety_harness  # noqa: E402
from safety_harness import (  # noqa: E402
    SafetyEnv,
    card_safety_diff,
    compare,
    notes_fingerprint,
)

SEEDS = range(12)
CARDS_PER_ENV = 60


def tearDownModule():
    safety_harness.close_all()


class CardSafetyRoundTripTest(unittest.TestCase):
    def test_01_harness_never_touches_real_collection(self):
        """An in-memory database has no file; the harness must not resolve a real profile."""
        env = SafetyEnv(0, 10)
        db_list = env.col.conn.execute("PRAGMA database_list").fetchall()
        self.assertEqual(db_list[0][2] or "", "", "synthetic DB must not be a file")
        src = Path(safety_harness.__file__).read_text(encoding="utf-8")
        self.assertIn(":memory:", src)
        self.assertNotIn("账户", src)
        self.assertNotIn("expanduser", src)
        # Every connect must be in-memory or take a caller-supplied temp path.
        for line in src.splitlines():
            if "sqlite3.connect(" in line:
                self.assertTrue(
                    ":memory:" in line or "db_path" in line or "path" in line,
                    f"unexpected hard-coded database path: {line.strip()}",
                )

    def test_02_snapshot_engine_detects_deliberate_corruption(self):
        """Meta-test: a test suite that cannot detect damage is worthless."""
        env = SafetyEnv(1, 40)
        before = env.snap()
        self.assertEqual(compare(before, env.snap())["cards_changed"], [])

        conn = env.col.conn
        conn.execute("UPDATE notes SET flds = flds || 'CORRUPTED' WHERE id = 1000")
        conn.execute("UPDATE cards SET due = due + 999 WHERE id = 2001")
        conn.execute("DELETE FROM cards WHERE id = 2002")
        conn.execute("DELETE FROM revlog WHERE id = (SELECT min(id) FROM revlog)")
        conn.commit()

        d = compare(before, env.snap())
        self.assertEqual(d["notes_changed"], [1000])
        self.assertIn(2001, d["cards_changed"])
        self.assertEqual(d["cards_removed"], [2002])
        self.assertEqual(len(d["revlog_removed"]), 1)

    def test_03_vacation_round_trip_is_zero_diff(self):
        """set_vacation -> cancel_vacation must restore every card byte for byte."""
        for seed in SEEDS:
            with self.subTest(seed=seed):
                env = SafetyEnv(seed, CARDS_PER_ENV)
                before = env.snap()

                started = env.call("set_vacation", {
                    "days": 3,
                    "freezeNewCards": True,
                    "shiftReviewCards": True,
                    "freezeStreak": True,
                })
                self.assertEqual(started["status"], "success")
                self.assertTrue(started["data"]["success"])
                cancelled = env.call("cancel_vacation", {})
                self.assertTrue(cancelled["data"]["success"])

                d = compare(before, env.snap())
                for key in (
                    "cards_added", "cards_removed", "cards_changed",
                    "notes_added", "notes_removed", "notes_changed",
                    "revlog_removed",
                ):
                    self.assertEqual(d[key], [], f"seed={seed} {key}: {d[key][:5]}")
                self.assertFalse(d["deck_limits_changed"], f"seed={seed} deck limits not restored")
                self.assertFalse(env.cfg["vacation_state"]["active"])

    def test_04_rescue_undo_round_trip_is_zero_diff(self):
        """Round 2: every card must be restored to its exact pre-rescue state."""
        for seed in (0, 3, 7, 11):
            with self.subTest(seed=seed):
                env = SafetyEnv(seed, CARDS_PER_ENV)
                before = env.snap()

                res = env.call("rescue_backlog", {"mode": "amortize", "days": 7})
                self.assertTrue(res["data"]["success"])
                receipt = res["data"]["receipt"]
                self.assertTrue(receipt.get("scheduleSnapshot"))
                self.assertEqual(res["data"]["count"], len(receipt["scheduleSnapshot"]))
                self.assertEqual(receipt["state"], "done")

                undo = env.call("undo_rescue", {})
                self.assertTrue(undo["data"]["success"])
                verification = undo["data"]["verification"]
                self.assertTrue(verification["exact"])
                self.assertEqual(verification["failed"], [])
                self.assertEqual(verification["mismatches"], [])

                d = compare(before, env.snap())
                for key in (
                    "cards_added", "cards_removed", "cards_changed",
                    "notes_added", "notes_removed", "notes_changed",
                    "revlog_removed",
                ):
                    self.assertEqual(d[key], [], f"seed={seed} {key}: {d[key][:5]}")
                self.assertFalse(d["deck_limits_changed"])
                self.assertEqual(env.cfg["safety_ticket"]["state"], "done")

    def test_05_random_operation_sequences_preserve_invariants(self):
        """Lightweight stateful testing with fixed, replayable seeds."""
        operations = [
            ("set_vacation", {"days": 2, "freezeNewCards": True,
                              "shiftReviewCards": True, "freezeStreak": True}),
            ("cancel_vacation", {}),
            ("rescue_backlog", {"mode": "shift", "days": 3}),
            ("undo_rescue", {}),
            ("batch_action", {"actionType": "suspend", "cardIds": ["2000", "2001", "2002"]}),
            ("batch_action", {"actionType": "unsuspend", "cardIds": ["2000", "2001", "2002"]}),
            ("search_cards", {"query": "", "status": "all"}),
        ]
        for seed in range(8):
            with self.subTest(seed=seed):
                env = SafetyEnv(100 + seed, 50)
                baseline = env.snap()
                baseline_notes_fp = notes_fingerprint(baseline)
                baseline_card_ids = [r[0] for r in baseline["cards"]]
                history = set(baseline["revlog_ids"])
                rng = random.Random(seed)

                for step in range(12):
                    action, data = rng.choice(operations)
                    env.call(action, data)
                    snap = env.snap()
                    current_history = set(snap["revlog_ids"])
                    self.assertEqual(notes_fingerprint(snap), baseline_notes_fp,
                                     f"seed={seed} step={step} note content changed")
                    self.assertEqual([r[0] for r in snap["cards"]], baseline_card_ids,
                                     f"seed={seed} step={step} card set changed")
                    self.assertTrue(history <= current_history,
                                    f"seed={seed} step={step} revlog history was deleted")
                    history = current_history

    def test_06_revlog_is_append_only_across_all_mutating_actions(self):
        env = SafetyEnv(9, CARDS_PER_ENV)
        history = set(env.snap()["revlog_ids"])
        for action, data in (
            ("set_vacation", {"days": 4, "shiftReviewCards": True}),
            ("cancel_vacation", {}),
            ("rescue_backlog", {"mode": "amortize", "days": 5}),
            ("undo_rescue", {}),
            ("batch_action", {"actionType": "suspend", "cardIds": ["2000"]}),
        ):
            with self.subTest(action=action):
                env.call(action, data)
                current = set(env.snap()["revlog_ids"])
                self.assertTrue(history <= current, f"{action} removed review history")
                history = current

    def test_07_safety_guard_is_wired_into_bulk_operations(self):
        """Native undo merge, throttled backup and integrity check must be active."""
        env = SafetyEnv(31, 60)
        res = env.call("rescue_backlog", {"mode": "shift", "days": 3})
        self.assertTrue(res["data"]["success"])
        safety = res["data"]["receipt"]["safety"]
        self.assertTrue(safety["undoMerged"])
        self.assertTrue(safety["integrityOk"])
        self.assertTrue(safety["backupCreated"])
        self.assertEqual(safety["ticketId"], env.cfg["safety_ticket"]["id"])
        self.assertEqual(env.col.undo_entries[0], "Anki Studio · 进度减负")
        self.assertEqual(len(env.col.merged_undo_targets), 1)
        self.assertFalse(env.col.backup_calls[0]["force"],
                         "backup must respect Anki's own interval, not force one every time")

        # The vacation path has the same N-undo-entries problem: it must merge too.
        env.call("set_vacation", {"days": 2, "shiftReviewCards": True})
        self.assertGreaterEqual(len(env.col.merged_undo_targets), 2)
        env.call("cancel_vacation", {})
        self.assertGreaterEqual(len(env.col.merged_undo_targets), 3)

    def test_08_pending_ticket_is_reconciled_after_a_crash(self):
        """A ticket left pending by a crashed process must restore its snapshot."""
        env = SafetyEnv(41, 60)
        before = env.snap()
        res = env.call("rescue_backlog", {"mode": "shift", "days": 4})
        self.assertTrue(res["data"]["success"])

        # Simulate a process death between the DB write and finish_ticket().
        ticket = dict(env.cfg["safety_ticket"])
        ticket["state"] = "pending"
        env.cfg["safety_ticket"] = ticket

        # Any subsequent IPC call reconciles the orphaned operation.
        env.call("get_vacation_status", {})

        d = compare(before, env.snap())
        for key in ("cards_added", "cards_removed", "cards_changed",
                    "notes_changed", "revlog_removed"):
            self.assertEqual(d[key], [], f"{key}: {d[key][:5]}")
        self.assertEqual(env.cfg["safety_ticket"]["state"], "recovered")

    def test_09_vacation_shifts_future_cards_without_collision(self):
        """Vacation for N days must shift both due and future review cards by +N (no return-day pileup)."""
        env = SafetyEnv(77, 0)
        conn = env.col.conn
        # Create 4 review cards: overdue (395), today (400), tomorrow (401), day+2 (402).
        for idx, due_val in enumerate((395, 400, 401, 402)):
            nid, cid = 3000 + idx, 4000 + idx
            conn.execute(
                "INSERT INTO notes VALUES (?, ?, 1, 0, 0, '', 'Q\x1fA', 'Q', 0, 0, '')",
                (nid, f"vac-guid-{idx}"),
            )
            conn.execute(
                "INSERT INTO cards VALUES (?, ?, 1, 0, 0, 0, 2, 2, ?, 10, 2500, 3, 0, 0, 0, 0, 0, '')",
                (cid, nid, due_val),
            )
        conn.commit()
        before = env.snap()

        res = env.call("set_vacation", {
            "days": 2,
            "freezeNewCards": False,
            "shiftReviewCards": True,
            "freezeStreak": False,
        })
        self.assertTrue(res["data"]["success"])
        self.assertEqual(res["data"]["vacation"]["shiftedCardCount"], 4)

        due_map = dict(conn.execute("SELECT id, due FROM cards ORDER BY id").fetchall())
        # today=400, days=2 -> overdue(395) & today(400) move to 402; 401->403; 402->404.
        self.assertEqual(due_map, {
            4000: 402,
            4001: 402,
            4002: 403,
            4003: 404,
        })

        # Reverting vacation must restore every shifted card (including future cards) byte for byte.
        cancelled = env.call("cancel_vacation", {})
        self.assertTrue(cancelled["data"]["success"])
        d = compare(before, env.snap())
        for key in ("cards_added", "cards_removed", "cards_changed",
                    "notes_changed", "revlog_removed"):
            self.assertEqual(d[key], [], f"{key}: {d[key][:5]}")

    def test_10_vacation_10k_cards_fast_batch_and_sidecar_snapshot(self):
        """10,000 review cards must shift/revert quickly via batch update_cards and keep meta.json tiny."""
        import tempfile
        import time

        with tempfile.TemporaryDirectory(prefix="anki_vac_snap_") as snap_dir:
            env = SafetyEnv(88, 0)
            env.router.vacation_service._snapshots_dir_override = snap_dir
            conn = env.col.conn
            # Seed 10,000 normal review cards spanning 500 distinct due dates + 1 filtered-deck card (odid=99).
            notes_rows = [
                (10000 + i, f"bulk-guid-{i}", 1, 0, 0, "", "Q\x1fA", "Q", 0, 0, "")
                for i in range(10001)
            ]
            cards_rows = [
                (
                    20000 + i,
                    10000 + i,
                    1,
                    0,
                    0,
                    0,
                    2,
                    2,
                    390 + (i % 500),
                    20,
                    2500,
                    3,
                    0,
                    0,
                    0,
                    0,
                    0,
                    "",
                )
                for i in range(10000)
            ]
            # Filtered-deck card (odid=99): must NOT be shifted.
            cards_rows.append((30000, 20000, 99, 0, 0, 0, 2, 2, 1, 20, 2500, 3, 0, 0, 405, 99, 0, ""))
            conn.executemany("INSERT INTO notes VALUES (?,?,?,?,?,?,?,?,?,?,?)", notes_rows)
            conn.executemany("INSERT INTO cards VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", cards_rows)
            conn.commit()
            before = env.snap()

            t0 = time.perf_counter()
            res = env.call("set_vacation", {
                "days": 3,
                "freezeNewCards": False,
                "shiftReviewCards": True,
                "freezeStreak": False,
            })
            shift_elapsed = time.perf_counter() - t0
            self.assertTrue(res["data"]["success"])
            self.assertEqual(res["data"]["vacation"]["shiftedCardCount"], 10000)
            self.assertLess(shift_elapsed, 3.0, f"10k shift took too long: {shift_elapsed:.2f}s")

            # Pre-write backup must finish synchronously before bulk card mutations start.
            self.assertTrue(env.col.backup_calls)
            self.assertTrue(env.col.backup_calls[-1]["wait_for_completion"])

            # Sidecar snapshot must be used so config/meta.json stays tiny.
            vac_state = env.cfg["vacation_state"]
            self.assertEqual(vac_state["shifted_card_snapshot"], {})
            self.assertEqual(vac_state["shifted_cids"], [])
            snap_file = Path(snap_dir) / vac_state["shifted_snapshot_file"]
            self.assertTrue(snap_file.is_file())

            # Filtered-deck card (30000) must remain untouched; overdue/today moved to 403, future moved +3.
            self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 30000").fetchone()[0], 1)
            self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 20000").fetchone()[0], 403)  # orig 390 <= 400
            self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 20010").fetchone()[0], 403)  # orig 400 <= 400
            self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 20011").fetchone()[0], 404)  # orig 401 -> +3

            t1 = time.perf_counter()
            cancelled = env.call("cancel_vacation", {})
            revert_elapsed = time.perf_counter() - t1
            self.assertTrue(cancelled["data"]["success"])
            self.assertEqual(cancelled["data"]["restoredCardCount"], 10000)
            self.assertLess(revert_elapsed, 3.0, f"10k revert took too long: {revert_elapsed:.2f}s")
            self.assertFalse(snap_file.exists(), "sidecar snapshot must be cleaned up after cancel")

            d = compare(before, env.snap())
            for key in ("cards_added", "cards_removed", "cards_changed",
                        "notes_changed", "revlog_removed"):
                self.assertEqual(d[key], [], f"{key}: {d[key][:5]}")


    def test_11_rescue_undo_succeeds_on_anki26_card_without_data_attr_and_fsrs_json(self):
        """Regression for Bow's report: Anki 23.10+/26 `Card` has no `.data` attribute
        while SQLite `cards.data` holds FSRS JSON (and Rust re-serializes key order / f32).
        Also verifies filtered-deck cards (`odid != 0`) are skipped by rescue_backlog.
        """
        env = SafetyEnv(91, 0)
        conn = env.col.conn
        # Seed 3 normal due review cards (empty data, FSRS JSON, "{}") + 1 filtered-deck card (odid=99).
        seed_cards = [
            (5001, 6001, 1, 395, 0, ""),
            (5002, 6002, 1, 398, 0, '{"s":15.42,"d":5.12,"dr":0.9,"cd":""}'),
            (5003, 6003, 1, 399, 0, "{}"),
            (5004, 6004, 99, 397, 99, '{"s":10.0,"d":4.0,"dr":0.9}'),
        ]
        for nid, cid, did, due_val, odid, data_json in seed_cards:
            conn.execute(
                "INSERT INTO notes VALUES (?, ?, 1, 0, 0, '', 'Q\x1fA', 'Q', 0, 0, '')",
                (nid, f"anki26-guid-{cid}"),
            )
            conn.execute(
                "INSERT INTO cards VALUES (?, ?, ?, 0, 0, 0, 2, 2, ?, 14, 2500, 4, 1, 0, 0, ?, 0, ?)",
                (cid, nid, did, due_val, odid, data_json),
            )
        conn.commit()

        # Simulate real Anki 26 `Card`: no `.data` attribute on Python Card object,
        # and `update_cards` re-serializes `cards.data` with normalized JSON / f32 precision.
        orig_get_card = env.col.get_card
        orig_update_cards = env.col.update_cards

        def anki26_get_card(cid):
            card = orig_get_card(cid)
            if card is not None and hasattr(card, "data"):
                delattr(card, "data")
            return card

        def anki26_update_cards(cards):
            orig_update_cards(cards)
            for c in cards:
                if c.id == 6001:
                    conn.execute("UPDATE cards SET data = '{}' WHERE id = ?", (c.id,))
                elif c.id == 6002:
                    conn.execute(
                        "UPDATE cards SET data = ? WHERE id = ?",
                        ('{"cd":"","d":5.120001,"dr":0.9,"s":15.419999}', c.id),
                    )
            conn.commit()

        env.col.get_card = anki26_get_card
        env.col.update_cards = anki26_update_cards

        res = env.call("rescue_backlog", {"mode": "amortize", "days": 5})
        self.assertTrue(res["data"]["success"])
        # Filtered-deck card 6004 (odid=99) must be skipped; only 6001, 6002, 6003 rescued.
        self.assertEqual(res["data"]["count"], 3)
        self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 6004").fetchone()[0], 397)

        undo = env.call("undo_rescue", {})
        self.assertTrue(undo["data"]["success"], f"undo_rescue failed: {undo['data'].get('message')}")
        ver = undo["data"]["verification"]
        self.assertEqual(ver["failed"], [])
        self.assertEqual(ver["mismatches"], [])
        self.assertEqual(ver["restored"], 3)

        # Verify real data corruption IS still caught by verify_restoration.
        from anki_modern_os.bridge.safety import verify_restoration
        snap = res["data"]["receipt"]["scheduleSnapshot"]
        conn.execute("UPDATE cards SET data = '' WHERE id = 6002")
        conn.commit()
        self.assertEqual(verify_restoration(env.col, snap), ["6002"])

    def test_12_vacation_shift_mid_batch_failure_rolls_back_committed_chunks_and_limits(self):
        """P0-1: A mid-batch failure in _shift_due_cards must roll back committed chunks and deck limits."""
        import anki_modern_os.bridge.vacation_service as vs

        env = SafetyEnv(92, 0)
        conn = env.col.conn
        for idx in range(12):
            nid, cid = 7000 + idx, 8000 + idx
            conn.execute(
                "INSERT INTO notes VALUES (?, ?, 1, 0, 0, '', 'Q\x1fA', 'Q', 0, 0, '')",
                (nid, f"p01-guid-{idx}"),
            )
            conn.execute(
                "INSERT INTO cards VALUES (?, ?, 1, 0, 0, 0, 2, 2, ?, 10, 2500, 3, 0, 0, 0, 0, 0, '')",
                (cid, nid, 398 + idx),
            )
        conn.commit()
        before = env.snap()

        orig_chunk = vs.BATCH_UPDATE_CHUNK
        orig_update_cards = env.col.update_cards
        shift_calls = 0

        def flaky_update_cards(cards):
            nonlocal shift_calls
            shift_calls += 1
            if shift_calls == 2:
                raise RuntimeError("injected chunk 2 I/O failure")
            return orig_update_cards(cards)

        env.col.update_cards = flaky_update_cards
        vs.BATCH_UPDATE_CHUNK = 5
        try:
            res = env.call("set_vacation", {
                "days": 4,
                "freezeNewCards": True,
                "shiftReviewCards": True,
                "freezeStreak": True,
            })
        finally:
            vs.BATCH_UPDATE_CHUNK = orig_chunk

        data = res["data"]
        self.assertFalse(data["success"])
        self.assertTrue(data["rolledBack"])
        self.assertEqual(data["rolledBackCardCount"], 5)
        self.assertFalse(env.cfg.get("vacation_state", {}).get("active", False))
        self.assertEqual(env.cfg.get("vacation_history", []), [])
        self.assertEqual(env.cfg.get("vacation_frozen_dates", []), [])

        d = compare(before, env.snap())
        self.assertEqual(d["cards_changed"], [])
        self.assertFalse(d["deck_limits_changed"])

    def test_13_vacation_shift_unrecoverable_rollback_preserves_snapshot(self):
        """P0-1: If rollback itself also fails after chunk 1 committed, preserve snapshot for later cancel."""
        import anki_modern_os.bridge.vacation_service as vs

        env = SafetyEnv(93, 0)
        conn = env.col.conn
        for idx in range(12):
            nid, cid = 7100 + idx, 8100 + idx
            conn.execute(
                "INSERT INTO notes VALUES (?, ?, 1, 0, 0, '', 'Q\x1fA', 'Q', 0, 0, '')",
                (nid, f"p01b-guid-{idx}"),
            )
            conn.execute(
                "INSERT INTO cards VALUES (?, ?, 1, 0, 0, 0, 2, 2, ?, 10, 2500, 3, 0, 0, 0, 0, 0, '')",
                (cid, nid, 398 + idx),
            )
        conn.commit()
        before = env.snap()

        orig_chunk = vs.BATCH_UPDATE_CHUNK
        orig_update_cards = env.col.update_cards
        orig_update_card = env.col.update_card
        call_num = 0

        def fail_chunk2_and_rollback(cards):
            nonlocal call_num
            call_num += 1
            if call_num == 1:
                return orig_update_cards(cards)
            raise RuntimeError("persistent DB write lock")

        def fail_single_update(card):
            raise RuntimeError("persistent DB write lock")

        env.col.update_cards = fail_chunk2_and_rollback
        env.col.update_card = fail_single_update
        vs.BATCH_UPDATE_CHUNK = 5
        try:
            res = env.call("set_vacation", {
                "days": 3,
                "freezeNewCards": False,
                "shiftReviewCards": True,
                "freezeStreak": False,
            })
        finally:
            vs.BATCH_UPDATE_CHUNK = orig_chunk

        data = res["data"]
        self.assertFalse(data["success"])
        self.assertFalse(data["rolledBack"])
        self.assertTrue(data["partialSaved"])
        self.assertEqual(data["unrecoveredCount"], 5)
        self.assertEqual(len(env.cfg["vacation_state"]["shifted_card_snapshot"]), 5)

        # Once DB write lock clears, cancel_vacation restores the 5 committed cards cleanly.
        env.col.update_cards = orig_update_cards
        env.col.update_card = orig_update_card
        recovered = env.call("cancel_vacation", {})["data"]
        self.assertTrue(recovered["success"])
        self.assertEqual(recovered["restoredCardCount"], 5)
        self.assertEqual(compare(before, env.snap())["cards_changed"], [])

    def test_14_cancel_vacation_failure_preserves_sidecar_snapshot_and_never_flattens_future_cards(self):
        """P0-2: cancel_vacation failure must keep sidecar snapshot and never call set_due_date('0')."""
        import tempfile
        import anki_modern_os.bridge.vacation_service as vs

        with tempfile.TemporaryDirectory(prefix="anki_p02_snap_") as snap_dir:
            env = SafetyEnv(94, 0)
            env.router.vacation_service._snapshots_dir_override = snap_dir
            conn = env.col.conn
            due_values = [395, 400, 405, 430, 460, 490, 520, 550, 580, 610]
            for idx, due_val in enumerate(due_values):
                nid, cid = 7200 + idx, 8200 + idx
                conn.execute(
                    "INSERT INTO notes VALUES (?, ?, 1, 0, 0, '', 'Q\x1fA', 'Q', 0, 0, '')",
                    (nid, f"p02-guid-{idx}"),
                )
                conn.execute(
                    "INSERT INTO cards VALUES (?, ?, 1, 0, 0, 0, 2, 2, ?, 15, 2500, 4, 0, 0, 0, 0, 0, '')",
                    (cid, nid, due_val),
                )
            conn.commit()
            before = env.snap()

            orig_inline = vs.INLINE_SNAPSHOT_LIMIT
            vs.INLINE_SNAPSHOT_LIMIT = 5
            try:
                started = env.call("set_vacation", {
                    "days": 5,
                    "freezeNewCards": False,
                    "shiftReviewCards": True,
                    "freezeStreak": False,
                })["data"]
            finally:
                vs.INLINE_SNAPSHOT_LIMIT = orig_inline

            self.assertTrue(started["success"])
            snap_name = env.cfg["vacation_state"]["shifted_snapshot_file"]
            self.assertTrue(snap_name)
            snap_file = Path(snap_dir) / snap_name
            self.assertTrue(snap_file.is_file())

            # (a) Collection unavailable -> abort cancel, keep active=True & keep sidecar file.
            svc = env.router.vacation_service
            orig_col_getter = svc._get_col
            svc._get_col = lambda: None
            try:
                res_no_col = svc.cancel_vacation({})
            finally:
                svc._get_col = orig_col_getter
            self.assertFalse(res_no_col["success"])
            self.assertTrue(env.cfg["vacation_state"]["active"])
            self.assertEqual(env.cfg["vacation_state"]["shifted_snapshot_file"], snap_name)
            self.assertTrue(snap_file.is_file())

            # (b) Schedule write error during cancel -> keep sidecar file & never flatten via set_due_date("0").
            orig_update_cards = env.col.update_cards
            orig_update_card = env.col.update_card
            orig_set_due_date = env.col.sched.set_due_date
            set_due_date_calls = []

            def tracked_set_due_date(cids, expr):
                set_due_date_calls.append((list(cids), expr))
                return orig_set_due_date(cids, expr)

            env.col.sched.set_due_date = tracked_set_due_date
            env.col.update_cards = lambda _cards: (_ for _ in ()).throw(RuntimeError("write error"))
            env.col.update_card = lambda _card: (_ for _ in ()).throw(RuntimeError("write error"))
            res_fail = env.call("cancel_vacation", {})["data"]
            self.assertFalse(res_fail["success"])
            self.assertFalse(res_fail["cardRestoreOk"])
            self.assertTrue(env.cfg["vacation_state"]["active"])
            self.assertEqual(env.cfg["vacation_state"]["shifted_snapshot_file"], snap_name)
            self.assertTrue(snap_file.is_file())
            self.assertEqual(
                set_due_date_calls,
                [],
                "cancel_vacation must never flatten future cards via set_due_date",
            )
            # Future card 8209 (orig 610 -> shifted 615) must remain untouched at 615.
            self.assertEqual(conn.execute("SELECT due FROM cards WHERE id = 8209").fetchone()[0], 615)

            # (c) Retry once writes succeed -> restores byte-for-byte & cleans up sidecar file.
            env.col.update_cards = orig_update_cards
            env.col.update_card = orig_update_card
            res_ok = env.call("cancel_vacation", {})["data"]
            self.assertTrue(res_ok["success"])
            self.assertTrue(res_ok["cardRestoreOk"])
            self.assertEqual(res_ok["restoredCardCount"], 10)
            self.assertFalse(env.cfg["vacation_state"]["active"])
            self.assertEqual(env.cfg["vacation_state"]["shifted_snapshot_file"], "")
            self.assertFalse(snap_file.exists())
            self.assertEqual(compare(before, env.snap())["cards_changed"], [])

    def test_15_sidecar_snapshot_security_atomicity_and_filtered_skip(self):
        """Sidecar snapshots use atomic unique writes, reject symlinks/traversal, and skip odid!=0 cards."""
        import os
        import tempfile
        from pathlib import Path
        import anki_modern_os.bridge.vacation_service as vs

        with tempfile.TemporaryDirectory(prefix="anki_sidecar_sec_") as snap_dir:
            outside_file = Path(snap_dir).parent / "outside_secret.json"
            outside_file.write_text('{"1":[10,5,2]}', encoding="utf-8")
            try:
                svc = vs.VacationService(col_getter=lambda: None, snapshots_dir=snap_dir)
                fname1 = svc._save_vacation_snapshot("vac1", {"1": {"due": 10, "ivl": 5, "queue": 2}})
                fname2 = svc._save_vacation_snapshot("vac1", {"1": {"due": 10, "ivl": 5, "queue": 2}})
                self.assertIsNotNone(fname1)
                self.assertIsNotNone(fname2)
                self.assertNotEqual(fname1, fname2)
                loaded = svc._load_vacation_snapshot({"shifted_snapshot_file": fname1})
                self.assertEqual(loaded, {"1": {"due": 10, "ivl": 5, "queue": 2}})
                self.assertEqual(list(Path(snap_dir).glob(".*.tmp")), [])

                # Traversal must return empty and leave outside file untouched
                self.assertEqual(svc._load_vacation_snapshot({"shifted_snapshot_file": "../outside_secret.json"}), {})
                svc._cleanup_vacation_snapshot({"shifted_snapshot_file": "../outside_secret.json"})
                self.assertTrue(outside_file.is_file())

                # Symlink inside snapshots_dir pointing outside must be rejected
                sym_path = Path(snap_dir) / "evil.json"
                try:
                    os.symlink(outside_file, sym_path)
                    has_symlink = True
                except OSError:
                    has_symlink = False
                if has_symlink:
                    self.assertEqual(svc._load_vacation_snapshot({"shifted_snapshot_file": "evil.json"}), {})
                    svc._cleanup_vacation_snapshot({"shifted_snapshot_file": "evil.json"})
                    self.assertTrue(outside_file.is_file())

                # Filtered-deck card (`odid != 0`) must be skipped cleanly without failing restore
                class _FakeCard:
                    def __init__(self, cid, due, ivl, queue, odid=0):
                        self.id = cid
                        self.due = due
                        self.ivl = ivl
                        self.queue = queue
                        self.odid = odid

                class _FakeCol:
                    def __init__(self):
                        self.cards = {1: _FakeCard(1, 20, 5, 2, odid=0), 2: _FakeCard(2, 1, 5, 2, odid=99)}
                        self.updated = []

                    def get_card(self, cid):
                        return self.cards[cid]

                    def update_cards(self, batch):
                        self.updated.extend([c.id for c in batch])

                col = _FakeCol()
                restored, failed, missing = svc._restore_card_schedule_detailed(
                    col,
                    {
                        "1": {"due": 10, "ivl": 5, "queue": 2},
                        "2": {"due": 12, "ivl": 5, "queue": 2},
                    },
                )
                self.assertEqual(restored, 1)
                self.assertEqual(failed, [])
                self.assertEqual(missing, ["2"])
                self.assertEqual(col.updated, [1])
                self.assertEqual(col.cards[2].due, 1)
            finally:
                outside_file.unlink(missing_ok=True)


if __name__ == "__main__":
    unittest.main()

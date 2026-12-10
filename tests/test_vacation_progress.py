# -*- coding: utf-8 -*-
"""Unit tests for VacationService & BridgeRouter live progress emission."""

import os
import sys
import tempfile
import unittest
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from _addon_bootstrap import ensure_importable

ensure_importable()

from anki_modern_os.bridge.router import BridgeRouter
from anki_modern_os.bridge.vacation_service import PROGRESS_YIELD_STEP, VacationService


class _FakeCard:
    def __init__(self, cid: int, due: int, ivl: int = 10, queue: int = 2, card_type: int = 2):
        self.id = cid
        self.due = due
        self.ivl = ivl
        self.queue = queue
        self.type = card_type
        self.odid = 0
        self.did = 1
        self.nid = cid

    def note(self):
        return SimpleNamespace(fields=[f"Front {self.id}", f"Back {self.id}"])


class _FakeDecks:
    def __init__(self):
        self._configs = {
            "1": {"id": 1, "name": "Default", "new": {"perDay": 20}},
        }

    def all_config(self):
        return list(self._configs.values())

    def get_config(self, cid):
        return self._configs.get(str(cid))

    def update_config(self, conf):
        self._configs[str(conf["id"])] = conf

    def all(self):
        return [{"id": 1, "name": "Default", "dyn": 0}]

    def get(self, did, default=False):
        return {"id": 1, "name": "Default", "dyn": 0}

    def name(self, did):
        return "Default"


class _FakeSched:
    def __init__(self, col, today: int = 100):
        self._col = col
        self.today = today

    def set_due_date(self, cids, spec):
        if "-" in str(spec):
            lo, hi = [int(x) for x in str(spec).split("-", 1)]
            span = max(1, hi - lo + 1)
            for idx, cid in enumerate(cids):
                self._col._cards[int(cid)].due = self.today + lo + (idx % span)
        else:
            offset = int(spec)
            for cid in cids:
                self._col._cards[int(cid)].due = self.today + offset


class _FakeCol:
    def __init__(self, card_count: int = 300, today: int = 100):
        self.crt = 1_700_000_000
        self._cards = {
            i: _FakeCard(i, due=today - 2 if i % 2 == 0 else today + 3)
            for i in range(1, card_count + 1)
        }
        self.decks = _FakeDecks()
        self.sched = _FakeSched(self, today=today)

    def card_count(self):
        return len(self._cards)

    def find_cards(self, query: str):
        if "is:due" in query and "-is:due" not in query:
            return [cid for cid, c in self._cards.items() if c.due <= self.sched.today]
        if "-is:due" in query:
            return [cid for cid, c in self._cards.items() if c.due > self.sched.today]
        return list(self._cards.keys())

    def get_card(self, cid: int):
        return self._cards.get(int(cid))

    def update_cards(self, cards):
        for c in cards:
            self._cards[int(c.id)] = c

    def update_card(self, card):
        self._cards[int(card.id)] = card


class TestVacationProgressEmission(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self._cfg = {}

    def tearDown(self):
        self._tmpdir.cleanup()

    def _make_service(self, col, events):
        def write_cfg(patch):
            self._cfg.update(patch)
            return self._cfg

        return VacationService(
            col_getter=lambda: col,
            mw_getter=lambda: None,
            config_getter=lambda: self._cfg,
            config_writer=write_cfg,
            snapshots_dir=self._tmpdir.name,
            progress_callback=lambda payload: events.append(payload),
        )

    def test_set_and_cancel_vacation_emit_staged_and_batched_progress(self):
        card_count = PROGRESS_YIELD_STEP + 60
        col = _FakeCol(card_count=card_count)
        events = []
        svc = self._make_service(col, events)

        res = svc.set_vacation({"days": 5, "reason": "休整"})
        self.assertTrue(res["success"])

        set_stages = [e["stage"] for e in events if e["action"] == "set_vacation"]
        self.assertIn("backup", set_stages)
        self.assertIn("freeze_limits", set_stages)
        self.assertIn("shift_cards", set_stages)
        self.assertEqual(set_stages[-1], "save_config")

        shift_events = [e for e in events if e["action"] == "set_vacation" and e["stage"] == "shift_cards"]
        self.assertGreaterEqual(len(shift_events), 3)
        self.assertEqual(shift_events[0]["processed"], 0)
        self.assertEqual(shift_events[0]["total"], card_count)
        self.assertEqual(shift_events[-1]["processed"], card_count)
        self.assertEqual(shift_events[-1]["total"], card_count)

        events.clear()
        cancel_res = svc.cancel_vacation({})
        self.assertTrue(cancel_res["success"])

        cancel_stages = [e["stage"] for e in events if e["action"] == "cancel_vacation"]
        self.assertEqual(cancel_stages[0], "load_snapshot")
        self.assertIn("restore_cards", cancel_stages)
        self.assertIn("restore_limits", cancel_stages)
        self.assertEqual(cancel_stages[-1], "save_config")

        restore_events = [
            e for e in events if e["action"] == "cancel_vacation" and e["stage"] == "restore_cards"
        ]
        self.assertGreaterEqual(len(restore_events), 3)
        self.assertEqual(restore_events[-1]["processed"], card_count)
        self.assertEqual(restore_events[-1]["total"], card_count)

    def test_end_vacation_and_rescue_and_undo_emit_progress(self):
        col = _FakeCol(card_count=40)
        events = []
        svc = self._make_service(col, events)

        svc.set_vacation({"days": 2, "reason": "休整", "shiftReviewCards": False})
        events.clear()
        end_res = svc.end_vacation({})
        self.assertTrue(end_res["success"])
        self.assertEqual(
            [e["stage"] for e in events if e["action"] == "end_vacation"],
            ["restore_limits", "save_config"],
        )

        events.clear()
        rescue_res = svc.rescue_backlog({"mode": "amortize", "days": 5})
        self.assertTrue(rescue_res["success"])
        rescue_stages = [e["stage"] for e in events if e["action"] == "rescue_backlog"]
        self.assertEqual(
            rescue_stages,
            ["scan_cards", "backup", "reschedule_cards", "build_receipt", "save_config"],
        )

        events.clear()
        undo_res = svc.undo_last_rescue({})
        self.assertTrue(undo_res["success"])
        undo_stages = [e["stage"] for e in events if e["action"] == "undo_rescue"]
        self.assertEqual(
            undo_stages,
            ["check_conflicts", "restore_cards", "verify", "save_config"],
        )

    def test_progress_callback_errors_never_abort_vacation(self):
        col = _FakeCol(card_count=10)

        def failing_cb(_payload):
            raise RuntimeError("webview closed")

        svc = VacationService(
            col_getter=lambda: col,
            mw_getter=lambda: None,
            config_getter=lambda: self._cfg,
            config_writer=lambda p: (self._cfg.update(p) or self._cfg),
            snapshots_dir=self._tmpdir.name,
            progress_callback=failing_cb,
        )
        res = svc.set_vacation({"days": 3, "reason": "休整"})
        self.assertTrue(res["success"])

    def test_router_wires_vacation_progress_callback(self):
        col = _FakeCol(card_count=5)
        events = []
        router = BridgeRouter(
            col_getter=lambda: col,
            mw_getter=lambda: None,
            config_getter=lambda: self._cfg,
            config_writer=lambda p: (self._cfg.update(p) or self._cfg),
            vacation_progress_callback=lambda payload: events.append(payload),
        )
        self.assertIsNotNone(router.vacation_service._progress_callback)
        router.vacation_service._emit_progress("set_vacation", "backup", 0, 0)
        self.assertEqual(
            events,
            [{"action": "set_vacation", "stage": "backup", "processed": 0, "total": 0}],
        )


if __name__ == "__main__":
    unittest.main()

# -*- coding: utf-8 -*-
"""Comprehensive tests for native Anki Easy Days (`easyDaysPercentages`) scheduling
in Backlog Rescue (`rescue_backlog`) and Vacation Mode (`set_vacation`).
"""

from __future__ import annotations

import datetime
import math
import os
import shutil
import sys
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

from anki_modern_os.bridge.easy_days import (  # noqa: E402
    build_deck_easy_days_map,
    classify_easy_day_weight,
    normalize_easy_days,
    plan_amortize_offsets,
    plan_shift_offset,
    plan_vacation_due,
    summarize_collection_easy_days,
)
from anki_modern_os.bridge.vacation_service import VacationService  # noqa: E402


class _FakeCard:
    def __init__(self, cid: int, due: int, did: int = 1, ivl: int = 10):
        self.id = cid
        self.due = due
        self.did = did
        self.ivl = ivl
        self.queue = 2
        self.type = 2
        self.odid = 0
        self.nid = cid

    def note(self):
        return SimpleNamespace(fields=[f"Card {self.id}", "Back"])


class _FakeDecks:
    def __init__(self, configs, decks):
        self._configs = {str(c["id"]): dict(c) for c in configs}
        self._decks = {str(d["id"]): dict(d) for d in decks}

    def all_config(self):
        return list(self._configs.values())

    def get_config(self, cid):
        return self._configs.get(str(cid))

    def update_config(self, conf):
        self._configs[str(conf["id"])] = conf

    def all(self):
        return list(self._decks.values())

    def get(self, did, default=False):
        return self._decks.get(str(did))

    def name(self, did):
        d = self._decks.get(str(did))
        return d["name"] if d else "Default"


class _FakeSched:
    def __init__(self, col, today: int = 500):
        self._col = col
        self.today = today
        self.calls = []

    def set_due_date(self, cids, spec):
        self.calls.append((list(cids), str(spec)))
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
    def __init__(self, cards, configs, decks, today: int = 500):
        self.crt = 1_700_000_000
        self._cards = {c.id: c for c in cards}
        self.decks = _FakeDecks(configs, decks)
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


class TestEasyDaysPureMath(unittest.TestCase):
    def test_normalize_easy_days_edge_cases(self):
        self.assertIsNone(normalize_easy_days(None))
        self.assertIsNone(normalize_easy_days([]))
        self.assertIsNone(normalize_easy_days([1.0] * 6))
        self.assertIsNone(normalize_easy_days([1.0] * 7))
        self.assertIsNone(normalize_easy_days([0.5] * 7))
        self.assertIsNone(normalize_easy_days([0.0] * 7))
        self.assertIsNone(normalize_easy_days([1.0, float("nan"), 1.0, 1.0, 1.0, 1.0, 0.0]))
        self.assertIsNone(normalize_easy_days([True, 1.0, 1.0, 1.0, 1.0, 1.0, 0.0]))
        norm = normalize_easy_days([1.0, 1.0, 1.0, 1.0, 1.0, 0.5, 0.0])
        self.assertEqual(norm, (1.0, 1.0, 1.0, 1.0, 1.0, 0.5, 0.0))
        self.assertEqual(classify_easy_day_weight(0.0), "minimum")
        self.assertEqual(classify_easy_day_weight(0.5), "reduced")
        self.assertEqual(classify_easy_day_weight(1.0), "normal")

    def test_amortize_skips_minimum_and_weights_reduced_interleaved(self):
        # 2026-01-05 is Monday (weekday=0); 1..7 covers Tue..Mon (Sat=5 is +5, Sun=6 is +6)
        today = datetime.date(2026, 1, 5)
        weights = (1.0, 1.0, 1.0, 1.0, 1.0, 0.5, 0.0)
        cids = list(range(1, 111))  # 110 cards -> exact 20 per normal day (5*20=100) + 10 on Sat + 0 on Sun
        buckets, skipped = plan_amortize_offsets(cids, today, 7, weights)
        self.assertEqual(skipped, 1)
        self.assertNotIn(6, buckets, "Sunday (offset 6) must receive 0 cards")
        self.assertEqual(len(buckets[5]), 10, "Saturday (0.5) must receive half a normal day")
        for normal_off in (1, 2, 3, 4, 7):
            self.assertEqual(len(buckets[normal_off]), 20)
        self.assertEqual(sum(len(v) for v in buckets.values()), 110)
        # Adjacent card IDs should be interleaved across different days, not clumped
        self.assertNotEqual(buckets[1][0] + 1, buckets[1][1])

    def test_amortize_short_all_minimum_window_falls_back_to_next_open_day(self):
        # 2026-01-09 is Friday (weekday=4); days=2 covers Sat (+1) & Sun (+2) both 0.0
        today = datetime.date(2026, 1, 9)
        weights = (1.0, 1.0, 1.0, 1.0, 1.0, 0.0, 0.0)
        buckets, skipped = plan_amortize_offsets([10, 11, 12], today, 2, weights)
        self.assertEqual(skipped, 2)
        self.assertEqual(buckets, {3: [10, 11, 12]}, "Must advance to Monday (offset 3)")

    def test_shift_offset_skips_minimum_but_keeps_reduced(self):
        # 2026-01-08 is Thursday (weekday=3): +2 = Sat (0.5), +3 = Sun (0.0) -> +4 = Mon (1.0)
        today = datetime.date(2026, 1, 8)
        weights = (1.0, 1.0, 1.0, 1.0, 1.0, 0.5, 0.0)
        self.assertEqual(plan_shift_offset(today, 2, weights), 2)
        self.assertEqual(plan_shift_offset(today, 3, weights), 4)

    def test_vacation_due_single_and_weekend_rest_days(self):
        # 2026-01-07 is Wednesday (weekday=2), days=3 -> min_allowed = sched_today + 3 (Saturday)
        today = datetime.date(2026, 1, 7)
        sched_today = 500

        # Case 1: Only Sunday = 0.0, Sat & Mon = 1.0 -> Thursday future card (+1 -> base +4 = Sun) alternates Sat/Mon
        w_sun = (1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.0)
        due_a, adj_a = plan_vacation_due(501, sched_today, today, 3, w_sun, is_due_or_overdue=False, balance_index=0)
        due_b, adj_b = plan_vacation_due(501, sched_today, today, 3, w_sun, is_due_or_overdue=False, balance_index=1)
        self.assertTrue(adj_a and adj_b)
        self.assertEqual({due_a, due_b}, {503, 505})

        # Case 2: Sat = 0.5, Sun = 0.0, Mon = 1.0 -> prefers higher-weight Monday (505)
        w_sat_red = (1.0, 1.0, 1.0, 1.0, 1.0, 0.5, 0.0)
        due_pref, adj_pref = plan_vacation_due(501, sched_today, today, 3, w_sat_red, is_due_or_overdue=False, balance_index=0)
        self.assertTrue(adj_pref)
        self.assertEqual(due_pref, 505)

        # Case 3: Weekend Sat=0.0, Sun=0.0 -> due/overdue never pulled into vacation; advances to Monday (505)
        w_wknd = (1.0, 1.0, 1.0, 1.0, 1.0, 0.0, 0.0)
        due_ov, adj_ov = plan_vacation_due(495, sched_today, today, 3, w_wknd, is_due_or_overdue=True, balance_index=0)
        self.assertTrue(adj_ov)
        self.assertEqual(due_ov, 505)

        # Next week's Sat (+10) -> Fri (+9); next week's Sun (+11) -> Mon (+12)
        due_sat2, _ = plan_vacation_due(507, sched_today, today, 3, w_wknd, is_due_or_overdue=False, balance_index=0)
        due_sun2, _ = plan_vacation_due(508, sched_today, today, 3, w_wknd, is_due_or_overdue=False, balance_index=0)
        self.assertEqual(due_sat2, 509)
        self.assertEqual(due_sun2, 512)


class TestEasyDaysServiceIntegration(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self._cfg = {}

    def tearDown(self):
        self._tmpdir.cleanup()

    def _make_service(self, col):
        return VacationService(
            col_getter=lambda: col,
            mw_getter=lambda: None,
            config_getter=lambda: self._cfg,
            config_writer=lambda p: (self._cfg.update(p) or self._cfg),
            snapshots_dir=self._tmpdir.name,
        )

    def test_mixed_presets_rescue_respects_each_decks_own_easy_days(self):
        # 2026-01-05 is Monday (weekday=0):
        # Deck 1 (conf 1): Sunday (offset 6) = 0.0
        # Deck 2 (conf 2): Wednesday (offset 2) = 0.0
        # Deck 3 (conf 3): Uniform (no Easy Days)
        fixed_today = datetime.date(2026, 1, 5)
        cards = (
            [_FakeCard(i, due=495, did=1) for i in range(1, 13)]
            + [_FakeCard(i, due=495, did=2) for i in range(101, 113)]
            + [_FakeCard(i, due=495, did=3) for i in range(201, 208)]
        )
        configs = [
            {"id": 1, "name": "SunOff", "new": {"perDay": 20}, "easyDaysPercentages": [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.0]},
            {"id": 2, "name": "WedOff", "new": {"perDay": 20}, "easyDaysPercentages": [1.0, 1.0, 0.0, 1.0, 1.0, 1.0, 1.0]},
            {"id": 3, "name": "Normal", "new": {"perDay": 20}, "easyDaysPercentages": [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0]},
        ]
        decks = [
            {"id": 1, "name": "D1", "dyn": 0, "conf": 1},
            {"id": 2, "name": "D2", "dyn": 0, "conf": 2},
            {"id": 3, "name": "D3", "dyn": 0, "conf": 3},
        ]
        col = _FakeCol(cards, configs, decks, today=500)
        summary = summarize_collection_easy_days(col)
        self.assertTrue(summary["enabled"])
        self.assertTrue(summary["mixedPresets"])
        self.assertEqual(summary["minimumWeekdays"], [2, 6])
        self.assertIsNone(summary["effectiveWeights"])

        svc = self._make_service(col)
        with patch("anki_modern_os.bridge.vacation_service.logical_today", return_value=fixed_today):
            res = svc.rescue_backlog({"mode": "amortize", "days": 7, "respectEasyDays": True})
        self.assertTrue(res["success"])
        self.assertTrue(res["receipt"]["easyDaysApplied"])
        for cid in range(1, 13):
            self.assertNotEqual(col.get_card(cid).due, 506, "Deck 1 cards must skip Sunday")
        for cid in range(101, 113):
            self.assertNotEqual(col.get_card(cid).due, 502, "Deck 2 cards must skip Wednesday")

    def test_respect_easy_days_false_uses_uniform_fast_path(self):
        fixed_today = datetime.date(2026, 1, 5)
        cards = [_FakeCard(i, due=495, did=1) for i in range(1, 15)]
        configs = [
            {"id": 1, "name": "SunOff", "new": {"perDay": 20}, "easyDaysPercentages": [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.0]},
        ]
        decks = [{"id": 1, "name": "Default", "dyn": 0, "conf": 1}]
        col = _FakeCol(cards, configs, decks, today=500)
        svc = self._make_service(col)
        with patch("anki_modern_os.bridge.vacation_service.logical_today", return_value=fixed_today):
            res = svc.rescue_backlog({"mode": "amortize", "days": 7, "respectEasyDays": False})
        self.assertTrue(res["success"])
        self.assertFalse(res["receipt"]["easyDaysApplied"])
        self.assertEqual(len(col.sched.calls), 1)
        self.assertEqual(col.sched.calls[0][1], "1-7")

    def test_vacation_shift_avoids_rest_days_and_cancel_restores_exact_and_preserves_preset(self):
        # 2026-01-08 is Thursday (weekday=3), days=3 -> return day is Sunday (weekday=6, 0.0)!
        fixed_today = datetime.date(2026, 1, 8)
        orig_dues = {1: 498, 2: 500, 3: 504, 4: 505, 5: 507}
        cards = [_FakeCard(cid, due=d, did=1) for cid, d in orig_dues.items()]
        easy_vec = [1.0, 1.0, 1.0, 1.0, 1.0, 0.5, 0.0]
        configs = [
            {"id": 1, "name": "Default", "new": {"perDay": 20}, "easyDaysPercentages": list(easy_vec)},
        ]
        decks = [{"id": 1, "name": "Default", "dyn": 0, "conf": 1}]
        col = _FakeCol(cards, configs, decks, today=500)
        svc = self._make_service(col)

        with patch("anki_modern_os.bridge.vacation_service.logical_today", return_value=fixed_today):
            res = svc.set_vacation({
                "days": 3,
                "freezeNewCards": True,
                "shiftReviewCards": True,
                "freezeStreak": True,
                "respectEasyDays": True,
            })
        self.assertTrue(res["success"])
        self.assertTrue(res["vacation"]["easyDaysApplied"])
        self.assertGreater(res["vacation"]["easyDaysAdjustedCount"], 0)
        # No card may land on Sunday (weekday 6) and no card may land inside vacation (< 503)
        for cid in orig_dues:
            new_due = col.get_card(cid).due
            self.assertGreaterEqual(new_due, 503)
            wd = (fixed_today + datetime.timedelta(days=new_due - 500)).weekday()
            self.assertNotEqual(wd, 6, f"Card {cid} landed on Sunday rest day")
        # Preset easyDaysPercentages must remain untouched even while new.perDay is frozen to 0
        self.assertEqual(col.decks.get_config(1)["new"]["perDay"], 0)
        self.assertEqual(col.decks.get_config(1)["easyDaysPercentages"], easy_vec)

        cancel_res = svc.cancel_vacation({})
        self.assertTrue(cancel_res["success"])
        for cid, orig_due in orig_dues.items():
            self.assertEqual(col.get_card(cid).due, orig_due)
        self.assertEqual(col.decks.get_config(1)["new"]["perDay"], 20)
        self.assertEqual(col.decks.get_config(1)["easyDaysPercentages"], easy_vec)


class TestRealAnki26EasyDaysEndToEnd(unittest.TestCase):
    """End-to-end verification on a real Anki 26 Collection in an isolated temp directory."""

    def test_real_anki_collection_rescue_and_vacation_roundtrip(self):
        try:
            from anki.collection import Collection
        except Exception:
            self.skipTest("anki package not available in this Python environment")

        tmp = tempfile.mkdtemp(prefix="anki_easydays_e2e_")
        col = None
        try:
            col = Collection(os.path.join(tmp, "collection.anki2"))
            conf = col.decks.all_config()[0]
            easy_vec = [1.0, 1.0, 1.0, 1.0, 1.0, 0.5, 0.0]
            conf["easyDaysPercentages"] = list(easy_vec)
            col.decks.update_config(conf)

            model = col.models.by_name("Basic")
            sched_today = int(col.sched.today)
            cids = []
            for idx in range(14):
                note = col.new_note(model)
                note.fields[0] = f"Q{idx}"
                note.fields[1] = f"A{idx}"
                col.add_note(note, 1)
                card = note.cards()[0]
                card.type = 2
                card.queue = 2
                card.ivl = 12
                card.due = sched_today - 3 if idx < 10 else sched_today + (idx - 9)
                col.update_card(card)
                cids.append(card.id)

            before_dues = {cid: col.get_card(cid).due for cid in cids}
            cfg = {}
            svc = VacationService(
                col_getter=lambda: col,
                mw_getter=lambda: None,
                config_getter=lambda: cfg,
                config_writer=lambda p: (cfg.update(p) or cfg),
                snapshots_dir=tmp,
            )

            fixed_today = datetime.date(2026, 1, 5)  # Monday
            with patch("anki_modern_os.bridge.vacation_service.logical_today", return_value=fixed_today):
                r_res = svc.rescue_backlog({"mode": "amortize", "days": 7, "respectEasyDays": True})
            self.assertTrue(r_res["success"])
            self.assertTrue(r_res["receipt"]["easyDaysApplied"])
            for cid in cids[:10]:
                due_val = col.get_card(cid).due
                wd = (fixed_today + datetime.timedelta(days=due_val - sched_today)).weekday()
                self.assertNotEqual(wd, 6, "Rescued card must not land on Sunday")

            u_res = svc.undo_last_rescue({})
            self.assertTrue(u_res["success"])
            for cid in cids:
                self.assertEqual(col.get_card(cid).due, before_dues[cid])

            # Vacation shift + cancel on Thursday (+3 lands on Sunday rest day)
            fixed_thu = datetime.date(2026, 1, 8)
            with patch("anki_modern_os.bridge.vacation_service.logical_today", return_value=fixed_thu):
                v_res = svc.set_vacation({
                    "days": 3,
                    "freezeNewCards": True,
                    "shiftReviewCards": True,
                    "freezeStreak": True,
                    "respectEasyDays": True,
                })
            self.assertTrue(v_res["success"])
            for cid in cids:
                due_val = col.get_card(cid).due
                self.assertGreaterEqual(due_val, sched_today + 3)
                wd = (fixed_thu + datetime.timedelta(days=due_val - sched_today)).weekday()
                self.assertNotEqual(wd, 6, "Vacation-shifted card must not land on Sunday")

            c_res = svc.cancel_vacation({})
            self.assertTrue(c_res["success"])
            for cid in cids:
                self.assertEqual(col.get_card(cid).due, before_dues[cid])
            reloaded_conf = col.decks.get_config(conf["id"])
            self.assertEqual(reloaded_conf.get("easyDaysPercentages"), easy_vec)
        finally:
            if col is not None:
                try:
                    col.close()
                except Exception:
                    pass
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()

# -*- coding: utf-8 -*-
"""Tests for study countdown goals, exam pacing forecast, profile isolation & packaging privacy."""

from __future__ import annotations

import copy
import datetime
import json
import sqlite3
import unittest
from pathlib import Path
from types import SimpleNamespace

from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

from anki_modern_os.bridge.deck_service import DeckService  # noqa: E402
from anki_modern_os.bridge.profile_config import (  # noqa: E402
    PROFILE_SCOPED_KEYS,
    _extract_verifiable_ids,
    read_profile_scoped_config,
    write_profile_scoped_config,
)
from anki_modern_os.bridge.router import BridgeRouter  # noqa: E402
from anki_modern_os.scripts import build_ankiaddon  # noqa: E402


class _SqlDB:
    def __init__(self, conn: sqlite3.Connection):
        self._conn = conn

    def all(self, query: str, *params):
        return self._conn.execute(query, params).fetchall()

    def first(self, query: str, *params):
        return self._conn.execute(query, params).fetchone()

    def scalar(self, query: str, *params):
        row = self._conn.execute(query, params).fetchone()
        return row[0] if row else None


def _build_deck_tree():
    child_b = SimpleNamespace(
        deck_id=12,
        name="B",
        new_count=10,
        learn_count=0,
        review_count=0,
        children=[],
    )
    parent_a = SimpleNamespace(
        deck_id=10,
        name="A",
        new_count=20,
        learn_count=0,
        review_count=0,
        children=[child_b],
    )
    standalone_c = SimpleNamespace(
        deck_id=20,
        name="C",
        new_count=5,
        learn_count=0,
        review_count=0,
        children=[],
    )
    return SimpleNamespace(children=[parent_a, standalone_c])


class _FakeCol:
    def __init__(self, cutoff_dt: datetime.datetime):
        self.conn = sqlite3.connect(":memory:")
        self.conn.execute(
            "CREATE TABLE cards (id INTEGER PRIMARY KEY, did INTEGER, queue INTEGER, type INTEGER, due INTEGER, ivl INTEGER)"
        )
        self.conn.execute(
            "CREATE TABLE revlog (id INTEGER PRIMARY KEY, cid INTEGER, ease INTEGER, time INTEGER, type INTEGER, lastIvl INTEGER)"
        )
        self.conn.commit()
        self.db = _SqlDB(self.conn)
        cutoff_ts = int(cutoff_dt.timestamp())
        self.sched = SimpleNamespace(
            today=100,
            day_cutoff=cutoff_ts,
            deck_due_tree=_build_deck_tree,
        )
        self._configs = {
            1: {"id": 1, "name": "SharedPreset", "new": {"perDay": 10}, "rev": {"perDay": 200}},
            2: {"id": 2, "name": "ExclusiveC", "new": {"perDay": 5}, "rev": {"perDay": 200}},
        }
        self._deck_to_conf = {10: 1, 12: 1, 20: 2}
        self.decks = SimpleNamespace(
            config_dict_for_deck_id=lambda did: self._configs[self._deck_to_conf.get(int(did), 1)],
            update_config=lambda conf: self._configs.__setitem__(int(conf["id"]), conf),
            children=lambda did: [("A::B", 12)] if int(did) == 10 else [],
            get=lambda did, default=False: {"id": int(did), "name": str(did)},
        )
        self.tags = SimpleNamespace(all=lambda: [])

    def get_preferences(self):
        return SimpleNamespace(rollover=4)

    def close(self):
        self.conn.close()


class StudyGoalsUnitTests(unittest.TestCase):
    def test_normalize_study_goals_validation_and_limits(self):
        raw = [
            {"id": "bad 1!@#", "title": "   ", "targetDate": "2026-12-30"},
            {"id": "g_invalid_date", "title": "Invalid Date", "targetDate": "2026-02-31"},
            {
                "id": "g1",
                "title": "  考研初试  ",
                "targetDate": "2026-12-20",
                "deckIds": ["10", "10", "abc", "-1", 20],
                "bufferDays": 120,
                "pinned": True,
                "archived": False,
            },
            {
                "id": "g2",
                "title": "法考客观",
                "target_date": "2026-12-25",
                "deck_ids": ["30"],
                "buffer_days": -5,
                "pinned": True,  # second pinned must be coerced to False
            },
            {
                "id": "g3",
                "title": "已归档项目",
                "targetDate": "2026-10-01",
                "pinned": True,
                "archived": True,
            },
        ]
        # Append 10 more valid goals to test 10-goal hard cap
        for i in range(10):
            raw.append({
                "id": f"extra_{i}",
                "title": f"Extra {i}",
                "targetDate": "2027-01-10",
                "pinned": False,
            })

        norm = DeckService.normalize_study_goals(raw)
        self.assertEqual(len(norm), 10)
        self.assertEqual(norm[0]["id"], "g1")
        self.assertEqual(norm[0]["title"], "考研初试")
        self.assertEqual(norm[0]["deckIds"], ["10", "20"])
        self.assertEqual(norm[0]["bufferDays"], 60)
        self.assertTrue(norm[0]["pinned"])

        self.assertEqual(norm[1]["id"], "g2")
        self.assertEqual(norm[1]["bufferDays"], 0)
        self.assertFalse(norm[1]["pinned"])

        self.assertEqual(norm[2]["id"], "g3")
        self.assertTrue(norm[2]["archived"])
        self.assertFalse(norm[2]["pinned"])

    def test_pacing_excludes_suspended_dedups_subdecks_respects_cutoff_and_vacation(self):
        # cutoff = 2026-11-24 04:00 -> logicalDate is 2026-11-23
        col = _FakeCol(datetime.datetime(2026, 11, 24, 4, 0, 0))
        self.addCleanup(col.close)

        rows = [
            # Deck A (did=10): 20 active cards: 10 studied (type=2), 8 active unseen new, 2 buried unseen new (queue=-2)
            *[(1000 + i, 10, 2, 2, 100, 5) for i in range(10)],
            *[(1100 + i, 10, 0, 0, 0, 0) for i in range(8)],
            *[(1200 + i, 10, -2, 0, 0, 0) for i in range(2)],
            # Plus 5 suspended new cards in A (MUST be excluded)
            *[(1300 + i, 10, -1, 0, 0, 0) for i in range(5)],
            # Deck A::B (did=12): 30 active unseen new cards, 5 suspended cards
            *[(2000 + i, 12, 0, 0, 0, 0) for i in range(30)],
            *[(2100 + i, 12, -1, 2, 100, 10) for i in range(5)],
            # Deck C (did=20): 60 active unseen new cards, 10 reviewed
            *[(3000 + i, 20, 0, 0, 0, 0) for i in range(60)],
            *[(3100 + i, 20, 2, 2, 100, 21) for i in range(10)],
        ]
        col.conn.executemany(
            "INSERT INTO cards (id, did, queue, type, due, ivl) VALUES (?, ?, ?, ?, ?, ?)",
            rows,
        )
        col.conn.commit()

        cfg = {
            "vacation_state": {
                "active": True,
                "start_date": "2026-11-25",
                "end_date": "2026-11-26",
            },
            "study_goals": [
                {
                    "id": "exam_main",
                    "title": "考研初试",
                    "targetDate": "2026-12-03",  # logical today=2026-11-23 -> daysLeft=10
                    "deckIds": ["10", "12", "20"],  # 12 is child of 10 -> deduped to ["10", "20"]
                    "bufferDays": 3,  # window=10-3=7 (Nov 23..Nov 29); overlap with vac Nov 25..26 = 2 -> effective=5 study days
                    "pinned": True,
                },
                {
                    "id": "exam_sprint",
                    "title": "冲刺阶段",
                    "targetDate": "2026-11-26",  # daysLeft=3 <= bufferDays=7 -> sprint window
                    "deckIds": ["10"],
                    "bufferDays": 7,
                },
            ],
        }

        svc = DeckService(lambda: col, config_getter=lambda: cfg)
        dash = svc.get_dashboard({"language": "zh-CN"})
        # Verify DeckItem exposes exact subtree activeCards / unseenNewCards excluding suspended cards
        decks_by_id = {d["id"]: d for d in dash["decks"]}
        self.assertEqual(decks_by_id["10"]["activeCards"], 50)
        self.assertEqual(decks_by_id["10"]["unseenNewCards"], 40)
        self.assertEqual(decks_by_id["12"]["activeCards"], 30)
        self.assertEqual(decks_by_id["12"]["unseenNewCards"], 30)
        self.assertEqual(decks_by_id["20"]["activeCards"], 70)
        self.assertEqual(decks_by_id["20"]["unseenNewCards"], 60)

        snapshot = dash["studyGoals"]
        self.assertEqual(snapshot["logicalDate"], "2026-11-23")
        self.assertEqual(len(snapshot["goals"]), 2)

        g1 = snapshot["goals"][0]
        self.assertEqual(g1["daysLeft"], 10)
        p1 = g1["pacing"]
        self.assertEqual(p1["deckCount"], 2)  # A (covering A::B) + C, no double counting
        # A subtree: A has 20 active (10 unseen), A::B has 30 active (30 unseen) -> A root: 50 active, 40 unseen, 10 studied
        # C: 70 active, 60 unseen, 10 studied -> Total: 120 active, 100 unseen, 20 studied
        self.assertEqual(p1["activeTotal"], 120)
        self.assertEqual(p1["unseenNew"], 100)
        self.assertEqual(p1["studiedCount"], 20)
        self.assertEqual(p1["newCardWindowDays"], 7)
        self.assertEqual(p1["effectiveBufferDays"], 3)
        self.assertEqual(p1["vacationOverlapDays"], 2)
        self.assertEqual(p1["effectiveStudyDays"], 5)

        deck_a, deck_c = p1["decks"][0], p1["decks"][1]
        self.assertEqual(deck_a["deckId"], "10")
        self.assertEqual(deck_a["unseenNew"], 40)
        self.assertEqual(deck_a["currentNewPerDay"], 10)  # shared preset 1 -> 10/day * 5 = 50 >= 40 -> on_track!
        self.assertEqual(deck_a["suggestedNewPerDay"], 8)  # ceil(40 / 5)
        self.assertEqual(deck_a["projectedShortfall"], 0)
        self.assertEqual(deck_a["status"], "on_track")
        self.assertTrue(deck_a["isPresetShared"])
        self.assertIn("A::B", deck_a["sharedDeckNames"])

        self.assertEqual(deck_c["deckId"], "20")
        self.assertEqual(deck_c["unseenNew"], 60)
        self.assertEqual(deck_c["currentNewPerDay"], 5)  # 5/day * 5 = 25 -> shortfall 35!
        self.assertEqual(deck_c["suggestedNewPerDay"], 12)  # ceil(60 / 5)
        self.assertEqual(deck_c["projectedShortfall"], 35)
        self.assertEqual(deck_c["status"], "behind")
        self.assertFalse(deck_c["isPresetShared"])

        # Mixed decks where C is behind: suggested total preserves A's 10 + raises C to 12 = 22 >= current 15!
        self.assertEqual(p1["status"], "behind")
        self.assertEqual(p1["currentNewPerDayTotal"], 15)
        self.assertEqual(p1["suggestedNewPerDayTotal"], 22)
        self.assertGreaterEqual(p1["suggestedNewPerDayTotal"], p1["currentNewPerDayTotal"])
        self.assertEqual(p1["projectedShortfall"], 35)
        # C needs ceil(60 / 5) = 12 study days from 2026-11-23 + 2 blocked vacation days (Nov 25-26) -> day offset = 11 + 2 = 13 -> 2026-12-06
        self.assertEqual(p1["daysNeededAtCurrent"], 12)
        self.assertEqual(p1["estimatedFinishDate"], "2026-12-06")

        # Sprint goal: daysLeft=3 (Nov 23..25), overlaps 1 day with vacation Nov 25..26 -> effective=2 study days
        g2 = snapshot["goals"][1]
        p2 = g2["pacing"]
        self.assertEqual(g2["daysLeft"], 3)
        self.assertTrue(p2["inSprintBuffer"])
        self.assertEqual(p2["effectiveBufferDays"], 0)
        self.assertEqual(p2["vacationOverlapDays"], 1)
        self.assertEqual(p2["effectiveStudyDays"], 2)
        self.assertEqual(p2["status"], "sprint")
        self.assertEqual(p2["projectedShortfall"], 20)  # 40 unseen - 10/day * 2 days = 20

    def test_router_save_and_get_study_goals_roundtrip(self):
        col = _FakeCol(datetime.datetime(2026, 11, 24, 4, 0, 0))
        self.addCleanup(col.close)
        col.conn.execute(
            "INSERT INTO cards (id, did, queue, type, due, ivl) VALUES (1, 10, 0, 0, 0, 0)"
        )
        col.conn.commit()

        cfg = {}

        def write_cfg(patch):
            cfg.update(copy.deepcopy(patch))
            return copy.deepcopy(cfg)

        router = BridgeRouter(
            col_getter=lambda: col,
            mw_getter=lambda: None,
            config_getter=lambda: copy.deepcopy(cfg),
            config_writer=write_cfg,
        )

        save_res = router.action_save_study_goals({
            "goals": [
                {
                    "id": "my_goal",
                    "title": "JLPT N1",
                    "targetDate": "2026-12-10",
                    "deckIds": ["10"],
                    "bufferDays": 5,
                    "pinned": True,
                }
            ]
        })
        self.assertTrue(save_res["saved"])
        self.assertEqual(len(cfg["study_goals"]), 1)
        self.assertEqual(save_res["studyGoals"]["goals"][0]["title"], "JLPT N1")
        self.assertEqual(save_res["studyGoals"]["goals"][0]["pacing"]["unseenNew"], 1)

        get_res = router.action_get_study_goals({})
        self.assertEqual(get_res["studyGoals"]["goals"][0]["id"], "my_goal")

    def test_profile_isolation_and_privacy_stripping(self):
        self.assertIn("study_goals", PROFILE_SCOPED_KEYS)
        self.assertIn("study_goals", build_ankiaddon.PRIVATE_CONFIG_KEYS)

        raw_store = {"theme": "auto"}

        def write_raw(next_data):
            raw_store.clear()
            raw_store.update(copy.deepcopy(next_data))

        mw_a = SimpleNamespace(
            pm=SimpleNamespace(name="ProfileA", profiles=lambda: ["ProfileA", "ProfileB"]),
            col=None,
        )
        mw_b = SimpleNamespace(
            pm=SimpleNamespace(name="ProfileB", profiles=lambda: ["ProfileA", "ProfileB"]),
            col=None,
        )

        write_profile_scoped_config(
            raw_store,
            {"study_goals": [{"id": "a", "title": "A Exam", "targetDate": "2026-12-20", "deckIds": ["42"]}]},
            mw=mw_a,
            raw_writer=write_raw,
        )
        cfg_a = read_profile_scoped_config(raw_store, mw=mw_a)
        cfg_b = read_profile_scoped_config(raw_store, mw=mw_b)

        self.assertEqual(len(cfg_a.get("study_goals") or []), 1)
        self.assertEqual(cfg_b.get("study_goals", []), [])

        _, deck_ids, _, _ = _extract_verifiable_ids(cfg_a)
        self.assertIn(42, deck_ids)

        default_cfg_path = Path(build_ankiaddon.ADDON_ROOT) / "config.default.json"
        if default_cfg_path.exists():
            loaded = json.loads(default_cfg_path.read_text(encoding="utf-8"))
            self.assertNotIn("study_goals", loaded)
            self.assertNotIn("study_goal_hint_seen", loaded)

    def test_study_goal_discovery_hint_lifecycle_and_profile_isolation(self):
        self.assertIn("study_goal_hint_seen", PROFILE_SCOPED_KEYS)
        self.assertIn("study_goal_hint_seen", build_ankiaddon.PRIVATE_CONFIG_KEYS)

        col = _FakeCol(datetime.datetime(2026, 11, 24, 4, 0, 0))
        self.addCleanup(col.close)

        raw_store = {"theme": "auto"}
        active_mw = SimpleNamespace(
            pm=SimpleNamespace(name="ProfileA", profiles=lambda: ["ProfileA", "ProfileB"]),
            col=col,
        )

        def write_raw(next_data):
            raw_store.clear()
            raw_store.update(copy.deepcopy(next_data))

        router = BridgeRouter(
            col_getter=lambda: col,
            mw_getter=lambda: active_mw,
            config_getter=lambda: read_profile_scoped_config(raw_store, mw=active_mw),
            config_writer=lambda patch: write_profile_scoped_config(
                raw_store, patch, mw=active_mw, raw_writer=write_raw
            ),
        )

        # 1. Fresh ProfileA with zero goals -> studyGoalHintSeen is False
        dash_a = router.action_get_dashboard({"language": "zh-CN"})
        self.assertFalse(dash_a["preferences"]["studyGoalHintSeen"])
        prefs_a = router.action_get_preferences({})
        self.assertFalse(prefs_a["studyGoalHintSeen"])

        # 2. Marking seen on ProfileA persists per-profile and does not leak to ProfileB
        save_pref = router.action_save_preferences({"studyGoalHintSeen": True})
        self.assertTrue(save_pref["saved"])
        self.assertTrue(save_pref["preferences"]["studyGoalHintSeen"])
        self.assertTrue(router.action_get_dashboard({})["preferences"]["studyGoalHintSeen"])

        active_mw.pm.name = "ProfileB"
        self.assertFalse(router.action_get_dashboard({})["preferences"]["studyGoalHintSeen"])

        # 3. ProfileB with an archived goal automatically resolves studyGoalHintSeen to True
        raw_b = read_profile_scoped_config(raw_store, mw=active_mw)
        raw_b["study_goals"] = [
            {
                "id": "archived_g",
                "title": "旧考试",
                "targetDate": "2026-01-01",
                "archived": True,
            }
        ]
        self.assertTrue(DeckService._resolve_study_goal_hint_seen(raw_b))

        # 4. Saving study goals via router permanently sets study_goal_hint_seen=True
        router.action_save_study_goals({
            "goals": [
                {"id": "b_goal", "title": "省考", "targetDate": "2026-12-20", "deckIds": ["10"]}
            ]
        })
        self.assertTrue(router.action_get_preferences({})["studyGoalHintSeen"])
        # Even if user later deletes all goals, hint remains permanently seen
        router.action_save_study_goals({"goals": []})
        self.assertTrue(router.action_get_preferences({})["studyGoalHintSeen"])

    def test_completed_bound_decks_do_not_inflate_suggested_new_per_day_total(self) -> None:
        col = _FakeCol(datetime.datetime(2026, 12, 11, 4, 0, 0))
        col._configs[1]["new"]["perDay"] = 100
        col._configs[2]["new"]["perDay"] = 100

        # Deck 10 ("A"): 200 active cards, 0 unseen (completed)
        # Deck 20 ("C"): 100 active cards, 13 unseen
        rows = [(1000 + i, 10, 2, 2, 10, 21) for i in range(200)]
        rows += [(2000 + i, 20, 0, 0, i, 0) for i in range(13)]
        rows += [(3000 + i, 20, 2, 2, 10, 21) for i in range(87)]
        col.conn.executemany(
            "INSERT INTO cards (id, did, queue, type, due, ivl) VALUES (?, ?, ?, ?, ?, ?)",
            rows,
        )
        col.conn.commit()

        cfg = {
            "study_goals": [
                {
                    "id": "final_exam",
                    "title": "期末考试",
                    "targetDate": "2027-01-14",
                    "deckIds": ["10", "20"],
                    "bufferDays": 7,
                    "pinned": True,
                    "archived": False,
                },
            ]
        }
        decks_list = [
            {"id": "10", "name": "A", "fullName": "A", "options": {"newPerDay": 100, "presetId": "1", "presetName": "SharedPreset"}},
            {"id": "20", "name": "C", "fullName": "C", "options": {"newPerDay": 100, "presetId": "2", "presetName": "ExclusiveC"}},
        ]
        svc = DeckService(lambda: col, config_getter=lambda: cfg)
        snap = svc.build_study_goals_snapshot(
            col=col,
            cfg=cfg,
            decks_list=decks_list,
            day_boundary={"logicalDate": "2026-12-10"},
            is_vacation_active=False,
        )
        p_final = snap["goals"][0]["pacing"]
        self.assertEqual(p_final["unseenNew"], 13)
        # 35 days - 7 buffer = 28 study days; ceil(13 / 28) = 1 (completed deck 10 contributes 0, not 100!)
        self.assertEqual(p_final["suggestedNewPerDayTotal"], 1)
        self.assertEqual(p_final["currentNewPerDayTotal"], 100)
        self.assertEqual(p_final["status"], "on_track")
        for d in p_final["decks"]:
            if d["unseenNew"] == 0:
                self.assertEqual(d["suggestedNewPerDay"], 0)

        # Mixed behind case: Deck 10 completed (100/day), Deck 20 behind (cap=1/day, 13 unseen over 5 days -> sug=3)
        col._configs[2]["new"]["perDay"] = 1
        decks_list[1]["options"]["newPerDay"] = 1
        cfg["study_goals"][0]["targetDate"] = "2026-12-15"
        cfg["study_goals"][0]["bufferDays"] = 0
        snap_behind = svc.build_study_goals_snapshot(
            col=col,
            cfg=cfg,
            decks_list=decks_list,
            day_boundary={"logicalDate": "2026-12-10"},
            is_vacation_active=False,
        )
        p_behind = snap_behind["goals"][0]["pacing"]
        self.assertEqual(p_behind["status"], "behind")
        self.assertEqual(p_behind["suggestedNewPerDayTotal"], 3)
        self.assertEqual(p_behind["currentNewPerDayTotal"], 1)

    def test_dashboard_upcoming_review_peak_detection_and_suppression(self):
        cutoff_dt = datetime.datetime(2026, 12, 10, 4, 0, 0)
        col = _FakeCol(cutoff_dt)
        self.addCleanup(col.close)

        cfg = {}
        svc = DeckService(lambda: col, config_getter=lambda: cfg)

        # 1. Flat/low upcoming workload -> upcomingPeak is None (Silence = Healthy)
        for i in range(1, 8):
            for j in range(5):
                col.conn.execute(
                    "INSERT INTO cards (id, did, queue, type, due, ivl) VALUES (?, 10, 2, 2, ?, 30)",
                    (i * 100 + j, 100 + i),
                )
        col.conn.commit()
        dash_calm = svc.get_dashboard({"language": "zh-CN"})
        self.assertIsNone(dash_calm.get("upcomingPeak"))

        # 2. Add two tied spike days at +3 and +5 (60 extra cards each -> total 65 on +3 and +5)
        #    avg7d = (5*5 + 65*2)/7 ≈ 22.1, baseline = max(22.1, dl, 15) ≈ 22.1, 65 >= 22.1 * 1.6 (35.4)
        for offset, base_id in ((3, 3000), (5, 5000)):
            for j in range(60):
                col.conn.execute(
                    "INSERT INTO cards (id, did, queue, type, due, ivl) VALUES (?, 10, 2, 2, ?, 40)",
                    (base_id + j, 100 + offset),
                )
        col.conn.commit()

        dash_spike = svc.get_dashboard({"language": "zh-CN"})
        peak = dash_spike.get("upcomingPeak")
        self.assertIsNotNone(peak)
        self.assertEqual(peak["dayOffset"], 3)
        self.assertEqual(peak["count"], 65)
        self.assertEqual(peak["targetDate"], (datetime.date.fromisoformat(dash_spike["dayBoundary"]["logicalDate"]) + datetime.timedelta(days=3)).isoformat())

        # 3. Active vacation suppresses upcoming peak whisper
        cfg["vacation_state"] = {
            "active": True,
            "start_date": "2026-12-09",
            "end_date": "2026-12-20",
            "days": 12,
        }
        dash_vac = svc.get_dashboard({"language": "zh-CN"})
        self.assertIsNone(dash_vac.get("upcomingPeak"))

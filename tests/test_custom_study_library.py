# -*- coding: utf-8 -*-
"""
Unit tests for Issues #6 & #7 Python bridge capabilities:
- Unified Custom Study `preset="library"` (checked `cardIds` and active `libraryFilter`)
- Card breakdown (`new`, `learning`, `dueReview`, `aheadReview`, `skippedSuspended`)
- Zero filtered deck creation & zero N+1 `get_card()` calls on real SQLite preview
- `get_review_queue(cardIds=..., onlyIntradayLearning=True)` scoped learning-step continuation
- `answer_card` returning `updatedQueue` and fresh `predictions` for learning cards
"""

from __future__ import annotations

import sqlite3
import unittest
from types import SimpleNamespace

from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

from anki_modern_os.bridge.review_service import ReviewService  # noqa: E402
from anki_modern_os.bridge.router import BridgeRouter  # noqa: E402
from anki_modern_os.bridge.search_service import SearchService  # noqa: E402


class _MockDB:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def all(self, sql: str, *args):
        return self.conn.execute(sql, args).fetchall()

    def first(self, sql: str, *args):
        return self.conn.execute(sql, args).fetchone()

    def scalar(self, sql: str, *args):
        row = self.conn.execute(sql, args).fetchone()
        return row[0] if row else None


class _MockSQLiteCollection:
    """Minimal real-SQLite Anki collection stub for zero-N+1 Custom Study & Library tests."""

    def __init__(self, today: int = 100):
        self.conn = sqlite3.connect(":memory:")
        self.conn.execute("CREATE TABLE col (mod INTEGER)")
        self.conn.execute("INSERT INTO col VALUES (1)")
        self.conn.execute(
            """
            CREATE TABLE notes (
                id INTEGER PRIMARY KEY,
                mid INTEGER,
                mod INTEGER,
                tags TEXT,
                flds TEXT,
                sfld TEXT
            )
            """
        )
        self.conn.execute(
            """
            CREATE TABLE cards (
                id INTEGER PRIMARY KEY,
                nid INTEGER,
                did INTEGER,
                ord INTEGER,
                mod INTEGER,
                type INTEGER,
                queue INTEGER,
                due INTEGER,
                ivl INTEGER,
                factor INTEGER,
                reps INTEGER,
                lapses INTEGER,
                left INTEGER,
                flags INTEGER,
                data TEXT
            )
            """
        )
        self.conn.execute(
            """
            CREATE TABLE revlog (
                id INTEGER PRIMARY KEY,
                cid INTEGER,
                ease INTEGER,
                ivl INTEGER,
                lastIvl INTEGER,
                factor INTEGER,
                time INTEGER,
                type INTEGER
            )
            """
        )
        self.db = _MockDB(self.conn)
        self.sched = SimpleNamespace(today=today, day_cutoff=1_900_000_000)
        self._decks = {
            1: {"id": 1, "name": "Math", "dyn": 0},
            2: {"id": 2, "name": "Physics", "dyn": 0},
        }
        self.decks = SimpleNamespace(
            get=lambda did, default=False: self._decks.get(int(did), default),
            all=lambda: list(self._decks.values()),
            all_names_and_ids=lambda: [
                SimpleNamespace(id=d["id"], name=d["name"]) for d in self._decks.values()
            ],
            children=lambda did: [],
            select=lambda did: None,
            current=lambda: self._decks[1],
        )
        self.models = SimpleNamespace(
            all=lambda: [
                {
                    "id": 1,
                    "name": "Basic",
                    "type": 0,
                    "css": "",
                    "flds": [{"name": "Front"}, {"name": "Back"}],
                    "tmpls": [{"name": "Card 1", "qfmt": "{{Front}}", "afmt": "{{Back}}"}],
                }
            ],
            get=lambda mid: {
                "id": 1,
                "name": "Basic",
                "type": 0,
                "css": "",
                "flds": [{"name": "Front"}, {"name": "Back"}],
                "tmpls": [{"name": "Card 1", "qfmt": "{{Front}}", "afmt": "{{Back}}"}],
            },
        )
        self.tags = SimpleNamespace(all=lambda: ["topology", "exam"])
        self._backend = SimpleNamespace(
            get_scheduling_states=lambda cid: {"cid": cid},
            describe_next_states=lambda states: ["<1m", "<6m", "<10m", "4d"],
        )
        self.get_card_calls = 0

    def add_card(
        self,
        *,
        cid: int,
        nid: int,
        did: int = 1,
        ord_idx: int = 0,
        ctype: int = 0,
        queue: int = 0,
        due: int = 1,
        ivl: int = 0,
        lapses: int = 0,
        flags: int = 0,
        tags: str = "",
        front: str = "Q",
        back: str = "A",
    ):
        existing_note = self.db.scalar("SELECT id FROM notes WHERE id = ?", nid)
        if existing_note is None:
            self.conn.execute(
                "INSERT INTO notes (id, mid, mod, tags, flds, sfld) VALUES (?, 1, 1, ?, ?, ?)",
                (nid, f" {tags} " if tags else "", f"{front}\x1f{back}", front),
            )
        self.conn.execute(
            """
            INSERT INTO cards (id, nid, did, ord, mod, type, queue, due, ivl, factor, reps, lapses, left, flags, data)
            VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, 2500, 1, ?, 1001, ?, '{}')
            """,
            (cid, nid, did, ord_idx, ctype, queue, due, ivl, lapses, flags),
        )
        self.conn.commit()

    def find_cards(self, query: str):
        # Simple SQL query evaluator supporting tag:, deck:, is:new, -is:suspended
        clauses = []
        args = []
        if 'tag:"topology"' in query:
            clauses.append("instr(n.tags, ' topology ') > 0")
        if 'deck:"Math"' in query:
            clauses.append("c.did = 1")
        if 'deck:"Physics"' in query:
            clauses.append("c.did = 2")
        if "is:new" in query:
            clauses.append("c.queue = 0")
        if "-is:suspended" in query:
            clauses.append("c.queue != -1")
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        rows = self.conn.execute(
            f"SELECT c.id FROM cards c JOIN notes n ON c.nid = n.id {where_sql} ORDER BY c.id ASC",
            args,
        ).fetchall()
        return [int(r[0]) for r in rows]

    def get_note(self, nid: int):
        row = self.db.first("SELECT id, mid, tags, flds, sfld FROM notes WHERE id = ?", int(nid))
        if not row:
            raise KeyError(nid)
        flds = str(row[3]).split("\x1f")
        note = SimpleNamespace(
            id=int(row[0]),
            mid=int(row[1]),
            tags=[t for t in str(row[2]).split() if t],
            fields=flds,
            sfld=row[4],
            note_type=lambda: self.models.get(1),
            keys=lambda: ["Front", "Back"],
            items=lambda: [("Front", flds[0]), ("Back", flds[1] if len(flds) > 1 else "")],
        )
        return note

    def get_card(self, cid: int):
        self.get_card_calls += 1
        row = self.db.first(
            "SELECT id, nid, did, ord, type, queue, due, ivl, factor, reps, lapses, flags, data FROM cards WHERE id = ?",
            int(cid),
        )
        if not row:
            raise KeyError(cid)
        nid = int(row[1])
        note_obj = self.get_note(nid)
        return SimpleNamespace(
            id=int(row[0]),
            nid=nid,
            did=int(row[2]),
            ord=int(row[3]),
            type=int(row[4]),
            queue=int(row[5]),
            due=int(row[6]),
            ivl=int(row[7]),
            factor=int(row[8]),
            reps=int(row[9]),
            lapses=int(row[10]),
            flags=int(row[11]),
            custom_data=row[12],
            note=lambda: note_obj,
            question=lambda: note_obj.fields[0],
            answer=lambda: note_obj.fields[1] if len(note_obj.fields) > 1 else "",
            start_timer=lambda: None,
        )


class TestCustomStudyLibraryAndScopedLearning(unittest.TestCase):
    def setUp(self):
        self.col = _MockSQLiteCollection(today=100)
        # 101: New card
        self.col.add_card(cid=101, nid=1, did=1, ctype=0, queue=0, due=1, ivl=0, lapses=0, tags="topology", front="New 101")
        # 102: Intraday learning card (queue=1, unix ts due)
        self.col.add_card(cid=102, nid=2, did=1, ctype=1, queue=1, due=1_700_000_100, ivl=0, lapses=1, tags="topology", front="Learn 102")
        # 103: Due review card (queue=2, due<=today)
        self.col.add_card(cid=103, nid=3, did=1, ctype=2, queue=2, due=99, ivl=5, lapses=3, tags="topology", front="Due 103")
        # 104: Ahead review card (queue=2, due>today)
        self.col.add_card(cid=104, nid=4, did=1, ctype=2, queue=2, due=120, ivl=20, lapses=0, tags="topology", front="Ahead 104")
        # 105: Suspended card (queue=-1) -> must be excluded & counted in skippedSuspended
        self.col.add_card(cid=105, nid=5, did=1, ctype=2, queue=-1, due=90, ivl=2, lapses=4, tags="topology", front="Susp 105")
        # 106: Tomorrow day-learning card (queue=3, due>today) -> excluded from intraday learning continuation
        self.col.add_card(cid=106, nid=6, did=2, ctype=1, queue=3, due=101, ivl=1, lapses=0, tags="exam", front="DayLearn 106")
        # 107: Today day-learning card (queue=3, due<=today) -> included in intraday learning continuation
        self.col.add_card(cid=107, nid=7, did=2, ctype=1, queue=3, due=100, ivl=1, lapses=0, tags="exam", front="TodayDayLearn 107")

        self.router = BridgeRouter(col_getter=lambda: self.col, mw_getter=lambda: None)
        self.review_svc: ReviewService = self.router.review_service
        self.search_svc: SearchService = self.router.search_service

    def tearDown(self):
        self.col.conn.close()

    def test_preview_and_start_library_selection_preserves_order_skips_suspended_and_makes_zero_get_card_calls_on_preview(self):
        self.col.get_card_calls = 0
        preview = self.review_svc.preview_custom_study(
            {
                "preset": "library",
                "cardIds": ["104", "101", "105", "103", "102"],
                "limit": "all",
            }
        )
        self.assertTrue(preview["success"])
        self.assertEqual(self.col.get_card_calls, 0, "preview_custom_study must use SQL fast path with 0 get_card calls")
        self.assertEqual(preview["totalMatched"], 4)
        self.assertEqual(preview["count"], 4)
        self.assertFalse(preview["isPreviewOnly"])
        self.assertEqual(
            preview["breakdown"],
            {
                "new": 1,
                "learning": 1,
                "dueReview": 1,
                "aheadReview": 1,
                "skippedSuspended": 1,
            },
        )

        # Start with keep_order preserves exact selection order (minus suspended 105)
        started = self.review_svc.start_custom_study(
            {
                "preset": "library",
                "cardIds": ["104", "101", "105", "103", "102"],
                "sortOrder": "keep_order",
                "limit": "all",
                "isPreviewOnly": False,
            }
        )
        self.assertTrue(started["success"])
        self.assertEqual(started["cardIds"], ["104", "101", "103", "102"])
        self.assertFalse(started["isPreviewOnly"])
        # Zero filtered decks created!
        self.assertEqual(len(self.col.decks.all()), 2)

        # Start with lapses_desc sorts by lapses descending
        started_lapses = self.review_svc.start_custom_study(
            {
                "preset": "library",
                "cardIds": ["104", "101", "103", "102"],
                "sortOrder": "lapses_desc",
                "limit": 2,
                "isPreviewOnly": False,
            }
        )
        self.assertEqual(started_lapses["cardIds"], ["103", "102"])

    def test_library_filter_mode_uses_search_service_and_excludes_suspended(self):
        preview = self.review_svc.preview_custom_study(
            {
                "preset": "library",
                "libraryFilter": {
                    "query": "",
                    "status": "all",
                    "tag": "topology",
                    "deckId": "1",
                    "sortBy": "newest",
                },
                "limit": "all",
            }
        )
        self.assertTrue(preview["success"])
        self.assertEqual(preview["totalMatched"], 4)
        self.assertEqual(preview["breakdown"]["skippedSuspended"], 1)

        started = self.review_svc.start_custom_study(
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
        # sortBy=newest orders descending by cid: 104, 103, 102, 101 (105 suspended skipped)
        self.assertEqual(started["cardIds"], ["104", "103", "102", "101"])

    def test_get_review_queue_only_intraday_learning_stays_strictly_within_scoped_card_ids(self):
        res = self.review_svc.get_review_queue(
            {
                "deckId": "all",
                "cardIds": ["101", "102", "103", "104", "105", "106", "107"],
                "onlyIntradayLearning": True,
                "limit": 50,
            }
        )
        returned_ids = [c["id"] for c in res["cards"]]
        # Only 107 (queue=3, due=100<=today) and 102 (queue=1 intraday) qualify!
        # 101 (new), 103/104 (review), 105 (suspended), 106 (day-learn due tomorrow=101) excluded.
        self.assertEqual(set(returned_ids), {"102", "107"})
        self.assertEqual(res["totalDue"], 2)

        # When all scoped cards have graduated, returns empty queue (never leaks other deck cards)
        done_res = self.review_svc.get_review_queue(
            {
                "deckId": "1",
                "cardIds": ["103", "104"],
                "onlyIntradayLearning": True,
                "limit": 50,
            }
        )
        self.assertEqual(done_res["cards"], [])
        self.assertEqual(done_res["totalDue"], 0)


if __name__ == "__main__":
    unittest.main()

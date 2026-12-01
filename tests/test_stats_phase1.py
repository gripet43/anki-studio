import sqlite3
import time
import unittest

from bridge.deck_service import DeckService


class _FakeDB:
    def __init__(self, conn):
        self._conn = conn

    def first(self, sql, *args):
        return self._conn.execute(sql, args).fetchone()

    def all(self, sql, *args):
        return self._conn.execute(sql, args).fetchall()


class _FakeDecks:
    def __init__(self, tree_map, conf_map, all_decks=None):
        self._tree = tree_map
        self._conf = conf_map
        self._all = list(all_decks) if all_decks is not None else []

    def deck_and_child_ids(self, did):
        return list(self._tree.get(did, [did]))

    def config_dict_for_deck_id(self, did):
        return self._conf.get(did)

    def all(self):
        return list(self._all)


class _FakeSched:
    def __init__(self, today, day_cutoff):
        self.today = today
        self.day_cutoff = day_cutoff


class _FakeCol:
    def __init__(self, conn, today, day_cutoff, tree_map, conf_map, all_decks=None):
        self.db = _FakeDB(conn)
        self.sched = _FakeSched(today, day_cutoff)
        self.decks = _FakeDecks(tree_map, conf_map, all_decks=all_decks)


class TestStatisticsPhase1(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.execute(
            "CREATE TABLE cards (id INTEGER PRIMARY KEY, did INTEGER, queue INTEGER, type INTEGER, ivl INTEGER, due INTEGER)"
        )
        self.conn.execute(
            "CREATE TABLE revlog (id INTEGER PRIMARY KEY, cid INTEGER, ease INTEGER, ivl INTEGER, lastIvl INTEGER, time INTEGER, type INTEGER)"
        )
        self.now = int(time.time())
        self.cutoff = self.now + 3600
        self.today_sched = 100

        # Deck 10 (parent) has child 11; Deck 20 is separate; Deck 30 is filtered (dyn=1); Deck 40 is empty
        self.conn.executemany(
            "INSERT INTO cards VALUES (?, ?, ?, ?, ?, ?)",
            [
                (1, 10, 2, 2, 30, 102),   # mature in deck 10
                (2, 11, 2, 2, 25, 102),   # mature in child deck 11
                (3, 11, -1, 2, 10, 101),  # suspended in child deck 11
                (4, 20, 2, 2, 5, 103),    # young in deck 20
                (5, 30, 2, 2, 12, 102),   # filtered deck 30 (must be excluded from deckComparison)
            ],
        )

        # Revlogs: card 1 & 2 newly matured within 7d; card 4 reviewed 9d ago; card 1 also reviewed 45d ago
        t_2d_ago_ms = (self.cutoff - 2 * 86400) * 1000
        t_9d_ago_ms = (self.cutoff - 9 * 86400) * 1000
        t_45d_ago_ms = (self.cutoff - 45 * 86400) * 1000
        self.conn.executemany(
            "INSERT INTO revlog VALUES (?, ?, ?, ?, ?, ?, ?)",
            [
                (t_2d_ago_ms + 1, 1, 3, 30, 14, 12000, 1),  # newly matured 7d in deck 10
                (t_2d_ago_ms + 2, 2, 3, 25, 10, 18000, 1),  # newly matured 7d in child 11
                (t_9d_ago_ms + 1, 4, 1, 5, 2, 15000, 1),    # 9d ago (Again) in deck 20
                (t_45d_ago_ms + 1, 1, 3, 14, 7, 10000, 1),  # 45d ago in deck 10
            ],
        )
        all_decks = [
            {"id": 10, "name": "English", "dyn": 0},
            {"id": 11, "name": "English::Vocab", "dyn": 0},
            {"id": 20, "name": "Math", "dyn": 0},
            {"id": 30, "name": "Cram", "dyn": 1},
            {"id": 40, "name": "Empty", "dyn": 0},
        ]
        self.col = _FakeCol(
            self.conn,
            today=self.today_sched,
            day_cutoff=self.cutoff,
            tree_map={10: [10, 11], 11: [11], 20: [20], 30: [30], 40: [40]},
            conf_map={10: {"desiredRetention": 0.9}, 20: {"desiredRetention": 0.85}},
            all_decks=all_decks,
        )
        self.svc = DeckService(col_getter=lambda: self.col)

    def tearDown(self):
        self.conn.close()

    def test_global_statistics_summary(self):
        res = self.svc.get_statistics({"language": "zh-CN", "deckId": "all"})
        self.assertEqual(res["maturityBreakdown"]["total"], 5)
        self.assertEqual(res["maturityBreakdown"]["mature"], 2)
        self.assertEqual(res["maturityBreakdown"]["suspended"], 1)
        summary = res["summary"]
        self.assertEqual(summary["deckId"], "all")
        self.assertEqual(summary["period"], "30d")
        self.assertEqual(summary["newlyMatured7d"], 2)
        self.assertEqual(summary["reviewsThisWeek"], 2)
        self.assertEqual(summary["reviewsLastWeek"], 1)
        self.assertEqual(summary["reviewsInPeriod"], 3)
        self.assertEqual(summary["reviewsPrevPeriod"], 1)
        self.assertIsNone(summary["desiredRetention"])

    def test_deck_scoped_statistics_includes_subdecks_and_fsrs_target(self):
        res = self.svc.get_statistics({"language": "en", "deckId": "10"})
        # Deck 10 + child 11 = 3 cards (cards 1, 2, 3), excludes deck 20 (card 4)
        self.assertEqual(res["maturityBreakdown"]["total"], 3)
        self.assertEqual(res["maturityBreakdown"]["mature"], 2)
        self.assertEqual(res["maturityBreakdown"]["suspended"], 1)
        summary = res["summary"]
        self.assertEqual(summary["deckId"], "10")
        self.assertEqual(summary["newlyMatured7d"], 2)
        self.assertEqual(summary["reviewsThisWeek"], 2)
        self.assertEqual(summary["reviewsLastWeek"], 0)
        self.assertEqual(summary["desiredRetention"], 90.0)
        # Single-deck scope must return empty deckComparison
        self.assertEqual(res["deckComparison"], [])

    def test_period_switcher_granularity_and_scoping(self):
        res_7d = self.svc.get_statistics({"language": "en", "deckId": "all", "period": "7d"})
        self.assertEqual(res_7d["retentionGranularity"], "day")
        self.assertEqual(len(res_7d["retentionCurve"]), 7)
        self.assertEqual(res_7d["summary"]["period"], "7d")
        self.assertEqual(res_7d["summary"]["reviewsInPeriod"], 2)
        self.assertEqual(res_7d["summary"]["reviewsPrevPeriod"], 1)
        self.assertEqual(res_7d["answerButtons"]["total"], 2)
        self.assertEqual(res_7d["trueRetention"]["selectedPeriod"]["overall"]["total"], 2)

        res_30d = self.svc.get_statistics({"language": "en", "deckId": "all", "period": "30d"})
        self.assertEqual(res_30d["retentionGranularity"], "3day")
        self.assertEqual(len(res_30d["retentionCurve"]), 10)
        self.assertEqual(res_30d["answerButtons"]["total"], 3)
        self.assertEqual(res_30d["answerButtons"]["again"], 1)

        res_90d = self.svc.get_statistics({"language": "en", "deckId": "all", "period": "90d"})
        self.assertEqual(res_90d["retentionGranularity"], "week")
        self.assertEqual(len(res_90d["retentionCurve"]), 13)
        self.assertEqual(res_90d["answerButtons"]["total"], 4)

        res_all = self.svc.get_statistics({"language": "en", "deckId": "all", "period": "all"})
        self.assertEqual(res_all["retentionGranularity"], "month")
        self.assertEqual(len(res_all["retentionCurve"]), 12)
        self.assertIsNone(res_all["summary"]["reviewsPrevPeriod"])
        self.assertEqual(res_all["answerButtons"]["total"], 4)

    def test_deck_comparison_aggregates_root_decks_and_excludes_filtered_or_empty(self):
        res = self.svc.get_statistics({"language": "zh-CN", "deckId": "all", "period": "30d"})
        rows = res["deckComparison"]
        # Only English (10+11) and Math (20) should appear; filtered Cram (30) and Empty (40) excluded
        self.assertEqual([r["deckName"] for r in rows], ["English", "Math"])
        eng, math = rows[0], rows[1]
        self.assertEqual(eng["deckId"], "10")
        self.assertEqual(eng["totalCards"], 3)
        self.assertEqual(eng["periodReviews"], 2)
        self.assertEqual(eng["againRate"], 0.0)
        self.assertEqual(eng["dueNext7d"], 2)
        self.assertEqual(eng["desiredRetention"], 90.0)

        self.assertEqual(math["deckId"], "20")
        self.assertEqual(math["totalCards"], 1)
        self.assertEqual(math["periodReviews"], 1)
        self.assertEqual(math["againRate"], 100.0)
        self.assertEqual(math["dueNext7d"], 1)
        self.assertEqual(math["desiredRetention"], 85.0)

    def test_true_retention_separates_yesterday_and_today_floor_buckets(self):
        """P1-2: Reviews within 24h before today_start and within today must occupy distinct day buckets."""
        today_start_sec = self.cutoff - 86400
        yesterday_ms = (today_start_sec - 600) * 1000
        today_ms = (today_start_sec + 600) * 1000

        # Card 3 (deck 11, child of deck 10, no prior revlog) had an Again yesterday and a Good today.
        self.conn.executemany(
            "INSERT INTO revlog VALUES (?, ?, ?, ?, ?, ?, ?)",
            [
                (yesterday_ms, 3, 1, 10, 5, 8000, 1),
                (today_ms, 3, 3, 15, 10, 9000, 1),
            ],
        )
        res = self.svc.get_statistics({"language": "en", "deckId": "10", "period": "7d"})
        # 2d_ago (card 1 + card 2, both Good), yesterday (card 3 Again), today (card 3 Good) = 4 first-daily events (3 pass).
        sel = res["trueRetention"]["selectedPeriod"]["overall"]
        self.assertEqual(sel["total"], 4)
        self.assertEqual(sel["pass"], 3)

        global_res = self.svc.get_statistics({"language": "en", "deckId": "all", "period": "7d"})
        eng_row = next(r for r in global_res["deckComparison"] if r["deckId"] == "10")
        self.assertEqual(eng_row["trueRetention"]["total"], 4)
        self.assertEqual(eng_row["trueRetention"]["rate"], 75.0)


if __name__ == "__main__":
    unittest.main()

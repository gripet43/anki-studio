# -*- coding: utf-8 -*-
"""Regression suite for the v1.7.5 full codebase audit fixes (P0 / P1 / P2)."""

from __future__ import annotations

import base64
import datetime
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

from anki_modern_os import AnkiModernHost  # noqa: E402
from anki_modern_os.bridge.day_rollover import logical_today  # noqa: E402
from anki_modern_os.bridge.deck_service import DeckService  # noqa: E402
from anki_modern_os.bridge.edit_service import EditService  # noqa: E402
from anki_modern_os.bridge.media_utils import (  # noqa: E402
    sanitize_card_fragment_html,
    sanitize_rendered_card_html,
)
from anki_modern_os.bridge.review_service import ReviewService  # noqa: E402
from anki_modern_os.bridge.search_service import SearchService  # noqa: E402
from anki_modern_os.bridge.vacation_service import VacationService  # noqa: E402


class TestTrackAHtmlSanitization(unittest.TestCase):
    """P0-1: HTMLParser sanitizer blocks all Track A XSS / pycmd escalation vectors."""

    def test_blocks_slash_handlers_gt_in_attr_iframe_svg_and_js_uri(self) -> None:
        payload = (
            '<img src="x"/onerror="window.pycmd(\'modern_anki:x\')">'
            '<img alt="a>b" onerror="window.pycmd(\'modern_anki:y\')" src="diagram.png">'
            '<iframe srcdoc="<script>parent.pycmd(1)</script>">fallback</iframe>'
            '<svg viewBox="0 0 10 10"><path d="M0 0"/><animate onbegin="pycmd(1)"/>'
            '<foreignObject><script>pycmd(2)</script></foreignObject></svg>'
            '<a href="&#106;avascript:window.pycmd(3)">click</a>'
            '<a href="data:text/html,<script>alert(1)</script>">data</a>'
            '<span style="color:red;background:url(javascript:alert(1))">styled</span>'
            '<img src="data:image/png;base64,iVBORw0KGgo=" alt="safe">'
            r'\( a < b \)'
        )
        cleaned = sanitize_rendered_card_html(payload)
        low = cleaned.lower()
        self.assertNotIn("onerror", low)
        self.assertNotIn("onbegin", low)
        self.assertNotIn("<iframe", low)
        self.assertNotIn("srcdoc", low)
        self.assertNotIn("<script", low)
        self.assertNotIn("<animate", low)
        self.assertNotIn("<foreignobject", low)
        self.assertNotIn("javascript:", low)
        self.assertNotIn("data:text/html", low)
        self.assertIn('src="diagram.png"', cleaned)
        self.assertIn('src="data:image/png;base64,iVBORw0KGgo="', cleaned)
        self.assertIn(r"\( a < b \)", cleaned)

    def test_review_and_search_raw_field_paths_both_sanitize(self) -> None:
        evil = '<img src="x"/onerror="window.pycmd(1)"><iframe srcdoc="x"></iframe><b>Safe</b>'
        rev = ReviewService(col_getter=lambda: None)
        rev_html, _ = rev._resolve_rich_html_and_audio(evil, "")
        self.assertNotIn("onerror", rev_html.lower())
        self.assertNotIn("<iframe", rev_html.lower())
        self.assertIn("<b>Safe</b>", rev_html)

        srch_html, _ = SearchService._rewrite_media_and_audio(evil, "")
        self.assertNotIn("onerror", srch_html.lower())
        self.assertNotIn("<iframe", srch_html.lower())
        self.assertIn("<b>Safe</b>", srch_html)

        frag = sanitize_card_fragment_html('line1\nline2<img src="x"/onload="pycmd(1)">')
        self.assertIn("line1\nline2", frag)
        self.assertNotIn("onload", frag.lower())


class TestMediaPasteSafety(unittest.TestCase):
    """P0-2 backend: save_pasted_image blocks path traversal and reports write failures."""

    def test_strips_traversal_segments_and_reports_write_errors(self) -> None:
        b64 = base64.b64encode(b"\x89PNG\r\n\x1a\nTEST").decode("ascii")
        with tempfile.TemporaryDirectory(prefix="anki_paste_audit_") as td:
            media_dir = Path(td) / "collection.media"
            media_dir.mkdir()
            col = SimpleNamespace(media=SimpleNamespace(dir=lambda: str(media_dir)))
            svc = EditService(col_getter=lambda: col)
            res = svc.save_pasted_image(
                {"base64Data": b64, "ext": "png", "filename": "../../escape.png"}
            )
            self.assertTrue(res["saved"])
            self.assertEqual(res["filename"], "escape.png")
            self.assertTrue((media_dir / "escape.png").exists())
            self.assertFalse((Path(td) / "escape.png").exists())

            def _boom(_fname, _data):
                raise OSError("disk full")

            failing_col = SimpleNamespace(
                media=SimpleNamespace(dir=lambda: str(media_dir), write_data=_boom)
            )
            svc_fail = EditService(col_getter=lambda: failing_col)
            fail_res = svc_fail.save_pasted_image(
                {"base64Data": b64, "ext": "png", "filename": "ok.png"}
            )
            self.assertFalse(fail_res["saved"])
            self.assertIn("disk full", fail_res.get("error", ""))


class TestMaintenanceAndFilteredDeckOptions(unittest.TestCase):
    """P0-3 & P1-10: Anki 26 maintenance APIs, `_` asset protection, and filtered deck options."""

    def test_empty_cards_uses_anki26_get_empty_cards_and_remove_api(self) -> None:
        removed_calls = []

        class _NativeEmptyCol:
            def get_empty_cards(self):
                return SimpleNamespace(
                    notes=[
                        SimpleNamespace(note_id=501, card_ids=[601, 602], will_delete_note=True)
                    ]
                )

            def remove_cards_and_orphaned_notes(self, cids):
                removed_calls.append(list(cids))
                return SimpleNamespace(count=len(cids))

        svc = DeckService(col_getter=lambda: _NativeEmptyCol())
        scan = svc.run_maintenance_action({"toolType": "check_empty_cards"})
        self.assertTrue(scan["success"])
        self.assertEqual(scan["emptyCount"], 2)
        self.assertEqual([c["cardId"] for c in scan["emptyCards"]], ["601", "602"])

        clean = svc.run_maintenance_action({"toolType": "clean_empty_cards"})
        self.assertTrue(clean["success"])
        self.assertEqual(clean["removedCount"], 2)
        self.assertEqual(removed_calls, [[601, 602]])

    def test_media_cleanup_uses_native_check_and_protects_underscore_assets(self) -> None:
        trashed = []
        with tempfile.TemporaryDirectory(prefix="anki_media_audit_") as td:
            media_dir = Path(td)
            (media_dir / "_custom_font.ttf").write_bytes(b"font")
            (media_dir / "used.png").write_bytes(b"img")
            (media_dir / "orphan.png").write_bytes(b"orphan")

            class _Media:
                @staticmethod
                def dir():
                    return str(media_dir)

                @staticmethod
                def check():
                    # Even if a stub returned an underscore file in unused, we still guard it.
                    return SimpleNamespace(unused=["orphan.png", "_custom_font.ttf"], missing=[])

                @staticmethod
                def trash_files(files):
                    trashed.extend(files)

            col = SimpleNamespace(media=_Media())
            svc = DeckService(col_getter=lambda: col)
            res = svc.run_maintenance_action({"toolType": "clean_unused_media"})
            self.assertTrue(res["success"])
            self.assertEqual(res["removedCount"], 1)
            self.assertEqual(trashed, ["orphan.png"])
            self.assertTrue((media_dir / "_custom_font.ttf").exists())

            # Fallback scan (without media.check) also skips underscore template assets.
            fallback_col = SimpleNamespace(
                media=SimpleNamespace(dir=lambda: str(media_dir)),
                db=SimpleNamespace(all=lambda _q: [("<img src=used.png>",)]),
            )
            svc_fb = DeckService(col_getter=lambda: fallback_col)
            fb_res = svc_fb.run_maintenance_action({"toolType": "check_media"})
            self.assertEqual(fb_res["unusedFiles"], ["orphan.png"])
            self.assertNotIn("_custom_font.ttf", fb_res["unusedFiles"])

    def test_save_deck_options_rejects_filtered_decks_and_surfaces_errors(self) -> None:
        class _FilteredDecks:
            @staticmethod
            def get(did, default=False):
                return {"id": did, "name": "Cram", "dyn": 1}

            @staticmethod
            def config_dict_for_deck_id(did):
                return {"id": did, "name": "Cram", "dyn": 1}

            @staticmethod
            def update_config(_conf):
                raise AssertionError("update_config must not be called for filtered decks")

        svc = DeckService(col_getter=lambda: SimpleNamespace(decks=_FilteredDecks()))
        res = svc.save_deck_options({"deckId": "99", "newPerDay": 15, "language": "en"})
        self.assertFalse(res["saved"])
        self.assertIn("Filtered", res["error"])

        class _FailingDecks:
            @staticmethod
            def get(did, default=False):
                return {"id": did, "name": "Normal", "dyn": 0, "conf": 1}

            @staticmethod
            def config_dict_for_deck_id(_did):
                return {"id": 1, "name": "Default", "new": {"perDay": 20}, "rev": {"perDay": 200}, "lapse": {"delays": [10.0], "leechFails": 8}}

            @staticmethod
            def update_config(_conf):
                raise RuntimeError("preset locked")

        svc_fail = DeckService(col_getter=lambda: SimpleNamespace(decks=_FailingDecks()))
        fail_res = svc_fail.save_deck_options({"deckId": "1", "newPerDay": 25})
        self.assertFalse(fail_res["saved"])
        self.assertIn("preset locked", fail_res["error"])

    def test_save_deck_options_isolates_sibling_decks_sharing_default_preset(self) -> None:
        """Changing daily limits on one deck must NOT overwrite sibling decks sharing Default preset."""
        conf = {
            "id": 1,
            "name": "Default",
            "new": {"perDay": 6, "delays": [1.0, 10.0]},
            "rev": {"perDay": 9999},
            "lapse": {"delays": [10.0], "leechFails": 8},
            "desiredRetention": 0.90,
        }
        decks_store = {
            10: {"id": 10, "name": "4000 Words", "dyn": 0, "conf": 1, "newLimit": None, "reviewLimit": None},
            20: {"id": 20, "name": "文保中心", "dyn": 0, "conf": 1, "newLimit": None, "reviewLimit": None, "newLimitToday": [252, 3]},
        }
        update_config_calls = []

        class _MultiDecks:
            @staticmethod
            def get(did, default=False):
                return decks_store.get(int(did))

            @staticmethod
            def all():
                return list(decks_store.values())

            @staticmethod
            def config_dict_for_deck_id(_did):
                return conf

            @staticmethod
            def save(obj):
                decks_store[int(obj["id"])] = dict(obj)

            @staticmethod
            def update_config(c):
                update_config_calls.append(dict(c["new"]))

        svc = DeckService(col_getter=lambda: SimpleNamespace(decks=_MultiDecks()))

        # 1. Default scope ("deck"): setting 文保中心 to 20 leaves 4000 Words and Default preset at 6
        res_b = svc.save_deck_options({"deckId": "20", "newPerDay": 20})
        self.assertTrue(res_b["saved"])
        self.assertEqual(res_b["limitScope"], "deck")
        self.assertEqual(res_b["options"]["newPerDay"], 20)
        self.assertEqual(res_b["options"]["presetNewPerDay"], 6)
        self.assertTrue(res_b["options"]["hasDeckNewLimit"])
        self.assertEqual(res_b["options"]["sharedPresetDeckCount"], 2)
        self.assertIn("4000 Words", res_b["options"]["sharedPresetDeckNames"])
        self.assertIsNone(decks_store[20]["newLimitToday"])
        self.assertEqual(conf["new"]["perDay"], 6)
        self.assertEqual(len(update_config_calls), 0)

        res_a = svc.get_deck_options({"deckId": "10"})["options"]
        self.assertEqual(res_a["newPerDay"], 6)
        self.assertFalse(res_a["hasDeckNewLimit"])

        # 2. Explicit scope ("preset"): updates Default preset to 12 and clears deck override on 文保中心
        res_preset = svc.save_deck_options({"deckId": "20", "newPerDay": 12, "limitScope": "preset"})
        self.assertTrue(res_preset["saved"])
        self.assertEqual(res_preset["limitScope"], "preset")
        self.assertEqual(conf["new"]["perDay"], 12)
        self.assertIsNone(decks_store[20]["newLimit"])
        self.assertEqual(svc.get_deck_options({"deckId": "10"})["options"]["newPerDay"], 12)
        self.assertEqual(svc.get_deck_options({"deckId": "20"})["options"]["newPerDay"], 12)

    def test_per_deck_limits_and_vacation_freeze_on_real_anki_collection(self) -> None:
        """Real Anki 26 integration check: per-deck newLimit isolates decks & Vacation Mode freezes/restores both."""
        try:
            from anki.collection import Collection
        except ImportError:
            self.skipTest("anki package not available in this Python environment")

        tmp = tempfile.mkdtemp(prefix="anki_per_deck_limit_")
        try:
            col = Collection(os.path.join(tmp, "test.anki2"))
            did_a = col.decks.id("4000 Words")
            did_b = col.decks.id("文保中心")
            conf = col.decks.config_dict_for_deck_id(did_a)
            conf["new"]["perDay"] = 6
            col.decks.update_config(conf)
            model = col.models.by_name("Basic")
            for did in (did_a, did_b):
                for i in range(25):
                    note = col.new_note(model)
                    note["Front"] = f"Q{did}_{i}"
                    note["Back"] = f"A{i}"
                    col.add_note(note, did)

            dsvc = DeckService(col_getter=lambda: col)
            res = dsvc.save_deck_options({"deckId": str(did_b), "newPerDay": 20})
            self.assertTrue(res["saved"])

            tree = {ch.deck_id: ch for ch in col.sched.deck_due_tree().children}
            self.assertEqual(tree[did_a].new_count, 6)
            self.assertEqual(tree[did_b].new_count, 20)

            cfg: dict = {}
            vsvc = VacationService(
                col_getter=lambda: col,
                config_getter=lambda: cfg,
                config_writer=lambda patch: cfg.update(patch) or cfg,
            )
            vac_res = vsvc.set_vacation({"days": 3, "freezeNewCards": True, "shiftReviewCards": False})
            self.assertTrue(vac_res["success"])
            tree_frozen = {ch.deck_id: ch for ch in col.sched.deck_due_tree().children}
            self.assertEqual(tree_frozen[did_a].new_count, 0)
            self.assertEqual(tree_frozen[did_b].new_count, 0)

            end_res = vsvc.end_vacation({})
            self.assertTrue(end_res["success"])
            self.assertTrue(end_res["limitRestoreOk"])
            tree_restored = {ch.deck_id: ch for ch in col.sched.deck_due_tree().children}
            self.assertEqual(tree_restored[did_a].new_count, 6)
            self.assertEqual(tree_restored[did_b].new_count, 20)
            col.close()
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


class TestLogicalDayVacationAlignment(unittest.TestCase):
    """P1-9: Vacation expiry and start dates align with Anki's day_cutoff logical date."""

    def test_vacation_does_not_expire_early_before_4am_rollover(self) -> None:
        # Simulate 01:30 AM on 2026-11-25 while Anki's 4am rollover keeps logical date at 2026-11-24.
        cutoff_dt = datetime.datetime(2026, 11, 25, 4, 0, 0)
        col = SimpleNamespace(
            sched=SimpleNamespace(today=100, day_cutoff=int(cutoff_dt.timestamp()))
        )
        self.assertEqual(logical_today(col), datetime.date(2026, 11, 24))

        cfg = {
            "vacation_state": {
                "active": True,
                "start_date": "2026-11-22",
                "end_date": "2026-11-24",
                "days": 3,
                "freeze_new_cards": False,
                "frozen_dates": ["2026-11-22", "2026-11-23", "2026-11-24"],
            }
        }
        vsvc = VacationService(
            col_getter=lambda: col,
            config_getter=lambda: cfg,
            config_writer=lambda patch: cfg.update(patch) or cfg,
        )
        # Must NOT expire yet because logical_today is still 2026-11-24!
        self.assertIsNone(vsvc.reconcile_expired_vacation())
        self.assertTrue(cfg["vacation_state"]["active"])


class TestHostLifecycleAndConfigFallback(unittest.TestCase):
    """P1-6 & P2-15: Clean-clone meta.json fallback & Qt deleted filter recovery."""

    def test_read_raw_config_merges_default_and_meta_when_getConfig_returns_none(self) -> None:
        host = AnkiModernHost.__new__(AnkiModernHost)
        host._config_lock = __import__("threading").RLock()

        fake_mgr = SimpleNamespace(
            getConfig=lambda _mod: None,
            addonFromModule=lambda _mod: "anki_modern_os",
            addonMeta=lambda _aid: {"config": {"theme": "dark", "accent_color": "emerald"}},
        )
        fake_mw = SimpleNamespace(addonManager=fake_mgr)
        with mock.patch.object(AnkiModernHost, "_get_active_mw", staticmethod(lambda: fake_mw)):
            cfg = host._read_raw_config()
        self.assertEqual(cfg.get("theme"), "dark")
        self.assertEqual(cfg.get("accent_color"), "emerald")


if __name__ == "__main__":
    unittest.main()

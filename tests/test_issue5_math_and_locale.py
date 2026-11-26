# -*- coding: utf-8 -*-
"""Regression tests for GitHub #5: German/multi-locale interval labels & KaTeX sandbox font CSS."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

from anki_modern_os.bridge.review_service import _KATEX_WOFF2_FONT_SPECS, ReviewService  # noqa: E402
from anki_modern_os.bridge.router import BridgeRouter  # noqa: E402


class _FakeBackend:
    def __init__(self, labels):
        self._labels = labels

    def get_scheduling_states(self, cid):
        return {"cid": cid}

    def describe_next_states(self, states):
        return self._labels


class TestIssue5IntervalLocalization(unittest.TestCase):
    def test_german_and_non_chinese_locales_never_append_chinese_suffix(self):
        de_labels = ["<1 Min.", "<6 Min.", "<10 Min.", "7 Tg.", "1,2 Mt.", "2 J."]
        for lbl in de_labels:
            out = ReviewService._localize_interval_label(lbl, "de")
            self.assertEqual(out, lbl)
            self.assertNotIn("后", out)
            self.assertNotIn("後", out)

        for lang, sample in [
            ("fr", "< 1 min"),
            ("es", "< 10 min"),
            ("ja", "4日"),
            ("ko", "7일"),
            ("ru", "4 дн."),
            ("ar", "4 أيام"),
            ("vi", "7 ngày"),
        ]:
            out = ReviewService._localize_interval_label(sample, lang)
            self.assertEqual(out, sample)
            self.assertNotIn("后", out)
            self.assertNotIn("後", out)

    def test_english_simplified_and_traditional_chinese_interval_labels(self):
        self.assertEqual(ReviewService._localize_interval_label("<1m", "en"), "in <1m")
        self.assertEqual(ReviewService._localize_interval_label("in 4d", "en"), "in 4d")

        self.assertEqual(ReviewService._localize_interval_label("<1m", "zh-CN"), "<1分钟后")
        self.assertEqual(ReviewService._localize_interval_label("<1 分钟", "zh-CN"), "<1 分钟后")
        self.assertEqual(ReviewService._localize_interval_label("4d", "zh-CN"), "4天后")

        self.assertEqual(ReviewService._localize_interval_label("<1m", "zh-TW"), "<1分鐘後")
        self.assertEqual(ReviewService._localize_interval_label("4d", "zh-TW"), "4天後")
        self.assertEqual(ReviewService._localize_interval_label("7 天後", "zh-TW"), "7 天後")

    def test_predict_intervals_preserves_german_native_labels_and_clean_fallbacks(self):
        svc = ReviewService(lambda: None)
        fake_col = SimpleNamespace(
            _backend=_FakeBackend(["<1 Min.", "<6 Min.", "<10 Min.", "7 Tg."])
        )
        fake_card = SimpleNamespace(id=123)
        preds_de = svc._predict_intervals(fake_col, fake_card, "de")
        self.assertEqual(
            preds_de,
            {"again": "<1 Min.", "hard": "<6 Min.", "good": "<10 Min.", "easy": "7 Tg."},
        )

        # Fallback path when backend raises
        broken_col = SimpleNamespace(_backend=SimpleNamespace())
        de_fallback = svc._predict_intervals(broken_col, fake_card, "de")
        for v in de_fallback.values():
            self.assertNotIn("后", v)
            self.assertNotIn("後", v)
        self.assertEqual(svc._predict_intervals(broken_col, fake_card, "zh-CN")["good"], "4天后")
        self.assertEqual(svc._predict_intervals(broken_col, fake_card, "zh-TW")["good"], "4天後")
        self.assertEqual(svc._predict_intervals(broken_col, fake_card, "en")["good"], "in 4d")

    def test_undo_and_relative_helpers_never_emit_chinese_in_german(self):
        svc = ReviewService(lambda: None)
        undo_de = svc.undo_last_action({"language": "de"})
        self.assertNotIn("已撤销", undo_de["label"])
        self.assertNotIn("后", ReviewService._format_relative_days(0, "de"))
        self.assertNotIn("天", ReviewService._format_ivl(5, "de"))
        self.assertEqual(ReviewService._format_ivl(5, "zh-TW"), "5天")
        self.assertEqual(ReviewService._format_ivl(-600, "zh-TW"), "10分鐘")


class TestIssue5KatexFontCssBridge(unittest.TestCase):
    def test_missing_assets_dir_returns_empty_without_error(self):
        svc = ReviewService(lambda: None)
        with tempfile.TemporaryDirectory() as tmpdir:
            res = svc.get_katex_font_css({}, assets_dir=Path(tmpdir) / "missing")
            self.assertEqual(res, {"css": "", "fontCount": 0})

    def test_built_web_assets_expose_all_20_woff2_data_uri_fonts(self):
        addon_root = Path(__file__).resolve().parent.parent
        assets_dir = addon_root / "web" / "assets"
        self.assertTrue(
            assets_dir.is_dir(),
            "web/assets must exist after Vite build to verify all 20 KaTeX WOFF2 fonts",
        )
        router = BridgeRouter(col_getter=lambda: None, mw_getter=lambda: None)
        res = router.action_get_katex_font_css({})
        self.assertEqual(res["fontCount"], len(_KATEX_WOFF2_FONT_SPECS))
        self.assertEqual(res["fontCount"], 20)
        self.assertIn("data:font/woff2;base64,", res["css"])
        self.assertIn("KaTeX_AMS", res["css"])
        self.assertIn("KaTeX_Size3", res["css"])
        self.assertNotIn("http://", res["css"])
        self.assertNotIn("file://", res["css"])


if __name__ == "__main__":
    unittest.main()

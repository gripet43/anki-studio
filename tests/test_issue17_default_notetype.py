"""Regression tests for Issue #17: default Basic / Cloze note type selection must not be hijacked
by imported/cloned custom note types that inherit originalStockKind == 1 or sort earlier alphabetically.
"""

import unittest

from bridge.edit_service import EditService


def _make_model(
    mid: int,
    name: str,
    *,
    model_type: int = 0,
    fields=None,
    qfmt: str = "{{正面}}",
    afmt: str = "{{FrontSide}}<hr id=answer>{{背面}}",
    css: str = ".card { font-family: arial; font-size: 20px; text-align: center; color: black; background-color: white; }",
    original_stock_kind: int = 0,
):
    if fields is None:
        fields = ["正面", "背面"]
    return {
        "id": mid,
        "name": name,
        "type": model_type,
        "originalStockKind": original_stock_kind,
        "flds": [{"name": f} for f in fields],
        "tmpls": [{"name": "Card 1", "qfmt": qfmt, "afmt": afmt}],
        "css": css,
    }


class TestIssue17DefaultNoteTypeSelection(unittest.TestCase):
    def test_imported_custom_basic_clone_does_not_hijack_stock_chinese_basic(self):
        """Reproduces Issue #17: imported '古诗' (originalStockKind == 1) sorted before '问答题'."""
        gushi = _make_model(
            1001,
            "古诗",
            fields=["诗名", "作者", "正文", "赏析"],
            qfmt="<div class='poem-title'>{{诗名}}</div>",
            afmt="<div class='poem-body'>{{正文}}</div>",
            css=".card { background: #fdf6e3; } .poem-title { font-size: 26px; }",
            original_stock_kind=1,
        )
        stock_zh = _make_model(
            1002,
            "问答题",
            fields=["正面", "背面"],
            original_stock_kind=1,
        )
        selected = EditService._select_default_standard_model([gushi, stock_zh])
        self.assertIsNotNone(selected)
        self.assertEqual(selected["name"], "问答题")

    def test_two_field_custom_clone_still_loses_to_stock_basic_even_with_custom_css(self):
        gushi_2f = _make_model(
            1003,
            "古诗",
            fields=["题目", "答案"],
            original_stock_kind=1,
        )
        stock_zh_styled = _make_model(
            1004,
            "问答题",
            fields=["正面", "背面"],
            css=".card { font-family: 'PingFang SC'; font-size: 18px; line-height: 1.8; max-width: 720px; margin: 0 auto; padding: 24px; color: #222; background: #fff; } .extra { color: #666; }",
            original_stock_kind=1,
        )
        selected = EditService._select_default_standard_model([gushi_2f, stock_zh_styled])
        self.assertIsNotNone(selected)
        self.assertEqual(selected["name"], "问答题")

    def test_other_locale_stock_basic_preferred_over_multi_field_custom_when_no_named_basic(self):
        custom_multi = _make_model(
            2001,
            "CustomDeckTemplate",
            fields=["Word", "Meaning", "Example"],
            original_stock_kind=1,
        )
        polish_stock = _make_model(
            2002,
            "Podstawowa",
            fields=["Przód", "Tył"],
            original_stock_kind=1,
        )
        selected = EditService._select_default_standard_model([custom_multi, polish_stock])
        self.assertIsNotNone(selected)
        self.assertEqual(selected["name"], "Podstawowa")

    def test_imported_custom_cloze_does_not_hijack_stock_chinese_cloze(self):
        anking = _make_model(
            3001,
            "AnKingOverhaul",
            model_type=1,
            fields=["Text", "Extra", "Lecture Notes", "Missed Questions"],
            qfmt="{{cloze:Text}}",
            afmt="{{cloze:Text}}<br>{{Extra}}",
        )
        stock_cloze = _make_model(
            3002,
            "填空题",
            model_type=1,
            fields=["文字", "背面额外"],
            qfmt="{{cloze:文字}}",
            afmt="{{cloze:文字}}<br>{{背面额外}}",
        )
        selected = EditService._select_default_cloze_model([anking, stock_cloze])
        self.assertIsNotNone(selected)
        self.assertEqual(selected["name"], "填空题")

    def test_stock_english_cloze_preferred_over_alphabetically_earlier_custom_cloze(self):
        custom_cloze = _make_model(
            3003,
            "A_Custom_Cloze",
            model_type=1,
            fields=["Text", "Extra"],
            qfmt="{{cloze:Text}}",
            afmt="{{cloze:Text}}",
        )
        stock_en_cloze = _make_model(
            3004,
            "Cloze",
            model_type=1,
            fields=["Text", "Back Extra"],
            qfmt="{{cloze:Text}}",
            afmt="{{cloze:Text}}<br>{{Back Extra}}",
        )
        selected = EditService._select_default_cloze_model([custom_cloze, stock_en_cloze])
        self.assertIsNotNone(selected)
        self.assertEqual(selected["name"], "Cloze")


if __name__ == "__main__":
    unittest.main()

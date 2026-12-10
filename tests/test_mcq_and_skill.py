# -*- coding: utf-8 -*-
"""Comprehensive tests for isomorphic Single/Multiple Choice templates & AI batch card-maker Skill."""

from __future__ import annotations

import filecmp
import io
import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from types import SimpleNamespace

from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

from anki_modern_os.bridge.ai_skill_bundle import build_ai_skill_zip_bytes  # noqa: E402
from anki_modern_os.bridge.edit_service import EditService  # noqa: E402
from anki_modern_os.bridge.mcq_notetype import (  # noqa: E402
    MCQ_FIELDS,
    MCQ_SHARED_CSS,
    MULTIPLE_CHOICE_MODEL_ID,
    MULTIPLE_CHOICE_MODEL_NAME,
    SINGLE_CHOICE_MODEL_ID,
    SINGLE_CHOICE_MODEL_NAME,
    build_mcq_template_bundle,
    detect_canonical_mcq_mode,
    detect_mcq_mode,
    ensure_mcq_notetypes,
    format_mcq_library_summary,
    is_anchored_last_option,
    parse_mcq_answer_indices,
    parse_mcq_fields,
    split_mcq_options_raw,
)
from anki_modern_os.bridge.media_utils import classify_card_css_dark_mode  # noqa: E402
from anki_modern_os.bridge.profile_config import (  # noqa: E402
    read_profile_scoped_config,
    write_profile_scoped_config,
)
from anki_modern_os.bridge.router import BridgeRouter  # noqa: E402

ADDON_ROOT = Path(__file__).resolve().parent.parent
SKILL_COMPILER_PATH = ADDON_ROOT / "skills" / "anki-studio-card-maker" / "scripts" / "build_apkg.py"
BRIDGE_COMPILER_PATH = ADDON_ROOT / "bridge" / "apkg_compiler.py"


class _StubModelManager:
    def __init__(self) -> None:
        self._models: dict[str, dict] = {}
        self._counter = 9000

    def all(self) -> list[dict]:
        return list(self._models.values())

    def get(self, mid: int) -> dict | None:
        return self._models.get(str(mid))

    def by_name(self, name: str) -> dict | None:
        for m in self._models.values():
            if m.get("name") == name:
                return m
        return None

    def new(self, name: str) -> dict:
        return {
            "id": 0,
            "name": name,
            "type": 0,
            "flds": [],
            "tmpls": [],
            "css": "",
        }

    def new_field(self, name: str) -> dict:
        return {"name": name, "ord": 0, "sticky": False, "rtl": False, "font": "Arial", "size": 20}

    def add_field(self, model: dict, field: dict) -> None:
        field["ord"] = len(model.setdefault("flds", []))
        model["flds"].append(field)

    def new_template(self, name: str) -> dict:
        return {"name": name, "ord": 0, "qfmt": "", "afmt": ""}

    def add_template(self, model: dict, tmpl: dict) -> None:
        tmpl["ord"] = len(model.setdefault("tmpls", []))
        model["tmpls"].append(tmpl)

    def add(self, model: dict):
        # Mirror Anki Rust backend (`add_notetype_legacy`): id must be 0 on creation.
        if int(model.get("id") or 0) != 0:
            raise AssertionError(f"add_notetype_legacy requires id == 0, got {model.get('id')}")
        self._counter += 1
        model["id"] = self._counter
        self._models[str(model["id"])] = model
        return SimpleNamespace(id=self._counter)

    def save(self, model: dict) -> None:
        self._models[str(model["id"])] = model


class _StubDeckManager:
    def id(self, name: str, create: bool = True) -> int:
        return 1

    def id_for_name(self, name: str) -> int | None:
        return 1

    def get(self, did: int, default: bool = False):
        return {"id": 1, "name": "Default"} if int(did) == 1 else None

    def add_normal_deck_with_name(self, name: str):
        return SimpleNamespace(id=1, name=name)

    def all_names_and_ids(self) -> list:
        return [SimpleNamespace(id=1, name="Default")]


class _StubNote:
    def __init__(self, model: dict) -> None:
        self.id = 555001
        self._model = model
        names = [f["name"] for f in model["flds"]]
        self._values = {name: "" for name in names}
        self.tags: list[str] = []

    def __setitem__(self, key: str, value: str) -> None:
        self._values[key] = value

    def __getitem__(self, key: str) -> str:
        return self._values[key]

    def __contains__(self, key: object) -> bool:
        return key in self._values

    def keys(self):
        return self._values.keys()

    def items(self):
        return self._values.items()

    def card_ids(self):
        return [777001]

    def cards(self):
        return [SimpleNamespace(id=777001)]


class _StubCollection:
    def __init__(self) -> None:
        self.models = _StubModelManager()
        self.decks = _StubDeckManager()
        self.added_notes: list[tuple[_StubNote, int]] = []
        self.media = SimpleNamespace(dir=lambda: "")

    def new_note(self, model: dict) -> _StubNote:
        return _StubNote(model)

    def add_note(self, note: _StubNote, did: int) -> None:
        self.added_notes.append((note, did))


def _make_router(raw_store: dict, col=None, profile_name: str = "MCQ Profile"):
    mw = SimpleNamespace(pm=SimpleNamespace(name=profile_name))

    def write_raw(next_raw: dict) -> None:
        raw_store.clear()
        raw_store.update(next_raw)

    router = BridgeRouter(
        col_getter=lambda: col,
        mw_getter=lambda: mw,
        config_getter=lambda: read_profile_scoped_config(raw_store, mw=mw),
        config_writer=lambda patch: write_profile_scoped_config(raw_store, patch, mw=mw, raw_writer=write_raw),
    )
    return router


class TestMcqAndSkill(unittest.TestCase):
    def test_compiler_parity_between_skill_and_bridge(self) -> None:
        self.assertTrue(SKILL_COMPILER_PATH.is_file(), f"Missing {SKILL_COMPILER_PATH}")
        self.assertTrue(BRIDGE_COMPILER_PATH.is_file(), f"Missing {BRIDGE_COMPILER_PATH}")
        self.assertTrue(
            filecmp.cmp(SKILL_COMPILER_PATH, BRIDGE_COMPILER_PATH, shallow=False),
            "skills/anki-studio-card-maker/scripts/build_apkg.py must match bridge/apkg_compiler.py byte-for-byte",
        )

    def test_mcq_css_classified_dark_aware(self) -> None:
        self.assertEqual(classify_card_css_dark_mode(MCQ_SHARED_CSS), "dark-aware")

    def test_mcq_parsing_and_anchored_options(self) -> None:
        raw_opts = "A. Alpha<br>B. Beta<div>3) 以上皆是</div>"
        opts = split_mcq_options_raw(raw_opts)
        self.assertEqual(opts, ["Alpha", "Beta", "以上皆是"])
        self.assertFalse(is_anchored_last_option("Alpha"))
        self.assertTrue(is_anchored_last_option("以上皆是"))
        self.assertTrue(is_anchored_last_option("All of the above"))
        self.assertTrue(is_anchored_last_option("None of the above"))

        self.assertEqual(parse_mcq_answer_indices("B", 3), [1])
        self.assertEqual(parse_mcq_answer_indices("A, C", 3), [0, 2])
        self.assertEqual(parse_mcq_answer_indices("2 3", 3), [1, 2])

        payload = parse_mcq_fields(
            {
                "Question": "<p>Test?</p><script>alert(1)</script>",
                "Options": "First\nSecond\nAll of the above",
                "Answer": "A, C",
                "Explanation": "<b>Why</b><script>bad()</script>",
            },
            "multiple",
        )
        self.assertEqual(payload["mode"], "multiple")
        self.assertNotIn("<script>", payload["questionHtml"])
        self.assertNotIn("<script>", payload["explanationHtml"])
        self.assertEqual(payload["correctIndices"], [0, 2])
        self.assertEqual([o["anchorLast"] for o in payload["options"]], [False, False, True])

        summary = format_mcq_library_summary(
            {"Question": "Q", "Options": "X\nY", "Answer": "B", "Explanation": "Because"},
            "single",
        )
        self.assertIsNotNone(summary)
        assert summary is not None
        self.assertIn("Q", summary["frontPlain"])
        self.assertIn("B", summary["backPlain"])

    def test_template_bundle_and_model_detection(self) -> None:
        single_bundle = build_mcq_template_bundle("single")
        multi_bundle = build_mcq_template_bundle("multiple")
        self.assertEqual(tuple(single_bundle["fields"]), MCQ_FIELDS)
        self.assertEqual(tuple(multi_bundle["fields"]), MCQ_FIELDS)
        self.assertEqual(
            detect_mcq_mode({"id": SINGLE_CHOICE_MODEL_ID, "name": "Any", "flds": []}),
            "single",
        )
        self.assertEqual(
            detect_mcq_mode({"id": MULTIPLE_CHOICE_MODEL_ID, "name": "Any", "flds": []}),
            "multiple",
        )
        self.assertEqual(
            detect_mcq_mode(
                {
                    "id": 42,
                    "name": "Custom Quiz",
                    "flds": [{"name": n} for n in MCQ_FIELDS],
                    "tmpls": [{"qfmt": "data-anki-studio-mcq=\"multiple\"", "afmt": ""}],
                }
            ),
            "multiple",
        )
        self.assertIsNone(
            detect_mcq_mode({"id": 99, "name": "Basic", "flds": [{"name": "Front"}, {"name": "Back"}]})
        )

    def test_skill_zip_bundle_contains_required_files(self) -> None:
        data = build_ai_skill_zip_bytes()
        with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
            names = set(zf.namelist())
            self.assertIn("anki-studio-card-maker/SKILL.md", names)
            self.assertIn("anki-studio-card-maker/references/card-schemas.md", names)
            self.assertIn("anki-studio-card-maker/scripts/build_apkg.py", names)
            self.assertEqual(
                zf.read("anki-studio-card-maker/scripts/build_apkg.py"),
                BRIDGE_COMPILER_PATH.read_bytes(),
            )

    def test_build_apkg_cli_all_card_types_and_media(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            img_path = td_path / "diagram.png"
            img_path.write_bytes(b"\x89PNG\r\n\x1a\nFAKEPNG")

            spec_path = td_path / "cards.json"
            out_path = td_path / "study.apkg"
            spec_path.write_text(
                json.dumps(
                    {
                        "deck": "Exam::Biology",
                        "media": {"diagram.png": str(img_path)},
                        "cards": [
                            {
                                "type": "single_choice",
                                "question": "ATP stands for?",
                                "options": ["Adenosine triphosphate", "Amino acid", "以上都不对"],
                                "answer": "A",
                                "explanation": "Energy currency.",
                                "tags": ["bio", "cell"],
                            },
                            {
                                "type": "multiple_choice",
                                "question": "Select purines:",
                                "options": ["Adenine", "Guanine", "Cytosine", "Thymine"],
                                "answer": ["A", "B"],
                                "explanation": "A and G are purines.",
                            },
                            {"type": "basic", "front": "Mitochondria", "back": "Powerhouse <img src=\"diagram.png\">"},
                            {"type": "reversed", "front": "bonjour", "back": "hello"},
                            {"type": "cloze", "text": "{{c1::DNA}} replicates via {{c2::helicase}}.", "extra": "Genetics"},
                        ],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )

            proc = subprocess.run(
                [sys.executable, "-B", str(SKILL_COMPILER_PATH), str(spec_path), "-o", str(out_path)],
                capture_output=True,
                text=True,
                check=True,
            )
            summary = json.loads(proc.stdout)
            self.assertEqual(summary["notesCount"], 5)
            # 1 single + 1 multiple + 1 basic + 2 reversed + 2 cloze = 7 cards
            self.assertEqual(summary["cardsCount"], 7)

            with zipfile.ZipFile(out_path, "r") as zf:
                names = set(zf.namelist())
                self.assertIn("collection.anki2", names)
                self.assertIn("media", names)
                self.assertIn("0", names)
                self.assertEqual(json.loads(zf.read("media").decode("utf-8")), {"0": "diagram.png"})
                db_path = td_path / "extracted.anki2"
                db_path.write_bytes(zf.read("collection.anki2"))

            conn = sqlite3.connect(db_path)
            try:
                notes = conn.execute("SELECT mid, flds, tags FROM notes").fetchall()
                cards_count = conn.execute("SELECT COUNT(*) FROM cards").fetchone()[0]
                models = json.loads(conn.execute("SELECT models FROM col").fetchone()[0])
                decks = json.loads(conn.execute("SELECT decks FROM col").fetchone()[0])
            finally:
                conn.close()

            self.assertEqual(len(notes), 5)
            self.assertEqual(cards_count, 7)
            self.assertIn(str(SINGLE_CHOICE_MODEL_ID), models)
            self.assertIn(str(MULTIPLE_CHOICE_MODEL_ID), models)
            deck_names = {d["name"] for d in decks.values()}
            self.assertIn("Exam::Biology", deck_names)

            # Optional real anki import verification when anki package is available
            try:
                from anki.collection import Collection, ImportAnkiPackageRequest  # type: ignore
            except Exception:
                return

            col_path = td_path / "real_col.anki2"
            col = Collection(str(col_path))
            try:
                col.import_anki_package(ImportAnkiPackageRequest(package_path=str(out_path)))
                self.assertEqual(col.note_count(), 5)
                self.assertEqual(col.card_count(), 7)
            finally:
                col.close()

    def test_edit_service_mcq_ensure_and_quick_add(self) -> None:
        col = _StubCollection()
        ensured = ensure_mcq_notetypes(col)
        self.assertEqual(len(ensured), 2)
        self.assertEqual(len(ensure_mcq_notetypes(col)), 2)

        svc = EditService(col_getter=lambda: col)
        res = svc.quick_add_card(
            {
                "deckId": "1",
                "deckName": "Default",
                "notePreset": "mcq_multiple",
                "front": "Pick two",
                "back": "Explanation here",
                "tags": ["unit"],
                "fields": {
                    "Question": "Pick two",
                    "Options": "Opt1\nOpt2\nOpt3",
                    "Answer": "AC",
                    "Explanation": "Explanation here",
                },
            }
        )
        self.assertTrue(res["created"])
        self.assertEqual(len(col.added_notes), 1)
        note, _ = col.added_notes[0]
        self.assertEqual(note["Question"], "Pick two")
        self.assertEqual(note["Options"], "Opt1\nOpt2\nOpt3")
        self.assertEqual(note["Answer"], "AC")
        self.assertEqual(note["Explanation"], "Explanation here")

    def test_router_preferences_roundtrip_and_ensure_action(self) -> None:
        raw_store: dict = {}
        col = _StubCollection()
        router = _make_router(raw_store, col=col)

        prefs_init = router.action_get_preferences({})
        self.assertTrue(prefs_init["mcqShuffleOptions"])
        self.assertFalse(prefs_init["reviewFeedbackSound"])

        saved = router.action_save_preferences(
            {"mcqShuffleOptions": False, "reviewFeedbackSound": True}
        )
        self.assertTrue(saved["saved"])
        self.assertFalse(saved["preferences"]["mcqShuffleOptions"])
        self.assertTrue(saved["preferences"]["reviewFeedbackSound"])

        ensured = router.action_ensure_mcq_notetypes({})
        self.assertTrue(ensured["success"])
        self.assertEqual(len(ensured["models"]), 2)

    def test_real_anki_ensure_quick_add_review_and_double_apkg_merge(self) -> None:
        try:
            from anki.collection import Collection, ImportAnkiPackageRequest  # type: ignore
        except Exception:
            self.skipTest("anki Python package not installed in this interpreter")

        from anki_modern_os.bridge.review_service import ReviewService
        from anki_modern_os.bridge.search_service import SearchService

        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            # 1. Real Anki Collection: ensure_mcq_notetypes (must NOT panic!) + idempotency
            col = Collection(str(td_path / "ensure_flow.anki2"))
            try:
                ensured_first = ensure_mcq_notetypes(col)
                self.assertEqual(len(ensured_first), 2)
                ids_first = [int(m["id"]) for m in ensured_first]
                self.assertTrue(all(mid > 0 for mid in ids_first))

                ensured_second = ensure_mcq_notetypes(col)
                self.assertEqual([int(m["id"]) for m in ensured_second], ids_first)

                # 2. Quick-add both single and multiple choice cards via EditService
                edit_svc = EditService(col_getter=lambda: col)
                r1 = edit_svc.quick_add_card(
                    {
                        "deckId": "1",
                        "deckName": "Default",
                        "notePreset": "mcq_single",
                        "front": "Capital of Japan?",
                        "back": "Tokyo is the capital.",
                        "tags": ["geo"],
                        "fields": {
                            "Question": "Capital of Japan?",
                            "Options": "Kyoto\nTokyo\nOsaka",
                            "Answer": "B",
                            "Explanation": "Tokyo is the capital.",
                        },
                    }
                )
                r2 = edit_svc.quick_add_card(
                    {
                        "deckId": "1",
                        "deckName": "Default",
                        "notePreset": "mcq_multiple",
                        "front": "Prime numbers?",
                        "back": "2 and 3 are prime.",
                        "tags": ["math"],
                        "fields": {
                            "Question": "Prime numbers?",
                            "Options": "2\n3\n4",
                            "Answer": "AB",
                            "Explanation": "2 and 3 are prime.",
                        },
                    }
                )
                self.assertTrue(r1["created"])
                self.assertTrue(r2["created"])
                self.assertEqual(col.note_count(), 2)

                # 3. Verify ReviewService Track A MCQ payload & SearchService summary
                review_svc = ReviewService(col_getter=lambda: col)
                q_res = review_svc.get_review_queue({"deckId": "all", "limit": 10})
                cards = q_res.get("cards") or []
                self.assertEqual(len(cards), 2)
                for card in cards:
                    self.assertIn("mcq", card)
                    self.assertFalse(card.get("needsSandbox"))
                    self.assertIn(card["mcq"]["mode"], ("single", "multiple"))
                    self.assertGreaterEqual(len(card["mcq"]["options"]), 3)

                search_svc = SearchService(col_getter=lambda: col)
                lib_res = search_svc.search_cards({"limit": 10})
                self.assertEqual(len(lib_res.get("cards") or []), 2)

                # 4. Verify collection DB integrity stays spotless
                _, ok = col.fix_integrity()
                self.assertTrue(ok)
            finally:
                col.close()

            # 5. Importing two external AI .apkg decks into a fresh Collection merges without '+' duplicates
            col2 = Collection(str(td_path / "apkg_merge.anki2"))
            try:
                for batch in (1, 2):
                    sf = td_path / f"batch{batch}.json"
                    af = td_path / f"batch{batch}.apkg"
                    sf.write_text(
                        json.dumps(
                            {
                                "deck": f"AI::Batch{batch}",
                                "cards": [
                                    {
                                        "type": "single_choice",
                                        "question": f"Single Q{batch}",
                                        "options": ["A1", "B1"],
                                        "answer": "A",
                                    },
                                    {
                                        "type": "multiple_choice",
                                        "question": f"Multi Q{batch}",
                                        "options": ["X", "Y", "Z"],
                                        "answer": ["A", "C"],
                                    },
                                ],
                            }
                        ),
                        encoding="utf-8",
                    )
                    subprocess.run(
                        [sys.executable, "-B", str(SKILL_COMPILER_PATH), str(sf), "-o", str(af)],
                        capture_output=True,
                        text=True,
                        check=True,
                    )
                    col2.import_anki_package(ImportAnkiPackageRequest(package_path=str(af)))

                mcq_names = [
                    m["name"]
                    for m in col2.models.all()
                    if "Anki Studio" in str(m.get("name") or "")
                ]
                self.assertEqual(
                    sorted(mcq_names),
                    ["Anki Studio Multiple Choice", "Anki Studio Single Choice"],
                )
                self.assertEqual(col2.note_count(), 4)

                # 6. Verify DeckService.set_deck_suspended works on parent deck + sub-decks
                from anki_modern_os.bridge.deck_service import DeckService

                deck_svc = DeckService(col_getter=lambda: col2)
                ai_did = col2.decks.id_for_name("AI")
                self.assertIsNotNone(ai_did)
                res_susp = deck_svc.set_deck_suspended({"deckId": str(ai_did), "suspended": True})
                self.assertTrue(res_susp["success"])
                self.assertEqual(res_susp["affected"], 4)
                self.assertEqual(len(col2.find_cards('deck:"AI" is:suspended')), 4)

                # Idempotent repeat suspend affects 0 cards
                res_susp_again = deck_svc.set_deck_suspended({"deckId": str(ai_did), "suspended": True})
                self.assertTrue(res_susp_again["success"])
                self.assertEqual(res_susp_again["affected"], 0)

                # Unsuspend only one sub-deck ("AI::Batch1")
                b1_did = col2.decks.id_for_name("AI::Batch1")
                res_un_b1 = deck_svc.set_deck_suspended({"deckId": str(b1_did), "suspended": False})
                self.assertTrue(res_un_b1["success"])
                self.assertEqual(res_un_b1["affected"], 2)
                self.assertEqual(len(col2.find_cards('deck:"AI" is:suspended')), 2)

                # Unsuspend parent deck lifts remaining 2 cards
                res_un_all = deck_svc.set_deck_suspended({"deckId": str(ai_did), "suspended": False})
                self.assertTrue(res_un_all["success"])
                self.assertEqual(res_un_all["affected"], 2)
                self.assertEqual(len(col2.find_cards('deck:"AI" is:suspended')), 0)
            finally:
                col2.close()


    def test_issue14_shared_mcq_model_auto_promotes_multiple_answers_and_isolates_canonical(self) -> None:
        """Regression for GitHub Issue #14:
        1. Shared third-party MCQ model (id/question/options/answer/notes/addnote/num) with `answer = 2||4||5`
           must auto-promote `mode` from 'single' to 'multiple' in both review payload and library summary.
        2. Per-card `题型` / `Type` field and `【多选】` stem tag promote single-answer indeterminate cards to 'multiple'.
        3. Answer parser handles 'Answer: B, C' (without swallowing A/E from 'Answer'), full-width 'Ａ、Ｃ', '245', and G/H.
        4. `ensure_mcq_notetypes` and `detect_canonical_mcq_mode` must NOT hijack third-party MCQ models.
        """
        third_party_model = {
            "id": 998877,
            "name": "税务师选择题",
            "type": 0,
            "flds": [
                {"name": n}
                for n in ("id", "question", "options", "answer", "notes", "addnote", "num")
            ],
            "tmpls": [{"qfmt": "{{question}}{{options}}", "afmt": "{{answer}}{{notes}}"}],
        }
        # Model-level detection recognizes it as compatible MCQ, NOT canonical Anki Studio template
        self.assertEqual(detect_mcq_mode(third_party_model), "single")
        self.assertIsNone(detect_canonical_mcq_mode(third_party_model))

        # Exact Issue #14 card: 5 '||' options, answer '2||4||5', notes + optional addnote
        issue14_fields = {
            "id": "234145",
            "question": "增值税一般纳税人发生的下列应税行为中，可按照扣除规定项目后的余额确定销售额计征增值税的有（ ）。",
            "options": "提供住宿餐饮服务||劳务派遣服务||提供鉴证咨询服务||客运场站服务||人力资源外包服务",
            "answer": "2||4||5",
            "notes": "AC×，没有差额纳税的规定。",
            "addnote": "个人补充笔记",
            "num": "",
        }
        payload = parse_mcq_fields(issue14_fields, detect_mcq_mode(third_party_model))
        self.assertIsNotNone(payload)
        assert payload is not None
        self.assertEqual(payload["mode"], "multiple")
        self.assertEqual(payload["correctIndices"], [1, 3, 4])
        self.assertEqual(len(payload["options"]), 5)
        self.assertIn("AC×", payload["explanationHtml"])
        self.assertIn("个人补充笔记", payload["explanationHtml"])

        summary = format_mcq_library_summary(issue14_fields, "single", lang="zh-CN")
        self.assertIsNotNone(summary)
        assert summary is not None
        self.assertIn("[多选]", summary["backPlain"])

        # Single-answer card in a shared template with explicit 题型=多选题 or 【多选】 stem tag
        indeterminate_by_type = parse_mcq_fields(
            {"question": "下列说法正确的是", "options": "甲||乙||丙", "answer": "1", "题型": "不定项选择题"},
            "single",
        )
        self.assertEqual(indeterminate_by_type["mode"], "multiple")
        indeterminate_by_stem = parse_mcq_fields(
            {"question": "【多选题】下列属于资产的是", "options": "现金||应付账款||存货", "answer": "A"},
            "single",
        )
        self.assertEqual(indeterminate_by_stem["mode"], "multiple")

        # Answer parser edge cases: English prefix words, full-width chars, compact digits, G/H
        self.assertEqual(parse_mcq_answer_indices("Answer: B, C", 5), [1, 2])
        self.assertEqual(parse_mcq_answer_indices("Correct Answer: D", 5), [3])
        self.assertEqual(parse_mcq_answer_indices("正确答案：Ａ、Ｃ、Ｅ", 5), [0, 2, 4])
        self.assertEqual(parse_mcq_answer_indices("245", 5), [1, 3, 4])
        self.assertEqual(parse_mcq_answer_indices("G, H", 8), [6, 7])

        # Third-party MCQ model must NOT prevent `ensure_mcq_notetypes` from creating canonical models
        col = _StubCollection()
        col.models._models["998877"] = dict(third_party_model)
        ensured = ensure_mcq_notetypes(col)
        self.assertEqual(len(ensured), 2)
        ensured_names = [m["name"] for m in ensured]
        self.assertEqual(ensured_names, [SINGLE_CHOICE_MODEL_NAME, MULTIPLE_CHOICE_MODEL_NAME])

    def test_quick_add_basic_skips_mcq_models_sorted_alphabetically_first(self) -> None:
        """Regression: Basic quick-add (no explicit modelId/notePreset) must never pick
        Anki Studio Multiple Choice / Single Choice even when they appear earlier in col.models.all()."""
        col = _StubCollection()
        # Add MCQ models first (alphabetically before 'Basic' / '问答题')
        ensure_mcq_notetypes(col)
        # Add a third-party multi-field model and a localized Basic model after MCQ models
        basic_model = {
            "id": 10001,
            "name": "问答题",
            "type": 0,
            "originalStockKind": 1,
            "flds": [{"name": "正面"}, {"name": "背面"}],
            "tmpls": [{"name": "卡片 1", "qfmt": "{{正面}}", "afmt": "{{FrontSide}}<hr id=answer>{{背面}}"}],
            "css": "",
        }
        col.models._models["10001"] = basic_model

        svc = EditService(col_getter=lambda: col)
        res = svc.quick_add_card(
            {
                "deckId": "1",
                "deckName": "Default",
                "front": "村民 不懂不会 的对策",
                "back": "宣传教育引导",
                "tags": [],
            }
        )
        self.assertTrue(res["created"])
        self.assertEqual(res["noteTypeName"], "问答题")
        self.assertEqual(res["notetypeId"], "10001")
        note, _ = col.added_notes[0]
        self.assertEqual(note["正面"], "村民 不懂不会 的对策")
        self.assertEqual(note["背面"], "宣传教育引导")


if __name__ == "__main__":
    unittest.main()

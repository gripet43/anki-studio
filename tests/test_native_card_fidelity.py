# -*- coding: utf-8 -*-
"""原生等价沙盒渲染引擎（Native-Parity Sandbox Engine）全链路单元测试。"""

from __future__ import annotations

import base64
import json
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

from anki_modern_os.bridge.deck_service import (  # noqa: E402
    MAX_SHARED_PRESET_DECK_NAMES_PREVIEW,
    DeckService,
)
from anki_modern_os.bridge.edit_service import EditService  # noqa: E402
from anki_modern_os.bridge.media_utils import (  # noqa: E402
    build_sandbox_card_css,
    build_sandbox_card_css_and_fonts,
    compare_typed_answer_html,
    extract_av_tokens,
    render_sandbox_card_sides,
    resolve_media_for_sandbox,
    resolve_type_answer_tags,
)
from anki_modern_os.bridge.review_service import ReviewService  # noqa: E402
from anki_modern_os.bridge.router import BridgeRouter  # noqa: E402
from anki_modern_os.bridge.search_service import SearchService  # noqa: E402


class TestNativeCardFidelity(unittest.TestCase):
    def test_compat_mode_migration_defaults_native_and_honors_minimal_opt_out(self) -> None:
        # §5.5 alignment: fresh & unmigrated legacy configs default to Track A (False)
        self.assertFalse(DeckService._resolve_compat_mode({}))
        self.assertFalse(DeckService._resolve_compat_mode({"compat_mode": False}))
        self.assertFalse(
            DeckService._resolve_compat_mode(
                {"compat_mode": True, "card_render_mode": "native"}
            )
        )
        # Once render_mode_v2_migrated is set, user's explicit choice is permanently respected
        self.assertTrue(
            DeckService._resolve_compat_mode(
                {"compat_mode": True, "card_render_mode": "native", "render_mode_v2_migrated": True}
            )
        )
        self.assertFalse(
            DeckService._resolve_compat_mode(
                {"compat_mode": True, "card_render_mode": "minimal", "render_mode_v2_migrated": True}
            )
        )
        self.assertFalse(
            DeckService._resolve_compat_mode(
                {"card_render_mode": "minimal", "render_mode_v2_migrated": True}
            )
        )

    def test_save_preferences_persists_compat_mode_and_card_render_mode(self) -> None:
        saved_store: dict = {}
        router = BridgeRouter(
            mw_getter=lambda: None,
            config_getter=lambda: dict(saved_store),
            config_writer=lambda patch: (saved_store.update(patch) or dict(saved_store)),
        )
        res_min = router.action_save_preferences({"compatMode": False})
        self.assertFalse(res_min["preferences"]["compatMode"])
        self.assertEqual(saved_store.get("card_render_mode"), "minimal")

        res_nat = router.action_save_preferences({"compatMode": True})
        self.assertTrue(res_nat["preferences"]["compatMode"])
        self.assertEqual(saved_store.get("card_render_mode"), "native")

    def test_sandbox_css_inlines_local_fonts_and_recursive_imports_safely(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            media_dir = Path(tmp)
            font_bytes = b"wOF2MOCKFONT"
            (media_dir / "_custom.woff2").write_bytes(font_bytes)
            (media_dir / "_sub.css").write_text(
                "@font-face { font-family: 'SubFont'; src: url('_custom.woff2') format('woff2'); }",
                encoding="utf-8",
            )
            (media_dir / "_base.css").write_text(
                '@import url("_sub.css");\n.card { font-family: "SubFont", serif; }',
                encoding="utf-8",
            )
            css_inlined = build_sandbox_card_css(
                '@import "_base.css";\n.extra { color: #222; }',
                str(media_dir),
                http_base_url="http://127.0.0.1:50000/",
                inline_fonts=True,
            )
            self.assertIn("data:font/woff2;base64,", css_inlined)
            self.assertIn('font-family: "SubFont", serif;', css_inlined)
            self.assertIn(".extra { color: #222; }", css_inlined)
            self.assertNotIn('@import "_base.css"', css_inlined)

            # Default pipeline strips heavy font Base64 blobs and extracts lightweight metadata specs
            css_light, font_specs = build_sandbox_card_css_and_fonts(
                '@import "_base.css";\n.extra { color: #222; }',
                str(media_dir),
                http_base_url="http://127.0.0.1:50000/",
            )
            self.assertNotIn("data:font/woff2;base64,", css_light)
            self.assertNotIn("@font-face", css_light)
            self.assertIn(".extra { color: #222; }", css_light)
            self.assertEqual(len(font_specs), 1)
            self.assertEqual(font_specs[0]["family"], "SubFont")
            self.assertEqual(font_specs[0]["file"], "_custom.woff2")

            svc = ReviewService(
                col_getter=lambda: types.SimpleNamespace(
                    media=types.SimpleNamespace(dir=lambda: str(media_dir))
                )
            )
            font_res = svc.get_sandbox_font_data({"file": "_custom.woff2"})
            self.assertTrue(font_res["ok"])
            self.assertEqual(font_res["mime"], "font/woff2")
            self.assertEqual(base64.b64decode(font_res["base64"]), font_bytes)
            bad_font = svc.get_sandbox_font_data({"file": "../../etc/passwd"})
            self.assertFalse(bad_font["ok"])

            evil_css = build_sandbox_card_css(
                "@import '../../etc/passwd';",
                str(media_dir),
                http_base_url="http://127.0.0.1:50000/",
            )
            self.assertNotIn("root:", evil_css)

    def test_resolve_media_for_sandbox_rewrites_srcset_video_inline_styles_and_replay_buttons(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            media_dir = tmp
            html = (
                '<picture><source srcset="a.webp 1x, b.webp 2x"><img src="cover.jpg"></picture>'
                '<video poster="p.png" src="clip.mp4"><track src="subs.vtt"></video>'
                '<div style="background-image:url(bg.jpg); clip-path:url(#mask1)">Hi</div>'
                '[anki:play:q:0]'
                '<script>var x = "stay-raw.png";</script>'
            )
            out = resolve_media_for_sandbox(
                html, media_dir, http_base_url="http://127.0.0.1:55555/"
            )
            self.assertIn(
                'srcset="http://127.0.0.1:55555/a.webp 1x, http://127.0.0.1:55555/b.webp 2x"',
                out,
            )
            self.assertIn('src="http://127.0.0.1:55555/cover.jpg"', out)
            self.assertIn('poster="http://127.0.0.1:55555/p.png"', out)
            self.assertIn('src="http://127.0.0.1:55555/clip.mp4"', out)
            self.assertIn('src="http://127.0.0.1:55555/subs.vtt"', out)
            self.assertIn("http://127.0.0.1:55555/bg.jpg", out)
            self.assertIn("url(#mask1)", out)
            self.assertIn('data-anki-play="q:0"', out)
            self.assertIn('<script>var x = "stay-raw.png";</script>', out)

    def test_type_answer_resolution_and_comparison(self) -> None:
        note = types.SimpleNamespace(items=lambda: [("Front", "apple"), ("Back", "苹果")])
        card = types.SimpleNamespace(ord=0, note=lambda: note)

        q_out = resolve_type_answer_tags(
            "<div>Type: [[type:Front]]</div>",
            card,
            is_question_side=True,
            for_sandbox=True,
        )
        self.assertIn('id="typeans"', q_out)

        a_out = resolve_type_answer_tags(
            "<div>[[type:Front]]</div>",
            card,
            is_question_side=False,
            for_sandbox=True,
        )
        self.assertIn('data-typeans-expected="apple"', a_out)

        cmp_exact = compare_typed_answer_html(None, "apple", "apple")
        self.assertIn("typeGood", cmp_exact)
        self.assertNotIn("typeBad", cmp_exact)

        cmp_diff = compare_typed_answer_html(None, "apple", "apricot")
        self.assertIn("typeBad", cmp_diff)
        self.assertIn("typeMissed", cmp_diff)

    def test_extract_av_tokens_includes_sound_and_tts_tokens(self) -> None:
        sound_tag = types.SimpleNamespace(filename="hello.mp3")
        tts_tag = types.SimpleNamespace(field_text="Bonjour", voices=["Thomas"])
        tokens = extract_av_tokens([sound_tag, tts_tag], card_id=99, side="q")
        self.assertEqual(tokens, ["hello.mp3", "anki-tts:99:q:1"])

    def test_read_sandbox_media_enforces_jail_and_extension_allowlist(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            media_dir = Path(tmp)
            (media_dir / "data.json").write_text('{"ok": true}', encoding="utf-8")
            (media_dir / "secret.exe").write_text("nope", encoding="utf-8")
            svc = ReviewService(
                col_getter=lambda: types.SimpleNamespace(
                    media=types.SimpleNamespace(dir=lambda: str(media_dir))
                )
            )

            ok_res = svc.read_sandbox_media({"path": "data.json"})
            self.assertTrue(ok_res["ok"])
            self.assertEqual(
                base64.b64decode(ok_res["base64"]).decode("utf-8"), '{"ok": true}'
            )

            ok_rel = svc.read_sandbox_media({"relPath": "data.json"})
            self.assertTrue(ok_rel["ok"])

            bad_ext = svc.read_sandbox_media({"path": "secret.exe"})
            self.assertFalse(bad_ext["ok"])

            traversal = svc.read_sandbox_media({"path": "../outside.txt"})
            self.assertFalse(traversal["ok"])

    def test_open_external_url_scheme_allowlist_and_blocklist(self) -> None:
        router = BridgeRouter(mw_getter=lambda: None)
        opened_urls = []
        fake_aqt_utils = types.SimpleNamespace(openLink=lambda u: opened_urls.append(u))
        fake_url_schemes = types.SimpleNamespace(
            open_url_if_supported_scheme=lambda u: opened_urls.append(u) is None
        )
        fake_aqt = types.SimpleNamespace(utils=fake_aqt_utils, url_schemes=fake_url_schemes)
        with patch.dict(
            sys.modules,
            {"aqt": fake_aqt, "aqt.utils": fake_aqt_utils, "aqt.url_schemes": fake_url_schemes},
        ):
            self.assertTrue(router.action_open_external_url({"url": "https://example.com"})["opened"])
            self.assertTrue(router.action_open_external_url({"url": "eudic://dict/hello"})["opened"])
            self.assertTrue(router.action_open_external_url({"url": "mailto:test@example.com"})["opened"])
            self.assertTrue(
                router.action_open_external_url(
                    {"url": "obsidian://open?vault=default&file=Example.md"}
                )["opened"]
            )
            self.assertTrue(
                router.action_open_external_url({"url": "zotero://select/library/items/ABC123"})["opened"]
            )
            self.assertTrue(
                router.action_open_external_url({"url": "notion://www.notion.so/page-123"})["opened"]
            )
            self.assertTrue(
                router.action_open_external_url({"url": "logseq://graph/my-graph?page=Test"})["opened"]
            )
            self.assertEqual(len(opened_urls), 7)

            # Custom user allowlist via config (while dangerous schemes remain hard-blocked)
            cfg_router = BridgeRouter(
                mw_getter=lambda: None,
                config_getter=lambda: {
                    "extra_allowed_url_schemes": ["raycast", "javascript", "file", "ms-msdt"]
                },
            )
            self.assertTrue(
                cfg_router.action_open_external_url({"url": "raycast://extensions/test"})["opened"]
            )
            self.assertFalse(
                cfg_router.action_open_external_url({"url": "unlistedapp://open"})["opened"]
            )

            for blocked in (
                "javascript:alert(1)",
                "data:text/html,<script>alert(1)</script>",
                "file:///etc/passwd",
                "anki:card",
                "vbscript:msgbox(1)",
                "ms-msdt:/id/PCWDiagnostic",
            ):
                res = cfg_router.action_open_external_url({"url": blocked})
                self.assertFalse(res["opened"], f"Must block dangerous scheme: {blocked}")

    def test_render_editor_preview_uses_ephemeral_card_without_writing_db(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            add_note_calls = []

            class _FakeNote:
                def __init__(self) -> None:
                    self._data = {"Front": "", "Back": ""}

                def keys(self):
                    return list(self._data.keys())

                def items(self):
                    return list(self._data.items())

                def __contains__(self, k):
                    return k in self._data

                def __setitem__(self, k, v):
                    self._data[k] = v

                def __getitem__(self, k):
                    return self._data[k]

                def note_type(self):
                    return base_model

                def ephemeral_card(self, ord=0, custom_note_type=None, fill_empty=True):
                    f_val = self._data["Front"]
                    b_val = self._data["Back"]
                    is_cloze_tmp = (custom_note_type or base_model).get("type") == 1
                    q_out = f"<div>Q(ord={ord}, cloze={is_cloze_tmp}): {f_val}</div>"
                    a_out = f"{q_out}<hr id=answer><div>{b_val}</div>"
                    render_obj = types.SimpleNamespace(
                        question_text=q_out,
                        answer_text=a_out,
                        css=base_model["css"],
                        question_av_tags=[],
                        answer_av_tags=[],
                    )
                    return types.SimpleNamespace(
                        id=0,
                        ord=ord,
                        note=lambda: self,
                        note_type=lambda: custom_note_type or base_model,
                        render_output=lambda: render_obj,
                    )

            base_model = {
                "id": 1001,
                "name": "Basic",
                "type": 0,
                "css": ".card { color: #111; }",
                "flds": [{"name": "Front"}, {"name": "Back"}],
                "tmpls": [{"name": "Card 1", "qfmt": "{{Front}}", "afmt": "{{FrontSide}}<hr id=answer>{{Back}}"}],
            }
            fake_col = types.SimpleNamespace(
                media=types.SimpleNamespace(dir=lambda: tmp),
                models=types.SimpleNamespace(all=lambda: [base_model], current=lambda: base_model, get=lambda mid: base_model),
                new_note=lambda m: _FakeNote(),
                add_note=lambda *a, **kw: add_note_calls.append((a, kw)),
            )

            svc = EditService(col_getter=lambda: fake_col)
            preview = svc.render_editor_preview(
                {
                    "modelId": "1001",
                    "front": "{{c1::Mitosis}} divides",
                    "back": "Cell division",
                    "clozeOrd": 1,
                }
            )
            self.assertTrue(preview["available"])
            self.assertEqual(len(add_note_calls), 0, "Preview must NEVER write to collection database")
            self.assertIn("cloze=True", preview["sandboxFrontHtml"])
            self.assertIn(".card { color: #111; }", preview["sandboxCss"])

    def test_dashboard_deck_options_caps_shared_preset_names_to_avoid_quadratic_payload(self) -> None:
        preset_conf = {
            "id": 1,
            "name": "Default",
            "new": {"perDay": 20, "delays": [1, 10]},
            "rev": {"perDay": 200},
            "lapse": {"delays": [10], "leechFails": 8},
        }
        all_decks = [
            {"id": 1000 + i, "name": f"Root::SubDeck_{i:03d}_With_A_Realistic_Long_Name", "conf": 1}
            for i in range(350)
        ]

        class _ManyDecks:
            @staticmethod
            def all():
                return all_decks

            @staticmethod
            def get(did, default=False):
                return next((d for d in all_decks if int(d["id"]) == int(did)), None)

            @staticmethod
            def config_dict_for_deck_id(_did):
                return preset_conf

            @staticmethod
            def get_config(_conf_id):
                return preset_conf

        fake_col = types.SimpleNamespace(decks=_ManyDecks())
        svc = DeckService(col_getter=lambda: fake_col)
        preset_members = svc._collect_preset_members(fake_col)
        dashboard_options = [
            svc._serialize_deck_options(
                fake_col,
                d["id"],
                preset_members=preset_members,
                include_shared_names=False,
            )
            for d in all_decks
        ]
        dashboard_bytes = len(json.dumps(dashboard_options, ensure_ascii=False).encode("utf-8"))
        self.assertLess(
            dashboard_bytes,
            256 * 1024,
            f"350-deck dashboard options JSON must stay O(D) (< 256 KB), got {dashboard_bytes} bytes",
        )
        self.assertEqual(dashboard_options[0]["sharedPresetDeckCount"], 350)
        self.assertEqual(dashboard_options[0]["sharedPresetDeckNames"], [])

        single_deck_opt = svc._serialize_deck_options(
            fake_col, all_decks[0]["id"], preset_members=preset_members
        )
        self.assertEqual(single_deck_opt["sharedPresetDeckCount"], 350)
        self.assertEqual(
            len(single_deck_opt["sharedPresetDeckNames"]),
            MAX_SHARED_PRESET_DECK_NAMES_PREVIEW,
        )

    def test_progressive_review_queue_sibling_sync_and_search_cache_on_real_anki_col(self) -> None:
        try:
            from anki.collection import Collection
        except ImportError:
            self.skipTest("anki package not available in this Python environment")

        with tempfile.TemporaryDirectory() as tmp:
            col = Collection(os.path.join(tmp, "test.anki2"))
            try:
                basic_model = col.models.by_name("Basic")
                for i in range(15):
                    note = col.new_note(basic_model)
                    note.fields[0] = f"Front word {i}"
                    note.fields[1] = f"Back meaning {i}"
                    col.add_note(note, 1)

                cloze_model = col.models.by_name("Cloze")
                cloze_note = col.new_note(cloze_model)
                cloze_note.fields[0] = "{{c1::Alpha}} and {{c2::Beta}} original"
                col.add_note(cloze_note, 1)
                cloze_cids = [str(cid) for cid in cloze_note.card_ids()]
                self.assertEqual(len(cloze_cids), 2)

                review_svc = ReviewService(col_getter=lambda: col, mw_getter=lambda: None)
                first_batch = review_svc.start_review_session(
                    {"deckId": "1", "limit": 100, "initialBatchSize": 8}
                )
                self.assertEqual(len(first_batch["cards"]), 8)
                self.assertEqual(first_batch["totalDue"], 17)
                self.assertEqual(len(first_batch["remainingCardIds"]), 9)

                hydrated = review_svc.get_review_queue(
                    {
                        "cardIds": first_batch["remainingCardIds"],
                        "limit": len(first_batch["remainingCardIds"]),
                        "isPreviewOnly": True,
                    }
                )
                self.assertEqual(len(hydrated["cards"]), 9)
                self.assertTrue(hydrated["isPreviewOnly"])
                self.assertTrue(all(c["isPreviewOnly"] for c in hydrated["cards"]))

                router = BridgeRouter(col_getter=lambda: col, mw_getter=lambda: None)

                update_res = router.action_update_card_inline(
                    {
                        "cardId": cloze_cids[0],
                        "noteId": str(cloze_note.id),
                        "fields": {cloze_model["flds"][0]["name"]: "{{c1::Omega}} and {{c2::Delta}} edited"},
                        "queuedSiblingCardIds": [cloze_cids[1]],
                    }
                )
                self.assertTrue(update_res["saved"])
                self.assertIn("Delta", update_res["reviewCard"]["sandboxFrontHtml"])
                self.assertIn("siblingReviewCards", update_res)
                self.assertIn("Omega", update_res["siblingReviewCards"][cloze_cids[1]]["sandboxFrontHtml"])

                search_svc = router.search_service
                res_cold = search_svc.search_cards({"query": "", "limit": 20, "includeFacets": True})
                self.assertGreater(len(search_svc._index_meta_cache), 0)
                res_warm = search_svc.search_cards({"query": "", "limit": 20, "includeFacets": True})
                self.assertEqual(res_cold["facetCounts"], res_warm["facetCounts"])

                # Mutating a card/note updates collection signature -> cache invalidates automatically
                extra_note = col.new_note(basic_model)
                extra_note.fields[0] = "Fresh newly added card"
                extra_note.fields[1] = "New meaning"
                col.add_note(extra_note, 1)
                res_after_mutation = search_svc.search_cards(
                    {"query": "", "limit": 20, "includeFacets": True}
                )
                self.assertEqual(
                    res_after_mutation["collectionTotal"],
                    res_warm["collectionTotal"] + 1,
                )
            finally:
                col.close()

    def test_multi_field_extra_audio_extraction_fast_path(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            flds = [{"name": f"Field{i}"} for i in range(85)]
            model = {
                "id": 9901,
                "name": "HeavyDict",
                "type": 0,
                "css": ".card { font-size: 16px; }",
                "flds": flds,
                "tmpls": [{"name": "Card 1", "qfmt": "{{Field0}}", "afmt": "{{FrontSide}}<hr id=answer>{{Field1}}"}],
            }
            note_items = [(f"Field{i}", "" if i != 72 else "[sound:extra_72.mp3]") for i in range(85)]
            note_items[0] = ("Field0", "Question")
            note_items[1] = ("Field1", "Answer")
            note = types.SimpleNamespace(
                id=501,
                mid=9901,
                tags=[],
                items=lambda: note_items,
                note_type=lambda: model,
            )
            render_obj = types.SimpleNamespace(
                question_text="<div>Question</div>",
                answer_text="<div>Question</div><hr id=answer><div>Answer</div>",
                css=model["css"],
                question_av_tags=[],
                answer_av_tags=[],
            )
            card = types.SimpleNamespace(
                id=701,
                nid=501,
                did=1,
                ord=0,
                type=0,
                queue=0,
                reps=0,
                lapses=0,
                ivl=0,
                flags=0,
                memory_state=None,
                note=lambda: note,
                render_output=lambda: render_obj,
            )
            fake_col = types.SimpleNamespace(
                get_card=lambda cid: card,
                decks=types.SimpleNamespace(get=lambda did, default=False: {"id": 1, "name": "Default"}),
                media=types.SimpleNamespace(dir=lambda: tmp),
                sched=types.SimpleNamespace(answer_buttons=lambda c: 4, nextIvlStr=lambda c, e: "1d"),
                db=types.SimpleNamespace(first=lambda *a: (0, 0), all=lambda *a: []),
            )
            svc = ReviewService(col_getter=lambda: fake_col, mw_getter=lambda: None)
            serialized = svc._serialize_review_card(fake_col, 701)
            self.assertIsNotNone(serialized)
            self.assertIn("extra_72.mp3", serialized["audioFiles"])


if __name__ == "__main__":
    unittest.main()

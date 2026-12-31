# -*- coding: utf-8 -*-
"""Enhanced Cloze 2.1 v2 自动沙盒识别与沙盒相对脚本路径解析单元测试。"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

from anki_modern_os.bridge.media_utils import (  # noqa: E402
    extract_model_css_script_html,
    extract_model_css_text,
    find_sandbox_preload_scripts,
    has_model_css_script,
    looks_like_opaque_ciphertext,
    render_sandbox_card_sides,
    resolve_media_for_sandbox,
)
from anki_modern_os.bridge.review_service import ReviewService  # noqa: E402


class TestEnhancedClozeSandboxSupport(unittest.TestCase):
    def _service(self):
        return ReviewService(
            col_getter=lambda: None, mw_getter=lambda: None, lang_getter=lambda: "zh-CN"
        )

    @staticmethod
    def _model(name: str, qfmt: str, afmt: str = ""):
        return {"name": name, "tmpls": [{"qfmt": qfmt, "afmt": afmt}]}

    def test_enhanced_cloze_detected_by_dom_markers_and_model_name(self):
        model_by_dom = self._model(
            "Custom Cloze",
            '<span id="enhanced-clozes"></span>'
            '<span id="enhanced-cloze-content" style="display:none">{{Content}}</span>'
            "<script>enhancedClozesMain()</script>",
        )
        self.assertTrue(self._service()._template_needs_script_shim(model_by_dom))

        model_by_name = self._model(
            "Enhanced Cloze 2.1 v2",
            '<div id="card-body"></div><script>$(function(){})</script>',
        )
        self.assertTrue(self._service()._template_needs_script_shim(model_by_name))

        plain_cloze = self._model("Cloze", "{{cloze:Text}}")
        self.assertFalse(self._service()._template_needs_script_shim(plain_cloze))

    def test_cloze_overlapping_and_generic_hidden_script_templates_detected(self):
        svc = self._service()
        co_by_dom = self._model(
            "My Custom Anatomy Cloze",
            '<div id="cloze-original" hidden="">{{Text}}</div>'
            '<div id="cloze-js-rendered"></div><script>render()</script>',
        )
        self.assertTrue(svc._template_needs_script_shim(co_by_dom))

        co_by_name = self._model(
            "Cloze Overlapping",
            '<div id="body"></div><script>render()</script>',
        )
        self.assertTrue(svc._template_needs_script_shim(co_by_name))

        # 通用结构检测：任意未知命名模板，若正文藏在 hidden / display:none 中且仅靠脚本渲染，应自动判 True
        unknown_hidden_q = (
            '<div class="slidecontainer"><input type="range" id="myRange"></div>'
            '<div id="raw-src" hidden="">Organization Hierarchy of Anatomy</div>'
            '<div id="target"></div><script>fill()</script>'
        )
        self.assertTrue(svc._question_hides_body_without_script(unknown_hidden_q))

        unknown_display_none_q = (
            '<span style="color:red; display: none;">Hidden prompt</span>'
            '<div id="mount"></div><script>mount()</script>'
        )
        self.assertTrue(svc._question_hides_body_without_script(unknown_display_none_q))

        # 有可见文字或可见图片的普通脚本模板不可误判
        normal_with_script_q = (
            '<div>Visible question text</div>'
            '<div hidden="">Metadata</div><script>console.log(1)</script>'
        )
        self.assertFalse(svc._question_hides_body_without_script(normal_with_script_q))

        visible_img_with_script_q = (
            '<img src="diagram.png"><div hidden="">meta</div><script>init()</script>'
        )
        self.assertFalse(svc._question_hides_body_without_script(visible_img_with_script_q))

        # 无脚本或隐藏容器也为空的空卡不可误判
        no_script_q = '<div hidden="">Only hidden</div>'
        self.assertFalse(svc._question_hides_body_without_script(no_script_q))

        truly_blank_q = '<div hidden=""></div><script>noop()</script>'
        self.assertFalse(svc._question_hides_body_without_script(truly_blank_q))

    def test_resolve_media_for_sandbox_rewrites_relative_script_src(self):
        base = "http://localhost:8765/"
        html_in = (
            '<script src="_jquery.min.js"></script>'
            '<script src="./_vendor.js"></script>'
            '<script src="https://localhost:9443/lib.js"></script>'
            '<script src="/abs.js"></script>'
            "<script>var a = 1;</script>"
        )
        out = resolve_media_for_sandbox(html_in, media_dir="", http_base_url=base)
        self.assertIn(f'src="{base}_jquery.min.js"', out)
        self.assertIn(f'src="{base}_vendor.js"', out)
        self.assertIn('src="https://localhost:9443/lib.js"', out)
        self.assertIn('src="/abs.js"', out)
        self.assertIn("<script>var a = 1;</script>", out)

    def test_find_sandbox_preload_scripts_is_strictly_on_demand(self):
        base = "http://localhost:8765/"
        with tempfile.TemporaryDirectory() as tmpdir:
            jquery_file = Path(tmpdir) / "_jquery.min.js"
            enhanced_model = self._model(
                "Enhanced Cloze 2.1 v2",
                '<span id="enhanced-clozes"></span><script>$(function(){})</script>',
            )
            gdata_model = self._model(
                "选择题模板",
                '<ol id="optionList"></ol><script>gData.options = [];</script>',
            )

            self.assertEqual(find_sandbox_preload_scripts(enhanced_model, tmpdir, base), [])

            jquery_file.write_text("/* jquery */", encoding="utf-8")
            self.assertEqual(
                find_sandbox_preload_scripts(enhanced_model, tmpdir, base),
                [f"{base}_jquery.min.js"],
            )
            self.assertEqual(find_sandbox_preload_scripts(gdata_model, tmpdir, base), [])

    def test_css_head_script_extraction_and_ciphertext_detection(self):
        # 1. Exact GitHub #3 minimal repro: </style><script>...</script><style>
        raw_css = (
            ".card { font-family: sans-serif; }</style>"
            "<script>window.CryptoJS = { decrypt: function () { return 'decrypted question'; } };</script>"
            "<style>.extra { color: #333; }</style>"
        )
        head_js = extract_model_css_script_html(raw_css)
        self.assertIn("window.CryptoJS", head_js)
        self.assertTrue(has_model_css_script(raw_css))

        clean_css = extract_model_css_text(raw_css)
        self.assertIn(".card", clean_css)
        self.assertIn(".extra", clean_css)
        self.assertNotIn("CryptoJS", clean_css)
        self.assertNotIn("<script", clean_css)

        # 2. Commented-out <script> must be ignored, while literal "<!--" inside real <script> stays intact
        commented_css = ".card {} <!-- <script>window.Disabled = 1;</script> -->"
        self.assertEqual(extract_model_css_script_html(commented_css), "")
        self.assertFalse(has_model_css_script(commented_css))

        comment_inside_js = '.card{}</style><script>var s = "<!-- keep -->";</script><style>'
        self.assertIn('var s = "<!-- keep -->";', extract_model_css_script_html(comment_inside_js))

        # 3. Relative <script src="_crypto.js"> inside CSS resolves to local HTTP media server
        rel_css = '.card{}</style><script src="_crypto.js"></script><style>'
        self.assertIn(
            'src="http://127.0.0.1:8765/_crypto.js"',
            extract_model_css_script_html(rel_css, http_base_url="http://127.0.0.1:8765/"),
        )

        # 4. render_sandbox_card_sides falls back to model["css"] when render_output().css stripped scripts
        class _StubNote:
            def note_type(self):
                return {"name": "Encrypted Exam", "css": raw_css}

        class _StubCard:
            ord = 0

            def note(self):
                return _StubNote()

        class _StubRenderOut:
            question_text = '<div id="q"></div><script>document.getElementById("q").textContent = CryptoJS.decrypt();</script>'
            answer_text = '<div id="a"></div><script>document.getElementById("a").textContent = CryptoJS.decrypt();</script>'
            css = ".card { font-family: sans-serif; }"

        sb = render_sandbox_card_sides(_StubCard(), raw_output=_StubRenderOut())
        self.assertIn("window.CryptoJS", sb.head_html)
        self.assertIn(".card", sb.css)
        self.assertNotIn("<script", sb.css)

        # 5. Template script detection catches CSS <script> and dynamic createElement('script') loaders
        svc = self._service()
        css_script_model = {
            "name": "Exam Deck",
            "css": raw_css,
            "tmpls": [{"qfmt": '<div id="q"></div><script>run()</script>', "afmt": ""}],
        }
        self.assertTrue(svc._template_needs_script_shim(css_script_model))

        dyn_loader_model = {
            "name": "Remote Script Deck",
            "css": ".card {}",
            "tmpls": [
                {
                    "qfmt": "<div id='q'></div><script>var s=document.createElement('script');s.src='https://example.com/a.js';document.head.appendChild(s);</script>",
                    "afmt": "",
                }
            ],
        }
        self.assertTrue(svc._template_needs_script_shim(dyn_loader_model))

        # 6. Opaque ciphertext detection: catches Base64/Hex/wrapped ciphertext without false positives
        b64_cipher = "U2FsdGVkX19v8kL2mPq9RsT4uVwXyZ0123456789+/aBcDeFgHiJkLmNoPqRsTuVwXyZ0123=="
        hex_cipher = "4a7f9c12e8b034d56789abcdef0123456789fedcba9876543210a1b2c3d4e5f6"
        wrapped_cipher = f'{{"v":1,"ct":"{b64_cipher}"}}'
        self.assertTrue(looks_like_opaque_ciphertext(b64_cipher))
        self.assertTrue(looks_like_opaque_ciphertext(hex_cipher))
        self.assertTrue(looks_like_opaque_ciphertext(wrapped_cipher))

        # False positive checks: normal prose, long German/medical words, URLs, DNA, repeated chars
        self.assertFalse(looks_like_opaque_ciphertext("pneumonoultramicroscopicsilicovolcanoconiosis"))
        self.assertFalse(looks_like_opaque_ciphertext("这是一段很长的中文医学临床知识点解析内容，中间没有任何空格但绝对不是密文字符串，不应该被误判为加密卡片内容。"))
        self.assertFalse(looks_like_opaque_ciphertext("https://example.com/articles/U2FsdGVkX19v8kL2mPq9RsT4uVwXyZ0123456789aBcDeFgHiJkLmN"))
        self.assertFalse(looks_like_opaque_ciphertext("ATCGATCGATCGATCGATCGATCGATCGATCGATCGATCGATCGATCGATCGATCGATCGATCGATCG"))
        self.assertFalse(looks_like_opaque_ciphertext("A" * 120))
        self.assertFalse(
            looks_like_opaque_ciphertext(
                f"这道密码学题目展示了 SHA-256 摘要示例，用于演示哈希输出长度固定为 64 个十六进制字符：{hex_cipher}"
            )
        )


    def test_overseas_interactive_templates_detected_without_false_positives(self):
        svc = self._service()
        # Positive matches (all include <script>)
        anking_model = self._model(
            "AnKingOverhaul (AnKing / AnKingMed)",
            '<div class="cloze">{{cloze:Text}}</div><script>if(typeof oneByOne!=="undefined"){oneByOne();}</script>',
        )
        persistence_model = self._model(
            "Custom Card",
            '<div id="q">{{Front}}</div><script>if(Persistence.isAvailable()){Persistence.setItem("k","v");}</script>',
        )
        lapis_model = self._model(
            "Lapis",
            '<div id="q">{{Expression}}</div><script>initLapis();</script>',
        )
        jpmn_model = self._model(
            "JPMN",
            '<div id="q">{{Word}}</div><script>init();</script>',
        )
        migaku_model = self._model(
            "Migaku Japanese",
            '<div id="q">{{Target Word}}</div><script>renderMigaku();</script>',
        )
        for m in (anking_model, persistence_model, lapis_model, jpmn_model, migaku_model):
            self.assertTrue(svc._template_needs_script_shim(m), f"expected sandbox for {m['name']}")

        # Negative guards: script-free AnKing name and trivial Basic script must stay False
        anking_no_script = self._model("AnKingOverhaul", '<div class="cloze">{{cloze:Text}}</div>')
        plain_basic_script = self._model("Basic", "<div>{{Front}}</div><script>console.log(1)</script>")
        self.assertFalse(svc._template_needs_script_shim(anking_no_script))
        self.assertFalse(svc._template_needs_script_shim(plain_basic_script))


    def test_detect_compat_suggestion_rules_and_no_false_positives(self):
        svc = self._service()
        # Script card not auto-sandboxed -> suggests 'script'
        self.assertEqual(
            svc._detect_compat_suggestion(
                needs_sandbox=False,
                mcq_payload=None,
                has_model_script=True,
                raw_q_text="<div>Q</div><script>x()</script>",
                raw_a_text="<div>A</div>",
                front_html="<div>Q</div>",
                back_html="<div>A</div>",
                sandbox_q="<div>Q</div>",
                sandbox_a="<div>A</div>",
                non_empty_field_count=2,
            ),
            (True, "script"),
        )
        # Interactive inline event / widget -> suggests 'interactive'
        self.assertEqual(
            svc._detect_compat_suggestion(
                needs_sandbox=False,
                mcq_payload=None,
                has_model_script=False,
                raw_q_text='<button onclick="reveal()">Show</button>',
                raw_a_text="<div>Answer</div>",
                front_html="<div>Show</div>",
                back_html="<div>Answer</div>",
                sandbox_q='<button onclick="reveal()">Show</button>',
                sandbox_a="<div>Answer</div>",
                non_empty_field_count=2,
            ),
            (True, "interactive"),
        )
        # Empty Track A back when sandbox has substantive content -> suggests 'empty_render'
        self.assertEqual(
            svc._detect_compat_suggestion(
                needs_sandbox=False,
                mcq_payload=None,
                has_model_script=False,
                raw_q_text="<div>Front</div>",
                raw_a_text="<div>Real Answer Text</div>",
                front_html="<div>Front</div>",
                back_html="<div></div>",
                sandbox_q="<div>Front</div>",
                sandbox_a="<div>Real Answer Text</div>",
                non_empty_field_count=2,
            ),
            (True, "empty_render"),
        )
        # Normal Basic card -> (False, "")
        self.assertEqual(
            svc._detect_compat_suggestion(
                needs_sandbox=False,
                mcq_payload=None,
                has_model_script=False,
                raw_q_text="<div>Word</div>",
                raw_a_text="<div>Definition</div>",
                front_html="<div>Word</div>",
                back_html="<div>Definition</div>",
                sandbox_q="<div>Word</div>",
                sandbox_a="<div>Definition</div>",
                non_empty_field_count=2,
            ),
            (False, ""),
        )
        # Already sandboxed or MCQ -> (False, "")
        self.assertEqual(
            svc._detect_compat_suggestion(
                needs_sandbox=True,
                mcq_payload=None,
                has_model_script=True,
                raw_q_text="<script>x()</script>",
                raw_a_text="",
                front_html="",
                back_html="",
                sandbox_q="<div>Q</div>",
                sandbox_a="<div>A</div>",
                non_empty_field_count=2,
            ),
            (False, ""),
        )
        self.assertEqual(
            svc._detect_compat_suggestion(
                needs_sandbox=False,
                mcq_payload={"mode": "single"},
                has_model_script=True,
                raw_q_text="<script>x()</script>",
                raw_a_text="",
                front_html="",
                back_html="",
                sandbox_q="<div>Q</div>",
                sandbox_a="<div>A</div>",
                non_empty_field_count=2,
            ),
            (False, ""),
        )


if __name__ == "__main__":
    unittest.main()

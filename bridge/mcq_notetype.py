# -*- coding: utf-8 -*-
"""
Anki Studio — Canonical Single-Choice & Multiple-Choice Note Types & Parser
===========================================================================
Single source of truth for the two isomorphic 4-field cross-platform MCQ note types:
  - ``Anki Studio Single Choice``   (canonical ID: 1795790001)
  - ``Anki Studio Multiple Choice`` (canonical ID: 1795790002)

Fields (identical on both templates to prevent answer-count leakage & simplify AI batching):
  1. Question
  2. Options
  3. Answer
  4. Explanation

Both templates embed self-contained offline HTML/CSS/JS (with full ``.nightMode`` rules so
Anki Studio's Track A dark classifier grades them ``"dark-aware"``) so cards remain 100%
interactive on AnkiMobile, AnkiDroid, AnkiWeb, and vanilla Desktop Anki without add-on lock-in.
All Anki collection writes strictly use official ``col.models`` APIs (zero raw SQL).
"""

from __future__ import annotations

import html as _html
import re
import unicodedata
from typing import Any, Callable, Dict, Iterable, List, Literal, Optional, Sequence, Tuple

from .media_utils import plain_text_of, sanitize_card_fragment_html

McqMode = Literal["single", "multiple"]

SINGLE_CHOICE_MODEL_ID = 1795790001
MULTIPLE_CHOICE_MODEL_ID = 1795790002

SINGLE_CHOICE_MODEL_NAME = "Anki Studio Single Choice"
MULTIPLE_CHOICE_MODEL_NAME = "Anki Studio Multiple Choice"

SINGLE_CHOICE_MARKER = "anki-studio-single-choice-v1"
MULTIPLE_CHOICE_MARKER = "anki-studio-multi-choice-v1"

MCQ_FIELDS: Tuple[str, ...] = ("Question", "Options", "Answer", "Explanation")

_FIELD_ALIASES: Dict[str, Tuple[str, ...]] = {
    "Question": ("Question", "question", "Prompt", "题目", "题干", "問題", "題幹"),
    "Options": ("Options", "options", "Choices", "choices", "选项", "選項"),
    "Answer": ("Answer", "answer", "Correct", "correct", "答案", "正确答案", "正確答案"),
    "Explanation": (
        "Explanation",
        "explanation",
        "Analysis",
        "Notes",
        "notes",
        "Back Extra",
        "解析",
        "详解",
        "詳解",
        "解释",
        "解釋",
        "addnote",
        "笔记",
        "筆記",
        "备注",
        "備註",
    ),
    "Type": (
        "Type",
        "type",
        "QType",
        "qtype",
        "QuestionType",
        "question_type",
        "Kind",
        "Mode",
        "题型",
        "題型",
        "题目类型",
        "題目類型",
        "类型",
        "類型",
    ),
}

_ANCHORED_LAST_PATTERNS = (
    re.compile(r"(?:以上皆是|以上均正确|以上全都对|以上都对|以上都是|以上全对|以上均为真)"),
    re.compile(r"(?:以上皆非|以上都不对|以上均不正确|以上都不是|以上全错)"),
    re.compile(r"\ball\s+of\s+the\s+above\b", re.I),
    re.compile(r"\bnone\s+of\s+the\s+above\b", re.I),
    re.compile(r"\bboth\s+[a-d]\s+(?:and|&)\s+[a-d]\b", re.I),
)

_OPTION_PREFIX_RE = re.compile(
    r"^\s*(?:[\(（]\s*)?(?:[A-Ha-h]|[1-8])(?:\s*[\)）\.．、:：]\s*|\s+)"
)
_BLOCK_SPLIT_RE = re.compile(
    r"(?:<br\s*/?>|</?(?:div|p|li|tr)\b[^>]*>|\r?\n)+",
    re.I,
)
_ANSWER_PREFIX_RE = re.compile(
    r"^(?:correct\s+answers?|correct|answers?|key|正确答案|正確答案|参考答案|參考答案|标准答案|標準答案|答案)\s*[:：=]\s*",
    re.I,
)
_ANSWER_TOKEN_SPLIT_RE = re.compile(r"[\s,;，；、/|]+")
_ANSWER_LEADING_OPT_RE = re.compile(
    r"^\s*[\(（\[【]?\s*([A-Ha-h]|[1-8])\s*[\)）\]】\.．、:：\s]"
)
_ANSWER_STANDALONE_LETTER_RE = re.compile(
    r"(?:^|[^A-Za-z0-9])([A-Ha-h])(?=$|[^A-Za-z0-9])"
)
_ANSWER_DIGIT_RE = re.compile(r"[1-8]")
_MULTI_TYPE_HINT_RE = re.compile(
    r"(?:多选|多项|多選|多項|不定项|不定項|\bmultiple\b|\bmulti(?:[-_\s]?select|[-_\s]?choice)?\b|\bkprim\b)",
    re.I,
)
_MULTI_STEM_TAG_RE = re.compile(
    r"(?:[\(（\[【]\s*(?:多选(?:题)?|多项选择(?:题)?|多選(?:題)?|不定项(?:选择)?(?:题)?|不定項(?:選擇)?(?:題)?|multiple\s+choice|multi[-_\s]?select)\s*[\)）\]】]|^\s*(?:多选题|多项选择题|多選題|不定项选择题)\s*[:：、.\s])",
    re.I,
)


MCQ_SHARED_CSS = """\
.card {
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 16px;
  line-height: 1.6;
  color: #1d1d1f;
  background-color: #ffffff;
  text-align: left;
  margin: 0;
  padding: 18px 16px 24px;
}

.nightMode .card,
.card.nightMode,
.night_mode .card,
.card.night_mode {
  color: #f2f3f7;
  background-color: #16171d;
}

.as-mcq-root {
  max-width: 680px;
  margin: 0 auto;
}

.as-mcq-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}

.as-mcq-badge {
  display: inline-block;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: #2563eb;
  background-color: rgba(48, 118, 195, 0.12);
  border: 1px solid rgba(48, 118, 195, 0.28);
}

.nightMode .as-mcq-badge,
.night_mode .as-mcq-badge {
  color: #7fb4f2;
  background-color: rgba(62, 138, 217, 0.18);
  border-color: rgba(62, 138, 217, 0.36);
}

.as-mcq-question {
  font-size: 19px;
  font-weight: 600;
  line-height: 1.55;
  margin-bottom: 16px;
}

.as-mcq-question img,
.as-mcq-option-body img,
.as-mcq-exp-body img {
  max-width: 100%;
  height: auto;
  border-radius: 10px;
  margin: 8px 0;
}

.as-mcq-options {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.as-mcq-opt {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  box-sizing: border-box;
  text-align: left;
  padding: 11px 14px;
  border-radius: 12px;
  border: 1px solid #e2e4ea;
  background-color: #f9fafb;
  color: inherit;
  font: inherit;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.nightMode .as-mcq-opt,
.night_mode .as-mcq-opt {
  border-color: #2c2f3b;
  background-color: #1f212a;
  color: #f2f3f7;
}

.as-mcq-opt.is-selected {
  border-color: #3076c3;
  background-color: rgba(48, 118, 195, 0.12);
}

.as-mcq-opt.is-correct {
  border-color: #2f9461;
  background-color: #eaf6f0;
  color: #165e3a;
}

.nightMode .as-mcq-opt.is-correct,
.night_mode .as-mcq-opt.is-correct {
  border-color: #3fae78;
  background-color: rgba(63, 174, 120, 0.18);
  color: #7ee0ae;
}

.as-mcq-opt.is-wrong {
  border-color: #d44854;
  background-color: #fcecee;
  color: #a62733;
}

.nightMode .as-mcq-opt.is-wrong,
.night_mode .as-mcq-opt.is-wrong {
  border-color: #e05a66;
  background-color: rgba(224, 90, 102, 0.18);
  color: #ff98a1;
}

.as-mcq-opt.is-missed {
  border-style: dashed;
  border-color: #cc7a25;
  background-color: #fdf3e7;
  color: #8f4e0c;
}

.nightMode .as-mcq-opt.is-missed,
.night_mode .as-mcq-opt.is-missed {
  border-color: #e0933e;
  background-color: rgba(224, 147, 62, 0.16);
  color: #f6bd78;
}

.as-mcq-letter {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  background-color: rgba(15, 23, 42, 0.07);
}

.nightMode .as-mcq-letter,
.night_mode .as-mcq-letter {
  background-color: rgba(255, 255, 255, 0.1);
}

.as-mcq-letter.is-multi {
  border-radius: 6px;
}

.as-mcq-option-body {
  flex: 1;
  min-width: 0;
  word-break: break-word;
}

.as-mcq-tag {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 700;
  align-self: center;
}

.as-mcq-actions {
  margin-top: 14px;
  display: flex;
  justify-content: flex-end;
}

.as-mcq-confirm {
  padding: 9px 18px;
  border-radius: 10px;
  border: 1px solid transparent;
  background-color: #3076c3;
  color: #ffffff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.as-mcq-confirm:disabled {
  opacity: 0.45;
  cursor: default;
}

.as-mcq-exp {
  margin-top: 18px;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid #e5e7eb;
  background-color: #f7f7f9;
}

.nightMode .as-mcq-exp,
.night_mode .as-mcq-exp {
  border-color: #2b2d38;
  background-color: #1c1e26;
}

.as-mcq-exp-title {
  font-size: 12px;
  font-weight: 700;
  color: #6e6e73;
  margin-bottom: 6px;
}

.nightMode .as-mcq-exp-title,
.night_mode .as-mcq-exp-title {
  color: #a4a6b4;
}

.as-mcq-raw-hidden {
  display: none;
}
"""


def _build_runtime_script(mode: McqMode, side: Literal["front", "back"]) -> str:
    mode_lit = "multiple" if mode == "multiple" else "single"
    side_lit = "back" if side == "back" else "front"
    return f"""\
<script>
(function() {{
  var MODE = "{mode_lit}";
  var SIDE = "{side_lit}";
  var root = document.currentScript ? document.currentScript.parentElement : document.querySelector(".as-mcq-root");
  if (!root) return;
  var optsRawEl = root.querySelector(".as-mcq-raw-options");
  var ansRawEl = root.querySelector(".as-mcq-raw-answer");
  var listEl = root.querySelector(".as-mcq-options");
  var confirmBtn = root.querySelector(".as-mcq-confirm");
  if (!optsRawEl || !listEl) return;

  function stripPrefix(htmlStr) {{
    return String(htmlStr || "").replace(/^\\s*(?:[\\(（]\\s*)?(?:[A-Fa-f]|[1-6])(?:\\s*[\\)）\\.．、:：]\\s*|\\s+)/, "").trim();
  }}

  function splitOptions(rawHtml) {{
    var s = String(rawHtml || "").trim();
    if (!s) return [];
    if (s.indexOf("||") !== -1 && s.indexOf("\\n") === -1) {{
      return s.split("||").map(stripPrefix).filter(Boolean);
    }}
    var parts = s
      .replace(/<br\\s*\\/?>/gi, "\\n")
      .replace(/<\\/?(?:div|p|li|tr)\\b[^>]*>/gi, "\\n")
      .split(/\\n+/)
      .map(stripPrefix)
      .filter(Boolean);
    if (parts.length <= 1 && s.indexOf("||") !== -1) {{
      return s.split("||").map(stripPrefix).filter(Boolean);
    }}
    return parts;
  }}

  function parseAnswer(rawText, total) {{
    var txt = String(rawText || "").replace(/<[^>]+>/g, " ").trim();
    txt = txt.replace(/^(?:correct\\s+answers?|correct|answers?|key|正确答案|正確答案|答案)\\s*[:：=]\\s*/i, "");
    var out = [];
    var seen = {{}};
    var tokens = txt.split(/[\\s,;，；、\\/|]+/);
    for (var i = 0; i < tokens.length; i++) {{
      var tok = tokens[i].replace(/^[\\(（\\[【'"]+|[\\)）\\]】'"\\.]+$/g, "");
      if (!tok) continue;
      if (/^[A-Ha-h]+$/.test(tok)) {{
        for (var c = 0; c < tok.length; c++) {{
          var idx = tok.toUpperCase().charCodeAt(c) - 65;
          if (idx >= 0 && idx < total && !seen[idx]) {{ seen[idx] = true; out.push(idx); }}
        }}
      }} else if (/^[1-8]+$/.test(tok)) {{
        for (var d = 0; d < tok.length; d++) {{
          var nidx = parseInt(tok.charAt(d), 10) - 1;
          if (nidx >= 0 && nidx < total && !seen[nidx]) {{ seen[nidx] = true; out.push(nidx); }}
        }}
      }}
    }}
    if (out.length === 0) {{
      var nums = txt.match(/[1-8]/g) || [];
      for (var j = 0; j < nums.length; j++) {{
        var fidx = parseInt(nums[j], 10) - 1;
        if (fidx >= 0 && fidx < total && !seen[fidx]) {{ seen[fidx] = true; out.push(fidx); }}
      }}
    }}
    out.sort(function(a, b) {{ return a - b; }});
    return out;
  }}

  function isAnchoredLast(htmlStr) {{
    var plain = String(htmlStr || "").replace(/<[^>]+>/g, "").trim();
    return /(以上皆是|以上均正确|以上都对|以上皆非|以上都不对|all\\s+of\\s+the\\s+above|none\\s+of\\s+the\\s+above)/i.test(plain);
  }}

  function hashStr(s) {{
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {{
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }}
    return (h >>> 0);
  }}

  var options = splitOptions(optsRawEl.innerHTML);
  if (options.length === 0) return;
  var correctIndices = parseAnswer(ansRawEl ? ansRawEl.textContent : "", options.length);
  if (correctIndices.length > 1 && MODE !== "multiple") {{
    MODE = "multiple";
    var badgeEl = root.querySelector(".as-mcq-badge");
    if (badgeEl) badgeEl.textContent = "Multi-Select · 多选";
    if (SIDE === "front" && !confirmBtn) {{
      var actionsEl = document.createElement("div");
      actionsEl.className = "as-mcq-actions";
      confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = "as-mcq-confirm";
      confirmBtn.textContent = "Confirm / 确认答案";
      actionsEl.appendChild(confirmBtn);
      listEl.parentNode.insertBefore(actionsEl, listEl.nextSibling);
    }}
  }}
  var keySeed = "anki_studio_mcq:" + hashStr((root.querySelector(".as-mcq-question") || root).textContent + "|" + options.length + "|" + MODE);

  var storage = null;
  try {{ storage = window.sessionStorage; }} catch (e) {{ storage = null; }}

  var order = null;
  var selected = [];
  if (storage) {{
    try {{
      var saved = JSON.parse(storage.getItem(keySeed) || "null");
      if (saved && Array.isArray(saved.order) && saved.order.length === options.length) {{
        order = saved.order;
      }}
      if (SIDE === "back" && saved && Array.isArray(saved.selected)) {{
        selected = saved.selected;
      }}
    }} catch (e) {{}}
  }}

  if (!order) {{
    var normal = [];
    var anchored = [];
    for (var idx = 0; idx < options.length; idx++) {{
      if (isAnchoredLast(options[idx])) anchored.push(idx);
      else normal.push(idx);
    }}
    for (var k = normal.length - 1; k > 0; k--) {{
      var r = Math.floor(Math.random() * (k + 1));
      var tmp = normal[k];
      normal[k] = normal[r];
      normal[r] = tmp;
    }}
    order = normal.concat(anchored);
  }}

  function persistState(selList) {{
    if (!storage) return;
    try {{
      storage.setItem(keySeed, JSON.stringify({{ order: order, selected: selList }}));
    }} catch (e) {{}}
  }}

  if (SIDE === "front") {{
    persistState([]);
  }}

  function isInList(arr, val) {{
    return arr.indexOf(val) !== -1;
  }}

  function render(locked) {{
    listEl.innerHTML = "";
    for (var d = 0; d < order.length; d++) {{
      var origIdx = order[d];
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "as-mcq-opt";
      var isSel = isInList(selected, origIdx);
      var isCorr = isInList(correctIndices, origIdx);

      if (SIDE === "back" || locked) {{
        if (isCorr && (MODE === "single" || isSel)) {{
          btn.className += " is-correct";
        }} else if (isCorr && !isSel && MODE === "multiple") {{
          btn.className += selected.length > 0 ? " is-missed" : " is-correct";
        }} else if (isSel && !isCorr) {{
          btn.className += " is-wrong";
        }}
      }} else if (isSel) {{
        btn.className += " is-selected";
      }}

      var letter = document.createElement("span");
      letter.className = "as-mcq-letter" + (MODE === "multiple" ? " is-multi" : "");
      letter.textContent = String.fromCharCode(65 + d);

      var body = document.createElement("span");
      body.className = "as-mcq-option-body";
      body.innerHTML = options[origIdx];

      btn.appendChild(letter);
      btn.appendChild(body);

      if (SIDE === "back" || locked) {{
        var tag = document.createElement("span");
        tag.className = "as-mcq-tag";
        if (isCorr && (MODE === "single" || isSel)) tag.textContent = "✓";
        else if (isSel && !isCorr) tag.textContent = "✕";
        else if (isCorr && MODE === "multiple" && selected.length > 0) tag.textContent = "•";
        if (tag.textContent) btn.appendChild(tag);
      }}

      if (SIDE === "front" && !locked) {{
        (function(capturedOrig) {{
          btn.onclick = function() {{
            if (MODE === "single") {{
              selected = [capturedOrig];
              persistState(selected);
              render(true);
              if (typeof pycmd === "function") {{
                try {{ pycmd("ans"); }} catch (e) {{}}
              }} else if (typeof showAnswer === "function") {{
                try {{ showAnswer(); }} catch (e) {{}}
              }}
            }} else {{
              var pos = selected.indexOf(capturedOrig);
              if (pos === -1) selected.push(capturedOrig);
              else selected.splice(pos, 1);
              persistState(selected);
              render(false);
              if (confirmBtn) confirmBtn.disabled = selected.length === 0;
            }}
          }};
        }})(origIdx);
      }}

      listEl.appendChild(btn);
    }}
  }}

  if (SIDE === "front" && MODE === "multiple" && confirmBtn) {{
    confirmBtn.disabled = true;
    confirmBtn.onclick = function() {{
      if (selected.length === 0) return;
      persistState(selected);
      render(true);
      if (typeof pycmd === "function") {{
        try {{ pycmd("ans"); }} catch (e) {{}}
      }} else if (typeof showAnswer === "function") {{
        try {{ showAnswer(); }} catch (e) {{}}
      }}
    }};
  }}

  if (SIDE === "back" && storage) {{
    try {{ storage.removeItem(keySeed); }} catch (e) {{}}
  }}

  render(SIDE === "back");
}})();
</script>"""


def build_mcq_template_bundle(mode: McqMode) -> Dict[str, Any]:
    """Builds the canonical self-contained template dictionary for single or multiple choice."""
    is_multi = mode == "multiple"
    marker = MULTIPLE_CHOICE_MARKER if is_multi else SINGLE_CHOICE_MARKER
    badge_text = "Multi-Select · 多选" if is_multi else "Single Choice · 单选"
    confirm_html = (
        '<div class="as-mcq-actions"><button type="button" class="as-mcq-confirm">Confirm / 确认答案</button></div>'
        if is_multi
        else ""
    )

    qfmt = (
        f"<!-- {marker} -->\n"
        f'<div class="as-mcq-root" data-anki-studio-mcq="{mode}">\n'
        '  <div class="as-mcq-head">\n'
        f'    <span class="as-mcq-badge">{badge_text}</span>\n'
        "  </div>\n"
        '  <div class="as-mcq-question">{{Question}}</div>\n'
        '  <div class="as-mcq-raw-options as-mcq-raw-hidden">{{Options}}</div>\n'
        '  <div class="as-mcq-raw-answer as-mcq-raw-hidden">{{text:Answer}}</div>\n'
        '  <div class="as-mcq-options"></div>\n'
        f"  {confirm_html}\n"
        f"{_build_runtime_script(mode, 'front')}\n"
        "</div>"
    )

    afmt = (
        f"<!-- {marker} -->\n"
        f'<div class="as-mcq-root" data-anki-studio-mcq="{mode}">\n'
        '  <div class="as-mcq-head">\n'
        f'    <span class="as-mcq-badge">{badge_text}</span>\n'
        "  </div>\n"
        '  <div class="as-mcq-question">{{Question}}</div>\n'
        '  <div class="as-mcq-raw-options as-mcq-raw-hidden">{{Options}}</div>\n'
        '  <div class="as-mcq-raw-answer as-mcq-raw-hidden">{{text:Answer}}</div>\n'
        '  <div class="as-mcq-options"></div>\n'
        "{{#Explanation}}\n"
        '  <div class="as-mcq-exp">\n'
        '    <div class="as-mcq-exp-title">Explanation / 解析</div>\n'
        '    <div class="as-mcq-exp-body">{{Explanation}}</div>\n'
        "  </div>\n"
        "{{/Explanation}}\n"
        f"{_build_runtime_script(mode, 'back')}\n"
        "</div>"
    )

    return {
        "id": MULTIPLE_CHOICE_MODEL_ID if is_multi else SINGLE_CHOICE_MODEL_ID,
        "name": MULTIPLE_CHOICE_MODEL_NAME if is_multi else SINGLE_CHOICE_MODEL_NAME,
        "marker": marker,
        "fields": list(MCQ_FIELDS),
        "qfmt": qfmt,
        "afmt": afmt,
        "css": MCQ_SHARED_CSS,
    }


def _find_field_value(fields_dict: Dict[str, str], canonical_key: str) -> str:
    if not isinstance(fields_dict, dict):
        return ""
    aliases = _FIELD_ALIASES.get(canonical_key, (canonical_key,))
    lowered_map = {str(k).strip().lower(): str(v or "") for k, v in fields_dict.items()}
    for alias in aliases:
        if alias in fields_dict and str(fields_dict[alias] or "").strip():
            return str(fields_dict[alias] or "")
        low = alias.lower()
        if low in lowered_map and lowered_map[low].strip():
            return lowered_map[low]
    for alias in aliases:
        if alias in fields_dict:
            return str(fields_dict[alias] or "")
        low = alias.lower()
        if low in lowered_map:
            return lowered_map[low]
    return ""


def detect_canonical_mcq_mode(model: Optional[Dict[str, Any]]) -> Optional[McqMode]:
    """Detects whether a note type is one of Anki Studio's own canonical MCQ templates."""
    if not isinstance(model, dict):
        return None
    if int(model.get("type", 0) or 0) == 1:
        return None

    tmpls = model.get("tmpls") or []
    blob_parts: List[str] = []
    for tmpl in tmpls:
        if isinstance(tmpl, dict):
            blob_parts.append(str(tmpl.get("qfmt") or ""))
            blob_parts.append(str(tmpl.get("afmt") or ""))
    blob = "\n".join(blob_parts)

    if MULTIPLE_CHOICE_MARKER in blob or 'data-anki-studio-mcq="multiple"' in blob:
        return "multiple"
    if SINGLE_CHOICE_MARKER in blob or 'data-anki-studio-mcq="single"' in blob:
        return "single"

    try:
        mid = int(model.get("id") or 0)
    except (TypeError, ValueError):
        mid = 0
    if mid == MULTIPLE_CHOICE_MODEL_ID:
        return "multiple"
    if mid == SINGLE_CHOICE_MODEL_ID:
        return "single"

    name = str(model.get("name") or "").strip()
    if name == MULTIPLE_CHOICE_MODEL_NAME:
        return "multiple"
    if name == SINGLE_CHOICE_MODEL_NAME:
        return "single"
    return None


def detect_mcq_mode(model: Optional[Dict[str, Any]]) -> Optional[McqMode]:
    """Detects whether a note type dictionary is an Anki Studio or compatible MCQ model."""
    canonical = detect_canonical_mcq_mode(model)
    if canonical is not None:
        return canonical
    if not isinstance(model, dict) or int(model.get("type", 0) or 0) == 1:
        return None

    flds = [
        str(f.get("name") or "").strip().lower()
        for f in (model.get("flds") or [])
        if isinstance(f, dict) and str(f.get("name") or "").strip()
    ]
    fld_set = set(flds)
    if any("occlusion" in name for name in fld_set):
        return None

    has_q = any(a.lower() in fld_set for a in _FIELD_ALIASES["Question"])
    has_opts = any(a.lower() in fld_set for a in _FIELD_ALIASES["Options"])
    has_ans = any(a.lower() in fld_set for a in _FIELD_ALIASES["Answer"])
    if not (has_q and has_opts and has_ans):
        return None

    name_low = str(model.get("name") or "").strip().lower()
    if any(tok in name_low for tok in ("multiple", "multi", "多选", "多選", "不定项", "不定項")):
        return "multiple"
    return "single"


def _resolve_existing_mcq_model(models: Iterable[Dict[str, Any]], mode: McqMode) -> Optional[Dict[str, Any]]:
    """Finds an existing canonical Anki Studio MCQ model without hijacking third-party templates."""
    target_id = MULTIPLE_CHOICE_MODEL_ID if mode == "multiple" else SINGLE_CHOICE_MODEL_ID
    target_name = MULTIPLE_CHOICE_MODEL_NAME if mode == "multiple" else SINGLE_CHOICE_MODEL_NAME

    for m in models:
        if isinstance(m, dict):
            try:
                if int(m.get("id") or 0) == target_id:
                    return m
            except (TypeError, ValueError):
                pass
    for m in models:
        if isinstance(m, dict) and detect_canonical_mcq_mode(m) == mode and str(m.get("name") or "").strip() == target_name:
            return m
    for m in models:
        if isinstance(m, dict) and detect_canonical_mcq_mode(m) == mode:
            return m
    return None


def _pick_unique_model_name(existing_names: set[str], desired: str) -> str:
    if desired not in existing_names:
        return desired
    idx = 2
    while f"{desired} ({idx})" in existing_names:
        idx += 1
    return f"{desired} ({idx})"


def ensure_mcq_notetypes(
    col,
    modes: Sequence[McqMode] = ("single", "multiple"),
) -> List[Dict[str, Any]]:
    """Idempotently ensures Anki Studio Single Choice & Multiple Choice models exist via official col.models API."""
    if col is None or not hasattr(col, "models"):
        return []

    existing = list(col.models.all() or []) if hasattr(col.models, "all") else []
    existing_names = {
        str(m.get("name") or "").strip() for m in existing if isinstance(m, dict)
    }
    results: List[Dict[str, Any]] = []

    for mode in modes:
        normalized_mode: McqMode = "multiple" if mode == "multiple" else "single"
        found = _resolve_existing_mcq_model(existing, normalized_mode)
        if found is not None:
            results.append(found)
            continue

        spec = build_mcq_template_bundle(normalized_mode)
        target_name = _pick_unique_model_name(existing_names, spec["name"])
        model = col.models.new(target_name)
        model["type"] = 0
        # Anki's Rust backend (`add_notetype_legacy`) asserts `notetype["id"] == 0`
        # on creation and assigns the new NotetypeId itself; mutating `id` beforehand
        # triggers a fatal `pyo3_runtime.PanicException`.
        model["id"] = 0

        for fname in spec["fields"]:
            fld = col.models.new_field(fname)
            col.models.add_field(model, fld)

        tmpl = col.models.new_template("Card 1")
        tmpl["qfmt"] = spec["qfmt"]
        tmpl["afmt"] = spec["afmt"]
        col.models.add_template(model, tmpl)
        model["css"] = spec["css"]
        add_res = col.models.add(model)

        created_id = getattr(add_res, "id", None)
        if not created_id and isinstance(model, dict):
            created_id = model.get("id")

        saved = None
        if hasattr(col.models, "get") and created_id:
            try:
                saved = col.models.get(int(created_id))
            except Exception:
                saved = None
        if saved is None and hasattr(col.models, "by_name"):
            try:
                saved = col.models.by_name(target_name)
            except Exception:
                saved = None
        final_model = saved if isinstance(saved, dict) else model
        existing.append(final_model)
        existing_names.add(target_name)
        results.append(final_model)

    return results


def _strip_option_prefix(raw_item: str) -> str:
    return _OPTION_PREFIX_RE.sub("", str(raw_item or "").strip(), count=1).strip()


def split_mcq_options_raw(raw_html: str) -> List[str]:
    """Splits a raw Options field (newlines, <br>, block tags, or '||') into clean item HTML strings."""
    text = str(raw_html or "").strip()
    if not text:
        return []

    if "||" in text and "\n" not in text and "<br" not in text.lower():
        parts = [_strip_option_prefix(p) for p in text.split("||")]
        return [p for p in parts if plain_text_of(p) or "<img" in p.lower() or "<svg" in p.lower()]

    normalized = _BLOCK_SPLIT_RE.sub("\n", text)
    lines = [_strip_option_prefix(line) for line in normalized.splitlines()]
    items = [p for p in lines if plain_text_of(p) or "<img" in p.lower() or "<svg" in p.lower()]
    if len(items) <= 1 and "||" in text:
        parts = [_strip_option_prefix(p) for p in text.split("||")]
        items = [p for p in parts if plain_text_of(p) or "<img" in p.lower() or "<svg" in p.lower()]
    return items[:8]


def parse_mcq_answer_indices(raw_answer: str, option_count: int) -> List[int]:
    """Parses 'B', 'A, C', 'AC', '2||4||5', '245', 'Ａ、Ｃ', or 'Answer: B, D' into sorted 0-based indices."""
    if option_count <= 0:
        return []
    cleaned = _html.unescape(plain_text_of(str(raw_answer or ""))).strip()
    if not cleaned:
        return []
    cleaned = unicodedata.normalize("NFKC", cleaned).strip()
    cleaned = _ANSWER_PREFIX_RE.sub("", cleaned).strip()
    if not cleaned:
        return []

    out: List[int] = []
    seen = set()

    tokens = [
        tok.strip("()（）[]【】'\".,。:：")
        for tok in _ANSWER_TOKEN_SPLIT_RE.split(cleaned)
    ]
    tokens = [tok for tok in tokens if tok]

    # Pass 1: pure option-letter tokens (e.g. 'B', 'AC', 'A', 'C', 'D' — never swallows letters inside words like 'Answer')
    for tok in tokens:
        if re.fullmatch(r"[A-Ha-h]+", tok):
            for ch in tok:
                idx = ord(ch.upper()) - 65
                if 0 <= idx < option_count and idx not in seen:
                    seen.add(idx)
                    out.append(idx)

    # Pass 2: pure 1-based digit tokens (e.g. '2||4||5', '1 3', '245')
    if not out:
        for tok in tokens:
            if re.fullmatch(r"[1-8]+", tok):
                for ch in tok:
                    idx = int(ch) - 1
                    if 0 <= idx < option_count and idx not in seen:
                        seen.add(idx)
                        out.append(idx)

    # Pass 3: standalone bracketed/delimited option letters (e.g. '(A)(C)' or 'A. xxx')
    if not out:
        for ch in _ANSWER_STANDALONE_LETTER_RE.findall(cleaned):
            idx = ord(ch.upper()) - 65
            if 0 <= idx < option_count and idx not in seen:
                seen.add(idx)
                out.append(idx)

    # Pass 4: leading option marker (e.g. 'B. 劳务派遣服务') or standalone digits
    if not out:
        lead = _ANSWER_LEADING_OPT_RE.match(cleaned)
        if lead:
            sym = lead.group(1)
            idx = (int(sym) - 1) if sym.isdigit() else (ord(sym.upper()) - 65)
            if 0 <= idx < option_count and idx not in seen:
                seen.add(idx)
                out.append(idx)
    if not out:
        for ch in _ANSWER_DIGIT_RE.findall(cleaned):
            idx = int(ch) - 1
            if 0 <= idx < option_count and idx not in seen:
                seen.add(idx)
                out.append(idx)

    out.sort()
    return out


def is_anchored_last_option(plain_text: str) -> bool:
    txt = str(plain_text or "").strip()
    if not txt:
        return False
    return any(pat.search(txt) for pat in _ANCHORED_LAST_PATTERNS)


def parse_mcq_fields(
    fields_dict: Dict[str, str],
    mode: McqMode,
    media_dir: str = "",
    resolve_rich_fn: Optional[Callable[[str, str], Tuple[str, List[str]]]] = None,
) -> Optional[Dict[str, Any]]:
    """Parses and Track-A-sanitizes 4 MCQ fields into a structured frontend payload.

    Returns ``None`` if fewer than 2 options or zero valid answer indices are present so callers
    can gracefully fall back to ordinary card rendering.
    """
    q_raw = _find_field_value(fields_dict, "Question")
    opts_raw = _find_field_value(fields_dict, "Options")
    ans_raw = _find_field_value(fields_dict, "Answer")
    exp_raw = _find_field_value(fields_dict, "Explanation")

    raw_options = split_mcq_options_raw(opts_raw)
    if len(raw_options) < 2:
        return None

    correct_indices = parse_mcq_answer_indices(ans_raw, len(raw_options))
    if not correct_indices:
        return None

    def _clean_fragment(raw: str) -> str:
        if not raw or not raw.strip():
            return ""
        if resolve_rich_fn is not None:
            resolved_html, _ = resolve_rich_fn(raw, media_dir)
            return sanitize_card_fragment_html(resolved_html, reveal_hints=True)
        return sanitize_card_fragment_html(raw, reveal_hints=True)

    q_html = _clean_fragment(q_raw)
    if not plain_text_of(q_html) and "<img" not in q_html.lower() and "<svg" not in q_html.lower():
        return None

    options_out: List[Dict[str, Any]] = []
    for idx, opt_raw in enumerate(raw_options):
        opt_html = _clean_fragment(opt_raw)
        opt_plain = plain_text_of(opt_html)
        options_out.append(
            {
                "index": idx,
                "html": opt_html,
                "plain": opt_plain,
                "anchorLast": is_anchored_last_option(opt_plain),
            }
        )

    exp_html = _clean_fragment(exp_raw)
    if not plain_text_of(exp_html) and "<img" not in exp_html.lower() and "<svg" not in exp_html.lower():
        exp_html = ""

    # Preserve secondary user note field (`addnote`) when primary `notes`/`Explanation` is also filled.
    if isinstance(fields_dict, dict):
        addnote_raw = ""
        for k, v in fields_dict.items():
            if str(k).strip().lower() == "addnote" and str(v or "").strip():
                addnote_raw = str(v)
                break
        if addnote_raw and addnote_raw.strip() != exp_raw.strip():
            addnote_html = _clean_fragment(addnote_raw)
            if plain_text_of(addnote_html) or "<img" in addnote_html.lower() or "<svg" in addnote_html.lower():
                exp_html = f"{exp_html}<br><br>{addnote_html}" if exp_html else addnote_html

    normalized_mode: McqMode = "multiple" if mode == "multiple" else "single"
    # Auto-promote to multiple choice whenever:
    #   1. The card has 2+ correct answers (single-choice mode can never answer it correctly),
    #   2. A per-card Type / 题型 / QType field explicitly indicates multiple / indeterminate choice, or
    #   3. The question stem carries an explicit multiple-choice tag like 【多选】 / (多选题).
    if normalized_mode == "single":
        if len(correct_indices) > 1:
            normalized_mode = "multiple"
        else:
            type_raw = _find_field_value(fields_dict, "Type")
            type_plain = plain_text_of(type_raw).strip()
            has_qtype_multi = False
            if type_plain and _MULTI_TYPE_HINT_RE.search(type_plain):
                has_qtype_multi = True
            elif type_plain in ("0", "1") and isinstance(fields_dict, dict):
                has_qtype_multi = any(
                    str(k).strip().lower() == "qtype" and str(v or "").strip() == type_plain
                    for k, v in fields_dict.items()
                )
            if has_qtype_multi or _MULTI_STEM_TAG_RE.search(plain_text_of(q_html)):
                normalized_mode = "multiple"

    return {
        "mode": normalized_mode,
        "questionHtml": q_html,
        "options": options_out,
        "correctIndices": correct_indices,
        "explanationHtml": exp_html,
    }


def format_mcq_library_summary(
    fields_dict: Dict[str, str],
    mode: McqMode,
    media_dir: str = "",
    lang: str = "zh-CN",
    resolve_rich_fn: Optional[Callable[[str, str], Tuple[str, List[str]]]] = None,
) -> Optional[Dict[str, str]]:
    """Builds clean question/answer summaries for Library & Cmd+K cards without raw '||' dumps."""
    parsed = parse_mcq_fields(fields_dict, mode, media_dir=media_dir, resolve_rich_fn=resolve_rich_fn)
    if not parsed:
        return None

    is_zh = str(lang or "").startswith("zh")
    mode_tag = (
        ("多选" if parsed["mode"] == "multiple" else "单选")
        if lang == "zh-CN"
        else ("多選" if parsed["mode"] == "multiple" else "單選")
        if is_zh
        else ("Multi" if parsed["mode"] == "multiple" else "Single")
    )
    ans_labels = []
    for idx in parsed["correctIndices"]:
        opt = parsed["options"][idx]
        letter = chr(65 + idx)
        opt_summary = opt["plain"] or "[Image]"
        ans_labels.append(f"{letter}. {opt_summary}")

    ans_summary = " / ".join(ans_labels)
    ans_html = "".join(
        f'<div class="mb-1"><span class="inline-block px-1.5 py-0.5 rounded text-[11px] font-semibold bg-[var(--brand-soft)] text-[var(--brand-text)] me-1.5">{_html.escape(mode_tag)}</span>'
        f'<span class="font-medium text-[var(--status-success-text)]">{chr(65 + idx)}.</span> {parsed["options"][idx]["html"]}</div>'
        for idx in parsed["correctIndices"]
    )
    if parsed["explanationHtml"]:
        ans_html += f'<div class="mt-2 pt-2 border-t border-[var(--border-subtle)] text-[13px] opacity-90">{parsed["explanationHtml"]}</div>'

    q_plain = plain_text_of(parsed["questionHtml"])
    exp_plain = plain_text_of(parsed["explanationHtml"])
    back_plain = f"[{mode_tag}] {ans_summary}" + (f" · {exp_plain}" if exp_plain else "")

    return {
        "frontPlain": q_plain,
        "frontHtml": parsed["questionHtml"],
        "backPlain": back_plain,
        "backHtml": ans_html,
    }

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Anki Studio Card-Maker — Pure Python 3 Standard-Library .apkg Compiler
======================================================================
Compiles structured JSON (Single Choice, Multiple Choice, Basic, Reversed, Cloze,
plus optional local media images/audio) into a standard Anki `.apkg` archive using ONLY
Python 3's standard library (zero pip dependencies).

Canonic model IDs for `Anki Studio Single Choice` (1795790001) and
`Anki Studio Multiple Choice` (1795790002) match Anki Studio's built-in templates so
repeated `.apkg` imports merge cleanly into the user's existing note types without
creating `+` duplicate models.

Usage:
    python3 build_apkg.py cards.json -o output_deck.apkg
"""

from __future__ import annotations

import argparse
import hashlib
import html as _html
import json
import os
import re
import sqlite3
import sys
import tempfile
import time
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

SINGLE_CHOICE_MODEL_ID = 1795790001
MULTIPLE_CHOICE_MODEL_ID = 1795790002
BASIC_MODEL_ID = 1795790003
REVERSED_MODEL_ID = 1795790004
CLOZE_MODEL_ID = 1795790005

SINGLE_CHOICE_MODEL_NAME = "Anki Studio Single Choice"
MULTIPLE_CHOICE_MODEL_NAME = "Anki Studio Multiple Choice"

SINGLE_CHOICE_MARKER = "anki-studio-single-choice-v1"
MULTIPLE_CHOICE_MARKER = "anki-studio-multi-choice-v1"

MCQ_FIELDS: Tuple[str, ...] = ("Question", "Options", "Answer", "Explanation")

LATEX_PRE = (
    "\\documentclass[12pt]{article}\n"
    "\\special{papersize=3in,5in}\n"
    "\\usepackage[utf8]{inputenc}\n"
    "\\usepackage{amssymb,amsmath}\n"
    "\\pagestyle{empty}\n"
    "\\setlength{\\parindent}{0in}\n"
    "\\begin{document}\n"
)
LATEX_POST = "\\end{document}"

_BASE91_TABLE = (
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    "!#$%&()*+,-./:;<=>?@[]^_`{|}~"
)
_CLOZE_NUM_RE = re.compile(r"\{\{c(\d+)::", re.I)
_TAG_STRIP_RE = re.compile(r"<[^>]+>")
_OPT_PREFIX_RE = re.compile(
    r"^\s*(?:[\(（]\s*)?(?:[A-Fa-f]|[1-6])(?:\s*[\)）\.．、:：]\s*|\s+)"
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

STANDARD_CARD_CSS = """\
.card {
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 18px;
  line-height: 1.6;
  text-align: center;
  color: #1d1d1f;
  background-color: #ffffff;
}
.nightMode .card,
.card.nightMode {
  color: #f2f3f7;
  background-color: #16171d;
}
.cloze {
  font-weight: 700;
  color: #2563eb;
}
.nightMode .cloze {
  color: #60a5fa;
}
"""


def _build_mcq_runtime_script(mode: str, side: str) -> str:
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
    var out = [];
    var seen = {{}};
    var letters = txt.match(/[A-Fa-f]/g) || [];
    for (var i = 0; i < letters.length; i++) {{
      var idx = letters[i].toUpperCase().charCodeAt(0) - 65;
      if (idx >= 0 && idx < total && !seen[idx]) {{ seen[idx] = true; out.push(idx); }}
    }}
    if (out.length === 0) {{
      var nums = txt.match(/[1-6]/g) || [];
      for (var j = 0; j < nums.length; j++) {{
        var nidx = parseInt(nums[j], 10) - 1;
        if (nidx >= 0 && nidx < total && !seen[nidx]) {{ seen[nidx] = true; out.push(nidx); }}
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


def _make_field_def(name: str, ord_idx: int, model_id: int) -> Dict[str, Any]:
    return {
        "name": name,
        "ord": ord_idx,
        "sticky": False,
        "rtl": False,
        "font": "Arial",
        "size": 20,
        "description": "",
        "plainText": False,
        "collapsed": False,
        "excludeFromSearch": False,
        "id": int(model_id) * 10 + ord_idx + 1,
        "tag": None,
        "preventDeletion": False,
    }


def _make_tmpl_def(name: str, ord_idx: int, qfmt: str, afmt: str) -> Dict[str, Any]:
    return {
        "name": name,
        "ord": ord_idx,
        "qfmt": qfmt,
        "afmt": afmt,
        "bqfmt": "",
        "bafmt": "",
        "did": None,
        "bfont": "",
        "bsize": 0,
    }


def _build_mcq_model_dict(mode: str, now_sec: int, did: int) -> Dict[str, Any]:
    is_multi = mode == "multiple"
    mid = MULTIPLE_CHOICE_MODEL_ID if is_multi else SINGLE_CHOICE_MODEL_ID
    name = MULTIPLE_CHOICE_MODEL_NAME if is_multi else SINGLE_CHOICE_MODEL_NAME
    marker = MULTIPLE_CHOICE_MARKER if is_multi else SINGLE_CHOICE_MARKER
    badge = "Multi-Select · 多选" if is_multi else "Single Choice · 单选"
    confirm_html = (
        '<div class="as-mcq-actions"><button type="button" class="as-mcq-confirm">Confirm / 确认答案</button></div>'
        if is_multi
        else ""
    )
    qfmt = (
        f"<!-- {marker} -->\n"
        f'<div class="as-mcq-root" data-anki-studio-mcq="{mode}">\n'
        f'  <div class="as-mcq-head">\n    <span class="as-mcq-badge">{badge}</span>\n  </div>\n'
        '  <div class="as-mcq-question">{{Question}}</div>\n'
        '  <div class="as-mcq-raw-options as-mcq-raw-hidden">{{Options}}</div>\n'
        '  <div class="as-mcq-raw-answer as-mcq-raw-hidden">{{text:Answer}}</div>\n'
        '  <div class="as-mcq-options"></div>\n'
        f"  {confirm_html}\n"
        f"{_build_mcq_runtime_script(mode, 'front')}\n"
        "</div>"
    )
    afmt = (
        f"<!-- {marker} -->\n"
        f'<div class="as-mcq-root" data-anki-studio-mcq="{mode}">\n'
        f'  <div class="as-mcq-head">\n    <span class="as-mcq-badge">{badge}</span>\n  </div>\n'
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
        f"{_build_mcq_runtime_script(mode, 'back')}\n"
        "</div>"
    )
    return {
        "id": mid,
        "name": name,
        "type": 0,
        "mod": now_sec,
        "usn": -1,
        "sortf": 0,
        "did": did,
        "tmpls": [_make_tmpl_def("Card 1", 0, qfmt, afmt)],
        "flds": [_make_field_def(fn, idx, mid) for idx, fn in enumerate(MCQ_FIELDS)],
        "css": MCQ_SHARED_CSS,
        "latexPre": LATEX_PRE,
        "latexPost": LATEX_POST,
        "latexsvg": False,
        "req": [[0, "any", [0]]],
        "tags": [],
        "vers": [],
    }


def _build_basic_model_dict(now_sec: int, did: int, reversed_too: bool = False) -> Dict[str, Any]:
    mid = REVERSED_MODEL_ID if reversed_too else BASIC_MODEL_ID
    name = "Anki Studio Basic (Reversed)" if reversed_too else "Anki Studio Basic"
    tmpls = [_make_tmpl_def("Card 1", 0, "{{Front}}", '{{FrontSide}}\n\n<hr id="answer">\n\n{{Back}}')]
    req = [[0, "any", [0]]]
    if reversed_too:
        tmpls.append(
            _make_tmpl_def("Card 2", 1, "{{Back}}", '{{FrontSide}}\n\n<hr id="answer">\n\n{{Front}}')
        )
        req.append([1, "any", [1]])
    return {
        "id": mid,
        "name": name,
        "type": 0,
        "mod": now_sec,
        "usn": -1,
        "sortf": 0,
        "did": did,
        "tmpls": tmpls,
        "flds": [_make_field_def("Front", 0, mid), _make_field_def("Back", 1, mid)],
        "css": STANDARD_CARD_CSS,
        "latexPre": LATEX_PRE,
        "latexPost": LATEX_POST,
        "latexsvg": False,
        "req": req,
        "tags": [],
        "vers": [],
    }


def _build_cloze_model_dict(now_sec: int, did: int) -> Dict[str, Any]:
    return {
        "id": CLOZE_MODEL_ID,
        "name": "Anki Studio Cloze",
        "type": 1,
        "mod": now_sec,
        "usn": -1,
        "sortf": 0,
        "did": did,
        "tmpls": [
            _make_tmpl_def(
                "Cloze",
                0,
                "{{cloze:Text}}",
                "{{cloze:Text}}<br>\n{{Back Extra}}",
            )
        ],
        "flds": [_make_field_def("Text", 0, CLOZE_MODEL_ID), _make_field_def("Back Extra", 1, CLOZE_MODEL_ID)],
        "css": STANDARD_CARD_CSS,
        "latexPre": LATEX_PRE,
        "latexPost": LATEX_POST,
        "latexsvg": False,
        "req": [[0, "any", [0]]],
        "tags": [],
        "vers": [],
    }


def _field_checksum(text: str) -> int:
    plain = _html.unescape(_TAG_STRIP_RE.sub("", str(text or "")))
    digest = hashlib.sha1(plain.encode("utf-8")).hexdigest()
    return int(digest[:8], 16)


def _deterministic_guid(seed: str) -> str:
    digest = hashlib.sha256(seed.encode("utf-8")).digest()
    val = int.from_bytes(digest[:8], "big")
    out: List[str] = []
    base = len(_BASE91_TABLE)
    while len(out) < 10:
        out.append(_BASE91_TABLE[val % base])
        val //= base
    return "".join(out)


def _deck_id_for_name(name: str) -> int:
    if name == "Default":
        return 1
    digest = hashlib.sha1(name.encode("utf-8")).hexdigest()
    return 1_000_000 + (int(digest[:10], 16) % 8_999_999_000)


def _normalize_options_field(options_raw: Any) -> str:
    if isinstance(options_raw, list):
        clean = [_OPT_PREFIX_RE.sub("", str(x or "").strip(), count=1).strip() for x in options_raw]
        clean = [x for x in clean if x]
        return "<br>".join(clean)
    return str(options_raw or "").strip()


def _normalize_answer_field(answer_raw: Any) -> str:
    if isinstance(answer_raw, list):
        return ",".join(str(x or "").strip().upper() for x in answer_raw if str(x or "").strip())
    return str(answer_raw or "").strip()


def _normalize_tags(tags_raw: Any) -> str:
    if isinstance(tags_raw, str):
        parts = [t.strip().replace(" ", "_") for t in tags_raw.split() if t.strip()]
    elif isinstance(tags_raw, Sequence):
        parts = [str(t).strip().replace(" ", "_") for t in tags_raw if str(t).strip()]
    else:
        parts = []
    return f" {' '.join(parts)} " if parts else ""


def build_apkg(spec: Dict[str, Any], output_path: Path, base_dir: Optional[Path] = None) -> Dict[str, Any]:
    """Compiles a deck JSON dict into a valid Anki `.apkg` archive."""
    cards_raw = spec.get("cards")
    if not isinstance(cards_raw, list) or not cards_raw:
        raise ValueError("Input JSON must contain a non-empty 'cards' array.")

    default_deck = str(spec.get("deck") or "Anki Studio Deck").strip() or "Anki Studio Deck"
    now_sec = int(time.time())
    now_ms = int(now_sec * 1000)

    decks_map: Dict[str, Dict[str, Any]] = {
        "1": {
            "id": 1,
            "name": "Default",
            "mod": now_sec,
            "usn": -1,
            "lrnToday": [0, 0],
            "revToday": [0, 0],
            "newToday": [0, 0],
            "timeToday": [0, 0],
            "collapsed": False,
            "browserCollapsed": False,
            "desc": "",
            "dyn": 0,
            "conf": 1,
            "extendNew": 0,
            "extendRev": 0,
        }
    }

    def ensure_deck(deck_name: str) -> int:
        clean = str(deck_name or "").strip() or default_deck
        parts = [p.strip() for p in clean.split("::") if p.strip()]
        if not parts:
            return 1
        cur_name = ""
        did = 1
        for part in parts:
            cur_name = f"{cur_name}::{part}" if cur_name else part
            did = _deck_id_for_name(cur_name)
            if str(did) not in decks_map:
                decks_map[str(did)] = {
                    "id": did,
                    "name": cur_name,
                    "mod": now_sec,
                    "usn": -1,
                    "lrnToday": [0, 0],
                    "revToday": [0, 0],
                    "newToday": [0, 0],
                    "timeToday": [0, 0],
                    "collapsed": False,
                    "browserCollapsed": False,
                    "desc": "",
                    "dyn": 0,
                    "conf": 1,
                    "extendNew": 0,
                    "extendRev": 0,
                }
        return did

    default_did = ensure_deck(default_deck)
    models_map: Dict[str, Dict[str, Any]] = {}
    notes_rows: List[Tuple[int, str, int, int, int, str, str, str, int, int, str]] = []
    cards_rows: List[Tuple[int, int, int, int, int, int, int, int, int, int, int, int, int, int, int, int, int, str]] = []

    next_nid = now_ms
    next_cid = now_ms + 1

    for idx, item in enumerate(cards_raw):
        if not isinstance(item, dict):
            raise ValueError(f"cards[{idx}] must be an object.")
        ctype = str(item.get("type") or "single_choice").strip().lower().replace("-", "_")
        card_did = ensure_deck(str(item.get("deck") or default_deck))
        tags_str = _normalize_tags(item.get("tags"))

        if ctype in ("single_choice", "single", "mcq_single"):
            mid = SINGLE_CHOICE_MODEL_ID
            if str(mid) not in models_map:
                models_map[str(mid)] = _build_mcq_model_dict("single", now_sec, default_did)
            q_val = str(item.get("question") or item.get("Question") or "").strip()
            o_val = _normalize_options_field(item.get("options") if "options" in item else item.get("Options"))
            a_val = _normalize_answer_field(item.get("answer") if "answer" in item else item.get("Answer"))
            e_val = str(item.get("explanation") if "explanation" in item else (item.get("Explanation") or "")).strip()
            if not q_val or not o_val or not a_val:
                raise ValueError(f"cards[{idx}] single_choice requires question, options, and answer.")
            flds_list = [q_val, o_val, a_val, e_val]
            card_ords = [0]
        elif ctype in ("multiple_choice", "multi_choice", "multiple", "multi", "mcq_multiple"):
            mid = MULTIPLE_CHOICE_MODEL_ID
            if str(mid) not in models_map:
                models_map[str(mid)] = _build_mcq_model_dict("multiple", now_sec, default_did)
            q_val = str(item.get("question") or item.get("Question") or "").strip()
            o_val = _normalize_options_field(item.get("options") if "options" in item else item.get("Options"))
            a_val = _normalize_answer_field(item.get("answer") if "answer" in item else item.get("Answer"))
            e_val = str(item.get("explanation") if "explanation" in item else (item.get("Explanation") or "")).strip()
            if not q_val or not o_val or not a_val:
                raise ValueError(f"cards[{idx}] multiple_choice requires question, options, and answer.")
            flds_list = [q_val, o_val, a_val, e_val]
            card_ords = [0]
        elif ctype == "cloze":
            mid = CLOZE_MODEL_ID
            if str(mid) not in models_map:
                models_map[str(mid)] = _build_cloze_model_dict(now_sec, default_did)
            txt = str(item.get("text") or item.get("Text") or item.get("question") or "").strip()
            extra = str(item.get("extra") or item.get("Back Extra") or item.get("explanation") or "").strip()
            if not txt:
                raise ValueError(f"cards[{idx}] cloze requires text.")
            ordinals = sorted({max(1, int(n)) for n in _CLOZE_NUM_RE.findall(txt)})
            if not ordinals:
                ordinals = [1]
            flds_list = [txt, extra]
            card_ords = [o - 1 for o in ordinals]
        elif ctype in ("reversed", "basic_reversed"):
            mid = REVERSED_MODEL_ID
            if str(mid) not in models_map:
                models_map[str(mid)] = _build_basic_model_dict(now_sec, default_did, reversed_too=True)
            front = str(item.get("front") or item.get("Front") or item.get("question") or "").strip()
            back = str(item.get("back") or item.get("Back") or item.get("answer") or "").strip()
            if not front or not back:
                raise ValueError(f"cards[{idx}] reversed requires front and back.")
            flds_list = [front, back]
            card_ords = [0, 1]
        elif ctype == "basic":
            mid = BASIC_MODEL_ID
            if str(mid) not in models_map:
                models_map[str(mid)] = _build_basic_model_dict(now_sec, default_did, reversed_too=False)
            front = str(item.get("front") or item.get("Front") or item.get("question") or "").strip()
            back = str(item.get("back") or item.get("Back") or item.get("answer") or "").strip()
            if not front or not back:
                raise ValueError(f"cards[{idx}] basic requires front and back.")
            flds_list = [front, back]
            card_ords = [0]
        else:
            raise ValueError(f"cards[{idx}] has unsupported type '{ctype}'.")

        nid = next_nid
        next_nid += 1
        flds_joined = "\x1f".join(flds_list)
        sfld_plain = _html.unescape(_TAG_STRIP_RE.sub("", flds_list[0])).strip()
        guid = _deterministic_guid(f"{default_deck}|{mid}|{idx}|{flds_list[0]}")
        csum = _field_checksum(flds_list[0])
        notes_rows.append((nid, guid, mid, now_sec, -1, tags_str, flds_joined, sfld_plain, csum, 0, ""))

        for c_ord in card_ords:
            cid = next_cid
            next_cid += 1
            cards_rows.append((cid, nid, card_did, c_ord, now_sec, -1, 0, 0, idx + 1, 0, 0, 0, 0, 0, 0, 0, 0, ""))

    dconf_map = {
        "1": {
            "id": 1,
            "mod": now_sec,
            "name": "Default",
            "usn": 0,
            "maxTaken": 60,
            "autoplay": True,
            "timer": 0,
            "replayq": True,
            "new": {"bury": True, "delays": [1.0, 10.0], "initialFactor": 2500, "ints": [1, 4, 0], "order": 1, "perDay": 20},
            "rev": {"bury": True, "ease4": 1.3, "ivlFct": 1.0, "maxIvl": 36500, "perDay": 200, "hardFactor": 1.2},
            "lapse": {"delays": [10.0], "leechAction": 1, "leechFails": 8, "minInt": 1, "mult": 0.0},
        }
    }
    conf_map = {
        "nextPos": len(cards_rows) + 1,
        "estTimes": True,
        "activeDecks": [default_did],
        "sortType": "noteFld",
        "timeLim": 0,
        "sortBackwards": False,
        "addToCur": True,
        "curDeck": default_did,
        "newBury": True,
        "newSpread": 0,
        "dueCounts": True,
        "curModel": str(next(iter(models_map))),
        "collapseTime": 1200,
    }

    media_manifest: Dict[str, str] = {}
    media_files_to_zip: List[Tuple[str, Path]] = []
    media_raw = spec.get("media")
    if isinstance(media_raw, dict):
        for m_idx, (archive_name, src_path_raw) in enumerate(media_raw.items()):
            safe_name = Path(str(archive_name)).name
            src_p = Path(str(src_path_raw))
            if not src_p.is_absolute() and base_dir is not None:
                src_p = (base_dir / src_p).resolve()
            if not safe_name or not src_p.is_file():
                raise ValueError(f"Media file not found for '{archive_name}': {src_p}")
            key = str(m_idx)
            media_manifest[key] = safe_name
            media_files_to_zip.append((key, src_p))

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "collection.anki2"
        conn = sqlite3.connect(str(db_path))
        try:
            conn.executescript(
                """
                CREATE TABLE col (
                    id integer primary key,
                    crt integer not null,
                    mod integer not null,
                    scm integer not null,
                    ver integer not null,
                    dty integer not null,
                    usn integer not null,
                    ls integer not null,
                    conf text not null,
                    models text not null,
                    decks text not null,
                    dconf text not null,
                    tags text not null
                );
                CREATE TABLE notes (
                    id integer primary key,
                    guid text not null,
                    mid integer not null,
                    mod integer not null,
                    usn integer not null,
                    tags text not null,
                    flds text not null,
                    sfld integer not null,
                    csum integer not null,
                    flags integer not null,
                    data text not null
                );
                CREATE TABLE cards (
                    id integer primary key,
                    nid integer not null,
                    did integer not null,
                    ord integer not null,
                    mod integer not null,
                    usn integer not null,
                    type integer not null,
                    queue integer not null,
                    due integer not null,
                    ivl integer not null,
                    factor integer not null,
                    reps integer not null,
                    lapses integer not null,
                    left integer not null,
                    odue integer not null,
                    odid integer not null,
                    flags integer not null,
                    data text not null
                );
                CREATE TABLE revlog (
                    id integer primary key,
                    cid integer not null,
                    usn integer not null,
                    ease integer not null,
                    ivl integer not null,
                    lastIvl integer not null,
                    factor integer not null,
                    time integer not null,
                    type integer not null
                );
                CREATE TABLE graves (
                    usn integer not null,
                    oid integer not null,
                    type integer not null
                );
                CREATE INDEX ix_notes_usn on notes (usn);
                CREATE INDEX ix_cards_usn on cards (usn);
                CREATE INDEX ix_revlog_usn on revlog (usn);
                CREATE INDEX ix_cards_nid on cards (nid);
                CREATE INDEX ix_cards_did on cards (did, queue, due);
                CREATE INDEX ix_notes_csum on notes (csum);
                """
            )
            conn.execute(
                "INSERT INTO col VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    1,
                    now_sec,
                    now_ms,
                    now_ms,
                    11,
                    0,
                    0,
                    0,
                    json.dumps(conf_map, ensure_ascii=False),
                    json.dumps(models_map, ensure_ascii=False),
                    json.dumps(decks_map, ensure_ascii=False),
                    json.dumps(dconf_map, ensure_ascii=False),
                    "{}",
                ),
            )
            conn.executemany("INSERT INTO notes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", notes_rows)
            conn.executemany("INSERT INTO cards VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", cards_rows)
            conn.commit()
        finally:
            conn.close()

        with zipfile.ZipFile(output_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.write(db_path, "collection.anki2")
            zf.writestr("media", json.dumps(media_manifest, ensure_ascii=False))
            for media_key, src_file in media_files_to_zip:
                zf.write(src_file, media_key)

    return {
        "output": str(output_path),
        "notesCount": len(notes_rows),
        "cardsCount": len(cards_rows),
        "modelsCount": len(models_map),
        "decksCount": len([k for k in decks_map if k != "1"]) or 1,
    }


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Compile Anki Studio JSON deck spec into an .apkg archive.")
    parser.add_argument("input_json", help="Path to JSON specification file.")
    parser.add_argument("-o", "--output", required=True, help="Destination .apkg file path.")
    args = parser.parse_args(argv)

    in_path = Path(args.input_json).expanduser().resolve()
    out_path = Path(args.output).expanduser().resolve()
    spec = json.loads(in_path.read_text(encoding="utf-8"))
    summary = build_apkg(spec, out_path, base_dir=in_path.parent)
    print(json.dumps(summary, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

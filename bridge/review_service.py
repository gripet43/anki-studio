# -*- coding: utf-8 -*-
"""
Anki Studio — Review & FSRS Scheduling Service
Handles review queue retrieval (strictly due & new cards by default to protect FSRS!),
rich HTML & media path resolution (`collection.media`), `[sound:xxx.mp3]` audio extraction & playback,
Cloze (`{{c1::...}}`) rendering, FSRS 4-level interval predictions, binary/quaternary card grading,
and instant undo.
"""

from __future__ import annotations

import base64
from collections import OrderedDict
import html
from html.parser import HTMLParser
import mimetypes
import os
import re
import time
import urllib.parse
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from .day_rollover import refresh_scheduler_if_needed
from .media_utils import (
    CLOZE_RE,
    METADATA_FIELD_LOWER,
    NativeRender,
    SandboxRender,
    _av_filenames,
    _resolve_media_subpath,
    compare_typed_answer_html,
    convert_furigana_to_ruby,
    encrypted_card_placeholder,
    extract_av_tokens,
    extract_native_io_extra_html,
    find_sandbox_preload_scripts,
    get_media_dir,
    get_media_http_base_url,
    has_model_css_script,
    is_custom_styled_cloze_model,
    iter_cloze_spans,
    looks_like_opaque_ciphertext,
    model_has_script_code,
    plain_text_of,
    read_sandbox_font_base64,
    render_cloze_html,
    render_native_card_sides,
    render_native_image_occlusion,
    render_sandbox_card_sides,
    resolve_front_field_name,
    resolve_media_for_sandbox,
    resolve_media_img_src_for_webview,
    resolve_replace_front_on_flip,
    resolve_type_answer_tags,
    restore_rendered_io_rects,
    sanitize_card_fragment_html,
    sanitize_rendered_card_html,
    split_card_side_audio,
    split_native_cloze_answer,
    strip_front_side_from_answer,
    style_native_cloze_spans,
    wrap_card_with_styles,
)
from .mcq_notetype import detect_mcq_mode, parse_mcq_fields

_DYNAMIC_SCRIPT_LOADER_RE = re.compile(
    r"""createElement\s*\(\s*['"]script['"]\s*\)""",
    flags=re.I,
)


SOUND_TAG_RE = re.compile(r"\[sound:([^\]]+)\]")
CLOZE_RE = re.compile(r"\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}")
CLOZE_START_CANDIDATE_RE = re.compile(r"\{\{[\s\u200b\u200c\u200d\ufeff\u2060\u00ad]*c\d*", flags=re.I)
INVISIBLE_CHAR_NAMES: Dict[str, str] = {
    "\u200b": "U+200B ZERO WIDTH SPACE",
    "\u200c": "U+200C ZERO WIDTH NON-JOINER",
    "\u200d": "U+200D ZERO WIDTH JOINER",
    "\ufeff": "U+FEFF ZERO WIDTH NO-BREAK SPACE",
    "\u2060": "U+2060 WORD JOINER",
    "\u00ad": "U+00AD SOFT HYPHEN",
    "\u180e": "U+180E MONGOLIAN VOWEL SEPARATOR",
}
IO_RECT_SPAN_RE = re.compile(
    r'<span\b([^>]*?\bclass\s*=\s*["\'][^"\']*\banki-io-rect\b[^"\']*["\'][^>]*)>\s*\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}\s*</span>',
    flags=re.I,
)
STYLE_ATTR_RE = re.compile(r'\bstyle\s*=\s*(["\'])(.*?)\1', flags=re.I)

_KATEX_WOFF2_FONT_SPECS: List[Tuple[str, str, str, str]] = [
    ("KaTeX_AMS-Regular.woff2", "KaTeX_AMS", "normal", "400"),
    ("KaTeX_Caligraphic-Bold.woff2", "KaTeX_Caligraphic", "normal", "700"),
    ("KaTeX_Caligraphic-Regular.woff2", "KaTeX_Caligraphic", "normal", "400"),
    ("KaTeX_Fraktur-Bold.woff2", "KaTeX_Fraktur", "normal", "700"),
    ("KaTeX_Fraktur-Regular.woff2", "KaTeX_Fraktur", "normal", "400"),
    ("KaTeX_Main-Bold.woff2", "KaTeX_Main", "normal", "700"),
    ("KaTeX_Main-BoldItalic.woff2", "KaTeX_Main", "italic", "700"),
    ("KaTeX_Main-Italic.woff2", "KaTeX_Main", "italic", "400"),
    ("KaTeX_Main-Regular.woff2", "KaTeX_Main", "normal", "400"),
    ("KaTeX_Math-BoldItalic.woff2", "KaTeX_Math", "italic", "700"),
    ("KaTeX_Math-Italic.woff2", "KaTeX_Math", "italic", "400"),
    ("KaTeX_SansSerif-Bold.woff2", '"KaTeX_SansSerif"', "normal", "700"),
    ("KaTeX_SansSerif-Italic.woff2", '"KaTeX_SansSerif"', "italic", "400"),
    ("KaTeX_SansSerif-Regular.woff2", '"KaTeX_SansSerif"', "normal", "400"),
    ("KaTeX_Script-Regular.woff2", "KaTeX_Script", "normal", "400"),
    ("KaTeX_Size1-Regular.woff2", "KaTeX_Size1", "normal", "400"),
    ("KaTeX_Size2-Regular.woff2", "KaTeX_Size2", "normal", "400"),
    ("KaTeX_Size3-Regular.woff2", "KaTeX_Size3", "normal", "400"),
    ("KaTeX_Size4-Regular.woff2", "KaTeX_Size4", "normal", "400"),
    ("KaTeX_Typewriter-Regular.woff2", "KaTeX_Typewriter", "normal", "400"),
]
_KATEX_FONT_CSS_CACHE: Dict[str, Tuple[str, int]] = {}


class ReviewService:
    """Service managing active review sessions, rich HTML/media/audio, FSRS predictions, and undo stack."""

    def __init__(
        self,
        col_getter,
        mw_getter=None,
        lang_getter: Optional[Callable[[], str]] = None,
        search_service=None,
    ):
        self._get_col = col_getter
        self._get_mw = mw_getter or (lambda: None)
        self._get_lang = lang_getter or (lambda: "zh-CN")
        self.search_service = search_service
        self._processed_answers: "OrderedDict[Tuple[int, str], Dict[str, Any]]" = OrderedDict()

    @property
    def col(self):
        return self._get_col()

    @property
    def mw(self):
        return self._get_mw()

    def start_review_session(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Selects a deck (if deckId provided) and returns the current due queue & first card."""
        data = data or {}
        col = self.col
        if col is None:
            return {"cards": [], "totalDue": 0, "isPreviewOnly": False}
        self._last_serialize_error = ""
        refresh_scheduler_if_needed(col)

        deck_id = data.get("deckId")
        if deck_id and str(deck_id).isdigit():
            try:
                col.decks.select(int(deck_id))
            except Exception:
                pass

        return self.get_review_queue(data)

    FIRST_PAINT_PAYLOAD_BUDGET_BYTES = 1_000_000

    @staticmethod
    def _estimate_card_payload_bytes(card_payload: Dict[str, Any]) -> int:
        """Fast byte estimate for serialized review card to enforce first-paint IPC budget."""
        total = 512
        for k in (
            "frontHtml",
            "frontAnswerHtml",
            "backHtml",
            "sandboxFrontHtml",
            "sandboxBackHtml",
            "sandboxCss",
            "sandboxHeadHtml",
        ):
            v = card_payload.get(k)
            if isinstance(v, str):
                total += len(v.encode("utf-8", errors="ignore"))
        fields = card_payload.get("fields")
        if isinstance(fields, dict):
            for fv in fields.values():
                if isinstance(fv, str):
                    total += len(fv.encode("utf-8", errors="ignore"))
        return total

    def _serialize_cids_batch(
        self,
        col,
        selected_cids: List[int],
        lang: str,
        is_preview_only: bool,
        initial_batch_size: Optional[int] = None,
    ) -> Tuple[List[Dict[str, Any]], List[str]]:
        """Serializes either the full queue or an initial first-paint slice + remaining IDs."""
        use_budget = bool(
            initial_batch_size is not None
            and initial_batch_size > 0
        )
        if use_budget and initial_batch_size < len(selected_cids):
            first_cids = selected_cids[:initial_batch_size]
            remaining_cids = [str(int(c)) for c in selected_cids[initial_batch_size:]]
        else:
            first_cids = selected_cids
            remaining_cids = []

        prev_cache = getattr(self, "_active_batch_cache", None)
        self._active_batch_cache = {}
        cards_out: List[Dict[str, Any]] = []
        deferred_cids: List[str] = []
        cum_bytes = 0
        try:
            for idx, cid in enumerate(first_cids):
                c = self._serialize_review_card(col, cid, lang, is_preview_only)
                if c is None:
                    continue
                card_bytes = self._estimate_card_payload_bytes(c) if use_budget else 0
                if (
                    use_budget
                    and len(cards_out) >= 1
                    and (cum_bytes + card_bytes) > self.FIRST_PAINT_PAYLOAD_BUDGET_BYTES
                ):
                    deferred_cids = [str(int(rem)) for rem in first_cids[idx:]]
                    break
                cards_out.append(c)
                cum_bytes += card_bytes
        finally:
            self._active_batch_cache = prev_cache
        if deferred_cids:
            remaining_cids = deferred_cids + remaining_cids
        return cards_out, remaining_cids

    def get_review_queue(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """
        Fetches due/new cards for the target deck or collection, with FSRS predictions.
        Bug #3 Fix: `includePreviewWhenEmpty` defaults to `False` so we NEVER pull future
        undue cards into a real FSRS grading session!
        """
        data = data or {}
        col = self.col
        lang = data.get("language") or self._get_lang()
        if col is None:
            return {"cards": [], "totalDue": 0, "isPreviewOnly": False}
        self._last_serialize_error = ""
        refresh_scheduler_if_needed(col)

        deck_id = data.get("deckId")
        limit = max(1, min(500, int(data.get("limit") or 100)))
        raw_initial = data.get("initialBatchSize")
        initial_batch_size: Optional[int] = None
        if raw_initial not in (None, "", 0):
            try:
                parsed_initial = int(raw_initial)
                if parsed_initial > 0:
                    initial_batch_size = max(1, min(limit, parsed_initial))
            except Exception:
                initial_batch_size = None
        include_preview = bool(data.get("includePreviewWhenEmpty", False))
        explicit_cids = data.get("cardIds")
        only_intraday_learning = bool(data.get("onlyIntradayLearning", False))
        explicit_preview = bool(data.get("isPreviewOnly", False))
        raw_excludes = data.get("excludeCardIds") or []
        exclude_set = {
            int(str(c).strip())
            for c in raw_excludes
            if str(c or "").strip().isdigit()
        }

        if isinstance(explicit_cids, list) and len(explicit_cids) > 0:
            deduped_cids: List[int] = []
            seen_explicit = set()
            for raw_cid in explicit_cids:
                s_cid = str(raw_cid or "").strip()
                if s_cid.isdigit():
                    cid_int = int(s_cid)
                    if cid_int not in seen_explicit:
                        seen_explicit.add(cid_int)
                        deduped_cids.append(cid_int)

            if only_intraday_learning:
                today_sched = (
                    int(getattr(col.sched, "today", 0) or 0)
                    if hasattr(col, "sched")
                    else 0
                )
                learning_entries: List[Tuple[int, int, int]] = []
                for idx, cid_int in enumerate(deduped_cids):
                    try:
                        c_obj = col.get_card(cid_int)
                    except Exception:
                        c_obj = None
                    if c_obj is None:
                        continue
                    c_queue = int(getattr(c_obj, "queue", 0) or 0)
                    c_due = int(getattr(c_obj, "due", 0) or 0)
                    # queue == 1: intraday learning / relearning (unix ts)
                    # queue == 3: day-learning (only include if due today)
                    if c_queue == 1 or (c_queue == 3 and c_due <= today_sched):
                        learning_entries.append((c_due, idx, cid_int))
                learning_entries.sort(key=lambda item: (item[0], item[1]))
                selected_cids = [item[2] for item in learning_entries[:limit]]
            else:
                selected_cids = deduped_cids[:limit]

            cards_out, remaining_cids = self._serialize_cids_batch(
                col,
                selected_cids,
                lang,
                explicit_preview,
                initial_batch_size=initial_batch_size,
            )
            res_explicit: Dict[str, Any] = {
                "deckId": str(deck_id) if deck_id else "all",
                "totalDue": len(selected_cids) if remaining_cids else len(cards_out),
                "isPreviewOnly": explicit_preview,
                "cards": cards_out,
            }
            if remaining_cids:
                res_explicit["remainingCardIds"] = remaining_cids
            if selected_cids and not cards_out:
                res_explicit["error"] = (
                    getattr(self, "_last_serialize_error", "")
                    or "Failed to serialize review cards"
                )
            return res_explicit

        # Anki 原生 v3 调度器才是「下一张卡是哪张」的唯一真实源：它决定 gather /
        # sort order、每日新卡与复习上限、相邻卡埋没与筛选牌组顺序。过去这里用
        # find_cards() 自己拼队列，顺序是 card id 升序——同一个「蓝宝书」牌组下，
        # Studio 会先打开 Card 01（文法卡，正面 3 条例句），而原生先打开 Card 02
        #（例文卡，正面 1 条例句）。用户看到的就是「同一张卡，我们的正面多出例句」。
        native_fetch_limit = limit + len(exclude_set) if exclude_set else limit
        native_cids = self._native_queued_cids(col, deck_id, native_fetch_limit)
        if native_cids is not None and exclude_set:
            native_cids = [c for c in native_cids if c not in exclude_set][:limit]
        if native_cids is not None and (native_cids or not include_preview):
            native_cards, remaining_cids = self._serialize_cids_batch(
                col,
                native_cids,
                lang,
                False,
                initial_batch_size=initial_batch_size,
            )
            res_native: Dict[str, Any] = {
                "deckId": str(deck_id) if deck_id else "all",
                "totalDue": len(native_cids),
                "isPreviewOnly": False,
                "cards": native_cards,
            }
            if remaining_cids:
                res_native["remainingCardIds"] = remaining_cids
            if native_cids and not native_cards:
                res_native["error"] = (
                    getattr(self, "_last_serialize_error", "")
                    or "Failed to serialize review cards"
                )
            return res_native

        deck_clause = ""
        target_is_filtered = False
        if deck_id and str(deck_id).isdigit():
            target_did = int(deck_id)
            target_is_filtered = self._is_filtered_deck(col, target_did)
            deck_obj = col.decks.get(target_did, default=False)
            if deck_obj:
                escaped_name = deck_obj["name"].replace('"', '\\"')
                deck_clause = f'deck:"{escaped_name}" '

        due_cids = list(col.find_cards(f"{deck_clause}(is:due OR is:learn) -is:suspended -is:buried"))
        new_cids = list(col.find_cards(f"{deck_clause}is:new -is:suspended -is:buried"))
        combined_cids = []
        seen = set()
        for cid in due_cids + new_cids:
            if cid not in seen and cid not in exclude_set:
                seen.add(cid)
                combined_cids.append(cid)
        if not target_is_filtered and combined_cids:
            if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
                try:
                    normal_set = set()
                    for start in range(0, len(combined_cids), 500):
                        chunk = [int(c) for c in combined_cids[start : start + 500]]
                        placeholders = ",".join("?" for _ in chunk)
                        for r in col.db.all(
                            f"SELECT id, did, odid FROM cards WHERE id IN ({placeholders})",
                            *chunk,
                        ):
                            c_id, c_did, c_odid = int(r[0]), int(r[1] or 0), int(r[2] or 0)
                            if c_odid == 0 and not self._is_filtered_deck(col, c_did):
                                normal_set.add(c_id)
                    combined_cids = [c for c in combined_cids if int(c) in normal_set]
                except Exception:
                    pass
            elif hasattr(col, "get_card"):
                filtered_out = []
                for cid in combined_cids:
                    try:
                        c_obj = col.get_card(int(cid))
                        if c_obj is not None and self._card_in_filtered_deck(col, c_obj):
                            continue
                    except Exception:
                        pass
                    filtered_out.append(cid)
                combined_cids = filtered_out

        is_preview_only = False
        if not combined_cids and include_preview:
            all_cids = list(col.find_cards(f"{deck_clause}-is:suspended -is:buried"))
            combined_cids = all_cids[:limit]
            is_preview_only = True

        total_in_session = len(combined_cids)
        selected_cids = combined_cids[:limit]
        cards_out, remaining_cids = self._serialize_cids_batch(
            col,
            selected_cids,
            lang,
            is_preview_only,
            initial_batch_size=initial_batch_size,
        )

        res_fallback: Dict[str, Any] = {
            "deckId": str(deck_id) if deck_id else "all",
            "totalDue": total_in_session,
            "isPreviewOnly": is_preview_only,
            "cards": cards_out,
        }
        if remaining_cids:
            res_fallback["remainingCardIds"] = remaining_cids
        if selected_cids and not cards_out:
            res_fallback["error"] = (
                getattr(self, "_last_serialize_error", "")
                or "Failed to serialize review cards"
            )
        return res_fallback

    @staticmethod
    def _is_filtered_deck(col, did: int) -> bool:
        """Returns True if `did` is an Anki filtered / cram deck (`dyn == 1`)."""
        if not did or col is None or not hasattr(col, "decks"):
            return False
        try:
            is_filtered_fn = getattr(col.decks, "is_filtered", None)
            if callable(is_filtered_fn) and bool(is_filtered_fn(int(did))):
                return True
        except Exception:
            pass
        try:
            deck_obj = col.decks.get(int(did), default=False)
            if isinstance(deck_obj, dict) and int(deck_obj.get("dyn", 0) or 0) == 1:
                return True
        except Exception:
            pass
        return False

    def _card_in_filtered_deck(self, col, card: Any) -> bool:
        """Returns True if a card currently resides in a filtered deck."""
        if card is None:
            return False
        try:
            if int(getattr(card, "odid", 0) or 0) != 0:
                return True
        except Exception:
            pass
        try:
            did = int(getattr(card, "did", 0) or 0)
            if did and self._is_filtered_deck(col, did):
                return True
        except Exception:
            pass
        return False

    def _count_native_remaining(self, col, scope_deck_id: Any) -> Optional[int]:
        """Counts native remaining cards (`new + learn + review`) for `scope_deck_id`.

        Excludes filtered decks from global (`all`) and normal parent deck counts while
        preserving native counts when the user explicitly opened a filtered deck.
        """
        if col is None or not hasattr(col, "sched"):
            return None
        try:
            tree = col.sched.deck_due_tree()
        except Exception:
            return None

        def sum_normal_subtree(node) -> int:
            ndid = int(getattr(node, "deck_id", 0) or 0)
            if ndid and self._is_filtered_deck(col, ndid):
                return 0
            total = (
                int(getattr(node, "new_count", 0) or 0)
                + int(getattr(node, "learn_count", 0) or 0)
                + int(getattr(node, "review_count", 0) or 0)
            )
            for child in getattr(node, "children", []) or []:
                total += sum_normal_subtree(child)
            return total

        if not scope_deck_id or str(scope_deck_id) == "all":
            return sum(sum_normal_subtree(ch) for ch in (getattr(tree, "children", []) or []))

        if not str(scope_deck_id).isdigit():
            return None
        target_did = int(scope_deck_id)
        target_is_filtered = self._is_filtered_deck(col, target_did)

        def find_node(node):
            if int(getattr(node, "deck_id", 0) or 0) == target_did:
                return node
            for child in getattr(node, "children", []) or []:
                found = find_node(child)
                if found is not None:
                    return found
            return None

        node = find_node(tree)
        if node is None:
            return 0
        if target_is_filtered:
            return (
                int(getattr(node, "new_count", 0) or 0)
                + int(getattr(node, "learn_count", 0) or 0)
                + int(getattr(node, "review_count", 0) or 0)
            )
        return sum_normal_subtree(node)

    def _native_queued_cids_all_decks(self, col, limit: int) -> Optional[List[int]]:
        """跨顶层牌组合并 Anki 原生队列（首页「开始今日学习」使用）。

        每个普通顶层牌组单独调用 ``get_queued_cards()``：每日新卡/复习上限、学习步
        （learn ahead）、兄弟卡埋没都由 Anki 自己判定；明确跳过筛选牌组（``dyn == 1`` /
        ``odid != 0``）以免筛选牌组中的未到期卡混入全局日常队列。
        队列为空是有效结果（今日学完），API 不可用才返回 ``None``。
        """
        try:
            tree = col.sched.deck_due_tree()
        except Exception:
            return None
        if getattr(col.sched, "get_queued_cards", None) is None:
            return None

        def subtree_pending(node) -> int:
            ndid = int(getattr(node, "deck_id", 0) or 0)
            if ndid and self._is_filtered_deck(col, ndid):
                return 0
            total = (
                int(getattr(node, "new_count", 0) or 0)
                + int(getattr(node, "learn_count", 0) or 0)
                + int(getattr(node, "review_count", 0) or 0)
            )
            for child in getattr(node, "children", []) or []:
                total += subtree_pending(child)
            return total

        try:
            original_deck = int((col.decks.current() or {}).get("id") or 0)
        except Exception:
            original_deck = 0

        cids: List[int] = []
        seen = set()
        try:
            for node in getattr(tree, "children", []) or []:
                if len(cids) >= limit:
                    break
                did = int(getattr(node, "deck_id", 0) or 0)
                if not did or self._is_filtered_deck(col, did) or subtree_pending(node) <= 0:
                    continue
                try:
                    col.decks.select(did)
                    queued = col.sched.get_queued_cards(
                        fetch_limit=max(1, limit - len(cids))
                    )
                except Exception:
                    continue
                for entry in list(getattr(queued, "cards", []) or []):
                    card = getattr(entry, "card", None)
                    cid = getattr(card, "id", None) if card is not None else None
                    if cid is None or int(cid) in seen:
                        continue
                    if self._card_in_filtered_deck(col, card):
                        continue
                    seen.add(int(cid))
                    cids.append(int(cid))
                    if len(cids) >= limit:
                        break
        finally:
            if original_deck:
                try:
                    col.decks.select(original_deck)
                except Exception:
                    pass
        return cids

    def _native_queued_cids(
        self, col, deck_id, limit: int
    ) -> Optional[List[int]]:
        """取 Anki 原生 v3 调度器的真实队列顺序。

        - 返回 ``None``：当前 Anki／测试桩没有 ``get_queued_cards``（或调用抛错），
          调用方应回落到旧的 ``find_cards`` 逻辑。
        - 返回 ``[]``：调度器可用且队列确实为空（例如今日新卡配额已用完）。
          **必须尊重它，不能回落**，否则会重新无视每日上限。
        """
        if deck_id is not None and str(deck_id) == "all":
            return self._native_queued_cids_all_decks(col, limit)

        if not deck_id or not str(deck_id).isdigit():
            return None
        try:
            target_did = int(deck_id)
            target_is_filtered = self._is_filtered_deck(col, target_did)
            try:
                col.decks.select(target_did)
            except Exception:
                pass
            sched = getattr(col, "sched", None)
            get_queued_cards = getattr(sched, "get_queued_cards", None)
            if not callable(get_queued_cards):
                return None
            queued = get_queued_cards(fetch_limit=max(1, int(limit)))
            entries = getattr(queued, "cards", None)
            if entries is None:
                return None
            cids: List[int] = []
            for entry in list(entries):
                card = getattr(entry, "card", None)
                cid = getattr(card, "id", None) if card is not None else None
                if cid is None:
                    continue
                if not target_is_filtered and self._card_in_filtered_deck(col, card):
                    continue
                cids.append(int(cid))
            return cids
        except Exception:
            return None

    def _parse_custom_study_params(self, col, data: Dict[str, Any]) -> Dict[str, Any]:
        preset = str(data.get("preset", "mistakes") or "mistakes").strip()
        deck_id = data.get("deckId")
        try:
            days = max(1, min(90, int(data.get("days") or (7 if preset == "mistakes" else 3))))
        except Exception:
            days = 7 if preset == "mistakes" else 3

        flag_filter = str(data.get("flag", "all") or "all").strip()
        tag_filter = str(data.get("tag", "all") or "all").strip()
        card_scope = str(data.get("cardScope", "all") or "all").strip()
        sort_order = str(data.get("sortOrder", "") or "").strip()
        if not sort_order:
            sort_order = (
                "keep_order"
                if preset == "library"
                else (
                    "lapses_desc"
                    if preset == "mistakes"
                    else ("due_asc" if preset in ("ahead", "extra_new") else "ivl_asc")
                )
            )

        default_preview = False if preset == "library" else True
        is_preview_only = bool(data.get("isPreviewOnly", default_preview))

        raw_card_ids = data.get("cardIds")
        card_ids: List[int] = []
        if isinstance(raw_card_ids, list):
            seen_cids = set()
            for item in raw_card_ids:
                s_item = str(item or "").strip()
                if s_item.isdigit():
                    cid_int = int(s_item)
                    if cid_int not in seen_cids:
                        seen_cids.add(cid_int)
                        card_ids.append(cid_int)

        raw_lib_filter = data.get("libraryFilter")
        library_filter = raw_lib_filter if isinstance(raw_lib_filter, dict) else None

        deck_clause = ""
        target_dids: Optional[set] = None
        if deck_id and str(deck_id) != "all" and str(deck_id).isdigit():
            did_int = int(deck_id)
            deck_obj = col.decks.get(did_int, default=False) if hasattr(col, "decks") else None
            if deck_obj and deck_obj.get("name"):
                escaped_name = str(deck_obj["name"]).replace('"', '\\"')
                deck_clause = f'deck:"{escaped_name}" '
            target_dids = {did_int}
            if hasattr(col, "decks") and hasattr(col.decks, "children"):
                try:
                    for _, child_did in col.decks.children(did_int):
                        target_dids.add(int(child_did))
                except Exception:
                    pass

        return {
            "preset": preset,
            "days": days,
            "flag_filter": flag_filter,
            "tag_filter": tag_filter,
            "card_scope": card_scope,
            "sort_order": sort_order,
            "is_preview_only": is_preview_only,
            "deck_clause": deck_clause,
            "target_dids": target_dids,
            "card_ids": card_ids,
            "library_filter": library_filter,
        }

    @staticmethod
    def _parse_custom_study_limit(data: Dict[str, Any], preset: str) -> int:
        raw_limit = data.get("limit")
        if raw_limit == "all":
            return 500
        if raw_limit is None and preset == "library":
            return 500
        try:
            return max(1, min(500, int(raw_limit or 30)))
        except Exception:
            return 500 if preset == "library" else 30

    def _resolve_library_custom_study(
        self,
        col,
        params: Dict[str, Any],
        limit: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Resolves `preset == "library"` from either explicit checked `cardIds`
        or an active `libraryFilter` payload. Automatically excludes suspended
        cards (`queue == -1`), preserves exact selection/library order when
        `sortOrder == "keep_order"`, and computes a card-state breakdown.
        """
        raw_cids: List[int] = list(params.get("card_ids") or [])
        if not raw_cids and params.get("library_filter") is not None:
            search_svc = self.search_service
            if search_svc is None:
                from .search_service import SearchService
                search_svc = SearchService(self._get_col, self._get_lang)
            raw_cids = search_svc.resolve_filtered_cids(params["library_filter"])

        breakdown = {
            "new": 0,
            "learning": 0,
            "dueReview": 0,
            "aheadReview": 0,
            "skippedSuspended": 0,
        }
        if not raw_cids:
            return {
                "totalMatched": 0,
                "selectedCids": [],
                "breakdown": breakdown,
            }

        today_sched = (
            int(getattr(col.sched, "today", 0) or 0)
            if hasattr(col, "sched")
            else 0
        )

        # Fetch lightweight metadata via single batched SQL query on real Anki SQLite,
        # falling back to col.get_card() on lightweight mock collections.
        meta_by_cid: Dict[int, Tuple[int, int, int, int, int]] = {}
        used_sql = False
        if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
            try:
                for start in range(0, len(raw_cids), 500):
                    chunk = raw_cids[start : start + 500]
                    placeholders = ",".join("?" for _ in chunk)
                    rows = col.db.all(
                        f"SELECT id, type, queue, due, ivl, lapses FROM cards WHERE id IN ({placeholders})",
                        *chunk,
                    )
                    for r in rows:
                        meta_by_cid[int(r[0])] = (
                            int(r[1] or 0),
                            int(r[2] or 0),
                            int(r[3] or 0),
                            int(r[4] or 0),
                            int(r[5] or 0),
                        )
                used_sql = True
            except Exception:
                meta_by_cid.clear()
                used_sql = False

        if not used_sql:
            for cid in raw_cids:
                try:
                    c_obj = col.get_card(int(cid))
                except Exception:
                    c_obj = None
                if c_obj is None:
                    continue
                meta_by_cid[int(cid)] = (
                    int(getattr(c_obj, "type", 0) or 0),
                    int(getattr(c_obj, "queue", 0) or 0),
                    int(getattr(c_obj, "due", 0) or 0),
                    int(getattr(c_obj, "ivl", 0) or 0),
                    int(getattr(c_obj, "lapses", 0) or 0),
                )

        # Preserve order, filter suspended cards, and tally state breakdown.
        eligible: List[Tuple[int, int, int, int, int]] = []  # (orig_idx, cid, due, ivl, lapses)
        for orig_idx, cid in enumerate(raw_cids):
            meta = meta_by_cid.get(int(cid))
            if meta is None:
                continue
            c_type, c_queue, c_due, c_ivl, c_lapses = meta
            if c_queue == -1:
                breakdown["skippedSuspended"] += 1
                continue

            if c_queue == 0 or (c_queue in (-2, -3) and c_type == 0):
                breakdown["new"] += 1
            elif c_queue in (1, 3) or (c_queue in (-2, -3) and c_type in (1, 3)):
                breakdown["learning"] += 1
            elif c_due <= today_sched:
                breakdown["dueReview"] += 1
            else:
                breakdown["aheadReview"] += 1

            eligible.append((orig_idx, int(cid), c_due, c_ivl, c_lapses))

        sort_order = params.get("sort_order", "keep_order")
        if sort_order == "lapses_desc":
            eligible.sort(key=lambda item: (-item[4], item[3], item[0]))
        elif sort_order == "ivl_asc":
            eligible.sort(key=lambda item: (item[3], -item[4], item[0]))
        elif sort_order == "due_asc":
            eligible.sort(key=lambda item: (item[2], item[0]))
        elif sort_order == "random":
            import random
            rng = random.Random(int(time.time() * 1000) & 0xFFFFFFFF)
            rng.shuffle(eligible)
        # else keep_order: preserve exact input/Library order

        total_matched = len(eligible)
        selected_slice = eligible[:limit] if limit is not None else eligible
        return {
            "totalMatched": total_matched,
            "selectedCids": [item[1] for item in selected_slice],
            "breakdown": breakdown,
        }

    def _query_custom_study_sql(
        self,
        col,
        params: Dict[str, Any],
        *,
        count_only: bool = False,
        limit: Optional[int] = None,
    ) -> Optional[Tuple[int, List[int]]]:
        """
        Single-query read-only SQLite fast path for Custom Study preview & session start.
        Avoids N+1 `col.get_card()` / `card.note()` calls on the Qt main thread for large collections.
        Returns `(total_matched, selected_cids)` or `None` if SQL fast path is unavailable.
        """
        if hasattr(col, "_cards") or not hasattr(col, "db") or not hasattr(col.db, "all"):
            return None

        preset = params["preset"]
        days = params["days"]
        flag_filter = params["flag_filter"]
        tag_filter = params["tag_filter"]
        card_scope = params["card_scope"]
        sort_order = params["sort_order"]
        target_dids = params["target_dids"]

        base_where: List[str] = ["c.queue != -1"]
        base_args: List[Any] = []
        needs_notes_join = False

        if target_dids is not None:
            sorted_dids = sorted(int(d) for d in target_dids)
            if not sorted_dids:
                return 0, []
            placeholders = ",".join("?" for _ in sorted_dids)
            base_where.append(f"c.did IN ({placeholders})")
            base_args.extend(sorted_dids)

        if flag_filter == "flagged":
            base_where.append("(c.flags & 7) > 0")
        elif flag_filter in ("0", "1", "2", "3", "4", "5", "6", "7"):
            base_where.append("(c.flags & 7) = ?")
            base_args.append(int(flag_filter))

        if tag_filter and tag_filter != "all":
            needs_notes_join = True
            base_where.append("instr(' ' || coalesce(n.tags, '') || ' ', ' ' || ? || ' ') > 0")
            base_args.append(tag_filter)

        cutoff = (
            getattr(col.sched, "day_cutoff", int(time.time()) + 86400)
            if hasattr(col, "sched")
            else int(time.time()) + 86400
        )
        today_sched = int(getattr(col.sched, "today", 0) or 0) if hasattr(col, "sched") else 0

        def _run_query(
            extra_where: List[str],
            extra_args: List[Any],
            join_notes: bool,
        ) -> Tuple[int, List[int]]:
            from_clause = "FROM cards c LEFT JOIN notes n ON c.nid = n.id" if join_notes else "FROM cards c"
            where_sql = " AND ".join(base_where + extra_where)
            args = tuple(base_args + extra_args)

            if count_only:
                rows = col.db.all(f"SELECT count(*) {from_clause} WHERE {where_sql}", *args)
                total = int(rows[0][0] or 0) if rows and rows[0] else 0
                return total, []

            if sort_order == "random":
                rows = col.db.all(f"SELECT c.id {from_clause} WHERE {where_sql}", *args)
                all_cids = [int(r[0]) for r in rows if r and r[0] is not None]
                total = len(all_cids)
                if total == 0:
                    return 0, []
                import random
                rng = random.Random(int(time.time() * 1000) & 0xFFFFFFFF)
                if limit is not None and limit < total:
                    return total, rng.sample(all_cids, limit)
                rng.shuffle(all_cids)
                return total, all_cids

            if sort_order == "lapses_desc":
                order_sql = "ORDER BY c.lapses DESC, c.ivl ASC, c.id ASC"
            elif sort_order == "ivl_asc":
                order_sql = "ORDER BY c.ivl ASC, c.lapses DESC, c.id ASC"
            elif sort_order == "due_asc":
                order_sql = "ORDER BY c.due ASC, c.id ASC"
            else:
                order_sql = "ORDER BY c.id ASC"

            if limit is not None:
                count_rows = col.db.all(f"SELECT count(*) {from_clause} WHERE {where_sql}", *args)
                total = int(count_rows[0][0] or 0) if count_rows and count_rows[0] else 0
                if total == 0:
                    return 0, []
                rows = col.db.all(
                    f"SELECT c.id {from_clause} WHERE {where_sql} {order_sql} LIMIT ?",
                    *args,
                    int(limit),
                )
                return total, [int(r[0]) for r in rows if r and r[0] is not None]

            rows = col.db.all(
                f"SELECT c.id {from_clause} WHERE {where_sql} {order_sql}",
                *args,
            )
            cids = [int(r[0]) for r in rows if r and r[0] is not None]
            return len(cids), cids

        try:
            if preset == "mistakes":
                lookback_start_ms = (cutoff - days * 86400) * 1000
                total, cids = _run_query(
                    ["c.id IN (SELECT DISTINCT cid FROM revlog WHERE id >= ? AND type < 4 AND ease = 1)"],
                    [lookback_start_ms],
                    needs_notes_join,
                )
                if total > 0:
                    return total, cids
                # Fallback to lapsed or mistake-tagged cards only when recent revlog misses are empty
                return _run_query(
                    [
                        "(c.lapses > 0 OR instr(coalesce(n.tags, ''), '错题') > 0 "
                        "OR instr(coalesce(n.tags, ''), '易错') > 0 "
                        "OR instr(coalesce(n.tags, ''), '易忘') > 0 "
                        "OR instr(coalesce(n.tags, ''), 'leech') > 0)"
                    ],
                    [],
                    True,
                )

            if preset == "flagged":
                extra = ["(c.flags & 7) > 0"] if (flag_filter == "all" and tag_filter == "all") else []
                return _run_query(extra, [], needs_notes_join)

            if preset == "ahead":
                return _run_query(
                    ["(c.queue IN (2, 3) OR c.type = 2) AND c.due <= ?"],
                    [today_sched + days],
                    needs_notes_join,
                )

            if preset == "extra_new":
                return _run_query(["(c.type = 0 OR c.queue = 0)"], [], needs_notes_join)

            if card_scope == "due":
                return _run_query(
                    ["(c.queue IN (1, 3) OR (c.queue = 2 AND c.due <= ?))"],
                    [today_sched],
                    needs_notes_join,
                )
            if card_scope == "new":
                return _run_query(["(c.type = 0 OR c.queue = 0)"], [], needs_notes_join)
            if card_scope == "review":
                return _run_query(["(c.type = 2 OR c.queue = 2)"], [], needs_notes_join)
            return _run_query([], [], needs_notes_join)
        except Exception:
            return None

    def _collect_custom_study_cids(self, col, data: Dict[str, Any]) -> Tuple[List[int], bool]:
        """
        Collects and sorts candidate card IDs for Custom Study / Mistake Drills / Flag & Tag Cram:
        - preset: 'mistakes' | 'flagged' | 'ahead' | 'extra_new' | 'custom'
        - deckId: 'all' or numeric deck ID
        - days: lookback days for 'mistakes' (default 7) or lookahead days for 'ahead' (default 3)
        - flag: 'all' | 'flagged' | '1'..'7'
        - tag: 'all' or specific tag
        - cardScope: 'all' | 'due' | 'review' | 'new'
        - sortOrder: 'lapses_desc' | 'ivl_asc' | 'random' | 'due_asc'
        - isPreviewOnly: bool (default True for cram/drills)
        """
        params = self._parse_custom_study_params(col, data)
        is_preview_only = params["is_preview_only"]

        sql_res = self._query_custom_study_sql(col, params, count_only=False)
        if sql_res is not None:
            return sql_res[1], is_preview_only

        preset = params["preset"]
        days = params["days"]
        flag_filter = params["flag_filter"]
        tag_filter = params["tag_filter"]
        card_scope = params["card_scope"]
        sort_order = params["sort_order"]
        deck_clause = params["deck_clause"]
        target_dids = params["target_dids"]

        base_cids = list(col.find_cards(deck_clause.strip())) if hasattr(col, "find_cards") else []
        if not base_cids:
            return [], is_preview_only

        cutoff = getattr(col.sched, "day_cutoff", int(time.time()) + 86400) if hasattr(col, "sched") else int(time.time()) + 86400
        today_sched = int(getattr(col.sched, "today", 0) or 0) if hasattr(col, "sched") else 0

        mistake_cid_set: Optional[set] = None
        if preset == "mistakes":
            lookback_start_ms = (cutoff - days * 86400) * 1000
            mistake_cid_set = set()
            if hasattr(col, "db") and hasattr(col.db, "all"):
                try:
                    rows = col.db.all(
                        "SELECT DISTINCT cid FROM revlog WHERE id >= ? AND type < 4 AND ease = 1",
                        lookback_start_ms,
                    )
                    for r in rows:
                        if r and r[0] is not None:
                            mistake_cid_set.add(int(r[0]))
                except Exception:
                    pass

        matched_cards: List[Tuple[int, Any]] = []
        fallback_lapsed_cards: List[Tuple[int, Any]] = []

        for cid in base_cids:
            try:
                card = col.get_card(int(cid))
                if card is None:
                    continue
                if int(getattr(card, "queue", 0)) == -1:
                    continue
                if target_dids is not None and int(getattr(card, "did", 1)) not in target_dids:
                    continue

                c_flags = int(getattr(card, "flags", 0) or 0) & 7
                if flag_filter == "flagged" and c_flags <= 0:
                    continue
                if flag_filter in ("0", "1", "2", "3", "4", "5", "6", "7") and c_flags != int(flag_filter):
                    continue

                if tag_filter and tag_filter != "all":
                    note = card.note() if hasattr(card, "note") else None
                    n_tags = list(getattr(note, "tags", []) or []) if note else []
                    if tag_filter not in n_tags:
                        continue

                c_type = int(getattr(card, "type", 0) or 0)
                c_queue = int(getattr(card, "queue", 0) or 0)
                c_due = int(getattr(card, "due", 0) or 0)
                c_lapses = int(getattr(card, "lapses", 0) or 0)

                if preset == "mistakes":
                    if mistake_cid_set is not None and int(cid) in mistake_cid_set:
                        matched_cards.append((int(cid), card))
                    elif c_lapses > 0:
                        fallback_lapsed_cards.append((int(cid), card))
                    else:
                        note = card.note() if hasattr(card, "note") else None
                        n_tags = list(getattr(note, "tags", []) or []) if note else []
                        if any(k in t for t in n_tags for k in ("错题", "易错", "易忘", "leech")):
                            fallback_lapsed_cards.append((int(cid), card))
                elif preset == "flagged":
                    # If user left both flag and tag as 'all' in flagged preset, default to any flagged OR tagged card
                    if flag_filter == "all" and tag_filter == "all":
                        if c_flags > 0:
                            matched_cards.append((int(cid), card))
                    else:
                        matched_cards.append((int(cid), card))
                elif preset == "ahead":
                    if c_queue in (2, 3) or c_type == 2:
                        if c_due <= today_sched + days:
                            matched_cards.append((int(cid), card))
                elif preset == "extra_new":
                    if c_type == 0 or c_queue == 0:
                        matched_cards.append((int(cid), card))
                else:
                    if card_scope == "due":
                        if c_queue in (1, 3) or (c_queue == 2 and c_due <= today_sched):
                            matched_cards.append((int(cid), card))
                    elif card_scope == "new":
                        if c_type == 0 or c_queue == 0:
                            matched_cards.append((int(cid), card))
                    elif card_scope == "review":
                        if c_type == 2 or c_queue == 2:
                            matched_cards.append((int(cid), card))
                    else:
                        matched_cards.append((int(cid), card))
            except Exception:
                continue

        if preset == "mistakes" and not matched_cards and fallback_lapsed_cards:
            matched_cards = fallback_lapsed_cards

        if sort_order == "lapses_desc":
            matched_cards.sort(
                key=lambda item: (
                    -int(getattr(item[1], "lapses", 0) or 0),
                    int(getattr(item[1], "ivl", 0) or 0),
                    item[0],
                )
            )
        elif sort_order == "ivl_asc":
            matched_cards.sort(
                key=lambda item: (
                    int(getattr(item[1], "ivl", 0) or 0),
                    -int(getattr(item[1], "lapses", 0) or 0),
                    item[0],
                )
            )
        elif sort_order == "due_asc":
            matched_cards.sort(
                key=lambda item: (
                    int(getattr(item[1], "due", 0) or 0),
                    item[0],
                )
            )
        elif sort_order == "random":
            import random
            rng = random.Random(int(time.time() * 1000) & 0xFFFFFFFF)
            rng.shuffle(matched_cards)

        return [cid for cid, _ in matched_cards], is_preview_only

    def preview_custom_study(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Returns the live count of cards matching the custom study criteria before starting."""
        data = data or {}
        col = self.col
        if col is None:
            return {"success": False, "totalMatched": 0, "count": 0}
        params = self._parse_custom_study_params(col, data)
        limit = self._parse_custom_study_limit(data, params["preset"])
        if params["preset"] == "library":
            resolved = self._resolve_library_custom_study(col, params, limit=limit)
            total_matched = resolved["totalMatched"]
            return {
                "success": True,
                "totalMatched": total_matched,
                "count": min(limit, total_matched),
                "isPreviewOnly": params["is_preview_only"],
                "breakdown": resolved["breakdown"],
            }
        sql_res = self._query_custom_study_sql(col, params, count_only=True)
        if sql_res is not None:
            total_matched = sql_res[0]
            return {
                "success": True,
                "totalMatched": total_matched,
                "count": min(limit, total_matched),
                "isPreviewOnly": params["is_preview_only"],
            }
        cids, is_preview = self._collect_custom_study_cids(col, data)
        return {
            "success": True,
            "totalMatched": len(cids),
            "count": min(limit, len(cids)),
            "isPreviewOnly": is_preview,
        }

    def start_custom_study(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Builds and returns a curated review queue for Custom Study / Mistake Drills / Cramming."""
        data = data or {}
        col = self.col
        lang = data.get("language") or self._get_lang()
        if col is None:
            return {
                "success": False,
                "cards": [],
                "cardIds": [],
                "totalMatched": 0,
                "count": 0,
                "isPreviewOnly": True,
                "error": "Collection unavailable",
            }

        params = self._parse_custom_study_params(col, data)
        limit = self._parse_custom_study_limit(data, params["preset"])
        breakdown = None
        if params["preset"] == "library":
            resolved = self._resolve_library_custom_study(col, params, limit=limit)
            total_matched = resolved["totalMatched"]
            selected_cids = resolved["selectedCids"]
            is_preview_only = params["is_preview_only"]
            breakdown = resolved["breakdown"]
        else:
            sql_res = self._query_custom_study_sql(col, params, count_only=False, limit=limit)
            if sql_res is not None:
                total_matched, selected_cids = sql_res
                is_preview_only = params["is_preview_only"]
            else:
                cids, is_preview_only = self._collect_custom_study_cids(col, data)
                total_matched = len(cids)
                selected_cids = cids[:limit]
        raw_initial = data.get("initialBatchSize")
        initial_batch_size: Optional[int] = None
        if raw_initial not in (None, "", 0):
            try:
                parsed_initial = int(raw_initial)
                if parsed_initial > 0:
                    initial_batch_size = max(1, min(limit, parsed_initial))
            except Exception:
                initial_batch_size = None
        cards_out, remaining_cids = self._serialize_cids_batch(
            col,
            selected_cids,
            lang,
            is_preview_only,
            initial_batch_size=initial_batch_size,
        )
        all_card_ids = [str(cid) for cid in selected_cids] if cards_out else []
        result = {
            "success": True,
            "preset": str(data.get("preset", "mistakes") or "mistakes"),
            "deckId": str(data.get("deckId") or "all"),
            "totalMatched": total_matched,
            "count": len(all_card_ids),
            "isPreviewOnly": is_preview_only,
            "cardIds": all_card_ids,
            "cards": cards_out,
        }
        if remaining_cids:
            result["remainingCardIds"] = remaining_cids
        if breakdown is not None:
            result["breakdown"] = breakdown
        return result

    def _resolve_av_tags_for_playback(self, col, tokens: List[str]):
        tags = []
        render_cache: Dict[int, Any] = {}
        try:
            from anki.sound import SoundOrVideoTag
        except Exception:
            SoundOrVideoTag = None  # type: ignore

        for tok in tokens:
            if tok.startswith("anki-tts:") and col is not None:
                parts = tok.split(":")
                if len(parts) == 4 and parts[1].isdigit() and parts[3].isdigit():
                    cid = int(parts[1])
                    side = parts[2].lower()
                    idx = int(parts[3])
                    try:
                        out = render_cache.get(cid)
                        if out is None:
                            c_obj = col.get_card(cid)
                            out = c_obj.render_output()
                            render_cache[cid] = out
                        raw_tags = (
                            getattr(out, "question_av_tags", None)
                            if side == "q"
                            else getattr(out, "answer_av_tags", None)
                        ) or []
                        if 0 <= idx < len(raw_tags):
                            tags.append(raw_tags[idx])
                    except Exception:
                        pass
                continue
            if SoundOrVideoTag is not None:
                tags.append(SoundOrVideoTag(filename=tok))
        return tags

    @staticmethod
    def apply_native_audio_volume(volume_pct: int) -> bool:
        """Applies 0-100 playback volume to Anki's native mpv player when available."""
        clamped = max(0, min(100, int(volume_pct)))
        try:
            import aqt.sound

            mpv = getattr(aqt.sound, "mpvManager", None)
            if mpv is not None and callable(getattr(mpv, "set_property", None)):
                mpv.set_property("volume", clamped)
                return True
        except Exception:
            pass
        return False

    def play_audio(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Plays one or more audio files (and native ``TTSTag`` tokens) via aqt.sound."""
        payload = data or {}
        if "volume" in payload and payload.get("volume") is not None:
            try:
                self.apply_native_audio_volume(int(round(float(payload["volume"]))))
            except (TypeError, ValueError):
                pass
        raw_list = payload.get("filenames")
        filenames: List[str] = []
        if isinstance(raw_list, list):
            for item in raw_list:
                clean = str(item or "").strip()
                if clean and clean not in filenames:
                    filenames.append(clean)
        single = str(payload.get("filename", "") or "").strip()
        if single and not filenames:
            filenames.append(single)
        if not filenames:
            return {"played": False, "message": "No audio filename provided"}

        filename = filenames[0]
        col = self.col
        media_dir = self._get_media_dir(col)
        full_path = os.path.join(media_dir, filename) if media_dir else filename
        has_tts_token = any(f.startswith("anki-tts:") for f in filenames)

        played = False
        try:
            import aqt.sound

            player = getattr(aqt.sound, "av_player", None)
            if player is not None:
                if (len(filenames) > 1 or has_tts_token) and hasattr(player, "play_tags"):
                    try:
                        tags = self._resolve_av_tags_for_playback(col, filenames)
                        if tags:
                            if hasattr(player, "stop_and_clear_queue"):
                                player.stop_and_clear_queue()
                            player.play_tags(tags)
                            played = True
                    except Exception:
                        played = False
                if not played and not has_tts_token and hasattr(player, "play_file"):
                    player.play_file(filename)
                    played = True
            elif not has_tts_token and hasattr(aqt.sound, "play"):
                aqt.sound.play(filename)
                played = True
        except Exception:
            pass

        return {
            "played": played,
            "filename": filename,
            "filenames": filenames,
            "fileUrl": (
                ""
                if filename.startswith("anki-tts:")
                else (Path(full_path).as_uri() if os.path.isabs(full_path) else filename)
            ),
        }

    def compare_typed_answer(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Compares a typed answer against expected text using native ``col.compare_answer``."""
        payload = data or {}
        expected = str(payload.get("expected", "") or "")
        typed = str(payload.get("typed", "") or "")
        combining = bool(payload.get("combining", True))
        if not expected and self.col is not None:
            raw_cid = str(payload.get("cardId", "") or "").strip()
            if raw_cid.isdigit():
                try:
                    card = self.col.get_card(int(raw_cid))
                    raw_out = card.render_output() if hasattr(card, "render_output") else None
                    raw_a = str(getattr(raw_out, "answer_text", "") or "")
                    if "[[type:" in raw_a.lower():
                        resolved = resolve_type_answer_tags(
                            raw_a, card, is_question_side=False, col=self.col, for_sandbox=True
                        )
                        exp_m = re.search(r'data-typeans-expected="([^"]*)"', resolved)
                        comb_m = re.search(r'data-typeans-combining="([01])"', resolved)
                        if exp_m:
                            expected = html.unescape(exp_m.group(1))
                        if comb_m:
                            combining = comb_m.group(1) == "1"
                except Exception:
                    pass
        return {
            "html": compare_typed_answer_html(
                self.col, expected, typed, combining=combining
            )
        }

    def read_sandbox_media(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Reads a relative file strictly within ``col.media.dir()`` for sandboxed template ``fetch``/``XHR``."""
        payload = data or {}
        rel_path = str(payload.get("path") or payload.get("relPath") or "").strip()
        col = self.col
        media_dir = self._get_media_dir(col)
        if not media_dir or not rel_path:
            return {"ok": False, "error": "Media unavailable"}

        candidate = _resolve_media_subpath(media_dir, rel_path)
        if candidate is None:
            return {"ok": False, "error": "Invalid or missing media path"}
        ext = candidate.suffix.lower()
        if ext in {
            ".exe", ".dll", ".bat", ".cmd", ".com", ".msi", ".sh", ".bash", ".zsh",
            ".ps1", ".py", ".pyc", ".pyo", ".dylib", ".so", ".app", ".dmg", ".pkg",
        }:
            return {"ok": False, "error": "Unsupported media type"}
        try:
            st = candidate.stat()
            if st.st_size > 4 * 1024 * 1024:
                return {"ok": False, "error": "Media file too large (>4 MB)"}
            raw_bytes = candidate.read_bytes()
            mime, _ = mimetypes.guess_type(str(candidate))
            res: Dict[str, Any] = {
                "ok": True,
                "mime": mime or "application/octet-stream",
                "base64": base64.b64encode(raw_bytes).decode("ascii"),
            }
            if ext in {".json", ".txt", ".csv", ".tsv", ".xml", ".yaml", ".yml", ".css", ".js", ".svg", ".vtt", ".srt", ".html", ".htm"}:
                res["text"] = raw_bytes.decode("utf-8", errors="replace")
            return res
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def get_sandbox_font_data(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Reads a custom ``collection.media`` font once on demand for binary ``FontFace`` registration."""
        payload = data or {}
        rel_file = str(payload.get("file", "") or "").strip()
        col = self.col
        media_dir = self._get_media_dir(col)
        if not media_dir or not rel_file:
            return {"ok": False, "error": "Font unavailable"}
        info = read_sandbox_font_base64(media_dir, rel_file)
        if not info:
            return {"ok": False, "error": "Font not found or exceeds size limit"}
        return {"ok": True, **info}

    def get_card_preview(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Returns native-parity ``SandboxRender`` payload for a single card (used by Cmd+K preview)."""
        payload = data or {}
        raw_cid = str(payload.get("cardId", "") or "").strip()
        col = self.col
        if col is None or not raw_cid.isdigit():
            return {"available": False}
        try:
            card = col.get_card(int(raw_cid))
            note = card.note()
            model = note.note_type() if hasattr(note, "note_type") else {"type": 0}
            media_dir = self._get_media_dir(col)
            http_base_url = get_media_http_base_url(self.mw)
            raw_output = card.render_output() if hasattr(card, "render_output") else None
            if raw_output is None:
                return {"available": False}

            sb = render_sandbox_card_sides(
                card, media_dir, http_base_url=http_base_url, raw_output=raw_output, col=col
            )
            raw_q_html = str(getattr(raw_output, "question_text", "") or "")
            raw_a_html = str(getattr(raw_output, "answer_text", "") or "")
            stripped_raw_a = strip_front_side_from_answer(raw_a_html, raw_q_html)
            if stripped_raw_a and "[[type:" in stripped_raw_a.lower():
                stripped_raw_a = resolve_type_answer_tags(
                    stripped_raw_a, card, is_question_side=False, col=col, for_sandbox=True
                )
            back_only_html = resolve_media_for_sandbox(
                stripped_raw_a, media_dir, http_base_url=http_base_url
            )
            preload_scripts = (
                find_sandbox_preload_scripts(
                    model,
                    media_dir,
                    http_base_url=http_base_url,
                    include_builtin_jquery=bool(http_base_url),
                )
                if (sb.question or sb.answer)
                else []
            )
            raw_q_audio = extract_av_tokens(
                getattr(raw_output, "question_av_tags", None), card_id=card.id, side="q"
            )
            raw_a_audio = extract_av_tokens(
                getattr(raw_output, "answer_av_tags", None), card_id=card.id, side="a"
            )
            front_audio, back_audio, all_audio = split_card_side_audio(
                raw_q_audio, [], raw_a_audio, []
            )
            return {
                "available": True,
                "cardId": str(card.id),
                "cardOrd": int(getattr(card, "ord", 0) or 0) + 1,
                "sandboxFrontHtml": sb.question,
                "sandboxBackHtml": sb.answer,
                "sandboxBackOnlyHtml": back_only_html or sb.answer,
                "sandboxCss": sb.css,
                "sandboxHeadHtml": sb.head_html,
                "sandboxFonts": [dict(f) for f in sb.fonts],
                "sandboxMediaBaseUrl": http_base_url,
                "sandboxPreloadScripts": preload_scripts,
                "audioFiles": all_audio,
                "frontAudioFiles": front_audio,
                "backAudioFiles": back_audio,
                "sandboxQuestionAudioFiles": raw_q_audio,
                "sandboxAnswerAudioFiles": raw_a_audio,
            }
        except Exception:
            return {"available": False}

    def stop_audio(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Stops whatever ``aqt.sound`` is currently playing.

        离开复习界面（或复习组件卸载）时必须调用：音频由 Anki 的 AVPlayer
        播放，与前端界面生命周期无关，不显式停就会在首页继续响。
        """
        stopped = False
        try:
            import aqt.sound as sound

            player = getattr(sound, "av_player", None)
            if player is not None:
                for method_name in ("stop_and_clear_queue", "stop"):
                    method = getattr(player, method_name, None)
                    if callable(method):
                        method()
                        stopped = True
                        break
            if not stopped:
                fallback = getattr(sound, "stop", None)
                if callable(fallback):
                    fallback()
                    stopped = True
        except Exception:
            pass
        return {"stopped": stopped}

    def _get_media_dir(self, col) -> str:
        return get_media_dir(col)

    def _resolve_rich_html_and_audio(
        self,
        raw_html: str,
        media_dir: str,
        cloze_ord: int = 1,
        is_question_side: bool = False,
        strip_furigana_reading: bool = False,
    ) -> Tuple[str, List[str]]:
        """
        Preserves rich HTML (`<b>`, `<span style>`, `<table>`, `<img>`, etc.),
        extracts `[sound:xxx.mp3]` into an audio file list, rewrites relative `<img src="...">`
        to `file:///.../collection.media/...`, converts Japanese furigana brackets,
        and formats Cloze deletions (`{{c1::...}}`).
        """
        if not raw_html:
            return "", []

        audio_files: List[str] = []

        def _sound_replacer(match):
            fname = match.group(1).strip()
            if fname and fname not in audio_files:
                audio_files.append(fname)
            return ""

        processed = SOUND_TAG_RE.sub(_sound_replacer, raw_html)
        processed = convert_furigana_to_ruby(processed, strip_reading=strip_furigana_reading)
        processed = sanitize_card_fragment_html(processed, reveal_hints=not is_question_side)

        if media_dir:
            processed = resolve_media_img_src_for_webview(processed, media_dir)

        if "anki-io-rect" in processed:
            processed = restore_rendered_io_rects(processed)
        if "anki-io-rect" in processed and IO_RECT_SPAN_RE.search(processed):
            target_idx = str(max(1, cloze_ord))
            io_mode = "hide-one" if 'data-io-mode="hide-one"' in processed else "hide-all"

            def _io_rect_replacer(match):
                attrs_str, c_num, _c_ans, _c_hint = (
                    match.group(1),
                    match.group(2),
                    match.group(3),
                    match.group(4),
                )
                style_m = STYLE_ATTR_RE.search(attrs_str or "")
                pos_style = style_m.group(2).strip().rstrip(";") if style_m else "position:absolute"
                is_ellipse = 'data-io-shape="ellipse"' in (attrs_str or "")
                radius_css = "50%" if is_ellipse else "6px"
                if is_question_side:
                    if c_num == target_idx:
                        return (
                            f'<span class="anki-io-rect-resolved anki-io-target" data-io-rect="{c_num}" '
                            f'style="{pos_style};box-sizing:border-box;overflow:hidden;white-space:nowrap;'
                            f'background:#F59E0B;border:2px solid #FFFFFF;'
                            f'box-shadow:0 4px 14px rgba(245,158,11,0.45);border-radius:{radius_css};'
                            f'display:flex;align-items:center;justify-content:center;color:#FFFFFF;'
                            f'font-size:11px;font-weight:800;line-height:1;user-select:none;z-index:3;">'
                            f'? #{c_num}</span>'
                        )
                    if io_mode == "hide-all":
                        return (
                            f'<span class="anki-io-rect-resolved anki-io-masked" data-io-rect="{c_num}" '
                            f'style="{pos_style};box-sizing:border-box;overflow:hidden;white-space:nowrap;'
                            f'background:#334155;border:1.5px solid rgba(255,255,255,0.65);'
                            f'border-radius:{radius_css};display:flex;align-items:center;justify-content:center;'
                            f'color:rgba(255,255,255,0.78);font-size:10px;font-weight:700;line-height:1;'
                            f'user-select:none;z-index:2;">#{c_num}</span>'
                        )
                    return (
                        f'<span class="anki-io-rect-resolved anki-io-hidden" data-io-rect="{c_num}" '
                        f'style="{pos_style};box-sizing:border-box;opacity:0;pointer-events:none;"></span>'
                    )
                else:
                    if c_num == target_idx:
                        return (
                            f'<span class="anki-io-rect-resolved anki-io-revealed" data-io-rect="{c_num}" '
                            f'style="{pos_style};box-sizing:border-box;overflow:hidden;'
                            f'background:rgba(16,185,129,0.16);border:2px solid #10B981;'
                            f'box-shadow:0 0 0 2px rgba(16,185,129,0.22);border-radius:{radius_css};pointer-events:none;z-index:3;">'
                            f'<span style="position:absolute;top:-1px;left:-1px;background:#10B981;color:#FFFFFF;'
                            f'font-size:9px;font-weight:700;padding:1px 4px;border-radius:4px 0 4px 0;line-height:1.1;">'
                            f'#{c_num}</span></span>'
                        )
                    return (
                        f'<span class="anki-io-rect-resolved anki-io-other" data-io-rect="{c_num}" '
                        f'style="{pos_style};box-sizing:border-box;background:transparent;border:1px dashed rgba(148,163,184,0.55);'
                        f'border-radius:{radius_css};pointer-events:none;z-index:1;"></span>'
                    )

            processed = IO_RECT_SPAN_RE.sub(_io_rect_replacer, processed)

        if "{{c" in processed.lower():
            processed = render_cloze_html(
                processed, cloze_ord=cloze_ord, is_question_side=is_question_side
            )

        return processed.strip(), audio_files

    @staticmethod
    def _plain_text_summary(raw_html: str) -> str:
        return plain_text_of(raw_html)

    @staticmethod
    def _question_hides_body_without_script(raw_q_html: str) -> bool:
        """通用结构检测：正面含 ``<script>`` 且全部正文/媒体均藏在 ``hidden`` / ``display:none`` 容器内时返回 True。

        当模板把源文本放进隐藏节点、等待前端脚本填充空容器时，普通模式剥离 ``<script>`` 会只剩
        空白或外壳；此检测作为白名单之外的通用兜底，自动把这类卡型路由到安全沙盒。
        """
        if not raw_q_html or "<script" not in raw_q_html.lower():
            return False

        class _Probe(HTMLParser):
            _VOID = frozenset(
                {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
            )
            _MEDIA = frozenset({"img", "svg", "canvas", "video", "audio", "iframe", "object", "math"})
            _SKIP = frozenset({"script", "style", "noscript", "template"})

            def __init__(self) -> None:
                super().__init__(convert_charrefs=True)
                self.hidden_depth = 0
                self.skip_depth = 0
                self.has_visible_content = False
                self.has_hidden_content = False

            @staticmethod
            def _is_hidden_attrs(attrs) -> bool:
                for k, v in attrs:
                    kl = (k or "").lower()
                    if kl == "hidden":
                        return True
                    if kl == "style" and v and re.search(r"(?:^|;)\s*display\s*:\s*none\b", v, flags=re.I):
                        return True
                return False

            def handle_starttag(self, tag, attrs) -> None:
                tl = tag.lower()
                is_void = tl in self._VOID
                if tl in self._SKIP:
                    if not is_void:
                        self.skip_depth += 1
                    return
                if self.skip_depth > 0:
                    return
                if self.hidden_depth > 0:
                    if tl in self._MEDIA:
                        self.has_hidden_content = True
                    if not is_void:
                        self.hidden_depth += 1
                    return
                if self._is_hidden_attrs(attrs):
                    if tl in self._MEDIA:
                        self.has_hidden_content = True
                    if not is_void:
                        self.hidden_depth += 1
                    return
                if tl in self._MEDIA:
                    self.has_visible_content = True

            def handle_startendtag(self, tag, attrs) -> None:
                tl = tag.lower()
                if self.skip_depth > 0:
                    return
                if self.hidden_depth > 0 or self._is_hidden_attrs(attrs):
                    if tl in self._MEDIA:
                        self.has_hidden_content = True
                    return
                if tl in self._MEDIA:
                    self.has_visible_content = True

            def handle_endtag(self, tag) -> None:
                tl = tag.lower()
                if tl in self._SKIP:
                    if self.skip_depth > 0:
                        self.skip_depth -= 1
                    return
                if self.skip_depth > 0:
                    return
                if self.hidden_depth > 0:
                    self.hidden_depth -= 1

            def handle_data(self, data) -> None:
                if self.skip_depth > 0 or not data or not data.strip():
                    return
                if self.hidden_depth > 0:
                    self.has_hidden_content = True
                else:
                    self.has_visible_content = True

        try:
            probe = _Probe()
            probe.feed(raw_q_html)
            return (not probe.has_visible_content) and probe.has_hidden_content
        except Exception:
            return False

    @staticmethod
    def _detect_compat_suggestion(
        *,
        needs_sandbox: bool,
        mcq_payload: Any,
        has_model_script: bool,
        raw_q_text: str,
        raw_a_text: str,
        front_html: str,
        back_html: str,
        sandbox_q: str,
        sandbox_a: str,
        non_empty_field_count: int,
    ) -> Tuple[bool, str]:
        """High-precision detector signaling when a Track A card likely needs Sandbox Compat Mode."""
        if needs_sandbox or mcq_payload is not None:
            return False, ""
        if not (str(sandbox_q or "").strip() or str(sandbox_a or "").strip()):
            return False, ""

        if has_model_script:
            return True, "script"

        combined_raw = f"{raw_q_text or ''}\n{raw_a_text or ''}"
        if re.search(
            r"\bon(?:click|change|input|mouseover|mouseenter|keydown|keyup|load)\s*=",
            combined_raw,
            flags=re.I,
        ) or re.search(
            r"<(?:button|input|select|textarea|canvas|iframe)\b",
            combined_raw,
            flags=re.I,
        ):
            return True, "interactive"

        media_re = re.compile(
            r"<(?:img|svg|canvas|video|audio|math|iframe|object)\b|anki-io-wrap",
            flags=re.I,
        )
        sbx_q_has_content = bool(plain_text_of(sandbox_q) or media_re.search(sandbox_q or ""))
        front_has_content = bool(plain_text_of(front_html) or media_re.search(front_html or ""))
        if not front_has_content and sbx_q_has_content:
            return True, "empty_render"

        if non_empty_field_count >= 2:
            sbx_a_text = plain_text_of(sandbox_a)
            sbx_a_has_substantive = bool(len(sbx_a_text) >= 4 or media_re.search(sandbox_a or ""))
            back_has_content = bool(plain_text_of(back_html) or media_re.search(back_html or ""))
            if not back_has_content and sbx_a_has_substantive:
                return True, "empty_render"

        return False, ""

    @staticmethod
    def _template_needs_script_shim(model) -> bool:
        """模板正文高度依赖前端脚本生成（gData 选择题、Image Occlusion Enhanced、Enhanced Cloze、Cloze Overlapping、AnKing/AnkiHub、Migaku/Lapis/JPMN/anki-persistence、CSS 注入头部脚本、动态脚本加载等）时返回 True。

        这类模板把正文/选项/遮罩或解密逻辑交由前端脚本执行；默认渲染会剥掉
        ``<script>`` 导致空白、报错或只剩外壳，因此自动路由到安全沙盒执行。
        """
        try:
            css_blob = str(model.get("css") or "")
            if has_model_css_script(css_blob):
                return True
            parts = []
            for tmpl in (model.get("tmpls") or []):
                parts.append(str(tmpl.get("qfmt") or ""))
                parts.append(str(tmpl.get("afmt") or ""))
            blob = "".join(parts)
        except Exception:
            return False
        lowered = blob.lower()
        if "<script" not in lowered:
            return False
        model_name_lower = str(model.get("name") or "").lower()
        # 1. 选择题模板（gData 家族）
        if "gdata" in lowered:
            return True
        # 2. Image Occlusion Enhanced
        if "image-occlusion" in lowered or "image_occlusion" in lowered:
            return True
        if "image occlusion" in model_name_lower:
            return True
        # 3. Enhanced Cloze（2.1 v2 等点击逐空展开模板：正文藏在 #enhanced-cloze-content）
        if "enhanced-cloze-content" in lowered or "enhanced-clozes" in lowered:
            return True
        if "enhanced cloze" in model_name_lower:
            return True
        # 4. Cloze Overlapping（脚本渲染型重叠挖空：正文藏在 #cloze-original，运行时写入 #cloze-js-rendered）
        if "cloze-js-rendered" in lowered or "cloze-overlapping-config" in lowered:
            return True
        if "cloze overlapping" in model_name_lower:
            return True
        # 5. 运行时动态挂载外部/本地脚本（如 createElement('script') 拉取解密或渲染脚本）
        if _DYNAMIC_SCRIPT_LOADER_RE.search(blob):
            return True
        # 6. AnKing / AnkiHub / One-by-One Cloze 等欧美重度医学/交互挖空模板
        if any(
            marker in lowered
            for marker in (
                "anking",
                "ankihub",
                "onebyone",
                "one-by-one",
                "revealnextcloze",
                "reveal-next-cloze",
                "specialfields",
            )
        ) or any(marker in model_name_lower for marker in ("anking", "ankihub")):
            return True
        # 7. Migaku / JPMN / Lapis / anki-persistence 等语言学习交互脚本模板
        if any(
            marker in lowered
            for marker in (
                "anki-persistence",
                "persistence.isavailable",
                "jpmn",
                "migaku",
                "lapis",
            )
        ) or any(marker in model_name_lower for marker in ("jpmn", "migaku", "lapis")):
            return True
        return False

    def _serialize_review_card(
        self,
        col,
        cid: int,
        lang: str = "zh-CN",
        is_preview_only: bool = False,
    ) -> Optional[Dict[str, Any]]:
        try:
            card = col.get_card(int(cid))
            note = card.note()
            deck = col.decks.get(card.did, default=False) or {"id": card.did, "name": "Default"}
            media_dir = self._get_media_dir(col)

            model = note.note_type() if hasattr(note, "note_type") else {"id": 1, "name": "Basic", "type": 0}
            notetype_id = str(model.get("id") or getattr(note, "mid", 1) or 1)
            is_cloze = bool(model.get("type") == 1)
            cloze_ord = int(getattr(card, "ord", 0)) + 1
            http_base_url = get_media_http_base_url(self.mw)

            batch_cache = getattr(self, "_active_batch_cache", None)
            model_meta_cache: Optional[Dict[str, Any]] = None
            if batch_cache is not None:
                model_key = f"{notetype_id}|{media_dir}|{http_base_url}"
                model_meta_cache = batch_cache.get(model_key)
                if model_meta_cache is None:
                    model_meta_cache = {}
                    batch_cache[model_key] = model_meta_cache

            # Bug #5: Expose cardType ('new' | 'learning' | 'review') so frontend decrements dueNew vs dueReview accurately
            card_type_code = int(getattr(card, "type", 0))
            card_type_str = "new" if card_type_code == 0 else ("learning" if card_type_code in (1, 3) else "review")

            fields_dict = dict(note.items())
            field_keys = list(fields_dict.keys())
            # 原生 Image Occlusion 的第一个字段是 Occlusion（SVG 覆盖层），
            # 底图在 Image 字段。按 field_keys[0] 直出只会显示几个黑矩形。
            io_front, io_back, io_title = render_native_image_occlusion(note)
            # 背面正文一律交给 Anki 模板引擎，取 fields[1] 会让多字段卡包的
            # 拓展字段（释义 / 例句 / 词源 / 柯林斯…）在背诵界面整段消失。
            # Cloze 与原生遮挡卡例外：它们的 frontAnswerHtml 已经负责补全/揭底，
            # 再叠一份完整答案会让同一句话在翻转时出现两次。
            raw_output = None
            if hasattr(card, "render_output"):
                try:
                    raw_output = card.render_output()
                except Exception:
                    raw_output = None

            _card_model = model
            if model_meta_cache is not None and "is_custom_cloze" in model_meta_cache:
                use_custom_cloze = bool(
                    is_cloze
                    and not io_front
                    and raw_output is not None
                    and model_meta_cache["is_custom_cloze"]
                )
            else:
                is_custom_cloze_model = is_custom_styled_cloze_model(_card_model)
                if model_meta_cache is not None:
                    model_meta_cache["is_custom_cloze"] = is_custom_cloze_model
                use_custom_cloze = bool(
                    is_cloze
                    and not io_front
                    and raw_output is not None
                    and is_custom_cloze_model
                )

            native = (
                render_native_card_sides(
                    card, media_dir, strip_front_side=True, raw_output=raw_output
                )
                if use_custom_cloze
                else (
                    NativeRender("", "", [], [], "")
                    if (io_front or is_cloze or raw_output is None)
                    else render_native_card_sides(
                        card, media_dir, strip_front_side=False, raw_output=raw_output
                    )
                )
            )
            native_back, native_back_audio, native_back_css = (
                native.answer,
                native.answer_audio,
                native.css,
            )
            # 正面用「保留 display:none」的样式表：柯林斯这类词库模板把详解、扩展例句
            # 和 {{hint}} 内容默认藏起来，原生正面只显示入口；背面才需要揭开它们。
            native_front_css = native.question_css or native_back_css
            native_front_answer, native_back_only, custom_cloze_replace = ("", "", True)
            if use_custom_cloze:
                _raw_ans_val = getattr(raw_output, "answer_text", "") or ""
                if callable(_raw_ans_val):
                    _raw_ans_val = _raw_ans_val()
                native_front_answer, native_back_only, custom_cloze_replace = (
                    split_native_cloze_answer(
                        sanitize_rendered_card_html(
                            str(_raw_ans_val or ""), reveal_hints=True
                        ),
                        native.question,
                    )
                )

            if io_front:
                # 上方 frontAnswerHtml 已直接揭开遮罩并高亮绿色答案框；
                # 下方 back_raw 只放「背面额外 / 注释」等补充字段，绝不重复输出第二张裸底图。
                front_raw = io_front
                back_raw = extract_native_io_extra_html(note)
            else:
                # 正面取“模板真正显示的那个字段”——第一个字段未必是它。
                # eggrolls-JLPT10k 把 NoteID 排在第一位，按 fields[0] 直出就是一串 uuid。
                front_key = (
                    resolve_front_field_name(fields_dict, native.question, card)
                    if native.question
                    else (field_keys[0] if field_keys else "")
                )
                if (
                    is_cloze
                    and fields_dict
                    and not CLOZE_RE.search(fields_dict.get(front_key, "") or "")
                ):
                    cloze_key = next(
                        (
                            k
                            for k, v in fields_dict.items()
                            if CLOZE_RE.search(str(v or ""))
                        ),
                        "",
                    )
                    if cloze_key:
                        front_key = cloze_key
                front_raw = fields_dict.get(front_key, "") if front_key else ""
                if use_custom_cloze:
                    back_raw = style_native_cloze_spans(
                        native_back_only or native_front_answer or native.question,
                        is_question_side=False,
                    )
                else:
                    back_raw = native.answer or (
                        fields_dict.get(field_keys[1], "") if len(field_keys) > 1 else ""
                    )
                    # HSK1-6 等卡包在字段中存了 Phiên âm / Tiếng Việt，但背面模板只写了图片与词典表；
                    # 若背面未出现越南语释义，将其补在背面顶部，保证翻面即可看到核心拼音与释义。
                    if "Tiếng Việt" in fields_dict and fields_dict["Tiếng Việt"].strip():
                        tv_val = fields_dict["Tiếng Việt"].strip()
                        pa_val = fields_dict.get("Phiên âm", "").strip()
                        if 'class="Tiếng Việt"' not in (back_raw or "") and "class='Tiếng Việt'" not in (back_raw or ""):
                            header_parts = []
                            if pa_val:
                                header_parts.append(f'<div class="Phiên âm">{pa_val}</div>')
                            header_parts.append(f'<div class="Tiếng Việt"><b>{tv_val}</b></div>')
                            back_raw = "".join(header_parts) + (back_raw or "")

            front_plain_probe = plain_text_of(front_raw)
            native_q_plain = plain_text_of(native.question) if native.question else ""
            # 当正面模板本身包含结构化排版或样式（如蓝宝书正面的连接方式与例句、CGW 题干、蛋卷词条等），
            # 且与当前卡片正面字段对应时，正面 HTML 同样走 Anki 模板渲染并挂载作用域样式表，
            # 保证学习模式未翻面与已翻面都与编辑器预览、原生 Anki 完全一致。
            use_native_question_html = bool(
                not io_front
                and not is_cloze
                and native.question
                and (
                    (
                        front_plain_probe
                        and (
                            front_plain_probe in native_q_plain
                            or front_plain_probe.lstrip("～〜~- ").strip() in native_q_plain
                        )
                    )
                    or (
                        not front_plain_probe
                        and "<img" in (front_raw or "").lower()
                        and "<img" in native.question.lower()
                    )
                )
                and (native_back_css or "<" in native.question)
            )

            show_front_ruby = "<ruby" in (native.question or "").lower()
            if use_custom_cloze:
                front_source_q = style_native_cloze_spans(
                    native.question, is_question_side=True
                )
                front_source_a = style_native_cloze_spans(
                    native_front_answer or native.question, is_question_side=False
                )
                front_rich_q, front_audio = self._resolve_rich_html_and_audio(
                    front_source_q,
                    media_dir,
                    cloze_ord=cloze_ord,
                    is_question_side=True,
                    strip_furigana_reading=(not show_front_ruby and bool(native.question)),
                )
                front_rich_a, _ = self._resolve_rich_html_and_audio(
                    front_source_a,
                    media_dir,
                    cloze_ord=cloze_ord,
                    is_question_side=False,
                    strip_furigana_reading=False,
                )
                if native_front_css:
                    front_rich_q = wrap_card_with_styles(
                        front_rich_q, native_front_css, front=True
                    )
                    front_rich_a = wrap_card_with_styles(
                        front_rich_a, native_front_css, front=True
                    )
                replace_front_on_flip = custom_cloze_replace
            else:
                front_source_html = native.question if use_native_question_html else front_raw
                front_rich_q, front_audio = self._resolve_rich_html_and_audio(
                    front_source_html,
                    media_dir,
                    cloze_ord=cloze_ord,
                    is_question_side=True,
                    strip_furigana_reading=(not show_front_ruby and bool(native.question)),
                )
                front_rich_a, _ = self._resolve_rich_html_and_audio(
                    front_source_html,
                    media_dir,
                    cloze_ord=cloze_ord,
                    is_question_side=False,
                    strip_furigana_reading=False,
                )
                if use_native_question_html and native_back_css:
                    front_rich_q = wrap_card_with_styles(front_rich_q, native_front_css, front=True)
                    front_rich_a = wrap_card_with_styles(front_rich_a, native_front_css, front=True)

                replace_front_on_flip = resolve_replace_front_on_flip(
                    card,
                    front_plain_probe,
                    native.answer,
                    is_cloze=bool(is_cloze),
                    is_image_occlusion=bool(io_front),
                )

            # Chinese Grammar Wiki (CGW-ValidExample / CGW-InvalidExample) 在正面模板顶部有
            # `<div class="header">Is this sentence grammatically correct?</div>` 提问提示语，
            # 仅取 `中文` 字段会丢失题目要求；将其提取并挂在正面题干上方。
            if native.question and not io_front and not is_cloze and not use_native_question_html:
                hdr_m = re.search(
                    r'<div\b[^>]*\bclass\s*=\s*["\']?header["\']?[^>]*>([\s\S]*?)</div\s*>',
                    native.question,
                    flags=re.I,
                )
                if hdr_m:
                    hdr_plain = plain_text_of(hdr_m.group(1))
                    if hdr_plain and hdr_plain != front_plain_probe and hdr_plain not in front_plain_probe:
                        hdr_badge = (
                            f'<div class="text-[13px] font-medium text-[#8E8E93] mb-1.5">'
                            f"{html.escape(hdr_plain)}</div>"
                        )
                        front_rich_q = hdr_badge + front_rich_q
                        front_rich_a = hdr_badge + front_rich_a

            back_rich, back_audio = self._resolve_rich_html_and_audio(
                back_raw, media_dir, cloze_ord=cloze_ord, is_question_side=False
            )
            raw_q_audio = (
                extract_av_tokens(
                    getattr(raw_output, "question_av_tags", None),
                    card_id=card.id,
                    side="q",
                )
                if raw_output is not None
                else []
            )
            raw_a_audio = (
                extract_av_tokens(
                    getattr(raw_output, "answer_av_tags", None),
                    card_id=card.id,
                    side="a",
                )
                if raw_output is not None
                else []
            )
            # 内置 Cloze 题面音频可能在 `{{c1::[sound:...]}}` 里：若渲染明确把它放进答案侧而非题面侧，不要提前在正面播放造成剧透
            answer_only_from_render = [f for f in raw_a_audio if f not in raw_q_audio]
            effective_parsed_front_audio = (
                [f for f in front_audio if f not in answer_only_from_render]
                if (is_cloze and answer_only_from_render)
                else front_audio
            )
            front_audio_files, back_audio_files, all_audio = split_card_side_audio(
                raw_q_audio if (is_cloze and raw_q_audio) else native.question_audio,
                effective_parsed_front_audio,
                raw_a_audio if (is_cloze and raw_a_audio) else native_back_audio,
                back_audio,
            )
            # 模板 HTML 与模板 CSS 必须成对出现：只搬 HTML 会让卡包背面变成无样式纯文本
            back_rich = wrap_card_with_styles(back_rich, native_back_css)

            for fk in field_keys[2:]:
                fv = fields_dict.get(fk, "")
                if fv and "[sound:" in fv.lower():
                    for match in SOUND_TAG_RE.finditer(fv):
                        fname = match.group(1).strip()
                        if fname and fname not in all_audio:
                            all_audio.append(fname)

            parsed = self._extract_structured_fields(
                front_raw,
                back_raw,
                front_rich_q,
                front_rich_a,
                back_rich,
                fields_dict,
                media_dir,
                is_cloze,
                lang,
                plain_override=io_title,
                native_question=native.question,
                has_native_answer=bool(native.answer),
                is_image_occlusion=bool(io_front),
            )

            predictions = self._predict_intervals(col, card, lang)

            rev_row = col.db.first(
                "SELECT count(*), max(id) FROM revlog WHERE cid = ? AND type < 4 AND ease > 0", card.id
            )
            reps_count = int(rev_row[0] or card.reps or 0) if rev_row else int(card.reps or 0)
            last_rev_ms = int(rev_row[1] or 0) if rev_row else 0
            last_review_text = self._format_relative_days(last_rev_ms, lang)

            history_rows = col.db.all(
                "SELECT id, ease, ivl FROM revlog WHERE cid = ? AND type < 4 AND ease > 0 ORDER BY id DESC LIMIT 8",
                card.id,
            )
            history = []
            for h_id, h_ease, h_ivl in history_rows:
                dt = time.localtime(h_id / 1000.0)
                date_str = f"{dt.tm_mon}月{dt.tm_mday}日" if lang == "zh-CN" else f"{dt.tm_mon}/{dt.tm_mday}"
                is_remembered = (h_ease or 0) > 1
                ivl_str = self._format_ivl(h_ivl, lang)
                status_word = ("记得" if is_remembered else "遗忘") if lang == "zh-CN" else ("Good" if is_remembered else "Again")
                history.append({
                    "id": str(h_id),
                    "date": date_str,
                    "remembered": is_remembered,
                    "label": f"{status_word} · {ivl_str}",
                })

            memory = getattr(card, "memory_state", None)
            stability = (
                round(float(memory.stability), 1)
                if memory and hasattr(memory, "stability")
                else float(max(1, card.ivl or 4))
            )
            difficulty = (
                round(float(memory.difficulty), 1)
                if memory and hasattr(memory, "difficulty")
                else 5.0
            )

            sandbox_render = (
                SandboxRender("", "", "", "")
                if (io_front or raw_output is None)
                else render_sandbox_card_sides(
                    card,
                    media_dir,
                    http_base_url=http_base_url,
                    raw_output=raw_output,
                    col=col,
                )
            )
            if sandbox_render.question or sandbox_render.answer:
                if model_meta_cache is not None and "preload_scripts" in model_meta_cache:
                    sandbox_preload_scripts = list(model_meta_cache["preload_scripts"])
                else:
                    sandbox_preload_scripts = find_sandbox_preload_scripts(
                        model,
                        media_dir,
                        http_base_url=http_base_url,
                        include_builtin_jquery=bool(http_base_url),
                    )
                    if model_meta_cache is not None:
                        model_meta_cache["preload_scripts"] = list(sandbox_preload_scripts)
            else:
                sandbox_preload_scripts = []
            raw_q_text = ""
            if raw_output is not None:
                _rq = getattr(raw_output, "question_text", "") or ""
                if callable(_rq):
                    _rq = _rq()
                raw_q_text = str(_rq or "")

            if model_meta_cache is not None and "has_model_script_base" in model_meta_cache:
                has_model_script_base = bool(model_meta_cache["has_model_script_base"])
            else:
                has_model_script_base = bool(model_has_script_code(model))
                if model_meta_cache is not None:
                    model_meta_cache["has_model_script_base"] = has_model_script_base

            has_model_script = bool(
                has_model_script_base
                or sandbox_render.head_html
                or "<script" in raw_q_text.lower()
            )
            has_opaque_ciphertext_field = bool(
                has_model_script
                and (
                    looks_like_opaque_ciphertext(parsed["frontPlain"])
                    or looks_like_opaque_ciphertext(parsed["meaningPlain"])
                    or any(
                        looks_like_opaque_ciphertext(str(v or ""))
                        for k, v in fields_dict.items()
                        if k.strip().lower() not in METADATA_FIELD_LOWER
                    )
                )
            )

            script_renders_empty_front = bool(
                "<script" in raw_q_text.lower()
                and not plain_text_of(native.question)
                and not re.search(
                    r"<(?:img|svg|canvas|video|audio|iframe|object|math)\b",
                    native.question or "",
                    flags=re.I,
                )
                and any(plain_text_of(v) for v in fields_dict.values())
            )

            if model_meta_cache is not None and "needs_script_shim" in model_meta_cache:
                needs_script_shim = bool(model_meta_cache["needs_script_shim"])
            else:
                needs_script_shim = bool(self._template_needs_script_shim(model))
                if model_meta_cache is not None:
                    model_meta_cache["needs_script_shim"] = needs_script_shim

            mcq_mode = None if io_front else detect_mcq_mode(model)
            mcq_payload = (
                parse_mcq_fields(
                    fields_dict,
                    mcq_mode,
                    media_dir=media_dir,
                    resolve_rich_fn=lambda raw_frag, mdir: self._resolve_rich_html_and_audio(
                        raw_frag, mdir, is_question_side=False
                    ),
                )
                if mcq_mode
                else None
            )

            raw_a_text = str(getattr(raw_output, "answer_text", "") or "") if raw_output is not None else ""
            has_type_answer = bool(
                "[[type:" in (raw_q_text or "").lower()
                or "[[type:" in raw_a_text.lower()
            )

            needs_sandbox = (
                False
                if mcq_payload is not None
                else bool(
                    (
                        needs_script_shim
                        or has_type_answer
                        or self._question_hides_body_without_script(raw_q_text)
                        or script_renders_empty_front
                        or bool(sandbox_render.head_html)
                        or has_opaque_ciphertext_field
                    )
                    and (sandbox_render.question or sandbox_render.answer)
                )
            )

            front_plain_out = parsed["frontPlain"]
            reading_out = parsed["reading"]
            meaning_plain_out = parsed["meaningPlain"]
            etymology_out = parsed["etymology"]
            example_out = parsed["example"]
            extra_hint_out = parsed["extraHint"]
            front_html_out = parsed["frontHtml"]
            front_answer_html_out = parsed["frontAnswerHtml"]
            back_html_out = parsed["backHtml"]
            # Avoid duplicating large identical front HTML across both frontHtml & frontAnswerHtml
            # (ReviewerView falls back to frontHtml whenever frontAnswerHtml is empty).
            if (
                front_answer_html_out
                and front_answer_html_out == front_html_out
                and len(front_answer_html_out) > 2048
                and "anki-io-wrap" not in front_html_out
            ):
                front_answer_html_out = ""
            if has_model_script:
                placeholder = encrypted_card_placeholder(lang)
                placeholder_html = (
                    f'<div class="text-[13px] text-[var(--text-secondary)]">'
                    f"{html.escape(placeholder)}</div>"
                )
                if looks_like_opaque_ciphertext(front_plain_out) or (
                    has_opaque_ciphertext_field and not front_plain_out
                ):
                    front_plain_out = placeholder
                if looks_like_opaque_ciphertext(front_html_out) or (
                    has_opaque_ciphertext_field and not plain_text_of(front_html_out)
                ):
                    front_html_out = placeholder_html
                if looks_like_opaque_ciphertext(front_answer_html_out) or (
                    has_opaque_ciphertext_field and not plain_text_of(front_answer_html_out)
                ):
                    front_answer_html_out = placeholder_html
                if looks_like_opaque_ciphertext(meaning_plain_out):
                    meaning_plain_out = ""
                if looks_like_opaque_ciphertext(back_html_out):
                    back_html_out = ""
                if looks_like_opaque_ciphertext(reading_out):
                    reading_out = ""
                if looks_like_opaque_ciphertext(etymology_out):
                    etymology_out = ""
                if looks_like_opaque_ciphertext(example_out):
                    example_out = ""
                if looks_like_opaque_ciphertext(extra_hint_out):
                    extra_hint_out = ""

            non_empty_field_count = sum(
                1 for v in fields_dict.values() if plain_text_of(str(v or "")) or "<img" in str(v or "").lower()
            )
            compat_suggested, compat_suggest_reason = self._detect_compat_suggestion(
                needs_sandbox=needs_sandbox,
                mcq_payload=mcq_payload,
                has_model_script=has_model_script,
                raw_q_text=raw_q_text,
                raw_a_text=raw_a_text,
                front_html=front_html_out,
                back_html=back_html_out,
                sandbox_q=sandbox_render.question or "",
                sandbox_a=sandbox_render.answer or "",
                non_empty_field_count=non_empty_field_count,
            )

            sibling_cids = (
                [int(x) for x in note.card_ids()]
                if (is_cloze and not io_front and hasattr(note, "card_ids"))
                else []
            )
            cloze_sibling_count = len(sibling_cids) if len(sibling_cids) > 1 else 1
            cloze_card_index = (
                sibling_cids.index(int(card.id)) + 1
                if cloze_sibling_count > 1 and int(card.id) in sibling_cids
                else 1
            )

            return {
                "id": str(card.id),
                "noteId": str(note.id),
                "notetypeId": notetype_id,
                "noteTypeName": str(model.get("name", "Basic")),
                "isCloze": is_cloze,
                "cardOrd": cloze_ord,
                "clozeCardIndex": cloze_card_index,
                "clozeSiblingCount": cloze_sibling_count,
                "cardType": card_type_str,
                "isPreviewOnly": is_preview_only,
                "deckId": str(deck["id"]),
                "deckName": deck["name"].split("::")[-1],
                "fullDeckName": deck["name"],
                "front": front_plain_out,
                "reading": reading_out,
                "meaning": meaning_plain_out,
                "etymology": etymology_out,
                "example": example_out,
                "extraHint": extra_hint_out,
                "frontHtml": front_html_out,
                "frontAnswerHtml": front_answer_html_out,
                "backHtml": back_html_out,
                "replaceFrontOnFlip": replace_front_on_flip,
                "sandboxFrontHtml": sandbox_render.question,
                "sandboxBackHtml": sandbox_render.answer,
                "sandboxCss": sandbox_render.css,
                "sandboxHeadHtml": sandbox_render.head_html,
                "sandboxFonts": [dict(f) for f in sandbox_render.fonts],
                "sandboxMediaBaseUrl": http_base_url,
                "sandboxPreloadScripts": sandbox_preload_scripts,
                "needsSandbox": needs_sandbox,
                "compatSuggested": compat_suggested,
                "compatSuggestReason": compat_suggest_reason,
                **({"mcq": mcq_payload} if mcq_payload is not None else {}),
                "audioFiles": all_audio,
                "frontAudioFiles": front_audio_files,
                "backAudioFiles": back_audio_files,
                "sandboxQuestionAudioFiles": raw_q_audio,
                "sandboxAnswerAudioFiles": raw_a_audio,
                "fields": fields_dict,
                "fieldOrder": field_keys,
                "tags": list(note.tags),
                "reps": reps_count,
                "cardReps": int(getattr(card, "reps", 0) or 0),
                "cardMod": int(getattr(card, "mod", 0) or 0),
                "lapses": int(card.lapses or 0),
                "intervalDays": int(card.ivl or 0),
                "stability": stability,
                "difficulty": difficulty,
                "lastReviewText": last_review_text,
                "suspended": card.queue == -1,
                "buried": card.queue in (-2, -3),
                "flags": int(card.flags & 7),
                "predictions": predictions,
                "history": history,
            }
        except Exception as exc:
            self._last_serialize_error = f"{type(exc).__name__}: {exc}"
            return None

    def _extract_structured_fields(
        self,
        front_raw: str,
        back_raw: str,
        front_rich_q: str,
        front_rich_a: str,
        back_rich: str,
        fields_dict: Dict[str, str],
        media_dir: str,
        is_cloze: bool,
        lang: str = "zh-CN",
        plain_override: str = "",
        native_question: str = "",
        has_native_answer: bool = False,
        is_image_occlusion: bool = False,
    ) -> Dict[str, str]:
        empty_front = "未命名卡片" if lang == "zh-CN" else "Untitled Card"
        empty_back = "（点击编辑补充背面释义）" if lang == "zh-CN" else "(Click to add back content)"
        front_plain = plain_override or self._plain_text_summary(front_raw) or empty_front
        back_plain = self._plain_text_summary(back_raw)

        etymology_raw = (
            fields_dict.get("词源")
            or fields_dict.get("字源")
            or fields_dict.get("Etymology")
            or ""
        )
        example_raw = fields_dict.get("例句") or fields_dict.get("Example") or ""
        hint_raw = (
            fields_dict.get("提示")
            or fields_dict.get("Hint")
            or fields_dict.get("Back Extra")
            or fields_dict.get("背面额外")
            or fields_dict.get("背面額外")
            or ""
        )
        reading_raw = (
            fields_dict.get("读音")
            or fields_dict.get("音标")
            or fields_dict.get("Reading")
            or fields_dict.get("Phonetic")
            or ""
        )

        reading_plain = self._plain_text_summary(reading_raw)
        # 若模板正面存在，仅当音标/读音原本就出现在正面模板中（如 GRE 红宝书正面含 {{音标}}）才在正面展示，
        # 避免未翻面时提前剧透背面读音，或重复展示正文中已有的读音。
        if reading_plain:
            if reading_plain == front_plain or reading_plain in front_plain:
                reading_plain = ""
            elif native_question and reading_plain not in plain_text_of(native_question):
                reading_plain = ""

        # 若正面或背面已由 Anki 原生模板引擎完整渲染，已在模板里出现的词源/例句/提示
        # 不再重复追加到卡片底部徽标区（避免“同事名录”等正面模板含 `{{提示}}` 时翻面重复两次）。
        native_q_summary = self._plain_text_summary(native_question) if native_question else ""
        if (has_native_answer and back_plain) or native_q_summary:
            etym_probe = self._plain_text_summary(etymology_raw) if etymology_raw else ""
            if etym_probe and ((has_native_answer and etym_probe in back_plain) or etym_probe in native_q_summary):
                etymology_raw = ""
            ex_probe = self._plain_text_summary(example_raw) if example_raw else ""
            if ex_probe and ((has_native_answer and ex_probe in back_plain) or ex_probe in native_q_summary):
                example_raw = ""
            hint_probe = self._plain_text_summary(hint_raw) if hint_raw else ""
            if hint_probe and ((has_native_answer and hint_probe in back_plain) or hint_probe in native_q_summary):
                hint_raw = ""

        if is_image_occlusion:
            # 原生图片遮挡卡的「背面额外 / 注释」已由 extract_native_io_extra_html 汇总至 backHtml，
            # 不再重复追加到底部 extraHint 徽标区；无额外字段时答案区留空，仅展示上方揭底图。
            hint_raw = ""

        etymology_html, _ = self._resolve_rich_html_and_audio(etymology_raw, media_dir)
        example_html, _ = self._resolve_rich_html_and_audio(example_raw, media_dir)
        hint_html, _ = self._resolve_rich_html_and_audio(hint_raw, media_dir)

        return {
            "frontPlain": front_plain,
            "meaningPlain": (
                back_plain
                if is_image_occlusion
                else (back_plain if back_plain else (front_plain if is_cloze else empty_back))
            ),
            "frontHtml": front_rich_q or front_plain,
            "frontAnswerHtml": front_rich_a or front_rich_q or front_plain,
            "backHtml": (
                back_rich
                if is_image_occlusion
                else (back_rich if back_rich else (front_rich_a if is_cloze else ""))
            ),
            "reading": reading_plain,
            "etymology": etymology_html,
            "example": example_html,
            "extraHint": hint_html,
        }

    def _predict_intervals(self, col, card, lang: str = "zh-CN") -> Dict[str, str]:
        """Queries Anki 26.x backend for exact FSRS next state labels."""
        if lang == "zh-CN":
            default_preds = {"again": "10分钟后", "hard": "2天后", "good": "4天后", "easy": "9天后"}
        elif lang == "zh-TW":
            default_preds = {"again": "10分鐘後", "hard": "2天後", "good": "4天後", "easy": "9天後"}
        elif lang == "en":
            default_preds = {"again": "in 10m", "hard": "in 2d", "good": "in 4d", "easy": "in 9d"}
        else:
            default_preds = {"again": "10m", "hard": "2d", "good": "4d", "easy": "9d"}
        try:
            states = col._backend.get_scheduling_states(card.id)
            labels = list(col._backend.describe_next_states(states))
            if len(labels) >= 4:
                return {
                    "again": self._localize_interval_label(labels[0], lang),
                    "hard": self._localize_interval_label(labels[1], lang),
                    "good": self._localize_interval_label(labels[2], lang),
                    "easy": self._localize_interval_label(labels[3], lang),
                }
        except Exception:
            pass
        return default_preds

    def _attach_native_next_card(
        self, resp: Dict[str, Any], col, data: Dict[str, Any], lang: str
    ) -> None:
        if not bool(data.get("fetchNextNative", False)):
            return
        scope_deck_id = data.get("scopeDeckId") or "all"
        raw_excludes = data.get("excludeCardIds") or []
        exclude_set = {
            int(str(c).strip())
            for c in raw_excludes
            if str(c or "").strip().isdigit()
        }
        next_cids = self._native_queued_cids(
            col, scope_deck_id, max(2, len(exclude_set) + 2)
        )
        if next_cids is not None:
            filtered_next = [c for c in next_cids if c not in exclude_set]
            resp["nativeNextResolved"] = True
            if filtered_next:
                resp["nextCard"] = self._serialize_review_card(
                    col, filtered_next[0], lang, False
                )
                if len(filtered_next) > 1:
                    prefetch = self._serialize_review_card(
                        col, filtered_next[1], lang, False
                    )
                    if prefetch is not None:
                        resp["prefetchCard"] = prefetch
            else:
                resp["nextCard"] = None
            native_rem = self._count_native_remaining(col, scope_deck_id)
            if native_rem is not None:
                resp["nativeRemainingCount"] = native_rem

    def answer_card(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Submits an FSRS rating (1=Again/Forgot, 2=Hard, 3=Good/Remembered, 4=Easy) to mw.col.sched.

        Enforces:
          1. Idempotency via `answerToken` (prevents duplicate revlog writes on double-submit).
          2. Optimistic concurrency via optional `expectedReps` (does NOT reject on `card.mod`
             changes caused by editing note fields, tags, deck, or flags during review).
          3. Verified-unwritten retry guard on `not at top of queue` (never retries if first call committed).
          4. Optional same-RTT native next-card fetch (`fetchNextNative=True`) aligned with Anki v3 scheduler,
             including stale-response recovery so the reviewer can never deadlock on an edited/already-rated card.
        """
        col = self.col
        if col is None or data.get("isPreviewOnly"):
            return {"answered": True, "cardId": data.get("cardId"), "rating": data.get("ease", 3), "previewOnly": True}

        refresh_scheduler_if_needed(col)

        card_id = int(data["cardId"])
        ease = int(data.get("ease", 3))
        elapsed_ms = int(data.get("elapsedMs", 4000))
        lang = data.get("language") or self._get_lang()
        answer_token = str(data.get("answerToken") or "").strip()
        cache_key = (id(col), answer_token) if answer_token else None

        if cache_key is not None and cache_key in self._processed_answers:
            cached = dict(self._processed_answers[cache_key])
            cached["duplicateIgnored"] = True
            return cached

        card = col.get_card(card_id)
        before_reps = int(getattr(card, "reps", 0) or 0)
        before_mod = int(getattr(card, "mod", 0) or 0)

        expected_reps = data.get("expectedReps")
        if expected_reps is not None:
            try:
                if before_reps != int(expected_reps):
                    stale_resp: Dict[str, Any] = {
                        "answered": False,
                        "stale": True,
                        "cardId": str(card_id),
                        "ease": ease,
                        "error": "Card was already answered",
                    }
                    self._attach_native_next_card(stale_resp, col, data, lang)
                    return stale_resp
            except (TypeError, ValueError):
                pass

        try:
            from anki.scheduler.v3 import CardAnswer
            rating_map = {
                1: CardAnswer.AGAIN,
                2: CardAnswer.HARD,
                3: CardAnswer.GOOD,
                4: CardAnswer.EASY,
            }
            native_rating = rating_map.get(ease, CardAnswer.GOOD)

            # Anki 26 的 build_answer 会读 card.timer_started 计算答题耗时；
            # 没启动计时器时该值为 None，cards.py 的 time_taken 会直接抛 TypeError。
            def _build_and_submit(target_card: Any) -> None:
                if hasattr(target_card, "start_timer"):
                    target_card.start_timer()
                states = col._backend.get_scheduling_states(target_card.id)
                answer = col.sched.build_answer(card=target_card, states=states, rating=native_rating)
                answer.milliseconds_taken = min(max(elapsed_ms, 500), 60000)
                col.sched.answer_card(answer)

            try:
                _build_and_submit(card)
            except Exception as first_err:
                # Anki v3 Rust scheduler caches the queue from `get_queued_cards()` and rejects
                # out-of-order answers with `InvalidInput("not at top of queue")`, which also
                # clears the stale cached queue. Verify the first call did NOT write to SQLite
                # before compensating `sched.reps` and retrying once.
                if "not at top of queue" not in str(first_err).lower():
                    raise
                fresh_card = col.get_card(card_id)
                fresh_reps = int(getattr(fresh_card, "reps", 0) or 0)
                fresh_mod = int(getattr(fresh_card, "mod", 0) or 0)
                if fresh_reps == before_reps and fresh_mod == before_mod:
                    if hasattr(col.sched, "reps") and isinstance(getattr(col.sched, "reps", None), int) and col.sched.reps > 0:
                        col.sched.reps -= 1
                    _build_and_submit(fresh_card)
        except Exception as e:
            # Never report a rating as recorded when the native scheduler failed:
            # the card would silently vanish from the queue without a revlog row.
            return {
                "answered": False,
                "cardId": str(card_id),
                "ease": ease,
                "error": str(e),
            }

        updated_queue = None
        updated_type = None
        updated_due = None
        predictions = None
        try:
            refreshed = col.get_card(card_id)
            if refreshed is not None:
                updated_queue = int(getattr(refreshed, "queue", 0) or 0)
                updated_type = int(getattr(refreshed, "type", 0) or 0)
                updated_due = int(getattr(refreshed, "due", 0) or 0)
                if updated_queue in (1, 3):
                    predictions = self._predict_intervals(col, refreshed, lang)
        except Exception:
            pass

        resp: Dict[str, Any] = {
            "answered": True,
            "cardId": str(card_id),
            "ease": ease,
            "elapsedMs": elapsed_ms,
        }
        if updated_queue is not None:
            resp["updatedQueue"] = updated_queue
            resp["updatedType"] = updated_type
            resp["updatedDue"] = updated_due
        if predictions is not None:
            resp["predictions"] = predictions

        self._attach_native_next_card(resp, col, data, lang)

        if cache_key is not None:
            self._processed_answers[cache_key] = dict(resp)
            while len(self._processed_answers) > 512:
                self._processed_answers.popitem(last=False)

        return resp

    def undo_last_action(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Executes instant native undo via mw.col.undo()."""
        lang = (data or {}).get("language") or self._get_lang()
        col = self.col
        if col is None:
            if lang == "zh-CN":
                msg = "已撤销上一次评分"
            elif lang == "zh-TW":
                msg = "已撤銷上一次評分"
            else:
                msg = "Undid last rating"
            return {"undone": True, "label": msg}

        status = col.undo_status()
        if not status.undo:
            if lang == "zh-CN":
                msg = "当前没有可撤销的操作"
            elif lang == "zh-TW":
                msg = "目前沒有可撤銷的操作"
            else:
                msg = "Nothing to undo"
            return {"undone": False, "label": msg}

        col.undo()
        if lang == "zh-CN":
            done_label = f"已撤销：{status.undo}"
        elif lang == "zh-TW":
            done_label = f"已撤銷：{status.undo}"
        else:
            done_label = f"Undone: {status.undo}"
        return {
            "undone": True,
            "label": done_label,
        }

    @staticmethod
    def _localize_interval_label(label: str, lang: str = "zh-CN") -> str:
        s = str(label or "").strip()
        if not s:
            return ""
        if lang == "zh-CN":
            s = re.sub(r"^<(\d+)m$", r"<\1分钟后", s)
            s = re.sub(r"^(\d+)m$", r"\1分钟后", s)
            s = re.sub(r"^(\d+)h$", r"\1小时后", s)
            s = re.sub(r"^(\d+)d$", r"\1天后", s)
            s = re.sub(r"^(\d+(?:\.\d+)?)mo$", r"\1个月后", s)
            s = re.sub(r"^(\d+(?:\.\d+)?)y$", r"\1年后", s)
            if not s.endswith("后"):
                s = f"{s}后"
            return s
        if lang == "zh-TW":
            s = re.sub(r"^<(\d+)m$", r"<\1分鐘後", s)
            s = re.sub(r"^(\d+)m$", r"\1分鐘後", s)
            s = re.sub(r"^(\d+)h$", r"\1小時後", s)
            s = re.sub(r"^(\d+)d$", r"\1天後", s)
            s = re.sub(r"^(\d+(?:\.\d+)?)mo$", r"\1個月後", s)
            s = re.sub(r"^(\d+(?:\.\d+)?)y$", r"\1年後", s)
            if not (s.endswith("後") or s.endswith("后")):
                s = f"{s}後"
            return s
        if lang == "en":
            return f"in {s}" if not s.startswith("in ") else s
        return s

    @staticmethod
    def _format_relative_days(last_rev_ms: int, lang: str = "zh-CN") -> str:
        is_zh = lang in ("zh-CN", "zh-TW")
        if not last_rev_ms:
            return "新卡片" if is_zh else "New card"
        diff_days = max(0, int((time.time() * 1000 - last_rev_ms) / 86400000))
        if diff_days == 0:
            return "上次今天" if is_zh else "Reviewed today"
        return f"上次 {diff_days} 天前" if is_zh else f"{diff_days}d ago"

    @staticmethod
    def _format_ivl(ivl: int, lang: str = "zh-CN") -> str:
        if ivl is None:
            if lang == "zh-CN":
                return "10分钟"
            if lang == "zh-TW":
                return "10分鐘"
            return "10m"
        if ivl < 0:
            mins = max(1, round(abs(ivl) / 60))
            if lang == "zh-CN":
                return f"{mins}分钟"
            if lang == "zh-TW":
                return f"{mins}分鐘"
            return f"{mins}m"
        if ivl == 0:
            if lang == "zh-CN":
                return "当天"
            if lang == "zh-TW":
                return "當天"
            return "Same day"
        if lang in ("zh-CN", "zh-TW"):
            return f"{ivl}天"
        return f"{ivl}d"

    @staticmethod
    def _analyze_cloze_and_chars(
        raw_fields: Dict[str, str],
        qfmt: str,
        afmt: str,
        model_type: Any,
    ) -> Dict[str, Any]:
        """Scans raw card fields and templates for cloze/model mismatches and invisible chars."""
        invisible_hits: List[Dict[str, Any]] = []
        valid_cloze_fields: List[str] = []
        broken_cloze_fields: List[Dict[str, Any]] = []
        html_inside_cloze_fields: List[str] = []

        for field_name, field_val in raw_fields.items():
            text = str(field_val or "")
            for idx, ch in enumerate(text):
                label = INVISIBLE_CHAR_NAMES.get(ch)
                if label is not None or ord(ch) in (0x200E, 0x200F, 0x202A, 0x202B, 0x202C, 0x202D, 0x202E):
                    invisible_hits.append(
                        {
                            "field": field_name,
                            "index": idx,
                            "codepoint": label or f"U+{ord(ch):04X}",
                            "context": text[max(0, idx - 12) : idx + 13],
                        }
                    )

            spans = iter_cloze_spans(text)
            if spans:
                valid_cloze_fields.append(field_name)
                if any("<" in (ans or "") or "<" in (hint or "") for _s, _e, _o, ans, hint in spans):
                    html_inside_cloze_fields.append(field_name)

            # Collect start offsets of valid balanced spans (including nested clozes) so broken {{c...}} openers stand out.
            matched_spans = [(s, e) for s, e, _o, _a, _h in spans]
            for cand in CLOZE_START_CANDIDATE_RE.finditer(text):
                pos = cand.start()
                if not any(s <= pos < e for s, e in matched_spans):
                    broken_cloze_fields.append(
                        {
                            "field": field_name,
                            "index": pos,
                            "snippet": text[max(0, pos - 8) : pos + 32],
                        }
                    )

        anomalies: List[Dict[str, str]] = []
        has_valid_cloze = bool(valid_cloze_fields)
        is_cloze_model = model_type == 1

        if has_valid_cloze and not is_cloze_model:
            anomalies.append(
                {
                    "code": "CLOZE_SYNTAX_IN_STANDARD_MODEL",
                    "message": (
                        f"Field(s) {', '.join(valid_cloze_fields)} contain {{cN::...}} syntax, "
                        f"but noteType model.type={model_type!r} (expected 1 for Cloze)."
                    ),
                }
            )
        if is_cloze_model and qfmt and "{{cloze:" not in qfmt.lower():
            anomalies.append(
                {
                    "code": "CLOZE_MODEL_MISSING_CLOZE_FILTER_IN_QFMT",
                    "message": "Note type has model.type=1, but front template qfmt lacks {{cloze:...}}.",
                }
            )
        if broken_cloze_fields:
            anomalies.append(
                {
                    "code": "BROKEN_CLOZE_SYNTAX",
                    "message": (
                        f"Found {len(broken_cloze_fields)} unclosed or malformed cloze opener(s) "
                        f"in field(s): {', '.join(dict.fromkeys(x['field'] for x in broken_cloze_fields))}."
                    ),
                }
            )
        if invisible_hits:
            anomalies.append(
                {
                    "code": "INVISIBLE_CHARS_DETECTED",
                    "message": (
                        f"Detected {len(invisible_hits)} zero-width/invisible character(s) across "
                        f"{', '.join(dict.fromkeys(x['field'] for x in invisible_hits))}."
                    ),
                }
            )

        return {
            "anomalies": anomalies,
            "validClozeFields": valid_cloze_fields,
            "brokenClozeCandidates": broken_cloze_fields,
            "htmlInsideClozeFields": html_inside_cloze_fields,
            "invisibleChars": invisible_hits,
            "qfmtHasClozeFilter": "{{cloze:" in (qfmt or "").lower(),
            "afmtHasClozeFilter": "{{cloze:" in (afmt or "").lower(),
        }

    def get_card_debug_info(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Collects complete Anki card, note, template, and render forensics for bug reports."""
        data = data or {}
        col = self.col
        raw_card_id = data.get("cardId")
        if col is None:
            return {"available": False, "reason": "no_collection", "cardId": str(raw_card_id or "")}

        try:
            card_id = int(raw_card_id)
            card = col.get_card(card_id)
        except Exception as exc:
            return {
                "available": False,
                "reason": "card_not_found",
                "cardId": str(raw_card_id or ""),
                "error": str(exc),
            }

        note = card.note()
        model: Dict[str, Any] = {}
        try:
            if hasattr(card, "note_type"):
                model = card.note_type() or {}
            elif hasattr(note, "note_type"):
                model = note.note_type() or {}
            elif hasattr(col, "models") and hasattr(col.models, "get"):
                model = col.models.get(getattr(note, "mid", 0)) or {}
        except Exception:
            model = {}

        raw_fields: Dict[str, str] = {}
        if hasattr(note, "items"):
            try:
                raw_fields = {str(k): str(v or "") for k, v in note.items()}
            except Exception:
                raw_fields = {}
        if not raw_fields:
            flds_meta = [f.get("name", f"Field{i}") for i, f in enumerate(model.get("flds") or [])]
            note_vals = list(getattr(note, "fields", []) or [])
            for i, val in enumerate(note_vals):
                key = flds_meta[i] if i < len(flds_meta) else f"Field{i}"
                raw_fields[str(key)] = str(val or "")

        tmpls = model.get("tmpls") or []
        ord_idx = int(getattr(card, "ord", 0) or 0)
        active_tmpl = (
            tmpls[ord_idx]
            if 0 <= ord_idx < len(tmpls) and isinstance(tmpls[ord_idx], dict)
            else (tmpls[0] if tmpls and isinstance(tmpls[0], dict) else {})
        )
        qfmt = str(active_tmpl.get("qfmt", "") or "")
        afmt = str(active_tmpl.get("afmt", "") or "")

        native_q = ""
        native_a = ""
        native_err: Optional[str] = None
        try:
            if hasattr(card, "render_output"):
                rendered = card.render_output()
                native_q = str(getattr(rendered, "question_text", "") or "")
                native_a = str(getattr(rendered, "answer_text", "") or "")
        except Exception as exc:
            native_err = str(exc)

        model_type = model.get("type")
        tmpl_blob = f"{qfmt}\n{afmt}".lower()
        diagnostics = self._analyze_cloze_and_chars(raw_fields, qfmt, afmt, model_type)

        return {
            "available": True,
            "cardInfo": {
                "id": str(getattr(card, "id", card_id)),
                "nid": str(getattr(card, "nid", getattr(note, "id", ""))),
                "did": str(getattr(card, "did", "")),
                "ord": ord_idx,
                "type": int(getattr(card, "type", 0) or 0),
                "queue": int(getattr(card, "queue", 0) or 0),
                "ivl": int(getattr(card, "ivl", 0) or 0),
                "due": int(getattr(card, "due", 0) or 0),
                "reps": int(getattr(card, "reps", 0) or 0),
                "lapses": int(getattr(card, "lapses", 0) or 0),
                "flags": int(getattr(card, "flags", 0) or 0),
                "data": str(getattr(card, "data", "") or ""),
            },
            "noteInfo": {
                "id": str(getattr(note, "id", "")),
                "mid": str(getattr(note, "mid", model.get("id", ""))),
                "tags": list(getattr(note, "tags", []) or []),
                "rawFields": raw_fields,
            },
            "noteTypeInfo": {
                "id": str(model.get("id", "")),
                "name": str(model.get("name", "")),
                "modelType": model_type,
                "modelTypeLabel": "Cloze (1)" if model_type == 1 else f"Standard ({model_type})",
                "css": str(model.get("css", "") or ""),
                "fieldNames": [
                    str(f.get("name", "")) for f in (model.get("flds") or []) if isinstance(f, dict)
                ],
                "templateCount": len(tmpls),
                "activeOrd": ord_idx,
                "activeTemplate": {
                    "name": str(active_tmpl.get("name", "")),
                    "qfmt": qfmt,
                    "afmt": afmt,
                },
                "allTemplateNames": [
                    str(t.get("name", "")) for t in tmpls if isinstance(t, dict)
                ],
                "templateDetectionFlags": {
                    "needsScriptShim": self._template_needs_script_shim(model),
                    "hasScriptTag": "<script" in tmpl_blob,
                    "hasCssScript": has_model_css_script(str(model.get("css", "") or "")),
                    "hasDynamicScriptLoader": bool(_DYNAMIC_SCRIPT_LOADER_RE.search(tmpl_blob)),
                    "hasGData": "gdata" in tmpl_blob,
                    "hasImageOcclusionKeyword": (
                        "image-occlusion" in tmpl_blob
                        or "image_occlusion" in tmpl_blob
                        or "image occlusion" in str(model.get("name", "") or "").lower()
                    ),
                    "hasEnhancedClozeKeyword": (
                        "enhanced-cloze-content" in tmpl_blob
                        or "enhanced-clozes" in tmpl_blob
                        or "enhanced cloze" in str(model.get("name", "") or "").lower()
                    ),
                    "hasClozeOverlappingKeyword": (
                        "cloze-js-rendered" in tmpl_blob
                        or "cloze-overlapping-config" in tmpl_blob
                        or "cloze overlapping" in str(model.get("name", "") or "").lower()
                    ),
                    "questionHidesBodyWithoutScript": self._question_hides_body_without_script(
                        native_q
                    ),
                },
            },
            "nativeRender": {
                "questionHtml": native_q,
                "answerHtml": native_a,
                "error": native_err,
            },
            "clozeAndCharDiagnostics": diagnostics,
        }

    def get_katex_font_css(
        self,
        data: Dict[str, Any] = None,
        assets_dir: Optional[Path] = None,
    ) -> Dict[str, Any]:
        """Builds cached `@font-face` data-URI rules from built `web/assets/KaTeX_*.woff2` for opaque sandbox iframes."""
        resolved_dir = Path(assets_dir) if assets_dir is not None else (Path(__file__).resolve().parent.parent / "web" / "assets")
        cache_key = str(resolved_dir)
        cached = _KATEX_FONT_CSS_CACHE.get(cache_key)
        if cached is not None:
            css_str, count = cached
            return {"css": css_str, "fontCount": count}

        if not resolved_dir.is_dir():
            return {"css": "", "fontCount": 0}

        rules: List[str] = []
        for filename, family, style, weight in _KATEX_WOFF2_FONT_SPECS:
            font_path = resolved_dir / filename
            if not font_path.is_file():
                continue
            try:
                raw_bytes = font_path.read_bytes()
            except OSError:
                continue
            b64 = base64.b64encode(raw_bytes).decode("ascii")
            rules.append(
                f'@font-face{{font-display:block;font-family:{family};font-style:{style};font-weight:{weight};src:url(data:font/woff2;base64,{b64}) format("woff2")}}'
            )

        css_str = "".join(rules)
        count = len(rules)
        if count > 0:
            _KATEX_FONT_CSS_CACHE[cache_key] = (css_str, count)
        return {"css": css_str, "fontCount": count}

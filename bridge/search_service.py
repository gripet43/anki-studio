# -*- coding: utf-8 -*-
"""
Anki Studio — Global Search (Cmd+K) & Faceted Library Service
Provides fast fuzzy search, rich HTML & media preservation, accurate due/review status classification,
offset/limit pagination (breaking the 500-card ceiling), and batch floating bar operations
(suspend, unsuspend, custom tags, reset progress, move deck, batch delete).
"""

from __future__ import annotations

import html
import json
import re
import time
import urllib.parse
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from .media_utils import (
    CLOZE_RE,
    METADATA_FIELD_LOWER,
    convert_furigana_to_ruby,
    encrypted_card_placeholder,
    get_media_dir,
    is_custom_styled_cloze_model,
    looks_like_opaque_ciphertext,
    model_has_script_code,
    plain_text_of,
    render_cloze_library_html,
    render_native_card_sides,
    render_native_image_occlusion,
    resolve_front_field_name,
    resolve_media_img_src_for_webview,
    resolve_replace_front_on_flip,
    restore_rendered_io_rects,
    sanitize_card_fragment_html,
    split_card_side_audio,
    style_native_cloze_spans,
)
from .mcq_notetype import detect_mcq_mode, format_mcq_library_summary


SOUND_TAG_RE = re.compile(r"\[sound:([^\]]+)\]")
CLOZE_RE = re.compile(r"\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}")
_FSRS_D_RE = re.compile(r'"d"\s*:\s*([0-9]+(?:\.[0-9]+)?)')
_FSRS_S_RE = re.compile(r'"s"\s*:\s*([0-9]+(?:\.[0-9]+)?)')
_SIMPLE_HTML_TAG_RE = re.compile(r"<[^>]+>")

_STATUS_PRIORITY = {
    "due": 0,
    "completed": 1,
    "new": 2,
    "review": 3,
    "buried": 4,
    "suspended": 5,
}
_DIFF_RANK = {"high": 2, "medium": 1, "low": 0}


def _notetype_id(note) -> str:
    """稳妥地取卡型 id。

    真 Anki 的 Note 一定有 ``mid``；单元测试的桩只实现了 ``note_type()``，
    这里兜一层，免得为了一个展示用的 id 把整张卡的序列化搞崩。
    """
    mid = getattr(note, "mid", None)
    if mid is None:
        try:
            mid = (note.note_type() or {}).get("id")
        except Exception:
            mid = None
    return str(mid or 0)


class SearchService:
    """Service powering Raycast-style Cmd+K search and the multi-dimensional Card Library."""

    def __init__(self, col_getter, lang_getter: Optional[Callable[[], str]] = None):
        self._get_col = col_getter
        self._get_lang = lang_getter or (lambda: "zh-CN")
        # Short-lived candidate list cache keyed by collection fingerprint + query params,
        # so pagination (offset > 0) skips rescanning/resorting 50k+ card collections.
        self._candidate_cache: Dict[
            Tuple[Any, ...], Tuple[float, int, int, List[Tuple[int, List[int]]]]
        ] = {}
        self._index_meta_cache: Dict[
            Tuple[Any, ...], Tuple[float, Dict[str, Dict[int, Any]]]
        ] = {}
        self._unfiltered_facets_cache: Dict[
            Tuple[Any, ...], Tuple[float, Dict[str, Any]]
        ] = {}
        self._candidate_cache_ttl = 60.0
        self._candidate_cache_max = 2

    def invalidate_cache(self) -> None:
        self._candidate_cache.clear()
        self._index_meta_cache.clear()
        self._unfiltered_facets_cache.clear()

    @staticmethod
    def _get_collection_cache_signature(col) -> Optional[Tuple[Any, ...]]:
        """Fast SQLite fingerprint that changes on any card/note/col mutation or day rollover."""
        if col is None or hasattr(col, "_cards"):
            return None
        db = getattr(col, "db", None)
        if db is None or not hasattr(db, "first"):
            return None
        try:
            card_sig = db.first(
                "SELECT count(*), coalesce(max(id), 0), coalesce(max(mod), 0), "
                "coalesce(sum(mod), 0), coalesce(sum(queue), 0), coalesce(sum(flags), 0) "
                "FROM cards"
            )
            note_sig = db.first(
                "SELECT count(*), coalesce(max(mod), 0), coalesce(sum(mod), 0) FROM notes"
            )
            col_mod = db.scalar("SELECT mod FROM col") if hasattr(db, "scalar") else 0
            today = int(getattr(getattr(col, "sched", None), "today", 0) or 0)
            if card_sig is None or note_sig is None:
                return None
            return (
                id(col),
                today,
                int(col_mod or 0),
                int(card_sig[0] or 0),
                int(card_sig[1] or 0),
                int(card_sig[2] or 0),
                int(card_sig[3] or 0),
                int(card_sig[4] or 0),
                int(card_sig[5] or 0),
                int(note_sig[0] or 0),
                int(note_sig[1] or 0),
                int(note_sig[2] or 0),
            )
        except Exception:
            return None

    @property
    def col(self):
        return self._get_col()

    def search_cards(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """
        Searches cards using text query, structured facet pills, and offset/limit pagination (#14):
        - query: keyword string
        - status: 'all' | 'due' | 'new' | 'suspended' | 'review'
        - difficulty: 'all' | 'high' | 'medium' | 'low'
        - tag: tag name or 'all'
        - deckId: deck id or 'all'
        - sortBy: 'newest' (default) | 'default' | 'due_asc' | 'lapses_desc' | 'ivl_asc' | 'ivl_desc' | 'stability_asc' | 'front_asc'
        - offset: pagination start index (default 0)
        - limit: max cards per page (default 200)
        """
        data = data or {}
        col = self.col
        lang = data.get("language") or self._get_lang()
        if col is None:
            return {
                "cards": [],
                "total": 0,
                "collectionTotal": 0,
                "filteredCount": 0,
                "facetCounts": None,
                "hasMore": False,
                "allTags": [],
            }

        raw_q = str(data.get("query", "")).strip()
        status = data.get("status", "all")
        tag = data.get("tag")
        deck_id = data.get("deckId")
        flag_filter_raw = str(data.get("flag", "all") or "all").strip()
        difficulty_filter = data.get("difficulty", "all")
        sort_by = str(data.get("sortBy") or "newest").strip() or "newest"
        include_facets = bool(data.get("includeFacets", True))
        group_by_note = bool(data.get("groupByNote", True))

        anki_query = self._build_anki_search_query(
            col,
            raw_q=raw_q,
            status=status,
            tag=tag,
            deck_id=deck_id,
            flag=flag_filter_raw,
        )
        offset = max(0, int(data.get("offset") or 0))
        limit = max(1, int(data.get("limit") or 200))

        media_dir = get_media_dir(col)
        cards_out: List[Dict[str, Any]] = []
        # 每个卡型只留一份作用域化模板 CSS（Cmd+K 右侧预览要拿它还原卡包样式）。
        # 按卡带会把 200 条的搜索响应撑到几百 KB，而同一副牌里卡型通常只有一两种。
        card_styles: Dict[str, str] = {}
        # 正面与背面各一份模板 CSS：正面保留 display:none（隐藏详解/提示），
        # 背面揭开。Cmd+K 同时预览两面，因此必须按卡型各下发一份。
        card_front_styles: Dict[str, str] = {}
        is_completed_query = (status == "completed")

        col_sig = self._get_collection_cache_signature(col)
        cache_key: Optional[Tuple[Any, ...]] = (
            (
                col_sig,
                anki_query,
                status,
                difficulty_filter,
                flag_filter_raw,
                sort_by,
                group_by_note,
                lang if sort_by == "front_asc" else "",
            )
            if col_sig is not None
            else None
        )

        now_mono = time.monotonic()
        facets_cache_key: Optional[Tuple[Any, ...]] = (
            (
                col_sig,
                raw_q,
                status,
                difficulty_filter,
                flag_filter_raw,
                str(tag or ""),
                str(deck_id or ""),
                bool(group_by_note),
            )
            if col_sig is not None
            else None
        )
        cached_hit = None
        cached_facets_hit: Optional[Dict[str, Any]] = None
        if cache_key is not None:
            cached = self._candidate_cache.get(cache_key)
            if cached is not None and (now_mono - cached[0]) <= self._candidate_cache_ttl:
                if not include_facets:
                    cached_hit = cached
                elif facets_cache_key is not None:
                    cached_facets = self._unfiltered_facets_cache.get(facets_cache_key)
                    if (
                        cached_facets is not None
                        and (now_mono - cached_facets[0]) <= self._candidate_cache_ttl
                    ):
                        cached_hit = cached
                        cached_facets_hit = self._copy_facet_counts(cached_facets[1])
            elif cached is not None:
                self._candidate_cache.pop(cache_key, None)

        if cached_hit is not None:
            _, total_cids_count, collection_total, candidate_entries = cached_hit
            facet_counts = cached_facets_hit
        else:
            collection_total = self._get_collection_total(col, group_by_note=group_by_note)
            try:
                cids = list(col.find_cards(anki_query))
            except Exception as e:
                # A malformed query must never silently return the whole collection
                # as if it were a filtered result set.
                return {
                    "total": 0,
                    "collectionTotal": collection_total,
                    "filteredCount": 0,
                    "facetCounts": None,
                    "offset": offset,
                    "limit": limit,
                    "hasMore": False,
                    "cards": [],
                    "allTags": [],
                    "error": str(e),
                }

            total_cids_count = len(cids)
            needs_meta_filter_or_sort = (
                difficulty_filter in ("high", "medium", "low")
                or flag_filter_raw != "all"
                or sort_by not in ("default", "newest")
            )
            need_front_summary = (sort_by == "front_asc")
            need_metrics = (
                difficulty_filter in ("high", "medium", "low")
                or sort_by in ("lapses_desc", "ivl_asc", "ivl_desc", "stability_asc")
            )

            # Compute facets cleanly with note-level deduplication when group_by_note=True
            # and reuse its SQL card index scan so zero redundant queries run.
            meta_index: Optional[Dict[str, Dict[int, Any]]] = None
            if include_facets:
                facet_counts, meta_index = self._compute_facet_counts(
                    col=col,
                    cids=cids,
                    raw_q=raw_q,
                    status=status,
                    difficulty_filter=difficulty_filter,
                    flag_filter_raw=flag_filter_raw,
                    tag=tag,
                    deck_id=deck_id,
                    group_by_note=group_by_note,
                    return_index=True,
                    lang=lang,
                    include_front_summary=need_front_summary,
                    col_sig=col_sig,
                )
            else:
                facet_counts = None

            if (group_by_note or needs_meta_filter_or_sort) and meta_index is None:
                meta_index = self._load_card_index_meta(
                    col,
                    cids,
                    lang=lang,
                    include_front_summary=need_front_summary,
                    include_tags=False,
                    include_metrics=need_metrics,
                    col_sig=col_sig,
                )

            if group_by_note:
                candidate_groups = self._group_cids_by_note(cids, meta_index)
                candidate_entries = [
                    (self._pick_representative_cid(grp, meta_index), grp)
                    for _, grp in candidate_groups
                ]
            else:
                candidate_entries = [(int(cid), [int(cid)]) for cid in cids]

            # Pre-filter difficulty & flag purely from the lightweight SQL index before
            # slicing/serializing, so large collections never serialize non-page cards.
            if meta_index is not None and (
                difficulty_filter in ("high", "medium", "low") or flag_filter_raw != "all"
            ):
                diff_map = meta_index["diff"]
                flags_map = meta_index["flags"]
                filtered_entries: List[Tuple[int, List[int]]] = []
                target_flag = int(flag_filter_raw) if flag_filter_raw in ("0", "1", "2", "3", "4", "5", "6", "7") else None
                for rep_cid, grp in candidate_entries:
                    if group_by_note and len(grp) > 1:
                        entry_diff, entry_flag, _ = self._note_group_facets(grp, meta_index)
                    else:
                        entry_diff = diff_map.get(rep_cid, "medium")
                        entry_flag = flags_map.get(rep_cid, 0) & 7
                    if difficulty_filter in ("high", "medium", "low") and entry_diff != difficulty_filter:
                        continue
                    if flag_filter_raw == "flagged" and entry_flag <= 0:
                        continue
                    if target_flag is not None and entry_flag != target_flag:
                        continue
                    filtered_entries.append((rep_cid, grp))
                candidate_entries = filtered_entries

            # Pre-sort all sort modes from the SQL index before slicing to `limit`.
            if sort_by == "newest":
                candidate_entries.sort(key=lambda entry: -int(entry[0]))
            elif sort_by != "default" and meta_index is not None:
                if sort_by == "front_asc":
                    sfld_map = meta_index.get("sfld")
                    if sfld_map is not None:
                        empty_title = "未命名" if lang == "zh-CN" else "Untitled"
                        for rep_cid, _ in candidate_entries:
                            if not sfld_map.get(rep_cid):
                                try:
                                    c_obj = col.get_card(int(rep_cid))
                                    native_q = render_native_card_sides(c_obj, media_dir).question
                                    resolved_q = plain_text_of(
                                        re.sub(
                                            r'<div\b[^>]*\bclass\s*=\s*["\']?header["\']?[^>]*>[\s\S]*?</div\s*>',
                                            "",
                                            native_q or "",
                                            flags=re.I,
                                        )
                                    )
                                    if resolved_q:
                                        sfld_map[rep_cid] = resolved_q
                                    else:
                                        n_obj = col.get_note(c_obj.nid) if hasattr(col, "get_note") else c_obj.note()
                                        sfld_map[rep_cid] = plain_text_of(str(getattr(n_obj, "sfld", "") or "")) or empty_title
                                except Exception:
                                    sfld_map[rep_cid] = empty_title
                candidate_entries = self._sort_candidate_entries_from_meta(
                    candidate_entries, meta_index, sort_by, group_by_note=group_by_note
                )

            if cache_key is not None:
                # Drop entries for older collection signatures immediately so RAM stays bounded.
                stale_keys = [
                    k for k, v in self._candidate_cache.items()
                    if k[0] != col_sig or (now_mono - v[0]) > self._candidate_cache_ttl
                ]
                for k in stale_keys:
                    self._candidate_cache.pop(k, None)
                if len(self._candidate_cache) >= self._candidate_cache_max and cache_key not in self._candidate_cache:
                    oldest_key = min(self._candidate_cache.items(), key=lambda kv: kv[1][0])[0]
                    self._candidate_cache.pop(oldest_key, None)
                self._candidate_cache[cache_key] = (
                    now_mono,
                    total_cids_count,
                    collection_total,
                    candidate_entries,
                )

        total_filtered = len(candidate_entries)
        page_entries = candidate_entries[offset : offset + limit]
        has_more = (offset + len(page_entries)) < total_filtered
        for rep_cid, matched_grp in page_entries:
            item = self._serialize_library_card(
                col,
                rep_cid,
                media_dir,
                lang,
                card_styles,
                card_front_styles,
                matched_cids=matched_grp if group_by_note else None,
            )
            if item is None:
                continue
            if is_completed_query:
                item["status"] = "completed"
                item["ratedToday"] = True
                item["dueText"] = "今日已完成" if lang == "zh-CN" else "Completed Today"
            cards_out.append(item)

        all_tags = (
            []
            if (offset > 0 and not include_facets)
            else (list(col.tags.all()) if hasattr(col, "tags") else [])
        )

        return {
            "total": total_cids_count,
            "collectionTotal": collection_total,
            "filteredCount": total_filtered,
            "facetCounts": facet_counts,
            "offset": offset,
            "limit": limit,
            "hasMore": has_more or (offset + len(cards_out) < total_filtered),
            "cards": cards_out,
            "cardStyles": card_styles,
            "cardFrontStyles": card_front_styles,
            "allTags": all_tags[:150],
        }

    def _resolve_filtered_entries(self, data: Dict[str, Any] = None) -> List[Tuple[int, List[int]]]:
        """
        Resolves the full ordered list of `(representative_cid, note_group_cids)` entries
        using the exact same search, facet, difficulty, flag, note-grouping, and sort rules
        as `search_cards`, without serializing individual card payloads.
        """
        data = data or {}
        col = self.col
        if col is None:
            return []
        lang = data.get("language") or self._get_lang()
        raw_q = str(data.get("query", "") or "").strip()
        status = str(data.get("status", "all") or "all").strip()
        tag = data.get("tag")
        deck_id = data.get("deckId")
        flag_filter_raw = str(data.get("flag", "all") or "all").strip()
        difficulty_filter = str(data.get("difficulty", "all") or "all").strip()
        sort_by = str(data.get("sortBy") or "newest").strip() or "newest"
        group_by_note = bool(data.get("groupByNote", True))

        anki_query = self._build_anki_search_query(
            col,
            raw_q=raw_q,
            status=status,
            tag=tag,
            deck_id=deck_id,
            flag=flag_filter_raw,
        )
        try:
            cids = list(col.find_cards(anki_query))
        except Exception:
            return []
        if not cids:
            return []

        needs_meta_filter_or_sort = (
            difficulty_filter in ("high", "medium", "low")
            or flag_filter_raw != "all"
            or sort_by not in ("default", "newest")
        )
        need_front_summary = sort_by == "front_asc"
        need_metrics = (
            difficulty_filter in ("high", "medium", "low")
            or sort_by in ("lapses_desc", "ivl_asc", "ivl_desc", "stability_asc")
        )

        meta_index: Optional[Dict[str, Dict[int, Any]]] = None
        if group_by_note or needs_meta_filter_or_sort:
            meta_index = self._load_card_index_meta(
                col,
                cids,
                lang=lang,
                include_front_summary=need_front_summary,
                include_tags=False,
                include_metrics=need_metrics,
            )

        if group_by_note and meta_index is not None:
            candidate_groups = self._group_cids_by_note(cids, meta_index)
            candidate_entries: List[Tuple[int, List[int]]] = [
                (self._pick_representative_cid(grp, meta_index), grp)
                for _, grp in candidate_groups
            ]
        else:
            candidate_entries = [(int(cid), [int(cid)]) for cid in cids]

        if meta_index is not None and (
            difficulty_filter in ("high", "medium", "low") or flag_filter_raw != "all"
        ):
            diff_map = meta_index["diff"]
            flags_map = meta_index["flags"]
            filtered_entries: List[Tuple[int, List[int]]] = []
            target_flag = (
                int(flag_filter_raw)
                if flag_filter_raw in ("0", "1", "2", "3", "4", "5", "6", "7")
                else None
            )
            for rep_cid, grp in candidate_entries:
                if group_by_note and len(grp) > 1:
                    entry_diff, entry_flag, _ = self._note_group_facets(grp, meta_index)
                else:
                    entry_diff = diff_map.get(rep_cid, "medium")
                    entry_flag = flags_map.get(rep_cid, 0) & 7
                if difficulty_filter in ("high", "medium", "low") and entry_diff != difficulty_filter:
                    continue
                if flag_filter_raw == "flagged" and entry_flag <= 0:
                    continue
                if target_flag is not None and entry_flag != target_flag:
                    continue
                filtered_entries.append((rep_cid, grp))
            candidate_entries = filtered_entries

        if sort_by == "newest":
            candidate_entries.sort(key=lambda entry: -int(entry[0]))
        elif sort_by != "default" and meta_index is not None:
            candidate_entries = self._sort_candidate_entries_from_meta(
                candidate_entries, meta_index, sort_by, group_by_note=group_by_note
            )

        return candidate_entries

    def resolve_filtered_cids(self, data: Dict[str, Any] = None) -> List[int]:
        """
        Resolves the full ordered list of matching card IDs using the exact same
        search, facet, difficulty, flag, note-grouping, and sort rules as `search_cards`,
        without serializing individual card payloads.
        """
        candidate_entries = self._resolve_filtered_entries(data)
        ordered_cids: List[int] = []
        seen = set()
        for _, grp in candidate_entries:
            for raw_cid in grp:
                cid = int(raw_cid)
                if cid not in seen:
                    seen.add(cid)
                    ordered_cids.append(cid)
        return ordered_cids

    def select_filtered_card_ids(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """
        Returns all matching Library row IDs (representative card ID per note) plus expanded
        sibling card IDs for the current Library filter scope without serializing card HTML.
        Used by Library multi-select "Select all matching N cards" across paginated results.
        """
        candidate_entries = self._resolve_filtered_entries(data)
        rep_ids: List[str] = []
        seen_rep = set()
        expanded_ids: List[str] = []
        seen_expanded = set()

        for rep_cid, grp in candidate_entries:
            rep_str = str(int(rep_cid))
            if rep_str not in seen_rep:
                seen_rep.add(rep_str)
                rep_ids.append(rep_str)
            for raw_cid in grp:
                cid_str = str(int(raw_cid))
                if cid_str not in seen_expanded:
                    seen_expanded.add(cid_str)
                    expanded_ids.append(cid_str)

        return {
            "cardIds": rep_ids,
            "expandedCardIds": expanded_ids,
            "total": len(rep_ids),
            "expandedTotal": len(expanded_ids),
        }

    @staticmethod
    def _get_collection_total(col, group_by_note: bool = True) -> int:
        try:
            if group_by_note:
                if not hasattr(col, "_cards") and hasattr(col, "db"):
                    if hasattr(col.db, "scalar"):
                        val = col.db.scalar("SELECT count(DISTINCT nid) FROM cards")
                        if val is not None:
                            return int(val)
                    if hasattr(col.db, "first"):
                        row = col.db.first("SELECT count(DISTINCT nid) FROM cards")
                        if row is not None:
                            return int(row[0] or 0)
                if hasattr(col, "_cards"):
                    return len(
                        {
                            int(getattr(c, "nid", c.id) or c.id)
                            for c in col._cards.values()
                        }
                    )
                if hasattr(col, "note_count"):
                    return int(col.note_count())
                if hasattr(col, "find_notes"):
                    return len(list(col.find_notes("")))
            if hasattr(col, "card_count"):
                return int(col.card_count())
            if hasattr(col, "find_cards"):
                return len(list(col.find_cards("")))
        except Exception:
            pass
        return 0

    @staticmethod
    def _safe_find_cards(col, query: str) -> List[int]:
        try:
            return list(col.find_cards(query))
        except Exception:
            return []

    @staticmethod
    def _collect_spaced_deck_names(col) -> List[str]:
        """Returns existing deck names containing whitespace, sorted longest-first."""
        if col is None or not hasattr(col, "decks"):
            return []
        decks_mgr = col.decks
        raw_names: List[str] = []
        try:
            if hasattr(decks_mgr, "all_names_and_ids"):
                for item in decks_mgr.all_names_and_ids() or []:
                    name = getattr(item, "name", None)
                    if name is None and isinstance(item, dict):
                        name = item.get("name")
                    if name:
                        raw_names.append(str(name))
            elif hasattr(decks_mgr, "all_names"):
                for name in decks_mgr.all_names() or []:
                    if name:
                        raw_names.append(str(name))
            elif hasattr(decks_mgr, "all"):
                for item in decks_mgr.all() or []:
                    if isinstance(item, dict) and item.get("name"):
                        raw_names.append(str(item["name"]))
        except Exception:
            return []
        spaced = sorted(
            {n for n in raw_names if any(ch.isspace() for ch in n)},
            key=len,
            reverse=True,
        )
        return spaced

    @classmethod
    def _quote_unquoted_spaced_deck_terms(cls, col, raw_q: str) -> str:
        """Wraps unquoted `deck:<Multi Word Deck>` terms matching real spaced deck names."""
        if not raw_q or "deck:" not in raw_q.lower():
            return raw_q
        spaced_decks = cls._collect_spaced_deck_names(col)
        if not spaced_decks:
            return raw_q

        spaced_lower = [(name, name.lower()) for name in spaced_decks]
        n = len(raw_q)
        out: List[str] = []
        i = 0
        in_quotes = False
        while i < n:
            ch = raw_q[i]
            if ch == "\\" and in_quotes and i + 1 < n:
                out.append(raw_q[i : i + 2])
                i += 2
                continue
            if ch == '"':
                in_quotes = not in_quotes
                out.append(ch)
                i += 1
                continue
            if not in_quotes:
                at_boundary = i == 0 or raw_q[i - 1].isspace() or raw_q[i - 1] == "("
                if at_boundary:
                    prefix_len = 0
                    if raw_q[i : i + 5].lower() == "deck:":
                        prefix_len = 5
                    elif raw_q[i : i + 6].lower() == "-deck:":
                        prefix_len = 6
                    if prefix_len > 0:
                        val_start = i + prefix_len
                        if val_start < n and raw_q[val_start] != '"':
                            rest_lower = raw_q[val_start:].lower()
                            matched_name: Optional[str] = None
                            for orig_name, low_name in spaced_lower:
                                if rest_lower.startswith(low_name):
                                    end_pos = val_start + len(orig_name)
                                    if end_pos == n or raw_q[end_pos].isspace() or raw_q[end_pos] == ")":
                                        matched_name = orig_name
                                        break
                            if matched_name is not None:
                                escaped = matched_name.replace("\\", "\\\\").replace('"', '\\"')
                                out.append(f'{raw_q[i : val_start]}"{escaped}"')
                                i = val_start + len(matched_name)
                                continue
            out.append(ch)
            i += 1
        return "".join(out)

    @classmethod
    def _build_anki_search_query(
        cls,
        col,
        raw_q: str = "",
        status: str = "all",
        tag: Any = "all",
        deck_id: Any = "all",
        flag: str = "all",
    ) -> str:
        query_parts: List[str] = []
        if raw_q:
            query_parts.append(cls._quote_unquoted_spaced_deck_terms(col, raw_q))

        if status == "due":
            query_parts.append("(is:due OR is:learn) -is:suspended -is:buried")
        elif status == "new":
            query_parts.append("is:new -is:suspended -is:buried")
        elif status == "completed":
            query_parts.append("rated:1")
        elif status == "suspended":
            query_parts.append("is:suspended")
        elif status == "buried":
            query_parts.append("is:buried")
        elif status == "review":
            query_parts.append("is:review -is:due -is:suspended -is:buried")

        if tag and tag != "all":
            escaped_tag = str(tag).replace('"', '\\"')
            query_parts.append(f'tag:"{escaped_tag}"')

        if deck_id and deck_id != "all" and str(deck_id).isdigit():
            deck_obj = col.decks.get(int(deck_id), default=False)
            if deck_obj:
                escaped_deck = deck_obj["name"].replace('"', '\\"')
                query_parts.append(f'deck:"{escaped_deck}"')

        flag_str = str(flag or "all").strip()
        if flag_str == "flagged":
            query_parts.append("-flag:0")
        elif flag_str in ("0", "1", "2", "3", "4", "5", "6", "7"):
            query_parts.append(f"flag:{flag_str}")

        return " ".join(query_parts).strip()

    @staticmethod
    def _resolve_difficulty_level(difficulty_val: float, lapses: int) -> str:
        if difficulty_val >= 6.5 or lapses >= 2:
            return "high"
        if difficulty_val >= 4.0:
            return "medium"
        return "low"

    @staticmethod
    def _sort_candidate_entries_from_meta(
        candidate_entries: List[Tuple[int, List[int]]],
        meta: Dict[str, Dict[int, Any]],
        sort_by: str,
        group_by_note: bool = True,
    ) -> List[Tuple[int, List[int]]]:
        """Sort candidate (rep_cid, grp) entries using pre-loaded SQL metadata before pagination."""
        lapses_map = meta.get("lapses", {})
        ivl_map = meta.get("ivl", {})
        status_map = meta.get("status", {})
        due_map = meta.get("due", {})
        mastery_map = meta.get("mastery", {})
        stability_map = meta.get("stability", {})
        sfld_map = meta.get("sfld", {})
        nid_map = meta.get("nid", {})
        note_cids_map = meta.get("note_cids", {})

        def _entry_sibs(rep_cid: int, grp: List[int]) -> List[int]:
            if not group_by_note:
                return [rep_cid]
            nid = nid_map.get(rep_cid)
            if nid is not None and nid in note_cids_map:
                return note_cids_map[nid]
            return grp

        if sort_by == "lapses_desc":
            def _key(entry: Tuple[int, List[int]]):
                rep_cid, grp = entry
                sibs = _entry_sibs(rep_cid, grp)
                if len(sibs) <= 1:
                    return (-int(lapses_map.get(rep_cid, 0)), int(ivl_map.get(rep_cid, 0)), rep_cid)
                active = [c for c in sibs if status_map.get(c) != "suspended"] or sibs
                return (
                    -sum(int(lapses_map.get(c, 0)) for c in sibs),
                    min(int(ivl_map.get(c, 0)) for c in active),
                    rep_cid,
                )
            candidate_entries.sort(key=_key)
        elif sort_by == "ivl_asc":
            def _key(entry: Tuple[int, List[int]]):
                rep_cid, grp = entry
                sibs = _entry_sibs(rep_cid, grp)
                if len(sibs) <= 1:
                    return (int(ivl_map.get(rep_cid, 0)), -int(lapses_map.get(rep_cid, 0)), rep_cid)
                active = [c for c in sibs if status_map.get(c) != "suspended"] or sibs
                return (
                    min(int(ivl_map.get(c, 0)) for c in active),
                    -sum(int(lapses_map.get(c, 0)) for c in sibs),
                    rep_cid,
                )
            candidate_entries.sort(key=_key)
        elif sort_by == "ivl_desc":
            def _key(entry: Tuple[int, List[int]]):
                rep_cid, grp = entry
                sibs = _entry_sibs(rep_cid, grp)
                if len(sibs) <= 1:
                    return (-int(ivl_map.get(rep_cid, 0)), rep_cid)
                active = [c for c in sibs if status_map.get(c) != "suspended"] or sibs
                return (-min(int(ivl_map.get(c, 0)) for c in active), rep_cid)
            candidate_entries.sort(key=_key)
        elif sort_by == "due_asc":
            candidate_entries.sort(
                key=lambda entry: (
                    0 if status_map.get(entry[0]) == "due" else (1 if status_map.get(entry[0]) == "review" else 2),
                    int(due_map.get(entry[0], 999999)),
                    entry[0],
                )
            )
        elif sort_by == "stability_asc":
            def _key(entry: Tuple[int, List[int]]):
                rep_cid, grp = entry
                sibs = _entry_sibs(rep_cid, grp)
                if len(sibs) <= 1:
                    return (int(mastery_map.get(rep_cid, 0)), float(stability_map.get(rep_cid, 0.0)), rep_cid)
                active = [c for c in sibs if status_map.get(c) != "suspended"] or sibs
                avg_mastery = round(sum(int(mastery_map.get(c, 0)) for c in active) / len(active))
                return (avg_mastery, float(stability_map.get(rep_cid, 0.0)), rep_cid)
            candidate_entries.sort(key=_key)
        elif sort_by == "front_asc":
            candidate_entries.sort(
                key=lambda entry: (str(sfld_map.get(entry[0], "")).lower(), entry[0])
            )
        return candidate_entries

    @staticmethod
    def _build_model_front_meta(col) -> Dict[int, Dict[str, Any]]:
        """Precompute per-notetype field indices once per search so front_asc matches rendered front without N+1."""
        meta_by_mid: Dict[int, Dict[str, Any]] = {}
        models_mgr = getattr(col, "models", None)
        if models_mgr is None or not hasattr(models_mgr, "all"):
            return meta_by_mid
        skip_names = {"noteid", "note id", "id", "guid", "uuid", "link", "level"}
        mustache_re = re.compile(r"\{\{([^{}]+)\}\}")
        try:
            models = models_mgr.all() or []
        except Exception:
            return meta_by_mid
        for m in models:
            if not isinstance(m, dict):
                continue
            try:
                mid = int(m.get("id", 0) or 0)
            except (TypeError, ValueError):
                continue
            if not mid:
                continue
            flds = m.get("flds") or []
            fnames = [str(f.get("name", "") or "") for f in flds if isinstance(f, dict)]
            lower_names = [n.strip().lower() for n in fnames]
            name_to_idx = {n: idx for idx, n in enumerate(fnames)}
            lower_to_idx = {n: idx for idx, n in enumerate(lower_names)}
            is_cloze = int(m.get("type", 0) or 0) == 1
            img_idx = name_to_idx.get("Image")
            occ_idx = name_to_idx.get("Occlusion")
            hdr_idx = name_to_idx.get("Header")
            is_io = img_idx is not None and occ_idx is not None
            front_idx = 0
            for idx, lname in enumerate(lower_names):
                if lname and lname not in skip_names:
                    front_idx = idx
                    break
            ord_front_idx: Dict[int, int] = {}
            tmpls = m.get("tmpls") or []
            if isinstance(tmpls, list) and fnames:
                for t_idx, tmpl in enumerate(tmpls):
                    if not isinstance(tmpl, dict):
                        continue
                    qfmt = str(tmpl.get("qfmt", "") or "")
                    for match in mustache_re.finditer(qfmt):
                        token = match.group(1).strip()
                        if not token or token[0] in ("#", "/", "^", "!"):
                            continue
                        field_cand = token.split(":")[-1].strip()
                        cand_lower = field_cand.lower()
                        if cand_lower in skip_names or cand_lower in ("frontside", "tags", "type", "deck", "subdeck", "card", "cardflag"):
                            continue
                        idx_hit = name_to_idx.get(field_cand)
                        if idx_hit is None:
                            idx_hit = lower_to_idx.get(cand_lower)
                        if idx_hit is not None:
                            ord_front_idx[t_idx] = idx_hit
                            break
            meta_by_mid[mid] = {
                "is_cloze": is_cloze,
                "is_io": is_io,
                "img_idx": img_idx,
                "occ_idx": occ_idx,
                "hdr_idx": hdr_idx,
                "front_idx": front_idx,
                "ord_front_idx": ord_front_idx,
            }
        return meta_by_mid

    def _load_card_index_meta(
        self,
        col,
        fallback_cids: List[int],
        lang: str = "zh-CN",
        include_front_summary: bool = True,
        include_tags: bool = True,
        include_metrics: bool = True,
        col_sig: Optional[Tuple[Any, ...]] = None,
    ) -> Dict[str, Dict[int, Any]]:
        """Loads per-card index/facet/sort metadata in a single SQL scan."""
        nid_by_cid: Dict[int, int] = {}
        did_by_cid: Dict[int, int] = {}
        ord_by_cid: Dict[int, int] = {}
        due_by_cid: Dict[int, int] = {}
        ivl_by_cid: Dict[int, int] = {}
        lapses_by_cid: Dict[int, int] = {}
        stability_by_cid: Dict[int, float] = {}
        mastery_by_cid: Dict[int, int] = {}
        status_by_cid: Dict[int, str] = {}
        diff_by_cid: Dict[int, str] = {}
        flags_by_cid: Dict[int, int] = {}
        tags_by_cid: Dict[int, List[str]] = {}
        sfld_by_cid: Dict[int, str] = {}
        note_cids_by_nid: Dict[int, List[int]] = {}
        today = int(getattr(getattr(col, "sched", None), "today", 0) or 0)
        empty_title = "未命名" if lang == "zh-CN" else "Untitled"
        empty_io_title = "图片遮挡" if lang == "zh-CN" else "Image Occlusion"

        if col_sig is None:
            col_sig = self._get_collection_cache_signature(col)
        now_mono = time.monotonic()
        index_cache_key: Optional[Tuple[Any, ...]] = (
            (
                col_sig,
                lang if include_front_summary else "",
                bool(include_front_summary),
                bool(include_tags),
                bool(include_metrics),
            )
            if col_sig is not None
            else None
        )
        if index_cache_key is not None:
            cached_meta = self._index_meta_cache.get(index_cache_key)
            if cached_meta is not None and (now_mono - cached_meta[0]) <= self._candidate_cache_ttl:
                return cached_meta[1]
            # Reuse a richer cached snapshot for the same col_sig when a superset is already hot.
            for k_meta, (ts_meta, meta_dict) in list(self._index_meta_cache.items()):
                if (now_mono - ts_meta) > self._candidate_cache_ttl or k_meta[0] != col_sig:
                    continue
                _, k_lang, k_front, k_tags, k_metrics = k_meta
                if (
                    (not include_front_summary or (k_front and k_lang == lang))
                    and (not include_tags or k_tags)
                    and (not include_metrics or k_metrics)
                ):
                    return meta_dict

        if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
            try:
                if not include_front_summary and not include_tags and not include_metrics:
                    rows = col.db.all(
                        "SELECT id, nid, ord, type, queue, due, flags, did FROM cards"
                    )
                    for row in rows:
                        cid = int(row[0])
                        nid = int(row[1] or cid)
                        ord_val = int(row[2] or 0)
                        ctype_val = int(row[3] or 0)
                        queue_val = int(row[4] or 0)
                        due_val = int(row[5] or 0)
                        if due_val > 2147483647 or due_val < -2147483648:
                            due_val = 0
                        flags_val = int(row[6] or 0) & 7
                        did_val = int(row[7] or 1)
                        nid_by_cid[cid] = nid
                        did_by_cid[cid] = did_val
                        ord_by_cid[cid] = ord_val
                        due_by_cid[cid] = due_val
                        flags_by_cid[cid] = flags_val
                        bucket = note_cids_by_nid.get(nid)
                        if bucket is None:
                            note_cids_by_nid[nid] = [cid]
                        else:
                            bucket.append(cid)
                        if queue_val == -1:
                            st_val = "suspended"
                        elif queue_val == -2 or queue_val == -3:
                            st_val = "buried"
                        elif ctype_val == 0 or queue_val == 0:
                            st_val = "new"
                        elif queue_val == 1 or queue_val == 3 or (queue_val == 2 and due_val <= today):
                            st_val = "due"
                        else:
                            st_val = "review"
                        status_by_cid[cid] = st_val
                    result_light = {
                        "nid": nid_by_cid,
                        "did": did_by_cid,
                        "ord": ord_by_cid,
                        "due": due_by_cid,
                        "ivl": ivl_by_cid,
                        "lapses": lapses_by_cid,
                        "stability": stability_by_cid,
                        "mastery": mastery_by_cid,
                        "status": status_by_cid,
                        "diff": diff_by_cid,
                        "flags": flags_by_cid,
                        "tags": tags_by_cid,
                        "sfld": sfld_by_cid,
                        "note_cids": note_cids_by_nid,
                    }
                    self._store_index_meta_cache(index_cache_key, col_sig, now_mono, result_light)
                    return result_light

                if include_front_summary:
                    rows = col.db.all(
                        "SELECT c.id, c.nid, c.ord, c.type, c.queue, c.due, c.ivl, c.reps, "
                        "c.lapses, c.flags, c.data, n.tags, n.sfld, c.did, n.flds, n.mid "
                        "FROM cards c LEFT JOIN notes n ON c.nid = n.id"
                    )
                    model_front_meta = self._build_model_front_meta(col)
                elif include_tags:
                    rows = col.db.all(
                        "SELECT c.id, c.nid, c.ord, c.type, c.queue, c.due, c.ivl, c.reps, "
                        "c.lapses, c.flags, c.data, n.tags, NULL, c.did "
                        "FROM cards c LEFT JOIN notes n ON c.nid = n.id"
                    )
                    model_front_meta = {}
                else:
                    rows = col.db.all(
                        "SELECT id, nid, ord, type, queue, due, ivl, reps, "
                        "lapses, flags, data, NULL, NULL, did "
                        "FROM cards"
                    )
                    model_front_meta = {}

                fsrs_d_search = _FSRS_D_RE.search
                fsrs_s_search = _FSRS_S_RE.search
                cloze_search = CLOZE_RE.search
                empty_tags: List[str] = []
                for row in rows:
                    cid = int(row[0])
                    nid = int(row[1] or cid)
                    ord_val = int(row[2] or 0)
                    ctype_val = int(row[3] or 0)
                    queue_val = int(row[4] or 0)
                    due_val = int(row[5] or 0)
                    # Anki 26 Rust Card.due is signed 32-bit int; out-of-range 64-bit values read back as 0.
                    if due_val > 2147483647 or due_val < -2147483648:
                        due_val = 0
                    ivl_val = int(row[6] or 0)
                    reps_val = int(row[7] or 0)
                    lapses_val = int(row[8] or 0)
                    flags_val = int(row[9] or 0) & 7
                    data_raw = row[10]
                    tags_raw = row[11]
                    sfld_raw = row[12]
                    did_val = int(row[13] or 1) if len(row) > 13 else 1
                    flds_raw = row[14] if len(row) > 14 else None
                    mid_val = int(row[15] or 0) if len(row) > 15 and row[15] is not None else 0

                    diff_val: Optional[float] = None
                    stab_val: Optional[float] = None
                    if data_raw and isinstance(data_raw, str):
                        if '"d"' in data_raw:
                            m_d = fsrs_d_search(data_raw)
                            if m_d:
                                v_d = float(m_d.group(1))
                                if v_d > 0:
                                    diff_val = v_d
                        if '"s"' in data_raw:
                            m_s = fsrs_s_search(data_raw)
                            if m_s:
                                v_s = float(m_s.group(1))
                                if v_s > 0:
                                    stab_val = round(v_s, 1)
                    if diff_val is None:
                        diff_val = 7.5 if lapses_val > 1 else 4.8
                    if stab_val is None:
                        stab_val = float(max(1, ivl_val or 3))
                    mastery_val = min(98, max(0, round(min(stab_val / 25.0, 1.0) * 85 + (15 if reps_val > 0 else 0))))

                    nid_by_cid[cid] = nid
                    did_by_cid[cid] = did_val
                    ord_by_cid[cid] = ord_val
                    due_by_cid[cid] = due_val
                    ivl_by_cid[cid] = ivl_val
                    lapses_by_cid[cid] = lapses_val
                    stability_by_cid[cid] = stab_val
                    mastery_by_cid[cid] = mastery_val
                    bucket = note_cids_by_nid.get(nid)
                    if bucket is None:
                        note_cids_by_nid[nid] = [cid]
                    else:
                        bucket.append(cid)
                    if queue_val == -1:
                        st_val = "suspended"
                    elif queue_val == -2 or queue_val == -3:
                        st_val = "buried"
                    elif ctype_val == 0 or queue_val == 0:
                        st_val = "new"
                    elif queue_val == 1 or queue_val == 3 or (queue_val == 2 and due_val <= today):
                        st_val = "due"
                    else:
                        st_val = "review"
                    status_by_cid[cid] = st_val
                    if diff_val >= 6.5 or lapses_val >= 2:
                        diff_by_cid[cid] = "high"
                    elif diff_val >= 4.0:
                        diff_by_cid[cid] = "medium"
                    else:
                        diff_by_cid[cid] = "low"
                    flags_by_cid[cid] = flags_val
                    if include_tags:
                        tags_by_cid[cid] = tags_raw.split() if tags_raw else empty_tags

                    if include_front_summary:
                        front_summary = ""
                        if flds_raw is not None:
                            parts = str(flds_raw).split("\x1f")
                            m_info = model_front_meta.get(mid_val)
                            if (
                                m_info
                                and m_info["is_io"]
                                and m_info["img_idx"] < len(parts)
                                and m_info["occ_idx"] < len(parts)
                                and parts[m_info["img_idx"]].strip()
                                and parts[m_info["occ_idx"]]
                            ):
                                hdr_idx = m_info["hdr_idx"]
                                hdr_raw = parts[hdr_idx] if hdr_idx is not None and hdr_idx < len(parts) else ""
                                front_summary = plain_text_of(hdr_raw) if hdr_raw else ""
                                if not front_summary:
                                    front_summary = empty_io_title
                            else:
                                pick_idx = (
                                    m_info["ord_front_idx"].get(ord_val, m_info["front_idx"])
                                    if m_info
                                    else 0
                                )
                                raw_front = parts[pick_idx] if pick_idx < len(parts) else ""
                                if m_info and m_info["is_cloze"] and not cloze_search(raw_front):
                                    for part_val in parts:
                                        if cloze_search(part_val):
                                            raw_front = part_val
                                            break
                                if raw_front:
                                    front_summary = plain_text_of(raw_front)
                        elif sfld_raw:
                            front_summary = plain_text_of(str(sfld_raw))
                        sfld_by_cid[cid] = front_summary
                result_full = {
                    "nid": nid_by_cid,
                    "did": did_by_cid,
                    "ord": ord_by_cid,
                    "due": due_by_cid,
                    "ivl": ivl_by_cid,
                    "lapses": lapses_by_cid,
                    "stability": stability_by_cid,
                    "mastery": mastery_by_cid,
                    "status": status_by_cid,
                    "diff": diff_by_cid,
                    "flags": flags_by_cid,
                    "tags": tags_by_cid,
                    "sfld": sfld_by_cid,
                    "note_cids": note_cids_by_nid,
                }
                self._store_index_meta_cache(index_cache_key, col_sig, now_mono, result_full)
                return result_full
            except Exception:
                pass

        for cid in set(fallback_cids):
            try:
                card = col.get_card(int(cid))
                note = col.get_note(card.nid) if hasattr(col, "get_note") else card.note()
                stab_val, diff_lvl, mastery_val = self._compute_card_memory_metrics(card)
                lapses_val = int(getattr(card, "lapses", 0) or 0)
                ivl_val = int(getattr(card, "ivl", 0) or 0)
                cid_int = int(cid)
                nid_int = int(getattr(card, "nid", None) or getattr(note, "id", cid_int) or cid_int)
                nid_by_cid[cid_int] = nid_int
                did_by_cid[cid_int] = int(getattr(card, "did", 1) or 1)
                ord_by_cid[cid_int] = int(getattr(card, "ord", 0) or 0)
                due_by_cid[cid_int] = int(getattr(card, "due", 0) or 0)
                ivl_by_cid[cid_int] = ivl_val
                lapses_by_cid[cid_int] = lapses_val
                stability_by_cid[cid_int] = stab_val
                mastery_by_cid[cid_int] = mastery_val
                status_by_cid[cid_int] = self._determine_card_status(col, card)
                diff_by_cid[cid_int] = diff_lvl
                flags_by_cid[cid_int] = int(getattr(card, "flags", 0) or 0) & 7
                tags_by_cid[cid_int] = list(getattr(note, "tags", []) or [])
                sfld_val = str(getattr(note, "sfld", "") or "")
                if not sfld_val and hasattr(note, "items"):
                    f_vals = list(dict(note.items()).values())
                    sfld_val = str(f_vals[0]) if f_vals else ""
                sfld_by_cid[cid_int] = self._strip_html_for_summary(sfld_val)
            except Exception:
                continue

        return {
            "nid": nid_by_cid,
            "did": did_by_cid,
            "ord": ord_by_cid,
            "due": due_by_cid,
            "ivl": ivl_by_cid,
            "lapses": lapses_by_cid,
            "stability": stability_by_cid,
            "mastery": mastery_by_cid,
            "status": status_by_cid,
            "diff": diff_by_cid,
            "flags": flags_by_cid,
            "tags": tags_by_cid,
            "sfld": sfld_by_cid,
            "note_cids": note_cids_by_nid,
        }

    def _load_card_facet_meta(
        self, col, fallback_cids: List[int]
    ) -> Tuple[Dict[int, str], Dict[int, int], Dict[int, List[str]]]:
        """Compatibility wrapper returning (diff_by_cid, flags_by_cid, tags_by_cid)."""
        meta = self._load_card_index_meta(col, fallback_cids)
        return meta["diff"], meta["flags"], meta["tags"]

    @staticmethod
    def _group_cids_by_note(
        cids: List[int], meta: Dict[str, Dict[int, Any]]
    ) -> List[Tuple[int, List[int]]]:
        """Group matching card IDs by note ID while preserving first-seen search order."""
        nid_map = meta["nid"]
        grouped: Dict[int, List[int]] = {}
        for raw_cid in cids:
            cid = int(raw_cid)
            nid = int(nid_map.get(cid, cid))
            bucket = grouped.get(nid)
            if bucket is None:
                grouped[nid] = [cid]
            else:
                bucket.append(cid)
        return list(grouped.items())

    @staticmethod
    def _pick_representative_cid(
        group_cids: List[int], meta: Dict[str, Dict[int, Any]]
    ) -> int:
        """Pick the most actionable sibling card in a note group (due > completed > new > review > buried > suspended)."""
        if len(group_cids) <= 1:
            return int(group_cids[0])
        status_map = meta["status"]
        due_map = meta["due"]
        ord_map = meta["ord"]
        return min(
            group_cids,
            key=lambda cid: (
                _STATUS_PRIORITY.get(status_map.get(int(cid), "review"), 3),
                int(due_map.get(int(cid), 0)),
                int(ord_map.get(int(cid), 0)),
                int(cid),
            ),
        )

    @staticmethod
    def _note_group_facets(
        group_cids: List[int], meta: Dict[str, Dict[int, Any]]
    ) -> Tuple[str, int, List[str]]:
        """Aggregate (difficultyLevel, flag, tags) for a note group consistently with serialized rows."""
        diff_map = meta["diff"]
        flags_map = meta["flags"]
        tags_map = meta["tags"]
        note_diff = max(
            (diff_map.get(int(c), "medium") for c in group_cids),
            key=lambda d: _DIFF_RANK.get(d, 1),
            default="medium",
        )
        note_flag = next(
            (flags_map.get(int(c), 0) & 7 for c in group_cids if (flags_map.get(int(c), 0) & 7) > 0),
            0,
        )
        note_tags = list(tags_map.get(int(group_cids[0]), ()))
        return note_diff, note_flag, note_tags

    def _store_index_meta_cache(
        self,
        cache_key: Optional[Tuple[Any, ...]],
        col_sig: Optional[Tuple[Any, ...]],
        now_mono: float,
        meta: Dict[str, Dict[int, Any]],
    ) -> None:
        if cache_key is None or col_sig is None:
            return
        stale_keys = [
            k
            for k, v in self._index_meta_cache.items()
            if k[0] != col_sig or (now_mono - v[0]) > self._candidate_cache_ttl
        ]
        for k in stale_keys:
            self._index_meta_cache.pop(k, None)
        while len(self._index_meta_cache) >= 4:
            oldest_key = min(self._index_meta_cache.items(), key=lambda kv: kv[1][0])[0]
            self._index_meta_cache.pop(oldest_key, None)
        self._index_meta_cache[cache_key] = (now_mono, meta)

    @staticmethod
    def _copy_facet_counts(raw_out: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "statusCounts": dict(raw_out.get("statusCounts") or {}),
            "difficultyCounts": dict(raw_out.get("difficultyCounts") or {}),
            "flagCounts": dict(raw_out.get("flagCounts") or {}),
            "tagCounts": dict(raw_out.get("tagCounts") or {}),
            "tagAllCount": int(raw_out.get("tagAllCount", 0)),
            "deckCounts": dict(raw_out.get("deckCounts") or {}),
            "deckAllCount": int(raw_out.get("deckAllCount", 0)),
        }

    def _compute_facet_counts(
        self,
        col,
        cids: List[int],
        raw_q: str,
        status: str,
        difficulty_filter: str,
        flag_filter_raw: str,
        tag: Any,
        deck_id: Any,
        group_by_note: bool = True,
        return_index: bool = False,
        lang: str = "zh-CN",
        include_front_summary: bool = True,
        col_sig: Optional[Tuple[Any, ...]] = None,
    ) -> Any:
        """
        Computes cross-faceted dropdown counts across the entire matching Anki collection
        (note-deduplicated when group_by_note=True so counts match grouped Library rows 1:1).
        """
        is_unfiltered_base = (
            not raw_q
            and status == "all"
            and (not tag or tag == "all")
            and (not deck_id or deck_id == "all")
            and flag_filter_raw == "all"
        )
        if col_sig is None:
            col_sig = self._get_collection_cache_signature(col)
        now_mono = time.monotonic()
        unfiltered_cache_key: Optional[Tuple[Any, ...]] = (
            (
                col_sig,
                raw_q,
                status,
                difficulty_filter,
                flag_filter_raw,
                str(tag or ""),
                str(deck_id or ""),
                bool(group_by_note),
            )
            if col_sig is not None
            else None
        )
        if unfiltered_cache_key is not None:
            cached_facets = self._unfiltered_facets_cache.get(unfiltered_cache_key)
            if (
                cached_facets is not None
                and (now_mono - cached_facets[0]) <= self._candidate_cache_ttl
            ):
                out_copy = self._copy_facet_counts(cached_facets[1])
                if not return_index:
                    return out_copy
                meta = self._load_card_index_meta(
                    col,
                    cids,
                    lang=lang,
                    include_front_summary=include_front_summary,
                    col_sig=col_sig,
                )
                return out_copy, meta

        if is_unfiltered_base and not hasattr(col, "_cards"):
            meta = self._load_card_index_meta(
                col,
                cids,
                lang=lang,
                include_front_summary=include_front_summary,
                col_sig=col_sig,
            )
            status_map = meta["status"]
            status_cids_by_key: Dict[str, List[int]] = {
                "all": cids,
                "due": [],
                "new": [],
                "completed": self._safe_find_cards(col, "rated:1"),
                "review": [],
                "suspended": [],
                "buried": [],
            }
            for raw_c in cids:
                c_int = int(raw_c)
                st_val = status_map.get(c_int, "review")
                if st_val in status_cids_by_key:
                    status_cids_by_key[st_val].append(c_int)
            no_flag_cids = cids
            no_tag_cids = cids
            no_deck_cids = cids
        else:
            status_cids_by_key = {}
            for st_key in ("all", "due", "new", "completed", "review", "suspended", "buried"):
                if st_key == status:
                    status_cids_by_key[st_key] = cids
                else:
                    st_query = self._build_anki_search_query(
                        col, raw_q=raw_q, status=st_key, tag=tag, deck_id=deck_id, flag=flag_filter_raw
                    )
                    status_cids_by_key[st_key] = self._safe_find_cards(col, st_query)

            no_flag_cids = (
                cids
                if flag_filter_raw == "all"
                else self._safe_find_cards(
                    col,
                    self._build_anki_search_query(
                        col, raw_q=raw_q, status=status, tag=tag, deck_id=deck_id, flag="all"
                    ),
                )
            )
            no_tag_cids = (
                cids
                if (not tag or tag == "all")
                else self._safe_find_cards(
                    col,
                    self._build_anki_search_query(
                        col, raw_q=raw_q, status=status, tag="all", deck_id=deck_id, flag=flag_filter_raw
                    ),
                )
            )
            no_deck_cids = (
                cids
                if (not deck_id or deck_id == "all")
                else self._safe_find_cards(
                    col,
                    self._build_anki_search_query(
                        col, raw_q=raw_q, status=status, tag=tag, deck_id="all", flag=flag_filter_raw
                    ),
                )
            )

            fallback_pool = list(cids) + list(no_flag_cids) + list(no_tag_cids) + list(no_deck_cids)
            if difficulty_filter in ("high", "medium", "low") or group_by_note:
                for st_cids in status_cids_by_key.values():
                    fallback_pool.extend(st_cids)

            meta = self._load_card_index_meta(
                col,
                fallback_pool,
                lang=lang,
                include_front_summary=include_front_summary,
                col_sig=col_sig,
            )
        diff_by_cid = meta["diff"]
        flags_by_cid = meta["flags"]
        tags_by_cid = meta["tags"]
        did_by_cid = meta.get("did", {})
        has_diff = difficulty_filter in ("high", "medium", "low")
        grouped_cache: Dict[int, List[Tuple[int, List[int]]]] = {}
        units_cache: Dict[int, List[Tuple[str, int, List[str]]]] = {}

        def get_grouped(unit_cids: List[int]) -> List[Tuple[int, List[int]]]:
            key = id(unit_cids)
            cached_grp = grouped_cache.get(key)
            if cached_grp is None:
                cached_grp = self._group_cids_by_note(unit_cids, meta)
                grouped_cache[key] = cached_grp
            return cached_grp

        def get_facet_units(unit_cids: List[int]) -> List[Tuple[str, int, List[str]]]:
            key = id(unit_cids)
            cached_units = units_cache.get(key)
            if cached_units is not None:
                return cached_units
            if not group_by_note:
                cached_units = [
                    (
                        diff_by_cid.get(int(raw_c), "medium"),
                        flags_by_cid.get(int(raw_c), 0) & 7,
                        tags_by_cid.get(int(raw_c), ()),
                    )
                    for raw_c in unit_cids
                ]
            else:
                cached_units = [
                    self._note_group_facets(grp, meta)
                    for _, grp in get_grouped(unit_cids)
                ]
            units_cache[key] = cached_units
            return cached_units

        status_counts: Dict[str, int] = {}
        for st_key, st_cids in status_cids_by_key.items():
            if has_diff:
                status_counts[st_key] = sum(
                    1 for u_diff, _, _ in get_facet_units(st_cids) if u_diff == difficulty_filter
                )
            else:
                status_counts[st_key] = (
                    len(get_grouped(st_cids)) if group_by_note else len(st_cids)
                )

        current_units = get_facet_units(cids)
        difficulty_counts: Dict[str, int] = {"all": len(current_units), "high": 0, "medium": 0, "low": 0}
        for u_diff, _, _ in current_units:
            difficulty_counts[u_diff] = difficulty_counts.get(u_diff, 0) + 1

        flag_counts: Dict[str, int] = {
            "all": 0,
            "flagged": 0,
            "1": 0,
            "2": 0,
            "3": 0,
            "4": 0,
            "5": 0,
            "6": 0,
            "7": 0,
        }
        for u_diff, u_flag, _ in get_facet_units(no_flag_cids):
            if has_diff and u_diff != difficulty_filter:
                continue
            flag_counts["all"] += 1
            if u_flag > 0:
                flag_counts["flagged"] += 1
                f_key = str(u_flag)
                flag_counts[f_key] = flag_counts.get(f_key, 0) + 1

        tag_counts: Dict[str, int] = {}
        tag_all_count = 0
        for u_diff, _, u_tags in get_facet_units(no_tag_cids):
            if has_diff and u_diff != difficulty_filter:
                continue
            tag_all_count += 1
            for tg in set(u_tags):
                tag_counts[tg] = tag_counts.get(tg, 0) + 1

        deck_ancestors = self._build_deck_ancestor_ids(col)
        deck_counts: Dict[str, int] = {}
        deck_all_count = 0
        if not group_by_note:
            for raw_c in no_deck_cids:
                c_int = int(raw_c)
                if has_diff and diff_by_cid.get(c_int, "medium") != difficulty_filter:
                    continue
                deck_all_count += 1
                d_int = int(did_by_cid.get(c_int, 1) or 1)
                for anc_id in deck_ancestors.get(d_int, (str(d_int),)):
                    deck_counts[anc_id] = deck_counts.get(anc_id, 0) + 1
        else:
            no_deck_groups = get_grouped(no_deck_cids)
            no_deck_units = get_facet_units(no_deck_cids)
            for (_, grp), (u_diff, _, _) in zip(no_deck_groups, no_deck_units):
                if has_diff and u_diff != difficulty_filter:
                    continue
                deck_all_count += 1
                seen_dids = set()
                for c_int in grp:
                    d_int = int(did_by_cid.get(int(c_int), 1) or 1)
                    for anc_id in deck_ancestors.get(d_int, (str(d_int),)):
                        seen_dids.add(anc_id)
                for anc_id in seen_dids:
                    deck_counts[anc_id] = deck_counts.get(anc_id, 0) + 1

        out = {
            "statusCounts": status_counts,
            "difficultyCounts": difficulty_counts,
            "flagCounts": flag_counts,
            "tagCounts": tag_counts,
            "tagAllCount": tag_all_count,
            "deckCounts": deck_counts,
            "deckAllCount": deck_all_count,
        }
        if unfiltered_cache_key is not None and col_sig is not None:
            stale_facet_keys = [
                k
                for k, v in self._unfiltered_facets_cache.items()
                if k[0] != col_sig or (now_mono - v[0]) > self._candidate_cache_ttl
            ]
            for k in stale_facet_keys:
                self._unfiltered_facets_cache.pop(k, None)
            while (
                len(self._unfiltered_facets_cache) >= 4
                and unfiltered_cache_key not in self._unfiltered_facets_cache
            ):
                oldest_fkey = min(
                    self._unfiltered_facets_cache.items(), key=lambda kv: kv[1][0]
                )[0]
                self._unfiltered_facets_cache.pop(oldest_fkey, None)
            self._unfiltered_facets_cache[unfiltered_cache_key] = (
                now_mono,
                self._copy_facet_counts(out),
            )
        return (out, meta) if return_index else out

    @staticmethod
    def _build_deck_ancestor_ids(col) -> Dict[int, Tuple[str, ...]]:
        """Map each deck ID to a tuple of (self_id_str, parent_id_str, ...) for hierarchical facet rollups."""
        raw_pairs: List[Tuple[int, str]] = []
        decks_mgr = getattr(col, "decks", None)
        if decks_mgr is not None:
            try:
                if hasattr(decks_mgr, "all_names_and_ids"):
                    for d in decks_mgr.all_names_and_ids():
                        did_val = int(getattr(d, "id", 0) or 0)
                        dname = str(getattr(d, "name", "") or "").replace("\x1f", "::")
                        if did_val:
                            raw_pairs.append((did_val, dname))
                elif hasattr(decks_mgr, "all"):
                    for d in decks_mgr.all():
                        if isinstance(d, dict):
                            did_val = int(d.get("id", 0) or 0)
                            dname = str(d.get("name", "") or "").replace("\x1f", "::")
                            if did_val:
                                raw_pairs.append((did_val, dname))
            except Exception:
                pass
        name_to_id: Dict[str, str] = {name: str(did_val) for did_val, name in raw_pairs if name}
        ancestors: Dict[int, Tuple[str, ...]] = {}
        for did_val, full_name in raw_pairs:
            parts = full_name.split("::") if full_name else []
            chain: List[str] = [str(did_val)]
            for idx in range(1, len(parts)):
                prefix = "::".join(parts[:idx])
                anc_id = name_to_id.get(prefix)
                if anc_id and anc_id not in chain:
                    chain.append(anc_id)
            ancestors[did_val] = tuple(chain)
        return ancestors

    @staticmethod
    def _resolve_nids_for_cids(col, card_ids: List[int]) -> List[int]:
        """Resolve distinct note IDs for a list of card IDs using batched SQL when available."""
        if not card_ids:
            return []
        if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
            try:
                nids_ordered: List[int] = []
                seen = set()
                for start in range(0, len(card_ids), 500):
                    chunk = card_ids[start : start + 500]
                    placeholders = ",".join("?" for _ in chunk)
                    rows = col.db.all(
                        f"SELECT DISTINCT nid FROM cards WHERE id IN ({placeholders})",
                        *chunk,
                    )
                    for r in rows:
                        if r and r[0] is not None:
                            nid = int(r[0])
                            if nid not in seen:
                                seen.add(nid)
                                nids_ordered.append(nid)
                return nids_ordered
            except Exception:
                pass
        nids_set = set()
        for cid in card_ids:
            try:
                c = col.get_card(cid)
                if c and getattr(c, "nid", None):
                    nids_set.add(int(c.nid))
            except Exception:
                pass
        return list(nids_set)

    @staticmethod
    def _expand_note_card_ids(col, card_ids: List[int]) -> List[int]:
        """Expand representative card IDs to all sibling card IDs on their notes, preserving order."""
        if not card_ids:
            return []
        if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
            try:
                cid_to_nid: Dict[int, int] = {}
                for start in range(0, len(card_ids), 500):
                    chunk = [int(x) for x in card_ids[start : start + 500]]
                    placeholders = ",".join("?" for _ in chunk)
                    for r in col.db.all(
                        f"SELECT id, nid FROM cards WHERE id IN ({placeholders})",
                        *chunk,
                    ):
                        cid_to_nid[int(r[0])] = int(r[1])
                unique_nids = list(dict.fromkeys(cid_to_nid.values()))
                nid_to_sibs: Dict[int, List[int]] = {}
                for start in range(0, len(unique_nids), 500):
                    chunk = unique_nids[start : start + 500]
                    placeholders = ",".join("?" for _ in chunk)
                    for r in col.db.all(
                        f"SELECT nid, id FROM cards WHERE nid IN ({placeholders}) ORDER BY ord ASC, id ASC",
                        *chunk,
                    ):
                        nid_to_sibs.setdefault(int(r[0]), []).append(int(r[1]))
                seen = set()
                expanded: List[int] = []
                for raw_cid in card_ids:
                    cid = int(raw_cid)
                    nid = cid_to_nid.get(cid)
                    siblings = nid_to_sibs.get(nid, [cid]) if nid is not None else [cid]
                    if cid not in siblings:
                        siblings = [cid] + list(siblings)
                    for scid in siblings:
                        if scid not in seen:
                            seen.add(scid)
                            expanded.append(scid)
                return expanded
            except Exception:
                pass

        seen = set()
        expanded: List[int] = []
        for raw_cid in card_ids:
            cid = int(raw_cid)
            siblings: List[int] = [cid]
            try:
                card = col.get_card(cid)
                note = col.get_note(card.nid) if hasattr(col, "get_note") else card.note()
                if note is not None and hasattr(note, "card_ids"):
                    raw_sibs = [int(x) for x in note.card_ids()]
                    if raw_sibs:
                        siblings = []
                        for scid in raw_sibs:
                            try:
                                sc = col.get_card(scid)
                                if int(getattr(sc, "nid", note.id) or note.id) == int(note.id):
                                    siblings.append(scid)
                            except Exception:
                                continue
                        if cid not in siblings:
                            siblings.insert(0, cid)
            except Exception:
                pass
            for scid in siblings:
                if scid not in seen:
                    seen.add(scid)
                    expanded.append(scid)
        return expanded

    def batch_action(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """
        Executes batch actions from the Library Floating Bar (Page 5 & Bug #10):
        - actionType: 'suspend' | 'unsuspend' | 'bury' | 'unbury' | 'setFlag' | 'addTag' | 'removeTag' | 'findReplace' | 'resetProgress' | 'moveDeck' | 'delete'
        - cardIds: list of card IDs
        - applyToNote: default True — expand card-level actions to all siblings of selected notes
        """
        col = self.col
        action_type = data.get("actionType")
        raw_card_ids = [int(cid) for cid in data.get("cardIds", []) if str(cid).isdigit()]

        if not col or not raw_card_ids:
            return {
                "success": False,
                "affected": 0,
                "actionType": action_type,
                "error": "Collection unavailable or no valid card IDs",
            }

        apply_to_note = bool(data.get("applyToNote", True))
        card_ids = (
            self._expand_note_card_ids(col, raw_card_ids)
            if apply_to_note
            else raw_card_ids
        )

        if action_type == "suspend":
            col.sched.suspend_cards(card_ids)
        elif action_type == "unsuspend":
            col.sched.unsuspend_cards(card_ids)
        elif action_type == "bury":
            col.sched.bury_cards(card_ids, manual=True)
        elif action_type == "unbury":
            col.sched.unbury_cards(card_ids)
        elif action_type == "setFlag":
            try:
                flag_val = max(0, min(7, int(data.get("flag", 0) or 0)))
            except Exception:
                flag_val = 0
            native_done = False
            if hasattr(col, "set_user_flag_for_cards"):
                try:
                    col.set_user_flag_for_cards(flag_val, card_ids)
                    native_done = not hasattr(col, "_cards")
                except Exception:
                    native_done = False
            if not native_done:
                for cid in card_ids:
                    try:
                        c = col.get_card(int(cid))
                        if c is not None:
                            prev_f = int(getattr(c, "flags", 0) or 0)
                            c.flags = (prev_f & ~7) | (flag_val & 7)
                            if hasattr(col, "update_card"):
                                col.update_card(c)
                    except Exception:
                        pass
        elif action_type == "delete":
            nids = self._resolve_nids_for_cids(col, card_ids)
            if nids:
                col.remove_notes(nids)
        elif action_type == "addTag":
            raw_tags = str(data.get("tag", "")).strip()
            tag_list = [t.strip() for t in re.split(r"[\s,，]+", raw_tags) if t.strip()]
            if tag_list:
                nids = self._resolve_nids_for_cids(col, card_ids)
                notes = []
                for nid in nids:
                    try:
                        n = col.get_note(nid)
                        for t in tag_list:
                            n.add_tag(t)
                        notes.append(n)
                    except Exception:
                        pass
                if notes:
                    col.update_notes(notes)
        elif action_type == "removeTag":
            raw_tags = str(data.get("tag", "")).strip()
            tag_list = [t.strip() for t in re.split(r"[\s,，]+", raw_tags) if t.strip()]
            if tag_list:
                nids = self._resolve_nids_for_cids(col, card_ids)
                notes = []
                for nid in nids:
                    try:
                        n = col.get_note(nid)
                        for t in tag_list:
                            if hasattr(n, "remove_tag"):
                                n.remove_tag(t)
                            if hasattr(n, "tags") and isinstance(n.tags, list):
                                n.tags = [x for x in n.tags if x != t]
                        notes.append(n)
                    except Exception:
                        pass
                if notes:
                    col.update_notes(notes)
        elif action_type == "findReplace":
            find_text = str(data.get("findText", "") or "")
            replace_text = str(data.get("replaceText", "") or "")
            field_scope = str(data.get("fieldScope", "all") or "all").strip()
            ignore_case = bool(data.get("ignoreCase", False))

            if not find_text:
                return {
                    "success": False,
                    "affected": 0,
                    "actionType": action_type,
                    "error": "Find text cannot be empty",
                }

            pattern = re.compile(re.escape(find_text), re.I if ignore_case else 0)
            nids = self._resolve_nids_for_cids(col, card_ids)

            modified_notes = 0
            notes_to_update = []
            for nid in nids:
                try:
                    n = col.get_note(nid)
                    f_keys = list(n.keys())
                    if field_scope == "front" and f_keys:
                        target_keys = [f_keys[0]]
                    elif field_scope == "back" and len(f_keys) > 1:
                        target_keys = [f_keys[1]]
                    else:
                        target_keys = f_keys

                    changed = False
                    for fk in target_keys:
                        orig_val = str(n[fk] or "")
                        new_val = pattern.sub(replace_text, orig_val)
                        if new_val != orig_val:
                            n[fk] = new_val
                            changed = True
                    if changed:
                        modified_notes += 1
                        notes_to_update.append(n)
                        if hasattr(col, "update_note"):
                            col.update_note(n)
                except Exception:
                    pass
            if notes_to_update and hasattr(col, "update_notes"):
                try:
                    col.update_notes(notes_to_update)
                except Exception:
                    pass
            self.invalidate_cache()
            return {
                "success": True,
                "affected": len(card_ids),
                "modifiedNotes": modified_notes,
                "replacedCount": modified_notes,
                "actionType": action_type,
            }
        elif action_type == "resetProgress":
            try:
                from anki.scheduler.base import ScheduleCardsAsNew
                col._backend.schedule_cards_as_new(
                    ScheduleCardsAsNew(card_ids=card_ids, restore_position=True, reset_counts=True, log=True)
                )
            except Exception as e:
                return {
                    "success": False,
                    "affected": 0,
                    "actionType": action_type,
                    "error": str(e),
                }
        elif action_type == "moveDeck":
            target_did_raw = data.get("targetDeckId")
            target_deck_name = str(data.get("targetDeckName", "")).strip()
            resolved_did = None
            if target_did_raw and str(target_did_raw).isdigit():
                resolved_did = int(target_did_raw)
            elif target_deck_name:
                out = col.decks.add_normal_deck_with_name(target_deck_name)
                resolved_did = int(out.id)
            elif target_did_raw and str(target_did_raw).strip():
                out = col.decks.add_normal_deck_with_name(str(target_did_raw).strip())
                resolved_did = int(out.id)

            if resolved_did is not None:
                col.set_deck(card_ids, resolved_did)
        else:
            return {
                "success": False,
                "affected": 0,
                "actionType": action_type,
                "error": f"Unknown actionType: {action_type}",
            }

        self.invalidate_cache()
        return {
            "success": True,
            "affected": len(card_ids),
            "actionType": action_type,
        }

    @classmethod
    def _compute_card_memory_metrics(cls, card) -> Tuple[float, str, int]:
        """Return (stability, difficultyLevel, mastery) for any Anki Card or MockCard."""
        memory = getattr(card, "memory_state", None)
        ivl = int(getattr(card, "ivl", 0) or 0)
        lapses = int(getattr(card, "lapses", 0) or 0)
        reps = int(getattr(card, "reps", 0) or 0)
        stability = (
            round(float(memory.stability), 1)
            if memory and hasattr(memory, "stability")
            else float(max(1, ivl or 3))
        )
        difficulty_val = (
            float(memory.difficulty)
            if memory and hasattr(memory, "difficulty")
            else (7.5 if lapses > 1 else 4.8)
        )
        diff_level = cls._resolve_difficulty_level(difficulty_val, lapses)
        mastery = min(98, max(0, round(min(stability / 25.0, 1.0) * 85 + (15 if reps > 0 else 0))))
        return stability, diff_level, mastery

    def _serialize_library_card(
        self,
        col,
        cid: int,
        media_dir: str = "",
        lang: str = "zh-CN",
        style_sink: Optional[Dict[str, str]] = None,
        front_style_sink: Optional[Dict[str, str]] = None,
        matched_cids: Optional[List[int]] = None,
    ) -> Optional[Dict[str, Any]]:
        try:
            card = col.get_card(int(cid))
            note = col.get_note(card.nid) if hasattr(col, "get_note") else card.note()
            deck = col.decks.get(card.did, default=False) or {"id": card.did, "name": "Default"}

            fields_dict = dict(note.items())
            flds = list(fields_dict.values())
            model_id = _notetype_id(note)
            model = None
            try:
                model = note.note_type() if hasattr(note, "note_type") else None
            except Exception:
                model = None
            is_cloze = bool(
                isinstance(model, dict) and int(model.get("type", 0) or 0) == 1
            )
            empty_title = "未命名" if lang == "zh-CN" else "Untitled"

            # Anki 原生 Image Occlusion 的第一个字段是 Occlusion（SVG 覆盖层），
            # 底图在 Image 字段里。若按 flds[0] 直出，用户只会看到几个黑矩形。
            io_front, io_back, io_title = self._render_native_image_occlusion(note)
            native = None
            if io_front:
                front_raw, back_raw = io_front, io_back
                front_clean = io_title or ("图片遮挡" if lang == "zh-CN" else "Image Occlusion")
                back_clean = ""
            else:
                # 与复习界面同源：背面走 Anki 模板引擎，取 flds[1] 会丢掉拓展字段。
                # 列表本身不塞 <style>——几十张卡各带一份既浪费也会互相串味；
                # 样式统一收进 cardStyles，由真正需要还原卡包外观的地方（Cmd+K 预览）注入。
                try:
                    _note_obj = card.note() if hasattr(card, "note") else None
                    _lib_model = (
                        _note_obj.note_type()
                        if _note_obj is not None and hasattr(_note_obj, "note_type")
                        else None
                    ) or {}
                except Exception:
                    _lib_model = {}
                _lib_is_cloze = int(_lib_model.get("type", 0) or 0) == 1
                _use_custom_cloze = bool(
                    _lib_is_cloze and is_custom_styled_cloze_model(_lib_model)
                )

                native = render_native_card_sides(card, media_dir)
                if native.css and style_sink is not None:
                    style_sink.setdefault(model_id, native.css)
                if native.question_css and front_style_sink is not None:
                    front_style_sink.setdefault(model_id, native.question_css)
                # 正面也不能盲取 flds[0]：eggrolls-JLPT10k 把它排在 NoteID 上，
                # 列表里就成了一串 uuid。挑“模板正面真正显示的那个字段”。
                front_key = (
                    resolve_front_field_name(fields_dict, native.question, card)
                    if native.question
                    else (next(iter(fields_dict), "") if fields_dict else "")
                )
                if (
                    _lib_is_cloze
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
                front_raw = fields_dict.get(front_key) or empty_title
                back_raw = native.answer or (flds[1] if len(flds) > 1 else "")
                if _use_custom_cloze and native and native.question and back_raw:
                    back_raw = style_native_cloze_spans(
                        back_raw, is_question_side=False
                    )
                if "Tiếng Việt" in fields_dict and fields_dict["Tiếng Việt"].strip():
                    tv_val = fields_dict["Tiếng Việt"].strip()
                    pa_val = fields_dict.get("Phiên âm", "").strip()
                    if 'class="Tiếng Việt"' not in (back_raw or "") and "class='Tiếng Việt'" not in (back_raw or ""):
                        header_parts = []
                        if pa_val:
                            header_parts.append(f'<div class="Phiên âm">{pa_val}</div>')
                        header_parts.append(f'<div class="Tiếng Việt"><b>{tv_val}</b></div>')
                        back_raw = "".join(header_parts) + (back_raw or "")
                picked_clean = self._strip_html_for_summary(fields_dict.get(front_key, "")) if front_key else ""
                rendered_q_body = re.sub(
                    r'<div\b[^>]*\bclass\s*=\s*["\']?header["\']?[^>]*>[\s\S]*?</div\s*>',
                    "",
                    native.question or "",
                    flags=re.I,
                )
                rendered_q_clean = self._strip_html_for_summary(rendered_q_body)
                sfld_clean = self._strip_html_for_summary(str(getattr(note, "sfld", "") or ""))
                # 优先使用模板正面匹配出的非元数据字段文本或渲染正面文本，sfld 仅在两者均为空时作兜底
                if picked_clean and front_key.strip().lower() not in {"noteid", "note id", "id", "guid", "uuid", "link", "level"}:
                    front_clean = picked_clean
                elif rendered_q_clean:
                    front_clean = rendered_q_clean
                elif sfld_clean:
                    front_clean = sfld_clean
                else:
                    front_clean = empty_title
                back_clean = self._strip_html_for_summary(back_raw)

            show_front_ruby = "<ruby" in (native.question if native else "").lower()
            use_native_q_in_search = bool(
                not io_front
                and native
                and native.question
                and front_clean
                and (
                    front_clean in plain_text_of(native.question)
                    or front_clean.lstrip("～〜~- ").strip() in plain_text_of(native.question)
                )
                and "<" in native.question
            )
            _use_custom_cloze_q = False
            if not io_front and native and native.question:
                try:
                    _q_note = card.note() if hasattr(card, "note") else None
                    _q_model = (
                        _q_note.note_type()
                        if _q_note is not None and hasattr(_q_note, "note_type")
                        else None
                    ) or {}
                    _use_custom_cloze_q = bool(is_custom_styled_cloze_model(_q_model))
                except Exception:
                    _use_custom_cloze_q = False

            front_html_source = (
                style_native_cloze_spans(native.question, is_question_side=True)
                if _use_custom_cloze_q
                else (native.question if use_native_q_in_search else front_raw)
            )
            front_html, front_audio = self._rewrite_media_and_audio(
                front_html_source,
                media_dir,
                strip_furigana_reading=(not show_front_ruby and bool(native and native.question)),
            )
            if native and native.question and not io_front and not use_native_q_in_search:
                hdr_m = re.search(
                    r'<div\b[^>]*\bclass\s*=\s*["\']?header["\']?[^>]*>([\s\S]*?)</div\s*>',
                    native.question,
                    flags=re.I,
                )
                if hdr_m:
                    hdr_plain = plain_text_of(hdr_m.group(1))
                    if hdr_plain and hdr_plain != front_clean and hdr_plain not in front_clean:
                        front_html = (
                            f'<div class="text-[12px] font-medium text-[#8E8E93] mb-1">'
                            f"{html.escape(hdr_plain)}</div>{front_html}"
                        )
            back_html, back_audio = self._rewrite_media_and_audio(
                back_raw, media_dir, reveal_io_masks=True
            )
            has_model_script = model_has_script_code(model)
            if has_model_script:
                has_opaque_field = any(
                    looks_like_opaque_ciphertext(str(v or ""))
                    for k, v in fields_dict.items()
                    if k.strip().lower() not in METADATA_FIELD_LOWER
                )
                placeholder = encrypted_card_placeholder(lang)
                placeholder_html = (
                    f'<div class="text-[12px] text-[var(--text-secondary)]">'
                    f"{html.escape(placeholder)}</div>"
                )
                if looks_like_opaque_ciphertext(front_clean) or (
                    has_opaque_field and front_clean == empty_title
                ):
                    front_clean = placeholder
                if looks_like_opaque_ciphertext(back_clean):
                    back_clean = ""
                if looks_like_opaque_ciphertext(front_html) or (
                    has_opaque_field and not plain_text_of(front_html)
                ):
                    front_html = placeholder_html
                if looks_like_opaque_ciphertext(back_html):
                    back_html = ""
            # 模板渲染已经把 [sound:] 剥进 answer_av_tags，这里补回来并区分正反两面
            answer_audio = native.answer_audio if native else []
            question_audio = native.question_audio if native else []
            front_audio_out, back_audio_out, merged_audio = split_card_side_audio(
                question_audio,
                front_audio,
                answer_audio,
                back_audio,
            )

            if not io_front:
                mcq_mode = detect_mcq_mode(model)
                if mcq_mode:
                    mcq_sum = format_mcq_library_summary(
                        fields_dict,
                        mcq_mode,
                        media_dir=media_dir,
                        lang=lang,
                        resolve_rich_fn=lambda raw_frag, mdir: self._rewrite_media_and_audio(
                            raw_frag, mdir
                        ),
                    )
                    if mcq_sum:
                        front_clean = mcq_sum["frontPlain"] or front_clean
                        front_html = mcq_sum["frontHtml"] or front_html
                        back_clean = mcq_sum["backPlain"]
                        back_html = mcq_sum["backHtml"]
                        replace_front_on_flip = False

            stability, diff_level, mastery = self._compute_card_memory_metrics(card)
            due_text = self._format_due_text(col, card, lang)

            # Bug #9 Fix: Accurately distinguish 'due' vs 'review' (future undue cards)
            card_status = self._determine_card_status(col, card)
            reps_total = int(card.reps or 0)
            lapses_total = int(getattr(card, "lapses", 0) or 0)
            interval_days = int(card.ivl or 0)
            flags_val = int(getattr(card, "flags", 0) or 0) & 7

            # Sibling card aggregation across the note (for multi-cloze / reversed notes)
            raw_note_cids = (
                [int(x) for x in note.card_ids()]
                if hasattr(note, "card_ids")
                else [int(card.id)]
            )
            if int(card.id) not in raw_note_cids:
                raw_note_cids.insert(0, int(card.id))

            real_siblings = []
            for scid in raw_note_cids:
                if int(scid) == int(card.id):
                    real_siblings.append(card)
                    continue
                try:
                    sc = col.get_card(int(scid))
                    if sc is not None and int(getattr(sc, "nid", note.id) or note.id) == int(note.id):
                        real_siblings.append(sc)
                except Exception:
                    continue

            sibling_card_ids = [str(card.id)]
            sibling_count = 1
            sibling_cards_meta: Optional[List[Dict[str, Any]]] = None

            if len(real_siblings) > 1:
                real_siblings.sort(key=lambda sc: (int(getattr(sc, "ord", 0) or 0), int(sc.id)))
                tmpls = model.get("tmpls") if isinstance(model, dict) else None
                sibling_cards_meta = []
                for idx, sc in enumerate(real_siblings):
                    sc_ord = int(getattr(sc, "ord", 0) or 0)
                    if is_cloze and not io_front:
                        sc_label = f"c{sc_ord + 1}"
                    elif isinstance(tmpls, list) and 0 <= sc_ord < len(tmpls) and isinstance(tmpls[sc_ord], dict):
                        sc_label = str(tmpls[sc_ord].get("name") or f"#{idx + 1}")
                    else:
                        sc_label = f"#{idx + 1}"
                    _, sc_diff, sc_mastery = self._compute_card_memory_metrics(sc)
                    sibling_cards_meta.append(
                        {
                            "id": str(sc.id),
                            "ord": sc_ord,
                            "label": sc_label,
                            "status": self._determine_card_status(col, sc),
                            "suspended": int(getattr(sc, "queue", 0) or 0) == -1,
                            "buried": int(getattr(sc, "queue", 0) or 0) in (-2, -3),
                            "dueText": self._format_due_text(col, sc, lang),
                            "mastery": sc_mastery,
                            "difficultyLevel": sc_diff,
                            "flags": int(getattr(sc, "flags", 0) or 0) & 7,
                            "reps": int(getattr(sc, "reps", 0) or 0),
                            "lapses": int(getattr(sc, "lapses", 0) or 0),
                            "intervalDays": int(getattr(sc, "ivl", 0) or 0),
                            "isCloze": bool(is_cloze and not io_front),
                        }
                    )

                sibling_card_ids = [s["id"] for s in sibling_cards_meta]
                sibling_count = len(sibling_cards_meta)
                reps_total = sum(int(s["reps"]) for s in sibling_cards_meta)
                lapses_total = sum(int(s["lapses"]) for s in sibling_cards_meta)
                active_sibs = [s for s in sibling_cards_meta if not s["suspended"]] or sibling_cards_meta
                mastery = round(sum(int(s["mastery"]) for s in active_sibs) / len(active_sibs))
                interval_days = min(int(s["intervalDays"]) for s in active_sibs)
                diff_level = max(
                    (s["difficultyLevel"] for s in sibling_cards_meta),
                    key=lambda d: _DIFF_RANK.get(d, 1),
                )
                matched_id_set = {str(x) for x in matched_cids} if matched_cids else set(sibling_card_ids)
                matched_meta = [s for s in sibling_cards_meta if s["id"] in matched_id_set] or sibling_cards_meta
                first_flagged = next((int(s["flags"]) for s in matched_meta if int(s["flags"]) > 0), 0)
                if first_flagged > 0:
                    flags_val = first_flagged

            # 与复习界面同源：编辑器/预览拿不到这个标志就只能按普通卡处理，
            # 翻面时会在下方重复展示一次正面。Cloze / IO 卡由 helper 统一排除。
            replace_front_on_flip = resolve_replace_front_on_flip(
                card,
                front_clean,
                native.answer if native else "",
                is_cloze=is_cloze,
                is_image_occlusion=bool(io_front),
            )

            out: Dict[str, Any] = {
                "id": str(card.id),
                "noteId": str(note.id),
                "notetypeId": model_id,
                "noteTypeName": str(model.get("name", "Basic") or "Basic") if isinstance(model, dict) else "Basic",
                "isCloze": is_cloze,
                "siblingCardIds": sibling_card_ids,
                "siblingCount": sibling_count,
                "deckId": str(deck["id"]),
                "deckName": deck["name"].split("::")[-1],
                "fullDeckName": deck["name"],
                "front": front_clean,
                "back": back_clean,
                "frontHtml": front_html,
                "backHtml": back_html,
                "replaceFrontOnFlip": replace_front_on_flip,
                "audioFiles": merged_audio,
                "frontAudioFiles": front_audio_out,
                "backAudioFiles": back_audio_out,
                "fields": fields_dict,
                "fieldOrder": list(fields_dict.keys()),
                "tags": list(note.tags),
                "mastery": mastery,
                "stability": stability,
                "difficultyLevel": diff_level,
                "dueText": due_text,
                "dueRaw": int(getattr(card, "due", 0) or 0),
                "status": card_status,
                "suspended": card.queue == -1,
                "buried": card.queue in (-2, -3),
                "flags": flags_val,
                "reps": reps_total,
                "lapses": lapses_total,
                "intervalDays": interval_days,
            }
            if sibling_cards_meta is not None:
                out["siblingCards"] = sibling_cards_meta
            return out
        except Exception:
            return None

    @staticmethod
    def _determine_card_status_raw(today: int, ctype: int, queue: int, due: int) -> str:
        """Classify raw SQLite card fields into Library status."""
        if queue == -1:
            return "suspended"
        if queue in (-2, -3):
            return "buried"
        if ctype == 0 or queue == 0:
            return "new"
        if queue in (1, 3):
            return "due"
        if queue == 2 and due <= today:
            return "due"
        return "review"

    @classmethod
    def _determine_card_status(cls, col, card) -> str:
        """
        Status classification:
        - queue == -1 -> 'suspended' (已暂停)
        - queue in (-2, -3) -> 'buried' (已搁置)
        - type == 0 or queue == 0 -> 'new'
        - queue in (1, 3) (learning / day-learning) -> 'due'
        - queue == 2 and due <= col.sched.today -> 'due'
        - otherwise (already studied review card due in the future) -> 'review'
        """
        today = int(getattr(getattr(col, "sched", None), "today", 0) or 0)
        return cls._determine_card_status_raw(
            today,
            int(getattr(card, "type", 0) or 0),
            int(getattr(card, "queue", 0) or 0),
            int(getattr(card, "due", 0) or 0),
        )

    @staticmethod
    def _render_native_image_occlusion(note):
        """薄委托：具体实现在 media_utils，供 search / review 两个服务共用。"""
        return render_native_image_occlusion(note)

    @staticmethod
    def _rewrite_media_and_audio(
        raw: str,
        media_dir: str,
        strip_furigana_reading: bool = False,
        reveal_io_masks: bool = False,
    ):
        if not raw:
            return "", []
        audios: List[str] = []

        def _snd(m):
            fn = m.group(1).strip()
            if fn and fn not in audios:
                audios.append(fn)
            return ""

        s = SOUND_TAG_RE.sub(_snd, raw)
        s = convert_furigana_to_ruby(s, strip_reading=strip_furigana_reading)
        s = sanitize_card_fragment_html(s, reveal_hints=reveal_io_masks)
        if media_dir:
            s = resolve_media_img_src_for_webview(s, media_dir)
        if "anki-io-rect" in s:
            s = restore_rendered_io_rects(s)
            io_rect_re = re.compile(
                r'<span\b([^>]*?\bclass\s*=\s*["\'][^"\']*\banki-io-rect\b[^"\']*["\'][^>]*)>\s*'
                r"\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}\s*</span>",
                flags=re.I,
            )
            if reveal_io_masks:
                # 背面是答案面：原生遮挡卡的答案就是「图去掉遮罩」，再盖一层琥珀色
                # 反而把用户想看的图挡住了。这里直接摘掉遮罩框，露出底图。
                s = io_rect_re.sub("", s)
            else:
                s = io_rect_re.sub(
                    lambda m: (
                        f'<span{m.group(1).rstrip()[:-1]};background:rgba(245,158,11,0.78);border:1.5px solid #FFFFFF;'
                        f'border-radius:4px;display:flex;align-items:center;justify-content:center;color:#FFFFFF;'
                        f'font-size:9px;font-weight:700;line-height:1;">#{m.group(2)}</span>'
                        if m.group(1).rstrip().endswith(('"', "'"))
                        else f'<span{m.group(1)}>#{m.group(2)}</span>'
                    ),
                    s,
                )
        s = render_cloze_library_html(s)
        return s.strip(), audios

    @staticmethod
    def _strip_html_for_summary(raw: str) -> str:
        return plain_text_of(raw)

    @staticmethod
    def _format_due_text(col, card, lang: str = "zh-CN") -> str:
        if card.queue == -1:
            return "已暂停" if lang == "zh-CN" else "Suspended"
        if card.queue in (-2, -3):
            return "已搁置" if lang == "zh-CN" else "Buried"
        if card.type == 0 or card.queue == 0:
            return "新卡片" if lang == "zh-CN" else "New"
        today = getattr(col.sched, "today", None)
        if today is not None and card.queue in (2, 3):
            diff = int(card.due - today)
            if diff <= 0:
                return "到期 今天" if lang == "zh-CN" else "Due Today"
            elif diff == 1:
                return "到期 明天" if lang == "zh-CN" else "Due Tomorrow"
            else:
                return f"到期 {diff} 天后" if lang == "zh-CN" else f"Due in {diff}d"
        ivl = max(1, int(card.ivl or 1))
        return f"到期 {ivl} 天后" if lang == "zh-CN" else f"Due in {ivl}d"

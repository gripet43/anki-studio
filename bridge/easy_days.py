# -*- coding: utf-8 -*-
"""
Anki Studio — Native Anki Easy Days (`easyDaysPercentages`) Scheduling Engine

Pure, side-effect-free helpers that read Anki 24.11+ / 26.x deck preset
`easyDaysPercentages` (7 floats for Mon..Sun: 1.0 Normal, 0.5 Reduced, 0.0 Minimum)
and compute Easy-Days-aware target due offsets for:
  1. Backlog Rescue (`amortize`: Hamilton weighted apportionment + interleaved round-robin)
  2. Backlog Rescue (`shift`: advance past Minimum rest days)
  3. Vacation Mode (`_shift_due_cards`: symmetric nearest non-minimum nudging with
     hard floor `>= sched_today + days` so cards never land inside the vacation window)
"""

from __future__ import annotations

import datetime
import math
from typing import Any, Dict, List, Optional, Sequence, Tuple

MINIMUM_WEIGHT_THRESHOLD = 0.01
NORMAL_WEIGHT_THRESHOLD = 0.99


def normalize_easy_days(raw: Any) -> Optional[Tuple[float, ...]]:
    """Normalizes a preset's `easyDaysPercentages` into a 7-tuple (Mon..Sun) in [0.0, 1.0].

    Returns ``None`` when Easy Days is absent, malformed, or effectively uniform
    (e.g. all 1.0, all 0.5, or degenerate all 0.0 — matching Anki's own rule that
    uniform weights have no relative scheduling effect).
    """
    if not isinstance(raw, (list, tuple)) or len(raw) != 7:
        return None
    weights: List[float] = []
    for item in raw:
        if isinstance(item, bool):
            return None
        try:
            val = float(item)
        except (TypeError, ValueError):
            return None
        if not math.isfinite(val):
            return None
        weights.append(max(0.0, min(1.0, val)))

    if max(weights) <= MINIMUM_WEIGHT_THRESHOLD:
        return None
    if max(weights) - min(weights) <= 1e-6:
        return None
    return tuple(weights)


def extract_preset_easy_days(conf: Any) -> Optional[Tuple[float, ...]]:
    """Reads `easyDaysPercentages` (or snake_case fallback) from a deck preset dict."""
    if not isinstance(conf, dict):
        return None
    raw = conf.get("easyDaysPercentages")
    if raw is None:
        raw = conf.get("easy_days_percentages")
    return normalize_easy_days(raw)


def classify_easy_day_weight(weight: float) -> str:
    """Classifies a single weekday weight into 'minimum' | 'reduced' | 'normal'."""
    if weight <= MINIMUM_WEIGHT_THRESHOLD:
        return "minimum"
    if weight < NORMAL_WEIGHT_THRESHOLD:
        return "reduced"
    return "normal"


def build_deck_easy_days_map(col: Any) -> Dict[int, Optional[Tuple[float, ...]]]:
    """Maps every normal deck ID (`dyn == 0`) to its preset's normalized 7-tuple (or None)."""
    if col is None:
        return {}
    decks_mgr = getattr(col, "decks", None)
    if decks_mgr is None:
        return {}

    preset_weights: Dict[str, Optional[Tuple[float, ...]]] = {}
    if hasattr(decks_mgr, "all_config"):
        try:
            for conf in decks_mgr.all_config() or []:
                if isinstance(conf, dict) and conf.get("id") is not None:
                    preset_weights[str(conf["id"])] = extract_preset_easy_days(conf)
        except Exception:
            return {}

    deck_map: Dict[int, Optional[Tuple[float, ...]]] = {}
    if hasattr(decks_mgr, "all"):
        try:
            for deck in decks_mgr.all() or []:
                if not isinstance(deck, dict) or deck.get("id") is None:
                    continue
                if int(deck.get("dyn", 0) or 0) == 1:
                    continue
                try:
                    did = int(deck["id"])
                except (TypeError, ValueError):
                    continue
                conf_id = str(deck.get("conf", 1))
                deck_map[did] = preset_weights.get(conf_id)
        except Exception:
            return {}
    return deck_map


def summarize_collection_easy_days(col: Any) -> Dict[str, Any]:
    """Produces a compact, JSON-serializable summary of native Easy Days across normal decks."""
    empty: Dict[str, Any] = {
        "enabled": False,
        "hasMinimumDays": False,
        "hasReducedDays": False,
        "minimumWeekdays": [],
        "reducedWeekdays": [],
        "presetCount": 0,
        "mixedPresets": False,
        "effectiveWeights": None,
    }
    if col is None:
        return empty
    decks_mgr = getattr(col, "decks", None)
    if decks_mgr is None:
        return empty

    preset_weights: Dict[str, Optional[Tuple[float, ...]]] = {}
    if hasattr(decks_mgr, "all_config"):
        try:
            for conf in decks_mgr.all_config() or []:
                if isinstance(conf, dict) and conf.get("id") is not None:
                    preset_weights[str(conf["id"])] = extract_preset_easy_days(conf)
        except Exception:
            return empty

    used_conf_ids: set = set()
    used_weight_patterns: set = set()
    active_conf_ids: set = set()
    if hasattr(decks_mgr, "all"):
        try:
            for deck in decks_mgr.all() or []:
                if not isinstance(deck, dict) or deck.get("id") is None:
                    continue
                if int(deck.get("dyn", 0) or 0) == 1:
                    continue
                conf_id = str(deck.get("conf", 1))
                used_conf_ids.add(conf_id)
                w = preset_weights.get(conf_id)
                used_weight_patterns.add(w)
                if w is not None:
                    active_conf_ids.add(conf_id)
        except Exception:
            return empty

    # Fallback if a mock collection exposes `all_config()` without `all()`
    if not used_conf_ids and preset_weights:
        for conf_id, w in preset_weights.items():
            used_conf_ids.add(conf_id)
            used_weight_patterns.add(w)
            if w is not None:
                active_conf_ids.add(conf_id)

    active_patterns = [w for w in used_weight_patterns if w is not None]
    if not active_patterns:
        return empty

    min_days = sorted({
        idx for w in active_patterns for idx, val in enumerate(w)
        if val <= MINIMUM_WEIGHT_THRESHOLD
    })
    red_days = sorted({
        idx for w in active_patterns for idx, val in enumerate(w)
        if MINIMUM_WEIGHT_THRESHOLD < val < NORMAL_WEIGHT_THRESHOLD
    })
    mixed = len(used_weight_patterns) > 1
    effective = (
        [round(float(v), 4) for v in active_patterns[0]]
        if not mixed
        else None
    )

    return {
        "enabled": True,
        "hasMinimumDays": bool(min_days),
        "hasReducedDays": bool(red_days),
        "minimumWeekdays": min_days,
        "reducedWeekdays": red_days,
        "presetCount": len(active_conf_ids),
        "mixedPresets": mixed,
        "effectiveWeights": effective,
    }


def find_next_non_minimum_offset(
    today_date: datetime.date,
    start_offset: int,
    weights: Optional[Sequence[float]],
) -> int:
    """Returns the smallest offset >= start_offset whose weekday weight > MINIMUM_WEIGHT_THRESHOLD."""
    if not weights or len(weights) != 7:
        return start_offset
    for step in range(7):
        cand = start_offset + step
        wd = (today_date + datetime.timedelta(days=cand)).weekday()
        if weights[wd] > MINIMUM_WEIGHT_THRESHOLD:
            return cand
    return start_offset


def plan_shift_offset(
    today_date: datetime.date,
    days: int,
    weights: Optional[Sequence[float]],
) -> int:
    """Computes the Easy-Days-aware target offset for Backlog Rescue `shift` mode.

    Only advances past Minimum (<= 0.01) rest days; Reduced (0.5) and Normal (1.0)
    days keep the user's exact requested offset.
    """
    return find_next_non_minimum_offset(today_date, max(1, int(days)), weights)


def plan_amortize_offsets(
    cids: Sequence[int],
    today_date: datetime.date,
    days: int,
    weights: Optional[Sequence[float]],
) -> Tuple[Dict[int, List[int]], int]:
    """Assigns cards across 1..days using Hamilton largest-remainder apportionment
    and deterministic interleaved round-robin so adjacent cards don't clump.

    Returns ``(offset_to_cids, skipped_minimum_day_count)``.
    If every day in 1..days is a Minimum rest day, falls back to the nearest
    non-minimum day immediately after the window so rest days stay protected.
    """
    cid_list = [int(c) for c in cids]
    n_cards = len(cid_list)
    days_int = max(1, int(days))
    if n_cards == 0:
        return {}, 0

    if not weights or len(weights) != 7:
        # Uniform fallback (callers normally take native `set_due_date("1-{days}")` fast path)
        buckets: Dict[int, List[int]] = {}
        for idx, cid in enumerate(cid_list):
            off = (idx % days_int) + 1
            buckets.setdefault(off, []).append(cid)
        return buckets, 0

    day_weights: List[Tuple[int, float]] = []
    skipped_min = 0
    for d in range(1, days_int + 1):
        wd = (today_date + datetime.timedelta(days=d)).weekday()
        w = float(weights[wd])
        if w <= MINIMUM_WEIGHT_THRESHOLD:
            skipped_min += 1
        else:
            day_weights.append((d, w))

    # Short-window edge case: every day inside 1..days is a Minimum rest day
    if not day_weights:
        next_open = find_next_non_minimum_offset(today_date, days_int + 1, weights)
        return {next_open: cid_list}, skipped_min

    total_w = sum(w for _, w in day_weights)
    quotas: Dict[int, int] = {}
    remainders: List[Tuple[float, float, int, int]] = []
    assigned = 0
    for d, w in day_weights:
        exact = n_cards * (w / total_w)
        base = int(math.floor(exact))
        quotas[d] = base
        assigned += base
        remainders.append((exact - base, w, -d, d))

    remaining = n_cards - assigned
    if remaining > 0:
        remainders.sort(reverse=True)
        for i in range(remaining):
            target_d = remainders[i][3]
            quotas[target_d] += 1

    # Deterministic interleaved round-robin assignment to separate adjacent/sibling cards
    active_days = [d for d, _ in day_weights if quotas.get(d, 0) > 0]
    remaining_quota = {d: quotas[d] for d in active_days}
    buckets = {d: [] for d in active_days}
    cursor = 0
    for cid in cid_list:
        while remaining_quota[active_days[cursor]] <= 0:
            cursor = (cursor + 1) % len(active_days)
        chosen_d = active_days[cursor]
        buckets[chosen_d].append(cid)
        remaining_quota[chosen_d] -= 1
        cursor = (cursor + 1) % len(active_days)

    return buckets, skipped_min


def plan_vacation_due(
    orig_due: int,
    sched_today: int,
    today_date: datetime.date,
    days: int,
    weights: Optional[Sequence[float]],
    *,
    is_due_or_overdue: bool,
    balance_index: int = 0,
) -> Tuple[int, bool]:
    """Computes the Easy-Days-aware target `card.due` for Vacation Mode review shifting.

    Guarantees:
    - Hard floor: ``new_due >= sched_today + days`` (never pulls any card into the vacation).
    - Only Minimum (<= 0.01) rest days are avoided; Normal and Reduced days stay on `base_due`.
    - Due/overdue cards (or cards on the floor) advance forward to the nearest non-minimum day.
    - Future scheduled cards pick the nearest valid non-minimum neighbor (radius 1..6),
      preferring higher weekday weight on ties and alternating `-k`/`+k` via `balance_index`
      on equal weights so neighboring days don't get double-stacked.

    Returns ``(target_due, was_adjusted_for_easy_days)``.
    """
    min_allowed_due = int(sched_today) + max(1, int(days))
    base_due = min_allowed_due if is_due_or_overdue else int(orig_due) + max(1, int(days))
    if not weights or len(weights) != 7:
        return base_due, False

    def _weight_of_due(due_val: int) -> float:
        delta = due_val - int(sched_today)
        wd = (today_date + datetime.timedelta(days=delta)).weekday()
        return float(weights[wd])

    if _weight_of_due(base_due) > MINIMUM_WEIGHT_THRESHOLD:
        return base_due, False

    # Due/overdue cards or cards sitting on the return floor can only advance forward.
    if is_due_or_overdue or base_due <= min_allowed_due:
        for step in range(1, 7):
            cand = base_due + step
            if _weight_of_due(cand) > MINIMUM_WEIGHT_THRESHOLD:
                return cand, True
        return base_due, False

    # Future scheduled cards: symmetric radius search respecting min_allowed_due floor.
    for radius in range(1, 7):
        prev_due = base_due - radius
        next_due = base_due + radius
        prev_w = _weight_of_due(prev_due) if prev_due >= min_allowed_due else -1.0
        next_w = _weight_of_due(next_due)

        prev_ok = prev_w > MINIMUM_WEIGHT_THRESHOLD
        next_ok = next_w > MINIMUM_WEIGHT_THRESHOLD

        if prev_ok and not next_ok:
            return prev_due, True
        if next_ok and not prev_ok:
            return next_due, True
        if prev_ok and next_ok:
            if abs(prev_w - next_w) > 1e-6:
                return (prev_due if prev_w > next_w else next_due), True
            # Equal distance and equal weight: alternate to keep load balanced across neighbors.
            return (prev_due if (balance_index % 2 == 0) else next_due), True

    return base_due, False

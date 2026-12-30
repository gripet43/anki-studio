# -*- coding: utf-8 -*-
"""
Anki Studio — Vacation & Anti-Burnout / Avalanche Rescue Service
Provides:
1. Vacation Mode (事前请假):
   - Configurable vacation duration (1-30 days), reason, and auto-shifts.
   - Freezes new card limits across active decks during the break.
   - Preserves user streak via "Streak Freeze" (dates recorded in config).
   - Safe due-date shift without destroying card intervals.
2. Anti-Avalanche Backlog Rescue (事后雪崩削峰填谷):
   - Detects severe backlogs (e.g. overdue review cards > 30).
   - Mode 'amortize' (削峰平摊): uses `col.sched.set_due_date(card_ids, "1-{days}")`
     to uniformly distribute overdue cards across N days without altering intervals.
   - Mode 'shift' (整体顺延): shifts all due review cards forward by N days.
3. Low-Energy Session (低能量极简打卡):
   - Curates a small queue of 10-15 high-stability/easiest cards for exhausted days.
"""

from __future__ import annotations

import datetime
import json
import math
import os
import re
import time
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from .day_rollover import logical_today
from .easy_days import (
    build_deck_easy_days_map,
    classify_easy_day_weight,
    plan_amortize_offsets,
    plan_shift_offset,
    plan_vacation_due,
    summarize_collection_easy_days,
)
from .safety import (
    begin_ticket,
    begin_undo_group,
    capture_schedule,
    end_undo_group,
    finish_ticket,
    partition_snapshot_conflicts,
    quick_integrity_check,
    reconcile_pending_ticket,
    restore_schedule,
    try_native_backup,
    verify_restoration,
)

# Cumulative streak-freeze dates live at the top level of the add-on config so they
# survive repeated vacations instead of being overwritten with each new vacation_state.
FROZEN_DATES_KEY = "vacation_frozen_dates"
# Store large vacation snapshots in a sidecar file so Anki's meta.json stays tiny.
INLINE_SNAPSHOT_LIMIT = 200
# Commit in smaller chunks aligned with progress reporting so Qt can repaint between writes.
BATCH_UPDATE_CHUNK = 250
PROGRESS_YIELD_STEP = 250


class _VacationShiftError(RuntimeError):
    """Raised when shifting review cards fails during Vacation Mode activation."""

    def __init__(
        self,
        cause: Exception,
        committed_cids: List[int],
        committed_snapshot: Dict[str, Dict[str, int]],
    ) -> None:
        super().__init__(str(cause))
        self.cause = cause
        self.committed_cids = list(committed_cids)
        self.committed_snapshot = dict(committed_snapshot)


def _save_col_if_legacy(col: Any) -> None:
    """Calls `col.save()` only on legacy/mock collections without Anki 26's Rust `_backend`."""
    if col is not None and hasattr(col, "save") and not hasattr(col, "_backend"):
        try:
            col.save()
        except Exception:
            pass


def effective_frozen_dates(cfg: Dict[str, Any]) -> List[str]:
    """Returns all streak-freeze dates ever granted, with a legacy config fallback.

    Configs written before the freeze-lifecycle fix kept `frozen_dates` on
    vacation_state even after the user cancelled the vacation. A cancelled
    vacation grants no streak protection, so those stale dates must be ignored.
    """
    if FROZEN_DATES_KEY in cfg:
        raw = cfg.get(FROZEN_DATES_KEY) or []
    else:
        state = cfg.get("vacation_state") or {}
        if state.get("cancelled_at"):
            return []
        raw = state.get("frozen_dates") or []
    return sorted({str(d) for d in raw})


def _parse_saved_new_limit(raw_val: Any) -> Optional[int]:
    """Parses saved per-preset new/day limit (int or legacy `{'orig_new': N}` dict)."""
    val = raw_val
    if isinstance(raw_val, dict):
        val = raw_val.get("orig_new")
        if val is None:
            val = raw_val.get("newPerDay")
    if val is None or isinstance(val, bool):
        return None
    try:
        parsed = int(val)
    except (TypeError, ValueError):
        return None
    return max(0, min(9999, parsed))


def _persist_deck_config(col: Any, conf: Dict[str, Any]) -> None:
    """Persists a deck preset via Anki's official `update_config` API (falling back to `save`).

    Anki's `col.decks.save(conf)` dispatches to `update_config` only when `'maxTaken'` is present
    and otherwise treats `conf` as a deck dict; calling `update_config` directly avoids silently
    skipping presets that omit legacy keys.
    """
    decks = getattr(col, "decks", None)
    if decks is None:
        raise RuntimeError("col.decks unavailable")
    if hasattr(decks, "update_config"):
        decks.update_config(conf)
    elif hasattr(decks, "save"):
        decks.save(conf)
    else:
        raise RuntimeError("col.decks has neither update_config nor save")


def _read_deck_configs_by_id(col: Any) -> Optional[Dict[str, Dict[str, Any]]]:
    """Returns `{str(conf_id): conf}` from `col.decks.all_config()`, or None if unavailable."""
    if col is None:
        return None
    decks = getattr(col, "decks", None)
    if decks is None or not hasattr(decks, "all_config"):
        return None
    configs = decks.all_config()
    if configs is None:
        return {}
    by_id: Dict[str, Dict[str, Any]] = {}
    for conf in configs:
        if isinstance(conf, dict) and conf.get("id") is not None:
            by_id[str(conf.get("id"))] = conf
    return by_id


def _read_single_deck_config_per_day(col: Any, conf_id: str) -> Optional[int]:
    """Reads back a preset's current `new.perDay` from Anki to verify persistence."""
    decks = getattr(col, "decks", None)
    if decks is None:
        return None
    if hasattr(decks, "get_config"):
        try:
            fresh = decks.get_config(int(conf_id))
            if isinstance(fresh, dict):
                new_sec = fresh.get("new")
                if isinstance(new_sec, dict) and new_sec.get("perDay") is not None:
                    return int(new_sec.get("perDay"))
        except Exception:
            pass
    try:
        by_id = _read_deck_configs_by_id(col)
        if by_id is not None and conf_id in by_id:
            new_sec = by_id[conf_id].get("new")
            if isinstance(new_sec, dict) and new_sec.get("perDay") is not None:
                return int(new_sec.get("perDay"))
    except Exception:
        pass
    return None


def _read_normal_decks_by_id(col: Any) -> Optional[Dict[str, Dict[str, Any]]]:
    """Returns `{str(deck_id): deck_dict}` for non-filtered decks via `col.decks.all()`."""
    if col is None:
        return None
    decks = getattr(col, "decks", None)
    if decks is None or not hasattr(decks, "all"):
        return None
    raw_decks = decks.all()
    if raw_decks is None:
        return {}
    by_id: Dict[str, Dict[str, Any]] = {}
    for d in raw_decks:
        if isinstance(d, dict) and d.get("id") is not None and int(d.get("dyn", 0) or 0) != 1:
            by_id[str(int(d["id"]))] = d
    return by_id


def _read_single_deck_new_limit(col: Any, deck_id: str) -> Optional[int]:
    """Reads back a deck's per-deck `newLimit` override from Anki to verify persistence."""
    decks = getattr(col, "decks", None)
    if decks is None or not hasattr(decks, "get"):
        return None
    try:
        fresh = decks.get(int(deck_id), default=False)
        if isinstance(fresh, dict):
            return _parse_saved_new_limit(fresh.get("newLimit"))
    except Exception:
        pass
    return None


def inspect_pending_limit_restore(
    col: Any, vacation_cfg: Optional[Dict[str, Any]]
) -> Optional[Dict[str, Any]]:
    """Detects deck presets or per-deck `newLimit` overrides still stuck at 0 after Vacation Mode ended.

    Covers three real-world recovery cases without nagging users who manually choose 0:
    1. `_restore_new_card_limits` failed or failed read-back verification for >= 1 preset or deck override;
    2. Upgrade from an older version where restoration failed silently (no `limits_verified_restored`)
       while `frozen_deck_limits` / `frozen_deck_new_overrides` still records a positive original value and live value == 0;
    3. `freeze_new_cards` was enabled, `frozen_deck_limits` was empty, and an explicit
       `empty_snapshot` / `collection_unavailable` issue was recorded with live presets at 0.
    """
    if not isinstance(vacation_cfg, dict) or vacation_cfg.get("active"):
        return None
    issue = vacation_cfg.get("limit_restore_issue")
    has_issue = isinstance(issue, dict) and bool(issue)
    if vacation_cfg.get("limits_verified_restored") is True and not has_issue:
        return None
    if not vacation_cfg.get("freeze_new_cards", False) and not has_issue:
        return None

    saved_raw = vacation_cfg.get("frozen_deck_limits")
    saved_map: Dict[str, int] = {}
    if isinstance(saved_raw, dict):
        for k, v in saved_raw.items():
            parsed = _parse_saved_new_limit(v)
            if parsed is not None:
                saved_map[str(k)] = parsed

    saved_override_raw = vacation_cfg.get("frozen_deck_new_overrides")
    saved_override_map: Dict[str, int] = {}
    if isinstance(saved_override_raw, dict):
        for k, v in saved_override_raw.items():
            parsed = _parse_saved_new_limit(v)
            if parsed is not None and parsed > 0:
                saved_override_map[str(k)] = parsed

    issue_errors: Dict[str, str] = {}
    if has_issue:
        for item in issue.get("failedPresets") or []:
            if isinstance(item, dict) and item.get("id") is not None:
                issue_errors[str(item.get("id"))] = str(item.get("error") or "")

    try:
        live_by_id = _read_deck_configs_by_id(col)
    except Exception:
        live_by_id = None
    try:
        live_decks_by_id = _read_normal_decks_by_id(col)
    except Exception:
        live_decks_by_id = None

    if live_by_id is None:
        if has_issue:
            stored_failed = [
                item for item in (issue.get("failedPresets") or []) if isinstance(item, dict)
            ]
            return {
                "reason": str(issue.get("reason") or "collection_unavailable"),
                "hasSavedLimits": bool(saved_map or saved_override_map),
                "stuckPresets": stored_failed,
                "failedCount": max(
                    len(stored_failed),
                    len([v for v in saved_map.values() if v > 0]) + len(saved_override_map),
                ),
            }
        return None

    if saved_map or saved_override_map:
        stuck: List[Dict[str, Any]] = []
        for conf_id, orig_limit in saved_map.items():
            if orig_limit <= 0:
                continue
            conf = live_by_id.get(conf_id)
            if conf is None:
                continue
            new_sec = conf.get("new") if isinstance(conf.get("new"), dict) else {}
            actual = new_sec.get("perDay")
            try:
                actual_int = int(actual) if actual is not None else 0
            except (TypeError, ValueError):
                actual_int = 0
            if actual_int == 0:
                stuck.append({
                    "id": conf_id,
                    "name": str(conf.get("name") or f"#{conf_id}"),
                    "target": orig_limit,
                    "actual": 0,
                    "error": issue_errors.get(conf_id, ""),
                })
        if live_decks_by_id is not None:
            for did_str, orig_limit in saved_override_map.items():
                deck = live_decks_by_id.get(did_str)
                if deck is None:
                    continue
                actual_override = _parse_saved_new_limit(deck.get("newLimit"))
                if actual_override == 0:
                    stuck.append({
                        "id": f"deck:{did_str}",
                        "name": str(deck.get("name") or f"#{did_str}"),
                        "target": orig_limit,
                        "actual": 0,
                        "error": issue_errors.get(f"deck:{did_str}", ""),
                    })
        if not stuck:
            return None
        return {
            "reason": str((issue or {}).get("reason") or "restore_failed"),
            "hasSavedLimits": True,
            "stuckPresets": stuck,
            "failedCount": len(stuck),
        }

    if has_issue:
        zero_presets: List[Dict[str, Any]] = []
        for conf_id, conf in live_by_id.items():
            new_sec = conf.get("new") if isinstance(conf.get("new"), dict) else {}
            actual = new_sec.get("perDay")
            try:
                actual_int = int(actual) if actual is not None else -1
            except (TypeError, ValueError):
                actual_int = -1
            if actual_int == 0:
                zero_presets.append({
                    "id": conf_id,
                    "name": str(conf.get("name") or f"#{conf_id}"),
                    "target": 20,
                    "actual": 0,
                    "error": issue_errors.get(conf_id, ""),
                })
        if not zero_presets:
            return None
        return {
            "reason": str(issue.get("reason") or "empty_snapshot"),
            "hasSavedLimits": False,
            "stuckPresets": zero_presets,
            "failedCount": len(zero_presets),
        }

    return None


class VacationService:
    """Manages vacation status, backlog amortization, streak freeze, and low-energy sessions."""

    def __init__(
        self,
        col_getter: Callable[[], Any],
        mw_getter: Optional[Callable[[], Any]] = None,
        config_getter: Optional[Callable[[], Dict[str, Any]]] = None,
        config_writer: Optional[Callable[[Dict[str, Any]], Dict[str, Any]]] = None,
        snapshots_dir: Optional[str] = None,
        progress_callback: Optional[Callable[[Dict[str, Any]], None]] = None,
    ):
        self._get_col = col_getter
        self._get_mw = mw_getter or (lambda: None)
        self._get_config = config_getter or (lambda: {})
        self._write_config = config_writer or (lambda cfg: cfg)
        self._snapshots_dir_override = snapshots_dir
        self._progress_callback = progress_callback
        self.last_recovery: Optional[Dict[str, Any]] = None
        self._warning_consumed = False

    def _emit_progress(self, action: str, stage: str, processed: int = 0, total: int = 0) -> None:
        """Emits live operation progress to the host webview; never raises."""
        cb = self._progress_callback
        if cb is None:
            return
        try:
            cb({
                "action": str(action),
                "stage": str(stage),
                "processed": max(0, int(processed)),
                "total": max(0, int(total)),
            })
        except Exception:
            pass

    def _snapshots_dir(self) -> Path:
        if self._snapshots_dir_override:
            return Path(self._snapshots_dir_override)
        return Path(__file__).resolve().parent.parent / "user_files" / "vacation_snapshots"

    def _resolve_snapshot_path(self, fname: str) -> Optional[Path]:
        """Resolves a sidecar snapshot filename safely inside `user_files/vacation_snapshots`."""
        clean = str(fname or "").strip()
        if not clean or "/" in clean or "\\" in clean or ".." in clean:
            return None
        try:
            snap_dir = self._snapshots_dir().resolve()
            candidate = snap_dir / clean
            if candidate.is_symlink():
                return None
            resolved = candidate.resolve()
            resolved.relative_to(snap_dir)
            return resolved
        except Exception:
            return None

    def _save_vacation_snapshot(
        self, vacation_id: str, snapshot: Dict[str, Dict[str, int]]
    ) -> Optional[str]:
        """Persists a large schedule snapshot atomically to a unique sidecar JSON file."""
        if not snapshot:
            return None
        tmp_path: Optional[Path] = None
        try:
            safe_id = re.sub(r"[^A-Za-z0-9_-]", "", str(vacation_id)) or f"vac-{int(time.time())}"
            unique_id = f"{safe_id}-{uuid.uuid4().hex[:8]}"
            snap_dir = self._snapshots_dir()
            snap_dir.mkdir(parents=True, exist_ok=True)
            fname = f"{unique_id}.json"
            compact = {
                str(cid): [int(v["due"]), int(v["ivl"]), int(v["queue"])]
                for cid, v in snapshot.items()
            }
            payload = json.dumps(compact, separators=(",", ":"))
            tmp_path = snap_dir / f".{fname}.{os.getpid()}.{uuid.uuid4().hex[:6]}.tmp"
            tmp_path.write_text(payload, encoding="utf-8")
            os.replace(tmp_path, snap_dir / fname)
            tmp_path = None
            return fname
        except Exception as e:
            if tmp_path is not None:
                try:
                    tmp_path.unlink(missing_ok=True)
                except Exception:
                    pass
            print(f"[VacationService] save sidecar snapshot error: {e}")
            return None

    def _load_vacation_snapshot(self, vacation_cfg: Dict[str, Any]) -> Dict[str, Dict[str, int]]:
        """Loads schedule snapshot from inline config or sidecar JSON file."""
        inline = vacation_cfg.get("shifted_card_snapshot")
        if isinstance(inline, dict) and inline:
            return inline
        fpath = self._resolve_snapshot_path(str(vacation_cfg.get("shifted_snapshot_file") or ""))
        if fpath is None:
            return {}
        try:
            if not fpath.is_file():
                return {}
            raw = json.loads(fpath.read_text(encoding="utf-8"))
            if not isinstance(raw, dict):
                return {}
            out: Dict[str, Dict[str, int]] = {}
            for cid, entry in raw.items():
                if isinstance(entry, list) and len(entry) >= 3:
                    out[str(cid)] = {
                        "due": int(entry[0]),
                        "ivl": int(entry[1]),
                        "queue": int(entry[2]),
                    }
                elif isinstance(entry, dict) and "due" in entry:
                    out[str(cid)] = {
                        "due": int(entry["due"]),
                        "ivl": int(entry.get("ivl", 0)),
                        "queue": int(entry.get("queue", 2)),
                    }
            return out
        except Exception as e:
            print(f"[VacationService] load sidecar snapshot error: {e}")
            return {}

    def _cleanup_vacation_snapshot(self, vacation_cfg: Dict[str, Any]) -> None:
        fpath = self._resolve_snapshot_path(str(vacation_cfg.get("shifted_snapshot_file") or ""))
        if fpath is None:
            return
        try:
            if fpath.is_file():
                fpath.unlink()
        except Exception:
            pass

    @property
    def col(self):
        return self._get_col()

    @property
    def mw(self):
        return self._get_mw()

    def _reset_native_mw_if_needed(self) -> None:
        """Avoids flashing native Anki toolbars/webviews via mw.reset() while Modern OS UI is active."""
        mw = self.mw
        if mw is None or not hasattr(mw, "reset"):
            return
        if getattr(mw, "_anki_modern_os_visible", False):
            return
        try:
            mw.reset()
        except Exception:
            pass

    # ---- Vacation Status & Inspection ----

    def get_vacation_status(self, data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Returns the current vacation state, cumulative streak-freeze dates, and backlog metrics."""
        # The router reconciles expiry before every action, but keep this path safe when
        # the service is invoked directly (e.g. from unit tests or another add-on).
        self.reconcile_expired_vacation()
        cfg = self._get_config()
        vacation_cfg = cfg.get("vacation_state", {})

        is_active = bool(vacation_cfg.get("active", False))
        start_date_str = vacation_cfg.get("start_date", "")
        end_date_str = vacation_cfg.get("end_date", "")
        days = int(vacation_cfg.get("days", 0))
        reason = vacation_cfg.get("reason", "休整与备考")
        freeze_new = bool(vacation_cfg.get("freeze_new_cards", True))
        frozen_dates = effective_frozen_dates(cfg)

        remaining_days = 0
        if is_active and end_date_str:
            try:
                delta = (datetime.date.fromisoformat(end_date_str) - logical_today(self.col)).days
                remaining_days = max(1, delta + 1) if delta >= 0 else 0
            except Exception:
                remaining_days = max(1, days)

        # Backlog analysis
        backlog_metrics = self._analyze_backlog()

        last_receipt = self.get_or_reconstruct_receipt()

        vacation_history = list(cfg.get("vacation_history", []))
        rescue_history = list(cfg.get("rescue_history", []))
        if not rescue_history and last_receipt:
            rescue_history = [last_receipt]

        pending_limit_restore = inspect_pending_limit_restore(self.col, vacation_cfg)

        return {
            "vacation": {
                "isActive": is_active,
                "startDate": start_date_str,
                "endDate": end_date_str,
                "days": days,
                "remainingDays": remaining_days,
                "reason": reason,
                "freezeNewCards": freeze_new,
                "frozenDates": frozen_dates,
                "pendingLimitRestore": pending_limit_restore,
            },
            "vacationHistory": vacation_history,
            "backlog": backlog_metrics,
            "easyDays": summarize_collection_easy_days(self.col),
            "lastReceipt": last_receipt,
            "rescueHistory": rescue_history,
        }

    def reconcile_expired_vacation(self) -> Optional[Dict[str, Any]]:
        """Finalizes an active vacation once its end_date has passed.

        Called by BridgeRouter before dispatching *any* action, so expiry no longer
        depends on the frontend ever calling `get_vacation_status` (which it does not).
        Waits if the collection is not yet loaded so frozen deck limits are never skipped.
        Returns the end_vacation result on the day it fires, otherwise None.
        """
        cfg = self._get_config()
        state = cfg.get("vacation_state") or {}
        if not state.get("active"):
            return None
        end_str = state.get("end_date") or ""
        try:
            end_date = datetime.date.fromisoformat(end_str)
        except (ValueError, TypeError):
            return None
        if (end_date - logical_today(self.col)).days >= 0:
            return None
        if self.col is None and state.get("freeze_new_cards", False):
            return None
        return self.end_vacation({"reason": "auto_expired"})

    def reconcile_safety_ticket(self) -> Optional[Dict[str, Any]]:
        """Restores a half-finished bulk operation left behind by a crash."""
        recovery = reconcile_pending_ticket(
            self._get_config,
            self._write_config,
            self.col,
            snapshot_dir=self._snapshots_dir(),
        )
        if recovery is not None:
            self.last_recovery = recovery
            self._warning_consumed = False
        return recovery

    def safety_warning(self) -> Optional[Dict[str, Any]]:
        """Exposes one crash-recovery notice to the UI (consumed once)."""
        if self._warning_consumed or not self.last_recovery:
            return None
        self._warning_consumed = True
        return self.last_recovery

    def get_or_reconstruct_receipt(self) -> Optional[Dict[str, Any]]:
        """Returns the stored rescue receipt only; never invents one on a read path."""
        receipt = self._get_config().get("last_rescue_receipt")
        if isinstance(receipt, dict) and receipt.get("rescheduledCids"):
            return receipt
        return None

    @staticmethod
    def _safe_int(val: Any, default: int, min_val: int = 1, max_val: int = 365) -> int:
        try:
            parsed = int(val) if val is not None and str(val).strip() != "" else default
        except Exception:
            parsed = default
        return max(min_val, min(max_val, parsed))

    @staticmethod
    def _build_deck_search_clause(col: Any, deck_id: Any) -> str:
        """Resolves a deckId (numeric ID or deck name) into a valid Anki `deck:"..." ` search clause."""
        if not deck_id or str(deck_id) == "all":
            return ""
        raw = str(deck_id).strip()
        if not raw:
            return ""
        if raw.isdigit() and hasattr(col, "decks") and hasattr(col.decks, "get"):
            try:
                deck_obj = col.decks.get(int(raw), default=False)
                if deck_obj and deck_obj.get("name"):
                    escaped = str(deck_obj["name"]).replace('"', '\\"')
                    return f'deck:"{escaped}" '
            except Exception:
                pass
            return 'deck:"__anki_studio_unknown_deck__" '
        escaped = raw.replace('"', '\\"')
        return f'deck:"{escaped}" '

    @staticmethod
    def _get_sched_today(col: Any) -> int:
        sched_today = getattr(col.sched, "today", None) if hasattr(col, "sched") else None
        if sched_today is not None:
            try:
                return int(sched_today)
            except Exception:
                pass
        crt = getattr(col, "crt", int(time.time()))
        return int((time.time() - crt) // 86400)

    def _query_rescuable_review_cids(
        self,
        col: Any,
        deck_id: Optional[str] = None,
        *,
        include_today_due: bool = False,
    ) -> Tuple[List[int], Dict[str, int]]:
        """Single source of truth for both backlog preview and rescue execution.

        Strictly limits candidates to normal review cards (`queue == 2 AND type == 2
        AND odid == 0`) so relearning/learning cards (`queue in (1, 3)` / `type == 3`),
        new cards (`queue == 0`), suspended/buried cards, and filtered-deck cards
        (`odid != 0`) are never counted as backlog or mutated by `set_due_date`.
        """
        stats: Dict[str, int] = {
            "overdueReviewCount": 0,
            "todayDueReviewCount": 0,
            "filteredSkippedCount": 0,
            "relearningSkippedCount": 0,
        }
        if col is None or not hasattr(col, "find_cards"):
            return [], stats

        deck_filter = self._build_deck_search_clause(col, deck_id)
        candidate_cids = col.find_cards(f"{deck_filter}is:due is:review") or []
        if not candidate_cids:
            return [], stats

        sched_today = self._get_sched_today(col)
        overdue_cids: List[int] = []
        today_due_cids: List[int] = []

        used_sql = False
        if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
            try:
                int_cids = [int(c) for c in candidate_cids]
                row_map: Dict[int, Tuple[int, int, int, int]] = {}
                for start in range(0, len(int_cids), 500):
                    chunk = int_cids[start : start + 500]
                    placeholders = ",".join("?" for _ in chunk)
                    for r in col.db.all(
                        f"SELECT id, queue, type, due, odid FROM cards WHERE id IN ({placeholders})",
                        *chunk,
                    ):
                        row_map[int(r[0])] = (
                            int(r[1] if r[1] is not None else 0),
                            int(r[2] if r[2] is not None else 0),
                            int(r[3] if r[3] is not None else 0),
                            int(r[4] if r[4] is not None else 0),
                        )
                for cid in int_cids:
                    info = row_map.get(cid)
                    if info is None:
                        continue
                    c_queue, c_type, c_due, c_odid = info
                    if c_odid != 0:
                        stats["filteredSkippedCount"] += 1
                        continue
                    if c_queue != 2 or c_type != 2:
                        if c_queue in (1, 3) or c_type in (1, 3):
                            stats["relearningSkippedCount"] += 1
                        continue
                    if c_due < sched_today:
                        overdue_cids.append(cid)
                    elif c_due == sched_today:
                        today_due_cids.append(cid)
                used_sql = True
            except Exception:
                overdue_cids = []
                today_due_cids = []
                stats["filteredSkippedCount"] = 0
                stats["relearningSkippedCount"] = 0
                used_sql = False

        if not used_sql:
            for raw_cid in candidate_cids:
                cid = int(raw_cid)
                if not hasattr(col, "get_card"):
                    overdue_cids.append(cid)
                    continue
                try:
                    c = col.get_card(cid)
                except Exception:
                    # Keep unreadable/corrupt card so `_filter_schedulable_cids` can report it cleanly.
                    overdue_cids.append(cid)
                    continue
                if c is None:
                    continue
                c_odid = int(getattr(c, "odid", 0) or 0)
                c_queue = int(getattr(c, "queue", 2))
                c_type = int(getattr(c, "type", 2))
                c_due = int(getattr(c, "due", sched_today - 1))
                if c_odid != 0:
                    stats["filteredSkippedCount"] += 1
                    continue
                if c_queue != 2 or c_type != 2:
                    if c_queue in (1, 3) or c_type in (1, 3):
                        stats["relearningSkippedCount"] += 1
                    continue
                if c_due < sched_today:
                    overdue_cids.append(cid)
                elif c_due == sched_today:
                    today_due_cids.append(cid)

        stats["overdueReviewCount"] = len(overdue_cids)
        stats["todayDueReviewCount"] = len(today_due_cids)
        selected = overdue_cids + today_due_cids if include_today_due else overdue_cids
        return selected, stats

    def _analyze_backlog(self, deck_id: Optional[str] = None) -> Dict[str, Any]:
        """Calculates overdue review count, today-due review count, avalanche state, and suggested days."""
        col = self.col
        if col is None:
            return {
                "totalDue": 0,
                "overdueCount": 0,
                "todayDueReviewCount": 0,
                "hasAvalanche": False,
                "suggestedDays": 7,
                "perDayEstimate": 0,
            }

        try:
            overdue_cids, stats = self._query_rescuable_review_cids(
                col, deck_id, include_today_due=False
            )
            overdue_count = len(overdue_cids)
            today_due_review_count = int(stats.get("todayDueReviewCount", 0))
            # `totalDue` strictly reflects rescuable overdue review cards (never new or relearning cards).
            total_due = overdue_count
            has_avalanche = overdue_count >= 30

            if total_due <= 30:
                suggested_days = 3
            elif total_due <= 80:
                suggested_days = 5
            elif total_due <= 200:
                suggested_days = 7
            else:
                suggested_days = 14

            per_day = math.ceil(total_due / suggested_days) if suggested_days > 0 else total_due

            return {
                "totalDue": total_due,
                "overdueCount": overdue_count,
                "todayDueReviewCount": today_due_review_count,
                "hasAvalanche": has_avalanche,
                "suggestedDays": suggested_days,
                "perDayEstimate": per_day,
            }
        except Exception:
            return {
                "totalDue": 0,
                "overdueCount": 0,
                "todayDueReviewCount": 0,
                "hasAvalanche": False,
                "suggestedDays": 7,
                "perDayEstimate": 0,
            }

    # ---- Set Vacation Mode (事前请假) ----

    def set_vacation(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Activates vacation mode, optionally freezes new card limits and shifts due dates."""
        self.reconcile_expired_vacation()
        existing = (self._get_config().get("vacation_state") or {}).get("active")
        if existing:
            return {
                "success": False,
                "message": "已有生效中的休假，请先结束或撤销后再开启。",
            }
        data = data or {}
        days = self._safe_int(data.get("days"), 3, 1, 60)
        reason = str(data.get("reason") or "休整与备考").strip() or "休整与备考"
        freeze_new = bool(data.get("freezeNewCards", True))
        shift_reviews = bool(data.get("shiftReviewCards", True))
        freeze_streak = bool(data.get("freezeStreak", True))
        respect_easy_days = bool(data.get("respectEasyDays", True))

        today = logical_today(self.col)
        start_date = today.isoformat()
        end_date = (today + datetime.timedelta(days=days - 1)).isoformat()

        frozen_dates = []
        if freeze_streak:
            for offset in range(days):
                cur = today + datetime.timedelta(days=offset)
                frozen_dates.append(cur.isoformat())

        col = self.col
        prior_vac = self._get_config().get("vacation_state") or {}
        prior_saved_limits = (
            prior_vac.get("frozen_deck_limits")
            if isinstance(prior_vac, dict) and not prior_vac.get("limits_verified_restored")
            else None
        )
        prior_saved_overrides = (
            prior_vac.get("frozen_deck_new_overrides")
            if isinstance(prior_vac, dict) and not prior_vac.get("limits_verified_restored")
            else None
        )
        shifted_card_count = 0
        shifted_cids: List[int] = []
        shifted_snapshot: Dict[str, Dict[str, int]] = {}
        easy_days_applied = False
        easy_days_adjusted_count = 0
        frozen_deck_limits: Dict[str, int] = {}
        frozen_deck_new_overrides: Dict[str, int] = {}

        if col is not None:
            undo_target = begin_undo_group(col, "Anki Studio · 开启休假")
            self._emit_progress("set_vacation", "backup")
            try_native_backup(self.mw, col)

            if freeze_new:
                self._emit_progress("set_vacation", "freeze_limits")
                frozen_deck_limits = self._freeze_new_card_limits(
                    col, prior_saved_limits=prior_saved_limits
                )
                frozen_deck_new_overrides = self._freeze_deck_new_overrides(
                    col, prior_saved_overrides=prior_saved_overrides
                )

            if shift_reviews:
                try:
                    shifted_card_count, shifted_cids, shifted_snapshot = self._shift_due_cards(
                        col, days, respect_easy_days=respect_easy_days
                    )
                    easy_days_applied, easy_days_adjusted_count = getattr(
                        self, "_last_shift_easy_days_meta", (False, 0)
                    )
                except _VacationShiftError as shift_err:
                    restored_rollback = 0
                    failed_rollback_ids: List[str] = []
                    if shift_err.committed_snapshot:
                        self._emit_progress(
                            "set_vacation",
                            "rollback",
                            0,
                            len(shift_err.committed_snapshot),
                        )
                        restored_rollback, failed_rollback_ids, _ = self._restore_card_schedule_detailed(
                            col,
                            shift_err.committed_snapshot,
                            progress_cb=lambda p, t: self._emit_progress("set_vacation", "rollback", p, t),
                        )
                    unrecovered_snapshot = {
                        cid_s: shift_err.committed_snapshot[cid_s]
                        for cid_s in failed_rollback_ids
                        if cid_s in shift_err.committed_snapshot
                    }
                    limit_restore_ok = True
                    limit_issue = None
                    if freeze_new and (frozen_deck_limits or frozen_deck_new_overrides):
                        _, limit_restore_ok, limit_issue, _, _ = self._run_limit_restore_for_state(
                            col,
                            {
                                "freeze_new_cards": freeze_new,
                                "frozen_deck_limits": frozen_deck_limits,
                                "frozen_deck_new_overrides": frozen_deck_new_overrides,
                            },
                        )
                    _save_col_if_legacy(col)
                    end_undo_group(col, undo_target)
                    self._reset_native_mw_if_needed()

                    if unrecovered_snapshot:
                        now_err = datetime.datetime.now()
                        err_vac_id = f"vac-{int(now_err.timestamp())}"
                        snap_file = ""
                        inline_snap = unrecovered_snapshot
                        inline_cids = [str(cid_s) for cid_s in unrecovered_snapshot.keys()]
                        if len(unrecovered_snapshot) > INLINE_SNAPSHOT_LIMIT:
                            saved_f = self._save_vacation_snapshot(err_vac_id, unrecovered_snapshot)
                            if saved_f:
                                snap_file = saved_f
                                inline_snap = {}
                                inline_cids = []
                        self._write_config({
                            "vacation_state": {
                                "id": err_vac_id,
                                "active": True,
                                "start_date": start_date,
                                "end_date": end_date,
                                "days": days,
                                "reason": reason,
                                "freeze_new_cards": freeze_new,
                                "frozen_deck_limits": frozen_deck_limits,
                                "frozen_deck_new_overrides": frozen_deck_new_overrides,
                                "limits_verified_restored": limit_restore_ok,
                                "limit_restore_issue": limit_issue,
                                "frozen_dates": [],
                                "shifted_cids": inline_cids,
                                "shifted_card_count": len(unrecovered_snapshot),
                                "shifted_card_snapshot": inline_snap,
                                "shifted_snapshot_file": snap_file,
                                "partial_shift_error": str(shift_err.cause),
                                "created_at": now_err.strftime("%Y-%m-%d %H:%M"),
                            }
                        })
                        return {
                            "success": False,
                            "rolledBack": False,
                            "partialSaved": True,
                            "unrecoveredCount": len(unrecovered_snapshot),
                            "error": str(shift_err.cause),
                            "message": f"开启休假顺延失败且部分卡片未能回滚，已保留 {len(unrecovered_snapshot)} 张卡片的恢复快照，请重试撤销休假：{shift_err.cause}",
                        }

                    if not limit_restore_ok:
                        self._write_config({
                            "vacation_state": {
                                "active": False,
                                "freeze_new_cards": freeze_new,
                                "frozen_deck_limits": frozen_deck_limits,
                                "frozen_deck_new_overrides": frozen_deck_new_overrides,
                                "limits_verified_restored": False,
                                "limit_restore_issue": limit_issue,
                                "frozen_dates": [],
                                "shifted_cids": [],
                                "shifted_card_count": 0,
                                "shifted_card_snapshot": {},
                                "shifted_snapshot_file": "",
                            }
                        })

                    return {
                        "success": False,
                        "rolledBack": True,
                        "rolledBackCardCount": restored_rollback,
                        "error": str(shift_err.cause),
                        "message": f"开启休假时顺延卡片失败，已自动回滚全部变更：{shift_err.cause}",
                    }

            _save_col_if_legacy(col)
            end_undo_group(col, undo_target)

        self._emit_progress("set_vacation", "save_config", shifted_card_count, shifted_card_count)
        vacation_id = f"vac-{int(datetime.datetime.now().timestamp())}"
        now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")

        snapshot_file = ""
        stored_snapshot: Dict[str, Dict[str, int]] = shifted_snapshot
        stored_cids: List[str] = [str(c) for c in shifted_cids]
        if len(shifted_snapshot) > INLINE_SNAPSHOT_LIMIT:
            saved_file = self._save_vacation_snapshot(vacation_id, shifted_snapshot)
            if saved_file:
                snapshot_file = saved_file
                stored_snapshot = {}
                stored_cids = []

        vacation_state = {
            "id": vacation_id,
            "active": True,
            "start_date": start_date,
            "end_date": end_date,
            "days": days,
            "reason": reason,
            "freeze_new_cards": freeze_new,
            "frozen_deck_limits": frozen_deck_limits,
            "frozen_deck_new_overrides": frozen_deck_new_overrides,
            "limits_verified_restored": False if freeze_new else True,
            "limit_restore_issue": None,
            "frozen_dates": frozen_dates,
            "shifted_cids": stored_cids,
            "shifted_card_count": shifted_card_count,
            "easy_days_applied": easy_days_applied,
            "easy_days_adjusted_count": easy_days_adjusted_count,
            "shifted_card_snapshot": stored_snapshot,
            "shifted_snapshot_file": snapshot_file,
            "created_at": now_str,
        }

        cfg = self._get_config()
        vacation_history = list(cfg.get("vacation_history", []))
        history_item = {
            "id": vacation_id,
            "startDate": start_date,
            "endDate": end_date,
            "days": days,
            "reason": reason,
            "status": "active",
            "shiftedCardCount": shifted_card_count,
            "easyDaysApplied": easy_days_applied,
            "easyDaysAdjustedCount": easy_days_adjusted_count,
            "createdAt": now_str,
        }
        vacation_history.insert(0, history_item)
        if len(vacation_history) > 30:
            vacation_history = vacation_history[:30]

        cumulative = set(effective_frozen_dates(cfg))
        if freeze_streak:
            cumulative.update(frozen_dates)
        cfg_patch = {
            "vacation_state": vacation_state,
            "vacation_history": vacation_history,
            FROZEN_DATES_KEY: sorted(cumulative),
        }
        self._write_config(cfg_patch)

        return {
            "success": True,
            "vacation": {
                "isActive": True,
                "startDate": start_date,
                "endDate": end_date,
                "days": days,
                "remainingDays": days,
                "reason": reason,
                "freezeNewCards": freeze_new,
                "frozenDates": frozen_dates,
                "shiftedCardCount": shifted_card_count,
                "easyDaysApplied": easy_days_applied,
                "easyDaysAdjustedCount": easy_days_adjusted_count,
            },
            "vacationHistory": vacation_history,
        }

    def _run_limit_restore_for_state(
        self, col: Any, vacation_cfg: Dict[str, Any]
    ) -> Tuple[int, bool, Optional[Dict[str, Any]], List[Dict[str, Any]], str]:
        """Restores frozen deck limits and verifies every preset.

        Returns `(restored_count, limit_restore_ok, issue_dict_or_none, failed_presets, warning_msg)`.
        """
        freeze_new = bool(vacation_cfg.get("freeze_new_cards", False))
        frozen_deck_limits = vacation_cfg.get("frozen_deck_limits") or {}
        frozen_deck_overrides = vacation_cfg.get("frozen_deck_new_overrides") or {}
        has_saved_presets = isinstance(frozen_deck_limits, dict) and any(
            (_parse_saved_new_limit(v) or 0) > 0 for v in frozen_deck_limits.values()
        )
        has_saved_overrides = isinstance(frozen_deck_overrides, dict) and any(
            (_parse_saved_new_limit(v) or 0) > 0 for v in frozen_deck_overrides.values()
        )
        has_saved = has_saved_presets or has_saved_overrides
        now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")

        if col is None:
            if freeze_new or has_saved:
                issue = {
                    "reason": "collection_unavailable",
                    "failedPresets": [],
                    "missingPresetIds": [],
                    "recordedAt": now_str,
                }
                return (
                    0,
                    False,
                    issue,
                    [],
                    "牌组集合暂不可用，未能恢复休假冻结的新卡限额，请在休假面板重试恢复。",
                )
            return 0, True, None, [], ""

        if has_saved:
            report = self._restore_new_card_limits(col, frozen_deck_limits)
            override_report = self._restore_deck_new_overrides(col, frozen_deck_overrides)
            restored_count = int(report["restoredCount"]) + int(override_report["restoredCount"])
            failed_presets = list(report["failedPresets"]) + list(override_report["failedPresets"])
            missing_ids = list(report["missingPresetIds"]) + list(override_report["missingPresetIds"])
            if failed_presets:
                names = "、".join(str(p.get("name") or f"#{p.get('id')}") for p in failed_presets)
                issue = {
                    "reason": "restore_failed",
                    "failedPresets": failed_presets,
                    "missingPresetIds": missing_ids,
                    "recordedAt": now_str,
                }
                return (
                    restored_count,
                    False,
                    issue,
                    failed_presets,
                    f"休假已结束，但有 {len(failed_presets)} 个牌组预设的新卡限额恢复失败（{names}），请点击重新恢复。",
                )
            return restored_count, True, None, [], ""

        # Snapshot was empty even though freeze_new_cards was enabled: check if any live preset is stuck at 0.
        if freeze_new:
            try:
                live_by_id = _read_deck_configs_by_id(col) or {}
            except Exception:
                live_by_id = {}
            zero_presets: List[Dict[str, Any]] = []
            for conf_id, conf in live_by_id.items():
                new_sec = conf.get("new") if isinstance(conf.get("new"), dict) else {}
                actual = new_sec.get("perDay")
                try:
                    actual_int = int(actual) if actual is not None else -1
                except (TypeError, ValueError):
                    actual_int = -1
                if actual_int == 0:
                    zero_presets.append({
                        "id": conf_id,
                        "name": str(conf.get("name") or f"#{conf_id}"),
                        "target": 20,
                        "actual": 0,
                        "error": "empty_snapshot",
                    })
            if zero_presets:
                names = "、".join(str(p["name"]) for p in zero_presets)
                issue = {
                    "reason": "empty_snapshot",
                    "failedPresets": zero_presets,
                    "missingPresetIds": [],
                    "recordedAt": now_str,
                }
                return (
                    0,
                    False,
                    issue,
                    zero_presets,
                    f"休假已结束，但原限额快照缺失；检测到 {len(zero_presets)} 个牌组预设仍为 0（{names}），请在休假面板手动恢复。",
                )

        return 0, True, None, [], ""

    # ---- End Vacation Mode (提前或按期结束休假) ----

    def end_vacation(self, data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Ends vacation mode, restores deck new limits with verification, and marks history as ended."""
        cfg = self._get_config()
        vacation_cfg = cfg.get("vacation_state", {})

        is_active = bool(vacation_cfg.get("active", False))

        col = self.col
        undo_target = begin_undo_group(col, "Anki Studio · 结束休假") if col is not None else None
        self._emit_progress("end_vacation", "restore_limits")
        restored_deck_count, limit_restore_ok, limit_issue, failed_presets, limit_warning = (
            self._run_limit_restore_for_state(col, vacation_cfg)
        )
        if col is not None and restored_deck_count > 0:
            _save_col_if_legacy(col)
        end_undo_group(col, undo_target)

        self._emit_progress("end_vacation", "save_config")
        self._cleanup_vacation_snapshot(vacation_cfg)
        updated_state = dict(vacation_cfg)
        updated_state["active"] = False
        ended_at = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
        updated_state["ended_at"] = ended_at
        updated_state["limits_verified_restored"] = limit_restore_ok
        updated_state["limit_restore_issue"] = limit_issue
        updated_state["shifted_snapshot_file"] = ""

        reason = str((data or {}).get("reason") or "")
        final_status = "completed" if reason == "auto_expired" else "ended_early"
        vacation_history = list(cfg.get("vacation_history", []))
        for item in vacation_history:
            if item.get("status") == "active":
                item["status"] = final_status
                item["endedAt"] = ended_at
                break

        write_payload: Dict[str, Any] = {
            "vacation_state": updated_state,
            "vacation_history": vacation_history,
        }
        if is_active and reason != "auto_expired":
            today_iso = logical_today(col).isoformat()
            own_frozen = [str(d) for d in (vacation_cfg.get("frozen_dates") or [])]
            unconsumed = {d for d in own_frozen if d >= today_iso}
            updated_state["frozen_dates"] = [d for d in own_frozen if d < today_iso]
            if unconsumed:
                write_payload[FROZEN_DATES_KEY] = sorted(
                    set(effective_frozen_dates(cfg)) - unconsumed
                )

        self._write_config(write_payload)

        self._reset_native_mw_if_needed()

        pending_limit_restore = inspect_pending_limit_restore(col, updated_state)
        message = (
            limit_warning
            if not limit_restore_ok
            else "已结束休假守护，欢迎归来！卡片学习限额已恢复正常。"
        )

        return {
            "success": True,
            "wasActive": is_active,
            "restoredDeckCount": restored_deck_count,
            "limitRestoreOk": limit_restore_ok,
            "limitRestoreFailedPresets": failed_presets,
            "limitRestoreWarning": limit_warning,
            "pendingLimitRestore": pending_limit_restore,
            "message": message,
            "vacationHistory": vacation_history,
        }

    # ---- Cancel / Revert Vacation Mode (完全撤销休假·无损回退) ----

    def cancel_vacation(self, data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Cancels/reverts the active vacation mode, restores shifted cards from snapshot, and restores deck limits."""
        cfg = self._get_config()
        vacation_cfg = cfg.get("vacation_state", {})
        if not vacation_cfg.get("active"):
            return {"success": False, "message": "当前没有正在生效的休假记录。"}

        col = self.col
        shifted_cids = vacation_cfg.get("shifted_cids") or []
        snapshot_file = str(vacation_cfg.get("shifted_snapshot_file") or "").strip()
        shifted_card_count_expected = int(vacation_cfg.get("shifted_card_count") or 0)
        self._emit_progress("cancel_vacation", "load_snapshot")
        snapshot = self._load_vacation_snapshot(vacation_cfg)

        needs_card_restore = bool(
            snapshot or snapshot_file or shifted_cids or shifted_card_count_expected > 0
        )
        needs_limit_restore = bool(
            vacation_cfg.get("freeze_new_cards")
            or vacation_cfg.get("frozen_deck_limits")
            or vacation_cfg.get("frozen_deck_new_overrides")
        )

        if col is None and (needs_card_restore or needs_limit_restore):
            return {
                "success": False,
                "cardRestoreOk": False,
                "error": "collection_unavailable",
                "message": "牌组集合暂不可用，未能撤销休假，已保留恢复快照，请稍后重试。",
            }

        undo_target = begin_undo_group(col, "Anki Studio · 撤销休假") if col is not None else None

        if snapshot_file and not snapshot:
            end_undo_group(col, undo_target)
            return {
                "success": False,
                "cardRestoreOk": False,
                "error": "snapshot_unreadable",
                "message": "未能读取休假排期快照文件，为避免破坏原排期已中止撤销，请检查后重试。",
            }

        if not snapshot and shifted_cids:
            end_undo_group(col, undo_target)
            return {
                "success": False,
                "cardRestoreOk": False,
                "error": "missing_schedule_snapshot",
                "message": "缺少原始排期快照，为避免将未来卡片误压至今天已中止撤销；请使用「结束休假」退出休假模式。",
            }

        restored_card_count = 0
        failed_cids: List[str] = []
        if col is not None and snapshot:
            try:
                self._emit_progress("cancel_vacation", "restore_cards", 0, len(snapshot))
                restored_card_count, failed_cids, _ = self._restore_card_schedule_detailed(
                    col,
                    snapshot,
                    progress_cb=lambda p, t: self._emit_progress("cancel_vacation", "restore_cards", p, t),
                )
                _save_col_if_legacy(col)
            except Exception as e:
                print(f"[VacationService] cancel vacation card error: {e}")
                failed_cids = list(snapshot.keys())

        if failed_cids:
            end_undo_group(col, undo_target)
            self._reset_native_mw_if_needed()
            return {
                "success": False,
                "cardRestoreOk": False,
                "restoredCardCount": restored_card_count,
                "failedCardCount": len(failed_cids),
                "error": "card_restore_failed",
                "message": f"撤销休假时有 {len(failed_cids)} 张卡片未能恢复原排期，已完整保留恢复快照，请稍后重试。",
            }

        self._cleanup_vacation_snapshot(vacation_cfg)

        self._emit_progress("cancel_vacation", "restore_limits", restored_card_count, restored_card_count)
        restored_deck_count, limit_restore_ok, limit_issue, failed_presets, limit_warning = (
            self._run_limit_restore_for_state(col, vacation_cfg)
        )
        if col is not None and restored_deck_count > 0:
            _save_col_if_legacy(col)
        end_undo_group(col, undo_target)

        self._emit_progress("cancel_vacation", "save_config", restored_card_count, restored_card_count)
        cancelled_at = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
        updated_state = dict(vacation_cfg)
        updated_state["active"] = False
        updated_state["cancelled_at"] = cancelled_at
        updated_state["limits_verified_restored"] = limit_restore_ok
        updated_state["limit_restore_issue"] = limit_issue
        updated_state["shifted_snapshot_file"] = ""
        updated_state["shifted_card_snapshot"] = {}
        updated_state["shifted_cids"] = []
        own_frozen = [str(d) for d in vacation_cfg.get("frozen_dates", [])]
        cumulative = set(effective_frozen_dates(cfg)) - set(own_frozen)
        updated_state["frozen_dates"] = []

        vacation_history = list(cfg.get("vacation_history", []))
        for item in vacation_history:
            if item.get("status") == "active":
                item["status"] = "cancelled"
                item["cancelledAt"] = cancelled_at
                break

        self._write_config({
            "vacation_state": updated_state,
            "vacation_history": vacation_history,
            FROZEN_DATES_KEY: sorted(cumulative),
        })

        self._reset_native_mw_if_needed()

        pending_limit_restore = inspect_pending_limit_restore(col, updated_state)
        message = (
            limit_warning
            if not limit_restore_ok
            else f"已成功撤销本次休假，{restored_card_count} 张卡片已恢复原排期，学习限额已还原。"
        )

        return {
            "success": True,
            "cardRestoreOk": True,
            "restoredCardCount": restored_card_count,
            "restoredDeckCount": restored_deck_count,
            "limitRestoreOk": limit_restore_ok,
            "limitRestoreFailedPresets": failed_presets,
            "limitRestoreWarning": limit_warning,
            "pendingLimitRestore": pending_limit_restore,
            "message": message,
            "vacationHistory": vacation_history,
        }

    # ---- Manual Retry / Dismiss for Frozen Deck Limits ----

    def restore_vacation_limits(self, data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Manually retries restoring deck presets left at 0 after Vacation Mode ended."""
        payload = data or {}
        cfg = self._get_config()
        vacation_cfg = dict(cfg.get("vacation_state") or {})
        if vacation_cfg.get("active"):
            return {
                "success": False,
                "limitRestoreOk": False,
                "restoredDeckCount": 0,
                "failedPresets": [],
                "message": "当前仍处于休假模式中，请先结束休假再恢复限额。",
            }

        if bool(payload.get("dismiss", False)):
            vacation_cfg["limits_verified_restored"] = True
            vacation_cfg["limit_restore_issue"] = None
            self._write_config({"vacation_state": vacation_cfg})
            return {
                "success": True,
                "dismissed": True,
                "limitRestoreOk": True,
                "restoredDeckCount": 0,
                "failedPresets": [],
                "pendingLimitRestore": None,
                "message": "已忽略限额恢复提示。",
            }

        col = self.col
        if col is None:
            return {
                "success": False,
                "limitRestoreOk": False,
                "restoredDeckCount": 0,
                "failedPresets": [],
                "error": "Collection unavailable",
                "message": "牌组集合暂不可用，请稍后重试。",
            }

        saved_limits = vacation_cfg.get("frozen_deck_limits") or {}
        saved_overrides = vacation_cfg.get("frozen_deck_new_overrides") or {}
        has_saved_presets = isinstance(saved_limits, dict) and any(
            (_parse_saved_new_limit(v) or 0) > 0 for v in saved_limits.values()
        )
        has_saved_overrides = isinstance(saved_overrides, dict) and any(
            (_parse_saved_new_limit(v) or 0) > 0 for v in saved_overrides.values()
        )
        has_saved = has_saved_presets or has_saved_overrides
        use_default_fallback = bool(payload.get("useDefaultFallback", False))
        fallback_limit = self._safe_int(payload.get("fallbackLimit"), 20, 1, 9999)

        target_limits: Dict[str, int] = {}
        target_overrides: Dict[str, int] = {}
        if has_saved:
            if isinstance(saved_limits, dict):
                for k, v in saved_limits.items():
                    parsed = _parse_saved_new_limit(v)
                    if parsed is not None and parsed > 0:
                        target_limits[str(k)] = parsed
            if isinstance(saved_overrides, dict):
                for k, v in saved_overrides.items():
                    parsed = _parse_saved_new_limit(v)
                    if parsed is not None and parsed > 0:
                        target_overrides[str(k)] = parsed
        elif use_default_fallback:
            try:
                live_by_id = _read_deck_configs_by_id(col) or {}
            except Exception as e:
                return {
                    "success": False,
                    "limitRestoreOk": False,
                    "restoredDeckCount": 0,
                    "failedPresets": [],
                    "error": str(e),
                    "message": f"读取牌组预设失败：{e}",
                }
            for conf_id, conf in live_by_id.items():
                new_sec = conf.get("new") if isinstance(conf.get("new"), dict) else {}
                actual = new_sec.get("perDay")
                try:
                    actual_int = int(actual) if actual is not None else -1
                except (TypeError, ValueError):
                    actual_int = -1
                if actual_int == 0:
                    target_limits[conf_id] = fallback_limit
            live_decks = _read_normal_decks_by_id(col) or {}
            for did_str, deck in live_decks.items():
                if _parse_saved_new_limit(deck.get("newLimit")) == 0:
                    target_overrides[did_str] = fallback_limit
        else:
            return {
                "success": False,
                "limitRestoreOk": False,
                "restoredDeckCount": 0,
                "failedPresets": [],
                "reason": "empty_snapshot",
                "message": "未找到休假前的原限额快照，请选择按默认 20 张/天恢复或手动调整牌组选项。",
            }

        undo_target = begin_undo_group(col, "Anki Studio · 恢复新卡限额")
        self._emit_progress("restore_vacation_limits", "restore_limits")
        report = self._restore_new_card_limits(col, target_limits)
        override_report = self._restore_deck_new_overrides(col, target_overrides)
        restored_count = int(report["restoredCount"]) + int(override_report["restoredCount"])
        failed_presets = list(report["failedPresets"]) + list(override_report["failedPresets"])
        missing_ids = list(report["missingPresetIds"]) + list(override_report["missingPresetIds"])
        if restored_count > 0:
            _save_col_if_legacy(col)
        end_undo_group(col, undo_target)
        self._emit_progress("restore_vacation_limits", "save_config")

        now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
        if failed_presets:
            names = "、".join(str(p.get("name") or f"#{p.get('id')}") for p in failed_presets)
            vacation_cfg["limits_verified_restored"] = False
            vacation_cfg["limit_restore_issue"] = {
                "reason": "restore_failed",
                "failedPresets": failed_presets,
                "missingPresetIds": missing_ids,
                "recordedAt": now_str,
            }
            self._write_config({"vacation_state": vacation_cfg})
            return {
                "success": False,
                "limitRestoreOk": False,
                "restoredDeckCount": restored_count,
                "failedPresets": failed_presets,
                "pendingLimitRestore": inspect_pending_limit_restore(col, vacation_cfg),
                "error": failed_presets[0].get("error") or "restore_failed",
                "message": f"仍有 {len(failed_presets)} 个牌组预设恢复失败：{names}",
            }

        vacation_cfg["limits_verified_restored"] = True
        vacation_cfg["limit_restore_issue"] = None
        self._write_config({"vacation_state": vacation_cfg})

        self._reset_native_mw_if_needed()

        return {
            "success": True,
            "limitRestoreOk": True,
            "restoredDeckCount": restored_count,
            "failedPresets": [],
            "pendingLimitRestore": None,
            "message": f"已恢复 {restored_count} 个牌组预设的每日新卡限额。",
        }

    def get_vacation_history(self, data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Returns past vacation history records."""
        cfg = self._get_config()
        return {"success": True, "history": cfg.get("vacation_history", [])}

    # ---- Anti-Avalanche Rescue (事后雪崩平摊与顺延) ----

    @staticmethod
    def _filter_schedulable_cids(col, cids: List[int]) -> Tuple[List[int], List[int]]:
        """把调度器读不出来的坏卡摘出来，返回 ``(可改期 cids, 跳过 cids)``。

        Anki 26 的 Rust 后端从数据库读取卡片时会校验字段范围：测试 ``edge`` 场景里
        ``ivl``/``due`` 越界的卡会让 ``col.get_card()`` 直接抛
        ``IntegralValueOutOfRange``。而 ``set_due_date(cids, ...)`` 内部也会重新读卡，
        于是**一张坏卡就能让整批减负抛错**，用户看到的是「减负失败」，几十张正常卡
        一张都没动。这里先把读不出来的卡摘掉；批量改期本身仍然走单次后端调用，
        真出现 I/O 错误时依旧整体回滚并如实报失败（不能降级重试，否则部分已提交的
        改期会被当成成功）。
        """
        ids = [int(cid) for cid in cids]
        if not ids or not hasattr(col, "get_card"):
            return ids, []

        # Batch SQL pre-check on real Anki: only invoke get_card() on rows with
        # out-of-range integer values instead of N individual Rust round-trips.
        if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
            try:
                row_map: Dict[int, Tuple[Any, ...]] = {}
                for start in range(0, len(ids), 500):
                    chunk = ids[start : start + 500]
                    placeholders = ",".join("?" for _ in chunk)
                    for r in col.db.all(
                        f"SELECT id, due, ivl, queue, type, factor, reps, lapses, odue, odid "
                        f"FROM cards WHERE id IN ({placeholders})",
                        *chunk,
                    ):
                        row_map[int(r[0])] = r
                good: List[int] = []
                skipped: List[int] = []
                _SAFE_MAX = 2_000_000_000
                for cid in ids:
                    row = row_map.get(cid)
                    if row is None:
                        skipped.append(cid)
                        continue
                    _, due_v, ivl_v, q_v, t_v, fac_v, reps_v, lap_v, odue_v, odid_v = row
                    looks_safe = (
                        isinstance(due_v, int) and -_SAFE_MAX <= due_v <= _SAFE_MAX
                        and isinstance(ivl_v, int) and 0 <= ivl_v <= _SAFE_MAX
                        and isinstance(q_v, int) and -3 <= q_v <= 4
                        and isinstance(t_v, int) and 0 <= t_v <= 3
                        and isinstance(fac_v, int) and 0 <= fac_v <= _SAFE_MAX
                        and isinstance(reps_v, int) and 0 <= reps_v <= _SAFE_MAX
                        and isinstance(lap_v, int) and 0 <= lap_v <= _SAFE_MAX
                        and isinstance(odue_v, int) and -_SAFE_MAX <= odue_v <= _SAFE_MAX
                        and isinstance(odid_v, int) and 0 <= odid_v <= _SAFE_MAX
                    )
                    if looks_safe:
                        good.append(cid)
                        continue
                    try:
                        card = col.get_card(cid)
                        if card is None:
                            skipped.append(cid)
                        else:
                            good.append(cid)
                    except Exception:
                        skipped.append(cid)
                return good, skipped
            except Exception:
                pass

        good = []
        skipped = []
        for cid in ids:
            try:
                card = col.get_card(cid)
            except Exception:
                skipped.append(cid)
                continue
            if card is None:
                skipped.append(cid)
                continue
            good.append(cid)
        return good, skipped

    def rescue_backlog(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """
        Rescues overdue card backlogs:
        - mode 'amortize' (削峰平摊): spreads overdue cards uniformly over 1 to N days using `set_due_date("1-{days}")`.
        - mode 'shift' (整体顺延): shifts overdue cards forward by N days using `set_due_date("{days}")`.
        """
        data = data or {}
        mode = data.get("mode", "amortize") if data.get("mode") in ("amortize", "shift") else "amortize"
        days = self._safe_int(data.get("days"), 7, 1, 30)
        deck_id = data.get("deckId")
        include_today_due = bool(data.get("includeTodayDue", False))
        respect_easy_days = bool(data.get("respectEasyDays", True))

        col = self.col
        if col is None:
            return {"success": False, "count": 0, "error": "Collection unavailable"}

        schedule_snapshot: Dict[str, Dict[str, Any]] = {}
        ticket: Optional[Dict[str, Any]] = None
        undo_target: Optional[int] = None
        snap_dir = self._snapshots_dir()
        try:
            self._emit_progress("rescue_backlog", "scan_cards")
            cids, query_stats = self._query_rescuable_review_cids(
                col, deck_id, include_today_due=include_today_due
            )
            filtered_cids_count = int(query_stats.get("filteredSkippedCount", 0))
            relearning_cids_count = int(query_stats.get("relearningSkippedCount", 0))

            if not cids:
                if filtered_cids_count > 0:
                    empty_msg = f"当前 {filtered_cids_count} 张到期卡片均位于筛选牌组中，暂不参与平摊，以免影响筛选队列。"
                elif relearning_cids_count > 0:
                    empty_msg = f"当前仅发现 {relearning_cids_count} 张处于重新学习步中的卡片，为保护学习进度不参与改期。"
                else:
                    empty_msg = "当前队列中没有可减负的逾期复习卡片，无需急救。"
                return {
                    "success": True,
                    "count": 0,
                    "mode": mode,
                    "days": days,
                    "message": empty_msg,
                }

            # 先摘掉调度器读不出来的坏卡，避免一张坏卡让整批减负失败。
            schedulable_cids, skipped_cids = self._filter_schedulable_cids(col, list(cids))
            if not schedulable_cids:
                return {
                    "success": False,
                    "count": 0,
                    "error": "所有积压卡片都无法被调度器读取（数据损坏或极端值），未写入任何变更。",
                }
            cids = schedulable_cids

            # --- Card safety guard: persist WAL snapshot BEFORE any write ----
            self._emit_progress("rescue_backlog", "backup", 0, len(cids))
            schedule_snapshot = capture_schedule(col, list(cids))
            rescue_started_ms = int(time.time() * 1000)
            receipt_id = f"rescue_{int(time.time())}"
            ticket = begin_ticket(
                self._write_config,
                "rescue_backlog",
                receipt_id,
                schedule_snapshot,
                snapshot_dir=snap_dir,
                started_ts_ms=rescue_started_ms,
            )
            undo_target = begin_undo_group(col, "Anki Studio · 进度减负")
            backup_created = try_native_backup(self.mw, col)
            # -----------------------------------------------------------------

            total_before = 0
            if hasattr(col, "card_count"):
                try:
                    total_before = col.card_count()
                except Exception:
                    pass
            if not total_before and hasattr(col, "db"):
                r = col.db.first("SELECT count(*) FROM cards")
                total_before = int(r[0]) if r else 0

            self._emit_progress("rescue_backlog", "reschedule_cards", 0, len(cids))
            sched = getattr(col, "sched", None)
            if sched is None or not hasattr(sched, "set_due_date"):
                raise RuntimeError("当前 Anki 版本缺少 set_due_date 调度接口")

            today_date = logical_today(col)
            easy_days_summary = summarize_collection_easy_days(col)
            deck_weights = build_deck_easy_days_map(col) if respect_easy_days else {}
            easy_days_applied = False
            easy_days_skipped_min_days = 0
            max_assigned_offset = days

            # Only branch into Easy-Days-aware bucketed scheduling when at least one
            # candidate card belongs to a deck whose preset has non-uniform Easy Days.
            used_easy_days_path = False
            if respect_easy_days and any(v is not None for v in deck_weights.values()):
                card_dids: Dict[int, int] = {}
                if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
                    try:
                        for start in range(0, len(cids), 500):
                            chunk = cids[start : start + 500]
                            placeholders = ",".join("?" for _ in chunk)
                            for r in col.db.all(
                                f"SELECT id, did FROM cards WHERE id IN ({placeholders})",
                                *chunk,
                            ):
                                card_dids[int(r[0])] = int(r[1] or 1)
                    except Exception:
                        card_dids = {}
                if not card_dids and hasattr(col, "get_card"):
                    for cid in cids:
                        try:
                            c_obj = col.get_card(int(cid))
                            card_dids[int(cid)] = int(getattr(c_obj, "did", 1) or 1)
                        except Exception:
                            card_dids[int(cid)] = 1

                grouped_by_weights: Dict[Optional[Tuple[float, ...]], List[int]] = {}
                for cid in cids:
                    w_key = deck_weights.get(card_dids.get(int(cid), 1))
                    grouped_by_weights.setdefault(w_key, []).append(int(cid))

                if any(w_key is not None for w_key in grouped_by_weights.keys()):
                    merged_buckets: Dict[int, List[int]] = {}
                    for w_key, grp_cids in grouped_by_weights.items():
                        if mode == "amortize":
                            grp_buckets, grp_skipped = plan_amortize_offsets(
                                grp_cids, today_date, days, w_key
                            )
                            easy_days_skipped_min_days = max(easy_days_skipped_min_days, grp_skipped)
                            for off, b_cids in grp_buckets.items():
                                merged_buckets.setdefault(off, []).extend(b_cids)
                        else:
                            target_off = plan_shift_offset(today_date, days, w_key)
                            if target_off > days:
                                easy_days_skipped_min_days = max(
                                    easy_days_skipped_min_days, target_off - days
                                )
                            merged_buckets.setdefault(target_off, []).extend(grp_cids)

                    for off in sorted(merged_buckets.keys()):
                        bucket = merged_buckets[off]
                        if bucket:
                            sched.set_due_date(bucket, str(off))
                            if off > max_assigned_offset:
                                max_assigned_offset = off
                    easy_days_applied = True
                    used_easy_days_path = True

            if not used_easy_days_path:
                if mode == "amortize":
                    range_expr = f"1-{days}" if days > 1 else "1"
                    # 原本此处还有一条裸 SQL 兜底（逐张 UPDATE cards SET due），已删除：
                    # 它不维护 usn/mod，会让改期结果无法同步到其他设备。详见本函数上方说明。
                    sched.set_due_date(list(cids), range_expr)
                else:
                    sched.set_due_date(list(cids), str(days))
            rescheduled_cids = list(cids)
            self._emit_progress("rescue_backlog", "build_receipt", len(rescheduled_cids), len(rescheduled_cids))

            _save_col_if_legacy(col)

            self._reset_native_mw_if_needed()

            total_after = total_before
            if hasattr(col, "card_count"):
                try:
                    total_after = col.card_count()
                except Exception:
                    pass
            elif hasattr(col, "db"):
                r = col.db.first("SELECT count(*) FROM cards")
                total_after = int(r[0]) if r else 0

            sched_today = getattr(col.sched, "today", None) if hasattr(col, "sched") else None
            if sched_today is None:
                crt = getattr(col, "crt", int(time.time()))
                sched_today = int((time.time() - crt) // 86400)

            display_days = max(days, max_assigned_offset)
            day_counts = {d: 0 for d in range(1, display_days + 1)}
            card_samples = []
            weekday_names = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]

            used_sql_receipt = False
            if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
                try:
                    card_rows: Dict[int, Tuple[int, int, int, int]] = {}
                    for start in range(0, len(rescheduled_cids), 500):
                        chunk = rescheduled_cids[start : start + 500]
                        placeholders = ",".join("?" for _ in chunk)
                        for r in col.db.all(
                            f"SELECT id, due, ivl, did, nid FROM cards WHERE id IN ({placeholders})",
                            *chunk,
                        ):
                            card_rows[int(r[0])] = (int(r[1] or 0), int(r[2] or 0), int(r[3] or 1), int(r[4] or 0))
                    sample_cids = rescheduled_cids[:30]
                    sample_nids = list({card_rows[c][3] for c in sample_cids if c in card_rows and card_rows[c][3]})
                    note_fronts: Dict[int, str] = {}
                    if sample_nids:
                        placeholders = ",".join("?" for _ in sample_nids)
                        for nr in col.db.all(
                            f"SELECT id, flds FROM notes WHERE id IN ({placeholders})",
                            *sample_nids,
                        ):
                            if nr and nr[1]:
                                note_fronts[int(nr[0])] = re.sub(r"<[^>]*>", "", str(nr[1]).split("\x1f", 1)[0]).strip()
                    for idx, cid in enumerate(rescheduled_cids):
                        row_info = card_rows.get(cid)
                        c_due, c_ivl, c_did, c_nid = row_info if row_info else (sched_today + 1, 0, 1, 0)
                        d_off = max(1, min(display_days, c_due - sched_today))
                        day_counts[d_off] = day_counts.get(d_off, 0) + 1
                        if idx < 30:
                            front_text = note_fronts.get(c_nid, "")
                            deck_name = "Default"
                            if hasattr(col, "decks") and hasattr(col.decks, "name"):
                                try:
                                    deck_name = col.decks.name(c_did) or "Default"
                                except Exception:
                                    pass
                            target_date = today_date + datetime.timedelta(days=d_off)
                            card_samples.append({
                                "id": str(cid),
                                "front": front_text[:100] if front_text else f"卡片 #{cid}",
                                "deckName": deck_name,
                                "intervalDays": c_ivl,
                                "dayOffset": d_off,
                                "newDueDate": f"{target_date.month}月{target_date.day}日",
                            })
                    used_sql_receipt = True
                except Exception:
                    day_counts = {d: 0 for d in range(1, display_days + 1)}
                    card_samples = []
                    used_sql_receipt = False

            if not used_sql_receipt:
                for idx, cid in enumerate(rescheduled_cids):
                    c_due = sched_today + 1
                    c_ivl = 0
                    c_did = 1
                    front_text = ""

                    if hasattr(col, "get_card"):
                        try:
                            c = col.get_card(cid)
                            c_due = c.due
                            c_ivl = c.ivl
                            c_did = c.did
                            if len(card_samples) < 30:
                                note = c.note()
                                if note and hasattr(note, "fields") and note.fields:
                                    front_text = re.sub(r"<[^>]*>", "", str(note.fields[0])).strip()
                        except Exception:
                            pass
                    elif hasattr(col, "db"):
                        try:
                            r = col.db.first("SELECT due, ivl, did, nid FROM cards WHERE id = ?", cid)
                            if r:
                                c_due, c_ivl, c_did, nid = r
                                if len(card_samples) < 30:
                                    nr = col.db.first("SELECT flds FROM notes WHERE id = ?", nid)
                                    if nr and nr[0]:
                                        front_text = re.sub(r"<[^>]*>", "", str(nr[0]).split("\x1f")[0]).strip()
                        except Exception:
                            pass

                    d_off = max(1, min(days, c_due - sched_today))
                    day_counts[d_off] = day_counts.get(d_off, 0) + 1

                    if len(card_samples) < 30:
                        deck_name = "Default"
                        if hasattr(col, "decks") and hasattr(col.decks, "name"):
                            try:
                                deck_name = col.decks.name(c_did) or "Default"
                            except Exception:
                                pass
                        target_date = today_date + datetime.timedelta(days=d_off)
                        card_samples.append({
                            "id": str(cid),
                            "front": front_text[:100] if front_text else f"卡片 #{cid}",
                            "deckName": deck_name,
                            "intervalDays": c_ivl,
                            "dayOffset": d_off,
                            "newDueDate": f"{target_date.month}月{target_date.day}日",
                        })

            eff_weights = (
                easy_days_summary.get("effectiveWeights")
                if easy_days_summary.get("enabled") and not easy_days_summary.get("mixedPresets")
                else None
            )
            day_distribution = []
            for d in range(1, display_days + 1):
                target_date = today_date + datetime.timedelta(days=d)
                w_name = weekday_names[target_date.weekday()]
                rel_label = "明天" if d == 1 else ("后天" if d == 2 else w_name)
                dist_entry: Dict[str, Any] = {
                    "dayOffset": d,
                    "date": target_date.isoformat(),
                    "dateLabel": f"{target_date.month}月{target_date.day}日 ({rel_label})",
                    "count": day_counts.get(d, 0),
                }
                if isinstance(eff_weights, list) and len(eff_weights) == 7:
                    dist_entry["easyDayLevel"] = classify_easy_day_weight(
                        float(eff_weights[target_date.weekday()])
                    )
                day_distribution.append(dist_entry)

            active_dist_days = (
                sum(1 for d_entry in day_distribution if d_entry.get("count", 0) > 0)
                if easy_days_applied and mode == "amortize"
                else display_days
            )
            per_day = (
                math.ceil(len(rescheduled_cids) / active_dist_days)
                if active_dist_days > 0
                else len(rescheduled_cids)
            )
            msg = (
                f"已成功将 {len(rescheduled_cids)} 张积压卡片削峰平摊至未来 {display_days} 天，平均每天仅需复习约 {per_day} 张。"
                if mode == "amortize"
                else f"已成功将 {len(rescheduled_cids)} 张卡片整体顺延 {display_days} 天。"
            )
            if easy_days_applied:
                msg += "（已自动避开原生轻松日。）"
            if skipped_cids:
                msg += f"（另有 {len(skipped_cids)} 张卡片因极端调度值被跳过。）"

            undo_merged = end_undo_group(col, undo_target)
            physical_ok, physical_note = quick_integrity_check(col)

            receipt = {
                "id": receipt_id,
                "timestamp": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
                "startedAtMs": rescue_started_ms,
                "includeTodayDue": include_today_due,
                "totalCardsBefore": total_before,
                "totalCardsAfter": total_after,
                "lostCards": max(0, total_before - total_after),
                "rescheduledCount": len(rescheduled_cids),
                "skippedCount": len(skipped_cids),
                "mode": mode,
                "days": days,
                "effectiveDays": display_days,
                "easyDaysApplied": easy_days_applied,
                "easyDaysSkippedMinDays": easy_days_skipped_min_days,
                "dayDistribution": day_distribution,
                "cardSamples": card_samples,
                "rescheduledCids": [str(c) for c in rescheduled_cids],
                "scheduleSnapshot": schedule_snapshot,
                "safety": {
                    "ticketId": ticket["id"],
                    "snapshotChecksum": ticket["checksum"],
                    "backupCreated": backup_created,
                    "undoMerged": undo_merged,
                    "integrityOk": physical_ok,
                    "integrityNote": physical_note,
                },
                "state": "done",
                "canUndo": True,
                "status": "active",
            }

            rescue_history = list(self._get_config().get("rescue_history", []))
            for prev_item in rescue_history:
                prev_item["canUndo"] = False

            rescue_history.insert(0, receipt)
            if len(rescue_history) > 30:
                rescue_history = rescue_history[:30]

            self._emit_progress("rescue_backlog", "save_config", len(rescheduled_cids), len(rescheduled_cids))
            self._write_config({
                "last_rescue_receipt": receipt,
                "rescue_history": rescue_history,
            })
            finish_ticket(self._write_config, ticket, "done", snapshot_dir=snap_dir)

            return {
                "success": True,
                "count": len(rescheduled_cids),
                "mode": mode,
                "days": days,
                "perDayEstimate": per_day,
                "message": msg,
                "receipt": receipt,
                "rescueHistory": rescue_history,
            }
        except Exception as e:
            if schedule_snapshot:
                try:
                    restore_schedule(col, schedule_snapshot)
                    _save_col_if_legacy(col)
                except Exception:
                    pass
            if ticket is not None:
                try:
                    finish_ticket(self._write_config, ticket, "rolled_back", snapshot_dir=snap_dir)
                except Exception:
                    pass
            end_undo_group(col, undo_target)
            return {"success": False, "count": 0, "error": str(e)}

    # ---- Undo Backlog Rescue (一键撤销急救·原样复原) ----

    def undo_last_rescue(self, data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Restores cards from the last rescue operation back into today's due queue."""
        cfg = self._get_config()
        receipt = cfg.get("last_rescue_receipt")
        if (
            not isinstance(receipt, dict)
            or not receipt.get("canUndo")
            or not receipt.get("rescheduledCids")
            or not str(receipt.get("id", "")).startswith("rescue_")
            or receipt.get("id") == "rescue_active"
        ):
            return {"success": False, "message": "当前没有可撤销的急救记录，或已撤销。"}

        raw_cids = receipt.get("rescheduledCids", [])
        cids = [int(c) for c in raw_cids if str(c).isdigit()]
        col = self.col
        if col is None or not cids:
            return {"success": False, "message": "无可操作的卡片数据。"}

        snapshot = receipt.get("scheduleSnapshot") or {}
        try:
            undo_target = begin_undo_group(col, "Anki Studio · 撤销减负")
            restored, failed, mismatches = 0, [], []
            skipped_conflicts: Dict[str, str] = {}
            if snapshot:
                self._emit_progress("undo_rescue", "check_conflicts", 0, len(snapshot))
                since_ts_ms = int(receipt.get("startedAtMs") or 0)
                safe_snapshot, skipped_conflicts = partition_snapshot_conflicts(
                    col, snapshot, since_ts_ms=since_ts_ms
                )
                if not safe_snapshot and skipped_conflicts:
                    end_undo_group(col, undo_target)
                    receipt["canUndo"] = False
                    receipt["skippedConflictsCount"] = len(skipped_conflicts)
                    rescue_history = list(cfg.get("rescue_history", []))
                    for item in rescue_history:
                        if item.get("id") == receipt.get("id"):
                            item["canUndo"] = False
                            item["skippedConflictsCount"] = len(skipped_conflicts)
                            break
                    self._write_config({
                        "last_rescue_receipt": receipt,
                        "rescue_history": rescue_history,
                    })
                    return {
                        "success": False,
                        "hasConflicts": True,
                        "count": 0,
                        "skippedConflictsCount": len(skipped_conflicts),
                        "conflictReasons": skipped_conflicts,
                        "message": (
                            f"这批减负涉及的 {len(skipped_conflicts)} 张卡片均已有新复习或状态变动，"
                            "已保留最新排期，未执行覆盖撤销。"
                        ),
                        "verification": {
                            "restored": 0,
                            "failed": [],
                            "mismatches": [],
                            "skippedConflicts": len(skipped_conflicts),
                        },
                    }
                self._emit_progress("undo_rescue", "restore_cards", 0, len(safe_snapshot))
                restored, failed = restore_schedule(col, safe_snapshot)
                self._emit_progress("undo_rescue", "verify", restored, len(safe_snapshot))
                mismatches = verify_restoration(col, safe_snapshot)
                if failed or mismatches:
                    end_undo_group(col, undo_target)
                    err_msg = (
                        f"部分卡片未通过逐卡校验（已恢复 {restored} 张，{len(failed)} 张回写失败、"
                        f"{len(mismatches)} 张字段不一致），可使用 Anki 原生撤销（Ctrl/Cmd+Z）回退。"
                        if restored > 0
                        else (
                            f"撤销未通过逐卡校验：{len(failed)} 张回写失败、"
                            f"{len(mismatches)} 张字段不一致，未修改卡片。"
                        )
                    )
                    return {
                        "success": False,
                        "message": err_msg,
                        "skippedConflictsCount": len(skipped_conflicts),
                        "conflictReasons": skipped_conflicts,
                        "verification": {
                            "restored": restored,
                            "failed": failed,
                            "mismatches": mismatches,
                            "skippedConflicts": len(skipped_conflicts),
                        },
                    }
                restored_count = restored
            else:
                self._emit_progress("undo_rescue", "restore_cards", 0, len(cids))
                # 裸 SQL 兜底已删除，理由同 _cancel_vacation：不维护 usn/mod 会破坏同步。
                if hasattr(col, "sched") and hasattr(col.sched, "set_due_date"):
                    col.sched.set_due_date(list(cids), "0")
                restored_count = len(cids)
            end_undo_group(col, undo_target)
            physical_ok, physical_note = quick_integrity_check(col)

            # Anki 26 Rust backend deprecates both col.sched.reset() and col.save()
            if hasattr(col, "sched") and hasattr(col.sched, "reset") and not hasattr(col, "_backend"):
                try:
                    col.sched.reset()
                except Exception:
                    pass

            _save_col_if_legacy(col)

            self._reset_native_mw_if_needed()

            receipt["canUndo"] = False
            receipt["status"] = "undone"
            receipt["state"] = "undone"
            receipt["undoneAt"] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
            receipt["skippedConflictsCount"] = len(skipped_conflicts)
            receipt["safety"] = {
                **(receipt.get("safety") or {}),
                "undoVerified": bool(snapshot) and not failed and not mismatches,
                "restoredCount": restored_count,
                "skippedConflictsCount": len(skipped_conflicts),
                "integrityOk": physical_ok,
                "integrityNote": physical_note,
            }

            rescue_history = list(cfg.get("rescue_history", []))
            for item in rescue_history:
                if item.get("id") == receipt.get("id"):
                    item["canUndo"] = False
                    item["status"] = "undone"
                    item["undoneAt"] = receipt["undoneAt"]
                    item["skippedConflictsCount"] = len(skipped_conflicts)
                    break

            self._emit_progress("undo_rescue", "save_config", restored_count, restored_count)
            self._write_config({
                "last_rescue_receipt": receipt,
                "rescue_history": rescue_history,
            })

            undo_msg = (
                f"已恢复 {restored_count} 张卡片原排期，已跳过 {len(skipped_conflicts)} 张减负后已有新评分的卡片（保留最新排期）。"
                if skipped_conflicts
                else f"已成功撤销削峰急救，{restored_count} 张卡片已逐卡恢复原排期。"
            )
            return {
                "success": True,
                "count": restored_count,
                "skippedConflictsCount": len(skipped_conflicts),
                "conflictReasons": skipped_conflicts,
                "message": undo_msg,
                "verification": {
                    "restored": restored,
                    "failed": failed,
                    "mismatches": mismatches,
                    "skippedConflicts": len(skipped_conflicts),
                    "exact": bool(snapshot),
                },
                "receipt": receipt,
                "rescueHistory": rescue_history,
            }
        except Exception as e:
            return {"success": False, "message": f"撤销急救失败: {e}"}

    def get_rescue_history(self, data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Returns past backlog rescue history records."""
        cfg = self._get_config()
        history = list(cfg.get("rescue_history", []))
        if not history:
            last = cfg.get("last_rescue_receipt")
            if last:
                history = [last]
        return {"success": True, "history": history}

    # ---- Low-Energy Session (极简保底打卡) ----

    def start_low_energy_session(self, data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """
        Returns a gentle, curated review queue of 10-15 easiest/most stable cards.
        """
        data = data or {}
        limit = self._safe_int(data.get("limit"), 15, 5, 30)
        deck_id = data.get("deckId")

        col = self.col
        if col is None:
            return {"success": False, "cards": [], "count": 0}

        try:
            deck_filter = self._build_deck_search_clause(col, deck_id)
            query = f"{deck_filter}is:due is:review"
            cids = list(col.find_cards(query)) if hasattr(col, "find_cards") else []

            if not cids:
                cids = list(col.find_cards(f"{deck_filter}is:due")) if hasattr(col, "find_cards") else []

            if cids:
                sorted_via_sql = False
                if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
                    try:
                        ivl_map: Dict[int, int] = {}
                        int_cids = [int(c) for c in cids]
                        for start in range(0, len(int_cids), 500):
                            chunk = int_cids[start : start + 500]
                            placeholders = ",".join("?" for _ in chunk)
                            for r in col.db.all(
                                f"SELECT id, ivl FROM cards WHERE id IN ({placeholders})",
                                *chunk,
                            ):
                                ivl_map[int(r[0])] = int(r[1] or 0)
                        cids.sort(key=lambda cid: ivl_map.get(int(cid), 0), reverse=True)
                        sorted_via_sql = True
                    except Exception:
                        sorted_via_sql = False
                if not sorted_via_sql and hasattr(col, "get_card"):
                    try:
                        cids.sort(key=lambda cid: int(getattr(col.get_card(int(cid)), "ivl", 0) or 0), reverse=True)
                    except Exception:
                        pass

            selected_cids = [str(cid) for cid in cids[:limit]]

            return {
                "success": True,
                "cardIds": selected_cids,
                "count": len(selected_cids),
                "isLowEnergy": True,
                "message": f"已开启轻量复习：精选了 {len(selected_cids)} 张最熟悉的卡片。",
            }
        except Exception as e:
            return {"success": False, "cards": [], "count": 0, "error": str(e)}

    # ---- Helpers ----

    def _shift_due_cards(
        self,
        col,
        days: int,
        *,
        respect_easy_days: bool = True,
    ) -> Tuple[int, List[int], Dict[str, Dict[str, int]]]:
        """Shifts due and future scheduled review cards forward by `days` (calendar time-pause).

        When `respect_easy_days` is True and a card's deck preset defines native Anki Easy Days
        with Minimum (<= 0.01) rest days, cards that would collide with a rest day are nudged to
        the nearest non-minimum day while strictly staying `>= sched_today + days`.
        """
        self._last_shift_easy_days_meta = (False, 0)
        try:
            sched_today = getattr(col.sched, "today", None) if hasattr(col, "sched") else None
            if sched_today is None:
                crt = getattr(col, "crt", None)
                sched_today = int((time.time() - crt) // 86400) if crt is not None else 0
            sched_today_int = int(sched_today)
            today_date = logical_today(col)
            deck_weights = build_deck_easy_days_map(col) if respect_easy_days else {}
            has_active_easy_days = respect_easy_days and any(
                v is not None for v in deck_weights.values()
            )

            cids_list: List[int] = []
            snapshot: Dict[str, Dict[str, int]] = {}
            due_set: set = set()
            did_map: Dict[int, int] = {}

            # Fast path on real Anki / SQLite collections: single SQL scan avoids double
            # `find_cards`, skips filtered-deck cards (`odid != 0`), filters out-of-range
            # rows, and builds the revert snapshot in one pass.
            used_sql_fast_path = False
            if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
                try:
                    rows = col.db.all(
                        "SELECT id, did, due, ivl, queue, type, factor, reps, lapses, odue, odid "
                        "FROM cards WHERE queue = 2 AND type = 2 AND odid = 0 ORDER BY id"
                    )
                    _SAFE_MAX = 2_000_000_000
                    for row in rows:
                        cid_v, did_v, due_v, ivl_v, q_v, t_v, fac_v, reps_v, lap_v, odue_v, odid_v = row
                        cid_int = int(cid_v)
                        looks_safe = (
                            isinstance(due_v, int) and -_SAFE_MAX <= due_v <= _SAFE_MAX
                            and isinstance(ivl_v, int) and 0 <= ivl_v <= _SAFE_MAX
                            and isinstance(q_v, int) and -3 <= q_v <= 4
                            and isinstance(t_v, int) and 0 <= t_v <= 3
                            and isinstance(fac_v, int) and 0 <= fac_v <= _SAFE_MAX
                            and isinstance(reps_v, int) and 0 <= reps_v <= _SAFE_MAX
                            and isinstance(lap_v, int) and 0 <= lap_v <= _SAFE_MAX
                            and isinstance(odue_v, int) and -_SAFE_MAX <= odue_v <= _SAFE_MAX
                            and isinstance(odid_v, int) and 0 <= odid_v <= _SAFE_MAX
                        )
                        if not looks_safe:
                            if hasattr(col, "get_card"):
                                try:
                                    if col.get_card(cid_int) is None:
                                        continue
                                except Exception:
                                    continue
                            else:
                                continue
                        due_int = int(due_v or 0)
                        cids_list.append(cid_int)
                        did_map[cid_int] = int(did_v or 1)
                        if due_int <= sched_today_int:
                            due_set.add(cid_int)
                        snapshot[str(cid_int)] = {
                            "due": due_int,
                            "ivl": int(ivl_v or 0),
                            "queue": int(q_v if q_v is not None else 2),
                        }
                    used_sql_fast_path = True
                except Exception:
                    cids_list = []
                    snapshot = {}
                    due_set = set()
                    did_map = {}
                    used_sql_fast_path = False

            if not used_sql_fast_path:
                if not hasattr(col, "find_cards"):
                    return 0, [], {}
                due_cids = list(col.find_cards("is:due is:review"))
                due_set = set(due_cids)
                raw_future_cids = list(col.find_cards("is:review -is:due -is:suspended -is:buried"))
                future_cids = [cid for cid in raw_future_cids if cid not in due_set]
                all_raw_cids = due_cids + future_cids
                if not all_raw_cids:
                    return 0, [], {}
                cids_list, _skipped = self._filter_schedulable_cids(col, all_raw_cids)
                if not cids_list:
                    return 0, [], {}
                snapshot = self._snapshot_card_schedule(col, cids_list)

            if not cids_list:
                return 0, [], {}

            total_cards = len(cids_list)
            self._emit_progress("set_vacation", "shift_cards", 0, total_cards)

            easy_days_applied = False
            easy_days_adjusted = 0

            def _resolve_target_due(cid_int: int, orig_due: int, card_did: int) -> int:
                nonlocal easy_days_applied, easy_days_adjusted
                is_due_or_overdue = cid_int in due_set or orig_due <= sched_today_int
                weights = deck_weights.get(card_did) if has_active_easy_days else None
                if weights is not None:
                    easy_days_applied = True
                target_due, adjusted = plan_vacation_due(
                    orig_due,
                    sched_today_int,
                    today_date,
                    days,
                    weights,
                    is_due_or_overdue=is_due_or_overdue,
                    balance_index=easy_days_adjusted,
                )
                if adjusted:
                    easy_days_adjusted += 1
                return target_due

            # Preferred write path: Anki 2.1.50+ / 26 native batch `col.update_cards(cards)`.
            # Commits up to BATCH_UPDATE_CHUNK cards per single Rust SQLite transaction with
            # proper mod/usn updates for AnkiWeb sync and zero per-day transaction thrashing.
            if hasattr(col, "update_cards") and hasattr(col, "get_card"):
                updated_cids: List[int] = []
                updated_snapshot: Dict[str, Dict[str, int]] = {}
                batch: List[Any] = []
                batch_ids: List[int] = []

                def _flush_shift_batch() -> None:
                    if not batch:
                        return
                    col.update_cards(batch)
                    for cid_ok in batch_ids:
                        updated_cids.append(cid_ok)
                        entry_ok = snapshot.get(str(cid_ok))
                        if entry_ok is not None:
                            updated_snapshot[str(cid_ok)] = entry_ok
                    batch.clear()
                    batch_ids.clear()
                    self._emit_progress("set_vacation", "shift_cards", len(updated_cids), total_cards)

                try:
                    for idx, cid in enumerate(cids_list, 1):
                        try:
                            card = col.get_card(int(cid))
                            if card is None:
                                continue
                        except Exception:
                            continue
                        entry = snapshot.get(str(cid))
                        orig_due = int(entry["due"]) if entry is not None else int(getattr(card, "due", sched_today_int))
                        card_did = did_map.get(int(cid), int(getattr(card, "did", 1) or 1))
                        card.due = _resolve_target_due(int(cid), orig_due, card_did)
                        batch.append(card)
                        batch_ids.append(int(cid))
                        if len(batch) >= BATCH_UPDATE_CHUNK:
                            _flush_shift_batch()
                    _flush_shift_batch()
                except Exception as exc:
                    raise _VacationShiftError(exc, updated_cids, updated_snapshot) from exc

                self._last_shift_easy_days_meta = (easy_days_applied, easy_days_adjusted)
                self._reset_native_mw_if_needed()
                return len(updated_cids), updated_cids, updated_snapshot

            # Fallback for older Anki / unit-test mocks without `col.update_cards`:
            # bucket by target due offset and invoke official `col.sched.set_due_date`.
            target_buckets: Dict[int, List[int]] = {}
            for cid in cids_list:
                cid_int = int(cid)
                entry = snapshot.get(str(cid_int))
                orig_due = int(entry["due"]) if entry is not None else sched_today_int
                card_did = did_map.get(cid_int, 1)
                if card_did == 1 and has_active_easy_days and hasattr(col, "get_card"):
                    try:
                        c_obj = col.get_card(cid_int)
                        if c_obj is not None:
                            card_did = int(getattr(c_obj, "did", 1) or 1)
                    except Exception:
                        pass
                target_due = _resolve_target_due(cid_int, orig_due, card_did)
                target_days = max(1, target_due - sched_today_int)
                target_buckets.setdefault(target_days, []).append(cid_int)

            committed_cids: List[int] = []
            committed_snapshot: Dict[str, Dict[str, int]] = {}
            if hasattr(col, "sched") and hasattr(col.sched, "set_due_date"):
                try:
                    since_emit = 0
                    for target_days in sorted(target_buckets.keys()):
                        grp = target_buckets[target_days]
                        col.sched.set_due_date(grp, str(target_days))
                        committed_cids.extend(grp)
                        for c_ok in grp:
                            e_ok = snapshot.get(str(c_ok))
                            if e_ok is not None:
                                committed_snapshot[str(c_ok)] = e_ok
                        since_emit += len(grp)
                        if since_emit >= PROGRESS_YIELD_STEP or len(committed_cids) >= total_cards:
                            self._emit_progress("set_vacation", "shift_cards", len(committed_cids), total_cards)
                            since_emit = 0
                except Exception as exc:
                    raise _VacationShiftError(exc, committed_cids, committed_snapshot) from exc

                self._last_shift_easy_days_meta = (easy_days_applied, easy_days_adjusted)
                self._reset_native_mw_if_needed()
                return len(committed_cids), committed_cids, committed_snapshot

            return 0, [], {}
        except _VacationShiftError:
            raise
        except Exception as exc:
            raise _VacationShiftError(exc, [], {}) from exc

    @staticmethod
    def _snapshot_card_schedule(col, cids: List[int]) -> Dict[str, Dict[str, int]]:
        """Records due/interval/queue before rescheduling so a revert can be lossless."""
        snapshot: Dict[str, Dict[str, int]] = {}
        if not cids:
            return snapshot
        if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
            try:
                int_cids = [int(c) for c in cids]
                for start in range(0, len(int_cids), 500):
                    chunk = int_cids[start : start + 500]
                    placeholders = ",".join("?" for _ in chunk)
                    for r in col.db.all(
                        f"SELECT id, due, ivl, queue FROM cards WHERE id IN ({placeholders})",
                        *chunk,
                    ):
                        snapshot[str(int(r[0]))] = {
                            "due": int(r[1] or 0),
                            "ivl": int(r[2] or 0),
                            "queue": int(r[3] if r[3] is not None else 2),
                        }
                if snapshot:
                    return snapshot
            except Exception:
                snapshot = {}
        for cid in cids:
            try:
                card = col.get_card(int(cid))
                snapshot[str(cid)] = {
                    "due": int(card.due),
                    "ivl": int(getattr(card, "ivl", 0) or 0),
                    "queue": int(getattr(card, "queue", 2)),
                }
            except Exception:
                continue
        return snapshot

    @staticmethod
    def _restore_card_schedule_detailed(
        col,
        snapshot: Dict[str, Dict[str, int]],
        progress_cb: Optional[Callable[[int, int], None]] = None,
    ) -> Tuple[int, List[str], List[str]]:
        """Restores each card via batch `col.update_cards` (or `col.update_card`) with failure tracking.

        Returns `(restored_count, failed_cids, missing_cids)`.
        """
        if not snapshot:
            return 0, [], []
        if col is None or not hasattr(col, "get_card") or (
            not hasattr(col, "update_cards") and not hasattr(col, "update_card")
        ):
            return 0, list(snapshot.keys()), []

        total_cards = len(snapshot)

        def _report(done: int) -> None:
            if progress_cb is None:
                return
            try:
                progress_cb(done, total_cards)
            except Exception:
                pass

        _report(0)

        use_batch = hasattr(col, "update_cards")
        restored = 0
        failed_cids: List[str] = []
        missing_cids: List[str] = []
        batch: List[Any] = []
        batch_cids: List[str] = []

        def _flush_restore_batch() -> None:
            nonlocal restored
            if not batch:
                return
            try:
                col.update_cards(batch)
                restored += len(batch)
            except Exception:
                if hasattr(col, "update_card"):
                    for card_obj, cid_s in zip(batch, batch_cids):
                        try:
                            col.update_card(card_obj)
                            restored += 1
                        except Exception:
                            failed_cids.append(cid_s)
                else:
                    failed_cids.extend(batch_cids)
            finally:
                batch.clear()
                batch_cids.clear()

        for idx, (cid_str, sched) in enumerate(snapshot.items(), 1):
            try:
                card = col.get_card(int(cid_str))
            except Exception as exc:
                msg = str(exc).lower()
                if type(exc).__name__ == "NotFoundError" or "not found" in msg:
                    missing_cids.append(cid_str)
                else:
                    failed_cids.append(cid_str)
                if idx % PROGRESS_YIELD_STEP == 0:
                    _report(idx)
                continue
            if card is None:
                missing_cids.append(cid_str)
                if idx % PROGRESS_YIELD_STEP == 0:
                    _report(idx)
                continue

            # Cards currently inside a filtered deck (`odid != 0`) hold a temporary queue/due
            # owned by the filtered deck; leave them untouched rather than overwriting.
            if int(getattr(card, "odid", 0) or 0) != 0:
                missing_cids.append(cid_str)
                if idx % PROGRESS_YIELD_STEP == 0:
                    _report(idx)
                continue

            target_due = int(sched["due"])
            target_ivl = int(sched["ivl"])
            target_queue = int(sched["queue"])
            if (
                int(getattr(card, "due", target_due + 1)) == target_due
                and int(getattr(card, "ivl", target_ivl + 1)) == target_ivl
                and int(getattr(card, "queue", target_queue + 1)) == target_queue
            ):
                restored += 1
                if idx % PROGRESS_YIELD_STEP == 0:
                    _report(idx)
                continue

            card.due = target_due
            card.ivl = target_ivl
            card.queue = target_queue
            if use_batch:
                batch.append(card)
                batch_cids.append(cid_str)
                if len(batch) >= BATCH_UPDATE_CHUNK:
                    _flush_restore_batch()
                    _report(idx)
                elif idx % PROGRESS_YIELD_STEP == 0:
                    _report(idx)
            else:
                try:
                    col.update_card(card)
                    restored += 1
                except Exception:
                    failed_cids.append(cid_str)
                if idx % PROGRESS_YIELD_STEP == 0:
                    _report(idx)

        if use_batch:
            _flush_restore_batch()
        _report(total_cards)
        return restored, failed_cids, missing_cids

    @classmethod
    def _restore_card_schedule(cls, col, snapshot: Dict[str, Dict[str, int]]) -> int:
        """Restores each card via batch `col.update_cards` (or `col.update_card`) so mod/usn stay sync-safe."""
        restored, _, _ = cls._restore_card_schedule_detailed(col, snapshot)
        return restored

    def _freeze_new_card_limits(
        self, col, prior_saved_limits: Optional[Dict[str, Any]] = None
    ) -> Dict[str, int]:
        """Temporarily records and sets new card limits to 0 across deck presets.

        Isolates each preset so a single failing preset cannot abort freezing or lose snapshots,
        prefers `col.decks.update_config(conf)`, and preserves an un-restored positive limit from
        a prior vacation instead of overwriting it with 0.
        """
        saved_limits: Dict[str, int] = {}
        try:
            configs = list(col.decks.all_config()) if (hasattr(col, "decks") and hasattr(col.decks, "all_config")) else []
        except Exception as e:
            print(f"[VacationService] freeze deck configs read error: {e}")
            return saved_limits

        for conf in configs:
            if not isinstance(conf, dict) or conf.get("id") is None:
                continue
            conf_id = str(conf.get("id"))
            try:
                if not isinstance(conf.get("new"), dict):
                    conf["new"] = {}
                raw_per_day = conf["new"].get("perDay", 20)
                new_per_day = int(raw_per_day) if raw_per_day is not None else 20
                if new_per_day == 0 and isinstance(prior_saved_limits, dict) and conf_id in prior_saved_limits:
                    prior_val = _parse_saved_new_limit(prior_saved_limits.get(conf_id))
                    if prior_val is not None and prior_val > 0:
                        new_per_day = prior_val
                saved_limits[conf_id] = max(0, min(9999, new_per_day))
                conf["new"]["perDay"] = 0
                _persist_deck_config(col, conf)
            except Exception as e:
                print(f"[VacationService] freeze preset {conf_id} failed: {e}")
                continue
        return saved_limits

    def _restore_new_card_limits(
        self, col, saved_limits: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Restores previously frozen new card limits per preset and verifies read-back."""
        normalized: Dict[str, int] = {}
        if isinstance(saved_limits, dict):
            for k, v in saved_limits.items():
                parsed = _parse_saved_new_limit(v)
                if parsed is not None:
                    normalized[str(k)] = parsed

        restored = 0
        failed_presets: List[Dict[str, Any]] = []
        missing_preset_ids: List[str] = []

        if not normalized:
            return {
                "expectedCount": 0,
                "restoredCount": 0,
                "failedPresets": [],
                "missingPresetIds": [],
            }

        try:
            live_by_id = _read_deck_configs_by_id(col)
        except Exception as e:
            for conf_id, target in normalized.items():
                failed_presets.append({
                    "id": conf_id,
                    "name": f"#{conf_id}",
                    "target": target,
                    "actual": None,
                    "error": str(e),
                })
            return {
                "expectedCount": len(normalized),
                "restoredCount": 0,
                "failedPresets": failed_presets,
                "missingPresetIds": [],
            }

        if live_by_id is None:
            for conf_id, target in normalized.items():
                failed_presets.append({
                    "id": conf_id,
                    "name": f"#{conf_id}",
                    "target": target,
                    "actual": None,
                    "error": "col.decks.all_config unavailable",
                })
            return {
                "expectedCount": len(normalized),
                "restoredCount": 0,
                "failedPresets": failed_presets,
                "missingPresetIds": [],
            }

        for conf_id, original_limit in normalized.items():
            conf = live_by_id.get(conf_id)
            if conf is None:
                missing_preset_ids.append(conf_id)
                continue
            preset_name = str(conf.get("name") or f"#{conf_id}")
            try:
                if not isinstance(conf.get("new"), dict):
                    conf["new"] = {}
                conf["new"]["perDay"] = int(original_limit)
                _persist_deck_config(col, conf)
                actual_after = _read_single_deck_config_per_day(col, conf_id)
                if actual_after is not None and actual_after != int(original_limit):
                    failed_presets.append({
                        "id": conf_id,
                        "name": preset_name,
                        "target": int(original_limit),
                        "actual": actual_after,
                        "error": f"verification mismatch (expected {original_limit}, got {actual_after})",
                    })
                    continue
                restored += 1
            except Exception as e:
                print(f"[VacationService] restore preset {conf_id} ({preset_name}) failed: {e}")
                actual_after = _read_single_deck_config_per_day(col, conf_id)
                failed_presets.append({
                    "id": conf_id,
                    "name": preset_name,
                    "target": int(original_limit),
                    "actual": actual_after,
                    "error": str(e),
                })

        return {
            "expectedCount": len(normalized) - len(missing_preset_ids),
            "restoredCount": restored,
            "failedPresets": failed_presets,
            "missingPresetIds": missing_preset_ids,
        }

    def _freeze_deck_new_overrides(
        self, col, prior_saved_overrides: Optional[Dict[str, Any]] = None
    ) -> Dict[str, int]:
        """Temporarily freezes positive per-deck `newLimit` overrides to 0 so they cannot bypass Vacation Mode."""
        saved_overrides: Dict[str, int] = {}
        decks_mgr = getattr(col, "decks", None)
        if decks_mgr is None or not hasattr(decks_mgr, "all") or not hasattr(decks_mgr, "save"):
            return saved_overrides
        try:
            raw_decks = list(decks_mgr.all() or [])
        except Exception as e:
            print(f"[VacationService] freeze deck overrides read error: {e}")
            return saved_overrides

        for deck in raw_decks:
            if not isinstance(deck, dict) or deck.get("id") is None:
                continue
            if int(deck.get("dyn", 0) or 0) == 1:
                continue
            did_str = str(int(deck["id"]))
            cur_limit = _parse_saved_new_limit(deck.get("newLimit"))
            if cur_limit is None:
                continue
            orig_limit = cur_limit
            if (
                orig_limit == 0
                and isinstance(prior_saved_overrides, dict)
                and did_str in prior_saved_overrides
            ):
                prior_val = _parse_saved_new_limit(prior_saved_overrides.get(did_str))
                if prior_val is not None and prior_val > 0:
                    orig_limit = prior_val
            if orig_limit <= 0:
                continue
            try:
                saved_overrides[did_str] = orig_limit
                deck["newLimit"] = 0
                decks_mgr.save(deck)
            except Exception as e:
                print(f"[VacationService] freeze deck override {did_str} failed: {e}")
                continue
        return saved_overrides

    def _restore_deck_new_overrides(
        self, col, saved_overrides: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Restores previously frozen per-deck `newLimit` overrides and verifies read-back."""
        normalized: Dict[str, int] = {}
        if isinstance(saved_overrides, dict):
            for k, v in saved_overrides.items():
                parsed = _parse_saved_new_limit(v)
                if parsed is not None and parsed > 0:
                    normalized[str(k)] = parsed

        if not normalized:
            return {
                "expectedCount": 0,
                "restoredCount": 0,
                "failedPresets": [],
                "missingPresetIds": [],
            }

        decks_mgr = getattr(col, "decks", None)
        live_by_id = _read_normal_decks_by_id(col)
        restored = 0
        failed_items: List[Dict[str, Any]] = []
        missing_ids: List[str] = []

        if decks_mgr is None or not hasattr(decks_mgr, "save") or live_by_id is None:
            for did_str, target in normalized.items():
                failed_items.append({
                    "id": f"deck:{did_str}",
                    "name": f"#{did_str}",
                    "target": target,
                    "actual": None,
                    "error": "col.decks.save unavailable",
                })
            return {
                "expectedCount": len(normalized),
                "restoredCount": 0,
                "failedPresets": failed_items,
                "missingPresetIds": [],
            }

        for did_str, original_limit in normalized.items():
            deck = live_by_id.get(did_str)
            if deck is None:
                missing_ids.append(f"deck:{did_str}")
                continue
            deck_name = str(deck.get("name") or f"#{did_str}")
            try:
                deck["newLimit"] = int(original_limit)
                decks_mgr.save(deck)
                actual_after = _read_single_deck_new_limit(col, did_str)
                if actual_after is not None and actual_after != int(original_limit):
                    failed_items.append({
                        "id": f"deck:{did_str}",
                        "name": deck_name,
                        "target": int(original_limit),
                        "actual": actual_after,
                        "error": f"verification mismatch (expected {original_limit}, got {actual_after})",
                    })
                    continue
                restored += 1
            except Exception as e:
                print(f"[VacationService] restore deck override {did_str} ({deck_name}) failed: {e}")
                failed_items.append({
                    "id": f"deck:{did_str}",
                    "name": deck_name,
                    "target": int(original_limit),
                    "actual": _read_single_deck_new_limit(col, did_str),
                    "error": str(e),
                })

        return {
            "expectedCount": len(normalized) - len(missing_ids),
            "restoredCount": restored,
            "failedPresets": failed_items,
            "missingPresetIds": missing_ids,
        }

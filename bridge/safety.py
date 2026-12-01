# -*- coding: utf-8 -*-
"""
Anki Studio - Card Safety Guard (Round 2)

Application-level safety shell for destructive bulk operations. Anki's
collection lives in SQLite while the add-on's own state lives in JSON, so a
single SQLite transaction cannot make a bulk operation atomic. Instead we:

  1. capture a per-card field snapshot BEFORE any write,
  2. write a pending operation ticket to config (crash marker),
  3. open one native Anki undo entry and merge all writes into it,
  4. optionally ask Anki for a backup (throttled by the user's own interval),
  5. after the write, verify every captured field was restored/committed,
  6. mark the ticket done. On the next IPC call, any still-pending ticket is
     reconciled by restoring its snapshot.

All native Anki APIs are guarded with hasattr + try/except: an older Anki or a
test double must degrade gracefully instead of breaking the operation.
"""
from __future__ import annotations

import datetime
import hashlib
import json
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

TICKET_KEY = "safety_ticket"

# Scheduling/content fields that a reschedule must never change implicitly.
# mod/usn are intentionally excluded: Anki rewrites those on every write.
SCHEDULE_FIELDS = (
    "due", "ivl", "queue", "type", "did", "factor", "reps", "lapses",
    "odue", "odid", "data",
)

# Writable integer scheduling attributes exposed on Anki's Python `Card` object.
# In Anki 23.10+/26, SQLite `cards.data` is deserialized by the Rust backend into
# structured fields (`memory_state`, `desired_retention`, `decay`, `custom_data`)
# and is NOT exposed as `card.data`.
WRITABLE_SCHEDULE_FIELDS = (
    "due", "ivl", "queue", "type", "did", "factor", "reps", "lapses",
    "odue", "odid",
)


def _normalize_card_data_json(raw: Any) -> Tuple[bool, Any]:
    """Parses SQLite `cards.data` JSON for semantic comparison.

    Treats `None`, `""`, and `"{}"` as equivalent empty objects so Anki's Rust
    backend normalizing `""` <-> `"{}"` never triggers a false mismatch.
    """
    if raw is None:
        return True, {}
    text = str(raw).strip()
    if not text or text == "{}":
        return True, {}
    try:
        return True, json.loads(text)
    except Exception:
        return False, text


def _json_values_equivalent(expected: Any, actual: Any) -> bool:
    if isinstance(expected, bool) or isinstance(actual, bool):
        return expected is actual
    if isinstance(expected, (int, float)) and isinstance(actual, (int, float)):
        # Anki's protobuf/Rust FSRS memory_state stores stability/difficulty as f32.
        return abs(float(expected) - float(actual)) <= max(1e-4, 1e-4 * max(abs(float(expected)), abs(float(actual))))
    if isinstance(expected, dict) and isinstance(actual, dict):
        if set(expected.keys()) != set(actual.keys()):
            return False
        return all(_json_values_equivalent(expected[k], actual[k]) for k in expected)
    if isinstance(expected, list) and isinstance(actual, list):
        if len(expected) != len(actual):
            return False
        return all(_json_values_equivalent(a, b) for a, b in zip(expected, actual))
    return expected == actual


def _card_data_equivalent(expected: Any, actual: Any) -> bool:
    if expected == actual:
        return True
    exp_ok, exp_val = _normalize_card_data_json(expected)
    act_ok, act_val = _normalize_card_data_json(actual)
    if exp_ok and act_ok:
        return _json_values_equivalent(exp_val, act_val)
    return str(expected or "") == str(actual or "")


def capture_schedule(col: Any, cids: List[Any]) -> Dict[str, Dict[str, Any]]:
    snapshot: Dict[str, Dict[str, Any]] = {}
    if not cids:
        return snapshot
    if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
        try:
            int_cids = [int(c) for c in cids]
            cols_sql = ", ".join(SCHEDULE_FIELDS)
            for start in range(0, len(int_cids), 500):
                chunk = int_cids[start : start + 500]
                placeholders = ",".join("?" for _ in chunk)
                for row in col.db.all(
                    f"SELECT id, {cols_sql} FROM cards WHERE id IN ({placeholders})",
                    *chunk,
                ):
                    cid_str = str(int(row[0]))
                    snapshot[cid_str] = {
                        field: row[idx + 1] for idx, field in enumerate(SCHEDULE_FIELDS)
                    }
            if snapshot:
                return snapshot
        except Exception:
            snapshot = {}
    for cid in cids:
        try:
            card = col.get_card(int(cid))
            if card is None:
                continue
            snapshot[str(cid)] = {
                field: getattr(card, field, None) for field in SCHEDULE_FIELDS
            }
        except Exception:
            continue
    return snapshot


def restore_schedule(col: Any, snapshot: Dict[str, Dict[str, Any]]) -> Tuple[int, List[str]]:
    """Restore cards via batch col.update_cards (or col.update_card) so mod/usn stay sync-safe.

    Only mutates fields that actually differ from the snapshot and skips cards
    whose writable scheduling fields already match, avoiding unnecessary writes
    and backend validation errors on untouched cards.
    """
    restored = 0
    failed: List[str] = []
    use_batch = hasattr(col, "update_cards")
    batch_cards: List[Any] = []
    batch_cids: List[str] = []

    def _flush_batch() -> None:
        nonlocal restored
        if not batch_cards:
            return
        try:
            col.update_cards(batch_cards)
            restored += len(batch_cards)
        except Exception:
            for card_obj, cid_s in zip(batch_cards, batch_cids):
                try:
                    col.update_card(card_obj)
                    restored += 1
                except Exception as exc:
                    print(f"[safety] restore_schedule update_card failed cid={cid_s}: {type(exc).__name__}: {exc}")
                    failed.append(cid_s)
        finally:
            batch_cards.clear()
            batch_cids.clear()

    for cid_str, fields in (snapshot or {}).items():
        try:
            card = col.get_card(int(cid_str))
            if card is None:
                failed.append(cid_str)
                continue
            changed = False
            for field, value in fields.items():
                if value is None:
                    continue
                if field == "data" and not hasattr(card, "data"):
                    continue
                if hasattr(card, field) and getattr(card, field, None) != value:
                    setattr(card, field, value)
                    changed = True
            if not changed:
                restored += 1
                continue
            if use_batch:
                batch_cards.append(card)
                batch_cids.append(cid_str)
                if len(batch_cards) >= 2000:
                    _flush_batch()
            else:
                col.update_card(card)
                restored += 1
        except Exception as exc:
            print(f"[safety] restore_schedule failed cid={cid_str}: {type(exc).__name__}: {exc}")
            failed.append(cid_str)

    if use_batch:
        _flush_batch()
    return restored, failed


def verify_restoration(col: Any, snapshot: Dict[str, Dict[str, Any]]) -> List[str]:
    """Return card IDs whose captured fields no longer match. Empty = verified.

    Mirrors `capture_schedule`'s SQL fast path on real Anki/SQLite collections
    so `cards.data` is verified against the database column (with JSON-level
    equivalence for FSRS float/key normalization) instead of `getattr(card, 'data')`,
    which does not exist on Anki 23.10+/26 `anki.cards.Card`.
    """
    mismatches: List[str] = []
    if not snapshot:
        return mismatches

    if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
        try:
            cid_pairs: List[Tuple[str, int]] = []
            for cid_str in snapshot:
                try:
                    cid_pairs.append((cid_str, int(cid_str)))
                except (TypeError, ValueError):
                    mismatches.append(cid_str)
            cols_sql = ", ".join(SCHEDULE_FIELDS)
            live_rows: Dict[str, Dict[str, Any]] = {}
            int_cids = [cid_int for _, cid_int in cid_pairs]
            for start in range(0, len(int_cids), 500):
                chunk = int_cids[start : start + 500]
                placeholders = ",".join("?" for _ in chunk)
                for row in col.db.all(
                    f"SELECT id, {cols_sql} FROM cards WHERE id IN ({placeholders})",
                    *chunk,
                ):
                    live_rows[str(int(row[0]))] = {
                        field: row[idx + 1] for idx, field in enumerate(SCHEDULE_FIELDS)
                    }
            for cid_str, _ in cid_pairs:
                live = live_rows.get(cid_str)
                if live is None:
                    mismatches.append(cid_str)
                    continue
                fields = snapshot[cid_str]
                for field, expected in fields.items():
                    if expected is None:
                        continue
                    actual = live.get(field)
                    if field == "data":
                        if not _card_data_equivalent(expected, actual):
                            mismatches.append(cid_str)
                            break
                    elif actual != expected:
                        mismatches.append(cid_str)
                        break
            return mismatches
        except Exception:
            mismatches = []

    for cid_str, fields in (snapshot or {}).items():
        try:
            card = col.get_card(int(cid_str))
            if card is None:
                mismatches.append(cid_str)
                continue
            for field, expected in fields.items():
                if expected is None:
                    continue
                if field == "data":
                    if not hasattr(card, "data"):
                        continue
                    if not _card_data_equivalent(expected, getattr(card, "data", None)):
                        mismatches.append(cid_str)
                        break
                elif getattr(card, field, None) != expected:
                    mismatches.append(cid_str)
                    break
        except Exception:
            mismatches.append(cid_str)
    return mismatches


def checksum(snapshot: Dict[str, Any]) -> str:
    payload = json.dumps(snapshot, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


# -- Anki native safety APIs (all optional) ---------------------------------

def begin_undo_group(col: Any, name: str) -> Optional[int]:
    try:
        if col is not None and hasattr(col, "add_custom_undo_entry"):
            return int(col.add_custom_undo_entry(name))
    except Exception:
        pass
    return None


def end_undo_group(col: Any, target: Optional[int]) -> bool:
    if target is None:
        return False
    try:
        if col is not None and hasattr(col, "merge_undo_entries"):
            col.merge_undo_entries(target)
            return True
    except Exception:
        pass
    return False


def try_native_backup(mw: Any, col: Any) -> bool:
    """Throttled by Anki's own backup interval (force=False). Never fatal."""
    try:
        if col is None or not hasattr(col, "create_backup"):
            return False
        pm = getattr(mw, "pm", None)
        folder = None
        if pm is not None and hasattr(pm, "backupFolder"):
            folder = pm.backupFolder()
        if not folder:
            return False
        return bool(col.create_backup(
            backup_folder=folder, force=False, wait_for_completion=False
        ))
    except Exception:
        return False


def quick_integrity_check(col: Any) -> Tuple[bool, str]:
    """Read-only physical check. Unavailable/failed checks never block a write."""
    try:
        if col is None or not hasattr(col, "db"):
            return True, "unavailable"
        rows = col.db.all("PRAGMA quick_check")
        if rows and str(rows[0][0]).lower() == "ok":
            return True, "ok"
        return False, str(rows[0][0]) if rows else "unknown"
    except Exception:
        return True, "unavailable"


# -- Operation tickets -------------------------------------------------------

def begin_ticket(
    writer: Callable[[Dict[str, Any]], Any],
    name: str,
    receipt_id: str,
    snapshot: Dict[str, Dict[str, Any]],
) -> Dict[str, Any]:
    ticket = {
        "id": f"ticket_{int(time.time() * 1000)}",
        "name": name,
        "receiptId": receipt_id,
        "cardCount": len(snapshot),
        "checksum": checksum(snapshot),
        "startedAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "state": "pending",
    }
    writer({TICKET_KEY: ticket})
    return ticket


def finish_ticket(
    writer: Callable[[Dict[str, Any]], Any],
    ticket: Dict[str, Any],
    state: str,
) -> Dict[str, Any]:
    updated = dict(ticket)
    updated["state"] = state
    updated["finishedAt"] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    writer({TICKET_KEY: updated})
    return updated


def reconcile_pending_ticket(
    reader: Callable[[], Dict[str, Any]],
    writer: Callable[[Dict[str, Any]], Any],
    col: Any,
) -> Optional[Dict[str, Any]]:
    """Called before every IPC action. A pending ticket means the previous
    process died mid-operation; restore its snapshot to reach a consistent state.

    The snapshot is looked up by receipt id and checked against the checksum
    recorded in the ticket, so a stale or mismatched snapshot is never applied.
    """
    cfg = reader() or {}
    ticket = cfg.get(TICKET_KEY)
    if not isinstance(ticket, dict) or ticket.get("state") != "pending":
        return None

    receipt = None
    for item in (cfg.get("rescue_history") or []):
        if item.get("id") == ticket.get("receiptId"):
            receipt = item
            break
    snapshot = (receipt or {}).get("scheduleSnapshot") or {}

    result: Dict[str, Any] = {
        "ticketId": ticket.get("id"),
        "restored": 0,
        "failed": [],
        "mismatches": [],
        "state": "orphaned",
    }
    if snapshot and checksum(snapshot) == ticket.get("checksum"):
        restored, failed = restore_schedule(col, snapshot)
        mismatches = verify_restoration(col, snapshot)
        result.update({
            "restored": restored,
            "failed": failed,
            "mismatches": mismatches,
            "state": "recovered" if not failed and not mismatches else "partial",
        })
        # Anki 2.1.50+ / 26.x with Rust `_backend` saves automatically and deprecates `col.save()`
        if col is not None and hasattr(col, "save") and not hasattr(col, "_backend"):
            try:
                col.save()
            except Exception:
                pass

    finish_ticket(writer, ticket, result["state"])
    return result

# -*- coding: utf-8 -*-
"""
Anki Studio — Deck, Dashboard & Statistics Service
Provides deck lists (including hierarchical Parent::Child trees), mastery scores,
dynamic daily workload progress (`completed + dueReview + dueNew`), streak calculation,
365-day review heatmap (with per-day accuracy), 7-day weekly rhythm (with per-day minutes),
comprehensive Statistics, and Anki client environment detection.
"""

from __future__ import annotations

import datetime
import hashlib
import json
import math
import sys
from pathlib import Path
import time
from typing import Any, Callable, Dict, List, Optional, Tuple, Union

from .day_rollover import logical_today, read_day_timing, refresh_scheduler_if_needed
from .easy_days import summarize_collection_easy_days
from .media_utils import get_media_base_url, get_media_dir, get_media_http_base_url
from .profile_config import resolve_custom_avatar, resolve_profile_key
from .vacation_service import effective_frozen_dates, inspect_pending_limit_restore


SUPPORTED_LANG_CODES = (
    "zh-CN",
    "zh-TW",
    "en",
    "ja",
    "ko",
    "es",
    "fr",
    "de",
    "ru",
    "pt-BR",
    "it",
    "ar",
    "vi",
    "tr",
    "pl",
    "nl",
)

MAX_SHARED_PRESET_DECK_NAMES_PREVIEW = 12

ANKI_LANG_ALIAS_MAP: Dict[str, str] = {
    "zh-cn": "zh-CN",
    "zh_cn": "zh-CN",
    "zh-hans": "zh-CN",
    "zh": "zh-CN",
    "zh-tw": "zh-TW",
    "zh_tw": "zh-TW",
    "zh-hk": "zh-TW",
    "zh_hk": "zh-TW",
    "zh-hant": "zh-TW",
    "en": "en",
    "en-us": "en",
    "en_us": "en",
    "en-gb": "en",
    "en_gb": "en",
    "ja": "ja",
    "ja-jp": "ja",
    "ja_jp": "ja",
    "ko": "ko",
    "ko-kr": "ko",
    "ko_kr": "ko",
    "es": "es",
    "es-es": "es",
    "es_es": "es",
    "es-mx": "es",
    "es_mx": "es",
    "es-ar": "es",
    "es_ar": "es",
    "fr": "fr",
    "fr-fr": "fr",
    "fr_fr": "fr",
    "fr-ca": "fr",
    "fr_ca": "fr",
    "de": "de",
    "de-de": "de",
    "de_de": "de",
    "de-at": "de",
    "de_at": "de",
    "ru": "ru",
    "ru-ru": "ru",
    "ru_ru": "ru",
    "pt": "pt-BR",
    "pt-br": "pt-BR",
    "pt_br": "pt-BR",
    "pt-pt": "pt-BR",
    "pt_pt": "pt-BR",
    "it": "it",
    "it-it": "it",
    "it_it": "it",
    "ar": "ar",
    "ar-sa": "ar",
    "ar_sa": "ar",
    "vi": "vi",
    "vi-vn": "vi",
    "vi_vn": "vi",
    "tr": "tr",
    "tr-tr": "tr",
    "tr_tr": "tr",
    "pl": "pl",
    "pl-pl": "pl",
    "pl_pl": "pl",
    "nl": "nl",
    "nl-nl": "nl",
    "nl_nl": "nl",
}


def normalize_language_code(raw_code: Optional[str], default: str = "zh-CN") -> str:
    """Normalizes any Anki or browser locale string to one of our 16 canonical language codes."""
    if not raw_code:
        return default
    cleaned = str(raw_code).strip()
    if cleaned in SUPPORTED_LANG_CODES:
        return cleaned
    lower = cleaned.lower()
    if lower in ANKI_LANG_ALIAS_MAP:
        return ANKI_LANG_ALIAS_MAP[lower]
    prefix = lower.split("-")[0].split("_")[0]
    if prefix in ANKI_LANG_ALIAS_MAP:
        return ANKI_LANG_ALIAS_MAP[prefix]
    return default


def compute_backlog_alert(
    daily_counts,
    overdue_count: int,
    total_due: int,
    *,
    vacation_active: bool = False,
    cooldown_active: bool = False,
) -> Dict[str, Any]:
    """Relative backlog pressure based on the user's own recent review volume.

    "Large backlog" is not judged by an absolute card count: we compare the
    overdue queue with how many cards this user actually reviews on a busy day
    (75th percentile of active days over the last 56 days). Two regular days
    of backlog — or a today-queue twice that size — is when relief is useful.
    """
    counts = sorted(int(c or 0) for c in (daily_counts or []) if int(c or 0) > 0)
    active_days = len(counts)
    capacity = 0
    if active_days >= 5:
        # 75 分位（线性插值）：5/6/7 个活跃日都能得到稳定且不过激的日容量。
        pos = 0.75 * (active_days - 1)
        lo = int(pos)
        hi = min(active_days - 1, lo + 1)
        value = counts[lo] + (counts[hi] - counts[lo]) * (pos - lo)
        capacity = max(1, int(round(value)))
    capacity = max(1, int(capacity or 0))
    backlog_days = round(overdue_count / capacity, 2) if active_days >= 5 else 0.0
    load_ratio = round(total_due / capacity, 2) if active_days >= 5 else 0.0
    pressure = max(backlog_days, load_ratio)
    has_alert = bool(
        active_days >= 5
        and not vacation_active
        and not cooldown_active
        and (backlog_days >= 2.0 or load_ratio >= 2.0)
    )
    suggested_days = 7
    if active_days >= 5:
        suggested_days = max(5, min(14, int(round(pressure * 2))))
    return {
        "hasAvalanche": has_alert,
        "typicalDaily": capacity if active_days >= 5 else 0,
        "activeDays": active_days,
        "backlogDays": backlog_days,
        "loadRatio": load_ratio,
        "suggestedDays": suggested_days,
    }


class DeckService:
    """Service interacting with mw.col.decks, mw.col.sched, and revlog statistics."""

    def __init__(
        self,
        col_getter,
        mw_getter=None,
        config_getter: Optional[Callable[[], Dict[str, Any]]] = None,
        avatars_dir: Optional[Union[str, Path]] = None,
    ):
        self._get_col = col_getter
        self._get_mw = mw_getter or (lambda: None)
        self._get_config = config_getter or (lambda: {})
        self._avatars_dir = avatars_dir

    @property
    def col(self):
        return self._get_col()

    @property
    def mw(self):
        return self._get_mw()

    def _resolve_language(self, override_lang: Optional[str] = None) -> str:
        """Resolves effective UI language across Anki's 16 supported languages."""
        cfg = self._get_config()
        pref = str(override_lang or cfg.get("language", "auto") or "auto").strip()
        if pref and pref.lower() != "auto":
            return normalize_language_code(pref, default="en")

        try:
            import anki.lang
            anki_lang = getattr(anki.lang, "current_lang", "") or ""
            if anki_lang:
                return normalize_language_code(anki_lang, default="en")
            return "en"
        except Exception:
            return "zh-CN"

    def _resolve_profile_name(self, data: Dict[str, Any]) -> str:
        """Reads custom nickname from config or active Anki Profile name (`mw.pm.name`)."""
        cfg = self._get_config()
        custom = str(data.get("customNickname") or cfg.get("custom_nickname") or "").strip()
        if custom:
            return custom
        mw = self.mw
        if mw is not None:
            try:
                pm = getattr(mw, "pm", None)
                if pm and getattr(pm, "name", None):
                    return str(pm.name)
            except Exception:
                pass
        if data.get("userName"):
            return str(data["userName"])
        return ""

    def _resolve_platform_and_version(self) -> Dict[str, str]:
        """Detects current OS platform ('mac' | 'win' | 'linux') and real Anki version string."""
        plat = sys.platform
        if plat.startswith("darwin"):
            os_name = "macOS"
            os_code = "mac"
        elif plat.startswith("win"):
            os_name = "Windows"
            os_code = "win"
        else:
            os_name = "Linux"
            os_code = "linux"

        anki_ver = "26.9"
        try:
            import aqt
            if getattr(aqt, "appVersion", None):
                anki_ver = str(aqt.appVersion)
        except Exception:
            try:
                import anki
                if getattr(anki, "version", None):
                    anki_ver = str(anki.version)
            except Exception:
                pass

        return {
            "platform": os_code,
            "osName": os_name,
            "ankiVersion": anki_ver,
            "platformBadge": f"{os_name} · {anki_ver}",
            "studioVersion": self._studio_version(),
            "mediaBaseUrl": get_media_base_url(get_media_dir(self.col)),
            "mediaHttpBaseUrl": get_media_http_base_url(self.mw),
        }

    @staticmethod
    def _coerce_bool(val: Any, default: bool) -> bool:
        if val is None:
            return default
        if isinstance(val, bool):
            return val
        if isinstance(val, str):
            low = val.strip().lower()
            if low in ("true", "1", "yes", "on"):
                return True
            if low in ("false", "0", "no", "off", ""):
                return False
        return bool(val)

    @staticmethod
    def _normalize_theme_mode(value: Any, default: str = "auto") -> str:
        """Normalizes theme mode to 'auto' | 'light' | 'dark', migrating legacy 'oled' to 'dark'."""
        raw = str(value or default).strip().lower()
        if raw == "oled":
            return "dark"
        if raw in ("auto", "light", "dark"):
            return raw
        return default

    @classmethod
    def _resolve_show_illustrations(cls, cfg: Dict[str, Any]) -> bool:
        """Resolves illustration toggle: explicit bool wins; defaults to True across all accents (including indigo)."""
        if not isinstance(cfg, dict):
            return True
        if "show_illustrations" not in cfg or cfg.get("show_illustrations") is None:
            return True
        return cls._coerce_bool(cfg.get("show_illustrations"), True)

    @classmethod
    def _resolve_show_dashboard_tips(cls, cfg: Dict[str, Any]) -> bool:
        """Resolves permanent dashboard learning tips toggle, honoring legacy `dashboard_tips_dismissed`."""
        if not isinstance(cfg, dict):
            return True
        if "show_dashboard_tips" in cfg:
            return cls._coerce_bool(cfg.get("show_dashboard_tips"), True)
        if cls._coerce_bool(cfg.get("dashboard_tips_dismissed"), False):
            return False
        return True

    @classmethod
    def _resolve_compat_mode(cls, cfg: Dict[str, Any]) -> bool:
        """Resolves global sandbox compatibility mode (aligned with Studio Cards §5.5).

        Track A (Default Mode, ``False``) is the default for all new and upgraded users via a
        one-time ``render_mode_v2_migrated`` transition; once migrated (or explicitly toggled),
        the user's manual choice is permanently respected.
        """
        if not isinstance(cfg, dict):
            return False
        if not cls._coerce_bool(cfg.get("render_mode_v2_migrated"), False):
            return False
        raw_mode = str(cfg.get("card_render_mode") or "").strip().lower()
        if raw_mode == "minimal":
            return False
        if raw_mode == "native":
            return True
        if cls._coerce_bool(cfg.get("compat_mode"), False):
            return True
        return False

    @classmethod
    def _normalize_review_audio_prefs(cls, cfg: Dict[str, Any]) -> Tuple[bool, bool]:
        """Normalizes front and back audio auto-play preferences with safe defaults."""
        if not isinstance(cfg, dict):
            return False, True
        return (
            cls._coerce_bool(cfg.get("auto_play_front_audio"), False),
            cls._coerce_bool(cfg.get("auto_play_back_audio"), True),
        )

    @classmethod
    def _normalize_audio_volume_prefs(cls, cfg: Dict[str, Any]) -> Tuple[int, int]:
        """Normalizes card audio volume (0-100, default 100) and feedback sound volume (0-100, default 60)."""
        if not isinstance(cfg, dict):
            return 100, 60
        try:
            card_vol = int(round(float(cfg.get("card_audio_volume", 100))))
        except (TypeError, ValueError):
            card_vol = 100
        try:
            fb_vol = int(round(float(cfg.get("review_feedback_sound_volume", 60))))
        except (TypeError, ValueError):
            fb_vol = 60
        return max(0, min(100, card_vol)), max(0, min(100, fb_vol))

    @classmethod
    def _normalize_zen_audio_prefs(cls, cfg: Dict[str, Any]) -> Tuple[bool, float, float, str]:
        """Normalizes Zen Mode SFX and ambient soundscape preferences with safe defaults."""
        if not isinstance(cfg, dict):
            return True, 0.5, 0.5, "silent"
        sound_enabled = cls._coerce_bool(cfg.get("zen_sound_enabled"), True)
        try:
            sfx_vol = float(cfg.get("zen_sfx_volume", 0.5))
        except (TypeError, ValueError):
            sfx_vol = 0.5
        sfx_vol = round(max(0.0, min(1.0, sfx_vol)), 2)
        try:
            amb_vol = float(cfg.get("zen_ambience_volume", 0.5))
        except (TypeError, ValueError):
            amb_vol = 0.5
        amb_vol = round(max(0.0, min(1.0, amb_vol)), 2)
        raw_scene = str(cfg.get("zen_ambience") or "silent").strip().lower()
        scene = raw_scene if raw_scene in ("silent", "rain", "wind", "warmth") else "silent"
        return sound_enabled, sfx_vol, amb_vol, scene

    @classmethod
    def _normalize_mcq_prefs(cls, cfg: Dict[str, Any]) -> Tuple[bool, bool]:
        """Normalizes MCQ option shuffle (default ON) and review feedback sound (default OFF)."""
        if not isinstance(cfg, dict):
            return True, False
        shuffle_opts = cls._coerce_bool(cfg.get("mcq_shuffle_options"), True)
        feedback_sound = cls._coerce_bool(cfg.get("review_feedback_sound"), False)
        return shuffle_opts, feedback_sound

    @staticmethod
    def _normalize_review_display_prefs(cfg: Dict[str, Any]) -> Tuple[str, int]:
        """Normalizes and clamps review stage width and content scale preferences."""
        raw_stage_width = str(cfg.get("review_stage_width") or "auto").strip()
        review_stage_width = (
            raw_stage_width if raw_stage_width in ("standard", "auto", "wide", "full") else "auto"
        )
        try:
            raw_scale = int(cfg.get("review_content_scale", 100))
        except (TypeError, ValueError):
            raw_scale = 100
        review_content_scale = raw_scale if raw_scale in (70, 80, 90, 100, 115, 130, 150) else 100
        return review_stage_width, review_content_scale

    TYPOGRAPHY_COL_CONFIG_KEY = "studio_typography_prefs_v1"
    VALID_FONT_FAMILIES = ("default", "sans", "serif", "mono")
    VALID_LINE_HEIGHTS = ("compact", "normal", "relaxed")
    VALID_TEXT_ALIGNS = ("auto", "left", "center")
    VALID_CARD_PAPER_STYLES = ("note", "cotton", "grid", "clean")

    @classmethod
    def _normalize_card_paper_style(cls, cfg: Any) -> str:
        """Normalizes review card paper surface style (default 'note')."""
        cfg_dict = cfg if isinstance(cfg, dict) else {}
        raw = str(cfg_dict.get("review_card_paper_style") or "note").strip().lower()
        return raw if raw in cls.VALID_CARD_PAPER_STYLES else "note"

    @classmethod
    def _normalize_review_typography_prefs(
        cls, cfg: Dict[str, Any], col: Any = None
    ) -> Tuple[str, str, str]:
        """Normalizes typography preferences and merges newer cross-device col.config values."""
        cfg_dict = cfg if isinstance(cfg, dict) else {}
        raw_ff = str(cfg_dict.get("review_font_family") or "default").strip().lower()
        raw_lh = str(cfg_dict.get("review_line_height") or "normal").strip().lower()
        raw_ta = str(cfg_dict.get("review_text_align") or "auto").strip().lower()
        ff = raw_ff if raw_ff in cls.VALID_FONT_FAMILIES else "default"
        lh = raw_lh if raw_lh in cls.VALID_LINE_HEIGHTS else "normal"
        ta = raw_ta if raw_ta in cls.VALID_TEXT_ALIGNS else "auto"
        try:
            local_ts = int(cfg_dict.get("review_typography_updated_at") or 0)
        except (TypeError, ValueError):
            local_ts = 0

        if col is not None and hasattr(col, "get_config"):
            try:
                synced = col.get_config(cls.TYPOGRAPHY_COL_CONFIG_KEY, None)
                if isinstance(synced, dict):
                    try:
                        remote_ts = int(synced.get("updatedAt") or 0)
                    except (TypeError, ValueError):
                        remote_ts = 0
                    if remote_ts >= local_ts:
                        r_ff = str(synced.get("fontFamily") or "").strip().lower()
                        r_lh = str(synced.get("lineHeight") or "").strip().lower()
                        r_ta = str(synced.get("textAlign") or "").strip().lower()
                        if r_ff in cls.VALID_FONT_FAMILIES:
                            ff = r_ff
                        if r_lh in cls.VALID_LINE_HEIGHTS:
                            lh = r_lh
                        if r_ta in cls.VALID_TEXT_ALIGNS:
                            ta = r_ta
            except Exception:
                pass
        return ff, lh, ta

    @classmethod
    def write_typography_to_col_config(
        cls,
        col: Any,
        font_family: str,
        line_height: str,
        text_align: str,
        updated_at_ms: int,
    ) -> None:
        """Persists cross-device typography preferences to col.config via official Anki API."""
        if col is None or not hasattr(col, "set_config"):
            return
        try:
            col.set_config(
                cls.TYPOGRAPHY_COL_CONFIG_KEY,
                {
                    "fontFamily": font_family if font_family in cls.VALID_FONT_FAMILIES else "default",
                    "lineHeight": line_height if line_height in cls.VALID_LINE_HEIGHTS else "normal",
                    "textAlign": text_align if text_align in cls.VALID_TEXT_ALIGNS else "auto",
                    "updatedAt": int(updated_at_ms),
                },
            )
        except Exception:
            pass

    @staticmethod
    def _normalize_review_dock_position(cfg: Dict[str, Any]) -> str:
        """Normalizes reviewer dock position preference to 'bottom' or 'side'."""
        raw = str(cfg.get("review_dock_position") or "bottom").strip().lower()
        return "side" if raw == "side" else "bottom"

    @classmethod
    def _resolve_review_swipe_gestures(
        cls, cfg: Dict[str, Any], platform: Optional[str] = None
    ) -> bool:
        """Resolves trackpad swipe toggle.

        - Missing / empty / explicit bool: defaults OFF across all platforms
          (fresh installs ship ``"review_swipe_gestures": false`` in ``config.default.json``).
        - Legacy ``"auto"`` (persisted in ``meta.json`` from pre-1.10 upgrades): preserves
          historical platform behavior (``True`` on macOS, ``False`` on Windows/Linux)
          so existing macOS users who rely on swipe gestures are not disrupted on upgrade.
        """
        plat = (platform if platform is not None else sys.platform).lower()
        if not isinstance(cfg, dict):
            return False
        raw = cfg.get("review_swipe_gestures")
        if raw is None:
            return False
        if isinstance(raw, str):
            cleaned = raw.strip().lower()
            if cleaned == "":
                return False
            if cleaned == "auto":
                return plat == "darwin"
        return cls._coerce_bool(raw, False)

    @staticmethod
    def _normalize_review_swipe_action(raw: Any, default: str = "again") -> str:
        """Normalizes custom swipe rating action to 'again' | 'hard' | 'good' | 'easy'."""
        fallback = default if default in ("again", "hard", "good", "easy") else "again"
        if isinstance(raw, int) and not isinstance(raw, bool):
            int_map = {1: "again", 2: "hard", 3: "good", 4: "easy"}
            return int_map.get(raw, fallback)
        text = str(raw or "").strip().lower()
        if text in ("again", "hard", "good", "easy"):
            return text
        if text in ("1", "2", "3", "4"):
            return {"1": "again", "2": "hard", "3": "good", "4": "easy"}[text]
        return fallback

    @classmethod
    def _normalize_review_swipe_actions(cls, cfg: Dict[str, Any]) -> Tuple[str, str]:
        """Returns normalized `(left_action, right_action)` tuple."""
        left = cls._normalize_review_swipe_action(cfg.get("review_swipe_left_action"), "again")
        right = cls._normalize_review_swipe_action(cfg.get("review_swipe_right_action"), "good")
        return left, right

    @staticmethod
    def _normalize_whats_new_id(cfg: Dict[str, Any]) -> str:
        """Normalizes global What's New acknowledgment ID."""
        if not isinstance(cfg, dict):
            return ""
        return str(cfg.get("last_seen_whats_new_id") or "").strip()[:64]

    @staticmethod
    def _normalize_onboarding_id(cfg: Dict[str, Any]) -> str:
        """Normalizes global First-Launch Onboarding state ID."""
        if not isinstance(cfg, dict):
            return ""
        return str(cfg.get("onboarding_completed_id") or "").strip()[:64]

    @classmethod
    def _resolve_study_goal_hint_seen(cls, cfg: Dict[str, Any]) -> bool:
        """Resolves per-profile one-time study countdown discovery hint state.

        Automatically resolves to True when the profile already has any study goals
        (including archived ones) so users who already know the feature are never nudged.
        """
        if not isinstance(cfg, dict):
            return False
        if cls._coerce_bool(cfg.get("study_goal_hint_seen"), False):
            return True
        return bool(cls.normalize_study_goals(cfg.get("study_goals")))

    @classmethod
    def _has_existing_studio_footprint(cls, cfg: Dict[str, Any]) -> bool:
        """Returns True if the raw config carries trace of prior Anki Studio usage."""
        if not isinstance(cfg, dict):
            return False
        if str(cfg.get("analytics_install_id") or "").strip():
            return True
        if str(cfg.get("last_seen_whats_new_id") or "").strip():
            return True
        marks = cfg.get("analytics_marks")
        if isinstance(marks, dict) and len(marks) > 0:
            return True
        sp = cfg.get("support_prompt")
        if isinstance(sp, dict) and (
            int(sp.get("prompt_count") or 0) > 0
            or int(sp.get("active_days") or 0) > 0
            or int(sp.get("core_action_count") or 0) > 0
            or str(sp.get("status") or "idle").strip().lower() != "idle"
        ):
            return True
        ps = cfg.get("profile_states")
        if isinstance(ps, dict) and len(ps) > 0:
            return True
        avatar = cfg.get("custom_avatar")
        if isinstance(avatar, dict) and str(avatar.get("kind") or "").strip().lower() in ("preset", "image"):
            return True
        for key in (
            "custom_nickname",
            "study_goals",
            "deck_order_ids",
            "collapsed_deck_ids",
            "vacation_history",
            "last_rescue_receipt",
            "last_sync_checked_map",
        ):
            if cfg.get(key):
                return True
        return False

    @staticmethod
    def _normalize_support_prompt(cfg: Dict[str, Any]) -> Dict[str, Any]:
        """Normalizes global AnkiWeb support prompt state with legacy migration."""
        valid_statuses = (
            "idle",
            "snoozed",
            "opened_unconfirmed",
            "feedback",
            "liked",
            "opted_out",
            "exhausted",
        )
        raw_obj = (cfg or {}).get("support_prompt")
        if isinstance(raw_obj, dict):
            raw_status = str(raw_obj.get("status") or "idle").strip().lower()
            status = raw_status if raw_status in valid_statuses else "idle"
            try:
                raw_count = int(
                    raw_obj.get("promptCount")
                    if raw_obj.get("promptCount") is not None
                    else raw_obj.get("prompt_count", 0)
                )
            except (TypeError, ValueError):
                raw_count = 0
            prompt_count = max(0, min(3, raw_count))
            try:
                raw_ts = int(
                    raw_obj.get("lastPromptedAt")
                    if raw_obj.get("lastPromptedAt") is not None
                    else raw_obj.get("last_prompted_at", 0)
                )
            except (TypeError, ValueError):
                raw_ts = 0
            last_prompted_at = max(0, raw_ts)
            raw_ver = (
                raw_obj.get("lastVersion")
                if raw_obj.get("lastVersion") is not None
                else raw_obj.get("last_version", "")
            )
            last_version = str(raw_ver or "").strip()[:32]
            try:
                raw_active_days = int(
                    raw_obj.get("activeDays")
                    if raw_obj.get("activeDays") is not None
                    else raw_obj.get("active_days", 0)
                )
            except (TypeError, ValueError):
                raw_active_days = 0
            active_days = max(0, min(36500, raw_active_days))
            raw_last_active = (
                raw_obj.get("lastActiveDate")
                if raw_obj.get("lastActiveDate") is not None
                else raw_obj.get("last_active_date", "")
            )
            last_active_candidate = str(raw_last_active or "").strip()
            last_active_date = (
                last_active_candidate
                if (
                    len(last_active_candidate) == 10
                    and last_active_candidate[4] == "-"
                    and last_active_candidate[7] == "-"
                    and last_active_candidate[:4].isdigit()
                    and last_active_candidate[5:7].isdigit()
                    and last_active_candidate[8:10].isdigit()
                )
                else ""
            )
            try:
                raw_core_actions = int(
                    raw_obj.get("coreActionCount")
                    if raw_obj.get("coreActionCount") is not None
                    else raw_obj.get("core_action_count", 0)
                )
            except (TypeError, ValueError):
                raw_core_actions = 0
            core_action_count = max(0, min(1_000_000, raw_core_actions))
            normalized: Dict[str, Any] = {
                "status": status,
                "promptCount": prompt_count,
                "lastPromptedAt": last_prompted_at,
                "lastVersion": last_version,
            }
            if active_days > 0:
                normalized["activeDays"] = active_days
            if last_active_date:
                normalized["lastActiveDate"] = last_active_date
            if core_action_count > 0:
                normalized["coreActionCount"] = core_action_count
            return normalized

        legacy = str((cfg or {}).get("support_prompt_status") or "idle").strip().lower()
        legacy_map = {
            "liked": ("liked", 1),
            "feedback": ("feedback", 1),
            "dismissed": ("snoozed", 1),
        }
        mapped_status, mapped_count = legacy_map.get(legacy, ("idle", 0))
        return {
            "status": mapped_status,
            "promptCount": mapped_count,
            "lastPromptedAt": 0,
            "lastVersion": "",
        }

    @staticmethod
    def _studio_version() -> str:
        """Reads the add-on version from manifest.json (single source of truth)."""
        try:
            manifest_path = Path(__file__).resolve().parent.parent / "manifest.json"
            data = json.loads(manifest_path.read_text(encoding="utf-8"))
            return str(data.get("human_version") or data.get("version") or "").strip()
        except Exception:
            return ""

    @staticmethod
    def resolve_profile_sync_key(mw: Any = None) -> str:
        """Stable profile identifier for per-profile sync verification timestamps."""
        try:
            pm = getattr(mw, "pm", None) if mw is not None else None
            name = getattr(pm, "name", None) if pm is not None else None
            if isinstance(name, str) and name.strip():
                return name.strip()
        except Exception:
            pass
        return "default"

    @classmethod
    def _get_last_sync_timestamp(cls, col) -> int:
        """
        Reads genuine AnkiWeb cloud sync timestamp directly from Anki's database (`col.ls`).
        Returns milliseconds since epoch, or 0 if never synced / no account configured.
        """
        if col is None:
            return 0
        try:
            ls_val = None
            if hasattr(col, "ls"):
                ls_val = getattr(col, "ls")
            elif hasattr(col, "db") and hasattr(col.db, "first"):
                row = col.db.first("SELECT ls FROM col")
                if row and row[0] is not None:
                    ls_val = row[0]
            elif hasattr(col, "db") and hasattr(col.db, "scalar"):
                ls_val = col.db.scalar("SELECT ls FROM col")

            if ls_val is None:
                return 0

            ls_int = int(ls_val)
            if ls_int <= 0:
                return 0
            if ls_int < 100_000_000_000:
                ls_int *= 1000
            return ls_int
        except Exception:
            return 0

    @classmethod
    def _compute_upcoming_review_peak(
        cls,
        col: Any,
        today_sched: Optional[int],
        today_start_sec: int,
        logical_date_iso: str = "",
        vacation_active: bool = False,
    ) -> Optional[Dict[str, Any]]:
        """Lightweight 7-day forward spike detector matching StatsView's detectUpcomingForecastPeak."""
        if col is None or vacation_active or today_sched is None:
            return None
        try:
            due_rows = col.db.all(
                "SELECT (due - ?) as day_offset, count(*) "
                "FROM cards WHERE queue in (2, 3) AND due >= ? AND due < ? "
                "GROUP BY day_offset ORDER BY day_offset ASC",
                int(today_sched),
                int(today_sched) + 1,
                int(today_sched) + 8,
            )
            due_map = {
                int(r[0]): int(r[1] or 0)
                for r in due_rows
                if r and r[0] is not None
            }
            counts = [due_map.get(d, 0) for d in range(1, 8)]
            peak_day_offset = 1
            peak_count = counts[0]
            for idx, cnt in enumerate(counts, start=1):
                if cnt > peak_count:
                    peak_count = cnt
                    peak_day_offset = idx

            dl_row = col.db.first(
                "SELECT coalesce(sum(case when ivl >= 1 then 1.0 / ivl else 1.0 end), 0) "
                "FROM cards WHERE queue = 2"
            )
            daily_load = float(dl_row[0] or 0.0) if dl_row else 0.0

            avg_7d = sum(counts) / 7.0
            baseline = max(avg_7d, daily_load, 15.0)
            is_spike = peak_count >= 40 and peak_count >= baseline * 1.6
            if not is_spike:
                return None

            base_date: Optional[datetime.date] = None
            raw_iso = str(logical_date_iso or "").strip()
            if raw_iso:
                try:
                    base_date = datetime.date.fromisoformat(raw_iso)
                except Exception:
                    base_date = None
            if base_date is None:
                base_date = datetime.date.fromtimestamp(today_start_sec)

            return {
                "dayOffset": int(peak_day_offset),
                "targetDate": (base_date + datetime.timedelta(days=peak_day_offset)).isoformat(),
                "count": int(peak_count),
                "avg7d": round(avg_7d, 1),
                "dailyLoad": round(daily_load, 1),
            }
        except Exception:
            return None

    def get_dashboard(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Returns comprehensive dashboard state for Page 1 (Dashboard) & Stats."""
        data = data or {}
        lang = self._resolve_language(data.get("language"))
        profile_name = self._resolve_profile_name(data)
        env_info = self._resolve_platform_and_version()
        cfg = self._get_config()

        col = self.col
        if col is None:
            return self._empty_dashboard(lang, profile_name, env_info, cfg, avatars_dir=self._avatars_dir)

        try:
            refresh_scheduler_if_needed(col)
            now = datetime.datetime.now()
            day_boundary = read_day_timing(col)
            cutoff = day_boundary["dayCutoff"] if day_boundary.get("available") else getattr(col.sched, "day_cutoff", int(time.time()) + 86400)
            today_start_sec = cutoff - 86400
            today_start_ms = today_start_sec * 1000

            # Exclude manual reschedule / due-date shift entries (type = 4, ease = 0) written by set_due_date
            row = col.db.first(
                "SELECT count(*), coalesce(sum(time), 0), coalesce(sum(case when ease > 1 then 1 else 0 end), 0) "
                "FROM revlog WHERE id >= ? AND type < 4 AND ease > 0",
                today_start_ms,
            )
            completed_today = int(row[0] or 0) if row else 0
            correct_today = int(row[2] or 0) if row else 0

            recent_speed_row = col.db.first(
                "SELECT avg(time) FROM (SELECT time FROM revlog WHERE type < 4 AND ease > 0 AND time > 0 AND time < 60000 ORDER BY id DESC LIMIT 200)"
            )
            avg_sec_per_card = (
                round((recent_speed_row[0] / 1000.0), 1)
                if (recent_speed_row and recent_speed_row[0])
                else 0.0
            )

            decks_list = self._build_decks_list(col)
            total_due_review = sum(d["dueReview"] for d in decks_list if not d.get("isChild"))
            total_due_new = sum(d["dueNew"] for d in decks_list if not d.get("isChild"))
            total_pending = total_due_review + total_due_new

            total_today_workload = completed_today + total_pending
            remaining_for_goal = total_pending
            effective_speed = avg_sec_per_card if avg_sec_per_card > 0 else 6.0
            estimated_minutes = (
                max(1, round((total_pending * effective_speed) / 60.0))
                if total_pending > 0
                else 0
            )

            heatmap_data = self._build_heatmap_and_streak(col, cutoff, lang)
            weekly_rhythm = self._build_weekly_rhythm(col, cutoff, avg_sec_per_card, lang)
            include_stats = bool(data.get("includeStats", False))
            advanced_stats = (
                self.get_statistics({"language": lang})
                if include_stats
                else self._empty_advanced_stats(lang)
            )

            # Vacation & Backlog state resolution
            vacation_cfg = cfg.get("vacation_state", {})
            is_vacation_active = bool(vacation_cfg.get("active", False))
            vacation_remaining_days = 0
            if is_vacation_active and vacation_cfg.get("end_date"):
                try:
                    v_end = datetime.date.fromisoformat(vacation_cfg["end_date"])
                    v_delta = (v_end - logical_today(col)).days
                    if v_delta < 0:
                        is_vacation_active = False
                        vacation_remaining_days = 0
                    else:
                        vacation_remaining_days = max(1, v_delta + 1)
                except Exception:
                    vacation_remaining_days = int(vacation_cfg.get("days", 0))

            study_goals_snapshot = self.build_study_goals_snapshot(
                col=col,
                cfg=cfg,
                decks_list=decks_list,
                day_boundary=day_boundary,
                is_vacation_active=is_vacation_active,
                vacation_start=str(vacation_cfg.get("start_date") or ""),
                vacation_end=str(vacation_cfg.get("end_date") or ""),
            )

            overdue_count = getattr(self, "_last_overdue_count", None)
            if overdue_count is None:
                try:
                    today_sched = getattr(col.sched, "today", None)
                    if today_sched is not None and hasattr(col, "db"):
                        ov_row = col.db.first(
                            "SELECT count(*) FROM cards WHERE queue = 2 AND due < ?",
                            int(today_sched),
                        )
                        overdue_count = int(ov_row[0] or 0) if ov_row else 0
                    else:
                        overdue_cids = col.find_cards("is:due is:review prop:due<0") if hasattr(col, "find_cards") else []
                        overdue_count = len(overdue_cids)
                except Exception:
                    overdue_count = total_due_review

            try:
                heat_cells = (heatmap_data.get("heatmap") or {}).get("cells") or []
                recent_daily_counts = [int(c.get("count") or 0) for c in heat_cells[-56:]]
            except Exception:
                recent_daily_counts = []
            cooldown_active = False
            try:
                receipt = cfg.get("last_rescue_receipt") or {}
                receipt_ts = str(receipt.get("timestamp") or "").strip()
                if receipt_ts:
                    rescued_at = datetime.datetime.strptime(receipt_ts[:16], "%Y-%m-%d %H:%M")
                    cooldown_active = (datetime.datetime.now() - rescued_at).days < 7
            except Exception:
                cooldown_active = False
            raw_today_sched = getattr(col.sched, "today", None)
            today_sched_int = int(raw_today_sched) if raw_today_sched is not None else None
            upcoming_peak = self._compute_upcoming_review_peak(
                col=col,
                today_sched=today_sched_int,
                today_start_sec=today_start_sec,
                logical_date_iso=str(day_boundary.get("logicalDate") or ""),
                vacation_active=is_vacation_active,
            )

            backlog_alert = compute_backlog_alert(
                recent_daily_counts,
                overdue_count,
                total_due_review + total_due_new,
                vacation_active=is_vacation_active,
                cooldown_active=cooldown_active,
            )
            has_avalanche = bool(backlog_alert.get("hasAvalanche"))

            ls_ts = self._get_last_sync_timestamp(col)
            last_sync_ts = ls_ts
            if ls_ts > 0:
                checked_map = cfg.get("last_sync_checked_map")
                if isinstance(checked_map, dict):
                    profile_key = self.resolve_profile_sync_key(self.mw)
                    try:
                        checked_ts = int(checked_map.get(profile_key, 0) or 0)
                        if 0 < checked_ts < 100_000_000_000:
                            checked_ts *= 1000
                        if checked_ts > last_sync_ts:
                            last_sync_ts = checked_ts
                    except Exception:
                        pass
            review_stage_width, review_content_scale = self._normalize_review_display_prefs(cfg)
            review_font_family, review_line_height, review_text_align = (
                self._normalize_review_typography_prefs(cfg, col=col)
            )
            review_dock_position = self._normalize_review_dock_position(cfg)
            auto_play_front_audio, auto_play_back_audio = self._normalize_review_audio_prefs(cfg)
            zen_sound_enabled, zen_sfx_volume, zen_ambience_volume, zen_ambience = (
                self._normalize_zen_audio_prefs(cfg)
            )
            current_deck_id: Optional[str] = None
            try:
                if hasattr(col, "decks") and hasattr(col.decks, "current"):
                    curr_deck = col.decks.current()
                    if isinstance(curr_deck, dict) and curr_deck.get("id") is not None:
                        current_deck_id = str(curr_deck["id"])
            except Exception:
                current_deck_id = None

            return {
                "userName": profile_name,
                "profileName": resolve_profile_key(self.mw) or "",
                "greeting": self._get_greeting(now.hour, lang),
                "dateDisplay": self._format_date_display(now, lang),
                "synced": last_sync_ts > 0,
                "syncedAt": last_sync_ts,
                "language": lang,
                "envInfo": env_info,
                "preferences": {
                    "theme": self._normalize_theme_mode(cfg.get("theme")),
                    "accentColor": cfg.get("accent_color", "indigo"),
                    "language": cfg.get("language", "auto"),
                    "customNickname": cfg.get("custom_nickname", ""),
                    "customAvatar": resolve_custom_avatar(cfg, avatars_dir=self._avatars_dir),
                    "collapsedDeckIds": cfg.get("collapsed_deck_ids", []),
                    "deckOrderIds": cfg.get("deck_order_ids", []),
                    "sidebarCollapsed": self._coerce_bool(cfg.get("sidebar_collapsed"), False),
                    "compatMode": self._resolve_compat_mode(cfg),
                    "sandboxNoteTypeIds": [str(x) for x in (cfg.get("sandbox_notetype_ids") or [])],
                    "showShortcutHints": bool(cfg.get("show_shortcut_hints", False)),
                    "showIllustrations": self._resolve_show_illustrations(cfg),
                    "continuousCardCreation": bool(cfg.get("continuous_card_creation", False)),
                    "showDashboardTips": self._resolve_show_dashboard_tips(cfg),
                    "tipsHiddenOn": str(cfg.get("dashboard_tips_hidden_on") or "").strip(),
                    "analyticsEnabled": bool(cfg.get("analytics_enabled", True)),
                    "answerButtonMode": str(cfg.get("answer_button_mode") or "binary"),
                    "autoPlayFrontAudio": auto_play_front_audio,
                    "autoPlayBackAudio": auto_play_back_audio,
                    "cardAudioVolume": self._normalize_audio_volume_prefs(cfg)[0],
                    "reviewStageWidth": review_stage_width,
                    "reviewContentScale": review_content_scale,
                    "reviewFontFamily": review_font_family,
                    "reviewLineHeight": review_line_height,
                    "reviewTextAlign": review_text_align,
                    "cardPaperStyle": self._normalize_card_paper_style(cfg),
                    "reviewDockPosition": review_dock_position,
                    "reviewSwipeGestures": self._resolve_review_swipe_gestures(cfg),
                    "reviewSwipeLeftAction": self._normalize_review_swipe_actions(cfg)[0],
                    "reviewSwipeRightAction": self._normalize_review_swipe_actions(cfg)[1],
                    "mcqShuffleOptions": self._normalize_mcq_prefs(cfg)[0],
                    "reviewFeedbackSound": self._normalize_mcq_prefs(cfg)[1],
                    "reviewFeedbackSoundVolume": self._normalize_audio_volume_prefs(cfg)[1],
                    "showReviewRatingToast": self._coerce_bool(
                        cfg.get("show_review_rating_toast", True), True
                    ),
                    "showReviewMilestones": self._coerce_bool(
                        cfg.get("show_review_milestones", True), True
                    ),
                    "zenSoundEnabled": zen_sound_enabled,
                    "zenSfxVolume": zen_sfx_volume,
                    "zenAmbienceVolume": zen_ambience_volume,
                    "zenAmbience": zen_ambience,
                    "supportPrompt": self._normalize_support_prompt(cfg),
                    "lastSeenWhatsNewId": self._normalize_whats_new_id(cfg),
                    "onboardingCompletedId": self._normalize_onboarding_id(cfg),
                    "quickGuideSeen": self._coerce_bool(cfg.get("quick_guide_seen", False), False),
                    "studyGoalHintSeen": self._resolve_study_goal_hint_seen(cfg),
                    "debugMode": bool(cfg.get("debug_mode", False)),
                },
                "vacation": {
                    "isActive": is_vacation_active,
                    "startDate": vacation_cfg.get("start_date", ""),
                    "endDate": vacation_cfg.get("end_date", ""),
                    "days": int(vacation_cfg.get("days", 0)),
                    "remainingDays": vacation_remaining_days,
                    "reason": vacation_cfg.get("reason", "休整与备考"),
                    "freezeNewCards": bool(vacation_cfg.get("freeze_new_cards", True)),
                    "frozenDates": effective_frozen_dates(cfg),
                    "shiftedCardCount": int(vacation_cfg.get("shifted_card_count", 0)),
                    "createdAt": vacation_cfg.get("created_at", ""),
                    "pendingLimitRestore": inspect_pending_limit_restore(col, vacation_cfg),
                },
                "backlog": {
                    "totalDue": total_due_review + total_due_new,
                    "overdueCount": overdue_count,
                    "hasAvalanche": has_avalanche,
                    "typicalDaily": int(backlog_alert.get("typicalDaily") or 0),
                    "backlogDays": float(backlog_alert.get("backlogDays") or 0),
                    "loadRatio": float(backlog_alert.get("loadRatio") or 0),
                    "suggestedDays": int(backlog_alert.get("suggestedDays") or 7),
                },
                "easyDays": summarize_collection_easy_days(col),
                "upcomingPeak": upcoming_peak,
                "todayStats": {
                    "completed": completed_today,
                    "totalTodayWorkload": total_today_workload,
                    "dailyGoal": total_today_workload,
                    "remainingForGoal": remaining_for_goal,
                    "estimatedMinutes": estimated_minutes,
                    "dueReview": total_due_review,
                    "dueNew": total_due_new,
                    "totalPending": total_pending,
                    "correctRateToday": round((correct_today / completed_today) * 100)
                    if completed_today > 0
                    else 0,
                },
                "streak": heatmap_data["streak"],
                "decks": decks_list,
                "currentDeckId": current_deck_id,
                "heatmap": heatmap_data["heatmap"],
                "weeklyRhythm": weekly_rhythm,
                "advancedStats": advanced_stats,
                "vacationHistory": cfg.get("vacation_history", []),
                "rescueHistory": cfg.get("rescue_history", []) or ([cfg.get("last_rescue_receipt")] if cfg.get("last_rescue_receipt") else []),
                "lastRescueReceipt": (
                    cfg.get("last_rescue_receipt")
                    or (
                        getattr(self, "vacation_service", None)
                        and self.vacation_service.get_or_reconstruct_receipt()
                    )
                ),
                "allTags": list(col.tags.all())[:150] if hasattr(col, "tags") else [],
                "dayBoundary": day_boundary,
                "studyGoals": study_goals_snapshot,
            }
        except Exception as e:
            fallback = self._empty_dashboard(lang, profile_name, env_info, cfg, avatars_dir=self._avatars_dir)
            fallback["bridgeWarning"] = str(e)
            return fallback

    @staticmethod
    def _normalize_stats_period(raw_period: Any) -> Tuple[str, Optional[int]]:
        """Normalizes requested stats period to ('7d'|'30d'|'90d'|'all', days_or_none)."""
        text = str(raw_period or "30d").strip().lower()
        mapping: Dict[str, Optional[int]] = {
            "7d": 7,
            "30d": 30,
            "90d": 90,
            "all": None,
        }
        if text in mapping:
            return text, mapping[text]
        return "30d", 30

    def _build_deck_comparison(
        self,
        col,
        today_sched: int,
        today_start_sec: int,
        period_start_ms: Optional[int],
    ) -> List[Dict[str, Any]]:
        """Aggregates per-root-deck health metrics in O(1) SQL queries for the All-Decks stats view."""
        decks_mgr = getattr(col, "decks", None)
        if decks_mgr is None or not hasattr(decks_mgr, "all"):
            return []
        try:
            raw_decks = decks_mgr.all() or []
        except Exception:
            return []

        root_by_name: Dict[str, Tuple[int, str]] = {}
        deck_rows_clean: List[Tuple[int, str]] = []
        for d in raw_decks:
            if not isinstance(d, dict):
                continue
            if int(d.get("dyn", 0) or 0) == 1:
                continue
            did_val = d.get("id")
            name_val = str(d.get("name") or "").strip()
            if did_val is None or not name_val:
                continue
            did_int = int(did_val)
            deck_rows_clean.append((did_int, name_val))
            if "::" not in name_val:
                root_by_name[name_val] = (did_int, name_val)

        if not deck_rows_clean:
            return []

        did_to_root: Dict[int, int] = {}
        root_names: Dict[int, str] = {}
        for did_int, name_val in deck_rows_clean:
            top_name = name_val.split("::", 1)[0]
            root_info = root_by_name.get(top_name)
            if root_info is not None:
                r_id, r_name = root_info
            else:
                r_id, r_name = did_int, top_name
                root_by_name[top_name] = (r_id, r_name)
            did_to_root[did_int] = r_id
            root_names[r_id] = r_name

        card_cols: set[str] = set()
        try:
            card_cols = {str(r[1]) for r in (col.db.all("PRAGMA table_info(cards)") or []) if len(r) > 1}
        except Exception:
            card_cols = set()
        has_odid = "odid" in card_cols
        has_odue = "odue" in card_cols
        eff_did_expr = "CASE WHEN odid != 0 THEN odid ELSE did END" if has_odid else "did"
        eff_c_did_expr = "CASE WHEN c.odid != 0 THEN c.odid ELSE c.did END" if has_odid else "c.did"
        due_expr = "CASE WHEN odid != 0 THEN odue ELSE due END" if (has_odid and has_odue) else "due"

        card_agg: Dict[int, List[int]] = {}
        try:
            c_rows = col.db.all(
                f"SELECT {eff_did_expr}, count(*), "
                "coalesce(sum(case when queue >= 0 and type = 2 and ivl >= 21 then 1 else 0 end), 0), "
                f"coalesce(sum(case when queue in (2, 3) and {due_expr} < ? then 1 else 0 end), 0) "
                f"FROM cards GROUP BY {eff_did_expr}",
                today_sched + 7,
            )
            for r in c_rows or []:
                if r[0] is None:
                    continue
                r_id = did_to_root.get(int(r[0]))
                if r_id is None:
                    continue
                bucket = card_agg.setdefault(r_id, [0, 0, 0])
                bucket[0] += int(r[1] or 0)
                bucket[1] += int(r[2] or 0)
                bucket[2] += int(r[3] or 0)
        except Exception:
            return []

        rev_agg: Dict[int, List[int]] = {}
        tr_agg: Dict[int, List[int]] = {}
        try:
            if period_start_ms is not None:
                r_rows = col.db.all(
                    f"SELECT {eff_c_did_expr}, count(*), "
                    "coalesce(sum(case when r.ease = 1 then 1 else 0 end), 0) "
                    "FROM revlog r JOIN cards c ON r.cid = c.id "
                    f"WHERE r.type < 4 AND r.ease > 0 AND r.id >= ? GROUP BY {eff_c_did_expr}",
                    period_start_ms,
                )
            else:
                r_rows = col.db.all(
                    f"SELECT {eff_c_did_expr}, count(*), "
                    "coalesce(sum(case when r.ease = 1 then 1 else 0 end), 0) "
                    "FROM revlog r JOIN cards c ON r.cid = c.id "
                    f"WHERE r.type < 4 AND r.ease > 0 GROUP BY {eff_c_did_expr}"
                )
            for r in r_rows or []:
                if r[0] is None:
                    continue
                r_id = did_to_root.get(int(r[0]))
                if r_id is None:
                    continue
                bucket = rev_agg.setdefault(r_id, [0, 0])
                bucket[0] += int(r[1] or 0)
                bucket[1] += int(r[2] or 0)
        except Exception:
            pass

        try:
            floor_day_sql = (
                "CAST(((r.id / 1000 - ?) - CASE WHEN (r.id / 1000 - ?) < 0 THEN 86399 ELSE 0 END) / 86400 AS INT)"
            )
            if period_start_ms is not None:
                tr_rows = col.db.all(
                    "WITH first_daily AS ("
                    f" SELECT r.cid, {eff_c_did_expr} AS eff_did, r.ease, MIN(r.id) AS id"
                    " FROM revlog r JOIN cards c ON r.cid = c.id"
                    " WHERE r.type < 4 AND r.ease > 0 AND r.id >= ?"
                    f" GROUP BY r.cid, {floor_day_sql}"
                    ") SELECT eff_did, count(*), "
                    "coalesce(sum(case when ease > 1 then 1 else 0 end), 0) "
                    "FROM first_daily GROUP BY eff_did",
                    period_start_ms,
                    today_start_sec,
                    today_start_sec,
                )
            else:
                tr_rows = col.db.all(
                    "WITH first_daily AS ("
                    f" SELECT r.cid, {eff_c_did_expr} AS eff_did, r.ease, MIN(r.id) AS id"
                    " FROM revlog r JOIN cards c ON r.cid = c.id"
                    " WHERE r.type < 4 AND r.ease > 0"
                    f" GROUP BY r.cid, {floor_day_sql}"
                    ") SELECT eff_did, count(*), "
                    "coalesce(sum(case when ease > 1 then 1 else 0 end), 0) "
                    "FROM first_daily GROUP BY eff_did",
                    today_start_sec,
                    today_start_sec,
                )
            for r in tr_rows or []:
                if r[0] is None:
                    continue
                r_id = did_to_root.get(int(r[0]))
                if r_id is None:
                    continue
                bucket = tr_agg.setdefault(r_id, [0, 0])
                bucket[0] += int(r[1] or 0)
                bucket[1] += int(r[2] or 0)
        except Exception:
            pass

        rows_out: List[Dict[str, Any]] = []
        for r_id, r_name in root_names.items():
            c_tot, c_mat, c_due7 = card_agg.get(r_id, [0, 0, 0])
            r_cnt, r_again = rev_agg.get(r_id, [0, 0])
            if c_tot <= 0 and r_cnt <= 0:
                continue
            tr_tot, tr_pass = tr_agg.get(r_id, [0, 0])
            tr_rate = round((tr_pass / tr_tot) * 100, 1) if tr_tot > 0 else 0.0
            again_rate = round((r_again / r_cnt) * 100, 1) if r_cnt > 0 else 0.0
            mature_pct = round((c_mat / c_tot) * 100) if c_tot > 0 else 0

            desired_ret: Optional[float] = None
            if hasattr(decks_mgr, "config_dict_for_deck_id"):
                try:
                    conf = decks_mgr.config_dict_for_deck_id(r_id)
                    if isinstance(conf, dict) and conf.get("desiredRetention") is not None:
                        dr_f = float(conf["desiredRetention"])
                        if 0.5 <= dr_f <= 0.999:
                            desired_ret = round(dr_f * 100, 1)
                except Exception:
                    pass

            rows_out.append({
                "deckId": str(r_id),
                "deckName": r_name,
                "totalCards": c_tot,
                "matureCards": c_mat,
                "maturePct": mature_pct,
                "periodReviews": r_cnt,
                "trueRetention": {
                    "pass": tr_pass,
                    "total": tr_tot,
                    "rate": tr_rate,
                },
                "desiredRetention": desired_ret,
                "againRate": again_rate,
                "dueNext7d": c_due7,
            })

        rows_out.sort(key=lambda item: (-item["periodReviews"], -item["totalCards"], item["deckName"]))
        return rows_out

    def get_statistics(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Computes comprehensive analytics for the standalone Stats View (optionally scoped to a deck + period)."""
        data = data or {}
        lang = self._resolve_language(data.get("language"))
        raw_deck_id = str(data.get("deckId") or "all").strip()
        period_key, period_days = self._normalize_stats_period(data.get("period"))
        col = self.col
        if col is None:
            return self._empty_advanced_stats(lang, deck_id=raw_deck_id or "all", period=period_key)

        try:
            today_sched = getattr(col.sched, "today", 0)
            cutoff = getattr(col.sched, "day_cutoff", int(time.time()) + 86400)
            today_start_sec = cutoff - 86400
            cutoff_ms = cutoff * 1000
            period_start_ms = (
                (cutoff - period_days * 86400) * 1000 if period_days is not None else None
            )

            # Optional deck scoping (aggregates deck + all subdecks when numeric deckId is supplied)
            scoped_deck_id = "all"
            did_list: List[int] = []
            desired_retention_pct: Optional[float] = None
            if raw_deck_id and raw_deck_id != "all" and raw_deck_id.isdigit():
                did_int = int(raw_deck_id)
                scoped_deck_id = str(did_int)
                decks_mgr = getattr(col, "decks", None)
                if decks_mgr is not None and hasattr(decks_mgr, "deck_and_child_ids"):
                    try:
                        did_list = [int(x) for x in decks_mgr.deck_and_child_ids(did_int)]
                    except Exception:
                        did_list = [did_int]
                else:
                    did_list = [did_int]
                if not did_list:
                    did_list = [did_int]
                if decks_mgr is not None and hasattr(decks_mgr, "config_dict_for_deck_id"):
                    try:
                        conf = decks_mgr.config_dict_for_deck_id(did_int)
                        if isinstance(conf, dict):
                            raw_dr = conf.get("desiredRetention")
                            if raw_dr is not None:
                                dr_f = float(raw_dr)
                                if 0.5 <= dr_f <= 0.999:
                                    desired_retention_pct = round(dr_f * 100, 1)
                    except Exception:
                        pass

            did_csv = ",".join(str(d) for d in did_list) if did_list else ""
            cards_where = f" WHERE did IN ({did_csv})" if did_csv else ""
            cards_and = f" AND did IN ({did_csv})" if did_csv else ""
            revlog_and = f" AND cid IN (SELECT id FROM cards WHERE did IN ({did_csv}))" if did_csv else ""

            # 1. Card Maturity Breakdown + 7. Daily Load in a SINGLE `cards` table scan!
            m_row = col.db.first(
                "SELECT "
                "coalesce(sum(case when queue = -1 then 1 else 0 end), 0), "
                "coalesce(sum(case when queue in (-2, -3) then 1 else 0 end), 0), "
                "coalesce(sum(case when queue >= 0 and type = 0 then 1 else 0 end), 0), "
                "coalesce(sum(case when queue >= 0 and type in (1, 3) then 1 else 0 end), 0), "
                "coalesce(sum(case when queue >= 0 and type = 2 and ivl < 21 then 1 else 0 end), 0), "
                "coalesce(sum(case when queue >= 0 and type = 2 and ivl >= 21 then 1 else 0 end), 0), "
                "coalesce(sum(case when queue = 2 then (case when ivl >= 1 then 1.0 / ivl else 1.0 end) else 0 end), 0) "
                f"FROM cards{cards_where}"
            )
            suspended_cnt = int(m_row[0] or 0) if m_row else 0
            buried_cnt = int(m_row[1] or 0) if m_row else 0
            new_cnt = int(m_row[2] or 0) if m_row else 0
            learning_cnt = int(m_row[3] or 0) if m_row else 0
            young_cnt = int(m_row[4] or 0) if m_row else 0
            mature_cnt = int(m_row[5] or 0) if m_row else 0
            daily_load = round(float(m_row[6] or 0), 1) if m_row else 0.0

            # 2. Next 30 Days Forecast (always forward-looking, independent of historical period)
            due_rows = col.db.all(
                "SELECT (due - ?) as day_offset, count(*), "
                "sum(case when ivl >= 21 then 1 else 0 end) "
                f"FROM cards WHERE queue in (2, 3) AND due >= ? AND due < ?{cards_and} "
                "GROUP BY day_offset ORDER BY day_offset ASC",
                today_sched,
                today_sched,
                today_sched + 30,
            )
            due_map = {int(r[0]): (int(r[1] or 0), int(r[2] or 0)) for r in due_rows if r[0] is not None}
            forecast_30d = []
            base_date = datetime.date.fromtimestamp(today_start_sec)
            today_label = "今天" if lang == "zh-CN" else "Today"
            for d_off in range(30):
                dt = base_date + datetime.timedelta(days=d_off)
                total_d, mature_d = due_map.get(d_off, (0, 0))
                young_d = max(0, total_d - mature_d)
                forecast_30d.append({
                    "dayOffset": d_off,
                    "label": today_label if d_off == 0 else (f"{dt.month}/{dt.day}" if d_off % 3 == 0 else f"+{d_off}d"),
                    "total": total_d,
                    "mature": mature_d,
                    "young": young_d,
                })

            # 3. Adaptive Historical Retention & Lapse Rate Curve (7-13 buckets based on selected period)
            if period_key == "7d":
                ret_granularity = "day"
                bucket_count = 7
                bucket_days = 1
            elif period_key == "30d":
                ret_granularity = "3day"
                bucket_count = 10
                bucket_days = 3
            elif period_key == "90d":
                ret_granularity = "week"
                bucket_count = 13
                bucket_days = 7
            else:
                ret_granularity = "month"
                bucket_count = 12
                bucket_days = 30

            bucket_ms = bucket_days * 86400 * 1000
            curve_start_sec = cutoff - (bucket_count * bucket_days * 86400)
            curve_start_ms = curve_start_sec * 1000
            w_rows = col.db.all(
                "SELECT CAST((id - ?) / ? AS INT) as b_idx, "
                "count(*), sum(case when ease > 1 then 1 else 0 end) "
                f"FROM revlog WHERE id >= ? AND id < ? AND type < 4 AND ease > 0{revlog_and} "
                "GROUP BY b_idx",
                curve_start_ms,
                bucket_ms,
                curve_start_ms,
                cutoff_ms,
            )
            w_map = {int(r[0]): (int(r[1] or 0), int(r[2] or 0)) for r in w_rows if r[0] is not None}
            retention_curve = []
            for idx_b in range(bucket_count):
                steps_ago = bucket_count - 1 - idx_b
                b_total, b_pass = w_map.get(idx_b, (0, 0))
                ret_pct = round((b_pass / b_total) * 100, 1) if b_total > 0 else 0.0
                lapse_pct = round(100.0 - ret_pct, 1) if b_total > 0 else 0.0
                bucket_end_date = base_date - datetime.timedelta(days=steps_ago * bucket_days)
                if ret_granularity in ("day", "3day"):
                    period_label = today_label if steps_ago == 0 else f"{bucket_end_date.month}/{bucket_end_date.day}"
                elif ret_granularity == "week":
                    if lang == "zh-CN":
                        period_label = "本周" if steps_ago == 0 else f"{steps_ago}周前"
                    else:
                        period_label = "Now" if steps_ago == 0 else f"-{steps_ago}w"
                else:
                    period_label = f"{bucket_end_date.year % 100:02d}/{bucket_end_date.month:02d}"
                retention_curve.append({
                    "period": period_label,
                    "retentionRate": ret_pct,
                    "lapseRate": lapse_pct,
                    "reviews": b_total,
                    "bucketDate": bucket_end_date.isoformat(),
                })

            # 4. 24-Hour Study Time Distribution (scoped to selected period)
            try:
                local_offset_sec = int(datetime.datetime.now().astimezone().utcoffset().total_seconds())
            except Exception:
                local_offset_sec = 0
            if period_start_ms is not None:
                hour_rows = col.db.all(
                    "SELECT CAST((((CAST(id / 1000 AS INT) + ?) % 86400 + 86400) % 86400) / 3600 AS INT) as hr, "
                    "count(*), sum(case when ease > 1 then 1 else 0 end) "
                    f"FROM revlog WHERE type < 4 AND ease > 0 AND id >= ?{revlog_and} GROUP BY hr",
                    local_offset_sec,
                    period_start_ms,
                )
            else:
                hour_rows = col.db.all(
                    "SELECT CAST((((CAST(id / 1000 AS INT) + ?) % 86400 + 86400) % 86400) / 3600 AS INT) as hr, "
                    "count(*), sum(case when ease > 1 then 1 else 0 end) "
                    f"FROM revlog WHERE type < 4 AND ease > 0{revlog_and} GROUP BY hr",
                    local_offset_sec,
                )
            hour_map = {int(r[0]): (int(r[1] or 0), int(r[2] or 0)) for r in hour_rows if r[0] is not None}
            hourly_dist = []
            for h in range(24):
                cnt, corr = hour_map.get(h, (0, 0))
                hourly_dist.append({
                    "hour": f"{h:02d}:00",
                    "count": cnt,
                    "accuracy": round((corr / cnt) * 100) if cnt > 0 else 0,
                })

            def _pct(passed: int, total: int) -> float:
                return round((passed / total) * 100, 1) if total > 0 else 0.0

            # 5. Anki "Answer Buttons" graph (scoped to selected period; all-time when period == 'all')
            if period_start_ms is not None:
                btn_row = col.db.first(
                    "SELECT "
                    "coalesce(sum(case when ease = 1 then 1 else 0 end), 0), "
                    "coalesce(sum(case when ease = 2 then 1 else 0 end), 0), "
                    "coalesce(sum(case when ease = 3 then 1 else 0 end), 0), "
                    "coalesce(sum(case when ease = 4 then 1 else 0 end), 0), "
                    "coalesce(sum(case when lastIvl < 21 and ease > 1 then 1 else 0 end), 0), "
                    "coalesce(sum(case when lastIvl < 21 then 1 else 0 end), 0), "
                    "coalesce(sum(case when lastIvl >= 21 and ease > 1 then 1 else 0 end), 0), "
                    "coalesce(sum(case when lastIvl >= 21 then 1 else 0 end), 0) "
                    f"FROM revlog WHERE type < 4 AND ease > 0 AND id >= ?{revlog_and}",
                    period_start_ms,
                )
            else:
                btn_row = col.db.first(
                    "SELECT "
                    "coalesce(sum(case when ease = 1 then 1 else 0 end), 0), "
                    "coalesce(sum(case when ease = 2 then 1 else 0 end), 0), "
                    "coalesce(sum(case when ease = 3 then 1 else 0 end), 0), "
                    "coalesce(sum(case when ease = 4 then 1 else 0 end), 0), "
                    "coalesce(sum(case when lastIvl < 21 and ease > 1 then 1 else 0 end), 0), "
                    "coalesce(sum(case when lastIvl < 21 then 1 else 0 end), 0), "
                    "coalesce(sum(case when lastIvl >= 21 and ease > 1 then 1 else 0 end), 0), "
                    "coalesce(sum(case when lastIvl >= 21 then 1 else 0 end), 0) "
                    f"FROM revlog WHERE type < 4 AND ease > 0{revlog_and}"
                )
            b = [int(x or 0) for x in (btn_row or (0,) * 8)]
            answer_buttons = {
                "again": b[0],
                "hard": b[1],
                "good": b[2],
                "easy": b[3],
                "total": b[0] + b[1] + b[2] + b[3],
                "young": {"pass": b[4], "total": b[5], "rate": _pct(b[4], b[5])},
                "mature": {"pass": b[6], "total": b[7], "rate": _pct(b[6], b[7])},
            }

            # 6. Anki "True Retention": first review of each card per day (allTime + last30d + selectedPeriod in 1 CTE)
            last30_ms = (cutoff - 30 * 86400) * 1000
            sel_tr_ms = period_start_ms if period_start_ms is not None else 0
            try:
                tr_row = col.db.first(
                    "WITH first_daily AS ("
                    " SELECT cid, ease, lastIvl, MIN(id) AS id"
                    f" FROM revlog WHERE type < 4 AND ease > 0{revlog_and}"
                    " GROUP BY cid, CAST(((id / 1000 - ?) - CASE WHEN (id / 1000 - ?) < 0 THEN 86399 ELSE 0 END) / 86400 AS INT)"
                    ") SELECT "
                    " coalesce(sum(case when lastIvl >= 21 then 1 else 0 end), 0), "
                    " coalesce(sum(case when lastIvl >= 21 and ease > 1 then 1 else 0 end), 0), "
                    " coalesce(sum(case when lastIvl < 21 then 1 else 0 end), 0), "
                    " coalesce(sum(case when lastIvl < 21 and ease > 1 then 1 else 0 end), 0), "
                    " coalesce(sum(case when id >= ? and lastIvl >= 21 then 1 else 0 end), 0), "
                    " coalesce(sum(case when id >= ? and lastIvl >= 21 and ease > 1 then 1 else 0 end), 0), "
                    " coalesce(sum(case when id >= ? and lastIvl < 21 then 1 else 0 end), 0), "
                    " coalesce(sum(case when id >= ? and lastIvl < 21 and ease > 1 then 1 else 0 end), 0), "
                    " coalesce(sum(case when id >= ? and lastIvl >= 21 then 1 else 0 end), 0), "
                    " coalesce(sum(case when id >= ? and lastIvl >= 21 and ease > 1 then 1 else 0 end), 0), "
                    " coalesce(sum(case when id >= ? and lastIvl < 21 then 1 else 0 end), 0), "
                    " coalesce(sum(case when id >= ? and lastIvl < 21 and ease > 1 then 1 else 0 end), 0) "
                    "FROM first_daily",
                    today_start_sec,
                    today_start_sec,
                    last30_ms, last30_ms, last30_ms, last30_ms,
                    sel_tr_ms, sel_tr_ms, sel_tr_ms, sel_tr_ms,
                )
                t = [int(x or 0) for x in (tr_row or (0,) * 12)]
            except Exception:
                t = [0] * 12

            def _tr_block(m_total: int, m_pass: int, y_total: int, y_pass: int) -> Dict[str, Any]:
                total = m_total + y_total
                passed = m_pass + y_pass
                return {
                    "young": {"pass": y_pass, "total": y_total, "rate": _pct(y_pass, y_total)},
                    "mature": {"pass": m_pass, "total": m_total, "rate": _pct(m_pass, m_total)},
                    "overall": {"pass": passed, "total": total, "rate": _pct(passed, total)},
                }

            all_time_tr = _tr_block(t[0], t[1], t[2], t[3])
            last30d_tr = _tr_block(t[4], t[5], t[6], t[7])
            selected_tr = all_time_tr if period_start_ms is None else _tr_block(t[8], t[9], t[10], t[11])
            true_retention = {
                "allTime": all_time_tr,
                "last30d": last30d_tr,
                "selectedPeriod": selected_tr,
            }

            # 7. Actionable Summary: preserve legacy 7d/30d fields AND compute period-scoped KPI fields
            start_7d_ms = (cutoff - 7 * 86400) * 1000
            start_14d_ms = (cutoff - 14 * 86400) * 1000
            try:
                sum_row = col.db.first(
                    "SELECT "
                    "coalesce(sum(case when id >= ? then 1 else 0 end), 0), "
                    "coalesce(sum(case when id >= ? and id < ? then 1 else 0 end), 0), "
                    "coalesce(sum(case when id >= ? then (case when time > 60000 then 60000 when time > 0 then time else 0 end) else 0 end), 0), "
                    "count(distinct case when id >= ? and ease > 1 and lastIvl < 21 and ivl >= 21 then cid end), "
                    "count(distinct case when id >= ? and ease > 1 and lastIvl < 21 and ivl >= 21 then cid end) "
                    f"FROM revlog WHERE type < 4 AND ease > 0 AND id >= ?{revlog_and}",
                    start_7d_ms,
                    start_14d_ms,
                    start_7d_ms,
                    start_7d_ms,
                    start_7d_ms,
                    last30_ms,
                    last30_ms,
                )
                reviews_this_week = int(sum_row[0] or 0) if sum_row else 0
                reviews_last_week = int(sum_row[1] or 0) if sum_row else 0
                focus_ms_this_week = int(sum_row[2] or 0) if sum_row else 0
                newly_matured_7d = int(sum_row[3] or 0) if sum_row else 0
                newly_matured_30d = int(sum_row[4] or 0) if sum_row else 0
            except Exception:
                reviews_this_week = 0
                reviews_last_week = 0
                focus_ms_this_week = 0
                newly_matured_7d = 0
                newly_matured_30d = 0

            if period_key == "7d":
                reviews_in_period = reviews_this_week
                reviews_prev_period: Optional[int] = reviews_last_week
                focus_ms_in_period = focus_ms_this_week
                newly_matured_in_period = newly_matured_7d
            elif period_start_ms is not None and period_days is not None:
                prev_start_ms = (cutoff - (period_days * 2) * 86400) * 1000
                try:
                    p_row = col.db.first(
                        "SELECT "
                        "coalesce(sum(case when id >= ? then 1 else 0 end), 0), "
                        "coalesce(sum(case when id >= ? and id < ? then 1 else 0 end), 0), "
                        "coalesce(sum(case when id >= ? then (case when time > 60000 then 60000 when time > 0 then time else 0 end) else 0 end), 0), "
                        "count(distinct case when id >= ? and ease > 1 and lastIvl < 21 and ivl >= 21 then cid end) "
                        f"FROM revlog WHERE type < 4 AND ease > 0 AND id >= ?{revlog_and}",
                        period_start_ms,
                        prev_start_ms,
                        period_start_ms,
                        period_start_ms,
                        period_start_ms,
                        prev_start_ms,
                    )
                    reviews_in_period = int(p_row[0] or 0) if p_row else 0
                    reviews_prev_period = int(p_row[1] or 0) if p_row else 0
                    focus_ms_in_period = int(p_row[2] or 0) if p_row else 0
                    newly_matured_in_period = int(p_row[3] or 0) if p_row else 0
                except Exception:
                    reviews_in_period = 0
                    reviews_prev_period = 0
                    focus_ms_in_period = 0
                    newly_matured_in_period = 0
            else:
                try:
                    p_row = col.db.first(
                        "SELECT "
                        "count(*), "
                        "coalesce(sum(case when time > 60000 then 60000 when time > 0 then time else 0 end), 0), "
                        "count(distinct case when ease > 1 and lastIvl < 21 and ivl >= 21 then cid end) "
                        f"FROM revlog WHERE type < 4 AND ease > 0{revlog_and}"
                    )
                    reviews_in_period = int(p_row[0] or 0) if p_row else 0
                    reviews_prev_period = None
                    focus_ms_in_period = int(p_row[1] or 0) if p_row else 0
                    newly_matured_in_period = int(p_row[2] or 0) if p_row else 0
                except Exception:
                    reviews_in_period = 0
                    reviews_prev_period = None
                    focus_ms_in_period = 0
                    newly_matured_in_period = 0

            max_hr_cnt = max((item["count"] for item in hourly_dist), default=0)
            min_hr_sample = max(10, int(max_hr_cnt * 0.15)) if max_hr_cnt > 0 else 10
            best_hour_item = None
            eligible_hours = [item for item in hourly_dist if item["count"] >= min_hr_sample]
            if eligible_hours:
                best = max(eligible_hours, key=lambda x: (x["accuracy"], x["count"]))
                best_hour_item = {
                    "hour": best["hour"],
                    "hourNum": int(best["hour"].split(":")[0]),
                    "count": best["count"],
                    "accuracy": best["accuracy"],
                }

            deck_comparison = (
                self._build_deck_comparison(col, today_sched, today_start_sec, period_start_ms)
                if scoped_deck_id == "all"
                else []
            )

            return {
                "maturityBreakdown": {
                    "newCards": new_cnt,
                    "learning": learning_cnt,
                    "young": young_cnt,
                    "mature": mature_cnt,
                    "suspended": suspended_cnt,
                    "buried": buried_cnt,
                    "total": new_cnt + learning_cnt + young_cnt + mature_cnt + suspended_cnt + buried_cnt,
                },
                "forecast30d": forecast_30d,
                "retentionCurve": retention_curve,
                "retentionGranularity": ret_granularity,
                "hourlyDistribution": hourly_dist,
                "answerButtons": answer_buttons,
                "trueRetention": true_retention,
                "dailyLoad": daily_load,
                "deckComparison": deck_comparison,
                "summary": {
                    "deckId": scoped_deck_id,
                    "period": period_key,
                    "periodDays": period_days,
                    "reviewsInPeriod": reviews_in_period,
                    "reviewsPrevPeriod": reviews_prev_period,
                    "focusMinutesInPeriod": round(focus_ms_in_period / 60000.0),
                    "newlyMaturedInPeriod": newly_matured_in_period,
                    "newlyMatured7d": newly_matured_7d,
                    "newlyMatured30d": newly_matured_30d,
                    "reviewsThisWeek": reviews_this_week,
                    "reviewsLastWeek": reviews_last_week,
                    "focusMinutesThisWeek": round(focus_ms_this_week / 60000.0),
                    "desiredRetention": desired_retention_pct,
                    "bestHour": best_hour_item,
                },
            }
        except Exception:
            return self._empty_advanced_stats(lang, deck_id=raw_deck_id or "all", period=period_key)

    def _build_decks_list(self, col) -> List[Dict[str, Any]]:
        """Collects all decks with due counts, total cards, parentId, and mastery percentage in O(1) SQL queries."""
        tree = col.sched.deck_due_tree()
        decks_out: List[Dict[str, Any]] = []

        icons = ["book", "code", "heart", "folder", "layers", "sparkles"]
        accents = ["indigo", "blue", "emerald", "amber", "rose", "purple"]

        # 一次整数聚合：卡片总数、三段互斥整数计数（ivl>=21 / ivl<21&type=2 / ivl<21&type in (1,3)）、超期卡数，以及激活/未学新卡数。
        # 新卡数与加权熟记度在 Python 端由 3 个整数直接算得，避免 SQL 重复求值 5 条 CASE 与浮点累加，同时省去单独的超期扫描。
        direct_stats: Dict[int, Tuple[int, float, int, int, int, int]] = {}
        direct_study_counts: Dict[int, Tuple[int, int]] = {}
        self._last_overdue_count = None
        self._last_direct_deck_study_counts = direct_study_counts
        today_sched = getattr(col.sched, "today", None)
        if hasattr(col, "db") and hasattr(col.db, "all"):
            try:
                if today_sched is not None:
                    rows = col.db.all(
                        "SELECT did, count(*), "
                        "coalesce(sum(case when ivl >= 21 then 1 else 0 end), 0), "
                        "coalesce(sum(case when ivl < 21 and type = 2 then 1 else 0 end), 0), "
                        "coalesce(sum(case when ivl < 21 and type in (1,3) then 1 else 0 end), 0), "
                        "coalesce(sum(case when queue = 2 and due < ? then 1 else 0 end), 0), "
                        "coalesce(sum(case when queue != -1 then 1 else 0 end), 0), "
                        "coalesce(sum(case when type = 0 and queue != -1 then 1 else 0 end), 0) "
                        "FROM cards GROUP BY did",
                        int(today_sched),
                    )
                    overdue_sum = 0
                else:
                    rows = col.db.all(
                        "SELECT did, count(*), "
                        "coalesce(sum(case when ivl >= 21 then 1 else 0 end), 0), "
                        "coalesce(sum(case when ivl < 21 and type = 2 then 1 else 0 end), 0), "
                        "coalesce(sum(case when ivl < 21 and type in (1,3) then 1 else 0 end), 0), "
                        "0, "
                        "coalesce(sum(case when queue != -1 then 1 else 0 end), 0), "
                        "coalesce(sum(case when type = 0 and queue != -1 then 1 else 0 end), 0) "
                        "FROM cards GROUP BY did"
                    )
                    overdue_sum = None
                for r in rows:
                    if r[0] is not None:
                        did_key = int(r[0])
                        tot = int(r[1] or 0)
                        n_mat = int(r[2] or 0)
                        n_rev = int(r[3] or 0)
                        n_lrn = int(r[4] or 0)
                        n_nw = max(0, tot - n_mat - n_rev - n_lrn)
                        w_mast = n_mat * 1.0 + n_rev * 0.6 + n_lrn * 0.3
                        direct_stats[did_key] = (tot, w_mast, n_mat, n_rev, n_lrn, n_nw)
                        if len(r) >= 8:
                            act_tot = max(0, int(r[6] or 0))
                            uns_new = min(act_tot, max(0, int(r[7] or 0)))
                            direct_study_counts[did_key] = (act_tot, uns_new)
                        else:
                            direct_study_counts[did_key] = (tot, n_nw)
                        if overdue_sum is not None:
                            overdue_sum += int(r[5] or 0)
                if overdue_sum is not None:
                    self._last_overdue_count = overdue_sum
            except Exception:
                self._last_overdue_count = None
                direct_study_counts.clear()

        # 自底向上缓存 (总数, 加权值, 已熟记, 复习中, 学习中, 新卡) 与 (未暂停有效总数, 未学新卡数)
        subtree_stats: Dict[int, Tuple[int, float, int, int, int, int]] = {}
        subtree_study_counts: Dict[int, Tuple[int, int]] = {}
        _EMPTY_STATS: Tuple[int, float, int, int, int, int] = (0, 0.0, 0, 0, 0, 0)

        def compute_subtree_stats(node) -> Tuple[Tuple[int, float, int, int, int, int], Tuple[int, int]]:
            did = int(getattr(node, "deck_id", 0) or 0)
            own = list(direct_stats.get(did, _EMPTY_STATS))
            own_act, own_uns = direct_study_counts.get(did, (0, 0))
            for child in getattr(node, "children", []):
                child_stats, (c_act, c_uns) = compute_subtree_stats(child)
                for i in range(6):
                    own[i] += child_stats[i]
                own_act += c_act
                own_uns += c_uns
            result = (
                int(own[0]), float(own[1]),
                int(own[2]), int(own[3]), int(own[4]), int(own[5]),
            )
            study_pair = (int(own_act), int(own_uns))
            if did:
                subtree_stats[did] = result
                subtree_study_counts[did] = study_pair
            return result, study_pair

        compute_subtree_stats(tree)

        cfg = self._get_config() or {}
        raw_order = cfg.get("deck_order_ids")
        order_rank: Dict[str, int] = {}
        if isinstance(raw_order, list):
            for idx, item in enumerate(raw_order):
                sid = str(item).strip()
                if sid and sid not in order_rank:
                    order_rank[sid] = idx

        def sort_children(children):
            items = list(children or [])
            if not order_rank or len(items) <= 1:
                return items
            return [
                child
                for _, child in sorted(
                    enumerate(items),
                    key=lambda pair: (
                        order_rank.get(str(int(getattr(pair[1], "deck_id", 0))), 1_000_000_000),
                        pair[0],
                    ),
                )
            ]

        preset_members = self._collect_preset_members(col)

        def traverse(node, depth=0, parent_name="", parent_id=None):
            for child in sort_children(getattr(node, "children", [])):
                did = int(child.deck_id)
                name = child.name
                full_name = f"{parent_name}::{name}" if parent_name else name

                new_count = int(getattr(child, "new_count", 0))
                learn_count = int(getattr(child, "learn_count", 0))
                review_count = int(getattr(child, "review_count", 0))
                due_review = learn_count + review_count

                if did in subtree_stats:
                    (
                        total_cards, weighted_mastered,
                        n_mature, n_review, n_learning, n_new,
                    ) = subtree_stats[did]
                    active_cards, unseen_new_cards = subtree_study_counts.get(did, (total_cards, n_new))
                else:
                    dids = [did] + [int(cid) for _, cid in col.decks.children(did)]
                    placeholders = ",".join("?" for _ in dids)
                    stats_row = col.db.first(
                        f"SELECT count(*), "
                        f"coalesce(sum(case when ivl >= 21 then 1 else 0 end), 0), "
                        f"coalesce(sum(case when ivl < 21 and type = 2 then 1 else 0 end), 0), "
                        f"coalesce(sum(case when ivl < 21 and type in (1,3) then 1 else 0 end), 0), "
                        f"coalesce(sum(case when queue != -1 then 1 else 0 end), 0), "
                        f"coalesce(sum(case when type = 0 and queue != -1 then 1 else 0 end), 0) "
                        f"FROM cards WHERE did IN ({placeholders})",
                        *dids,
                    )
                    total_cards = int(stats_row[0] or 0) if stats_row else 0
                    n_mature = int(stats_row[1] or 0) if stats_row else 0
                    n_review = int(stats_row[2] or 0) if stats_row else 0
                    n_learning = int(stats_row[3] or 0) if stats_row else 0
                    n_new = max(0, total_cards - n_mature - n_review - n_learning)
                    weighted_mastered = n_mature * 1.0 + n_review * 0.6 + n_learning * 0.3
                    if stats_row and len(stats_row) >= 6:
                        active_cards = max(0, int(stats_row[4] or 0))
                        unseen_new_cards = min(active_cards, max(0, int(stats_row[5] or 0)))
                    else:
                        active_cards = total_cards
                        unseen_new_cards = n_new

                mastery = (
                    min(100, max(0, round((weighted_mastered / total_cards) * 100)))
                    if total_cards > 0
                    else 0
                )
                # 返回 0–1 的比例而非百分比，避免四舍五入后四段之和不等于 100。
                mastery_breakdown = {
                    "mature": round(n_mature / total_cards, 4),
                    "review": round(n_review / total_cards, 4),
                    "learning": round(n_learning / total_cards, 4),
                    "new": round(n_new / total_cards, 4),
                } if total_cards > 0 else {
                    "mature": 0.0, "review": 0.0, "learning": 0.0, "new": 0.0,
                }

                color_idx = len(decks_out) % len(accents)
                deck_options = self._serialize_deck_options(
                    col,
                    did,
                    full_name,
                    preset_members=preset_members,
                    include_shared_names=False,
                )
                deck_item = {
                    "id": str(did),
                    "parentId": str(parent_id) if parent_id is not None else None,
                    "name": name,
                    "fullName": full_name,
                    "depth": depth,
                    "isChild": depth > 0,
                    "totalCards": total_cards,
                    "activeCards": active_cards,
                    "unseenNewCards": unseen_new_cards,
                    "dueReview": due_review,
                    "dueNew": new_count,
                    "learnCount": learn_count,
                    "reviewCount": review_count,
                    "mastery": mastery,
                    "masteryBreakdown": mastery_breakdown,
                    "icon": icons[color_idx],
                    "accent": accents[color_idx],
                    "childrenCount": len(getattr(child, "children", [])),
                    "options": deck_options,
                }
                decks_out.append(deck_item)
                if getattr(child, "children", None):
                    traverse(child, depth + 1, full_name, did)

        traverse(tree, 0, "", None)
        return decks_out

    @staticmethod
    def _format_delays_str(delays: Any, default_str: str = "1m 10m") -> str:
        if not isinstance(delays, (list, tuple)) or not delays:
            return default_str
        parts: List[str] = []
        for raw_val in delays:
            try:
                mins = float(raw_val)
            except Exception:
                continue
            if mins <= 0:
                continue
            if mins < 1.0:
                secs = max(1, round(mins * 60))
                parts.append(f"{secs}s")
            elif mins >= 1440.0 and mins % 1440.0 == 0:
                days = int(mins // 1440)
                parts.append(f"{days}d")
            elif mins >= 60.0 and mins % 60.0 == 0:
                hrs = int(mins // 60)
                parts.append(f"{hrs}h")
            elif mins.is_integer():
                parts.append(f"{int(mins)}m")
            else:
                parts.append(f"{round(mins, 1)}m")
        return " ".join(parts) if parts else default_str

    @staticmethod
    def _parse_delays_str(raw: Any, default_list: List[float]) -> List[float]:
        if isinstance(raw, (list, tuple)):
            out = []
            for x in raw:
                try:
                    v = float(x)
                    if v > 0:
                        out.append(v)
                except Exception:
                    pass
            return out if out else list(default_list)

        s = str(raw or "").strip()
        if not s:
            return list(default_list)
        import re
        tokens = [t.strip() for t in re.split(r"[\s,，]+", s) if t.strip()]
        parsed: List[float] = []
        for tok in tokens:
            m = re.match(r"^(\d+(?:\.\d+)?)\s*([smhdSMHD]?)$", tok)
            if not m:
                continue
            val = float(m.group(1))
            unit = (m.group(2) or "m").lower()
            if val <= 0:
                continue
            if unit == "s":
                mins = round(val / 60.0, 2)
            elif unit == "h":
                mins = val * 60.0
            elif unit == "d":
                mins = val * 1440.0
            else:
                mins = val
            parsed.append(max(0.1, min(43200.0, mins)))
        return parsed if parsed else list(default_list)

    def _resolve_deck_config(self, col, did: int) -> Dict[str, Any]:
        """Resolves the mutable config/preset dictionary for the given deck ID."""
        if col is None or not hasattr(col, "decks"):
            return {
                "id": 1,
                "name": "Default",
                "new": {"perDay": 20, "delays": [1.0, 10.0]},
                "rev": {"perDay": 200},
                "lapse": {"delays": [10.0], "leechFails": 8},
                "desiredRetention": 0.90,
            }

        decks_mgr = col.decks
        if hasattr(decks_mgr, "config_dict_for_deck_id"):
            try:
                conf = decks_mgr.config_dict_for_deck_id(int(did))
                if isinstance(conf, dict):
                    return conf
            except Exception:
                pass

        deck_obj = None
        try:
            deck_obj = decks_mgr.get(int(did), default=False)
        except Exception:
            pass
        conf_id = int(deck_obj.get("conf", did)) if isinstance(deck_obj, dict) else int(did)

        if hasattr(decks_mgr, "get_config"):
            try:
                conf = decks_mgr.get_config(conf_id)
                if isinstance(conf, dict):
                    return conf
            except Exception:
                pass

        if hasattr(decks_mgr, "all_config"):
            try:
                all_cfgs = decks_mgr.all_config()
                if isinstance(all_cfgs, list) and all_cfgs:
                    for c in all_cfgs:
                        if int(c.get("id", 0)) in (conf_id, int(did)):
                            return c
                    return all_cfgs[0]
            except Exception:
                pass

        store = getattr(decks_mgr, "_custom_configs", None)
        if not isinstance(store, dict):
            store = {}
            try:
                setattr(decks_mgr, "_custom_configs", store)
            except Exception:
                pass
        if int(did) not in store:
            store[int(did)] = {
                "id": int(did),
                "name": deck_obj.get("name", "Default") if isinstance(deck_obj, dict) else "Default",
                "new": {"perDay": 20, "delays": [1.0, 10.0]},
                "rev": {"perDay": 200},
                "lapse": {"delays": [10.0], "leechFails": 8},
                "desiredRetention": 0.90,
            }
        return store[int(did)]

    @staticmethod
    def _parse_optional_limit(raw_val: Any) -> Optional[int]:
        if raw_val is None or isinstance(raw_val, bool):
            return None
        try:
            return max(0, min(9999, int(raw_val)))
        except (TypeError, ValueError):
            return None

    @staticmethod
    def _collect_preset_members(col) -> Dict[str, List[Tuple[str, str]]]:
        """Maps `presetId` -> `[(deckId, fullName), ...]` across all non-filtered decks."""
        members: Dict[str, List[Tuple[str, str]]] = {}
        if col is None or not hasattr(col, "decks") or not hasattr(col.decks, "all"):
            return members
        try:
            raw_decks = col.decks.all() or []
        except Exception:
            return members
        for d in raw_decks:
            if not isinstance(d, dict):
                continue
            if int(d.get("dyn", 0) or 0) == 1:
                continue
            did_val = d.get("id")
            if did_val is None:
                continue
            conf_id = str(d.get("conf", 1) if d.get("conf") is not None else 1)
            name = str(d.get("name") or f"#{did_val}")
            members.setdefault(conf_id, []).append((str(int(did_val)), name))
        return members

    def _serialize_deck_options(
        self,
        col,
        did: int,
        fallback_name: str = "Default",
        preset_members: Optional[Dict[str, List[Tuple[str, str]]]] = None,
        include_shared_names: bool = True,
    ) -> Dict[str, Any]:
        deck_name = fallback_name
        deck_obj: Optional[Dict[str, Any]] = None
        if col is not None and hasattr(col, "decks") and hasattr(col.decks, "get"):
            try:
                raw_obj = col.decks.get(int(did), default=False)
                if isinstance(raw_obj, dict):
                    deck_obj = raw_obj
                    if (not fallback_name or fallback_name == "Default") and raw_obj.get("name"):
                        deck_name = str(raw_obj["name"])
            except Exception:
                deck_obj = None

        conf = self._resolve_deck_config(col, int(did))
        new_cfg = conf.get("new") if isinstance(conf.get("new"), dict) else {}
        rev_cfg = conf.get("rev") if isinstance(conf.get("rev"), dict) else {}
        lapse_cfg = conf.get("lapse") if isinstance(conf.get("lapse"), dict) else {}

        preset_new_per_day = max(
            0,
            min(9999, int(new_cfg.get("perDay", 20) if new_cfg.get("perDay") is not None else 20)),
        )
        preset_rev_per_day = max(
            0,
            min(9999, int(rev_cfg.get("perDay", 200) if rev_cfg.get("perDay") is not None else 200)),
        )
        deck_new_limit = (
            self._parse_optional_limit(deck_obj.get("newLimit"))
            if isinstance(deck_obj, dict)
            else None
        )
        deck_rev_limit = (
            self._parse_optional_limit(deck_obj.get("reviewLimit"))
            if isinstance(deck_obj, dict)
            else None
        )
        effective_new = deck_new_limit if deck_new_limit is not None else preset_new_per_day
        effective_rev = deck_rev_limit if deck_rev_limit is not None else preset_rev_per_day

        preset_id = str(conf.get("id", 1))
        resolved_members = (
            preset_members
            if preset_members is not None
            else self._collect_preset_members(col)
        )
        peer_entries = resolved_members.get(preset_id, [])
        shared_names = (
            [name for m_id, name in peer_entries if m_id != str(int(did))][
                :MAX_SHARED_PRESET_DECK_NAMES_PREVIEW
            ]
            if include_shared_names
            else []
        )
        shared_count = max(1, len(peer_entries)) if peer_entries else 1

        learn_steps = self._format_delays_str(new_cfg.get("delays"), "1m 10m")
        relearn_steps = self._format_delays_str(lapse_cfg.get("delays"), "10m")
        leech_fails = int(lapse_cfg.get("leechFails", 8) or 8)

        raw_ret = conf.get("desiredRetention", conf.get("sm2Retention", 0.90))
        try:
            desired_ret = round(max(0.70, min(0.97, float(raw_ret or 0.90))), 2)
        except Exception:
            desired_ret = 0.90

        return {
            "deckId": str(did),
            "deckName": deck_name,
            "presetId": preset_id,
            "presetName": str(conf.get("name", "Default")),
            "newPerDay": effective_new,
            "revPerDay": effective_rev,
            "presetNewPerDay": preset_new_per_day,
            "presetRevPerDay": preset_rev_per_day,
            "hasDeckNewLimit": deck_new_limit is not None,
            "hasDeckRevLimit": deck_rev_limit is not None,
            "sharedPresetDeckCount": shared_count,
            "sharedPresetDeckNames": shared_names,
            "learningSteps": learn_steps,
            "relearningSteps": relearn_steps,
            "leechThreshold": max(1, min(99, leech_fails)),
            "desiredRetention": desired_ret,
        }

    def get_deck_options(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Returns scheduling preset & FSRS options for a given deck."""
        data = data or {}
        deck_id_raw = str(data.get("deckId", "1") or "1").strip()
        did = int(deck_id_raw) if deck_id_raw.isdigit() else 1
        col = self.col
        if col is None:
            return {
                "success": False,
                "error": "Collection unavailable",
                "options": self._serialize_deck_options(None, did),
            }
        return {
            "success": True,
            "options": self._serialize_deck_options(col, did),
        }

    def save_deck_options(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Persists deck daily limits (per-deck by default so sibling decks sharing a preset stay isolated) and preset FSRS options."""
        data = data or {}
        deck_id_raw = str(data.get("deckId", "") or "").strip()
        if not deck_id_raw.isdigit():
            return {"saved": False, "error": "Valid numeric deckId is required"}

        did = int(deck_id_raw)
        col = self.col
        if col is None:
            return {"saved": False, "error": "Collection unavailable"}

        lang = self._resolve_language(data.get("language"))
        deck_obj = None
        if hasattr(col, "decks") and hasattr(col.decks, "get"):
            try:
                deck_obj = col.decks.get(did, default=False)
            except Exception:
                deck_obj = None
        if isinstance(deck_obj, dict) and int(deck_obj.get("dyn", 0) or 0) == 1:
            return {
                "saved": False,
                "deckId": str(did),
                "error": (
                    "筛选牌组不支持普通预设参数，请在原生 Anki 牌组选项中调整其筛选条件。"
                    if lang == "zh-CN"
                    else "Filtered decks do not use standard deck presets; edit filter rules in native Anki."
                ),
            }

        conf = self._resolve_deck_config(col, did)
        if isinstance(conf, dict) and int(conf.get("dyn", 0) or 0) == 1:
            return {
                "saved": False,
                "deckId": str(did),
                "error": (
                    "筛选牌组不支持普通预设参数，请在原生 Anki 牌组选项中调整其筛选条件。"
                    if lang == "zh-CN"
                    else "Filtered decks do not use standard deck presets; edit filter rules in native Anki."
                ),
            }
        if not isinstance(conf.get("new"), dict):
            conf["new"] = {"perDay": 20, "delays": [1.0, 10.0]}
        if not isinstance(conf.get("rev"), dict):
            conf["rev"] = {"perDay": 200}
        if not isinstance(conf.get("lapse"), dict):
            conf["lapse"] = {"delays": [10.0], "leechFails": 8}

        raw_scope = str(data.get("limitScope") or "deck").strip().lower()
        limit_scope = "preset" if raw_scope == "preset" else "deck"
        can_save_deck_override = (
            isinstance(deck_obj, dict)
            and hasattr(col, "decks")
            and hasattr(col.decks, "save")
        )

        cur_preset_new = max(
            0,
            min(9999, int(conf["new"].get("perDay", 20) if conf["new"].get("perDay") is not None else 20)),
        )
        cur_preset_rev = max(
            0,
            min(9999, int(conf["rev"].get("perDay", 200) if conf["rev"].get("perDay") is not None else 200)),
        )
        cur_deck_new = (
            self._parse_optional_limit(deck_obj.get("newLimit"))
            if isinstance(deck_obj, dict)
            else None
        )
        cur_deck_rev = (
            self._parse_optional_limit(deck_obj.get("reviewLimit"))
            if isinstance(deck_obj, dict)
            else None
        )
        cur_deck_new_today = deck_obj.get("newLimitToday") if isinstance(deck_obj, dict) else None
        cur_deck_rev_today = deck_obj.get("reviewLimitToday") if isinstance(deck_obj, dict) else None

        deck_dirty = False
        preset_dirty = False

        if "newPerDay" in data and data["newPerDay"] is not None:
            try:
                target_new = max(0, min(9999, int(data["newPerDay"])))
                if limit_scope == "deck" and can_save_deck_override:
                    if (
                        cur_deck_new is not None
                        or target_new != cur_preset_new
                        or cur_deck_new_today is not None
                    ):
                        deck_obj["newLimit"] = target_new
                        if "newLimitToday" in deck_obj and deck_obj["newLimitToday"] is not None:
                            deck_obj["newLimitToday"] = None
                        deck_dirty = True
                else:
                    conf["new"]["perDay"] = target_new
                    preset_dirty = True
                    if can_save_deck_override and (
                        cur_deck_new is not None or cur_deck_new_today is not None
                    ):
                        deck_obj["newLimit"] = None
                        if "newLimitToday" in deck_obj:
                            deck_obj["newLimitToday"] = None
                        deck_dirty = True
            except Exception:
                pass

        if "revPerDay" in data and data["revPerDay"] is not None:
            try:
                target_rev = max(0, min(9999, int(data["revPerDay"])))
                if limit_scope == "deck" and can_save_deck_override:
                    if (
                        cur_deck_rev is not None
                        or target_rev != cur_preset_rev
                        or cur_deck_rev_today is not None
                    ):
                        deck_obj["reviewLimit"] = target_rev
                        if "reviewLimitToday" in deck_obj and deck_obj["reviewLimitToday"] is not None:
                            deck_obj["reviewLimitToday"] = None
                        deck_dirty = True
                else:
                    conf["rev"]["perDay"] = target_rev
                    preset_dirty = True
                    if can_save_deck_override and (
                        cur_deck_rev is not None or cur_deck_rev_today is not None
                    ):
                        deck_obj["reviewLimit"] = None
                        if "reviewLimitToday" in deck_obj:
                            deck_obj["reviewLimitToday"] = None
                        deck_dirty = True
            except Exception:
                pass

        if "learningSteps" in data and data["learningSteps"] is not None:
            parsed_learn = self._parse_delays_str(data["learningSteps"], [1.0, 10.0])
            if list(conf["new"].get("delays") or []) != parsed_learn:
                conf["new"]["delays"] = parsed_learn
                preset_dirty = True

        if "relearningSteps" in data and data["relearningSteps"] is not None:
            parsed_relearn = self._parse_delays_str(data["relearningSteps"], [10.0])
            if list(conf["lapse"].get("delays") or []) != parsed_relearn:
                conf["lapse"]["delays"] = parsed_relearn
                preset_dirty = True

        if "leechThreshold" in data and data["leechThreshold"] is not None:
            try:
                target_leech = max(1, min(99, int(data["leechThreshold"])))
                if int(conf["lapse"].get("leechFails", 8) or 8) != target_leech:
                    conf["lapse"]["leechFails"] = target_leech
                    preset_dirty = True
            except Exception:
                pass

        if "desiredRetention" in data and data["desiredRetention"] is not None:
            try:
                ret_val = float(data["desiredRetention"])
                if ret_val > 1.0:
                    ret_val = ret_val / 100.0
                ret_clamped = round(max(0.70, min(0.97, ret_val)), 2)
                cur_ret_raw = conf.get("desiredRetention", conf.get("sm2Retention", 0.90))
                cur_ret = round(float(cur_ret_raw if cur_ret_raw is not None else 0.90), 2)
                if cur_ret != ret_clamped:
                    conf["desiredRetention"] = ret_clamped
                    conf["sm2Retention"] = ret_clamped
                    preset_dirty = True
            except Exception:
                pass

        try:
            if deck_dirty and isinstance(deck_obj, dict):
                col.decks.save(deck_obj)
            if preset_dirty:
                if hasattr(col.decks, "update_config"):
                    col.decks.update_config(conf)
                elif hasattr(col.decks, "save"):
                    col.decks.save(conf)
            if (deck_dirty or preset_dirty) and hasattr(col, "save") and not hasattr(col, "_backend"):
                col.save()
        except Exception as exc:
            return {
                "saved": False,
                "deckId": str(did),
                "error": str(exc) or "Failed to save deck options",
            }

        return {
            "saved": True,
            "deckId": str(did),
            "limitScope": limit_scope if can_save_deck_override else "preset",
            "options": self._serialize_deck_options(col, did),
        }

    _MAX_STUDY_GOALS = 10
    _MAX_STUDY_GOAL_DECKS = 20

    @classmethod
    def normalize_study_goals(cls, raw_goals: Any) -> List[Dict[str, Any]]:
        """Validates, sanitizes, and deduplicates per-profile study countdown goals."""
        if not isinstance(raw_goals, list):
            return []

        import re

        normalized: List[Dict[str, Any]] = []
        seen_ids: set[str] = set()
        seen_pinned = False

        for idx, item in enumerate(raw_goals):
            if len(normalized) >= cls._MAX_STUDY_GOALS:
                break
            if not isinstance(item, dict):
                continue

            title = str(item.get("title") or "").strip()[:40]
            if not title:
                continue

            raw_date = str(item.get("targetDate") if item.get("targetDate") is not None else (item.get("target_date") or "")).strip()
            try:
                parsed_date = datetime.date.fromisoformat(raw_date)
                target_date = parsed_date.isoformat()
            except ValueError:
                continue

            raw_deck_ids = item.get("deckIds")
            if raw_deck_ids is None:
                raw_deck_ids = item.get("deck_ids")
            deck_ids: List[str] = []
            seen_dids: set[str] = set()
            if isinstance(raw_deck_ids, list):
                for raw_did in raw_deck_ids:
                    did_str = str(raw_did or "").strip()
                    if did_str.isdigit() and int(did_str) > 0 and did_str not in seen_dids:
                        seen_dids.add(did_str)
                        deck_ids.append(did_str)
                        if len(deck_ids) >= cls._MAX_STUDY_GOAL_DECKS:
                            break

            raw_buffer = item.get("bufferDays") if item.get("bufferDays") is not None else item.get("buffer_days")
            buffer_days = 7
            if raw_buffer is not None and not isinstance(raw_buffer, bool):
                try:
                    buffer_days = max(0, min(60, int(raw_buffer)))
                except (TypeError, ValueError):
                    buffer_days = 7

            archived = bool(item.get("archived", False))
            pinned = bool(item.get("pinned", False)) and not archived
            if pinned:
                if seen_pinned:
                    pinned = False
                else:
                    seen_pinned = True

            raw_id = str(item.get("id") or "").strip()
            clean_id = re.sub(r"[^A-Za-z0-9_-]", "", raw_id)[:48]
            if not clean_id or clean_id in seen_ids:
                digest = hashlib.sha1(f"{idx}:{title}:{target_date}".encode("utf-8")).hexdigest()[:8]
                clean_id = f"goal_{idx}_{digest}"
                while clean_id in seen_ids:
                    clean_id = f"{clean_id}_x"
            seen_ids.add(clean_id)

            created_at = str(item.get("createdAt") if item.get("createdAt") is not None else (item.get("created_at") or "")).strip()[:32]
            if not created_at:
                created_at = datetime.date.today().isoformat()

            normalized.append({
                "id": clean_id,
                "title": title,
                "targetDate": target_date,
                "deckIds": deck_ids,
                "bufferDays": buffer_days,
                "pinned": pinned,
                "archived": archived,
                "createdAt": created_at,
            })

        return normalized

    @staticmethod
    def _dedupe_bound_root_decks(
        deck_ids: List[str],
        deck_by_id: Dict[str, Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """Deduplicates selected decks into minimal ancestor roots so parent+child never double-count."""
        candidates: List[Dict[str, Any]] = []
        seen: set[str] = set()
        for did in deck_ids:
            d = deck_by_id.get(did)
            if d and did not in seen:
                seen.add(did)
                candidates.append(d)

        if len(candidates) <= 1:
            return candidates

        selected_names = [str(d.get("fullName") or d.get("name") or "") for d in candidates]
        roots: List[Dict[str, Any]] = []
        for idx, d in enumerate(candidates):
            full_name = selected_names[idx]
            has_selected_ancestor = any(
                other_idx != idx
                and bool(other_name)
                and full_name.startswith(other_name + "::")
                for other_idx, other_name in enumerate(selected_names)
            )
            if not has_selected_ancestor:
                roots.append(d)
        return roots

    def _resolve_direct_deck_study_counts(self, col) -> Dict[int, Tuple[int, int]]:
        """Returns direct per-deck (active_total, unseen_new) excluding suspended cards (`queue = -1`)."""
        cached = getattr(self, "_last_direct_deck_study_counts", None)
        if isinstance(cached, dict) and cached:
            return cached
        counts: Dict[int, Tuple[int, int]] = {}
        if col is not None and hasattr(col, "db") and hasattr(col.db, "all"):
            try:
                rows = col.db.all(
                    "SELECT did, "
                    "coalesce(sum(case when queue != -1 then 1 else 0 end), 0), "
                    "coalesce(sum(case when type = 0 and queue != -1 then 1 else 0 end), 0) "
                    "FROM cards GROUP BY did"
                )
                for r in rows or []:
                    if r[0] is not None:
                        act = max(0, int(r[1] or 0))
                        uns = min(act, max(0, int(r[2] or 0)))
                        counts[int(r[0])] = (act, uns)
            except Exception:
                counts = {}
        return counts

    @staticmethod
    def _estimate_finish_date_skipping_vacation(
        today_date: datetime.date,
        study_days_needed: int,
        vac_range: Optional[Tuple[datetime.date, datetime.date]],
    ) -> Optional[datetime.date]:
        """Computes calendar finish date given non-vacation study days needed (`today_date` is day 1)."""
        if study_days_needed <= 0:
            return None
        if vac_range is None:
            offset = study_days_needed - 1
            return None if offset > 36500 else today_date + datetime.timedelta(days=offset)

        v_start, v_end = vac_range
        if v_end < today_date:
            offset = study_days_needed - 1
            return None if offset > 36500 else today_date + datetime.timedelta(days=offset)

        pre_vac_days = max(0, (v_start - today_date).days)
        if study_days_needed <= pre_vac_days:
            offset = study_days_needed - 1
            return None if offset > 36500 else today_date + datetime.timedelta(days=offset)

        eff_vac_start = max(today_date, v_start)
        vac_days_blocked = max(0, (v_end - eff_vac_start).days + 1)
        offset = study_days_needed - 1 + vac_days_blocked
        return None if offset > 36500 else today_date + datetime.timedelta(days=offset)

    def build_study_goals_snapshot(
        self,
        *,
        col: Any,
        cfg: Dict[str, Any],
        decks_list: List[Dict[str, Any]],
        day_boundary: Dict[str, Any],
        is_vacation_active: bool,
        vacation_start: str = "",
        vacation_end: str = "",
    ) -> Dict[str, Any]:
        """Builds normalized study countdown goals enriched with live deck pacing."""
        goals = self.normalize_study_goals((cfg or {}).get("study_goals"))
        logical_date_str = str((day_boundary or {}).get("logicalDate") or "").strip()
        try:
            today_date = datetime.date.fromisoformat(logical_date_str)
        except ValueError:
            today_date = datetime.date.today()
            logical_date_str = today_date.isoformat()

        vac_range: Optional[Tuple[datetime.date, datetime.date]] = None
        if is_vacation_active and vacation_start and vacation_end:
            try:
                v_s = datetime.date.fromisoformat(vacation_start)
                v_e = datetime.date.fromisoformat(vacation_end)
                if v_e >= v_s and v_e >= today_date:
                    vac_range = (v_s, v_e)
            except ValueError:
                vac_range = None

        deck_by_id: Dict[str, Dict[str, Any]] = {}
        preset_members: Dict[str, List[Tuple[str, str]]] = {}
        for d in decks_list or []:
            did_str = str(d.get("id") or "")
            if not did_str:
                continue
            deck_by_id[did_str] = d
            opts = d.get("options") or {}
            p_id = str(opts.get("presetId") or "1")
            full_name = str(d.get("fullName") or d.get("name") or "")
            preset_members.setdefault(p_id, []).append((did_str, full_name))

        direct_counts = self._resolve_direct_deck_study_counts(col)

        def subtree_counts_for(root_deck: Dict[str, Any]) -> Tuple[int, int]:
            root_id = str(root_deck.get("id") or "")
            root_full = str(root_deck.get("fullName") or root_deck.get("name") or "")
            if direct_counts:
                act_sum = 0
                uns_sum = 0
                prefix = f"{root_full}::" if root_full else ""
                for candidate in decks_list or []:
                    c_id = str(candidate.get("id") or "")
                    c_full = str(candidate.get("fullName") or candidate.get("name") or "")
                    if c_id == root_id or (prefix and c_full.startswith(prefix)):
                        try:
                            c_act, c_uns = direct_counts.get(int(c_id), (0, 0))
                        except (TypeError, ValueError):
                            c_act, c_uns = (0, 0)
                        act_sum += c_act
                        uns_sum += c_uns
                return act_sum, uns_sum

            # Fallback for lightweight mock collections without SQLite `cards` rows
            tot = max(0, int(root_deck.get("totalCards") or 0))
            mb = root_deck.get("masteryBreakdown")
            if isinstance(mb, dict):
                est_new = min(tot, max(0, int(round(tot * float(mb.get("new", 0) or 0)))))
                return tot, est_new
            est_new = min(tot, max(0, int(root_deck.get("dueNew") or 0)))
            return tot, est_new

        enriched_goals: List[Dict[str, Any]] = []
        for g in goals:
            target_date = datetime.date.fromisoformat(g["targetDate"])
            days_left = (target_date - today_date).days
            buffer_days = int(g.get("bufferDays", 7))

            if days_left > 0:
                if buffer_days > 0 and days_left > buffer_days:
                    new_card_window_days = days_left - buffer_days
                    in_sprint_buffer = False
                    effective_buffer_days = buffer_days
                else:
                    new_card_window_days = days_left
                    in_sprint_buffer = bool(buffer_days > 0 and days_left <= buffer_days)
                    effective_buffer_days = 0
            else:
                new_card_window_days = 0
                in_sprint_buffer = False
                effective_buffer_days = 0

            vacation_overlap_days = 0
            if new_card_window_days > 0 and vac_range is not None:
                win_start = today_date
                win_end = today_date + datetime.timedelta(days=new_card_window_days - 1)
                ov_start = max(win_start, vac_range[0])
                ov_end = min(win_end, vac_range[1])
                if ov_end >= ov_start:
                    vacation_overlap_days = (ov_end - ov_start).days + 1
            effective_study_days = max(0, new_card_window_days - vacation_overlap_days)

            bound_roots = self._dedupe_bound_root_decks(g.get("deckIds") or [], deck_by_id)
            deck_pacings: List[Dict[str, Any]] = []
            for d in bound_roots:
                did_str = str(d.get("id") or "")
                d_name = str(d.get("name") or "")
                d_full = str(d.get("fullName") or d_name)
                act_total, uns_new = subtree_counts_for(d)
                studied_cnt = max(0, act_total - uns_new)
                studied_pct = round((studied_cnt / act_total) * 100) if act_total > 0 else 0

                opts = d.get("options") or {}
                cur_new = max(0, int(opts.get("newPerDay", 20)))
                preset_id = str(opts.get("presetId") or "1")
                preset_name = str(opts.get("presetName") or "Default")
                shared_names = [
                    name
                    for other_id, name in preset_members.get(preset_id, [])
                    if other_id != did_str
                ]

                if uns_new == 0:
                    d_status = "completed"
                    suggested_new = 0
                    shortfall = 0
                    days_needed: Optional[int] = 0
                elif days_left <= 0:
                    d_status = "passed"
                    suggested_new = cur_new
                    shortfall = uns_new
                    days_needed = math.ceil(uns_new / cur_new) if cur_new > 0 else None
                else:
                    denom_days = max(1, effective_study_days)
                    suggested_new = math.ceil(uns_new / denom_days)
                    days_needed = math.ceil(uns_new / cur_new) if cur_new > 0 else None
                    shortfall = max(0, uns_new - cur_new * effective_study_days)
                    d_status = (
                        "on_track"
                        if (cur_new > 0 and effective_study_days > 0 and shortfall == 0)
                        else "behind"
                    )

                deck_pacings.append({
                    "deckId": did_str,
                    "deckName": d_name,
                    "fullName": d_full,
                    "activeTotal": act_total,
                    "studiedCount": studied_cnt,
                    "unseenNew": uns_new,
                    "studiedPct": studied_pct,
                    "currentNewPerDay": cur_new,
                    "suggestedNewPerDay": suggested_new,
                    "daysNeededAtCurrent": days_needed,
                    "projectedShortfall": shortfall,
                    "status": d_status,
                    "presetId": preset_id,
                    "presetName": preset_name,
                    "isPresetShared": len(shared_names) > 0,
                    "sharedDeckNames": shared_names,
                })

            total_act = sum(item["activeTotal"] for item in deck_pacings)
            total_uns = sum(item["unseenNew"] for item in deck_pacings)
            total_studied = sum(item["studiedCount"] for item in deck_pacings)
            total_studied_pct = round((total_studied / total_act) * 100) if total_act > 0 else 0
            incomplete_pacings = [item for item in deck_pacings if item["unseenNew"] > 0]
            cur_total = sum(
                item["currentNewPerDay"] for item in (incomplete_pacings or deck_pacings)
            )
            total_shortfall = sum(item["projectedShortfall"] for item in deck_pacings)
            if total_shortfall > 0:
                sug_total = sum(
                    max(item["currentNewPerDay"], item["suggestedNewPerDay"])
                    for item in incomplete_pacings
                )
            else:
                sug_total = sum(item["suggestedNewPerDay"] for item in incomplete_pacings)

            est_finish_str: Optional[str] = None
            agg_days_needed: Optional[int] = 0 if total_uns == 0 else None
            review_days_before_exam: Optional[int] = None

            if not deck_pacings:
                agg_status = "unbound"
            elif total_uns == 0:
                agg_status = "completed"
                review_days_before_exam = max(0, days_left)
            else:
                has_zero_limit_pending = any(
                    item["unseenNew"] > 0 and item["currentNewPerDay"] <= 0
                    for item in deck_pacings
                )
                if not has_zero_limit_pending:
                    agg_days_needed = max(
                        int(item["daysNeededAtCurrent"] or 0)
                        for item in deck_pacings
                        if item["unseenNew"] > 0
                    )
                    est_dt = self._estimate_finish_date_skipping_vacation(
                        today_date, agg_days_needed, vac_range
                    )
                    if est_dt is not None:
                        est_finish_str = est_dt.isoformat()
                        if days_left > 0:
                            review_days_before_exam = max(0, (target_date - est_dt).days - 1)

                if days_left <= 0:
                    agg_status = "passed"
                elif in_sprint_buffer:
                    agg_status = "sprint"
                elif total_shortfall == 0 and all(
                    item["status"] in ("completed", "on_track") for item in deck_pacings
                ):
                    agg_status = "on_track"
                else:
                    agg_status = "behind"

            enriched_goals.append({
                **g,
                "daysLeft": days_left,
                "isToday": days_left == 0,
                "isPassed": days_left < 0,
                "pacing": {
                    "hasBoundDecks": len(deck_pacings) > 0,
                    "deckCount": len(deck_pacings),
                    "activeTotal": total_act,
                    "studiedCount": total_studied,
                    "unseenNew": total_uns,
                    "studiedPct": total_studied_pct,
                    "bufferDays": buffer_days,
                    "effectiveBufferDays": effective_buffer_days,
                    "inSprintBuffer": in_sprint_buffer,
                    "newCardWindowDays": new_card_window_days,
                    "vacationOverlapDays": vacation_overlap_days,
                    "effectiveStudyDays": effective_study_days,
                    "currentNewPerDayTotal": cur_total,
                    "suggestedNewPerDayTotal": sug_total,
                    "projectedShortfall": total_shortfall,
                    "daysNeededAtCurrent": agg_days_needed,
                    "estimatedFinishDate": est_finish_str,
                    "reviewDaysBeforeExam": review_days_before_exam,
                    "status": agg_status,
                    "decks": deck_pacings,
                },
            })

        return {
            "logicalDate": logical_date_str,
            "goals": enriched_goals,
        }

    def get_study_goals_snapshot(self) -> Dict[str, Any]:
        """Returns the live profile-scoped study countdown goals and deck pacing snapshot."""
        cfg = self._get_config() or {}
        col = self.col
        if col is None:
            return self.build_study_goals_snapshot(
                col=None,
                cfg=cfg,
                decks_list=[],
                day_boundary=read_day_timing(None),
                is_vacation_active=False,
            )

        refresh_scheduler_if_needed(col)
        day_boundary = read_day_timing(col)
        decks_list = self._build_decks_list(col)
        vacation_cfg = cfg.get("vacation_state", {}) or {}
        is_vacation_active = bool(vacation_cfg.get("active", False))
        if is_vacation_active and vacation_cfg.get("end_date"):
            try:
                v_end = datetime.date.fromisoformat(str(vacation_cfg["end_date"]))
                logical_today = datetime.date.fromisoformat(
                    str(day_boundary.get("logicalDate") or datetime.date.today().isoformat())
                )
                if (v_end - logical_today).days < 0:
                    is_vacation_active = False
            except Exception:
                pass

        return self.build_study_goals_snapshot(
            col=col,
            cfg=cfg,
            decks_list=decks_list,
            day_boundary=day_boundary,
            is_vacation_active=is_vacation_active,
            vacation_start=str(vacation_cfg.get("start_date") or ""),
            vacation_end=str(vacation_cfg.get("end_date") or ""),
        )

    def _build_heatmap_and_streak(self, col, cutoff: int, lang: str = "zh-CN") -> Dict[str, Any]:
        """Calculates 365-day review matrix, per-day accuracy, streak, and 7-day summary metrics."""
        cfg = self._get_config()
        frozen_dates = set(effective_frozen_dates(cfg))

        today_start_sec = cutoff - 86400
        start_365_sec = today_start_sec - (364 * 86400)
        rows = col.db.all(
            "SELECT CAST((id / 1000 - ?) / 86400 AS INT) as day_idx, count(*), "
            "sum(case when ease > 1 then 1 else 0 end) "
            "FROM revlog WHERE id >= ? AND type < 4 AND ease > 0 GROUP BY day_idx",
            start_365_sec,
            start_365_sec * 1000,
        )
        day_map: Dict[int, Dict[str, int]] = {}
        total_year_reviews = 0
        for r in rows:
            d_idx = int(r[0])
            cnt = int(r[1] or 0)
            corr = int(r[2] or 0)
            if 0 <= d_idx <= 365:
                day_map[d_idx] = {"count": cnt, "correct": corr}
                total_year_reviews += cnt

        today_date = datetime.date.fromtimestamp(today_start_sec)
        cells = []
        for i in range(365):
            d = today_date - datetime.timedelta(days=(364 - i))
            d_str = d.isoformat()
            info = day_map.get(i, {"count": 0, "correct": 0})
            cnt = info["count"]
            is_frozen = (d_str in frozen_dates) and (cnt == 0)
            corr = info["correct"]
            acc = round((corr / cnt) * 100) if cnt > 0 else 0
            level = 0 if cnt == 0 else (1 if cnt < 15 else (2 if cnt < 35 else (3 if cnt < 65 else 4)))
            cells.append({
                "date": d_str,
                "count": cnt,
                "accuracy": acc,
                "level": level,
                "isStreakFrozen": is_frozen,
            })

        recent_day_offsets = {
            d_idx - 364
            for d_idx, info in day_map.items()
            if info.get("count", 0) > 0
        }
        older_days_rows = col.db.all(
            "SELECT DISTINCT CAST((id / 1000 - ?) / 86400 AS INT) as d "
            "FROM revlog WHERE id < ? AND type < 4 AND ease > 0",
            today_start_sec,
            start_365_sec * 1000,
        )
        older_day_offsets = {int(r[0]) for r in older_days_rows if r[0] is not None}
        day_set = recent_day_offsets | older_day_offsets
        day_offsets = sorted(day_set)

        def is_day_frozen(d_off: int) -> bool:
            if d_off > 0:
                return False
            d_iso = (today_date + datetime.timedelta(days=d_off)).isoformat()
            return d_iso in frozen_dates

        def is_day_kept(d_off: int) -> bool:
            return d_off in day_set or is_day_frozen(d_off)

        def is_bridge_frozen(start_exclusive: int, end_exclusive: int) -> bool:
            gap = end_exclusive - start_exclusive - 1
            if gap <= 0 or gap > len(frozen_dates):
                return False
            return all(is_day_frozen(k) for k in range(start_exclusive + 1, end_exclusive))

        current_streak = 0
        cursor = 0 if is_day_kept(0) else (-1 if is_day_kept(-1) else None)
        if cursor is not None:
            while is_day_kept(cursor):
                # Frozen days bridge the streak without inflating its count.
                if cursor in day_set:
                    current_streak += 1
                cursor -= 1

        longest_streak = 0
        run = 0
        prev = None
        for d in day_offsets:
            if prev is None or d == prev + 1 or is_bridge_frozen(prev, d):
                run += 1
            else:
                run = 1
            if run > longest_streak:
                longest_streak = run
            prev = d

        week_reviews = sum(day_map.get(364 - i, {"count": 0})["count"] for i in range(7))
        week_correct = sum(day_map.get(364 - i, {"correct": 0})["correct"] for i in range(7))
        prev_week_reviews = sum(day_map.get(364 - i, {"count": 0})["count"] for i in range(7, 14))

        weekday_idx = today_date.weekday()
        week_active_days = sum(
            1
            for i in range(weekday_idx + 1)
            if day_map.get(364 - i, {"count": 0})["count"] > 0
        )

        retention_rate = round((week_correct / week_reviews) * 100) if week_reviews > 0 else 0
        wow_delta_pct: Optional[int] = None
        if prev_week_reviews > 0:
            wow_growth = round(((week_reviews - prev_week_reviews) / prev_week_reviews) * 100)
            wow_delta_pct = wow_growth
            prefix = "较前 7 天 " if lang == "zh-CN" else "vs prev 7d "
            wow_change_str = f"{prefix}+{wow_growth}%" if wow_growth >= 0 else f"{prefix}{wow_growth}%"
        elif week_reviews > 0:
            wow_change_str = "+100%"
        else:
            wow_change_str = "--"

        return {
            "streak": {
                "current": current_streak,
                "longest": max(longest_streak, current_streak),
                "weekActiveDays": week_active_days,
                "weekTotalDays": 7,
            },
            "heatmap": {
                "totalYearReviews": total_year_reviews,
                "weekTotalCards": week_reviews,
                "dailyAverage": round(week_reviews / 7),
                "retentionRate": retention_rate,
                "wowChange": wow_change_str,
                "wowDeltaPct": wow_delta_pct,
                "cells": cells,
            },
        }

    def _build_weekly_rhythm(
        self, col, cutoff: int, avg_sec_per_card: float = 0.0, lang: str = "zh-CN"
    ) -> Dict[str, Any]:
        """Builds the 7-day bar chart data (Monday..Sunday of current week) in a single SQL query."""
        today_start_sec = cutoff - 86400
        today_date = datetime.date.fromtimestamp(today_start_sec)
        weekday_idx = today_date.weekday()
        monday_sec = today_start_sec - (weekday_idx * 86400)
        monday_ms = monday_sec * 1000
        next_monday_ms = (monday_sec + 7 * 86400) * 1000

        week_rows = col.db.all(
            "SELECT CAST((id - ?) / 86400000 AS INT) as d_idx, "
            "count(*), "
            "coalesce(sum(time), 0), "
            "coalesce(sum(case when time > 0 and time < 60000 then time else 0 end), 0), "
            "coalesce(sum(case when time > 0 and time < 60000 then 1 else 0 end), 0) "
            "FROM revlog WHERE id >= ? AND id < ? AND type < 4 AND ease > 0 GROUP BY d_idx",
            monday_ms,
            monday_ms,
            next_monday_ms,
        )
        w_map: Dict[int, Tuple[int, int, int, int]] = {}
        for r in week_rows:
            if r[0] is None:
                continue
            d_i = int(r[0])
            cnt_i = int(r[1] or 0)
            t_ms_i = int(r[2] or 0)
            if len(r) >= 5:
                paced_ms_i = int(r[3] or 0)
                paced_cnt_i = int(r[4] or 0)
            else:
                paced_ms_i = t_ms_i if cnt_i > 0 else 0
                paced_cnt_i = cnt_i if cnt_i > 0 else 0
            w_map[d_i] = (cnt_i, t_ms_i, paced_ms_i, paced_cnt_i)

        labels = self._get_weekday_short_labels(lang)
        days_list = []
        max_session_minutes = 0
        total_week_cnt = 0
        total_week_ms = 0
        paced_ms = 0
        paced_cnt = 0

        for i in range(7):
            cnt, t_ms, p_ms, p_cnt = w_map.get(i, (0, 0, 0, 0))
            total_week_cnt += cnt
            total_week_ms += t_ms
            paced_ms += p_ms
            paced_cnt += p_cnt
            mins = round(t_ms / 60000.0) if t_ms > 0 else 0
            if cnt > 0 and mins == 0:
                mins = 1
            if mins > max_session_minutes:
                max_session_minutes = mins
            days_list.append({
                "label": labels[i],
                "count": cnt,
                "minutes": mins,
                "isToday": i == weekday_idx,
                "date": (today_date - datetime.timedelta(days=(weekday_idx - i))).isoformat(),
            })

        if paced_cnt > 0:
            week_avg_sec = round((paced_ms / paced_cnt) / 1000.0, 1)
        elif total_week_cnt > 0 and total_week_ms > 0:
            week_avg_sec = round((total_week_ms / total_week_cnt) / 1000.0, 1)
        else:
            week_avg_sec = 0.0

        return {
            "days": days_list,
            "avgSecondsPerCard": week_avg_sec,
            "longestSessionMinutes": max_session_minutes,
        }

    def create_deck(self, data: Dict[str, Any]) -> Dict[str, Any]:
        name = (data or {}).get("name", "").strip()
        if not name:
            raise ValueError("Deck name cannot be empty")
        col = self.col
        if col is None:
            return {"id": str(int(time.time() * 1000)), "name": name}
        out = col.decks.add_normal_deck_with_name(name)
        return {"id": str(out.id), "name": name}

    def rename_deck(self, data: Dict[str, Any]) -> Dict[str, Any]:
        deck_id_raw = str(data.get("deckId", ""))
        new_name = str(data.get("name", "")).strip()
        if not new_name:
            raise ValueError("New deck name cannot be empty")
        col = self.col
        if col and deck_id_raw.isdigit():
            did = int(deck_id_raw)
            if "::" not in new_name:
                existing = col.decks.get(did, default=False)
                if existing and "::" in existing.get("name", ""):
                    parent_prefix = existing["name"].rsplit("::", 1)[0]
                    new_name = f"{parent_prefix}::{new_name}"
            col.decks.rename(did, new_name)
        return {"id": deck_id_raw, "name": new_name}

    def delete_deck(self, data: Dict[str, Any]) -> Dict[str, Any]:
        deck_id_raw = str(data.get("deckId", ""))
        col = self.col
        if col and deck_id_raw.isdigit():
            col.decks.remove([int(deck_id_raw)])
        return {"deleted": True, "deckId": deck_id_raw}

    def set_deck_suspended(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Batch-suspends or unsuspends all cards in a deck (and its sub-decks) via official Anki APIs."""
        deck_id_raw = str((data or {}).get("deckId", "")).strip()
        suspended = bool((data or {}).get("suspended", True))
        col = self.col
        if not col or not deck_id_raw.isdigit():
            return {
                "success": False,
                "deckId": deck_id_raw,
                "suspended": suspended,
                "affected": 0,
                "error": "Collection unavailable or invalid deckId",
            }

        did = int(deck_id_raw)
        deck_obj = col.decks.get(did, default=False)
        if not deck_obj:
            return {
                "success": False,
                "deckId": deck_id_raw,
                "suspended": suspended,
                "affected": 0,
                "error": "Deck not found",
            }

        deck_name = str(deck_obj.get("name") or "")
        escaped = deck_name.replace("\\", "\\\\").replace('"', '\\"')
        state_filter = "-is:suspended" if suspended else "is:suspended"
        cids = list(col.find_cards(f'deck:"{escaped}" {state_filter}'))
        if cids:
            if suspended:
                col.sched.suspend_cards(cids)
            else:
                col.sched.unsuspend_cards(cids)
        return {
            "success": True,
            "deckId": deck_id_raw,
            "deckName": deck_name,
            "suspended": suspended,
            "affected": len(cids),
        }

    # ---- Import / Export & System Maintenance Tools ----

    def trigger_native_import(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Invokes Anki's native file import dialog (.apkg / .colpkg / .txt / .csv)."""
        lang = self._resolve_language((data or {}).get("language"))
        mw = self.mw
        triggered = False
        if mw is not None:
            try:
                if hasattr(mw, "onImport"):
                    mw.onImport()
                    triggered = True
                elif hasattr(mw, "on_import"):
                    mw.on_import()
                    triggered = True
                else:
                    try:
                        import aqt.importing
                        if hasattr(aqt.importing, "on_import"):
                            aqt.importing.on_import(mw)
                            triggered = True
                    except ImportError:
                        pass
            except Exception as e:
                return {
                    "success": False,
                    "triggered": False,
                    "error": str(e),
                }
        return {
            "success": True,
            "triggered": triggered,
            "message": (
                "已唤起 Anki 原生导入向导（支持 .apkg / .colpkg / 文本卡片包）"
                if lang == "zh-CN"
                else "Opened native Anki Import dialog (.apkg / .colpkg / text)"
            ),
        }

    def trigger_native_export(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Invokes Anki's native export dialog (.apkg / .colpkg / notes)."""
        lang = self._resolve_language((data or {}).get("language"))
        mw = self.mw
        triggered = False
        if mw is not None:
            try:
                if hasattr(mw, "onExport"):
                    mw.onExport()
                    triggered = True
                elif hasattr(mw, "on_export"):
                    mw.on_export()
                    triggered = True
                else:
                    try:
                        import aqt.exporting
                        if hasattr(aqt.exporting, "on_export"):
                            aqt.exporting.on_export(mw)
                            triggered = True
                    except ImportError:
                        pass
            except Exception as e:
                return {
                    "success": False,
                    "triggered": False,
                    "error": str(e),
                }
        return {
            "success": True,
            "triggered": triggered,
            "message": (
                "已唤起 Anki 原生导出向导（支持导出 .apkg 牌组包或 .colpkg 集合备份）"
                if lang == "zh-CN"
                else "Opened native Anki Export dialog (.apkg / .colpkg)"
            ),
        }

    def _scan_empty_cards(self, col) -> List[Dict[str, Any]]:
        """Scans the collection for empty cards using Anki 26's native `get_empty_cards()` first."""
        if col is None:
            return []

        import re
        empty_items: List[Dict[str, Any]] = []
        seen_cids = set()

        # Priority 1: Authoritative Anki 26 Rust backend check (respects real templates, conditional
        # fields, reverse cards, SVG/media, and case-insensitive Cloze ordinals).
        if hasattr(col, "get_empty_cards"):
            try:
                rep = col.get_empty_cards()
                for note_entry in getattr(rep, "notes", None) or []:
                    nid_str = str(getattr(note_entry, "note_id", "") or "")
                    will_delete_note = bool(getattr(note_entry, "will_delete_note", False))
                    for cid in getattr(note_entry, "card_ids", None) or []:
                        c_int = int(cid)
                        if c_int not in seen_cids:
                            seen_cids.add(c_int)
                            empty_items.append({
                                "cardId": str(c_int),
                                "noteId": nid_str,
                                "willDeleteNote": will_delete_note,
                                "reason": "native_empty",
                            })
                return empty_items
            except Exception:
                pass

        # Priority 2: Legacy Anki native API (`col.empty_cards()`).
        if hasattr(col, "empty_cards"):
            try:
                rep = col.empty_cards()
                native_cids = getattr(rep, "cids", None) or (rep if isinstance(rep, (list, tuple)) else [])
                for cid in native_cids:
                    c_int = int(cid)
                    if c_int not in seen_cids:
                        seen_cids.add(c_int)
                        empty_items.append({"cardId": str(c_int), "noteId": "", "reason": "native_empty"})
                return empty_items
            except Exception:
                pass

        # Fallback heuristic strictly for collections without `get_empty_cards` / `empty_cards`.
        html_tag_re = re.compile(r"<[^>]+>")
        media_tag_re = re.compile(r"<(?:img|svg|audio|video|canvas)\b|\[sound:", flags=re.I)

        if not hasattr(col, "_cards") and hasattr(col, "db") and hasattr(col.db, "all"):
            try:
                cloze_mids = set()
                if hasattr(col, "models") and hasattr(col.models, "all"):
                    for m in col.models.all() or []:
                        if isinstance(m, dict) and int(m.get("type", 0) or 0) == 1 and m.get("id") is not None:
                            cloze_mids.add(int(m["id"]))

                rows = col.db.all(
                    "SELECT c.id, c.nid, c.ord, n.id, n.mid, n.flds "
                    "FROM cards c LEFT JOIN notes n ON c.nid = n.id"
                )
                tag_sub = html_tag_re.sub
                media_search = media_tag_re.search
                for row in rows:
                    c_int = int(row[0])
                    if c_int in seen_cids:
                        continue
                    n_id = row[3]
                    if n_id is None:
                        seen_cids.add(c_int)
                        empty_items.append({"cardId": str(c_int), "noteId": "", "reason": "orphaned_note"})
                        continue
                    flds_raw = str(row[5] or "")
                    first_fld = flds_raw.split("\x1f", 1)[0].strip()
                    if not first_fld:
                        seen_cids.add(c_int)
                        empty_items.append({
                            "cardId": str(c_int),
                            "noteId": str(n_id),
                            "reason": "empty_front",
                        })
                        continue
                    if "<" in first_fld:
                        front_plain = tag_sub("", first_fld).strip()
                        if not front_plain and not media_search(first_fld):
                            seen_cids.add(c_int)
                            empty_items.append({
                                "cardId": str(c_int),
                                "noteId": str(n_id),
                                "reason": "empty_front",
                            })
                            continue
                    mid_val = int(row[4] or 0)
                    if mid_val in cloze_mids:
                        target_ord = int(row[2] or 0) + 1
                        if not re.search(rf"\{{\{{c{target_ord}::", flds_raw, flags=re.I):
                            seen_cids.add(c_int)
                            empty_items.append({
                                "cardId": str(c_int),
                                "noteId": str(n_id),
                                "reason": f"missing_c{target_ord}",
                            })
                return empty_items
            except Exception:
                pass

        all_cids = list(col.find_cards("")) if hasattr(col, "find_cards") else []
        for cid in all_cids:
            c_int = int(cid)
            if c_int in seen_cids:
                continue
            try:
                card = col.get_card(c_int)
                if card is None:
                    continue
                note = col.get_note(card.nid) if hasattr(col, "get_note") else card.note()
                if note is None:
                    seen_cids.add(c_int)
                    empty_items.append({"cardId": str(c_int), "noteId": "", "reason": "orphaned_note"})
                    continue

                flds_dict = dict(note.items())
                flds_vals = list(flds_dict.values())
                front_raw = (flds_vals[0] if flds_vals else "").strip()
                front_plain = html_tag_re.sub("", front_raw).strip()
                has_img_or_sound = bool(media_tag_re.search(front_raw))

                model = note.note_type() if hasattr(note, "note_type") else {"type": 0}
                is_cloze = bool(model and model.get("type") == 1)

                if not front_plain and not has_img_or_sound:
                    seen_cids.add(c_int)
                    empty_items.append({
                        "cardId": str(c_int),
                        "noteId": str(note.id),
                        "reason": "empty_front",
                    })
                elif is_cloze:
                    target_ord = int(getattr(card, "ord", 0) or 0) + 1
                    all_text = "\n".join(flds_vals)
                    if not re.search(rf"\{{\{{c{target_ord}::", all_text, flags=re.I):
                        seen_cids.add(c_int)
                        empty_items.append({
                            "cardId": str(c_int),
                            "noteId": str(note.id),
                            "reason": f"missing_c{target_ord}",
                        })
            except Exception:
                continue

        return empty_items

    def _scan_media_health(self, col) -> Dict[str, Any]:
        """Scans `collection.media` health via native `col.media.check()` with `_`-prefix asset protection."""
        import os
        import re
        import urllib.parse

        media_dir = ""
        if col is not None and hasattr(col, "media") and hasattr(col.media, "dir"):
            try:
                media_dir = str(col.media.dir() or "")
            except Exception:
                media_dir = ""

        disk_files = set()
        if media_dir and os.path.isdir(media_dir):
            try:
                for fname in os.listdir(media_dir):
                    # Anki reserves leading '.' for system files and leading '_' for template/CSS assets.
                    if fname.startswith(".") or fname.startswith("_"):
                        continue
                    full_p = os.path.join(media_dir, fname)
                    if os.path.isfile(full_p):
                        disk_files.add(fname)
            except Exception:
                pass

        # Priority 1: Authoritative Anki 26 Rust media check (parses templates, CSS, SVG, HTML5, `_` assets).
        if col is not None and hasattr(col, "media") and hasattr(col.media, "check"):
            try:
                resp = col.media.check()
                unused_list = sorted(
                    str(f)
                    for f in (getattr(resp, "unused", None) or [])
                    if str(f) and not str(f).startswith(("_", "."))
                )
                missing_list = sorted(
                    str(f) for f in (getattr(resp, "missing", None) or []) if str(f)
                )
                total_files = len(disk_files)
                referenced_count = max(0, total_files - len(unused_list))
                return {
                    "mediaDir": media_dir,
                    "totalFiles": total_files,
                    "referencedCount": referenced_count,
                    "unusedCount": len(unused_list),
                    "missingCount": len(missing_list),
                    "unusedFiles": unused_list[:25],
                    "missingFiles": missing_list[:25],
                    "_allUnusedFiles": unused_list,
                }
            except Exception:
                pass

        referenced_files = set()
        if col is not None and hasattr(col, "db") and hasattr(col.db, "all"):
            try:
                rows = col.db.all("SELECT flds FROM notes")
                attr_media_re = re.compile(
                    r'<(?:img|audio|video|source|track|object|embed|image)\b[^>]*?'
                    r'\b(?:src|data|href|xlink:href)\s*=\s*(?:(["\'])([^"\']+)\1|([^\s>"\']+))',
                    flags=re.I,
                )
                data_media_re = re.compile(r'\bdata-anki-media\s*=\s*(["\'])([^"\']+)\1', flags=re.I)
                css_url_re = re.compile(r'url\(\s*["\']?([^"\')\s]+)["\']?\s*\)', flags=re.I)
                snd_re = re.compile(r"\[sound:([^\]]+)\]")

                def _record_ref(raw_val: str) -> None:
                    val = raw_val.strip()
                    if not val or val.startswith(("http://", "https://", "data:", "#")):
                        return
                    clean_name = os.path.basename(urllib.parse.unquote(val.split("?", 1)[0].split("#", 1)[0]))
                    if clean_name:
                        referenced_files.add(clean_name)

                for r in rows:
                    flds_str = str(r[0] or "")
                    for m in attr_media_re.finditer(flds_str):
                        _record_ref(m.group(2) or m.group(3) or "")
                    for m in data_media_re.finditer(flds_str):
                        _record_ref(m.group(2) or "")
                    for m in css_url_re.finditer(flds_str):
                        _record_ref(m.group(1) or "")
                    for m in snd_re.finditer(flds_str):
                        _record_ref(m.group(1) or "")
            except Exception:
                pass

        unused_list = sorted(disk_files - referenced_files)
        missing_list = sorted(referenced_files - disk_files)

        return {
            "mediaDir": media_dir,
            "totalFiles": len(disk_files),
            "referencedCount": len(referenced_files),
            "unusedCount": len(unused_list),
            "missingCount": len(missing_list),
            "unusedFiles": unused_list[:25],
            "missingFiles": missing_list[:25],
            "_allUnusedFiles": unused_list,
        }

    def run_maintenance_action(self, data: Dict[str, Any] = None) -> Dict[str, Any]:
        """Executes in-app system maintenance diagnostics and cleanup."""
        data = data or {}
        tool_type = str(data.get("toolType", "check_db") or "check_db").strip()
        lang = self._resolve_language(data.get("language"))
        col = self.col
        mw = self.mw

        if tool_type == "open_native_tool":
            target = str(data.get("target", "") or "").strip()
            triggered = False
            if mw is not None:
                try:
                    if target == "check_db" and hasattr(mw, "onCheckDB"):
                        mw.onCheckDB()
                        triggered = True
                    elif target == "empty_cards" and hasattr(mw, "onEmptyCards"):
                        mw.onEmptyCards()
                        triggered = True
                    elif target == "check_media" and hasattr(mw, "onMediaCheck"):
                        mw.onMediaCheck()
                        triggered = True
                except Exception:
                    pass
            return {"success": True, "toolType": tool_type, "target": target, "triggered": triggered}

        if col is None:
            return {
                "success": False,
                "toolType": tool_type,
                "error": "Collection unavailable",
            }

        if tool_type == "check_db":
            integrity_str = "ok"
            try:
                if hasattr(col, "db") and hasattr(col.db, "scalar"):
                    integrity_str = str(col.db.scalar("PRAGMA quick_check") or "ok")
                elif hasattr(col, "db") and hasattr(col.db, "first"):
                    r = col.db.first("PRAGMA quick_check")
                    integrity_str = str(r[0] if r else "ok")
                if hasattr(col, "db") and hasattr(col.db, "execute"):
                    col.db.execute("ANALYZE")
            except Exception as e:
                integrity_str = f"checked ({e})"

            c_row = col.db.first("SELECT count(*) FROM cards") if hasattr(col, "db") else (0,)
            n_row = col.db.first("SELECT count(*) FROM notes") if hasattr(col, "db") else (0,)
            r_row = col.db.first("SELECT count(*) FROM revlog WHERE type < 4 AND ease > 0") if hasattr(col, "db") else (0,)

            card_cnt = int(c_row[0] or 0) if c_row else 0
            note_cnt = int(n_row[0] or 0) if n_row else 0
            rev_cnt = int(r_row[0] or 0) if r_row else 0
            is_healthy = integrity_str.lower() == "ok"

            return {
                "success": True,
                "toolType": "check_db",
                "status": "ok" if is_healthy else "warning",
                "integrityResult": integrity_str,
                "cardCount": card_cnt,
                "noteCount": note_cnt,
                "revlogCount": rev_cnt,
                "message": (
                    f"数据库完整性校验通过（OK）：共 {card_cnt} 张卡片、{note_cnt} 条笔记、{rev_cnt} 条有效复习记录，已完成索引优化"
                    if lang == "zh-CN"
                    else f"Database check passed ({integrity_str}): {card_cnt} cards, {note_cnt} notes, {rev_cnt} reviews optimized."
                ),
            }

        if tool_type == "check_empty_cards":
            empty_items = self._scan_empty_cards(col)
            cnt = len(empty_items)
            return {
                "success": True,
                "toolType": "check_empty_cards",
                "emptyCount": cnt,
                "emptyCards": empty_items[:30],
                "message": (
                    (f"扫描完成：发现 {cnt} 张空白或缺失挖空序号的卡片，可一键清理" if cnt > 0 else "扫描完成：当前集合没有空白卡片或失效挖空卡")
                    if lang == "zh-CN"
                    else (f"Found {cnt} empty cards ready to clean." if cnt > 0 else "No empty cards found.")
                ),
            }

        if tool_type == "clean_empty_cards":
            empty_items = self._scan_empty_cards(col)
            cids_to_remove = [int(item["cardId"]) for item in empty_items if str(item.get("cardId", "")).isdigit()]
            removed_cnt = 0
            if cids_to_remove:
                try:
                    if hasattr(col, "remove_cards_and_orphaned_notes"):
                        op_res = col.remove_cards_and_orphaned_notes(cids_to_remove)
                        removed_cnt = int(getattr(op_res, "count", len(cids_to_remove)) or len(cids_to_remove))
                    elif hasattr(col, "rem_cards"):
                        col.rem_cards(cids_to_remove)
                        removed_cnt = len(cids_to_remove)
                    elif hasattr(col, "remove_notes"):
                        # Test-double fallback: remove only notes whose cards are all empty (never raw SQL).
                        cid_set = set(cids_to_remove)
                        nids_to_remove: List[int] = []
                        seen_nids = set()
                        for item in empty_items:
                            nid_raw = str(item.get("noteId") or "")
                            if not nid_raw.isdigit():
                                continue
                            nid_int = int(nid_raw)
                            if nid_int in seen_nids:
                                continue
                            seen_nids.add(nid_int)
                            try:
                                note_obj = col.get_note(nid_int) if hasattr(col, "get_note") else None
                                note_cids = (
                                    [int(c) for c in note_obj.card_ids()]
                                    if note_obj is not None and hasattr(note_obj, "card_ids")
                                    else []
                                )
                                if not note_cids or set(note_cids).issubset(cid_set):
                                    nids_to_remove.append(nid_int)
                            except Exception:
                                continue
                        if nids_to_remove:
                            col.remove_notes(nids_to_remove)
                            removed_cnt = len(cids_to_remove)
                    else:
                        return {
                            "success": False,
                            "toolType": "clean_empty_cards",
                            "error": "Collection does not expose native empty-card removal API",
                        }
                except Exception as exc:
                    return {
                        "success": False,
                        "toolType": "clean_empty_cards",
                        "error": str(exc) or "Failed to remove empty cards",
                    }
            return {
                "success": True,
                "toolType": "clean_empty_cards",
                "removedCount": removed_cnt,
                "emptyCount": 0,
                "message": (
                    f"已成功清理 {removed_cnt} 张空白/失效卡片"
                    if lang == "zh-CN"
                    else f"Cleaned {removed_cnt} empty cards."
                ),
            }

        if tool_type == "check_media":
            report = self._scan_media_health(col)
            unused_cnt = report["unusedCount"]
            missing_cnt = report["missingCount"]
            total_f = report["totalFiles"]
            return {
                "success": True,
                "toolType": "check_media",
                "totalFiles": total_f,
                "referencedCount": report["referencedCount"],
                "unusedCount": unused_cnt,
                "missingCount": missing_cnt,
                "unusedFiles": report["unusedFiles"],
                "missingFiles": report["missingFiles"],
                "message": (
                    f"媒体库扫描完成：共 {total_f} 个文件，未引用冗余文件 {unused_cnt} 个，缺失引用 {missing_cnt} 个"
                    if lang == "zh-CN"
                    else f"Media check complete: {total_f} files, {unused_cnt} unused, {missing_cnt} missing."
                ),
            }

        if tool_type == "clean_unused_media":
            import os
            report = self._scan_media_health(col)
            unused_all = [
                f
                for f in report.get("_allUnusedFiles", [])
                if isinstance(f, str)
                and f
                and not f.startswith(("_", "."))
                and os.path.basename(f) == f
            ]
            media_dir = report.get("mediaDir", "")
            removed_cnt = 0
            if unused_all:
                if col is not None and hasattr(col, "media") and hasattr(col.media, "trash_files"):
                    try:
                        col.media.trash_files(unused_all)
                        removed_cnt = len(unused_all)
                    except Exception as exc:
                        return {
                            "success": False,
                            "toolType": "clean_unused_media",
                            "error": str(exc) or "Failed to trash unused media files",
                        }
                elif media_dir and os.path.isdir(media_dir):
                    base_dir = Path(media_dir).resolve()
                    for fname in unused_all:
                        try:
                            target = (base_dir / fname).resolve()
                            if target.parent == base_dir and target.is_file() and not target.is_symlink():
                                target.unlink()
                                removed_cnt += 1
                        except Exception:
                            pass
            return {
                "success": True,
                "toolType": "clean_unused_media",
                "removedCount": removed_cnt,
                "unusedCount": 0,
                "message": (
                    f"已清理 {removed_cnt} 个未引用的冗余媒体文件"
                    if lang == "zh-CN"
                    else f"Cleaned {removed_cnt} unused media files."
                ),
            }

        return {
            "success": False,
            "toolType": tool_type,
            "error": f"Unknown maintenance toolType: {tool_type}",
        }

    @staticmethod
    def _get_greeting(hour: int, lang: str = "zh-CN") -> str:
        slot = 0 if 5 <= hour < 12 else (1 if 12 <= hour < 18 else 2)
        greetings = {
            "zh-CN": ("上午好", "下午好", "晚上好"),
            "zh-TW": ("早安", "午安", "晚安"),
            "en": ("Good morning", "Good afternoon", "Good evening"),
            "ja": ("おはようございます", "こんにちは", "こんばんは"),
            "ko": ("좋은 아침입니다", "안녕하세요", "좋은 저녁입니다"),
            "es": ("Buenos días", "Buenas tardes", "Buenas noches"),
            "fr": ("Bonjour", "Bon après-midi", "Bonsoir"),
            "de": ("Guten Morgen", "Guten Tag", "Guten Abend"),
            "ru": ("Доброе утро", "Добрый день", "Добрый вечер"),
            "pt-BR": ("Bom dia", "Boa tarde", "Boa noite"),
            "it": ("Buongiorno", "Buon pomeriggio", "Buonasera"),
            "ar": ("صباح الخير", "مساء الخير", "مساء الخير"),
            "vi": ("Chào buổi sáng", "Chào buổi chiều", "Chào buổi tối"),
            "tr": ("Günaydın", "İyi günler", "İyi akşamlar"),
            "pl": ("Dzień dobry", "Dzień dobry", "Dobry wieczór"),
            "nl": ("Goedemorgen", "Goedemiddag", "Goedenavond"),
        }
        return greetings.get(lang, greetings["en"])[slot]

    @staticmethod
    def _get_weekday_short_labels(lang: str = "zh-CN") -> List[str]:
        table = {
            "zh-CN": ["一", "二", "三", "四", "五", "六", "日"],
            "zh-TW": ["一", "二", "三", "四", "五", "六", "日"],
            "ja": ["月", "火", "水", "木", "金", "土", "日"],
            "ko": ["월", "화", "수", "목", "금", "토", "일"],
            "es": ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"],
            "fr": ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"],
            "de": ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"],
            "ru": ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
            "pt-BR": ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"],
            "it": ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"],
            "ar": ["إثن", "ثلا", "أرب", "خمي", "جمع", "سبت", "أحد"],
            "vi": ["T2", "T3", "T4", "T5", "T6", "T7", "CN"],
            "tr": ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"],
            "pl": ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Ndz"],
            "nl": ["Ma", "Di", "Wo", "Do", "Vr", "Za", "Zo"],
        }
        return table.get(lang, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])

    @staticmethod
    def _format_date_display(dt: datetime.datetime, lang: str = "zh-CN") -> str:
        if lang == "zh-CN":
            weekdays = ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"]
            return f"{dt.month}月{dt.day}日 {weekdays[dt.weekday()]}"
        if lang == "zh-TW":
            weekdays = ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"]
            return f"{dt.month}月{dt.day}日 {weekdays[dt.weekday()]}"
        if lang == "ja":
            weekdays = ["月曜日", "火曜日", "水曜日", "木曜日", "金曜日", "土曜日", "日曜日"]
            return f"{dt.month}月{dt.day}日 ({weekdays[dt.weekday()]})"
        if lang == "ko":
            weekdays = ["월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일"]
            return f"{dt.month}월 {dt.day}일 {weekdays[dt.weekday()]}"
        short_wd = DeckService._get_weekday_short_labels(lang)[dt.weekday()]
        if lang == "en":
            return dt.strftime("%b %d, %A")
        return f"{dt.day:02d}/{dt.month:02d} · {short_wd}"

    @staticmethod
    def _empty_advanced_stats(lang: str = "zh-CN", deck_id: str = "all", period: str = "30d") -> Dict[str, Any]:
        today_label = "今天" if lang == "zh-CN" else "Today"
        period_days_map: Dict[str, Optional[int]] = {"7d": 7, "30d": 30, "90d": 90, "all": None}
        p_key = period if period in period_days_map else "30d"
        p_days = period_days_map[p_key]
        gran_map = {"7d": "day", "30d": "3day", "90d": "week", "all": "month"}

        def empty_tr():
            return {
                "young": {"pass": 0, "total": 0, "rate": 0.0},
                "mature": {"pass": 0, "total": 0, "rate": 0.0},
                "overall": {"pass": 0, "total": 0, "rate": 0.0},
            }

        return {
            "maturityBreakdown": {
                "newCards": 0,
                "learning": 0,
                "young": 0,
                "mature": 0,
                "suspended": 0,
                "buried": 0,
                "total": 0,
            },
            "forecast30d": [
                {
                    "dayOffset": i,
                    "label": today_label if i == 0 else f"+{i}d",
                    "total": 0,
                    "mature": 0,
                    "young": 0,
                }
                for i in range(30)
            ],
            "retentionCurve": [
                {
                    "period": today_label if i == 9 else f"-{(9 - i) * 3}d",
                    "retentionRate": 0.0,
                    "lapseRate": 0.0,
                    "reviews": 0,
                }
                for i in range(10)
            ],
            "retentionGranularity": gran_map[p_key],
            "hourlyDistribution": [
                {"hour": f"{h:02d}:00", "count": 0, "accuracy": 0}
                for h in range(24)
            ],
            "answerButtons": {
                "again": 0,
                "hard": 0,
                "good": 0,
                "easy": 0,
                "total": 0,
                "young": {"pass": 0, "total": 0, "rate": 0.0},
                "mature": {"pass": 0, "total": 0, "rate": 0.0},
            },
            "trueRetention": {
                "last30d": empty_tr(),
                "allTime": empty_tr(),
                "selectedPeriod": empty_tr(),
            },
            "dailyLoad": 0.0,
            "deckComparison": [],
            "summary": {
                "deckId": deck_id,
                "period": p_key,
                "periodDays": p_days,
                "reviewsInPeriod": 0,
                "reviewsPrevPeriod": None if p_days is None else 0,
                "focusMinutesInPeriod": 0,
                "newlyMaturedInPeriod": 0,
                "newlyMatured7d": 0,
                "newlyMatured30d": 0,
                "reviewsThisWeek": 0,
                "reviewsLastWeek": 0,
                "focusMinutesThisWeek": 0,
                "desiredRetention": None,
                "bestHour": None,
            },
        }

    @classmethod
    def _empty_dashboard(
        cls,
        lang: str,
        profile_name: str,
        env_info: Dict[str, str],
        cfg: Dict[str, Any],
        avatars_dir: Optional[Union[str, Path]] = None,
    ) -> Dict[str, Any]:
        now = datetime.datetime.now()
        labels = cls._get_weekday_short_labels(lang)
        day_boundary = read_day_timing(None)
        empty_goals = cls(lambda: None, config_getter=lambda: cfg).build_study_goals_snapshot(
            col=None,
            cfg=cfg,
            decks_list=[],
            day_boundary=day_boundary,
            is_vacation_active=False,
        )
        return {
            "userName": profile_name,
            "profileName": "",
            "greeting": cls._get_greeting(now.hour, lang),
            "dateDisplay": cls._format_date_display(now, lang),
            "dayBoundary": day_boundary,
            "studyGoals": empty_goals,
            "synced": False,
            "syncedAt": 0,
            "language": lang,
            "envInfo": env_info,
            "preferences": {
                "theme": cls._normalize_theme_mode(cfg.get("theme")),
                "accentColor": cfg.get("accent_color", "indigo"),
                "language": cfg.get("language", "auto"),
                "customNickname": cfg.get("custom_nickname", ""),
                "customAvatar": resolve_custom_avatar(cfg, avatars_dir=avatars_dir),
                "collapsedDeckIds": cfg.get("collapsed_deck_ids", []),
                "deckOrderIds": cfg.get("deck_order_ids", []),
                "sidebarCollapsed": cls._coerce_bool(cfg.get("sidebar_collapsed"), False),
                "compatMode": cls._resolve_compat_mode(cfg),
                "sandboxNoteTypeIds": [str(x) for x in (cfg.get("sandbox_notetype_ids") or [])],
                "showShortcutHints": bool(cfg.get("show_shortcut_hints", False)),
                "showIllustrations": cls._resolve_show_illustrations(cfg),
                "showDashboardTips": cls._resolve_show_dashboard_tips(cfg),
                "tipsHiddenOn": str(cfg.get("dashboard_tips_hidden_on") or "").strip(),
                "autoPlayFrontAudio": cls._normalize_review_audio_prefs(cfg)[0],
                "autoPlayBackAudio": cls._normalize_review_audio_prefs(cfg)[1],
                "cardAudioVolume": cls._normalize_audio_volume_prefs(cfg)[0],
                "reviewSwipeGestures": cls._resolve_review_swipe_gestures(cfg),
                "reviewSwipeLeftAction": cls._normalize_review_swipe_actions(cfg)[0],
                "reviewSwipeRightAction": cls._normalize_review_swipe_actions(cfg)[1],
                "mcqShuffleOptions": cls._normalize_mcq_prefs(cfg)[0],
                "reviewFeedbackSound": cls._normalize_mcq_prefs(cfg)[1],
                "reviewFeedbackSoundVolume": cls._normalize_audio_volume_prefs(cfg)[1],
                "showReviewRatingToast": cls._coerce_bool(
                    cfg.get("show_review_rating_toast", True), True
                ),
                "showReviewMilestones": cls._coerce_bool(
                    cfg.get("show_review_milestones", True), True
                ),
                "cardPaperStyle": cls._normalize_card_paper_style(cfg),
                "zenSoundEnabled": cls._normalize_zen_audio_prefs(cfg)[0],
                "zenSfxVolume": cls._normalize_zen_audio_prefs(cfg)[1],
                "zenAmbienceVolume": cls._normalize_zen_audio_prefs(cfg)[2],
                "zenAmbience": cls._normalize_zen_audio_prefs(cfg)[3],
                "supportPrompt": cls._normalize_support_prompt(cfg),
                "lastSeenWhatsNewId": cls._normalize_whats_new_id(cfg),
                "onboardingCompletedId": cls._normalize_onboarding_id(cfg),
                "quickGuideSeen": cls._coerce_bool(cfg.get("quick_guide_seen", False), False),
                "studyGoalHintSeen": cls._resolve_study_goal_hint_seen(cfg),
                "debugMode": bool(cfg.get("debug_mode", False)),
            },
            "vacation": {
                "isActive": False,
                "startDate": "",
                "endDate": "",
                "days": 0,
                "remainingDays": 0,
                "reason": "",
                "freezeNewCards": True,
                "frozenDates": [],
                "shiftedCardCount": 0,
                "createdAt": "",
            },
            "backlog": {
                "totalDue": 0,
                "overdueCount": 0,
                "hasAvalanche": False,
                "suggestedDays": 7,
            },
            "easyDays": summarize_collection_easy_days(None),
            "upcomingPeak": None,
            "lastRescueReceipt": cfg.get("last_rescue_receipt"),
            "todayStats": {
                "completed": 0,
                "totalTodayWorkload": 0,
                "dailyGoal": 0,
                "remainingForGoal": 0,
                "estimatedMinutes": 0,
                "dueReview": 0,
                "dueNew": 0,
                "totalPending": 0,
                "correctRateToday": 0,
            },
            "streak": {
                "current": 0,
                "longest": 0,
                "weekActiveDays": 0,
                "weekTotalDays": 7,
            },
            "decks": [],
            "currentDeckId": None,
            "heatmap": {
                "totalYearReviews": 0,
                "weekTotalCards": 0,
                "dailyAverage": 0,
                "retentionRate": 0,
                "wowChange": "--",
                "wowDeltaPct": None,
                "cells": [
                    {
                        "date": (now.date() - datetime.timedelta(days=(364 - i))).isoformat(),
                        "count": 0,
                        "accuracy": 0,
                        "level": 0,
                    }
                    for i in range(365)
                ],
            },
            "weeklyRhythm": {
                "days": [
                    {"label": labels[i], "count": 0, "minutes": 0, "isToday": i == now.weekday(), "date": ""}
                    for i in range(7)
                ],
                "avgSecondsPerCard": 0.0,
                "longestSessionMinutes": 0,
            },
            "advancedStats": cls._empty_advanced_stats(lang),
        }

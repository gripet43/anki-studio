# -*- coding: utf-8 -*-
"""Tests for First-Launch Onboarding state seeding, global persistence, and clean packaging."""

from __future__ import annotations

import json
import shutil
import tempfile
import unittest
import zipfile
from pathlib import Path
from types import SimpleNamespace

from _addon_bootstrap import ensure_importable  # noqa: E402

ensure_importable()

from anki_modern_os.bridge.profile_config import (  # noqa: E402
    PROFILE_SCOPED_KEYS,
    read_profile_scoped_config,
    write_profile_scoped_config,
)
from anki_modern_os.bridge.router import BridgeRouter  # noqa: E402
from anki_modern_os.scripts import build_ankiaddon  # noqa: E402


def _make_router(raw_store: dict, profile_name: str = "Profile A"):
    mw = SimpleNamespace(pm=SimpleNamespace(name=profile_name))

    def write_raw(next_raw: dict) -> None:
        raw_store.clear()
        raw_store.update(next_raw)

    def read_cfg() -> dict:
        return read_profile_scoped_config(raw_store, mw=mw)

    def write_cfg(patch: dict) -> dict:
        return write_profile_scoped_config(raw_store, patch, mw=mw, raw_writer=write_raw)

    router = BridgeRouter(
        col_getter=lambda: None,
        mw_getter=lambda: mw,
        config_getter=read_cfg,
        config_writer=write_cfg,
    )
    return router, mw


class TestOnboardingSeedingAndPackaging(unittest.TestCase):
    def test_fresh_install_seeds_pending_before_analytics_and_roundtrips(self) -> None:
        self.assertNotIn("onboarding_completed_id", PROFILE_SCOPED_KEYS)
        raw_store: dict = {
            "theme": "auto",
            "accent_color": "indigo",
            "onboarding_completed_id": "",
        }
        router, _ = _make_router(raw_store, "Fresh Profile")

        dash = router.action_get_dashboard({})
        self.assertEqual(dash["preferences"]["onboardingCompletedId"], "pending")
        self.assertEqual(raw_store.get("onboarding_completed_id"), "pending")

        # Subsequent analytics_start writes analytics_install_id; onboarding stays 'pending'
        router.action_analytics_start({"locale": "zh-CN"})
        self.assertTrue(bool(raw_store.get("analytics_install_id")))
        dash_again = router.action_get_dashboard({})
        self.assertEqual(dash_again["preferences"]["onboardingCompletedId"], "pending")

        # Completing onboarding writes 'v1' globally across profiles
        saved = router.action_save_preferences(
            {
                "onboardingCompletedId": "v1",
                "lastSeenWhatsNewId": "1.8-highlights",
            }
        )
        self.assertTrue(saved["saved"])
        self.assertEqual(saved["preferences"]["onboardingCompletedId"], "v1")
        self.assertEqual(raw_store.get("onboarding_completed_id"), "v1")

        mw_b = SimpleNamespace(pm=SimpleNamespace(name="Profile B"))
        cfg_b = read_profile_scoped_config(raw_store, mw=mw_b)
        self.assertEqual(cfg_b.get("onboarding_completed_id"), "v1")

    def test_upgrading_existing_users_seed_legacy_without_interruption(self) -> None:
        footprint_cases = [
            {"analytics_install_id": "abc123def456"},
            {"last_seen_whats_new_id": "1.8-highlights"},
            {"support_prompt": {"status": "snoozed", "prompt_count": 1}},
            {"profile_states": {"11": {"study_goals": [{"id": "g1"}]}}},
        ]
        for idx, extra in enumerate(footprint_cases):
            with self.subTest(case=idx, extra=extra):
                raw_store = {"theme": "auto", **extra}
                router, _ = _make_router(raw_store, "11")
                dash = router.action_get_dashboard({})
                self.assertEqual(dash["preferences"]["onboardingCompletedId"], "legacy")
                self.assertEqual(raw_store.get("onboarding_completed_id"), "legacy")
                self.assertEqual(router.action_get_preferences({})["onboardingCompletedId"], "legacy")

    def test_default_config_and_clean_package_reset_onboarding_id(self) -> None:
        addon_root = Path(build_ankiaddon.ADDON_ROOT)
        default_cfg_path = addon_root / "config.default.json"
        default_cfg = json.loads(default_cfg_path.read_text(encoding="utf-8"))
        self.assertEqual(default_cfg.get("onboarding_completed_id"), "")

        with tempfile.TemporaryDirectory(prefix="anki_pkg_ob_") as td:
            root = Path(td)
            shutil.copy2(addon_root / "__init__.py", root / "__init__.py")
            shutil.copy2(addon_root / "manifest.json", root / "manifest.json")
            dirty_cfg = dict(default_cfg)
            dirty_cfg["onboarding_completed_id"] = "v1"
            (root / "config.default.json").write_text(
                json.dumps(dirty_cfg, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            shutil.copy2(addon_root / "config.md", root / "config.md")
            (root / "bridge").mkdir()
            (root / "bridge" / "__init__.py").write_text("", encoding="utf-8")
            (root / "web").mkdir()
            (root / "web" / "index.html").write_text("<html></html>", encoding="utf-8")

            out_zip = root / "anki_modern_os.ankiaddon"
            orig_root, orig_out = build_ankiaddon.ADDON_ROOT, build_ankiaddon.OUTPUT_ARCHIVE
            build_ankiaddon.ADDON_ROOT, build_ankiaddon.OUTPUT_ARCHIVE = root, out_zip
            try:
                build_ankiaddon.create_ankiaddon_package()
            finally:
                build_ankiaddon.ADDON_ROOT, build_ankiaddon.OUTPUT_ARCHIVE = orig_root, orig_out

            with zipfile.ZipFile(out_zip) as zf:
                shipped_cfg = json.loads(zf.read("config.json"))
                self.assertEqual(shipped_cfg.get("onboarding_completed_id"), "")


if __name__ == "__main__":
    unittest.main()

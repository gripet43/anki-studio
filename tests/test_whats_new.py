# -*- coding: utf-8 -*-
"""Tests for global last_seen_whats_new_id persistence, sanitization & clean packaging."""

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

from anki_modern_os.bridge.deck_service import DeckService  # noqa: E402
from anki_modern_os.bridge.profile_config import (  # noqa: E402
    PROFILE_SCOPED_KEYS,
    read_profile_scoped_config,
    write_profile_scoped_config,
)
from anki_modern_os.bridge.router import BridgeRouter  # noqa: E402
from anki_modern_os.scripts import build_ankiaddon  # noqa: E402


class TestWhatsNewConfigAndPackaging(unittest.TestCase):
    def test_last_seen_whats_new_id_is_global_and_roundtrips(self) -> None:
        self.assertNotIn("last_seen_whats_new_id", PROFILE_SCOPED_KEYS)

        raw_store: dict = {}

        def write_raw(next_raw: dict) -> None:
            raw_store.clear()
            raw_store.update(next_raw)

        mw_a = SimpleNamespace(pm=SimpleNamespace(name="Profile A"))
        mw_b = SimpleNamespace(pm=SimpleNamespace(name="Profile B"))

        def read_a() -> dict:
            return read_profile_scoped_config(raw_store, mw=mw_a)

        def write_a(patch: dict) -> dict:
            return write_profile_scoped_config(raw_store, patch, mw=mw_a, raw_writer=write_raw)

        router = BridgeRouter(
            col_getter=lambda: None,
            mw_getter=lambda: mw_a,
            config_getter=read_a,
            config_writer=write_a,
        )

        # Default empty string in both get_preferences and empty get_dashboard
        self.assertEqual(router.action_get_preferences({})["lastSeenWhatsNewId"], "")
        empty_dash = DeckService(lambda: None, lambda: mw_a, read_a).get_dashboard()
        self.assertEqual(empty_dash["preferences"]["lastSeenWhatsNewId"], "")

        # Saving trims whitespace, caps length at 64, and persists globally across profiles
        long_id = "  " + ("1.8-highlights-" * 6) + "  "
        saved = router.action_save_preferences({"lastSeenWhatsNewId": long_id})
        self.assertTrue(saved["saved"])
        expected_truncated = ("1.8-highlights-" * 6)[:64]
        self.assertEqual(saved["preferences"]["lastSeenWhatsNewId"], expected_truncated)
        self.assertEqual(raw_store.get("last_seen_whats_new_id"), expected_truncated)

        # Switching to Profile B sees the same global value
        cfg_b = read_profile_scoped_config(raw_store, mw=mw_b)
        self.assertEqual(cfg_b.get("last_seen_whats_new_id"), expected_truncated)

        saved_clean = router.action_save_preferences({"lastSeenWhatsNewId": " 1.8-highlights "})
        self.assertEqual(saved_clean["preferences"]["lastSeenWhatsNewId"], "1.8-highlights")
        self.assertEqual(router.action_get_preferences({})["lastSeenWhatsNewId"], "1.8-highlights")

    def test_default_config_and_clean_package_reset_whats_new_id(self) -> None:
        addon_root = Path(build_ankiaddon.ADDON_ROOT)
        default_cfg_path = addon_root / "config.default.json"
        default_cfg = json.loads(default_cfg_path.read_text(encoding="utf-8"))
        self.assertEqual(default_cfg.get("last_seen_whats_new_id"), "")

        with tempfile.TemporaryDirectory(prefix="anki_pkg_wn_") as td:
            root = Path(td)
            shutil.copy2(addon_root / "__init__.py", root / "__init__.py")
            shutil.copy2(addon_root / "manifest.json", root / "manifest.json")
            dirty_cfg = dict(default_cfg)
            dirty_cfg["last_seen_whats_new_id"] = "1.8-highlights"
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
                self.assertEqual(shipped_cfg.get("last_seen_whats_new_id"), "")


if __name__ == "__main__":
    unittest.main()

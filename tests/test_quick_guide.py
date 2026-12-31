# -*- coding: utf-8 -*-
"""Tests for global quick_guide_seen persistence & clean packaging."""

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


class TestQuickGuideConfigAndPackaging(unittest.TestCase):
    def test_quick_guide_seen_is_global_and_roundtrips(self) -> None:
        self.assertNotIn("quick_guide_seen", PROFILE_SCOPED_KEYS)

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

        # Default False in get_preferences and empty get_dashboard
        self.assertIs(router.action_get_preferences({})["quickGuideSeen"], False)
        empty_dash = DeckService(lambda: None, lambda: mw_a, read_a).get_dashboard()
        self.assertIs(empty_dash["preferences"]["quickGuideSeen"], False)

        # Saving persists globally across profiles
        saved = router.action_save_preferences({"quickGuideSeen": True})
        self.assertTrue(saved["saved"])
        self.assertIs(saved["preferences"]["quickGuideSeen"], True)
        self.assertIs(raw_store.get("quick_guide_seen"), True)

        cfg_b = read_profile_scoped_config(raw_store, mw=mw_b)
        self.assertIs(cfg_b.get("quick_guide_seen"), True)
        self.assertIs(router.action_get_preferences({})["quickGuideSeen"], True)

    def test_default_config_and_clean_package_reset_quick_guide_seen(self) -> None:
        addon_root = Path(build_ankiaddon.ADDON_ROOT)
        default_cfg_path = addon_root / "config.default.json"
        default_cfg = json.loads(default_cfg_path.read_text(encoding="utf-8"))
        self.assertIs(default_cfg.get("quick_guide_seen"), False)

        with tempfile.TemporaryDirectory(prefix="anki_pkg_qg_") as td:
            root = Path(td)
            shutil.copy2(addon_root / "__init__.py", root / "__init__.py")
            shutil.copy2(addon_root / "manifest.json", root / "manifest.json")
            dirty_cfg = dict(default_cfg)
            dirty_cfg["quick_guide_seen"] = True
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
                self.assertIs(shipped_cfg.get("quick_guide_seen"), False)


if __name__ == "__main__":
    unittest.main()

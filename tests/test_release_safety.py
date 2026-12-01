# -*- coding: utf-8 -*-
"""发布前的不变量守卫（Release invariants）。

这些用例锁的不是业务逻辑，而是「上架 AnkiWeb 之前必须为真」的几条硬事实。
每一条都对应一次真实踩过的坑，写在这里是为了让下一位助手在改代码时立刻被拦住，
而不是等用户装上之后才暴露。

1. ``manifest.json`` 的 ``min_point_version`` 必须是 ``YYMMDD`` 整数。
   历史上这里写过 ``26``（想表达 "Anki 26"），而 Anki 的判断是
   ``if int_version() < min_point_version: 不兼容``，``int_version()`` 对
   Anki 26.9.4 返回 ``260904``——写成 26 就等于宣称「兼容所有版本，含 2.1.x」，
   旧版用户装上必然崩溃。
2. ``manifest.json`` 必须有非空 ``human_version``。Anki 读的是这个字段，
   ``version`` 它并不读；缺了插件列表里就不显示版本号。
3. ``bridge/`` 内不得出现绕过官方 API 的写库语句。裸 SQL 改 ``cards.due``
   不会把 ``usn`` 置为 -1、也不更新 ``mod``，Anki 会误判该行「已同步」，
   多设备用户会静默丢失改动。``ANALYZE`` 只刷新统计信息，不在禁止之列。
"""

from __future__ import annotations

import json
import re
import unittest
from pathlib import Path

ADDON_ROOT = Path(__file__).resolve().parent.parent
BRIDGE_DIR = ADDON_ROOT / "bridge"
MANIFEST_PATH = ADDON_ROOT / "manifest.json"

# 一条语句里出现这些动词，且目标是合集数据表，就说明它在直接改写 Anki 的数据。
MUTATING_SQL = re.compile(r"\b(UPDATE|INSERT|DELETE|REPLACE)\b", re.IGNORECASE)

# 这些写法本身不写行数据，属允许范围。
ALLOWED_SQL_FRAGMENTS = ("ANALYZE",)


class TestManifestForAnkiWeb(unittest.TestCase):
    def setUp(self) -> None:
        self.manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    def test_min_point_version_uses_int_version_scale(self) -> None:
        value = self.manifest.get("min_point_version")
        self.assertIsInstance(value, int, "min_point_version 必须是整数")
        self.assertGreaterEqual(
            value,
            200000,
            f"min_point_version={value} 不像是 int_version() 口径的值。"
            "Anki 26.9.4 对应 260904，不是 26 或 26.09。写成小数字等于宣称兼容所有版本。",
        )

    def test_human_version_present(self) -> None:
        value = str(self.manifest.get("human_version") or "").strip()
        self.assertTrue(
            value,
            "manifest.json 缺少 human_version：Anki 读的是它，缺了插件列表不显示版本号",
        )

    def test_homepage_is_not_placeholder(self) -> None:
        homepage = str(self.manifest.get("homepage") or "")
        self.assertTrue(
            homepage.startswith("http"),
            "homepage 必须是一个真实可访问的地址（AnkiWeb 会把它作为支持链接展示）",
        )
        self.assertNotEqual(
            homepage.rstrip("/"),
            "https://ankiweb.net",
            "homepage 仍是占位值 https://ankiweb.net，用户点进去会回到首页",
        )


class TestNoRawCollectionWrites(unittest.TestCase):
    def test_bridge_does_not_mutate_collection_via_raw_sql(self) -> None:
        import ast

        offenders = []
        for py_file in sorted(BRIDGE_DIR.glob("*.py")):
            source = py_file.read_text(encoding="utf-8")
            tree = ast.parse(source, filename=str(py_file))
            for node in ast.walk(tree):
                if not isinstance(node, ast.Call):
                    continue
                func = node.func
                if not isinstance(func, ast.Attribute) or func.attr not in ("execute", "executemany"):
                    continue
                # Match `<x>.db.execute(...)`, `<x>.db.executemany(...)`, or `<x>.db.conn.execute(...)`
                owner = func.value
                is_db_exec = (
                    (isinstance(owner, ast.Attribute) and owner.attr == "db")
                    or (
                        isinstance(owner, ast.Attribute)
                        and owner.attr == "conn"
                        and isinstance(owner.value, ast.Attribute)
                        and owner.value.attr == "db"
                    )
                )
                if not is_db_exec:
                    continue
                call_src = ast.get_source_segment(source, node) or ""
                if any(frag in call_src for frag in ALLOWED_SQL_FRAGMENTS):
                    continue
                if MUTATING_SQL.search(call_src):
                    offenders.append(f"{py_file.name}:{node.lineno}: {call_src.splitlines()[0].strip()}")

        self.assertEqual(
            offenders,
            [],
            "bridge/ 中出现了绕过官方 API 的写库语句（含 db.execute / db.conn.execute 多行写法）。"
            "这类写操作不维护 usn/mod，会让改动无法同步到其他设备。请改用 col.update_card / col.sched.*。\n"
            + "\n".join(offenders),
        )


class TestProfileSwitchRemount(unittest.TestCase):
    """换用户档案后必须能把界面挂回来。

    `main_window_did_init` 每次启动只触发一次；档案切换会重建主窗口的中央控件，
    原先挂上去的 webview 随之被 Qt 销毁。只订阅前者的后果是：用户切一次档案就
    永久掉回原生界面，而且再也切不回来。这条用例锁住「两个钩子都在」这个事实。
    """

    def test_profile_did_open_hook_is_registered(self) -> None:
        source = (ADDON_ROOT / "__init__.py").read_text(encoding="utf-8")
        self.assertIn(
            "gui_hooks.main_window_did_init.append",
            source,
            "启动挂载钩子 main_window_did_init 不见了",
        )
        self.assertIn(
            "gui_hooks.profile_did_open.append",
            source,
            "缺少 profile_did_open 钩子：换用户档案后现代界面不会重新挂载",
        )


class TestPackagingCleanClone(unittest.TestCase):
    """干净仓库（仅有 config.default.json 而无 config.json）也必须能打包成功，且失败不留半成品。"""

    def test_clean_clone_packages_without_working_config_json(self) -> None:
        import importlib.util
        import shutil
        import tempfile
        import zipfile

        script_path = ADDON_ROOT / "scripts" / "build_ankiaddon.py"
        spec = importlib.util.spec_from_file_location("test_build_ankiaddon_mod", script_path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)

        with tempfile.TemporaryDirectory(prefix="anki_pkg_clean_") as td:
            root = Path(td)
            shutil.copy2(ADDON_ROOT / "__init__.py", root / "__init__.py")
            shutil.copy2(ADDON_ROOT / "manifest.json", root / "manifest.json")
            shutil.copy2(ADDON_ROOT / "config.default.json", root / "config.default.json")
            shutil.copy2(ADDON_ROOT / "config.md", root / "config.md")
            (root / "bridge").mkdir()
            (root / "bridge" / "__init__.py").write_text("", encoding="utf-8")
            (root / "web").mkdir()
            (root / "web" / "index.html").write_text("<html></html>", encoding="utf-8")
            (root / "user_files" / "avatars").mkdir(parents=True)
            (root / "user_files" / "avatars" / "private_avatar.png").write_bytes(b"\x89PNG\r\n\x1a\nPRIVATE")

            out_zip = root / "anki_modern_os.ankiaddon"
            orig_root, orig_out = mod.ADDON_ROOT, mod.OUTPUT_ARCHIVE
            mod.ADDON_ROOT, mod.OUTPUT_ARCHIVE = root, out_zip
            try:
                emitted = mod.create_ankiaddon_package()
            finally:
                mod.ADDON_ROOT, mod.OUTPUT_ARCHIVE = orig_root, orig_out

            self.assertEqual(emitted, out_zip)
            self.assertTrue(out_zip.exists())
            with zipfile.ZipFile(out_zip) as zf:
                names = set(zf.namelist())
                self.assertIn("config.json", names)
                self.assertIn("web/index.html", names)
                self.assertFalse(any(n.startswith("user_files") for n in names))
                shipped_cfg = json.loads(zf.read("config.json"))
                self.assertIn("profile_states", mod.PRIVATE_CONFIG_KEYS)
                self.assertIn("_legacy_unscoped_profile_state", mod.PRIVATE_CONFIG_KEYS)
                self.assertIn("custom_avatar", mod.PRIVATE_CONFIG_KEYS)
                self.assertIn("user_files", mod.EXCLUDED_NAMES)
                for priv in mod.PRIVATE_CONFIG_KEYS:
                    self.assertNotIn(priv, shipped_cfg)

    def test_config_default_json_contains_no_private_keys(self) -> None:
        import importlib.util

        script_path = ADDON_ROOT / "scripts" / "build_ankiaddon.py"
        spec = importlib.util.spec_from_file_location("test_build_priv_keys_mod", script_path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)

        default_cfg = json.loads((ADDON_ROOT / "config.default.json").read_text(encoding="utf-8"))
        leaked = sorted(k for k in mod.PRIVATE_CONFIG_KEYS if k in default_cfg)
        self.assertEqual(
            leaked,
            [],
            f"config.default.json 不得包含 PRIVATE_CONFIG_KEYS 中的私人/Profile 隔离键: {leaked}",
        )


if __name__ == "__main__":
    unittest.main()

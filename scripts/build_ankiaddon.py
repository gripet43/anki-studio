#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Anki Studio — Standard .ankiaddon Packaging Script (Part 3 Task 6)
1. Optionally builds the React/Vite frontend into `web/`
2. Packages strictly the runtime whitelist into `anki_modern_os-v{human_version}.ankiaddon` (ZIP archive):
   - `__init__.py`
   - `manifest.json`
   - `config.json`
   - `config.md`
   - `bridge/*.py`
   - `web/**`
3. Strictly excludes `node_modules/`, `frontend/`, `tests/`, `scripts/`, `__pycache__/`, `.git/`, `.DS_Store`, `meta.json`.
4. Prints the archive SHA-256 and copies the versioned `.ankiaddon` to the user's
   real `~/Downloads/` folder so it is immediately ready for AnkiWeb upload or
   installing on another machine (disable with `--no-downloads`).
"""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path
from typing import Optional

ADDON_ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ADDON_ROOT / "frontend"
# Tests may override OUTPUT_ARCHIVE to a temporary path; when None, the output
# filename is derived automatically from manifest.json as `anki_modern_os-v{version}.ankiaddon`.
OUTPUT_ARCHIVE: Optional[Path] = None

TOP_LEVEL_FILES = [
    "__init__.py",
    "manifest.json",
    "config.json",
    "config.md",
]

# Runtime state that must never ship inside a published .ankiaddon: these keys
# carry real card text, card IDs and the user's study history.
PRIVATE_CONFIG_KEYS = {
    "last_rescue_receipt",
    "rescue_history",
    "vacation_state",
    "vacation_history",
    "vacation_frozen_dates",
    "custom_nickname",
    "custom_avatar",
    "safety_ticket",
    "collapsed_deck_ids",
    "deck_order_ids",
    "last_sync_checked_map",
    "sandbox_notetype_ids",
    "study_goals",
    "study_goal_hint_seen",
    "profile_states",
    "_legacy_unscoped_profile_state",
}

EXCLUDED_NAMES = {
    "__pycache__",
    ".DS_Store",
    ".git",
    "node_modules",
    "frontend",
    "tests",
    "scripts",
    "meta.json",
    "user_files",
}


def _npm_executable() -> str:
    """定位 npm 可执行文件，跨三平台。

    Windows 上 npm 的真实文件是 ``npm.cmd``。``subprocess.run(["npm", ...])``
    不走 shell，不会按 PATHEXT 展开，于是直接 ``FileNotFoundError [WinError 2]``
    —— 干净 clone 在 Windows 上打不出包，就是这一行造成的（2026-11-13 实测）。
    ``shutil.which`` 在 Windows 会按 PATHEXT 依次尝试 .COM/.EXE/.BAT/.CMD，
    POSIX 则直接返回 PATH 里的绝对路径，两边都能拿到可执行入口。
    """
    found = shutil.which("npm")
    if found:
        return found
    fallback = "npm.cmd" if os.name == "nt" else "npm"
    print(f"[build_ankiaddon] WARNING: npm 不在 PATH 中，尝试直接调用 {fallback}")
    return fallback


def run_frontend_build() -> None:
    if not (FRONTEND_DIR / "package.json").exists():
        return
    env = os.environ.copy()
    # 补上 Homebrew / 系统路径（macOS 上用 GUI 启动的进程常缺失）；
    # 拼接符必须走 os.pathsep，Windows 是 ';' 不是 ':'。
    extra_paths = ["/opt/homebrew/bin", "/usr/local/bin"]
    env["PATH"] = os.pathsep.join(extra_paths + [env.get("PATH", "")])
    npm = _npm_executable()
    print(f"[build_ankiaddon] Running Vite production build via {npm}...")
    subprocess.run(
        [npm, "run", "build"],
        cwd=str(FRONTEND_DIR),
        env=env,
        check=True,
    )


def build_manifest_payload() -> dict:
    """Load manifest.json and stamp the fields that must be fresh per build.

    两个曾经真实踩过的坑，在这里堵死：

    1. ``mod`` 忘记刷新 —— AnkiWeb 靠 ``mod`` 判断「有没有新版本」，停在旧值
       等于推不动更新。所以打包时无条件覆盖成当前时间戳，源码里的值只作占位。
    2. ``min_point_version`` 写小 —— Anki 的兼容判断是
       ``if int_version() < min_point_version: 不兼容``，而 ``int_version()``
       是 YYMMDD 形式的整数（Anki 26.9.4 → 260904）。历史上这里写过 ``26``，
       等价于宣称「兼容一切版本包括 2.1.x」，老版本用户装上必崩。低于 200000
       的一律视为笔误直接拒绝打包。
    """
    manifest_path = ADDON_ROOT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    min_ver = manifest.get("min_point_version") or 0
    if not isinstance(min_ver, int) or min_ver < 200000:
        raise ValueError(
            f"manifest.json 的 min_point_version={min_ver!r} 不合法。"
            "该字段要与 aqt.addons 的 int_version() 同口径（YYMMDD 整数，"
            "例如 Anki 26.9.4 -> 260904），不是 '26' 这种大版本号。"
        )
    if not str(manifest.get("human_version") or "").strip():
        raise ValueError(
            "manifest.json 缺少 human_version。Anki 读的是这个字段，"
            "它没写的话插件列表里不显示版本号（'version' 字段 Anki 并不读）。"
        )

    manifest["mod"] = int(time.time())
    return manifest


def resolve_versioned_filename(manifest: dict) -> str:
    version = str(manifest.get("human_version") or manifest.get("version") or "").strip().lstrip("v")
    if not version:
        return "anki_modern_os.ankiaddon"
    return f"anki_modern_os-v{version}.ankiaddon"


def resolve_output_archive(manifest: dict) -> Path:
    if OUTPUT_ARCHIVE is not None:
        return OUTPUT_ARCHIVE
    return ADDON_ROOT / resolve_versioned_filename(manifest)


def resolve_downloads_dir() -> Path:
    """Resolve the real OS user's Downloads directory (even if $HOME is sandbox-overridden)."""
    if os.name != "nt":
        try:
            import pwd

            pw_home = pwd.getpwuid(os.getuid()).pw_dir
            if pw_home:
                return Path(pw_home) / "Downloads"
        except Exception:
            pass
    return Path.home() / "Downloads"


def create_ankiaddon_package() -> Path:
    manifest = build_manifest_payload()
    output_archive = resolve_output_archive(manifest)
    print(
        f"[build_ankiaddon] manifest: v{manifest.get('human_version')} "
        f"mod={manifest['mod']} min_point_version={manifest['min_point_version']}"
    )

    web_dir = ADDON_ROOT / "web"
    if not (web_dir / "index.html").exists():
        raise FileNotFoundError("web/index.html is missing. Run frontend build first.")

    included_files = []
    staging_archive = output_archive.with_suffix(".ankiaddon.tmp")
    if staging_archive.exists():
        staging_archive.unlink()

    try:
        with zipfile.ZipFile(staging_archive, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            # 1. Top-level files (must sit directly at root of the .ankiaddon zip)
            for filename in TOP_LEVEL_FILES:
                filepath = ADDON_ROOT / filename
                if filename == "manifest.json":
                    if not filepath.exists():
                        raise FileNotFoundError(f"Required top-level file missing: {filepath}")
                    zf.writestr(
                        filename,
                        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                    )
                elif filename == "config.json":
                    # config.json doubles as the add-on's default/schema template.
                    # Ship a sanitized copy so private study data never leaks.
                    # 源码仓库里的 config.json 已不入库（含真实昵称/回执/休假记录），
                    # 优先读 config.default.json 这份干净模板（干净 clone 无 config.json 也能直接打包）。
                    template = ADDON_ROOT / "config.default.json"
                    source = template if template.exists() else filepath
                    if not source.exists():
                        raise FileNotFoundError(
                            f"Required config template missing: {template} (or {filepath})"
                        )
                    raw = json.loads(source.read_text(encoding="utf-8"))
                    for key in PRIVATE_CONFIG_KEYS:
                        raw.pop(key, None)
                    if "support_prompt" in raw:
                        raw["support_prompt"] = {
                            "status": "idle",
                            "prompt_count": 0,
                            "last_prompted_at": 0,
                            "last_version": "",
                        }
                    if "last_seen_whats_new_id" in raw:
                        raw["last_seen_whats_new_id"] = ""
                    if "onboarding_completed_id" in raw:
                        raw["onboarding_completed_id"] = ""
                    if "quick_guide_seen" in raw:
                        raw["quick_guide_seen"] = False
                    zf.writestr(filename, json.dumps(raw, ensure_ascii=False, indent=2))
                else:
                    if not filepath.exists():
                        raise FileNotFoundError(f"Required top-level file missing: {filepath}")
                    zf.write(filepath, arcname=filename)
                included_files.append(filename)

            # 2. bridge/*.py
            bridge_dir = ADDON_ROOT / "bridge"
            for py_file in sorted(bridge_dir.glob("*.py")):
                if py_file.name in EXCLUDED_NAMES:
                    continue
                arcname = f"bridge/{py_file.name}"
                zf.write(py_file, arcname=arcname)
                included_files.append(arcname)

            # 3. web/**
            for file_path in sorted(web_dir.rglob("*")):
                if file_path.is_dir():
                    continue
                rel = file_path.relative_to(ADDON_ROOT)
                # Exclude on the *relative* path: absolute .parts made any parent
                # folder named "frontend"/"tests"/"scripts" silently drop every
                # web asset and produce a package with no UI at all.
                if any(part in EXCLUDED_NAMES or part.endswith(".pyc") for part in rel.parts):
                    continue
                rel_path = rel.as_posix()
                zf.write(file_path, arcname=rel_path)
                included_files.append(rel_path)

        if "web/index.html" not in included_files:
            raise RuntimeError("Packaged bundle is missing web/index.html; refusing to emit a broken add-on")

        os.replace(staging_archive, output_archive)
        if output_archive.parent == ADDON_ROOT:
            for old_pkg in ADDON_ROOT.glob("anki_modern_os*.ankiaddon"):
                if old_pkg.name != output_archive.name:
                    old_pkg.unlink(missing_ok=True)
    except Exception:
        if staging_archive.exists():
            staging_archive.unlink()
        raise

    print(f"[build_ankiaddon] Packaged {len(included_files)} runtime files -> {output_archive}")
    return output_archive


def print_archive_digest(archive: Path) -> str:
    """打印产物 SHA-256，便于上传 AnkiWeb 后核对线上包与本地包是否同一份。"""
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    print(f"[build_ankiaddon] {archive.name}: {archive.stat().st_size:,} bytes, sha256 {digest}")
    return digest


def copy_to_downloads(archive: Path) -> Optional[Path]:
    """把带版本号的产物复制到用户真实 ``~/Downloads/``（如 ``anki_modern_os-v1.8.6.ankiaddon``）。

    Downloads 不可写时打印明确告警（不静默写进临时沙盒目录），绝不让打包流程中断。
    """
    target_dir = resolve_downloads_dir()
    dest_name = archive.name
    try:
        manifest = json.loads((ADDON_ROOT / "manifest.json").read_text(encoding="utf-8"))
        dest_name = resolve_versioned_filename(manifest)
    except Exception:
        pass
    target = target_dir / dest_name
    try:
        target_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(archive, target)
    except Exception as exc:  # noqa: BLE001 - convenience step must never break a release
        print(f"[build_ankiaddon] WARN: could not copy to {target}: {exc}")
        return None
    print(f"[build_ankiaddon] Copied -> {target}")
    return target


def main() -> None:
    if "--skip-build" not in sys.argv:
        run_frontend_build()
    archive = create_ankiaddon_package()
    print_archive_digest(archive)
    if "--no-downloads" not in sys.argv:
        copy_to_downloads(archive)


if __name__ == "__main__":
    main()

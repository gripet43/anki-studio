# -*- coding: utf-8 -*-
"""
Anki Studio — Exportable Batch AI Card-Maker Skill Bundle
=========================================================
Builds a portable ``anki-studio-card-maker.zip`` archive containing:
  - ``anki-studio-card-maker/SKILL.md``
  - ``anki-studio-card-maker/scripts/build_apkg.py``
  - ``anki-studio-card-maker/references/card-schemas.md``

In a source checkout (``skills/anki-studio-card-maker/`` exists on disk), files are
bundled directly from ``skills/``. In packaged ``.ankiaddon`` distributions (where
``skills/`` is excluded from the runtime zip), clean embedded templates derived from
``bridge/mcq_notetype.py`` ensure export still works 100% offline.
"""

from __future__ import annotations

import io
from pathlib import Path
import zipfile

from .mcq_notetype import (
    MULTIPLE_CHOICE_MARKER,
    MULTIPLE_CHOICE_MODEL_ID,
    MULTIPLE_CHOICE_MODEL_NAME,
    SINGLE_CHOICE_MARKER,
    SINGLE_CHOICE_MODEL_ID,
    SINGLE_CHOICE_MODEL_NAME,
)

SKILL_FOLDER_NAME = "anki-studio-card-maker"
ADDON_ROOT = Path(__file__).resolve().parent.parent
DISK_SKILL_DIR = ADDON_ROOT / "skills" / SKILL_FOLDER_NAME

_EMBEDDED_SKILL_MD = f"""---
name: anki-studio-card-maker
description: 'Batch-create Anki Study decks containing Single Choice, Multiple Choice, Basic, Reversed, and Cloze cards from PDFs, lecture notes, textbooks, or question banks, and compile them directly into installable .apkg packages (or Anki 26 TSV files).'
---

# Anki Studio Card Maker

Convert source materials (PDFs, lecture slides, markdown notes, or exam banks) into high-retention Anki decks compatible with **Anki Studio** (`{SINGLE_CHOICE_MODEL_NAME}` ID `{SINGLE_CHOICE_MODEL_ID}`, `{MULTIPLE_CHOICE_MODEL_NAME}` ID `{MULTIPLE_CHOICE_MODEL_ID}`) and **AnkiMobile / AnkiDroid / AnkiWeb**.

## Workflow

1. Choose the best format per item (`single_choice`, `multiple_choice`, `cloze`, `basic`, `reversed`). Keep uncertain-count multi-select questions as `multiple_choice` so checkboxes never leak answer count.
2. Keep options balanced in length and style, and **omit** `A.` / `B.` / `1)` prefixes inside `options` (Anki Studio shuffles options deterministically at review time).
3. Use `\\(...\\)` inline and `\\[...\\]` display LaTeX for Anki Studio's offline KaTeX renderer.
4. Compile JSON to an installable `.apkg` with zero external packages:
   ```sh
   python3 scripts/build_apkg.py deck_spec.json -o MyDeck.apkg
   ```
5. Without Python execution, emit an Anki 26 TSV file (`#separator:tab`, `#html:true`, `#notetype column:1`, `#deck column:2`, `#tags column:7`) separating options with `||`. See `references/card-schemas.md`.
"""

_EMBEDDED_CARD_SCHEMAS_MD = f"""# Anki Studio Card Schemas

- Single Choice Note Type: `{SINGLE_CHOICE_MODEL_NAME}` (ID `{SINGLE_CHOICE_MODEL_ID}`, marker `{SINGLE_CHOICE_MARKER}`)
- Multiple Choice Note Type: `{MULTIPLE_CHOICE_MODEL_NAME}` (ID `{MULTIPLE_CHOICE_MODEL_ID}`, marker `{MULTIPLE_CHOICE_MARKER}`)
- Fields: `Question`, `Options`, `Answer`, `Explanation`

## JSON Schema for `scripts/build_apkg.py`

```json
{{
  "deck": "Subject::Topic",
  "cards": [
    {{
      "type": "single_choice",
      "question": "Which organelle synthesizes most cellular ATP?",
      "options": ["Golgi apparatus", "Mitochondria", "Lysosome", "Peroxisome"],
      "answer": "B",
      "explanation": "Oxidative phosphorylation along the inner mitochondrial membrane produces the majority of cellular ATP.",
      "tags": ["biology"]
    }},
    {{
      "type": "multiple_choice",
      "question": "Which statements apply to prokaryotes?",
      "options": ["Lack a membrane-bound nucleus", "Have 70S ribosomes", "Use mitotic spindles", "Often have peptidoglycan walls"],
      "answer": ["A", "B", "D"],
      "explanation": "Prokaryotes lack nuclei and mitotic spindles; bacteria typically contain peptidoglycan."
    }},
    {{
      "type": "cloze",
      "text": "The {{{{c1::mitochondria}}}} is the site of oxidative phosphorylation.",
      "extra": ""
    }},
    {{
      "type": "basic",
      "front": "Powerhouse organelle of eukaryotic cells",
      "back": "Mitochondria"
    }}
  ]
}}
```
"""


def _read_or_fallback_files() -> dict[str, str]:
    skill_md_path = DISK_SKILL_DIR / "SKILL.md"
    build_py_path = DISK_SKILL_DIR / "scripts" / "build_apkg.py"
    schemas_path = DISK_SKILL_DIR / "references" / "card-schemas.md"

    if skill_md_path.is_file() and build_py_path.is_file() and schemas_path.is_file():
        return {
            f"{SKILL_FOLDER_NAME}/SKILL.md": skill_md_path.read_text(encoding="utf-8"),
            f"{SKILL_FOLDER_NAME}/scripts/build_apkg.py": build_py_path.read_text(encoding="utf-8"),
            f"{SKILL_FOLDER_NAME}/references/card-schemas.md": schemas_path.read_text(encoding="utf-8"),
        }

    bundled_compiler = Path(__file__).resolve().with_name("apkg_compiler.py")
    compiler_source = (
        bundled_compiler.read_text(encoding="utf-8") if bundled_compiler.is_file() else ""
    )
    return {
        f"{SKILL_FOLDER_NAME}/SKILL.md": _EMBEDDED_SKILL_MD,
        f"{SKILL_FOLDER_NAME}/references/card-schemas.md": _EMBEDDED_CARD_SCHEMAS_MD,
        f"{SKILL_FOLDER_NAME}/scripts/build_apkg.py": compiler_source,
    }


def build_ai_skill_zip_bytes() -> bytes:
    """Builds `anki-studio-card-maker.zip` archive bytes in memory."""
    files = _read_or_fallback_files()
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for arc_name, content in files.items():
            zf.writestr(arc_name, content.encode("utf-8"))
    return buf.getvalue()

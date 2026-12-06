---
name: anki-studio-card-maker
description: 'Batch-create Anki Study decks containing Single Choice, Multiple Choice, Basic, Reversed, and Cloze cards from PDFs, lecture notes, textbooks, or question banks, and compile them directly into installable .apkg packages (or Anki 26 TSV files). Make sure to use this skill whenever the user asks to turn study materials, notes, PDFs, or exams into Anki flashcards, make multiple-choice Anki cards, or export an .apkg deck.'
---

# Anki Studio Card Maker

Convert source materials (PDFs, lecture slides, markdown notes, articles, or pasted exam banks) into high-retention Anki decks compatible with **Anki Studio** (Desktop Track A interactive cards) as well as **AnkiMobile / AnkiDroid / AnkiWeb** (zero add-on lock-in).

## Workflow

1. **Inspect source material & decide card mix**:
   - Break large documents into logical subdecks (`Parent::Topic`).
   - Match each fact to the right format instead of forcing one template everywhere:
     - **`single_choice`** (`Anki Studio Single Choice`, ID `1795790001`): One best answer among 3–5 plausible options. Ideal for conceptual discrimination, exam practice, and diagnostics.
     - **`multiple_choice`** (`Anki Studio Multiple Choice`, ID `1795790002`): Multi-select ("select all that apply") or uncertain-count questions. Keep checkboxes even if one question happens to have 1 correct answer so the UI never leaks answer count.
     - **`cloze`**: High-density definitions, mechanisms, equations, or lists in context (`{{c1::...}}`).
     - **`basic` / `reversed`**: Direct atomic Q&A, vocabulary pairs, or formulas.
2. **Author cards with strict pedagogical quality**:
   - **Atomic**: One testable idea per card. Keep questions crisp and self-contained (never say "according to page 4 above").
   - **High-craft distractors**: Keep all options similar in length, grammatical structure, and specificity. Do not make the correct option noticeably longer or more detailed. Avoid trivial giveaways like "always", "never", or excessive "All of the above".
   - **Clean option text**: Do **not** include `A.`, `B.`, or `1)` prefixes in `options` — Anki Studio shuffles options deterministically at review time and renders `A / B / C / D` badges dynamically.
   - **Concise explanations**: For MCQs, write 1–3 crisp sentences explaining *why* the answer is right and briefly ruling out the top misconception.
   - **KaTeX math syntax**: Always format math with `\(...\)` inline and `\[...\]` display (escaped as `\\(...\\)` / `\\[...\\]` inside JSON). Do **not** rely on bare `$...$` delimiters.
3. **Compile to `.apkg` (preferred when Python 3 + filesystem are available)**:
   - Write a temporary JSON specification file matching [references/card-schemas.md](references/card-schemas.md).
   - Run the zero-dependency standard-library compiler:
     ```sh
     python3 scripts/build_apkg.py /path/to/deck_spec.json -o /path/to/MyDeck.apkg
     ```
   - Deliver the `.apkg` file path to the user. Double-clicking it installs directly into Anki with canonical Anki Studio Single Choice & Multiple Choice models (no `+` model duplication across imports).
4. **Fallback when Python / terminal execution is unavailable (Web Chat UI)**:
   - Follow the Anki 26 zero-mapping TSV format in [references/card-schemas.md](references/card-schemas.md) (`#separator:tab`, `#html:true`, `#notetype column:1`, `#deck column:2`, `#tags column:7`) using `||` between options.
   - Remind the user to run **Settings → Maintenance → Initialize Single/Multiple Choice Templates** in Anki Studio once before importing `.txt` files (not needed when importing `.apkg`).

## Guardrails

- Validate that every `single_choice` / `multiple_choice` card has `2–6` options and every `answer` letter (`A`–`F`) maps inside those options.
- Preserve HTML tags (`<b>`, `<code>`, `<br>`, `<img src="...">`) where helpful, and include referenced local images in the top-level `"media"` map when compiling `.apkg`.
- Never fabricate exam answers when source material is ambiguous — flag uncertain questions or clarify with the user.

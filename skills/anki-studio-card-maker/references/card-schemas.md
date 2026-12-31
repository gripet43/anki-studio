# Anki Studio Card Schemas & Multi-Domain Examples

## Table of Contents
1. JSON Schema for `scripts/build_apkg.py`
2. Card Types Reference (`single_choice`, `multiple_choice`, `basic`, `reversed`, `cloze`)
3. Multi-Domain JSON Examples (Exam MCQ + Math KaTeX + Language Cloze)
4. Zero-Python `.txt` Import Header Specification (Anki 26)

---

## 1. JSON Schema for `scripts/build_apkg.py`

Top-level JSON object:

```json
{
  "deck": "Subject::Subtopic",
  "cards": [ ... ],
  "media": {
    "optional_diagram.png": "./relative/or/absolute/path/to/diagram.png"
  }
}
```

- `deck` (string): Default target deck. Nested subdecks use `::` (for example `"Pathology::Renal"`).
- `cards` (array, required): List of card objects. Mix any of the 5 supported `type` values inside the same deck.
- `media` (object, optional): Map of filename referenced in `<img src="filename">` or `[sound:filename]` to a local file path.

---

## 2. Card Types Reference

### A. Single Choice (`single_choice`)
Maps to Anki Studio note type **`Anki Studio Single Choice`** (Canonical ID: `1795790001`).

```json
{
  "type": "single_choice",
  "question": "Which cranial nerve mediates the afferent limb of the corneal reflex?",
  "options": [
    "Optic nerve (CN II)",
    "Ophthalmic branch of trigeminal nerve (CN V1)",
    "Facial nerve (CN VII)",
    "Oculomotor nerve (CN III)"
  ],
  "answer": "B",
  "explanation": "Sensation of the cornea travels via CN V1 (nasociliary branch), whereas orbicularis oculi closure (efferent limb) is mediated by CN VII.",
  "tags": ["neuroanatomy", "cranial_nerves"],
  "deck": "Medicine::Neurology"
}
```

### B. Multiple Choice (`multiple_choice`)
Maps to Anki Studio note type **`Anki Studio Multiple Choice`** (Canonical ID: `1795790002`).  
Use `multiple_choice` even if a subset of items in a multi-select exam bank happens to have only 1 correct option, so Anki Studio keeps checkboxes (`☐`) and never leaks the answer count.

```json
{
  "type": "multiple_choice",
  "question": "Which of the following series converge? (Select all that apply)",
  "options": [
    "\\(\\sum_{n=1}^{\\infty} \\frac{1}{n^2}\\)",
    "\\(\\sum_{n=1}^{\\infty} \\frac{1}{n}\\)",
    "\\(\\sum_{n=1}^{\\infty} \\frac{(-1)^n}{n}\\)",
    "\\(\\sum_{n=1}^{\\infty} \\frac{n}{n+1}\\)"
  ],
  "answer": ["A", "C"],
  "explanation": "A converges by the p-series test (\\(p=2>1\\)). B is the divergent harmonic series. C converges conditionally by the alternating series test. D fails the nth-term test since the limit is 1.",
  "tags": ["calculus", "series"]
}
```

### C. Basic & Reversed (`basic`, `reversed`)
- `front` (string): Prompt / question / term.
- `back` (string): Concise answer / definition.

### D. Cloze (`cloze`)
- `text` (string): Must contain `{{c1::...}}`, `{{c2::...}}` deletions.
- `extra` (string, optional): Supporting context revealed after flipping.

---

## 3. Rules on Options & Math Formatting

1. **Never embed `A.` / `B.` / `1)` inside `options` strings** — Anki Studio shuffles options deterministically and assigns `A / B / C / D` dynamically.
2. **Escape JSON backslashes for KaTeX** inside `.json` files: write `"\\(\\frac{a}{b}\\)"` so the parsed HTML string is `\(\frac{a}{b}\)`. Avoid raw `$...$` unless specifically targeting plain `$` parsers; `\( ... \)` and `\[ ... \]` render natively in Anki Studio's offline WOFF2 KaTeX engine as well as Desktop/Mobile Anki.
3. **Strict exact-match grading notice for `multiple_choice`**: Anki Studio grades a multiple-choice response as fully correct only when all true options and zero false options are selected, highlighting missed items distinctly so learners catch partial gaps.

---

## 4. Zero-Python `.txt` Import Specification (Web Chat AI Fallback)

When running inside a plain chat window without filesystem or Python access, emit a downloadable or copy-pasteable UTF-8 TSV file with Anki 26 file headers. Note: Single Choice and Multiple Choice share identical column structure (`Question`, `Options`, `Answer`, `Explanation`), so an entire exam deck containing both can be imported in one shot:

```text
#separator:tab
#html:true
#notetype column:1
#deck column:2
#tags column:7
Anki Studio Single Choice	Exam::Biology	Which organelle synthesizes most cellular ATP via oxidative phosphorylation?	Golgi apparatus||Mitochondria||Lysosome||Peroxisome	B	Mitochondria generate ATP along the inner mitochondrial membrane via the electron transport chain and ATP synthase.	biology cell
Anki Studio Multiple Choice	Exam::Biology	Which statements apply to prokaryotic cells?	Lack a membrane-bound nucleus||Contain 70S ribosomes||Undergo mitotic spindle division||Possess peptidoglycan cell walls in most bacteria	A,B,D	Prokaryotes lack nuclei and mitotic spindles, possess 70S ribosomes, and bacteria typically have peptidoglycan walls.	biology microbiology
```

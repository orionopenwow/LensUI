# Lens Office: docs, slides and sheets inside Lens Browser (plan)

_Draft for 0.6.0, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md). Builds on the hub in
[desktop-browser.md](desktop-browser.md) part 4._

## The idea

Writing a doc, making a few slides, working a spreadsheet or turning notes into a PDF should be one click away and open
instantly, inside the Lens Browser hub next to Apps, PDFs, Messages and Notes, with the AI you
chose in the Lens pane. Finished work goes wherever it needs to: Google Docs/Slides/Sheets,
Word/PowerPoint/Excel files, email, PDF or Lens PDF. The whole suite: docs, slides and sheets.

Today Lens has Notes (Markdown, `src/coreapps/apps/Notes.tsx`) and offers the open-source
**WordCraft, DeckCraft and GridCraft** apps (ArtCraft's native suite) as installs in Lens Apps
(docs/APPS_RESEARCH.md). Those are separate native programs, early alpha, and can't run inside a
web view. So Lens Office is Lens's own light editor in the browser, and the Craft apps stay one
click away for heavy work: every Lens Office file can be opened in them (and in Microsoft Office
or LibreOffice) through standard formats.

## What people get

- **Lens section in the left pane gains Office:** **New doc**, **New slides**, **New sheet**,
  recent documents, and "Open a .docx / .pptx / .xlsx / .csv / .md…". Also from Places, Command ("new doc", "slides from this"),
  voice, the new-tab page and Explorer right-click (Open in Lens Office).
- **Docs** (phase 1): a calm, fast editor: headings, lists, checklists, tables, images, links,
  code, quotes, comments to yourself; outline sidebar; focus mode; word count; templates (letter,
  meeting notes, report, CV). Opens `.md`, `.docx` and `.txt`.
- **Slides** (phase 1): slides from a small set of good layouts (title, bullets, image, two
  columns, quote, big number) styled by the Lens theme or a deck theme; speaker notes; present
  full-screen with a presenter view on a second monitor; opens `.pptx` for viewing/simple edits
  (phase 2).
- **Sheets** (phase 1): a real spreadsheet: fast virtualised grid, multiple tabs, formulas with
  the common Excel functions (SUM, AVERAGE, IF, XLOOKUP/VLOOKUP, COUNTIFS, SUMIFS, TEXT, DATE
  functions, ROUND…), cell formats (number, currency, percent, date), fill handle, sort and
  filter, freeze rows/columns, find and replace, basic charts (line, bar, pie) and conditional
  colours. Opens and saves `.xlsx` and `.csv` directly. Phase 2: pivot tables, data validation,
  more functions and chart types. Insert a live table or chart from a sheet into a doc or slide.
- **The Lens pane works on your document** with your chosen provider (local by default): draft
  from a prompt, rewrite or shorten a selection, fix grammar, change tone, summarise, translate,
  **turn this doc into slides**, **turn these slides into a handout**, write speaker notes, and in
  Sheets: **write a formula from a sentence** ("total by month where status is paid"), explain a
  formula, clean up a column, summarise or chart a table. Every
  AI change shows as a suggestion you accept or reject; nothing is rewritten silently.
- **Export / Send to** (one menu, always the same place):
  - **PDF** (and "Open in Lens PDF" to sign or mark up);
  - **Word (.docx)**, **PowerPoint (.pptx)**, **Excel (.xlsx)**, **CSV**, **Markdown**, **HTML**;
  - **Google Docs / Slides / Sheets**: phase 1 saves a `.docx`/`.pptx`/`.xlsx` and opens Google Drive's upload
    page with the file revealed; phase 2 (opt-in) uploads straight to the person's Drive with
    conversion, using the narrowest Google scope (`drive.file`: only files Lens creates);
  - **Email**: opens a new mail with the file attached (Windows Share or the mail target from
    Places), or the text in the body;
  - **Open in…** Microsoft Office, LibreOffice, WordCraft/DeckCraft/GridCraft if installed.
- Files are **yours and ordinary**: saved in `Documents\Lens` by default (changeable), autosaved,
  with local version history (last 50 versions per file) and Undo. Docs save as Markdown with an
  assets folder, sheets as `.xlsx` (the format everyone opens), slides as a small open
  `.lensslides` file (a zip of JSON and images, documented); all export to everything above.

## Recommended approach: light, lazy, permissive

The browser bundle today depends only on React and lucide icons; keep it that way for everything
that isn't open.

| Need | Recommended component | Licence | Why |
| ---- | -------------------- | ------- | --- |
| Rich-text editing | **ProseMirror** via **Tiptap core** (free extensions only) | MIT | Mature, schema-based (clean Markdown/DOCX mapping), collaborative-ready later. Lexical (MIT) is the lighter alternative; choose after a 1-day spike on bundle size and table support. |
| Markdown in/out | `prosemirror-markdown` / `markdown-it` | MIT | Docs' native format. |
| DOCX import | **mammoth** | BSD-2-Clause | DOCX → clean HTML, ignores styling noise. |
| DOCX export | **docx** | MIT | Writes real Word files in the browser. |
| PPTX export | **PptxGenJS** | MIT | Writes real PowerPoint files. |
| PPTX view/import (phase 2) | own parser over JSZip | MIT (JSZip dual MIT/GPL, use under MIT) | Only the subset Lens layouts need. |
| Spreadsheet engine (formulas, XLSX read/write) | **IronCalc** (Rust engine, runs natively in Lens Core and as WASM) | MIT OR Apache-2.0 (verify) | Open-source Excel-compatible engine with XLSX import/export, written in Rust like Lens Core; keeps formula maths out of the JS bundle. Check function coverage and maturity in a spike. **Avoid HyperFormula** (GPL-3.0 or paid). Fallback: SheetJS CE (Apache-2.0) for XLSX plus formula.js (MIT) for functions. |
| Spreadsheet grid UI | Lens's own virtualised canvas grid | — | Small, fast with 100k rows, themed by Lens tokens. |
| Charts (sheets, docs, slides) | Lens's own small SVG chart module (follows the dataviz rules) | — | A few chart types don't justify a charting library. |
| PDF export | **WebView2's own PrintToPdf** | none (OS) | Zero bundle cost, real text PDFs. |
| Presenting | Lens's own slide renderer | — | Avoids a framework; the model is small. |

Licence rule: only MIT, BSD, Apache-2.0, ISC or similar in the app bundle; nothing GPL/AGPL
(those apps can be offered as installs, never bundled). Verify each licence and version when
adding it, and record it in THIRD_PARTY_NOTICES.md (see trust-0.6.md).

**Not bloated, measured:**
- Each Office editor is its own lazy chunk, loaded only when a doc or deck opens; exporters load
  only when Export is chosen.
- Budgets (gzip): Docs editor ≤ 150 KB, Slides ≤ 150 KB, Sheets UI ≤ 150 KB (engine in Rust or a
  lazy WASM module ≤ 1.5 MB), each exporter ≤ 120 KB, nothing added to
  the browser's first paint. Total installer growth ≤ 3 MB. CI fails a PR that breaks a budget
  (bundle report per chunk).
- No CDNs, no remote fonts or templates: everything ships with Lens and works offline.
- Opening a document targets under 300 ms on a warm browser (same bench as browser-audit-0.6.md).

## Robustness

- Autosave every few seconds to a temp file then rename (crash-safe, gaps-0.6.md F2/G6 rule);
  reopening after a crash restores the last version with a note.
- Import never trusts input: size caps, zip-bomb limits, no macros (DOCX/PPTX macros and external
  links are ignored and reported), images re-encoded.
- Built-in tabs get only the Office commands (file open/save in chosen paths, export); like Lens
  PDF, they never share a webview or permissions with web pages.

## Phases

| Phase | Ships |
| ----- | ----- |
| 1 (0.6 should) | Docs, Slides and Sheets as built-in tabs, Markdown/DOCX/XLSX/CSV open, export PDF/DOCX/PPTX/XLSX/CSV/MD/HTML, Send to email, Google via file + Drive page, Open in Lens PDF, AI suggestions in the Lens pane, autosave and history. |
| 2 (0.6.x) | PPTX import, pivot tables and data validation, more functions and charts, direct Google Drive upload (opt-in, `drive.file`), OneDrive "Save to" via the person's synced folder, more templates. |
| 3 (later) | Real-time collaboration (ProseMirror collab or Yjs, MIT). |

## Tests

- Sheets: formula results match Excel on a fixture workbook of common functions; XLSX round trip
  keeps values, formulas, formats and tabs; 100k-row scroll stays smooth.
- Round trips: Markdown ↔ editor ↔ DOCX on fixture documents (headings, lists, tables, images,
  links) with a diff report; PPTX export opens in LibreOffice in CI (headless) without errors.
- Import safety: oversized, corrupt and macro-bearing files are refused or stripped with a notice.
- Budgets: bundle report per chunk; browser first paint unchanged.
- AI: suggestions never apply without Accept; "local only" privacy never calls a cloud provider.
- Parity: editor, slide layouts, presenter view, export menu, dark and light.

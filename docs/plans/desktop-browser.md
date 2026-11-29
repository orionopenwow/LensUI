# Lens Browser as the hub: Places, Lens Apps, Lens PDF and one-click Claude (plan)

_Draft for 0.6.0, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md)._

## The idea

Lens Browser already has spaces, the Lens right-click menu, an agent, AI beside the page, and
Messages built on web-app spaces. Most of that only helps once you are *inside* the browser. 0.6
takes it out onto the desktop:

1. **Places:** one-step shortcuts from anywhere to your documents, email, messages and PDFs.
2. **Lens PDF:** a free PDF editor (view, mark up, fill, sign, reorder) with the AI you chose.
3. **Connect Claude in one click:** Claude Desktop and Claude Code reach Lens without editing
   files or typing commands, with clear permissions.
4. **One hub instead of many windows:** Lens Apps (the store), Lens PDF, Messages and Notes live
   *inside* Lens Browser as built-in pages, so there is one place with the whole feature set
   instead of a row of separate programs.

All of it follows the rules Lens already keeps: local by default, AI only through the provider your
AI privacy setting allows (`ai/privacy.rs`), nothing sent or changed without your OK, and Lens never
reads the content of web mail or messengers (docs/MESSAGES.md).

---

## 1. Places: your docs, mail and messages one step away

### What people get

A **Places** menu that opens from the Top Bar (a new button beside Search), the Dock (an optional
Places stack), Command (`docs`, `mail`, `messages`, `pdf`), voice ("Lens, open my mail") and an
optional hotkey (unset by default; suggested Ctrl+Alt+Space, to be checked for clashes).

| Place | Opens | Shows in the menu |
| ----- | ----- | ----------------- |
| **Documents** | A Lens file view over Documents, Desktop, Downloads and folders you pin (OneDrive too) | Recent documents (the cleaned-up recent list from 0.5), pinned folders, a search box over Lens's file index |
| **Mail** | Your mail, wherever it lives: the Gmail/Outlook web space in Lens Browser, the Outlook/Thunderbird/Mail app, or your `mailto:` handler | Unread count (from the page title or the app's badge, as Messages does), **Compose**, **Compose with selection** (puts the selected text or the current file into a new mail) |
| **Messages** | The existing Lens Messages inbox | Unread and mentions per messenger, VIPs |
| **PDFs** | Lens PDF (below) | Recent PDFs, Open a PDF…, Combine PDFs… |
| **Pinned** | Anything you add: a folder, a site, a web app space, a file | Your own order |

Each row has one obvious action and a few on hover (Open, Reveal in Explorer, Ask AI about it,
Add to Shelf). Choosing Mail the first time asks once which mail you use and remembers it.

### How it works

- A new lightweight surface `?surface=places` (flyout, created hidden at start, placed with
  `app/place.rs`), fed by existing sources: `recent_rank.rs` for recent files, the file index in
  `win_search.rs`, the Messages unread model, and a small `places` config (`%APPDATA%\LensUI\places.json`:
  pinned items, chosen mail target, order).
- Mail target detection: read the `mailto:` association (HKCU `UrlAssociations`), list mail apps
  found, and the user's Lens Browser spaces for Gmail/Outlook. Lens opens the target; it does not
  read mail. "Compose with selection" builds a `mailto:` URL (or the web compose URL for a space)
  with subject and body, and attaches files only where the target supports it (mail apps through
  the Windows Share sheet; web mail opens compose and Reveals the file to drag in).
- Voice and Command reuse new intents `open_place` and `compose_mail` (low risk; compose only
  opens a draft, never sends).

---

## 2. Lens PDF: a free PDF editor with your AI

### What it does

Open any PDF (double-click once Lens is the PDF app, drag onto the Dock, Places, Explorer
right-click › Lens › Edit PDF, or a PDF link in Lens Browser).

**Phase 1 (0.6):**
- Fast viewing: thumbnails, search, zoom, dark-mode page tint, reading position remembered.
- **Mark up:** highlight, underline, strike, pen, text box, sticky note, shapes, stamps
  (Approved, Draft, Date).
- **Fill forms** (AcroForm fields) and **sign** (draw, type or an image; signatures stored on this
  PC only, sealed like other Lens secrets).
- **Pages:** reorder by dragging thumbnails, rotate, delete, extract, insert blank, **combine**
  several PDFs and **split**.
- **Save safely:** Save writes to the same file only after keeping a backup copy
  (`%APPDATA%\LensUI\pdf-backups`, last 20); Save as copy is one click.

**AI with your chosen provider (phase 1):**
- **Ask this PDF:** a side panel (the same one Lens Browser uses) that answers with page
  references you can click ("p. 4").
- **Summarise** (TL;DR, key points, by section), **Explain** a selection, **Translate** a
  selection or page.
- **Scanned PDFs:** text is read with Windows OCR (`snip/ocr.rs`, on the PC) so search, copy and
  AI work on scans too.
- Whichever provider is set in AI settings answers: local (Ollama, LM Studio, llama.cpp) by
  default, or Claude with the user's key. With "local only" privacy, nothing leaves the PC. The
  panel always shows which model answered ("Answered on this PC · llama3").

**Phase 2 (0.6.x):** **Fill this form for me** (AI proposes field values from your notes or a
previous form; you see every value on the approval card before it is written), **redact** (true
redaction: the region's text is removed and the area flattened, not just covered with a black box),
compare two versions, and "Send to Claude" for Claude Desktop users through MCP (part 3).

### How it's built

- A built-in Lens Browser page, `lens://pdf?file=…` (see part 4), opening as a tab. Like every
  tab it is its own webview, and as a built-in page it loads no remote content and gets only the
  PDF commands, so a local file never shares a webview or permissions with a web page.
- **PDF.js** (Apache-2.0) renders and extracts text; **pdf-lib** (MIT) writes annotations, form
  values, signatures and page changes. Both bundled, no network. Licences added to
  THIRD_PARTY_NOTICES.md.
- Files are read and written by Rust commands (`pdf_open`, `pdf_save`, `pdf_backup`) that only
  touch the path the user opened or chose in a save dialog, never arbitrary paths from the page.
- **Default PDF app:** "Make Lens your PDF app" registers a per-user ProgID and capabilities (HKCU
  only, marked as Lens's, like `browser/default_browser.rs`) and opens Windows' Default apps on
  `.pdf`. Remove all Lens changes and the uninstaller take it out.
- AI requests go through `ai::ai_ask` with the page text as context (chunked, with page numbers
  so answers can cite pages), honouring the privacy setting.

---

## 3. Connect Claude to Lens in one click

### Where it stands

Lens is already an MCP server (`win_mcp.rs`, docs/MCP.md) with Lens Control tools, grants, an audit
log and the approval card. Connecting takes three separate steps in different places: turn on
"Allow AI apps to connect", run *Connect Claude Desktop…* in Settings › Connections and confirm a
config diff, or copy a `claude mcp add` command for Claude Code. Then restart Claude Desktop.

### What changes

- **One Connect Claude card**, in setup (Extras slide), Settings › Connections and Places:
  - Detects what's installed: Claude Desktop (normal or Store install), Claude Code (`claude` on
    PATH), both or neither (with a link to get Claude).
  - **One button per client.** It turns on Lens's MCP server (saying so), writes the Claude Desktop
    entry with the existing surgical, hash-checked edit, or runs `claude mcp add --scope user …`
    for you (showing the command and its output), and tells you to restart Claude Desktop with a
    button that does it when Claude is idle.
  - **A live check:** "Claude Desktop connected · last used 2 min ago" from the MCP handshake, or a
    clear reason when it isn't (Lens MCP off, Claude not restarted, wrong exe path after an update).
  - **What Claude may do**, as three presets over the existing grants: **Look only** (windows,
    settings, tabs: read), **Ask before changes** (default; every change goes through the approval
    card), **Trusted with undo** (low-risk changes run, still logged and undoable). Advanced opens
    the per-tool grants.
- **A Claude Desktop extension file** as a second route: a signed `Lens.mcpb` (Claude Desktop's
  one-click extension format) published with each release, so people can install Lens into Claude
  by double-clicking. Check the current format and signing requirements when building it.
- **More for Claude to work with** (each its own capability in grants, off until allowed):
  - **Files:** read (and later write) only inside folders the user lists in Places, never the whole
    disk.
  - **PDF:** open, read text with page numbers, add an annotation or fill a field (writes need OK).
  - **Shelf and Notes:** read and add.
  - **Messages:** Matrix rooms only (the one route Lens reads legitimately), reply needs OK.
  - MCP **resources** (the current window list, recent files, the open PDF) and **prompts** ("tidy
    my windows", "summarise this PDF") alongside tools, since the server is tools-only today.
- **Claude as Lens's own AI:** a "Use Claude for Lens AI" step that stores the API key in Windows
  Credential Manager (`ai/secrets.rs`) and sets privacy to "Claude allowed", for people who want
  Lens's palette, PDF panel and browser side panel to use Claude directly.

### How it works (changes)

| Area | Change |
| ---- | ------ |
| Detection | `bridge/claude_config.rs` gains Claude Code detection (`claude --version`, PATH lookup) next to the Desktop config search. |
| Claude Code connect | Runs `claude mcp add --scope user lens-ui -- "<exe>" --mcp-stdio` as a child process with no console, shows output, and `claude mcp remove` for Disconnect. |
| Health | `mcp_status_cmd` returns `{ serverOn, clients: [{ name, lastSeen }], exePathCurrent }`; a stale exe path after an install move offers Fix. |
| Grants presets | Pure mapping in `control/grants.rs` from preset to per-tool grants, unit-tested; the card shows the current preset or "Custom". |
| New tools | `lens_files_*`, `lens_pdf_*`, `lens_shelf_*`, `lens_notes_*`, `lens_messages_*` in `control/tools.rs`, each with capability, risk and approval preview like the existing tools. |
| Release | `release.yml` builds and attaches `Lens.mcpb`. |

---

## 4. One hub: Lens Apps and friends inside Lens Browser

### Why

Lens now opens several separate windows: Lens Apps, Lens Browser, Messages, Notes, soon Lens PDF.
To a new user that is a lot of programs to learn, and setup already ends by opening two of them
one after another. Making the browser the hub means one window, one sidebar, one search, one set of
keyboard shortcuts.

### What people get

- Lens Browser's sidebar gets a **Lens** section above the spaces: **Apps**, **PDFs**,
  **Messages**, **Notes**, **Places** (and later Music). Each opens as a pinned built-in tab.
- **Lens Apps becomes `lens://apps`** inside the browser: the same catalogue, detail pages, one-click
  installs and setup recipes, now with browser niceties (back/forward, tabs for comparing two apps,
  search from the address bar: type `apps blender`).
- The address bar searches everything Lens has: web, your files (Places), apps in the store, your
  PDFs and notes, Lens settings.
- The **new-tab page** gets a Lens row: recent files, recent PDFs, unread messages and a few app
  picks, above most-visited sites.
- Everything that opened a separate window now opens the tab instead: the Dock's Lens Apps button,
  the optional desktop icon, `lens://apps` links, setup's Lens Apps slide and "Open" buttons, the
  launcher and Command. The first launch after setup opens one window (the browser on its welcome,
  with Apps one click away), not two.
- **Still works for people who don't want a browser:** "Open in its own window" on any built-in
  tab pops it out (a browser window with only that tab and no address bar), and a setting keeps
  Lens Apps in its own window for those who prefer it.

### How it's built

- **Built-in pages** are a new tab kind in the browser host: a tab whose webview loads Lens's own
  bundle at `lens://<page>` instead of a remote URL. They get a narrow capability per page (Apps:
  the catalogue and install commands; PDF: the PDF commands; Messages: its model), unlike web tabs,
  which still get no IPC at all (`capabilities/browser.json`). Remote pages can never navigate to
  or frame a built-in page.
- The existing surfaces are reused, not rewritten: the Lens Apps surface, Messages panel and Notes
  app mount inside the built-in tab with the browser's chrome around them.
- `lens://apps` and the other entry points route to `browser_open_builtin("apps")`; the old Apps
  window stays only behind the "own window" setting.
- Installs started from the Apps tab keep their current safety model (one click per install,
  winget ids verified, reversible recipes) and show progress in the browser's downloads panel.

### Phases

Phase 2 (0.6 should, with Places and PDF): built-in tab kind, Lens Apps and PDF as built-in pages,
entry points rerouted, setup opening one window. Phase 3 (0.6.x): Messages and Notes moved in,
address-bar search across Lens, the new-tab Lens row.

---

## Phases

| Phase | Ships | Done when |
| ----- | ----- | --------- |
| 1 (0.6 must) | One-click Connect Claude (Desktop + Code), live check, permission presets. | A fresh PC goes from nothing to Claude Desktop listing Lens's windows in under a minute, with no file editing. |
| 2 (0.6 should) | Lens Browser as the hub: built-in tabs, Lens Apps moved in (`lens://apps`), one window after setup. Places menu (Documents, Mail, Messages, PDFs, Pinned). Lens PDF phase 1 as a built-in tab with Ask/Summarise/Explain/Translate and OCR. "Make Lens your PDF app". | A form filled and signed, pages combined, and a summary with page links, on Campton's PC, with local AI and with Claude. |
| 3 (0.6.x) | Messages and Notes inside the browser, address-bar search across Lens, new-tab Lens row. Files/PDF/Shelf/Notes/Messages MCP tools, resources and prompts, `Lens.mcpb`, Fill this form for me, true redaction. | |

## Tests

- Places: mail-target detection from mocked registry values; `mailto:` and web compose URLs
  (encoding, long bodies); pinned config validation; recent list reuse.
- PDF: pdf-lib round trips on fixture PDFs (annotations, form fields, signatures, page ops);
  saving keeps a backup and never writes outside the chosen path; OCR on a scanned fixture;
  AI context chunking keeps page numbers; privacy "local only" never calls a cloud provider.
- Claude: config edit (existing tests) plus Claude Code command building and output parsing;
  grants presets; new tools' argument validation and approval previews; the bridge still answers
  politely when Lens is off.
- Hub: built-in tabs get only their own capability and web tabs still get none; a web page cannot
  navigate to, open or frame `lens://apps`; every old Lens Apps entry point opens the tab; "own
  window" pops out and remembers.
- Parity: Places flyout, PDF tab (dark/light), Lens Apps tab, Connect Claude card states.

## Risks

- **Browser as the only door:** people who dislike browsers must still find their tools; the "own
  window" pop-out and the Dock/launcher entries cover that.

- **Scope:** a PDF editor is a product of its own. Phase 1 deliberately leans on PDF.js and pdf-lib
  and leaves redaction and AI form filling for 0.6.x.
- **Mail expectations:** people may expect Lens to read and triage mail. It won't read web mail
  (legitimacy rule); say so plainly and point to the Matrix and notification routes.
- **Claude config drift:** Claude Desktop's config location and extension format can change; the
  live check and the Fix button exist for that.

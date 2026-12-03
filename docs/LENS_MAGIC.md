# Lens Magic

**A little magic across your desktop. Any model. Your PC. No telemetry, ever.**

Lens Magic is the AI built into Lens. It isn't a chat window bolted on the side. It sits in the
places you already use (the dock, the Top Bar, Lens Browser, search, right-click and Snip), sees
which app you're in, and offers what fits. You choose the model, and it starts off.

## The Lens Magic promise

| Promise | What it means | How we know |
| --- | --- | --- |
| **Helpful everywhere** | One Magic across the dock, Top Bar, Lens Browser, search, right-click and Snip. | Every surface runs through the same engine, safety check and approval cards (docs/AI.md, docs/AGENT_SAFETY.md). |
| **Any model you choose** | Claude, OpenAI, Gemini, OpenRouter, Groq or Mistral with your own key, or a local model through Ollama, LM Studio or llama.cpp. Switch any time. | Keys are encrypted with Windows DPAPI and never shown, logged or exported (`src-tauri/src/ai/secrets.rs`). |
| **Local by default** | It starts off. When you turn it on, it keeps everything on this PC until you pick a cloud AI, and even then it can ask before every send. | Local only is the default privacy mode. Cloud AIs are refused before a request is built (`privacy::gate`). |
| **No telemetry, ever** | No account, no analytics and no tracking. Magic doesn't learn from you or keep a profile; each request carries only what you attached. | `networkInventory.test.ts` fails if the code names an analytics or account host, and the usage log never stores your text (`usage_lines_hold_metadata_only`). |

## Where Magic lives

These are all one Lens Magic, using the AI you picked, the same safety check and the same approvals.

| Place | How you reach it |
| --- | --- |
| **The Magic orb** | On the right of the Top Bar. Ideas for the app you're in, your routines, quick actions and tips. |
| **Lens Command** | Ctrl+Alt+Space. Ask anything, run a desktop command, or type / for your own commands. |
| **Magic menu** | Ctrl+Alt+right-click on anything: a link, a file, selected text, a window. |
| **Magic snip** | Hold right-click on a page in Lens Browser and drag over what you mean. |
| **Magic Search** | Select text anywhere, then Magic Search on the selection bar. |
| **In the dock** | Press Tab in dock search to ask instead of search. Every app's menu ends with **Lens ›**. |

## Choose your AI

Settings › Lens Magic › AI engine.

- **Built in.** An offline helper with no model and no network. It runs desktop commands ("dark
  mode", "volume 30", "do not disturb for an hour") and does maths and conversions.
- **A local model.** Lens finds Ollama, LM Studio or a llama.cpp server on this PC by itself.
  Nothing leaves your PC.
- **Claude.** Picking Claude opens the **Connect AI** pop-out, which shows three ways and how each
  one connects:
  - **Claude app, on your Claude plan** (recommended). Lens adds its connector (MCP) to Claude for
    Windows in one press. After that, anything you ask Lens Magic opens Claude with the question
    typed (Claude's own `claude://` link); you press Enter there, Claude answers on your plan and
    uses Lens to see and arrange your desktop, with Lens's approval card on every change.
  - **Claude Code, on your Claude plan.** The same, in Claude Code (`claude-cli://` link).
  - **Inside Lens, with an API key.** Claude answers right in the flyout through the Anthropic API,
    billed per use and separately from a Claude plan.

  Lens never asks for your Claude sign-in. Anthropic lets a Claude plan be used only in its own
  apps and asks other apps not to handle Claude sign-ins or tokens
  ([policy](https://code.claude.com/docs/en/legal-and-compliance)), so the plan is used through
  the Claude app itself. The pop-out's **Other AI apps** tab has copy-ready setup for Codex CLI,
  VS Code and any MCP app (Cursor, Windsurf, LM Studio, Gemini CLI…).
- **Other AI, with your own key.** OpenAI, Google Gemini, OpenRouter, Groq or Mistral. Each has a
  fixed address in Lens and its own encrypted key. Type any model name the service offers, or
  leave it empty for a sensible default.

The privacy setting decides what may go to a cloud AI: **Keep everything on this PC** (the
default), **Ask me before sending**, or **Allow cloud without asking**.

## Make it yours

Settings › Lens Magic › Make it yours. Nothing here learns from you on its own: you write it, you
can see all of it, and **Reset** deletes it. It's kept in one file on this PC,
`%APPDATA%\LensUI\magic.json`.

- **Routines.** A name and a few plain steps, like *Focus*: "do not disturb for 60 minutes",
  "volume 20". Each step is checked as you type (a tick means Lens understands it). Run a routine
  from the orb, by typing its name in Lens Command (or "run focus"), or with **Run** in Settings.
  Routines use the offline engine, so they work with any AI or none. Steps that need your OK
  still ask first.
- **Skills.** Instructions Lens Magic follows while a skill is on, whatever AI you use. For
  example, *Short answers* or *Release notes*. They import and export as `SKILL.md` files (a
  `name` and `description` front matter, then the instructions), so you can share them.
- **Your commands.** Your own `/` commands live in Lens Command (Settings › Lens Magic › Lens
  Command). Make Lens Magic do the same thing the same way every time, like `/standup` or `/tidy`.

## The Magic orb

The orb on the right of the Top Bar replaced the "?" button in 0.6. Press it and a flyout opens
under the bar with help and actions for whatever is on screen. Press it again, press Esc, or click
somewhere else to close it.

- **The app you were using.** The flyout names it ("Edge · Browser") and offers the Lens Command
  commands that fit it: Summarise and Ask about this page in a browser, Explain this error in a
  terminal, Review code in a code editor, Rewrite and Translate in Office and notes apps.
- **Which AI answers**, beside the name. Press it to change it in Settings.
- **Window actions** for that app: snap left or right, maximise, move to the next display (with
  more than one), keep on top, and snip just that window.
- **Ask Lens.** Type a question and press Enter, or hold the mic to talk (once voice is set up;
  otherwise the mic opens voice setup). While you type, the Guide's own answers appear first, each
  with **Show me**, so most "how do I…?" questions are answered instantly without any AI. Type a
  routine's name and Enter runs it.
- **Your routines**, one press each. Their steps, and any Allow they need, show right there.
- **Quick actions:** Snip, Search, Command, Clipboard, Shelf, Overview, Customise and Quiet
  (Do not disturb).
- **What can I do here?** Starter questions for the app in front and tips for features you haven't
  tried yet. Close a tip and it doesn't come back.
- **Shortcuts, Guide and About Magic.** Lens's keyboard shortcuts as you've set them, plus the
  Windows ones people ask about most, and the switch for tips and first-time hints.

### Privacy and safety in the orb

- The orb only reads the front window's title and program name, on this PC. Nothing is sent
  anywhere until you ask something.
- Asking and the app commands are handed to Lens Command and run there. They use the AI you chose,
  the same safety check and the same approvals as anything you type into Command.
- The window is built the first time you press the orb, never at start-up.

## Tips and first-time hints

Lens shows a short hint the first time you open some places (Lens Magic, Command, Settings). Close
it with × and it never comes back. **Hide all tips** on any hint, or the switch under Lens Magic ›
Shortcuts, turns every hint off; the same switch turns them back on. Hints are kept in the Guide's
local progress file in `%APPDATA%\LensUI\guide\`.

Buttons without words show a short styled tooltip when you rest the pointer on them.

## For contributors

- Brand words live in `src/lensmagic/brand.ts` (name, tagline, promises, places). Settings, setup
  and the orb read them from there, and `lensMagicBrand.test.ts` checks this page says the same.
  Don't add a promise without a proof in docs/claims.md.
- "Magic" names the moves of one Lens Magic (the orb, Magic menu, Magic snip, Magic Search). A new
  AI feature joins Lens Magic; it doesn't get a brand of its own.
- Engine: `src-tauri/src/ai/` (docs/AI.md). Other cloud AIs: `providers/cloud.rs`. Routines and
  skills: `ai/magic.rs` (no network code; a test checks).

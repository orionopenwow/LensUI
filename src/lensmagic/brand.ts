// Lens Magic's identity in one place: the name, the line, the four promises and where Magic
// lives. Settings, setup, the orb flyout and Help all read from here, so the words can't drift
// apart (lensMagicBrand.test.ts checks the docs say the same).
//
// Each promise names the proof behind it (docs/claims.md). Don't add a promise here without one.

export const MAGIC_NAME = "Lens Magic";

export const MAGIC_TAGLINE = "A little magic across your desktop.";
/** The line that follows the tagline wherever there's room. */
export const MAGIC_SUBLINE = "Any model. Your PC. No telemetry, ever.";

export interface MagicPromise {
  id: "everywhere" | "any-model" | "local" | "no-telemetry";
  title: string;
  text: string;
  /** What makes it true (a test or a code rule), shown under "How we know". */
  proof: string;
}

export const MAGIC_PROMISES: MagicPromise[] = [
  {
    id: "everywhere",
    title: "Helpful everywhere",
    text: "One Magic across the dock, Top Bar, Lens Browser, search, right-click and Snip. It knows which app you're in and offers what fits.",
    proof: "Every surface runs through the same engine, the same safety check and the same approval cards.",
  },
  {
    id: "any-model",
    title: "Any model you choose",
    text: "Claude, OpenAI, Gemini, OpenRouter, Groq or Mistral with your own key, or a local model through Ollama or LM Studio. Switch any time.",
    proof: "Your keys are encrypted on this PC with Windows DPAPI and never shown, logged or exported.",
  },
  {
    id: "local",
    title: "Local by default",
    text: "It starts off. Turn it on and it keeps everything on this PC until you pick a cloud AI, and even then it can ask before every send.",
    proof: "Local only is the default privacy mode; cloud AIs are refused before a request is built.",
  },
  {
    id: "no-telemetry",
    title: "No telemetry, ever",
    text: "No account, no analytics and no tracking. Magic doesn't learn from you or keep a profile; each request carries only what you attached.",
    proof: "A test fails if Lens's code names any analytics or account host, and the usage log never stores your text.",
  },
];

export interface MagicPlace {
  id: string;
  name: string;
  /** How you reach it. */
  how: string;
  /** Settings deep link (`page#section`). */
  settings: string;
}

/** Where Magic lives. The names are the "moves" of one Lens Magic, not separate products. */
export const MAGIC_PLACES: MagicPlace[] = [
  { id: "orb", name: "The Magic orb", how: "On the right of the Top Bar. Ideas for the app you're in.", settings: "ai#meet" },
  { id: "command", name: "Lens Command", how: "Ctrl+Alt+Space. Ask anything, or type / for your commands.", settings: "ai#command" },
  { id: "menu", name: "Magic menu", how: "Ctrl+Alt+right-click on anything.", settings: "ai#magic" },
  { id: "snip", name: "Magic snip", how: "Hold right-click on a page in Lens Browser.", settings: "ai#browser" },
  { id: "search", name: "Magic Search", how: "Select text, then Magic Search on the selection bar.", settings: "ai#selectionbar" },
  { id: "dock", name: "In the dock", how: "Tab in dock search to ask; Lens › on any app's menu.", settings: "dock#behaviour" },
];

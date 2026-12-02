/**
 * Flyouts in the Dock's style (DESIGN.md §3.9): every Lens menu and flyout on the desktop wears the
 * Dock's finish (`dock.finish`) and rim (`dock.edge`), so the Dock, the Top Bar and everything they
 * open read as one set.
 *
 * How. In the desktop's own windows (FINISH_SURFACES) <body> carries the finish classes
 * (`lens-fx df-on df-<id> df-ink-* de-on de-<id>`), so the finish's tokens from
 * src/dock/finishes.css are inherited by every flyout in the window. src/styles/flyoutFinish.css
 * paints the flyouts' panels with them: the material on a solid base (readable over any wallpaper),
 * the rim, and for materials that keep their colour in every theme (ink "dark"/"light") the text,
 * hairline and card tokens of that material. Here we also re-derive the accent tokens for such a
 * material (a white switch would vanish on Paper), with the same contrast fitting as any theme.
 *
 * Classic adds no `df-on`, so with the default finish every flyout looks exactly as before (and a
 * theme look keeps its own panels). Bare (no plate) leaves flyouts in the theme's look too. Lens
 * apps, Settings and setup are windows, not flyouts: they keep the theme's look, and they draw
 * finish previews that must not inherit the chosen finish.
 *
 * Live: applyThemeToDocument calls this on every config change, in every window.
 */
import { dockEdgeClasses, dockFinishClasses, dockFinishInfo } from "../dock/finishes";
import { scopedAccentVariables, wornAccent } from "../themes/accentTokens";

/** The desktop's own windows: the Dock, the Top Bar and the flyouts and menus they open. */
export const FINISH_SURFACES: ReadonlySet<string> = new Set([
  "dock",
  "topbar",
  "quicksettings",
  "launcher",
  "palette",
  "widgets",
  "notifications",
  "desktopfolder",
  "overview",
  "command",
  "edgeshelf",
  "bubble",
  "magicsearch",
  "sizeflyout",
  "magic",
  "lensmagic",
  "magicstart",
  "voicehud",
  // Lens's own windows wear it too (Settings, the apps): the window's background takes the material.
  // Finish previews inside them (Settings › Dock & Bar) restore the theme's own tokens, so each still
  // shows its own finish (flyoutFinish.css, "Previews").
  "settings",
  "apps",
  "coreapp",
  "browser",
  "studio",
  "dashboard",
  "cleaner",
  "testerhub",
]);

/**
 * The finish the flyouts wear. Under a theme look (data-look on <html>) the default Matte defers to
 * the look's own panels, as the Dock and Top Bar do (src/themes/looks/looks.css); a material the
 * person picked still wins.
 */
export function flyoutFinishId(finish?: string | null, look = false): string {
  const id = dockFinishInfo(finish).id;
  return look && id === "matte" ? "classic" : id;
}

/** Classes <body> carries in a desktop window: empty in Classic with no rim, and outside the desktop. */
export function flyoutFinishClasses(finish?: string | null, edge?: string | null, look = false): string {
  const f = dockFinishClasses(flyoutFinishId(finish, look));
  const e = dockEdgeClasses(edge);
  return ["lens-fx", f, e].filter(Boolean).join(" ");
}

function currentSurface(): string {
  try {
    return new URLSearchParams(window.location.search).get("surface") || "dock";
  } catch {
    return "dock";
  }
}

let applied: string[] = [];
let appliedAccent: string[] = [];
let lastKey = "";

/** Applies (or clears) the Dock's finish on this window's flyouts. Cheap when nothing changed. */
export function applyFlyoutFinish(finish?: string | null, edge?: string | null, surface: string = currentSurface()): void {
  if (typeof document === "undefined" || !document.body) return;
  const body = document.body;
  const on = FINISH_SURFACES.has(surface);
  const look = !!document.documentElement.dataset.look;
  const classes = on ? flyoutFinishClasses(finish, edge, look).split(" ") : [];
  const info = dockFinishInfo(flyoutFinishId(finish, look));
  const accent = wornAccent() ?? "";
  const key = `${classes.join(" ")}|${on ? info.ink : ""}|${accent}|${document.documentElement.dataset.scheme ?? ""}`;
  if (key === lastKey && classes.every((c) => body.classList.contains(c))) return;
  lastKey = key;

  for (const c of applied) if (!classes.includes(c)) body.classList.remove(c);
  for (const c of classes) body.classList.add(c);
  applied = classes;

  // A material that keeps its colour in every theme: the accent tokens for that material.
  for (const k of appliedAccent) body.style.removeProperty(k);
  appliedAccent = [];
  if (on && info.id !== "classic" && info.id !== "bare" && info.ink !== "theme") {
    const sample = getComputedStyle(body).getPropertyValue("--df-sample").trim();
    if (/^#[0-9a-f]{6}$/i.test(sample)) {
      const scheme = info.ink === "dark" ? "light" : "dark";
      const fg = scheme === "light" ? "#18181B" : "#FAFAFA";
      const onFg = scheme === "light" ? "#FAFAFA" : "#09090B";
      const vars = scopedAccentVariables(
        { accent: accent || fg, surface: sample, card: sample, scheme },
        { ui: fg, onUi: onFg }
      );
      for (const [k, v] of Object.entries(vars)) {
        body.style.setProperty(k, v);
        appliedAccent.push(k);
      }
    }
  }
}

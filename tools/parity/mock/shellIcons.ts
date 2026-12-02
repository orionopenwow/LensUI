// Harness stand-ins for `get_shell_icon` (src-tauri/src/shell_icons.rs). The cloud harness has no
// Windows shell, so these are hand-drawn SVGs in the spirit of Windows 11's file icons (folder,
// zip, document, sheet, picture thumbnail and so on) for screenshots only. The app itself always
// shows the icons Windows returns. `?fileicons=minimal` switches the harness to Lens's line icons.
const svg = (body: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${body}</svg>`)}`;

const FOLDER = `<defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD769"/><stop offset="1" stop-color="#F2B92B"/></linearGradient></defs>
<path d="M4 11a3 3 0 0 1 3-3h11l4 4h19a3 3 0 0 1 3 3v3H4z" fill="#E1A21B"/>
<rect x="4" y="15" width="40" height="27" rx="3" fill="url(#f)"/>`;

const page = (band: string, glyph = "") => `<path d="M11 4h18l10 10v28a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="#FFFFFF" stroke="#C9CDD3"/>
<path d="M29 4v8a2 2 0 0 0 2 2h8" fill="#E9ECF0" stroke="#C9CDD3"/>${band}${glyph}`;

const badge = (color: string, letter: string) => `<rect x="4" y="22" width="22" height="20" rx="3" fill="${color}"/><text x="15" y="37" font-family="Segoe UI, Arial" font-weight="700" font-size="14" fill="#fff" text-anchor="middle">${letter}</text>`;
const lines = `<g stroke="#B8BEC7" stroke-width="2" stroke-linecap="round"><path d="M15 20h16M15 25h16M15 30h12M15 35h14"/></g>`;

const ICONS: Record<string, string> = {
  folder: svg(FOLDER),
  zip: svg(`${FOLDER}<rect x="21" y="15" width="6" height="27" fill="#5B6472"/><g fill="#E8EBEF"><rect x="22" y="17" width="4" height="2"/><rect x="22" y="21" width="4" height="2"/><rect x="22" y="25" width="4" height="2"/></g><rect x="20.5" y="29" width="7" height="8" rx="1.5" fill="#3A414C"/>`),
  pdf: svg(page(badge("#D93025", "PDF").replace('font-size="14"', 'font-size="9"'))),
  docx: svg(page(lines + badge("#185ABD", "W"))),
  xlsx: svg(page(`<g fill="#D7EBDD"><rect x="15" y="18" width="18" height="18"/></g><g stroke="#8CC09D"><path d="M15 24h18M15 30h18M21 18v18M27 18v18"/></g>` + badge("#107C41", "X"))),
  txt: svg(page(lines)),
  code: svg(page(`<text x="24" y="33" font-family="Consolas, monospace" font-weight="700" font-size="13" fill="#2F6FD6" text-anchor="middle">{ }</text>`)),
  json: svg(page(`<text x="24" y="33" font-family="Consolas, monospace" font-weight="700" font-size="13" fill="#B7791F" text-anchor="middle">{ }</text>`)),
  mp3: svg(page(`<path d="M28 18v13a4 4 0 1 1-2-3.5V21l-7 2v10a4 4 0 1 1-2-3.5V20z" fill="#E3008C"/>`)),
  exe: svg(`<rect x="6" y="8" width="36" height="32" rx="4" fill="#F3F4F6" stroke="#B9BFC8"/><rect x="6" y="8" width="36" height="8" rx="4" fill="#2B78D9"/><rect x="6" y="12" width="36" height="4" fill="#2B78D9"/><circle cx="11" cy="12" r="1.5" fill="#fff"/><rect x="12" y="22" width="24" height="12" rx="2" fill="#DCE6F5"/>`),
  setup: svg(`<path d="M8 18l16-8 16 8v18l-16 8-16-8z" fill="#C8924A"/><path d="M8 18l16 8 16-8M24 26v18" stroke="#8A5E26" stroke-width="1.5" fill="none"/><path d="M8 18l16-8 16 8-16 8z" fill="#E2B373"/><rect x="28" y="28" width="14" height="14" rx="3" fill="#2B78D9"/><path d="M32 35l2.5 2.5L39 33" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>`),
  bin: svg(page("")),
  // Picture and video thumbnails: abstract scenes, never real photos.
  shot: svg(`<rect x="3" y="9" width="42" height="30" rx="2" fill="#1E2430" stroke="#fff" stroke-width="2"/><rect x="7" y="13" width="18" height="10" rx="1" fill="#3B4252"/><rect x="27" y="13" width="14" height="22" rx="1" fill="#2E3440"/><rect x="7" y="25" width="18" height="10" rx="1" fill="#4C566A"/>`),
  photo: svg(`<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7EC8F2"/><stop offset="1" stop-color="#F7D9A8"/></linearGradient></defs><rect x="3" y="8" width="42" height="32" rx="2" fill="url(#s)" stroke="#fff" stroke-width="2"/><circle cx="34" cy="17" r="4" fill="#FFF3C4"/><path d="M4 39l12-14 9 9 6-6 13 11z" fill="#D2693C"/><path d="M4 39l9-9 8 9z" fill="#A9462A"/>`),
  logo: svg(`<rect x="5" y="5" width="38" height="38" rx="3" fill="#fff" stroke="#D5D9DF"/><circle cx="24" cy="24" r="11" fill="none" stroke="#7C3AED" stroke-width="5"/><circle cx="24" cy="24" r="3" fill="#7C3AED"/>`),
  video: svg(`<rect x="3" y="8" width="42" height="32" rx="2" fill="#20314A" stroke="#fff" stroke-width="2"/><path d="M4 32c8-6 14-2 20-6s12-8 20-2v15H4z" fill="#3D6B8F"/><circle cx="24" cy="22" r="7" fill="rgba(0,0,0,.45)"/><path d="M22 18.5v7l6-3.5z" fill="#fff"/>`),
  // App shortcuts: plain coloured app tiles, no real product logos.
  app0: svg(`<rect x="6" y="6" width="36" height="36" rx="10" fill="#E8453C"/><circle cx="24" cy="24" r="9" fill="#fff"/><circle cx="24" cy="24" r="5" fill="#3B82F6"/>`),
  app1: svg(`<circle cx="24" cy="24" r="19" fill="#1DB954"/><g stroke="#0B1F12" stroke-width="3" stroke-linecap="round" fill="none"><path d="M14 19c7-2 14-1 20 2M15 25c6-1.5 11-1 17 1.6M16 31c5-1 9-.6 13 1.2"/></g>`),
  app2: svg(`<rect x="6" y="6" width="36" height="36" rx="8" fill="#1F6FEB"/><path d="M31 12l-13 12 13 12M19 24h0" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`),
  app3: svg(`<rect x="6" y="6" width="36" height="36" rx="10" fill="#1B2838"/><circle cx="30" cy="19" r="6" fill="none" stroke="#C7D5E0" stroke-width="3"/><circle cx="17" cy="30" r="4" fill="#C7D5E0"/><path d="M20 28l7-6" stroke="#C7D5E0" stroke-width="3"/>`),
};

let appSeq = 0;
const appFor = new Map<string, string>();

export function shellIconFor(path: string): string | null {
  const name = path.split("\\").pop() ?? "";
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  if (ext === "lnk") {
    // The same stand-in for the same app every run (the order icons are asked for varies).
    const known = [/chrome/i, /spotify/i, /code/i, /steam/i].findIndex((re) => re.test(name));
    if (known >= 0) return ICONS[`app${known}`];
    if (!appFor.has(path)) appFor.set(path, ICONS[`app${appSeq++ % 4}`]);
    return appFor.get(path)!;
  }
  if (!ext) return ICONS.folder;
  if (ext === "png" && /screenshot/i.test(name)) return ICONS.shot;
  if (["png", "jpg", "jpeg", "webp", "heic"].includes(ext)) return ICONS.photo;
  if (ext === "svg") return ICONS.logo;
  if (["mp4", "mov", "mkv"].includes(ext)) return ICONS.video;
  if (ext === "exe") return /setup|install/i.test(name) ? ICONS.setup : ICONS.exe;
  if (["ps1", "ts", "js", "py", "rs"].includes(ext)) return ICONS.code;
  return ICONS[ext] ?? ICONS.bin;
}

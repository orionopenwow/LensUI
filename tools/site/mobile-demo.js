// The website's Lens Mobile exhibit: the real phone page (src-tauri/src/mobile/page) with a pretend
// PC on the other end. tools/site/build.mjs copies the page to docs/site/mobile/ and loads this
// first. It swaps in a WebSocket that answers like Lens does over the real sealed protocol
// (seal.js), keeps storage in memory (nothing is saved on the visitor's machine) and skips the
// pairing step and the tour. Nothing leaves the browser tab. tools/parity/mobile/shoot.mjs uses the
// same pretend PC for its screenshots.
(function () {
  "use strict";
  var KEY = "A".repeat(43);
  var ID = "0123456789abcdef";

  // Memory-only storage, pre-seeded as a paired phone that has seen the tour.
  var mem = { "lens.mobile.prefs": JSON.stringify({ toured: true, haptics: false }) };
  var store = {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
    setItem: function (k, v) { mem[k] = String(v); },
    removeItem: function (k) { delete mem[k]; },
    clear: function () { mem = {}; },
  };
  try { Object.defineProperty(window, "localStorage", { value: store, configurable: true }); } catch (e) { /* keeps the real one */ }
  if (!/#p=/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search + "#p=" + ID + "." + KEY);

  var tile = function (glyph, bg) {
    return "data:image/svg+xml;base64," + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="' + bg + '"/><text x="24" y="31" font-size="20" text-anchor="middle" fill="#fff" font-family="Arial">' + glyph + "</text></svg>");
  };
  // Real app icons: the site's own icon set (tools/site/lib/icons.mjs), inlined by build.mjs.
  var ICONS = window.__lensDemoIcons || {};
  var apps = [
    ["Firefox", "firefox", "F", "#ff7139", true], ["Files", "explorer", "F", "#d39b22", true], ["Spotify", "spotify", "S", "#1db954", true], ["VSCodium", "vscodium", "VS", "#2a7bd1", false],
    ["Discord", "discord", "D", "#5865f2", false], ["Steam", "steam", "St", "#1b2838", false], ["Lens Browser", "lens-browser", "L", "#18181b", true], ["Notes", "lens-notes", "N", "#18181b", false],
  ].map(function (a, i) { return { id: "a" + i, name: a[0], icon: ICONS[a[1]] || tile(a[2], a[3]), running: a[4] }; });
  var windows = [
    { id: "w1", app: "Spotify", title: "Harbour Lights - Neon Coast", icon: apps[2].icon, front: false },
    { id: "w2", app: "Lens Browser", title: "Lens, the everything desktop", icon: apps[6].icon, front: true },
    { id: "w3", app: "Files", title: "Downloads", icon: apps[1].icon, front: false },
  ];
  var art = function (a, b, c) {
    return "data:image/svg+xml;base64," + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset=".55" stop-color="' + b + '"/><stop offset="1" stop-color="' + c + '"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="210" cy="96" r="44" fill="#fde68a" opacity=".9"/><path d="M0 230 L70 170 L130 210 L200 150 L300 220 L300 300 L0 300Z" fill="#0b1020" opacity=".85"/></svg>');
  };
  var tracks = [
    { title: "Harbour Lights", artist: "Neon Coast", durationMs: 214000, art: art("#0f172a", "#7c3aed", "#f472b6") },
    { title: "Slow Tide", artist: "Paper Moons", durationMs: 187000, art: art("#042f2e", "#0d9488", "#a7f3d0") },
    { title: "Glasshouse", artist: "Low Orbit", durationMs: 241000, art: art("#1c1917", "#ea580c", "#fde047") },
  ];
  var song = { i: 0, playing: true, pos: 83000, at: Date.now(), volume: 62 };

  function FakeWS() {
    var self = this;
    this.readyState = 0;
    this.ctr = 0;
    this.binaryType = "arraybuffer";
    setTimeout(function () {
      self.readyState = 1;
      self.aad = new Uint8Array(16).fill(9);
      self.onmessage && self.onmessage({ data: JSON.stringify({ t: "challenge", c: "09".repeat(16), pc: "Your PC" }) });
    }, 30);
  }
  FakeWS.prototype.push = function (obj) {
    var key = window.LensSeal.fromB64url(KEY);
    var f = window.LensSeal.frame(key, 1, this.ctr++, new TextEncoder().encode(JSON.stringify(obj)), this.aad);
    this.onmessage && this.onmessage({ data: f.buffer });
  };
  FakeWS.prototype.now = function () {
    var t = tracks[song.i];
    if (song.playing) { song.pos = Math.min(t.durationMs, song.pos + (Date.now() - song.at)); }
    song.at = Date.now();
    this.push({ t: "now", title: t.title, artist: t.artist, app: "Spotify", playing: song.playing, positionMs: song.pos, durationMs: t.durationMs, volume: song.volume });
  };
  FakeWS.prototype.send = function (bytes) {
    var key = window.LensSeal.fromB64url(KEY);
    var got = window.LensSeal.unframe(key, 0, new Uint8Array(bytes), this.aad);
    if (!got) return;
    var m = JSON.parse(new TextDecoder().decode(got.plain));
    if (m.t === "hello") {
      this.push({ t: "welcome", pc: "Your PC", level: "full", apps: apps });
      this.now();
      this.push({ t: "art", url: tracks[song.i].art });
      this.push({ t: "windows", list: windows });
    } else if (m.t === "list") {
      this.push({ t: "windows", list: windows });
    } else if (m.t === "media") {
      this.now();
      if (m.a === "play_pause" || m.a === "playpause" || m.a === "toggle") song.playing = !song.playing;
      else if (m.a === "play") song.playing = true;
      else if (m.a === "pause") song.playing = false;
      else if (m.a === "next" || m.a === "prev" || m.a === "previous") {
        song.i = (song.i + (m.a === "next" ? 1 : tracks.length - 1)) % tracks.length;
        song.pos = 0;
        this.push({ t: "art", url: tracks[song.i].art });
      } else if (m.a === "seek" && typeof m.v === "number") song.pos = m.v;
      this.now();
    } else if (m.t === "volume") {
      song.volume = m.v;
      this.now();
    } else if (m.t === "focus") {
      windows.forEach(function (w) { w.front = w.id === m.id; });
      this.push({ t: "windows", list: windows });
    }
  };
  FakeWS.prototype.close = function () {};
  window.WebSocket = FakeWS;
})();

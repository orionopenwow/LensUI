// Lens Mobile: the phone side. Served by Lens on this PC's home-network address; no third-party
// code, no fonts or anything else from the internet. ASCII only (served as-is).
//
// Protocol (src-tauri/src/mobile/mod.rs): the QR code opens http://<pc>:<port>/#p=<id>.<key>.
// The key stays on this phone (the fragment is never sent). The page opens a WebSocket to
// /ws?d=<id>; Lens sends a fresh challenge; every message after that is a sealed frame
// (seal.js) bound to that challenge, with a counter that only goes up.
(function () {
  "use strict";
  var S = window.LensSeal;
  var $ = function (id) { return document.getElementById(id); };
  var enc = new TextEncoder();
  var dec = new TextDecoder();
  var STORE = "lens.mobile.v1";
  var PREFS = "lens.mobile.prefs";

  var dev = null;          // { id, key (b64url) }
  var key = null;          // Uint8Array(32)
  var ws = null;
  var aad = null;
  var sendCtr = 0;
  var recvCtr = -1;
  var ready = false;
  var level = "full";
  var retry = 0;
  var prefs = { speed: 5, natural: false, haptics: true, toured: false };

  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: works until closed */ } }
  prefs = Object.assign(prefs, load(PREFS, {}));

  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toast.h);
    toast.h = setTimeout(function () { t.classList.remove("on"); }, 2200);
  }

  function buzz(ms) {
    if (prefs.haptics && navigator.vibrate) { try { navigator.vibrate(ms || 8); } catch (e) { /* not on iOS */ } }
  }

  function setConn(state, text) {
    var c = $("conn");
    c.classList.toggle("ok", state === "ok");
    c.classList.toggle("wait", state === "wait");
    $("connstate").textContent = text;
  }

  // ------------------------------------------------------------------ pairing

  function readDevice() {
    var m = /#p=([0-9a-f]{16})\.([A-Za-z0-9_-]{43})/.exec(location.hash);
    if (m) {
      dev = { id: m[1], key: m[2] };
      save(STORE, dev);
      // The key leaves the address bar (and the history) at once.
      history.replaceState(null, "", location.pathname);
    } else {
      dev = load(STORE, null);
    }
    if (dev) key = S.fromB64url(dev.key);
    return !!(dev && key && key.length === 32);
  }

  function phoneName() {
    var ua = navigator.userAgent;
    if (/iPhone/.test(ua)) return "iPhone";
    if (/iPad/.test(ua)) return "iPad";
    var m = /Android [\d.]+; ([^;)]+)/.exec(ua);
    if (m && !/^K$/.test(m[1])) return m[1].trim().slice(0, 40);
    if (/Android/.test(ua)) return "Android phone";
    return "Phone";
  }

  // ------------------------------------------------------------------ connection

  function connect() {
    if (!dev) return;
    setConn("wait", retry ? "Reconnecting" : "Connecting");
    ready = false;
    key = S.fromB64url(dev.key);
    try {
      ws = new WebSocket("ws://" + location.host + "/ws?d=" + dev.id);
    } catch (e) {
      return later();
    }
    ws.binaryType = "arraybuffer";
    ws.onmessage = function (ev) {
      if (typeof ev.data === "string") {
        var m = JSON.parse(ev.data);
        if (m.t === "challenge") {
          aad = S.fromHex(m.c);
          sendCtr = 0;
          recvCtr = -1;
          $("pcname").textContent = m.pc || "Your PC";
          send({ t: "hello", name: phoneName(), w: screen.width, h: screen.height });
        } else if (m.t === "refused") {
          refused(m.why);
        }
        return;
      }
      var got = S.unframe(key, 1, new Uint8Array(ev.data), aad);
      if (!got || got.counter <= recvCtr) return;
      recvCtr = got.counter;
      var msg;
      try { msg = JSON.parse(dec.decode(got.plain)); } catch (e) { return; }
      onMessage(msg);
    };
    ws.onclose = function (ev) {
      ready = false;
      if (ev.code === 4001) return refused("forgotten");
      if (ev.code === 4002) return refused("off");
      later();
    };
    ws.onerror = function () { /* onclose follows */ };
  }

  function later() {
    retry++;
    setConn("wait", "Looking for your PC");
    clearTimeout(later.h);
    later.h = setTimeout(connect, Math.min(8000, 600 * Math.pow(1.6, retry)));
  }

  function refused(why) {
    ready = false;
    if (why === "forgotten" || why === "unknown") {
      try { localStorage.removeItem(STORE); } catch (e) { /* nothing to remove */ }
      dev = null;
      showPairing();
      toast(why === "forgotten" ? "Your PC removed this phone. Scan a new code to pair again." : "This code was already used. Show a new one in Lens.");
    } else if (why === "off") {
      setConn("", "Lens Mobile is off on your PC");
      clearTimeout(later.h);
      later.h = setTimeout(connect, 5000);
    } else if (why === "full") {
      setConn("", "Too many phones are connected");
    } else {
      later();
    }
  }

  function send(obj) {
    if (!ws || ws.readyState !== 1 || !aad) return false;
    var f = S.frame(key, 0, sendCtr++, enc.encode(JSON.stringify(obj)), aad);
    ws.send(f);
    return true;
  }

  function act(obj) {
    if (!ready) { toast("Not connected yet"); return false; }
    return send(obj);
  }

  setInterval(function () { if (ready) send({ t: "ping" }); }, 15000);

  // ------------------------------------------------------------------ messages from the PC

  function onMessage(m) {
    switch (m.t) {
      case "welcome":
        ready = true;
        retry = 0;
        level = m.level || "full";
        // First connection: Lens hands this phone its own key (the QR code's key is now spent).
        if (m.rekey && /^[A-Za-z0-9_-]{43}$/.test(m.rekey)) {
          dev.key = m.rekey;
          save(STORE, dev);
        }
        $("pcname").textContent = m.pc || "Your PC";
        setConn("ok", "Connected");
        $("padlocked").hidden = level === "full";
        $("keyslocked").hidden = level === "full";
        if (m.apps) renderApps(m.apps);
        if (!prefs.toured) showTour();
        break;
      case "now": renderNow(m); break;
      case "art": setArt(m.url); break;
      case "apps": renderApps(m.apps || []); break;
      case "windows": renderWindows(m.list || []); break;
      case "game": onGame(m); break;
      case "note": toast(m.text); break;
      case "level":
        level = m.level;
        $("padlocked").hidden = level === "full";
        $("keyslocked").hidden = level === "full";
        break;
      case "bye":
        ready = false;
        setConn("", m.text || "Disconnected");
        if (m.forget) refused("forgotten");
        break;
    }
  }

  // ------------------------------------------------------------------ tabs

  function setTab(t) {
    document.body.dataset.tab = t;
    var bs = $("tabs").querySelectorAll("button");
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle("on", bs[i].dataset.tab === t);
    if (t === "apps") act({ t: "list" });
    if (t === "keys") setTimeout(function () { $("type").focus(); }, 60);
  }
  $("tabs").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (b) { setTab(b.dataset.tab); buzz(4); }
  });

  // ------------------------------------------------------------------ trackpad

  var pad = $("pad");
  var touches = {};
  var pend = { dx: 0, dy: 0, sx: 0, sy: 0 };
  var gesture = null;     // { n, start, moved, x, y, t }
  var lastTap = 0;
  var dragging = false;
  var raf = 0;

  function gain(v) {
    // Pointer acceleration: slow moves stay precise, fast flicks cross the screen.
    var base = 0.6 + prefs.speed * 0.22;
    return base * (1 + Math.min(2.6, Math.max(0, v - 0.25) * 1.8));
  }

  function flush() {
    raf = 0;
    if (Math.abs(pend.dx) >= 1 || Math.abs(pend.dy) >= 1) {
      var dx = Math.trunc(pend.dx), dy = Math.trunc(pend.dy);
      pend.dx -= dx; pend.dy -= dy;
      act({ t: "move", dx: dx, dy: dy });
    }
    if (Math.abs(pend.sx) >= 1 || Math.abs(pend.sy) >= 1) {
      var sx = Math.trunc(pend.sx), sy = Math.trunc(pend.sy);
      pend.sx -= sx; pend.sy -= sy;
      act({ t: "scroll", dx: sx, dy: sy });
    }
  }
  function queue() { if (!raf) raf = requestAnimationFrame(flush); }

  function ripple(x, y) {
    var r = $("ripple"), b = pad.getBoundingClientRect();
    r.style.left = (x - b.left) + "px";
    r.style.top = (y - b.top) + "px";
    r.classList.remove("go");
    void r.offsetWidth;
    r.classList.add("go");
  }

  function count() { return Object.keys(touches).length; }

  pad.addEventListener("pointerdown", function (e) {
    if (e.target.closest(".scrollstrip")) return;
    pad.setPointerCapture(e.pointerId);
    pad.classList.add("active", "used");
    var now = performance.now();
    touches[e.pointerId] = { x: e.clientX, y: e.clientY, t: now };
    var n = count();
    if (n === 1) {
      gesture = { n: 1, start: now, moved: 0, x: e.clientX, y: e.clientY };
      // Tap, then hold: drag.
      if (now - lastTap < 280 && level === "full") {
        dragging = true;
        act({ t: "button", b: "left", down: true });
        buzz(12);
      }
    } else if (gesture) {
      gesture.n = Math.max(gesture.n, n);
    }
  });

  pad.addEventListener("pointermove", function (e) {
    var p = touches[e.pointerId];
    if (!p) return;
    var now = performance.now();
    var dx = e.clientX - p.x, dy = e.clientY - p.y;
    var dt = Math.max(1, now - p.t);
    p.x = e.clientX; p.y = e.clientY; p.t = now;
    if (gesture) gesture.moved += Math.abs(dx) + Math.abs(dy);
    var n = count();
    if (n === 1) {
      var g = gain(Math.hypot(dx, dy) / dt);
      pend.dx += dx * g; pend.dy += dy * g;
    } else if (n === 2) {
      // Two fingers: each finger reports half the scroll.
      var k = prefs.natural ? 1 : -1;
      pend.sx += dx * 0.5 * -k * 1.2; pend.sy += dy * 0.5 * k * 1.2;
    } else if (n >= 3 && gesture && !gesture.fired) {
      gesture.sx = (gesture.sx || 0) + dx / n;
      gesture.sy = (gesture.sy || 0) + dy / n;
      if (Math.abs(gesture.sx) > 70) { gesture.fired = true; act({ t: "lens", a: gesture.sx < 0 ? "desktop_next" : "desktop_prev" }); buzz(14); }
      else if (gesture.sy < -70) { gesture.fired = true; act({ t: "lens", a: "overview" }); buzz(14); }
      else if (gesture.sy > 70) { gesture.fired = true; act({ t: "lens", a: "show_desktop" }); buzz(14); }
    }
    queue();
  });

  function up(e) {
    if (!touches[e.pointerId]) return;
    delete touches[e.pointerId];
    if (count() > 0) return;
    pad.classList.remove("active");
    var now = performance.now();
    var g = gesture;
    gesture = null;
    if (dragging) {
      dragging = false;
      act({ t: "button", b: "left", down: false });
      lastTap = 0;
      return;
    }
    if (!g || g.fired) return;
    var quick = now - g.start < 240 && g.moved < 14;
    if (!quick) return;
    if (g.n === 1) {
      act({ t: "click", b: "left" });
      lastTap = now;
      ripple(g.x, g.y);
      buzz(6);
    } else if (g.n === 2) {
      act({ t: "click", b: "right" });
      ripple(g.x, g.y);
      buzz(10);
    } else if (g.n === 3) {
      act({ t: "click", b: "middle" });
    }
  }
  pad.addEventListener("pointerup", up);
  pad.addEventListener("pointercancel", up);

  // The edge strip: one finger scrolls.
  (function () {
    var strip = $("scrollstrip"), y = null;
    strip.addEventListener("pointerdown", function (e) { e.stopPropagation(); strip.setPointerCapture(e.pointerId); y = e.clientY; pad.classList.add("used"); });
    strip.addEventListener("pointermove", function (e) {
      if (y === null) return;
      var d = e.clientY - y; y = e.clientY;
      pend.sy += d * (prefs.natural ? 1.4 : -1.4);
      queue();
    });
    var end = function () { y = null; };
    strip.addEventListener("pointerup", end);
    strip.addEventListener("pointercancel", end);
  })();

  // Physical-feeling mouse buttons: press and hold drags.
  [["lbtn", "left"], ["rbtn", "right"], ["mbtn", "middle"]].forEach(function (pair) {
    var b = $(pair[0]);
    b.addEventListener("pointerdown", function (e) { e.preventDefault(); b.classList.add("down"); act({ t: "button", b: pair[1], down: true }); buzz(8); });
    var rel = function () { if (!b.classList.contains("down")) return; b.classList.remove("down"); act({ t: "button", b: pair[1], down: false }); };
    b.addEventListener("pointerup", rel);
    b.addEventListener("pointercancel", rel);
    b.addEventListener("pointerleave", rel);
  });

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-lens]");
    if (b) { act({ t: "lens", a: b.dataset.lens }); buzz(8); return; }
    b = e.target.closest("[data-media]");
    if (b) { act({ t: "media", a: b.dataset.media }); buzz(8); return; }
  });

  // Hold to talk: Lens listens while the button is held (voice must be set up on the PC).
  (function () {
    var v = $("voicebtn"), held = false;
    v.addEventListener("pointerdown", function (e) { e.preventDefault(); held = true; v.classList.add("down"); act({ t: "voice", down: true }); buzz(12); });
    var rel = function () { if (!held) return; held = false; v.classList.remove("down"); act({ t: "voice", down: false }); };
    v.addEventListener("pointerup", rel);
    v.addEventListener("pointercancel", rel);
    v.addEventListener("pointerleave", rel);
  })();

  // ------------------------------------------------------------------ keyboard

  var mods = {};
  var typed = "";
  var ta = $("type");
  function modList() { return Object.keys(mods).filter(function (k) { return mods[k]; }); }
  function clearMods() {
    mods = {};
    var bs = $("mods").querySelectorAll(".mod");
    for (var i = 0; i < bs.length; i++) bs[i].classList.remove("on");
  }
  $("mods").addEventListener("click", function (e) {
    var b = e.target.closest(".mod");
    if (!b) return;
    mods[b.dataset.mod] = !mods[b.dataset.mod];
    b.classList.toggle("on", mods[b.dataset.mod]);
    buzz(5);
  });
  $("keygrid").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    act({ t: "key", k: b.dataset.key, mods: modList() });
    clearMods();
    buzz(6);
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-combo]");
    if (!b) return;
    var parts = b.dataset.combo.split("+");
    act({ t: "key", k: parts.pop(), mods: parts });
    buzz(8);
  });

  // Diffs the box against what was sent, so autocorrect and swipe typing come out right.
  ta.addEventListener("input", function () {
    var now = ta.value;
    var i = 0;
    while (i < typed.length && i < now.length && typed[i] === now[i]) i++;
    var removed = Array.from(typed.slice(i)).length;
    var added = now.slice(i);
    if (modList().length && added.length === 1 && removed === 0) {
      act({ t: "key", k: added.toLowerCase(), mods: modList() });
      clearMods();
      ta.value = typed;
      return;
    }
    for (var r = 0; r < removed; r++) act({ t: "key", k: "backspace", mods: [] });
    if (added) {
      var lines = added.split("\n");
      lines.forEach(function (line, idx) {
        if (line) act({ t: "text", s: line.slice(0, 256) });
        if (idx < lines.length - 1) act({ t: "key", k: "enter", mods: [] });
      });
    }
    typed = now;
    if (typed.length > 400) { typed = ""; ta.value = ""; }
  });

  // ------------------------------------------------------------------ media

  var nowDur = 0, nowPos = 0, nowAt = 0, playing = false, seeking = false;
  function fmt(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
  }
  function fill(el) {
    var max = +el.max || 1;
    el.style.setProperty("--p", (100 * (+el.value) / max) + "%");
  }
  function renderNow(n) {
    $("title").textContent = n.title || "Nothing is playing";
    $("artist").textContent = n.title ? (n.artist || n.app || "") : "Play something on your PC";
    playing = !!n.playing;
    $("ppicon").setAttribute("href", playing ? "#i-pp" : "#i-tri");
    nowDur = n.durationMs || 0; nowPos = n.positionMs || 0; nowAt = Date.now();
    if (typeof n.volume === "number") { $("vol").value = n.volume; fill($("vol")); }
    tick();
  }
  function setArt(url) {
    var img = $("art"), glow = $("artglow");
    if (url) { img.src = url; glow.src = url; img.parentNode.classList.add("has"); }
    else { img.removeAttribute("src"); glow.removeAttribute("src"); img.parentNode.classList.remove("has"); }
  }
  function tick() {
    var pos = Math.min(nowDur, nowPos + (playing ? Date.now() - nowAt : 0));
    $("pos").textContent = fmt(pos);
    $("dur").textContent = fmt(nowDur);
    if (!seeking) { $("seekbar").value = nowDur ? Math.round(1000 * pos / nowDur) : 0; fill($("seekbar")); }
  }
  setInterval(tick, 500);
  $("seekbar").addEventListener("input", function () { seeking = true; fill(this); });
  $("seekbar").addEventListener("change", function () { seeking = false; act({ t: "media", a: "seek", v: Math.round(nowDur * this.value / 1000) }); });
  $("vol").addEventListener("input", function () { fill(this); });
  $("vol").addEventListener("change", function () { act({ t: "volume", v: +this.value }); });
  document.querySelector(".seg").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    var bs = this.querySelectorAll("button");
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle("on", bs[i] === b);
    $("music").hidden = b.dataset.seg !== "music";
    $("slides").hidden = b.dataset.seg !== "slides";
  });

  // ------------------------------------------------------------------ apps and windows

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function iconImg(src) {
    var i = el("img");
    i.alt = "";
    if (src && /^data:image\/(png|jpeg|svg\+xml);base64,/.test(src)) i.src = src;
    return i;
  }
  function renderApps(apps) {
    var g = $("appgrid");
    g.textContent = "";
    if (!apps.length) { g.appendChild(el("p", "empty", "Pin apps to your Dock and they show up here.")); return; }
    apps.forEach(function (a) {
      var b = el("button", "app" + (a.running ? " run" : ""));
      b.appendChild(iconImg(a.icon));
      b.appendChild(el("span", "", a.name));
      b.addEventListener("click", function () { act({ t: "launch", id: a.id }); buzz(8); toast("Opening " + a.name); });
      g.appendChild(b);
    });
  }
  function renderWindows(list) {
    var w = $("winlist");
    w.textContent = "";
    if (!list.length) { w.appendChild(el("p", "empty", "No open windows.")); return; }
    list.forEach(function (x) {
      var b = el("button", "win" + (x.front ? " front" : ""));
      b.appendChild(iconImg(x.icon));
      var d = el("div");
      d.appendChild(el("b", "", x.app || x.title));
      d.appendChild(el("small", "", x.title));
      b.appendChild(d);
      b.addEventListener("click", function () { act({ t: "focus", id: x.id }); buzz(8); });
      w.appendChild(b);
    });
  }

  // ------------------------------------------------------------------ games

  var stick = $("stick"), knob = $("knob");
  var padState = { x: 0, y: 0, a: false, b: false }, padSent = "";
  function sendPad() {
    var s = JSON.stringify(padState);
    if (s === padSent) return;
    padSent = s;
    act({ t: "pad", x: padState.x, y: padState.y, a: padState.a, b: padState.b });
  }
  (function () {
    var id = null;
    function setFrom(e) {
      var r = stick.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = r.width / 2;
      var dx = (e.clientX - cx) / rad, dy = (e.clientY - cy) / rad;
      var m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      padState.x = Math.round(dx * 100) / 100;
      padState.y = Math.round(dy * 100) / 100;
      knob.style.transform = "translate(" + (dx * rad * 0.62) + "px," + (dy * rad * 0.62) + "px)";
      sendPad();
    }
    stick.addEventListener("pointerdown", function (e) { id = e.pointerId; stick.setPointerCapture(id); stick.classList.add("held"); setFrom(e); });
    stick.addEventListener("pointermove", function (e) { if (e.pointerId === id) setFrom(e); });
    var end = function (e) {
      if (e.pointerId !== id) return;
      id = null; stick.classList.remove("held");
      padState.x = 0; padState.y = 0; knob.style.transform = ""; sendPad();
    };
    stick.addEventListener("pointerup", end);
    stick.addEventListener("pointercancel", end);
  })();
  [["abtn", "a"], ["bbtn", "b"]].forEach(function (p) {
    var b = $(p[0]);
    b.addEventListener("pointerdown", function (e) { e.preventDefault(); padState[p[1]] = true; b.classList.add("down"); sendPad(); buzz(10); });
    var rel = function () { if (!padState[p[1]]) return; padState[p[1]] = false; b.classList.remove("down"); sendPad(); };
    b.addEventListener("pointerup", rel);
    b.addEventListener("pointercancel", rel);
    b.addEventListener("pointerleave", rel);
  });
  var GAMES = { stars: "Star Catcher", duel: "Paddle Duel", says: "Lens Says" };
  $("arcadelist").addEventListener("click", function (e) {
    var b = e.target.closest("[data-game]");
    if (!b) return;
    if (act({ t: "arcade", a: "open", game: b.dataset.game })) showController(b.dataset.game);
  });
  function showController(game) {
    $("gamename").textContent = GAMES[game] || "Lens Arcade";
    $("gamescore").textContent = "";
    $("arcadelist").hidden = true;
    $("controller").hidden = false;
    document.body.classList.add("playing");
  }
  $("quitgame").addEventListener("click", function () {
    act({ t: "arcade", a: "leave" });
    $("arcadelist").hidden = false;
    $("controller").hidden = true;
    document.body.classList.remove("playing");
  });
  function onGame(m) {
    if (m.game && $("controller").hidden) { setTab("play"); showController(m.game); }
    if (m.score != null) $("gamescore").textContent = m.label ? m.label : String(m.score);
    if (m.buzz) buzz(m.buzz);
    if (m.ended) { toast(m.text || "Game over"); }
  }

  // ------------------------------------------------------------------ settings sheet

  function openSheet() { $("sheet").hidden = false; }
  function closeSheet() { $("sheet").hidden = true; }
  $("opensheet").addEventListener("click", openSheet);
  $("closesheet").addEventListener("click", closeSheet);
  $("sheet").addEventListener("click", function (e) { if (e.target === this) closeSheet(); });
  $("speed").value = prefs.speed;
  $("natural").checked = prefs.natural;
  $("haptics").checked = prefs.haptics;
  fill($("speed"));
  $("speed").addEventListener("input", function () { prefs.speed = +this.value; fill(this); save(PREFS, prefs); });
  $("natural").addEventListener("change", function () { prefs.natural = this.checked; save(PREFS, prefs); });
  $("haptics").addEventListener("change", function () { prefs.haptics = this.checked; save(PREFS, prefs); });
  $("homescreen").addEventListener("click", function () { $("hsnote").hidden = !$("hsnote").hidden; });
  $("showtour").addEventListener("click", function () { closeSheet(); showTour(); });
  $("forget").addEventListener("click", function () {
    send({ t: "forget" });
    try { localStorage.removeItem(STORE); } catch (e) { /* nothing stored */ }
    if (ws) ws.close();
    dev = null;
    closeSheet();
    showPairing();
  });

  // ------------------------------------------------------------------ tour

  var TOUR = [
    { art: "", title: "Your phone is now a remote", text: "Everything you do here happens on your PC, over your home Wi-Fi. Nothing goes through the internet." },
    { art: "tap", title: "Move and click", text: "Slide one finger to move the pointer. Tap to click. Tap with two fingers to right-click." },
    { art: "scroll", title: "Scroll and switch", text: "Slide two fingers to scroll. Swipe three fingers sideways to switch desktops, or up for Overview." },
    { art: "game", title: "Type, play, present", text: "Keys types on your PC. Media runs music and slides. Play turns this phone into a game controller." }
  ];
  var tourAt = 0;
  function drawTour() {
    var s = TOUR[tourAt], a = $("tourart");
    a.className = "tourart " + s.art;
    a.textContent = "";
    if (s.art === "game") { a.appendChild(el("i", "pc")); a.appendChild(el("i", "star")); }
    else if (s.art === "") { a.appendChild(el("i", "pc")); a.appendChild(el("i", "finger f1")); }
    else { a.appendChild(el("i", "finger f1")); if (s.art !== "tap") a.appendChild(el("i", "finger f2")); }
    $("tourtitle").textContent = s.title;
    $("tourtext").textContent = s.text;
    var d = $("tourdots");
    d.textContent = "";
    TOUR.forEach(function (_, i) { d.appendChild(el("i", i === tourAt ? "on" : "")); });
    $("tournext").textContent = tourAt === TOUR.length - 1 ? "Start" : "Next";
  }
  function showTour() { tourAt = 0; drawTour(); $("tour").hidden = false; }
  function endTour() { $("tour").hidden = true; prefs.toured = true; save(PREFS, prefs); }
  $("tournext").addEventListener("click", function () { if (tourAt < TOUR.length - 1) { tourAt++; drawTour(); } else endTour(); });
  $("tourskip").addEventListener("click", endTour);

  // ------------------------------------------------------------------ start

  function showPairing() {
    document.body.classList.add("unpaired");
    $("pairscreen").hidden = false;
    setConn("", "Not paired");
    $("pcname").textContent = "Lens Mobile";
  }

  if (readDevice()) {
    document.body.classList.remove("unpaired");
    connect();
  } else {
    showPairing();
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && dev && (!ws || ws.readyState > 1)) { retry = 0; connect(); }
  });

  // For the screenshot harness and tests only (no effect on a real connection).
  window.__lensMobile = { setTab: setTab, showController: showController, showTour: showTour, endTour: endTour, openSheet: openSheet };
})();

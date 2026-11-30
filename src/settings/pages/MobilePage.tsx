import React, { useEffect, useRef, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { Camera, Gamepad2, Smartphone } from "lucide-react";
import { Hero, HeroTile, Row, Section, Segmented, StateNote, Toggle } from "../ui/primitives";
import type { PageProps } from "./common";
import { EVENT_GESTURE_STATE, EVENT_MOBILE, gestures, mobile, seenLine, type GestureState, type MobileInfo } from "../../mobile/api";
import { encodeQr, qrSvg } from "../../music/qr";
import { BONES, Classifier, type Gesture, type Hand } from "../../gestures/classify";
import "./mobilePage.css";
import { oops, quiet } from "../../ui/oops";

/** The pairing QR as an image (generated on this PC; nothing is fetched). */
function qrDataUrl(text: string): string | null {
  try {
    return `data:image/svg+xml;utf8,${encodeURIComponent(qrSvg(encodeQr(text)))}`;
  } catch {
    return null;
  }
}

const GESTURE_HELP: { id: string; name: string; does: string }[] = [
  { id: "wake", name: "Open palm, held still", does: "Wakes gestures (a camera chip shows). Sleeps again after 4 seconds." },
  { id: "swipe_left", name: "Swipe left / right", does: "Next / previous desktop" },
  { id: "swipe_up", name: "Swipe up / down", does: "Overview / show the desktop" },
  { id: "pinch", name: "Pinch thumb and finger", does: "Play or pause music and video" },
  { id: "point", name: "Point, held 1 second", does: "Start voice (hands-free)" },
  { id: "fist", name: "Fist, held 1 second", does: "Stop watching: the camera turns off for 10 minutes" },
];

/** Lens › Lens Mobile: the phone companion, camera gestures and the Lens Arcade. */
export const MobilePage: React.FC<PageProps> = ({ section, config, updateConfig }) => {
  const m = config.mobile ?? { enabled: false, level: "full" };
  const g = config.gestures ?? { enabled: false, when: "media", sensitivity: 3, off: [] };
  const [info, setInfo] = useState<MobileInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [gs, setGs] = useState<GestureState>({ watching: false, awake: false });
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let paired = -1;
    mobile
      .status()
      .then((i) => {
        paired = i.devices.length;
        setInfo(i);
      })
      .catch(quiet);
    const un = listen<MobileInfo>(EVENT_MOBILE, (e) => {
      // Tells the "Phone & gestures" lesson that a phone was just paired.
      if (paired >= 0 && e.payload.devices.length > paired) emit("lens://guide/event", "phone-paired").catch(quiet);
      paired = e.payload.devices.length;
      setInfo(e.payload);
    });
    const un2 = listen<GestureState>(EVENT_GESTURE_STATE, (e) => setGs(e.payload));
    const t = window.setInterval(() => setNow(Date.now()), 15000);
    return () => {
      window.clearInterval(t);
      [un, un2].forEach((u) => u.then((f) => f()).catch(quiet));
    };
  }, []);

  const run = (p: Promise<MobileInfo>) => p.then((i) => (setInfo(i), setErr(null))).catch((e) => setErr(String(e)));
  const setMobile = (patch: Partial<typeof m>) => updateConfig({ ...config, mobile: { ...m, ...patch } });
  const setGestures = (patch: Partial<typeof g>) => {
    updateConfig({ ...config, gestures: { ...g, ...patch } });
    // The setting is saved with the config; then the gestures window follows it.
    window.setTimeout(() => gestures.apply().catch(oops("apply the camera gesture settings")), 400);
  };
  const turn = (on: boolean) => {
    setMobile({ enabled: on });
    run(mobile.setOn(on));
  };
  const qr = info?.pairUrl ? qrDataUrl(info.pairUrl) : null;
  const left = info?.pairExpiresMs ? Math.max(0, Math.round((info.pairExpiresMs - now) / 60000)) : 0;
  const phones = info?.devices ?? [];

  return (
    <>
      <Hero>
        <HeroTile icon={<Smartphone size={15} aria-hidden />} label="Lens Mobile" value={info?.on ? `${info.connected} connected` : "Off"} active={!!info?.on}>
          <Toggle label="Lens Mobile" checked={!!info?.on} onChange={turn} />
        </HeroTile>
        <HeroTile icon={<Camera size={15} aria-hidden />} label="Camera gestures" value={!g.enabled ? "Off" : gs.watching ? "Camera on" : "Waiting"} active={g.enabled}>
          <Toggle label="Camera gestures" checked={g.enabled} onChange={(v) => setGestures({ enabled: v })} />
        </HeroTile>
        <HeroTile icon={<Gamepad2 size={15} aria-hidden />} label="Lens Arcade" value="3 games" onClick={() => mobile.openArcade().catch((e) => setErr(String(e)))} />
      </Hero>

      <Section id="phone" title="Lens Mobile" summary={info?.on ? `On at ${info.address}` : "Off"} forceOpen={section === "phone"}>
        <div className="lmob-intro" data-guide-id="mobile.phone">
          Use your phone as a trackpad, keyboard, media remote, app launcher, slide clicker and game controller for this PC. Nothing to install: scan a code and your phone opens Lens Mobile in its browser, over your home Wi-Fi. Nothing goes through the internet.
        </div>
        <Row label="Lens Mobile" desc={info?.on ? `A phone icon shows in the Top Bar while it's on. ${phones.length ? "" : "Pair a phone below."}` : "Off. Nothing is served until you turn it on."}>
          <Toggle label="Lens Mobile" checked={!!info?.on} onChange={turn} />
        </Row>
        {info?.note && <StateNote kind="info">{info.note}</StateNote>}
        {info?.on && (
          <div className="lmob-pair">
            {qr ? (
              <>
                <img className="lmob-qr" src={qr} alt="Code to pair a phone with Lens Mobile" />
                <div className="lmob-pair-text">
                  <b>Scan with your phone's camera</b>
                  <ol>
                    <li>Make sure your phone is on the same Wi-Fi as this PC.</li>
                    <li>Open the camera and point it at the code, then tap the link.</li>
                    <li>Lens Mobile opens. Add it to your Home Screen to keep it one tap away.</li>
                  </ol>
                  <span className="lmob-fine">This code works for one phone and stops working in {left} minute{left === 1 ? "" : "s"}.</span>
                  <div>
                    <button type="button" data-weight="medium" className="cc-btn cc-btn-ghost" onClick={() => run(mobile.cancelPair())}>
                      Hide code
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="lmob-pair-text">
                <b>{phones.length ? "Paired phones reconnect by themselves." : "No phone paired yet."}</b>
                <div>
                  <button type="button" data-weight="medium" className="cc-btn" onClick={() => run(mobile.pair())}>
                    Pair a phone
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        <Row label="What phones can do" desc={m.level === "remote" ? "Media, apps, Lens actions, slides and games. No trackpad or typing." : "Everything: trackpad, keyboard, media, apps, slides and games."}>
          <Segmented
            label="What phones can do"
            value={m.level === "remote" ? "remote" : "full"}
            options={[
              { id: "full", label: "Everything" },
              { id: "remote", label: "Media, apps and games" },
            ]}
            onChange={(v) => {
              setMobile({ level: v });
              mobile.setLevel(v).then(setInfo).catch(oops("change what phones can do"));
            }}
          />
        </Row>
        {phones.length > 0 && (
          <div className="lmob-phones" aria-label="Paired phones">
            {phones.map((p) => (
              <div key={p.id} className="lmob-phone">
                <Smartphone size={16} aria-hidden />
                <div>
                  <b>{p.name}</b>
                  <span className={p.connected ? "lmob-on" : ""}>{seenLine(p.lastSeenMs, p.connected, now)}</span>
                </div>
                <button type="button" data-weight="medium" className="cc-btn cc-btn-ghost" onClick={() => run(mobile.remove(p.id))}>
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
        <details className="lmob-risk">
          <summary className="cc-desc">How Lens Mobile keeps this PC safe</summary>
          <ul className="cc-desc">
            <li>Off until you turn it on. Only phones on your home network (the same subnet) are answered.</li>
            <li>The code holds a one-time key that never crosses the network. When a phone first connects, Lens gives it a new key of its own, so a photo of the code is useless afterwards.</li>
            <li>Every message is encrypted and signed with that key, so others on your Wi-Fi can't read what you type or send commands, and recorded messages can't be replayed.</li>
            <li>Phones can only do what's listed above: no files, settings or programs. Windows keeps them out of administrator windows and the sign-in screen.</li>
            <li>Remove a phone here and it's refused from then on. Lens doesn't change the Windows Firewall; if Windows asks, allow Private networks only.</li>
            <li>Not protected: someone who controls your network and alters the page while it loads (the page uses plain HTTP, since a home network has no certificate). Use Lens Mobile on networks you trust.</li>
          </ul>
        </details>
        {err && (
          <div className="cc-desc lmob-error" role="alert">
            {err}
          </div>
        )}
      </Section>

      <Section id="gestures" title="Camera gestures" summary={g.enabled ? "On (preview)" : "Off"} forceOpen={section === "gestures"}>
        <div className="lmob-intro" data-guide-id="mobile.gestures">
          Control Lens with your hand in front of the webcam: wake it with an open palm, then swipe, pinch or point. Your hand is recognised on this PC by a model that ships with Lens. No picture is saved or sent anywhere, and the camera is only on when the setting below allows it.
        </div>
        <Row label="Camera gestures" desc="Preview. Off by default. Windows' camera light comes on whenever the camera is in use, and Lens shows a camera chip in the Top Bar.">
          <Toggle label="Camera gestures" checked={g.enabled} onChange={(v) => setGestures({ enabled: v })} />
        </Row>
        <Row label="When the camera may be on">
          <Segmented
            label="When the camera may be on"
            value={(g.when as "media" | "games" | "always") || "media"}
            disabled={!g.enabled}
            options={[
              { id: "media", label: "While media plays" },
              { id: "games", label: "Only in games" },
              { id: "always", label: "Always" },
            ]}
            onChange={(v) => setGestures({ when: v })}
          />
        </Row>
        <Row label="Sensitivity" desc={g.sensitivity <= 2 ? "Needs big, clear moves" : g.sensitivity >= 4 ? "Reacts to smaller moves" : "Balanced"}>
          <input
            type="range"
            min={1}
            max={5}
            step={1}
            value={g.sensitivity}
            disabled={!g.enabled}
            aria-label="Gesture sensitivity"
            onChange={(e) => setGestures({ sensitivity: Number(e.target.value) })}
          />
        </Row>
        <div className="lmob-gestures">
          {GESTURE_HELP.map((x) => (
            <div key={x.id} className="lmob-gesture">
              <i className={`lmob-gi lmob-gi-${x.id}`} aria-hidden />
              <b>{x.name}</b>
              <span>{x.does}</span>
            </div>
          ))}
        </div>
        {gs.note && <StateNote kind="error">{gs.note}</StateNote>}
        <Practice enabled={g.enabled} sensitivity={g.sensitivity} />
      </Section>

      <Section id="arcade" title="Lens Arcade" summary="Star Catcher, Paddle Duel, Lens Says" forceOpen={section === "arcade"}>
        <div className="lmob-intro" data-guide-id="mobile.arcade">
          Small games for the big screen. Play with a phone (Lens Mobile › Play), with your hand, or with the keyboard. Friends join from their own phones.
        </div>
        <div className="lmob-games">
          {[
            ["stars", "Star Catcher", "Catch the stars, dodge the rocks. Up to 4 players."],
            ["duel", "Paddle Duel", "Two phones, one ball. First to 7."],
            ["says", "Lens Says", "Copy the moves. Teaches the gestures."],
          ].map(([id, name, line]) => (
            <button key={id} type="button" className={`lmob-game lmob-game-${id}`} onClick={() => mobile.openArcade(id).catch((e) => setErr(String(e)))}>
              <i aria-hidden />
              <b>{name}</b>
              <span>{line}</span>
            </button>
          ))}
        </div>
      </Section>
    </>
  );
};

/** Practice: your hand's skeleton (never the video) and what Lens recognises, live. */
const Practice: React.FC<{ enabled: boolean; sensitivity: number }> = ({ enabled, sensitivity }) => {
  const [on, setOn] = useState(false);
  const [seen, setSeen] = useState<string>("");
  const [pose, setPose] = useState<string>("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const clf = useRef(new Classifier({ sensitivity, alwaysAwake: true }));

  useEffect(() => {
    if (!on) return;
    gestures.practice(true).catch(oops("start Practice"));
    const un = listen<number[]>("lens://gestures/points", (e) => {
      const pts = e.payload;
      const c = canvas.current;
      const ctx = c?.getContext("2d");
      if (!c || !ctx) return;
      const w = c.width;
      const h = c.height;
      ctx.clearRect(0, 0, w, h);
      if (pts.length < 63) {
        setPose("");
        clf.current.push(performance.now(), null);
        return;
      }
      const hand: Hand = [];
      for (let i = 0; i < 21; i++) hand.push([pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]]);
      ctx.strokeStyle = "rgba(250,250,250,0.85)";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      for (const [a, b] of BONES) {
        ctx.beginPath();
        ctx.moveTo(hand[a][0] * w, hand[a][1] * h);
        ctx.lineTo(hand[b][0] * w, hand[b][1] * h);
        ctx.stroke();
      }
      ctx.fillStyle = "#60a5fa";
      for (const p of hand) {
        ctx.beginPath();
        ctx.arc(p[0] * w, p[1] * h, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      // The practice view sees the person's view (already mirrored); mirror back for the
      // classifier, which expects the camera's own image.
      const raw: Hand = hand.map((p) => [1 - p[0], p[1], p[2]]);
      const got: Gesture[] = clf.current.push(performance.now(), raw);
      setPose(clf.current.pose);
      if (got.length) setSeen(got[got.length - 1].replace("_", " "));
    });
    return () => {
      gestures.practice(false).catch(quiet);
      un.then((f) => f()).catch(quiet);
    };
  }, [on]);

  return (
    <div className="lmob-practice">
      <div className="lmob-practice-head">
        <div>
          <b>Practice</b>
          <span className="lmob-fine">Shows your hand as lines while this is open. Gestures don't do anything here, so try them freely.</span>
        </div>
        <button type="button" data-weight="medium" className="cc-btn" disabled={!enabled} onClick={() => setOn((v) => !v)}>
          {on ? "Stop practice" : "Start practice"}
        </button>
      </div>
      {on && (
        <div className="lmob-practice-body">
          <canvas ref={canvas} width={320} height={240} className="lmob-skeleton" aria-label="Your hand, as lines" />
          <div className="lmob-practice-read">
            <span>Hand</span>
            <b>{pose || "Not in view"}</b>
            <span>Last gesture</span>
            <b>{seen || "None yet"}</b>
          </div>
        </div>
      )}
    </div>
  );
};

export default MobilePage;

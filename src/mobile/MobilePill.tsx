// Top Bar indicators for Lens Mobile and camera gestures. Shown only while Lens Mobile is on, or
// while the camera is open for gestures; one click opens Settings › Lens Mobile, where both can be
// turned off. The gesture chip also shows what a gesture just did ("Next desktop").
import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { Camera, Smartphone } from "lucide-react";
import { EVENT_GESTURE_STATE, EVENT_MOBILE, mobile, type GestureState, type MobileInfo } from "./api";
import { oops, quiet } from "../ui/oops";
import "./mobilePill.css";

const open = () =>
  invoke("open_surface", { label: "settings" })
    .then(() => emit("lens://settings-tab", "mobile"))
    .catch(oops("open Lens Mobile settings"));

export const MobilePill: React.FC = () => {
  const [info, setInfo] = useState<MobileInfo | null>(null);
  const [gs, setGs] = useState<GestureState>({ watching: false, awake: false });
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    mobile.status().then(setInfo).catch(quiet);
    const un = listen<MobileInfo>(EVENT_MOBILE, (e) => setInfo(e.payload));
    let t = 0;
    const un2 = listen<GestureState>(EVENT_GESTURE_STATE, (e) => {
      setGs(e.payload);
      if (e.payload.label) {
        setLabel(e.payload.label);
        window.clearTimeout(t);
        t = window.setTimeout(() => setLabel(null), 1800);
      }
    });
    return () => {
      window.clearTimeout(t);
      [un, un2].forEach((u) => u.then((f) => f()).catch(quiet));
    };
  }, []);
  return (
    <>
      {gs.watching && (
        <button
          type="button"
          data-weight="medium"
          className={`th-badge lmob-pill lmob-cam ${gs.awake ? "awake" : ""}`}
          aria-label={gs.awake ? "Camera gestures: watching for a gesture. Open settings" : "Camera gestures: the camera is on. Open settings"}
          onClick={open}
        >
          <Camera size={11} strokeWidth={2.6} aria-hidden /> {label ?? (gs.awake ? "Watching" : "Camera")}
        </button>
      )}
      {info?.on && (
        <button
          type="button"
          data-weight="medium"
          className={`th-badge lmob-pill ${info.connected ? "live" : ""}`}
          aria-label={`Lens Mobile is on, ${info.connected} phone(s) connected. Open settings`}
          onClick={open}
        >
          <Smartphone size={11} strokeWidth={2.6} aria-hidden /> {info.connected ? info.connected : ""}
        </button>
      )}
    </>
  );
};

export default MobilePill;

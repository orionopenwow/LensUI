// Test-only surface (?surface=orbsheet): the Lens orb (LensCloud) at the sizes Lens shows it, from
// the Top Bar's 16 px up to the setup's large orb, stilled. The visual suite records it at 100 %,
// 125 %, 150 % and 200 % display scaling so a jaggy rim, ring or sparkle shows up as a changed golden.
import React from "react";
import { useLensState } from "../hooks/useLensState";
import { LensCloud } from "./LensCloud";
import "./orbSheet.css";

const SIZES = [16, 20, 28, 32, 44, 72];

export const OrbSheetSurface: React.FC = () => {
  useLensState();
  return (
    <main className="lens-orbsheet is-still" aria-label="Lens orb sizes">
      {SIZES.map((s) => (
        <span key={s} className={`lens-orbsheet-orb is-${s}`}>
          <LensCloud />
        </span>
      ))}
    </main>
  );
};

import React from "react";
import { LensCloud } from "./LensCloud";
import "./lensOrb.css";

/**
 * The Lens orb as an inline mark: Lens Magic's face wherever the UI shows "this is Lens Magic"
 * (a panel header, a method tile, an empty state). Use it instead of a coloured bubble with a white
 * sparkle glyph in it; that stock look belongs to every AI product, the orb is Lens's own
 * (DESIGN.md §2.4). 24 px and under picks up lens-cloud.css's small pose by itself.
 */
export function LensOrb({ size = 16, className = "" }: { size?: number; className?: string }) {
  const sized = { "--lens-orb-size": `${size}px` } as React.CSSProperties;
  return (
    <span className={`lens-orb${className ? ` ${className}` : ""}`} style={sized} aria-hidden="true">
      <LensCloud />
    </span>
  );
}

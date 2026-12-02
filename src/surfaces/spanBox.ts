import type React from "react";

/**
 * "One picture across all screens": where the picture's box sits in this window, in CSS px. The
 * picture is laid over the box around every screen and this screen shows its own part. Worked
 * out from the window's real CSS size, so any scaling (175 % beside 100 %) lines up.
 */
export function spanBox(
  span: { x: number; y: number; w: number; h: number; boxW: number; boxH: number },
  cssW: number,
  cssH: number
): React.CSSProperties {
  const kx = span.w > 0 ? cssW / span.w : 1;
  const ky = span.h > 0 ? cssH / span.h : 1;
  return {
    position: "absolute",
    left: -span.x * kx,
    top: -span.y * ky,
    width: span.boxW * kx,
    height: span.boxH * ky,
  };
}


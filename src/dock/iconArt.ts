// How big an app's picture is inside its Dock tile, and what size Lens asks Windows for it.
//
// Two things made small Dock icons look squeezed: the picture was 74 % of the tile, which is a
// fractional size (23.68 px in a 34 px tile), and the bitmap behind it was always the app's 32 or
// 48 px icon, shrunk by the WebView. Now the picture is a whole, even number of pixels (centred
// exactly in an even tile, DockSurface.css), and the Dock asks Windows for the icon drawn at the
// size it is shown (`get_icon_for_path` with `size`), so 24 px uses the app's own 24 px art.
// tools/robust/dock-icons.mjs checks every style, size, finish and display scale.

/** Share of the tile the picture fills (DockSurface.css `.dock-item img`). */
export const ICON_ART_RATIO = 0.74;
/** Sizes Lens asks Windows for. Must match DOCK_ICON_SIZES in src-tauri/src/win_windows.rs. */
export const DOCK_ICON_FETCH_SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128] as const;

/** The tile's 1 px border on each side; the picture is 74 % of what is inside it. */
const TILE_BORDER = 2;

/** CSS pixels of the picture in a tile of `tile` px: 74 % of its inside, as an even whole pixel. */
export function iconArtPx(tile: number): number {
  const t = Number.isFinite(tile) && tile > 0 ? tile : 40;
  return Math.max(12, Math.round(((t - TILE_BORDER) * ICON_ART_RATIO) / 2) * 2);
}

/** Rounds device pixels up to the next size Lens asks Windows for (capped at the largest). */
export function iconFetchBucket(px: number): number {
  const want = Number.isFinite(px) ? Math.ceil(px) : 32;
  return DOCK_ICON_FETCH_SIZES.find((s) => s >= want) ?? DOCK_ICON_FETCH_SIZES[DOCK_ICON_FETCH_SIZES.length - 1];
}

/**
 * Device-pixel size to fetch an icon at: the largest the picture is drawn (`artPx`, grown by the
 * magnification scale while the pointer is over it) at the display's scale.
 */
export function iconFetchPx(artPx: number, dpr: number, magScale = 1): number {
  const scale = Number.isFinite(dpr) && dpr > 0 ? Math.min(dpr, 4) : 1;
  const mag = Number.isFinite(magScale) && magScale >= 1 ? magScale : 1;
  return iconFetchBucket(artPx * mag * scale);
}

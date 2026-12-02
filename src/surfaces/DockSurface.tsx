import React, { useEffect, useRef, useState, useLayoutEffect } from "react";
import "../dock/islands/islands.css";
import { screenPoint } from "../ui/screenPoint";
import "../dock/finishes.css";
import { dockFinishClasses, dockEdgeClasses } from "../dock/finishes";
import { useUnifiedSearch } from "../search/useUnifiedSearch";
import { TabHint, acceptTab } from "../search/TabHint";
import { PluginSlot } from "../components/PluginSlot";
import { McpBridge } from "../components/McpBridge";
import { AiApplyBridge } from "../components/AiApplyBridge";
import { AskDockPopover, AskModeToggle, useAskMode } from "../dock/ai/AskDock";
import { DropSparkle, DropToAiMenu } from "../dock/ai/DropToAi";
import { SuggestedApps, recordDockLaunch } from "../dock/ai/SuggestedApps";
import { VoiceDockView, DockMicButton, useVoiceDock } from "../dock/voice/VoiceDock";
import { MiniPlayer } from "../music/MiniPlayer";
import { DockMusicCard } from "../music/DockMusicCard";
import { useMiniPlacement } from "../music/useMiniPlacement";
import type { DockStyleId as VoiceDockStyle, Edge as VoiceEdge } from "../dock/voice/dockMorph";
import "../dock/ai/aiDock.css";
import type { AiContext } from "../ai/surfaceApi";
import { toDockResults } from "../search/dockAdapter";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { captureFlip, useLingering, type FlipCapture } from "../ui/motion";
import { createSearchCloseGlide } from "../dock/searchClose";
import { attentionFor, useAttention } from "../dock/attention";
import { FlyoutClose } from "../ui/FlyoutClose";
import { Search, Activity, AppWindow, Settings, LayoutGrid } from "lucide-react";
import { useLensState, useRunningWindows } from "../hooks/useLensState";
import type { InstalledApp, RunningWindow } from "../types/lens";
import "./CommandPaletteSurface.css";
import { useThemeSchedule } from "../themes/schedule";
import "./DockSurface.css";
import {
  DOCK_LAUNCH_ANIMATIONS,
  DOCK_MAGNIFICATION,
  clampMagnificationRange,
  dockStyleInfo,
  normalizeLaunchAnimation,
  normalizeMagnification,
  resolveDockIconSize,
  normalizeDockStyle,
  resolveDockAlignment,
  resolveSystemArea,
  dockShowsLauncher,
  dockSpacingClasses,
} from "../dock/styles";
import { placeDockMenu, placeHoverCard } from "../dock/placement";
import { useDockReflow } from "../dock/reflow";
import { topBarEnabled } from "../topbar/enabled";
import { DockSystemArea } from "../dock/DockSystemArea";
import { appLabel, dockDo, dockFail } from "../dock/act";
import { menuIconSize, pickMenuIconSize } from "../dock/advanced";
import { DockAppItem } from "../dock/DockAppItem";
import { DockFindChip } from "../dock/DockFindChip";
import { DockNotice } from "../dock/DockNotice";
import { hidingDockClosesSettings, MAIN_DOCK_LABEL, settingsHostedBy } from "../dock/settingsOwner";
import { DockContextMenu } from "../dock/DockContextMenu";
import { DockHoverCard, type DockCardMode } from "../dock/DockHoverCard";
import { AIM_WINDOW_MS, HOVER_CLOSE_MS, activationTarget, aimingAtCard, hoverOpenDelay, type PointerSample } from "../dock/hoverIntent";
import { FallbackAppIcon } from "../dock/DockIcons";
import { DockSearchDrawer } from "../dock/DockSearchDrawer";
import { openMagicForDockItem } from "../dock/LensMenuHost";
import { useDockBadges } from "../dock/hooks/useDockBadges";
import { useDockKeys } from "../dock/hooks/useDockKeys";
import { useFileDrop } from "../dock/hooks/useFileDrop";
import { useMagnification } from "../dock/hooks/useMagnification";
import { useMinimizePulse } from "../dock/hooks/useMinimizePulse";
import { usePillReport } from "../dock/hooks/usePillReport";
import {
  assignWindows,
  finishedOrGiveUp,
  matchesPinnedApp,
  normalizeEdge,
  notifBadgeFor,
  orderGroups,
  prefersReducedMotion,
  type DockContextMenu as DockMenuState,
  type DockExtras,
  type DockFilterTab,
  type DockHoverCardState,
  type LauncherHomeData,
} from "../dock/model";
import { DOCK_RESULT_LIMIT, browseResults, homeRows } from "../dock/searchItems";
import { hideSurface, logFail, quiet, retryOnce, setDockMenuOpen } from "../failsafe/calls";
import { iconArtPx, iconFetchPx } from "../dock/iconArt";


export const DockSurface: React.FC = () => {
  const { config, updateConfig } = useLensState();
  // Lens Magic in the Dock (all off until AI is turned on; docs/AI_SURFACES.md §3).
  const aiOn = !!config?.ai?.enabled;
  const askMode = useAskMode(aiOn);
  const [askPrompt, setAskPrompt] = useState<string | null>(null);
  const [askCtx, setAskCtx] = useState<AiContext | undefined>(undefined);
  const [aiDropPaths, setAiDropPaths] = useState<string[] | null>(null);
  // Day/night theme schedule runs from the Dock only, so exactly one window applies it.
  useThemeSchedule(config, updateConfig, true);
  const runningWindows = useRunningWindows(900);
  // Apps asking for attention (taskbar flash): urgent colour, one bounce, highlight until activated.
  const attention = useAttention(runningWindows);
  // App icons by path (pins and running apps), fetched at the size the Dock draws them.
  const [pinnedIcons, setPinnedIcons] = useState<Record<string, string | null>>({});
  // Device-pixel size the icons are fetched at (src/dock/iconArt.ts); 0 until the first layout.
  const [iconFetchSize, setIconFetchSize] = useState(0);
  const iconSizeAsked = useRef<Record<string, number>>({});
  const [dockVisible, setDockVisible] = useState(true);
  // Voice: the Dock becomes the voice module while you talk (docs/VOICE.md).
  const voiceDock = useVoiceDock(dockVisible);
  const musicMini = useMiniPlacement();
  const [dockSearchOpen, setDockSearchOpen] = useState(false);
  const [dockSearchClosing, setDockSearchClosing] = useState(false);
  const [dockSearchQuery, setDockSearchQuery] = useState("");
  const [dockFilterTab, setDockFilterTab] = useState<DockFilterTab>("all");
  const [dockSelectedIdx, setDockSelectedIdx] = useState(0);
  const [installedApps, setInstalledApps] = useState<InstalledApp[]>([]);
  const [homeData, setHomeData] = useState<LauncherHomeData>({ recentFiles: [], folders: [] });
  const [lockedDockWidth, setLockedDockWidth] = useState<number | null>(null);
  // Icon size while search is open: icons slide right and shrink only as much as needed to leave room for the text box.
  const [searchIconSize, setSearchIconSize] = useState<number | null>(null);
  /** Full-width bar styles: the icon row's left offset while searching, so icons only slide right. */
  const [lockedRowOffset, setLockedRowOffset] = useState<number | null>(null);
  const splitPillRef = useRef<HTMLDivElement>(null);
  /** How long the current launch animation runs (ms), so the class is not removed mid-animation. */
  const launchMsRef = useRef<number>(190);
  /** Per-app index for wheel window cycling. */
  const wheelIdxRef = useRef<Record<string, number>>({});
  const wheelAtRef = useRef<number>(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Settings can be dragged off the Dock: the fused top edge follows where it actually is.
  const [settingsDocked, setSettingsDocked] = useState(true);
  const settingsDockedRef = useRef(true);
  settingsDockedRef.current = settingsDocked;
  const [activeSettingsTab, setActiveSettingsTab] = useState<string>("system");
  // With a Dock on every display, Settings opens on the display it was invoked from and belongs
  // to that display's Dock (lens://settings-host). Only that Dock lights its gear, joins Settings
  // and may close it; the others carry on as if Settings were shut (src/dock/settingsOwner.ts).
  const [myLabel] = useState(() => {
    try {
      return getCurrentWindow().label;
    } catch {
      return MAIN_DOCK_LABEL;
    }
  });
  const [settingsHost, setSettingsHost] = useState(MAIN_DOCK_LABEL);
  const settingsHere = settingsHostedBy(myLabel, settingsHost, settingsOpen);
  const settingsOpenRef = useRef(false);
  settingsOpenRef.current = settingsHere;
  const settingsOpenRawRef = useRef(false);
  settingsOpenRawRef.current = settingsOpen;
  const settingsHostRef = useRef(MAIN_DOCK_LABEL);
  settingsHostRef.current = settingsHost;
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<DockMenuState | null>(null);
  const [hoverCard, setHoverCard] = useState<DockHoverCardState | null>(null);
  const { notifCounts, coreBadges } = useDockBadges();
  // Alt+1..9 activation (the backend emits the index; the latest render's rows handle it).
  const activateRef = useRef<(n: number) => void>(() => {});
  const hoverTimerRef = useRef<number | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [unpinnedOrder, setUnpinnedOrder] = useState<string[]>([]);
  /** Pinned order while a drag is in progress: shown at once, saved to the config once on release. */
  const [dragPinOrder, setDragPinOrder] = useState<string[] | null>(null);
  const dragPinOrderRef = useRef<string[] | null>(null);
  /** Icons that moved during a reorder glide from where they were (FLIP). */
  const reorderFlip = useRef<FlipCapture | null>(null);
  const isVerticalRef = useRef(false);
  /** Latest config for handlers created earlier (pointer drags). */
  const configRef = useRef(config as NonNullable<typeof config>);
  if (config) configRef.current = config;
  // The saved order came back from the backend: drop the in-drag order (it now matches).
  const pinnedSig = config?.dock.pinnedApps.map((a) => a.id).join("|");
  useEffect(() => {
    if (!dragPinOrderRef.current) setDragPinOrder(null);
  }, [pinnedSig]);
  useLayoutEffect(() => {
    reorderFlip.current?.play({ duration: "base", ease: "spring", mode: "move" });
    reorderFlip.current = null;
  }, [dragPinOrder, unpinnedOrder]);
  const dragStartRef = useRef<{
    key: string;
    isPinned: boolean;
    pinnedId?: string;
    startX: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef<boolean>(false);
  const pillRef = useRef<HTMLElement>(null);
  const mag = useMagnification(pillRef);
  // Search opens and closes by FLIP (docs/SMOOTHNESS.md, G-04): layout changes in one frame and the
  // icons glide from where they were, instead of animating width/height on every icon.
  const searchFlip = useRef<FlipCapture | null>(null);
  const captureSearchFlip = () => {
    searchFlip.current = captureFlip(pillRef.current?.querySelectorAll(".dock-icons-row > *"));
  };
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchOpenedAtRef = useRef<number>(0);
  const dockSearchOpenRef = useRef<boolean>(false);
  // The ref is the one owner of "search is open" (set by open/close themselves), so a press in the
  // same frame as a previous one sees the latest intent; React state follows it.

  /** Bumped by every open and close: a close whose glide finishes after a newer open does nothing
   *  (fast double-clicks, open during the hide glide). */
  const searchGenRef = useRef(0);
  const searchCloseGlide = useRef(createSearchCloseGlide()).current;
  const openInDockLauncher = () => {
    searchGenRef.current++;
    // Reopened during the close glide (B-130): stop the exit before it holds the panel at
    // opacity 0, and leave the closing state (pointer-events: none), or the panel stays invisible.
    if (searchCloseGlide.interrupt(pillRef.current?.querySelector(".dock-launcher-drawer"))) setDockSearchClosing(false);
    searchOpenedAtRef.current = performance.now();
    // One pop-out at a time: docked Settings goes when search opens.
    if (settingsOpenRef.current) {
      void hideSurface("settings", "Dock");
      setSettingsOpen(false);
    }
    const searchEdge = normalizeEdge((config?.dock as DockExtras | undefined)?.position);
    const horizontalDock = searchEdge === "bottom" || searchEdge === "top";
    const searchStyle = normalizeDockStyle((config?.dock as DockExtras | undefined)?.style);
    const barDock = dockStyleInfo(searchStyle).fullWidth;
    if (pillRef.current && !dockSearchOpenRef.current && horizontalDock && barDock) {
      // Full-width bars already have room: pin the row's left edge so the field opens to the right.
      const row = pillRef.current.querySelector(".dock-icons-row");
      const pr = pillRef.current.getBoundingClientRect();
      const padL = parseFloat(getComputedStyle(pillRef.current).paddingLeft) || 0;
      if (row) setLockedRowOffset(Math.max(0, Math.round(row.getBoundingClientRect().left - pr.left - padL)));
    } else if (pillRef.current && !dockSearchOpenRef.current && horizontalDock) {
      let startW = Math.round(pillRef.current.getBoundingClientRect().width);
      // The text box spreads out of the search icon; every other icon moves right. Icons may shrink a
      // little to make room, never below ~80 % of their size (tiny icons and a cramped field made the
      // Settings gear and the search field hard to hit). When that isn't enough the Dock widens just
      // enough, up to the screen, instead of crushing the row. Width changes in one frame; the pill's
      // edge and the icons glide by FLIP (see searchFlip).
      const row = pillRef.current.querySelector(".dock-icons-row");
      const others = row
        ? Array.from(row.children).filter((el) => !el.classList.contains("dock-search-slot"))
        : [];
      // The system area in the row (Unified, or tray and clock in the Dock) steps aside while
      // searching (DockSurface.css), so search gets Floating's room and the panel its own width.
      const rowItems = others.filter((el) => !el.classList.contains("dock-sys") && (el as HTMLElement).dataset.reflowKey !== "sys-divider");
      const asideW = others
        .filter((el) => !rowItems.includes(el))
        .reduce((w, el) => w + el.getBoundingClientRect().width + parseFloat(getComputedStyle(el).marginLeft || "0") + parseFloat(getComputedStyle(el).marginRight || "0"), 0);
      const iconCount = rowItems.filter((el) => !el.classList.contains("dock-divider")).length;
      const dividerCount = rowItems.length - iconCount;
      const slim = searchStyle === "slim";
      // What the pill is without the parts that step aside (their widths and the row gaps).
      startW = Math.round(startW - asideW - (others.length - rowItems.length) * (slim ? 4 : 6));
      // The whole search slot: glass + field + Ask toggle + ESC. 280 px leaves ~170 px to type in.
      const MIN_FIELD = slim ? 256 : 280;
      const chrome = slim ? 22 : 30; // pill padding + border while open
      const gap = slim ? 4 : 6;
      const dividerW = slim ? 5 : 9;
      const floorIcon = Math.max(slim ? 24 : 28, Math.round(effectiveIconSize * 0.8));
      const fixed = rowItems.length * gap + dividerCount * dividerW;
      const fit = Math.floor((startW - chrome - MIN_FIELD - fixed) / Math.max(1, iconCount));
      const icon = Math.max(floorIcon, Math.min(effectiveIconSize, fit));
      const needW = chrome + MIN_FIELD + fixed + icon * iconCount;
      const maxW = Math.max(startW, window.innerWidth - 32);
      setLockedDockWidth(Math.min(maxW, Math.max(startW, needW)));
      setSearchIconSize(icon);
    }
    const wasOpen = dockSearchOpenRef.current;
    if (!wasOpen) captureSearchFlip();
    // Known open at once, not at the next render: a second press in the same frame closes.
    dockSearchOpenRef.current = true;
    setDockSearchQuery("");
    setDockFilterTab("all");
    setDockSelectedIdx(0);
    setDockSearchOpen(true);
    void retryOnce(() => invoke("set_dock_search_expanded_cmd", { expanded: true }), "Dock", "open search");
    invoke<InstalledApp[]>("scan_installed_apps_cmd").then(setInstalledApps).catch(logFail("Dock", "list installed apps"));
    invoke<LauncherHomeData>("get_launcher_home_cmd").then(setHomeData).catch(logFail("Dock", "load search suggestions"));
    window.setTimeout(() => searchInputRef.current?.focus(), 40);
    window.setTimeout(() => searchInputRef.current?.focus(), 120);
  };

  const closeInDockLauncher = () => {
    if (!dockSearchOpenRef.current) return;
    dockSearchOpenRef.current = false;
    const gen = ++searchGenRef.current;
    setDockSearchClosing(true);
    // The results panel glides out first; then the row collapses in one frame and the icons glide back.
    const drawer = pillRef.current?.querySelector(".dock-launcher-drawer");
    // A glide that never finishes (window hidden mid-animation) must not leave search half-open.
    finishedOrGiveUp(searchCloseGlide.start(drawer), 400).then(() => {
      if (gen !== searchGenRef.current) return; // reopened meanwhile
      captureSearchFlip();
      setDockSearchOpen(false);
      setDockSearchClosing(false);
      setDockSearchQuery("");
      setLockedDockWidth(null);
      setSearchIconSize(null);
      setLockedRowOffset(null);
      void retryOnce(() => invoke("set_dock_search_expanded_cmd", { expanded: false }), "Dock", "close search");
    });
  };

  // Focus can leave without a blur event reaching the page (Win32 focus handoffs, another app
  // stealing the foreground): while search is open, check focus twice a second as well, and close
  // after two misses in a row unless the pointer is still on the Dock.
  useEffect(() => {
    if (!dockSearchOpen) return;
    let misses = 0;
    const id = window.setInterval(() => {
      if (performance.now() - searchOpenedAtRef.current < 600) return;
      const pointerOnDock = !!pillRef.current?.matches(":hover");
      misses = !document.hasFocus() && !pointerOnDock ? misses + 1 : 0;
      if (misses >= 2) closeInDockLauncher();
    }, 400);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dockSearchOpen]);

  // Which shape is wider along the panel/Dock joint (see DockSurface.css › One shape while
  // searching): the narrower one squares its joined corners so the two read as one outline.
  useLayoutEffect(() => {
    const pill = pillRef.current;
    if (!pill) return;
    if (!dockSearchOpen) {
      delete pill.dataset.join;
      pill.style.removeProperty("min-width");
      pill.style.removeProperty("min-height");
      return;
    }
    const drawer = pill.querySelector(".dock-launcher-drawer");
    if (!drawer) return;
    // The joint must land on a whole pixel: a fractional edge is anti-aliased in both shapes and a
    // faint light line shows through between them. Round the Dock's depth up while joined.
    const r0 = pill.getBoundingClientRect();
    if (isVerticalRef.current && r0.width % 1) pill.style.minWidth = `${Math.ceil(r0.width)}px`;
    if (!isVerticalRef.current && r0.height % 1) pill.style.minHeight = `${Math.ceil(r0.height)}px`;
    const p = pill.getBoundingClientRect();
    const d = drawer.getBoundingClientRect();
    const vertical = isVerticalRef.current;
    const diff = vertical ? d.height - p.height : d.width - p.width;
    pill.dataset.join = Math.abs(diff) <= 3 ? "flush" : diff > 0 ? "drawer-wider" : "pill-wider";
  });

  useLayoutEffect(() => {
    searchFlip.current?.play({
      duration: "slow",
      // The search field is revealed by clipping (no stretched text); icons move and scale.
      mode: (el) => (el.classList.contains("dock-search-slot") ? "clip" : "scale"),
    });
    searchFlip.current = null;
  }, [dockSearchOpen]);

  // The hover card and the right-click menu keep their CSS entry and gain an exit: they glide out
  // before they are removed (docs/SMOOTHNESS.md, G-06).
  const hoverLinger = useLingering(hoverCard && !ctxMenu && !settingsHere && !dockSearchOpen ? hoverCard : null, { animateEnter: false, exit: { scale: 0.98, opacity: 0 }, exitOptions: { additive: true }, enterOptions: { additive: true }, enter: { scale: 0.98, opacity: 0 } });
  const shownCard = hoverLinger.value;
  // Apps with two or more windows get the window carousel (live previews on); one window keeps
  // today's card.
  const cardMode: DockCardMode | null = !shownCard
    ? null
    : shownCard.isSpotify
      ? "spotify"
      : (config?.dock as DockExtras | undefined)?.livePreviews === true && shownCard.windows.length >= 2
        ? "carousel"
        : (config?.dock as DockExtras | undefined)?.livePreviews === true
          ? "strip"
          : "list";
  // The card's measured size, so it can be kept on screen (read once per change, before paint).
  const [cardSize, setCardSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = hoverLinger.ref.current as HTMLElement | null;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    setCardSize((p) => (Math.abs(p.w - w) < 1 && Math.abs(p.h - h) < 1 ? p : { w, h }));
  }, [shownCard?.key, shownCard?.windows.length, cardMode, hoverLinger.mounted]);
  const menuLinger = useLingering(ctxMenu, { animateEnter: false, exit: { scale: 0.98, opacity: 0 }, exitOptions: { additive: true }, enterOptions: { additive: true }, enter: { scale: 0.98, opacity: 0 } });
  const shownMenu = menuLinger.value;
  // The menu's measured size, so it is kept on screen (read once per menu, before paint).
  const [menuSize, setMenuSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = menuLinger.ref.current as HTMLElement | null;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    setMenuSize((p) => (Math.abs(p.w - w) < 1 && Math.abs(p.h - h) < 1 ? p : { w, h }));
  }, [ctxMenu, menuLinger.mounted]);

  // Keyboard: the element that opened the menu gets focus back when it closes.
  const menuOpenerRef = useRef<HTMLElement | null>(null);
  const closeMenu = () => {
    setCtxMenu(null);
    void setDockMenuOpen(false);
    const opener = menuOpenerRef.current;
    menuOpenerRef.current = null;
    if (opener && opener.isConnected && document.activeElement && opener.ownerDocument.activeElement?.closest(".dock-ctx-menu")) opener.focus({ preventScroll: true });
  };

  const openMenu = (menu: DockMenuState) => {
    setHoverCard(null);
    menuOpenerRef.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    setCtxMenu(menu);
    void setDockMenuOpen(true);
  };

  // Opened from the keyboard (context-menu key or Shift+F10 on a focused icon): focus goes into the
  // menu so arrows and Enter work at once. With the mouse nothing visible changes (:focus-visible).
  useEffect(() => {
    if (!ctxMenu || !menuOpenerRef.current) return;
    const id = requestAnimationFrame(() => {
      menuLinger.ref.current?.querySelector<HTMLButtonElement>(".dock-ctx-item:not(:disabled)")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [ctxMenu]);

  const cancelHoverClose = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  // Hover intent (docs/DOCK_SMOOTHNESS.md › Frontend): a card opens when the pointer rests on an
  // icon for a moment, not on every icon it crosses (src/dock/hoverIntent.ts). Sweeping along the
  // Dock used to open and close a card, its native previews and the Dock's click region for each
  // icon passed. A card closed moments ago lets the next open at once; while a card is open, the
  // pointer must settle on another icon before the card switches, so the diagonal trip up to the
  // open card across a neighbour's icon keeps the card you were reaching for.
  const hoverIntentRef = useRef<number | null>(null);
  // Where the pointer has been lately, to tell "passing over an icon on the way up to the open
  // card" from "resting on it" (aimingAtCard). A few samples, kept only while a card is open.
  const pointerTrail = useRef<PointerSample[]>([]);
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const trail = pointerTrail.current;
      const t = performance.now();
      trail.push({ x: e.clientX, y: e.clientY, t });
      while (trail.length > 2 && t - trail[0].t > AIM_WINDOW_MS * 2) trail.shift();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);
  const hoverShownRef = useRef<{ key: string | null; closedAt: number }>({ key: null, closedAt: 0 });
  hoverShownRef.current.key = hoverCard?.key ?? null;
  const cancelHoverIntent = () => {
    if (hoverIntentRef.current !== null) {
      window.clearTimeout(hoverIntentRef.current);
      hoverIntentRef.current = null;
    }
  };

  const scheduleHoverClose = () => {
    cancelHoverClose();
    cancelHoverIntent();
    hoverTimerRef.current = window.setTimeout(() => {
      if (hoverShownRef.current.key) hoverShownRef.current.closedAt = performance.now();
      setHoverCard(null);
      if (!ctxMenu && !dockSearchOpenRef.current) {
        void setDockMenuOpen(false);
      }
    }, HOVER_CLOSE_MS);
  };
  const scheduleHoverCloseRef = useRef(scheduleHoverClose);
  scheduleHoverCloseRef.current = scheduleHoverClose;

  // Where a hovered icon's card hangs from, in this window's coordinates.
  const hoverAnchorRef = useRef<HTMLElement | null>(null);
  const hoverAnchorPoint = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const e = normalizeEdge((config?.dock as DockExtras | undefined)?.position);
    // With magnification the hovered icon grows past the Dock edge: keep the card clear of it.
    const magId = normalizeMagnification((config?.dock as DockExtras | undefined)?.magnification);
    const grow = magId === "off" ? 0 : ((DOCK_MAGNIFICATION.find((m) => m.id === magId)?.scale ?? 1) - 1) * r.width;
    const magHeadroom = e === "bottom" ? -grow : e === "top" ? grow : 0;
    return {
      x: e === "left" ? r.right : e === "right" ? r.left : r.left + r.width / 2,
      y: (e === "top" ? r.bottom : e === "left" || e === "right" ? r.top + r.height / 2 : r.top) + magHeadroom,
    };
  };
  const hoverAnchorPointRef = useRef(hoverAnchorPoint);
  hoverAnchorPointRef.current = hoverAnchorPoint;
  // The Dock's window can change size while a card is open (it makes room for the card): the icon
  // then sits somewhere else in the window, so the card is hung from it again.
  useEffect(() => {
    const onResize = () => {
      const el = hoverAnchorRef.current;
      if (!el || !el.isConnected) return;
      const pt = hoverAnchorPointRef.current(el);
      setHoverCard((prev) => (prev && (prev.x !== pt.x || prev.y !== pt.y) ? { ...prev, ...pt } : prev));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const openHoverCardForItem = (
    el: HTMLElement,
    key: string,
    title: string,
    isSpotify: boolean,
    windows: RunningWindow[],
    iconUrl?: string | null,
    /** The hover-intent delay has already passed. */
    intended = false
  ) => {
    if (ctxMenu || settingsHere || dockSearchOpenRef.current) return;
    if (!isSpotify && windows.length === 0) return;
    cancelHoverClose();
    cancelHoverIntent();
    // Already showing this icon's card: nothing to do (no state change, no IPC).
    if (hoverShownRef.current.key === key) return;
    const delay = hoverOpenDelay({
      intended,
      otherCardOpen: hoverShownRef.current.key !== null,
      sinceClosedMs: performance.now() - hoverShownRef.current.closedAt,
    });
    if (delay > 0) {
      const fire = () => {
        hoverIntentRef.current = null;
        if (!el.isConnected || !el.matches(":hover")) return;
        // Still heading into the open card: it is passing over this icon, not stopping. Look again
        // shortly; it opens once the pointer settles here or moves along the Dock.
        if (hoverShownRef.current.key !== null && aimingAtCard(normalizeEdge((config?.dock as DockExtras | undefined)?.position), pointerTrail.current, performance.now())) {
          hoverIntentRef.current = window.setTimeout(fire, 60);
          return;
        }
        openHoverCardForItem(el, key, title, isSpotify, windows, iconUrl, true);
      };
      hoverIntentRef.current = window.setTimeout(fire, delay);
      return;
    }
    hoverAnchorRef.current = el;
    setHoverCard({
      key,
      ...hoverAnchorPoint(el),
      title,
      isSpotify,
      windows,
      iconUrl,
    });
    void setDockMenuOpen(true);
  };

  // Dock keys (src/dock/keys.ts): arrows between icons, type to find an app, and the arrow that
  // points into the screen opens the focused app's window list and moves into it.
  const itemInfoRef = useRef(new Map<string, { title: string; isSpotify: boolean; wins: RunningWindow[]; iconUrl?: string | null }>());
  const cardOpenerRef = useRef<HTMLElement | null>(null);
  const [cardFocusTick, setCardFocusTick] = useState(0);
  const dockKeys = useDockKeys(pillRef, normalizeEdge((config?.dock as DockExtras | undefined)?.position), (icon) => {
    const wrap = icon.closest<HTMLElement>("[data-dock-drag-key]");
    const key = wrap?.dataset.dockDragKey;
    const info = key ? itemInfoRef.current.get(key) : undefined;
    if (!wrap || !key || !info || (!info.isSpotify && info.wins.length === 0)) return false;
    cardOpenerRef.current = icon;
    openHoverCardForItem(wrap, key, info.title, info.isSpotify, info.wins, info.iconUrl, true);
    setCardFocusTick((n) => n + 1);
    return true;
  });
  // Opened from the keyboard: once the card is in the page, focus goes to its first window.
  useEffect(() => {
    if (!cardFocusTick) return;
    const id = requestAnimationFrame(() => {
      (hoverLinger.ref.current as HTMLElement | null)?.querySelector<HTMLElement>('button:not([tabindex="-1"]), [tabindex="0"]')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardFocusTick, hoverLinger.mounted]);
  const closeCard = (refocus: boolean) => {
    setHoverCard(null);
    if (!ctxMenu && !dockSearchOpenRef.current) void setDockMenuOpen(false);
    const opener = cardOpenerRef.current;
    cardOpenerRef.current = null;
    if (refocus && opener?.isConnected) opener.focus({ preventScroll: true });
  };

  const triggerLaunchAnim = (id: string) => {
    setLaunchingId(null);
    requestAnimationFrame(() => {
      setLaunchingId(id);
      window.setTimeout(() => {
        setLaunchingId((curr) => (curr === id ? null : curr));
      }, launchMsRef.current);
    });
  };

  useEffect(() => {
    const syncSettingsVis = () => {
      invoke<boolean>("is_surface_visible_cmd", { label: "settings" })
        .then((vis) => setSettingsOpen(Boolean(vis)))
        .catch(quiet);
    };
    syncSettingsVis();
    const t1 = window.setTimeout(syncSettingsVis, 350);
    const t2 = window.setTimeout(syncSettingsVis, 1000);
    // Per window: with a Dock on every display, each one has its own visibility and menus.
    const me = getCurrentWindow();
    let shownBefore = true;
    const unlisten = me.listen<boolean>("lens://dock-visible", (e) => {
      setDockVisible(e.payload);
      // Nothing stays open on a hidden Dock.
      if (!e.payload) {
        setHoverCard(null);
        closeMenu();
        closeInDockLauncher();
        // Settings belongs to the Dock it was opened from: another Dock's hide (or the watcher's
        // ~2 s re-send of "still hidden") must never close it (src/dock/settingsOwner.ts).
        if (hidingDockClosesSettings(me.label, settingsHostRef.current, shownBefore, e.payload, settingsOpenRef.current, settingsDockedRef.current)) {
          void hideSurface("settings", "Dock");
          setSettingsOpen(false);
        }
      }
      shownBefore = e.payload;
    });
    const unlistenSearch = listen<boolean>("lens://dock-search-open", (e) => {
      if (!e.payload) {
        closeInDockLauncher();
      }
    });
    const unlistenSettings = listen<boolean>("lens://settings-open", (e) => {
      setSettingsOpen(e.payload);
      if (e.payload) {
        closeInDockLauncher();
      }
    });
    const unlistenSettingsDocked = listen<boolean>("lens://settings-docked", (e) => setSettingsDocked(e.payload));
    const unlistenSettingsHost = listen<string>("lens://settings-host", (e) => {
      if (typeof e.payload === "string" && e.payload) setSettingsHost(e.payload);
    });
    const unlistenSettingsTab = listen<string>("lens://settings-tab", (e) => {
      if (e.payload) setActiveSettingsTab(e.payload);
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeMenu();
        closeInDockLauncher();
      }
    };
    // The watcher clears a menu/hover/search flag that has gone stale (pointer away, Dock
    // unfocused) so auto-hide can resume; close the matching UI here so both sides agree.
    const unlistenDismiss = me.listen("lens://dock-dismiss-menus", () => {
      setHoverCard(null);
      closeMenu();
      closeInDockLauncher();
    });
    // Leaving the Dock window entirely (fast flicks out through click-through glass) closes a
    // hover card even when the card's own mouseleave never fired. Never at once: the page also
    // sees this when the pointer moves onto something native over the card (a live preview), so
    // the card gets the usual grace and stays if the pointer is back on it in time.
    const onDocLeave = (e: MouseEvent) => {
      if (e.relatedTarget === null && hoverShownRef.current.key) scheduleHoverCloseRef.current();
    };
    document.addEventListener("mouseout", onDocLeave);
    const onBlur = () => {
      setHoverCard(null);
      closeMenu();
      // Ignore the transient Win32 focus handoff right after expanding the Dock window, but check
      // again once it is over: focus that really went to another app still closes search.
      const check = () => {
        const young = performance.now() - searchOpenedAtRef.current;
        if (young < 500) {
          window.setTimeout(check, 520 - young);
          return;
        }
        if (!document.hasFocus()) closeInDockLauncher();
      };
      window.setTimeout(check, 160);
    };
    // A click on the Dock window outside the Dock and its panel (the transparent area around it).
    const onOutside = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || t.closest(".dock-pill, .dock-split-pill, .dock-ctx-menu, .dock-hover-card, .dock-launcher-drawer, [role=dialog]")) return;
      closeInDockLauncher();
    };
    document.addEventListener("pointerdown", onOutside, true);
    // Settings' real visibility wins over what the page last heard (a missed event, a crash).
    const reconcile = window.setInterval(() => {
      if (document.hidden) return;
      invoke<boolean>("is_surface_visible_cmd", { label: "settings" })
        .then((vis) => {
          if (typeof vis === "boolean" && vis !== settingsOpenRawRef.current) setSettingsOpen(vis);
        })
        .catch(quiet);
    }, 1500);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      unlisten.then((fn) => fn());
      unlistenSearch.then((fn) => fn());
      unlistenSettings.then((fn) => fn());
      unlistenSettingsTab.then((fn) => fn());
      unlistenSettingsDocked.then((fn) => fn());
      unlistenSettingsHost.then((fn) => fn());
      unlistenDismiss.then((fn) => fn());
      document.removeEventListener("mouseout", onDocLeave);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("pointerdown", onOutside, true);
      window.clearInterval(reconcile);
    };
  }, []);

  // Report the open flyout's rect so the watcher can tell a click or pointer outside the Dock
  // (and close everything / resume auto-hide) from one inside it.
  useEffect(() => {
    const report = () => {
      const els = document.querySelectorAll<HTMLElement>(
        ".dock-hover-card, .dock-ctx-menu, .dock-launcher-drawer"
      );
      let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
      els.forEach((el) => {
        const rc = el.getBoundingClientRect();
        if (rc.width === 0 || rc.height === 0) return;
        l = Math.min(l, rc.left); t = Math.min(t, rc.top);
        r = Math.max(r, rc.right); b = Math.max(b, rc.bottom);
      });
      const open = Number.isFinite(l);
      void retryOnce(() => invoke("set_dock_flyout_rect_cmd", open ? { x: l, y: t, w: r - l, h: b - t } : { x: 0, y: 0, w: 0, h: 0 }), "Dock", "report the open flyout");
    };
    const raf = requestAnimationFrame(report);
    const t1 = window.setTimeout(report, 260); // after open/close transitions settle
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t1);
    };
  }, [hoverCard, ctxMenu, dockSearchOpen, dockSearchClosing]);

  // Alt+1..9 (registered by the backend when enabled) activates the Nth dock app.
  useEffect(() => {
    const unlisten = getCurrentWindow().listen<number>("lens://dock-activate-index", (e) =>
      activateRef.current(Number(e.payload))
    );
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  const pulseHwnds = useMinimizePulse(runningWindows, (config?.dock as DockExtras | undefined)?.minimizeFeedback === true);
  const dropKey = useFileDrop((config?.dock as DockExtras | undefined)?.fileDropOpen === true, aiOn, setAiDropPaths);

  usePillReport(pillRef, splitPillRef, dockSearchOpenRef, config?.dock as (DockExtras & { iconSize?: number }) | undefined, [
    dockVisible,
    config?.dock.pinnedApps.length,
    runningWindows.length,
  ]);

  // Each pin's and running app's icon at the size it is drawn. A new size (icon size, crowding,
  // magnification, display scale) asks again; the old picture stays until the new one lands.
  const iconPaths = [
    ...(config?.dock.pinnedApps ?? []).map((a) => a.path),
    ...runningWindows.map((w) => w.exePath).filter(Boolean),
  ];
  const iconPathsKey = Array.from(new Set(iconPaths)).join("\n");
  useEffect(() => {
    if (!iconFetchSize || !iconPathsKey) return;
    for (const path of iconPathsKey.split("\n")) {
      if (iconSizeAsked.current[path] === iconFetchSize) continue;
      iconSizeAsked.current[path] = iconFetchSize;
      const size = iconFetchSize;
      invoke<string | null>("get_icon_for_path", { path, size })
        .then((url) => {
          if (iconSizeAsked.current[path] !== size) return;
          setPinnedIcons((prev) => (url || prev[path] === undefined ? { ...prev, [path]: url ?? null } : prev));
        })
        .catch(() => {
          setPinnedIcons((prev) => (prev[path] === undefined ? { ...prev, [path]: null } : prev));
        });
    }
  }, [iconPathsKey, iconFetchSize]);

  // Same ranking as the Launcher and Command Palette (src/search). Must run before the early return.
  const dockSearch = useUnifiedSearch(dockSearchOpen ? dockSearchQuery : "", {
    surface: "dock",
    onDone: () => closeInDockLauncher(),
    windows: runningWindows,
    config,
    updateConfig,
    limit: 40,
  });

  // Pin / unpin / reorder / open / close glide instead of jumping (src/dock/reflow.ts).
  const reflow = useDockReflow();
  if (!config) return null;

  const pinnedApps = dragPinOrder
    ? [...config.dock.pinnedApps].sort((x, y) => {
        const ix = dragPinOrder.indexOf(x.id);
        const iy = dragPinOrder.indexOf(y.id);
        return (ix === -1 ? 1e9 : ix) - (iy === -1 ? 1e9 : iy);
      })
    : config.dock.pinnedApps;
  const pinnedFolders = config.dock.pinnedFolders;
  const dockExtras = config.dock as typeof config.dock & DockExtras;
  const edge = normalizeEdge(dockExtras.position);
  const isVertical = edge === "left" || edge === "right";
  isVerticalRef.current = isVertical;
  const locked = dockExtras.locked === true;
  const separatorsAfter = dockExtras.separatorsAfter ?? [];
  const livePreviews = dockExtras.livePreviews === true;
  const dockStyle = normalizeDockStyle(dockExtras.style);
  const isBar = dockStyleInfo(dockStyle).fullWidth;
  const alignment = resolveDockAlignment(dockStyle, dockExtras.alignment);
  const systemInDock = resolveSystemArea(config.dock, config.topBar) === "dock";
  const showLauncherButton = dockShowsLauncher(dockStyle);
  // Magic button (wave M4): with the Taskbar style, the start button opens Lens Magic Start.
  const startOpensMagic = dockStyle === "taskbar" && !!(config as { magicWaves?: { startButton?: boolean } } | null)?.magicWaves?.startButton;
  const unreadTotal = Object.values(notifCounts).reduce((a, b) => a + b, 0);
  const magnification = normalizeMagnification(dockExtras.magnification);
  const magScale = DOCK_MAGNIFICATION.find((m) => m.id === magnification)?.scale ?? 1;
  const magRange = clampMagnificationRange(dockExtras.magnificationRange);
  const launchAnimation = normalizeLaunchAnimation(dockExtras.launchAnimation);
  launchMsRef.current = DOCK_LAUNCH_ANIMATIONS.find((a) => a.id === launchAnimation)?.durationMs || 190;
  const showLabels = dockExtras.showLabels === true;
  const scrollCycles = dockExtras.scrollCyclesWindows === true;

  /** Mouse wheel over an app: cycle through its windows (newest focus last). */
  const cycleWindows = (key: string, wins: RunningWindow[], deltaY: number) => {
    if (!scrollCycles || wins.length === 0) return;
    const now = performance.now();
    if (now - wheelAtRef.current < 140) return;
    wheelAtRef.current = now;
    const cur = wheelIdxRef.current[key] ?? Math.max(0, wins.findIndex((w) => w.isFocused));
    const next = (cur + (deltaY > 0 ? 1 : -1) + wins.length) % wins.length;
    wheelIdxRef.current[key] = next;
    invoke("focus_window_cmd", { hwnd: wins[next].hwnd }).catch(dockFail("switch to the next window"));
  };
  const updateDockExtras = (patch: DockExtras) =>
    updateConfig({ ...config, dock: { ...config.dock, ...patch } as typeof config.dock });

  // Running windows sit on their pinned app's slot; the rest are grouped by process, in the
  // order the person dragged them into (src/dock/model.ts).
  const { pinnedRows, extraGroups: extraGroupsRaw } = assignWindows(pinnedApps, runningWindows);
  const extraGroups = orderGroups(extraGroupsRaw, unpinnedOrder);

  reflow.render(
    [
      showLauncherButton ? "L" : "",
      ...pinnedRows.map((r) => r.app.id + (separatorsAfter.includes(r.app.id) ? "|" : "")),
      "~",
      ...extraGroups.map((g) => g.key),
      systemInDock && !isBar && dockStyle !== "split" ? "S" : "",
    ].join(","),
    () => pillRef.current?.querySelector(".dock-icons-row"),
    isVertical ? "y" : "x",
    !dragKey && !dragPinOrder && !dockSearchOpen && !dockSearchClosing && dockVisible,
    edge
  );

  const captureReorderFlip = () => {
    reorderFlip.current = captureFlip(pillRef.current?.querySelectorAll(".dock-icons-row > [data-dock-drag-key]"));
  };
  /** Moves a pinned app in the in-drag order (no config write until the drag ends). Reads the
   *  latest order from a ref: the pointer handlers were created at pointer-down, and the config
   *  they closed over is stale after the first swap (that made the order jump back and forth). */
  const reorderPinnedIds = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const list = dragPinOrderRef.current ?? configRef.current.dock.pinnedApps.map((a) => a.id);
    const fromIdx = list.indexOf(fromId);
    const toIdx = list.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...list];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    captureReorderFlip();
    dragPinOrderRef.current = next;
    setDragPinOrder(next);
  };
  const commitPinnedOrder = () => {
    const order = dragPinOrderRef.current;
    dragPinOrderRef.current = null;
    if (!order) return;
    const cur = configRef.current;
    const list = [...cur.dock.pinnedApps].sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id));
    const changed = list.some((a, i) => a.id !== cur.dock.pinnedApps[i]?.id);
    if (changed) updateConfig({ ...cur, dock: { ...cur.dock, pinnedApps: list } });
    // Keep showing the dragged order until the saved config comes back (no flash of the old order).
    if (!changed) setDragPinOrder(null);
  };

  const reorderUnpinnedKeys = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    const base = extraGroups.map((g) => g.key);
    const fromIdx = base.indexOf(fromKey);
    const toIdx = base.indexOf(toKey);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = base.splice(fromIdx, 1);
    base.splice(toIdx, 0, moved);
    captureReorderFlip();
    setUnpinnedOrder(base);
  };

  const beginItemDrag = (
    e: React.PointerEvent,
    key: string,
    isPinned: boolean,
    pinnedId?: string
  ) => {
    if (e.button !== 0 || locked) return;
    const target = e.currentTarget as HTMLElement;
    const pointerId = e.pointerId;
    dragStartRef.current = {
      key,
      isPinned,
      pinnedId,
      startX: e.clientX,
      moved: false,
    };
    const startY = e.clientY;
    let lastOver: string | null = null;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const st = dragStartRef.current;
      if (!st) return;
      // Either axis: on the left/right edges the Dock is vertical and drags go up and down.
      if (!st.moved && Math.hypot(ev.clientX - st.startX, ev.clientY - startY) > 6) {
        st.moved = true;
        suppressClickRef.current = true;
        // Keep every move and the release coming to us even when the pointer leaves the icon or the
        // Dock window, so a fast drag can't strand the Dock in its dragging state.
        try { target.setPointerCapture(pointerId); } catch { /* element gone */ }
        setDragKey(st.key);
      }
      if (!st.moved) return;

      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const wrap = el?.closest("[data-dock-drag-key]") as HTMLElement | null;
      if (!wrap) return;
      const targetKey = wrap.dataset.dockDragKey;
      const targetPinned = wrap.dataset.dockPinned === "true";
      const targetPinnedId = wrap.dataset.dockPinnedId;
      if (!targetKey || targetKey === st.key || targetKey === lastOver) return;
      lastOver = targetKey;

      setDragOverKey(targetKey);
      if (st.isPinned && targetPinned && st.pinnedId && targetPinnedId) {
        reorderPinnedIds(st.pinnedId, targetPinnedId);
      } else if (!st.isPinned && !targetPinned) {
        reorderUnpinnedKeys(st.key, targetKey);
      }
    };

    const finish = (ev?: PointerEvent) => {
      if (ev && ev.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      target.removeEventListener("lostpointercapture", onLost);
      try { if (target.hasPointerCapture?.(pointerId)) target.releasePointerCapture(pointerId); } catch { /* gone */ }
      const st = dragStartRef.current;
      dragStartRef.current = null;
      if (st?.moved && st.isPinned) commitPinnedOrder();
      setDragKey(null);
      setDragOverKey(null);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
    };
    const onLost = () => finish();

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    target.addEventListener("lostpointercapture", onLost);
  };

  // Infinitely adjust icon size smoothly if total icons (plus expanded search bar) exceed screen width
  const totalItems = 2 + pinnedRows.length + extraGroups.length + (showLauncherButton ? 1 : 0);
  const searchBudget = 0; // the Dock keeps its width while searching
  const dockAxisLength = isVertical ? window.innerHeight : window.innerWidth;
  // Bars keep both sides of the row free for the system area so icons stay centred on the screen.
  // Unified carries the tray, bell and a two-line clock in the same pill: a little more room.
  const systemBudget = systemInDock && dockStyle !== "split" ? (isBar ? (isVertical ? 400 : 560) : dockStyle === "unified" ? 280 : 200) : 0;
  const maxAvailable = Math.max(isVertical ? 320 : 480, dockAxisLength - 28 - searchBudget - systemBudget);
  const gapBudget = totalItems * 6 + 34;
  const rawFit = Math.floor((maxAvailable - gapBudget) / Math.max(1, totalItems));
  // Even, so the even-sized picture inside sits on whole pixels (src/dock/iconArt.ts).
  const effectiveIconSize = Math.max(22, Math.floor(Math.min(resolveDockIconSize(config.dock, dockStyle), rawFit) / 2) * 2);
  // The picture inside each tile: a whole, even number of pixels (src/dock/iconArt.ts). The
  // horizontal Taskbar keeps Windows' 24 px icons in 40 px buttons.
  const shownIconSize = dockSearchOpen && searchIconSize ? searchIconSize : effectiveIconSize;
  const iconArt = dockStyle === "taskbar" && isBar && !isVertical ? 24 : iconArtPx(shownIconSize);
  const wantIconFetch = iconFetchPx(
    dockStyle === "taskbar" && isBar && !isVertical ? 24 : iconArtPx(effectiveIconSize),
    typeof window !== "undefined" ? window.devicePixelRatio : 1,
    magnification !== "off" ? magScale : 1,
  );
  // Adjusting state while rendering (React's documented pattern): one extra render, no effect lag.
  if (wantIconFetch !== iconFetchSize) setIconFetchSize(wantIconFetch);
  mag.params.current = { enabled: magnification !== "off" && !dockSearchOpen && !ctxMenu, vertical: isVertical, iconSize: effectiveIconSize, scale: magScale, range: magRange };

  const closeWindows = (wins: RunningWindow[]) =>
    wins.forEach((w) => void dockDo("window_action_cmd", { hwnd: w.hwnd, action: "close" }, "close the window"));

  activateRef.current = (n: number) => {
    const items = [
      ...pinnedRows.map((r) => ({ id: r.app.id, wins: r.wins, primary: r.primaryWin, path: r.app.path })),
      ...extraGroups.map((g) => ({
        id: `win-${g.primaryWin.hwnd}`,
        wins: g.wins,
        primary: g.primaryWin as RunningWindow | undefined,
        path: g.primaryWin.exePath,
      })),
    ];
    const it = items[n - 1];
    if (!it) return;
    triggerLaunchAnim(it.id);
    if (!it.primary) {
      void dockDo("launch_app_cmd", { path: it.path }, `open ${appLabel(it.path)}`);
      return;
    }
    // Same as clicking: pressing again cycles through that app's windows.
    invoke("focus_window_cmd", { hwnd: activationTarget(it.wins, it.primary) ?? it.primary.hwnd }).catch(dockFail("switch to that window"));
  };

  const pinWindow = (win: RunningWindow) => {
    if (!win.exePath) return;
    if (config.dock.pinnedApps.some((a) => matchesPinnedApp(a, win))) return;
    const cleanName = win.processName.replace(/\.exe$/i, "");
    updateConfig({
      ...config,
      dock: {
        ...config.dock,
        pinnedApps: [
          ...config.dock.pinnedApps,
          {
            id: `pin-${Date.now()}`,
            name: cleanName,
            path: win.exePath,
            iconHint: null,
          },
        ],
      },
    });
  };

  const unpinApp = (id: string) => {
    updateConfig({
      ...config,
      dock: {
        ...config.dock,
        pinnedApps: config.dock.pinnedApps.filter((a) => a.id !== id),
      },
    });
  };

  const removeFolder = (id: string) => {
    updateConfig({
      ...config,
      dock: {
        ...config.dock,
        pinnedFolders: config.dock.pinnedFolders.filter((f) => f.id !== id),
      },
    });
  };

  const iconTheme = config.iconStyle?.theme ?? "obsidian-squircle";
  const iconShape = config.iconStyle?.shape ?? "squircle";

  // What the search panel lists (src/dock/searchItems.ts); typed queries rank like the Launcher.
  const searchSources = {
    windows: runningWindows,
    home: homeData,
    installedApps,
    focus: (hwnd: number) => {
      closeInDockLauncher();
      invoke("focus_window_cmd", { hwnd }).catch(dockFail("switch to that window"));
    },
    open: (path: string) => {
      closeInDockLauncher();
      void dockDo("launch_app_cmd", { path }, `open ${appLabel(path)}`);
    },
  };
  const recentAndRunning = homeRows(searchSources);
  const qLower = dockSearchQuery.trim().toLowerCase();
  const filteredResults = qLower
    ? toDockResults(dockSearch.results, dockFilterTab, dockSearch.activate, dockSearch.armedKey).slice(0, DOCK_RESULT_LIMIT)
    : browseResults(searchSources, dockFilterTab);

  const showHomeGrid = qLower === "" && dockFilterTab === "all";
  itemInfoRef.current.clear();

  return (
    <div
      data-guide-id="dock"
      className={`dock-stage dock-edge-${edge} dock-style-${dockStyle} dock-align-${alignment} ${isBar ? "is-bar" : ""} ${systemInDock ? "has-dock-system" : ""} ${magnification !== "off" ? `mag-on mag-${magnification}` : ""} ${launchAnimation !== "lift" ? `launch-${launchAnimation}` : ""} ${showLabels ? "show-labels" : ""} icon-theme-${iconTheme} icon-shape-${iconShape} ${dockFinishClasses(config.dock?.finish)} ${dockEdgeClasses(config.dock?.edge)} ${dockSpacingClasses(config.dock)}`}
      style={{
        ["--dock-effective-icon-size" as string]: `${
          dockSearchOpen && searchIconSize ? searchIconSize : effectiveIconSize
        }px`,
        ["--dock-full-icon-size" as string]: `${effectiveIconSize}px`,
        ["--dock-icon-art" as string]: `${iconArt}px`,
        ...(isBar && isVertical && topBarEnabled(config)
          ? { ["--dock-topbar-offset" as string]: `${config.topBar?.height ?? 34}px` }
          : {}),
      }}
    >
      <McpBridge config={config} updateConfig={updateConfig} />
      <AiApplyBridge config={config} updateConfig={updateConfig} />
      {shownMenu && menuLinger.mounted && (
        <DockContextMenu
          menu={shownMenu}
          menuRef={menuLinger.ref}
          leaving={menuLinger.leaving}
          edge={edge}
          // Kept on screen and under the Top Bar from the menu's measured size (B-110).
          style={placeDockMenu({
            edge,
            x: shownMenu.x,
            y: shownMenu.y,
            pill: { left: pillRef.current?.getBoundingClientRect().left ?? window.innerWidth - 60, right: pillRef.current?.getBoundingClientRect().right ?? 60 },
            icon: effectiveIconSize,
            w: menuSize.w,
            h: menuSize.h,
            viewW: window.innerWidth,
            viewH: window.innerHeight,
            topInset: edge !== "top" && topBarEnabled(config) ? (config.topBar?.height ?? 34) : 0,
          })}
          iconSize={menuIconSize(config)}
          pickIconSize={(size) => updateConfig(pickMenuIconSize(config, size))}
          config={config}
          updateConfig={updateConfig}
          locked={locked}
          separatorsAfter={separatorsAfter}
          livePreviews={livePreviews}
          closeMenu={closeMenu}
          updateDockExtras={updateDockExtras}
          unpinApp={unpinApp}
          pinWindow={pinWindow}
          removeFolder={removeFolder}
          openPopoutTab={(tab) => {
            setSettingsOpen(true);
            setSettingsHost(myLabel);
            setActiveSettingsTab(tab);
            void dockDo("open_dock_popout_tab_cmd", { tab }, "open Settings");
          }}
          openSearch={openInDockLauncher}
        />
      )}

      {shownCard && hoverLinger.mounted && (
        <DockHoverCard
          card={shownCard}
          cardRef={hoverLinger.ref}
          leaving={hoverLinger.leaving}
          edge={edge}
          livePreviews={livePreviews}
          mode={cardMode}
          // Kept inside the usable area on every edge and style, from the card's measured size.
          style={placeHoverCard({
            edge,
            x: shownCard.x,
            y: shownCard.y,
            w: cardSize.w,
            h: cardSize.h,
            viewW: window.innerWidth,
            viewH: window.innerHeight,
            topInset: edge !== "top" && topBarEnabled(config) ? (config.topBar?.height ?? 34) : 0,
          })}
          onMouseEnter={cancelHoverClose}
          onMouseLeave={scheduleHoverClose}
          onFocusWindow={(hwnd) => {
            setHoverCard(null);
            void setDockMenuOpen(false);
            invoke("focus_window_cmd", { hwnd }).catch(dockFail("switch to that window"));
          }}
          onCloseWindow={(hwnd) => {
            void dockDo("window_action_cmd", { hwnd, action: "close" }, "close the window");
            setHoverCard((prev) =>
              prev ? { ...prev, windows: prev.windows.filter((x) => x.hwnd !== hwnd) } : null
            );
          }}
          onBack={closeCard}
          musicCard={<DockMusicCard edge={edge} fallbackTitle={shownCard.windows[0]?.title || "Spotify"} />}
        />
      )}

      <nav
        ref={pillRef}
        className={`dock-pill ${locked ? "is-locked" : ""} ${!dockVisible ? "is-hidden" : ""} ${settingsHere && settingsDocked ? "is-fused-top" : ""} ${dockSearchOpen ? "is-expanded-launcher" : ""} ${ctxMenu ? "is-menu-open" : ""}`}
        style={
          isBar
            ? dockSearchOpen && lockedRowOffset !== null && !isVertical
              ? { gridTemplateColumns: `${lockedRowOffset}px auto 1fr` }
              : undefined
            : dockSearchOpen && lockedDockWidth && !isVertical
              ? { width: lockedDockWidth, minWidth: lockedDockWidth }
              : undefined
        }
        aria-label="Dock"
        data-finding={dockKeys.find ? "" : undefined}
        onKeyDown={dockKeys.onKeyDown}
        onBlur={dockKeys.onBlur}
        onMouseMove={magnification !== "off" ? (e) => mag.apply(e.clientX, e.clientY) : undefined}
        onMouseLeave={magnification !== "off" ? mag.clear : undefined}
        onContextMenu={(e) => {
          const target = e.target as HTMLElement;
          if (!target.closest("[data-dock-drag-key]")) {
            e.preventDefault();
            const r = pillRef.current?.getBoundingClientRect();
            openMenu({ kind: "dock", x: e.clientX, y: r ? r.top : e.clientY });
          }
        }}
      >
        {/* The search panel, above the Dock row. */}
        {dockSearchOpen && askMode.mode !== "ask" && (
          <DockSearchDrawer
            closing={dockSearchClosing}
            onClose={closeInDockLauncher}
            homeData={homeData}
            installedApps={installedApps}
            runningCount={runningWindows.length}
            filterTab={dockFilterTab}
            pickFilterTab={(tab) => {
              setDockFilterTab(tab);
              setDockSelectedIdx(0);
              searchInputRef.current?.focus();
            }}
            setFilterTab={setDockFilterTab}
            showHomeGrid={showHomeGrid}
            recentAndRunning={recentAndRunning}
            results={filteredResults}
            selectedIdx={dockSelectedIdx}
            setSelectedIdx={setDockSelectedIdx}
            openFolder={searchSources.open}
            openApp={(app) => {
              closeInDockLauncher();
              if (config?.dock?.suggestedApps) recordDockLaunch({ key: app.path.toLowerCase(), name: app.name, path: app.path });
              void dockDo("launch_app_cmd", { path: app.path }, `open ${app.name}`);
            }}
          />
        )}

        {/* The Dock row. The search icon opens in place into the search field. */}
        {isBar && <div className="dock-bar-spacer" aria-hidden="true" />}
        <div className="dock-icons-row">
          {showLauncherButton && (
            <div className="dock-item-wrap dock-launcher-slot" data-reflow-key="launcher">
              <span className="dock-tooltip">{startOpensMagic ? "Magic Start" : "Launcher"}</span>
              <button
                type="button"
                className={`dock-item dock-launcher-btn ${launchingId === "launcher" ? "is-launching" : ""}`}
                data-weight="medium"
                aria-label={startOpensMagic ? "Magic Start" : "Launcher"}
                onClick={() => {
                  triggerLaunchAnim("launcher");
                  if (startOpensMagic) {
                    // The backend refuses while the Magic button is off; the Launcher is the fallback.
                    invoke("toggle_magic_start").catch(() => invoke("toggle_surface", { label: "launcher" }).catch(dockFail("open the Launcher")));
                    return;
                  }
                  invoke("toggle_surface", { label: "launcher" }).catch(dockFail("open the Launcher"));
                }}
              >
                <LayoutGrid size={19} strokeWidth={2.15} />
              </button>
            </div>
          )}
          <div className={`dock-item-wrap dock-search-slot ${dockSearchOpen ? "is-open" : ""} ${dockSearchClosing ? "is-closing" : ""}`} data-reflow-key="search">
            {!dockSearchOpen && <span className="dock-tooltip">Search (Alt+Space)</span>}
            <div
              className={`dock-search-inline ${dockSearchOpen ? "is-open" : ""}`}
              onClick={() => {
                if (!dockSearchOpen) {
                  openInDockLauncher();
                } else {
                  searchInputRef.current?.focus();
                }
              }}
            >
              {/* At rest this is a normal dock icon, identical to the settings gear; the text box grows out of it. */}
              <button
                type="button"
                className={`dock-search-mag-btn ${dockSearchOpen ? "" : "dock-item"}`}
                data-weight="medium"
                aria-label="Search"
                aria-expanded={dockSearchOpen && !dockSearchClosing}
                onClick={(e) => {
                  e.stopPropagation();
                  if (dockSearchOpenRef.current) {
                    closeInDockLauncher();
                  } else {
                    openInDockLauncher();
                  }
                }}
              >
                <Search size={19} strokeWidth={2.15} />
              </button>

              {dockSearchOpen && (
                <>
                  <input
                    ref={searchInputRef}
                    className="dock-search-glide-input"
                    aria-label={askMode.mode === "ask" ? "Ask Lens" : "Search apps, files and settings"}
                    data-guide-id="dock.search"
                    value={dockSearchQuery}
                    placeholder={askMode.mode === "ask" ? "Ask anything…" : "Search…"}
                    onChange={(e) => {
                      setDockSearchQuery(e.target.value);
                      setDockSelectedIdx(0);
                    }}
                    onKeyDown={(e) => {
                      // Tab completes when there's a suggestion; otherwise it switches to Ask.
                      if (askMode.mode !== "ask" && acceptTab(e, dockSearchQuery, dockSearch.completion, (t) => (setDockSearchQuery(t), setDockSelectedIdx(0)))) return;
                      if (askMode.onKeyDown(e)) return;
                      if (askMode.mode === "ask" && e.key === "Enter" && dockSearchQuery.trim()) {
                        e.preventDefault();
                        setAskCtx(undefined);
                        setAskPrompt(dockSearchQuery.trim());
                        return;
                      }
                      if (e.key === "Escape") {
                        e.preventDefault();
                        closeInDockLauncher();
                      } else if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setDockSelectedIdx((s) => Math.min(Math.max(0, filteredResults.length - 1), s + 1));
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setDockSelectedIdx((s) => Math.max(0, s - 1));
                      } else if (e.key === "Enter" && filteredResults[dockSelectedIdx]) {
                        e.preventDefault();
                        filteredResults[dockSelectedIdx].run();
                      }
                    }}
                  />
                  {askMode.mode !== "ask" && <TabHint query={dockSearchQuery} completion={dockSearch.completion} />}
                  {aiOn && <AskModeToggle mode={askMode.mode} onToggle={askMode.toggle} />}
                  <button
                    type="button"
                    className="dock-search-esc"
                    data-weight="light"
                    aria-label="Esc, close search"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeInDockLauncher();
                    }}
                  >
                    ESC
                  </button>
                </>
              )}
            </div>
          </div>

          {aiOn && !dockSearchOpen && (
            <div
              className="dock-item-wrap"
              data-dock-drag-key="ai-drop"
              data-dock-ai-drop="true"
              onContextMenu={(e) => {
                // Right-click the sparkle: Lens Mini anchored above the Dock (docs/COMMAND.md (b)).
                e.preventDefault();
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                // Physical pixels from the window's own position: right on every display's Dock.
                void screenPoint(r.left + r.width / 2, r.top)
                  .then((p) => invoke("show_command_cmd", { payload: { layout: "mini", anchor: `dock:${p.x}:${p.y}` } }))
                  .catch(dockFail("open Lens Mini"));
              }}
            >
              <DropSparkle
                active={dropKey === "ai-drop"}
                onClick={() => {
                  askMode.setMode("ask");
                  openInDockLauncher();
                }}
              />
            </div>
          )}

          <div className="dock-divider" />

          {aiOn && (
            <SuggestedApps
              enabled={!!config?.dock?.suggestedApps}
              exclude={pinnedRows.map(({ app }) => app.path.toLowerCase())}
              iconFor={(p) => pinnedIcons[p]}
              onLaunch={(sug) => {
                recordDockLaunch({ key: sug.path.toLowerCase(), name: sug.name, path: sug.path });
                void dockDo("launch_app_cmd", { path: sug.path }, `open ${sug.name}`);
              }}
            />
          )}

          {askPrompt !== null && (
            <AskDockPopover
              open
              prompt={askPrompt}
              context={askCtx}
              edge={edge}
              onClose={() => setAskPrompt(null)}
              onOpenSettings={() => {
                invoke("open_surface", { label: "settings" })
                  .then(() => emit("lens://settings-tab", "ai"))
                  .catch(dockFail("open Settings"));
              }}
            />
          )}

          {aiDropPaths && (
            <div className="dock-ai-drop-anchor">
              <DropToAiMenu
                paths={aiDropPaths}
                onClose={() => setAiDropPaths(null)}
                onAsk={(prompt, ctx) => {
                  setAiDropPaths(null);
                  setAskCtx(ctx);
                  setAskPrompt(prompt);
                }}
              />
            </div>
          )}

        {/* Pinned apps (open windows sit on their pinned slot), then running apps that aren't pinned. */}
        {pinnedRows.map(({ app, wins, primaryWin }) => {
          // The pin's own icon (fetched at the drawn size) first; the window's icon until it lands.
          const iconSrc = pinnedIcons[app.path] || primaryWin?.iconDataUrl;
          const itemKey = `pin-${app.id}`;
          const isSpotify =
            app.name.toLowerCase().includes("spotify") ||
            app.path.toLowerCase().includes("spotify") ||
            wins.some((w) => w.processName.toLowerCase().includes("spotify"));
          itemInfoRef.current.set(itemKey, { title: app.name, isSpotify, wins, iconUrl: iconSrc });
          const launch = () => {
            if (config?.dock?.suggestedApps) recordDockLaunch({ key: app.path.toLowerCase(), name: app.name, path: app.path });
            void dockDo("launch_app_cmd", { path: app.path }, `open ${app.name}`);
          };
          return (
            <React.Fragment key={app.id}>
            <DockAppItem
              view={{
                itemKey,
                pinnedId: app.id,
                launchPath: app.path,
                name: app.name,
                ariaName: app.name,
                closeName: app.name,
                wins,
                primaryWin,
                icon: iconSrc ? <img src={iconSrc} alt={app.name} /> : <FallbackAppIcon hint={app.iconHint} />,
                barLabel: primaryWin?.title && wins.length === 1 ? primaryWin.title : app.name,
                hasHoverCard: isSpotify || wins.length > 0,
                unread: notifBadgeFor(notifCounts, app.name, primaryWin?.processName, app.path.split(/[\\/]/).pop()),
                urgent: attentionFor(attention, app.path, ...wins.map((w) => w.exePath), ...wins.map((w) => w.processName)),
                coreBadge: coreBadges[app.path],
              }}
              dragging={dragKey === itemKey}
              dragOver={dragOverKey === itemKey}
              fileDrop={dropKey === itemKey}
              launching={launchingId === app.id}
              pulsing={wins.some((w) => pulseHwnds.has(w.hwnd))}
              showLabels={showLabels}
              isBar={isBar}
              onWheel={scrollCycles ? (e) => cycleWindows(itemKey, wins, e.deltaY) : undefined}
              onPointerDown={(e) => beginItemDrag(e, itemKey, true, app.id)}
              onHover={(el) => openHoverCardForItem(el, itemKey, app.name, isSpotify, wins, iconSrc)}
              onLeave={scheduleHoverClose}
              onCloseAll={() => closeWindows(wins)}
              onActivate={() => {
                if (suppressClickRef.current) return;
                setHoverCard(null);
                triggerLaunchAnim(app.id);
                const target = activationTarget(wins, primaryWin);
                if (target !== null) {
                  invoke("focus_window_cmd", { hwnd: target }).catch(dockFail("switch to that window"));
                } else {
                  launch();
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                if (e.altKey) {
                  openMagicForDockItem(app.id, app.name, primaryWin?.exePath || app.path);
                  return;
                }
                const r = e.currentTarget.getBoundingClientRect();
                openMenu({
                  kind: "app",
                  x: r.left + r.width / 2,
                  y: r.top,
                  title: primaryWin ? primaryWin.title : app.name,
                  pinnedApp: app,
                  windows: wins,
                  launchPath: primaryWin?.exePath || app.path,
                });
              }}
              onAuxClick={(e) => {
                if (e.button === 1 && config.func.middleClickNewInstance) launch();
              }}
            />
            {separatorsAfter.includes(app.id) && <div className="dock-divider dock-user-sep" data-reflow-key={`sep-${app.id}`} />}
            </React.Fragment>
          );
        })}

        {extraGroups.length > 0 && <div className="dock-divider" data-reflow-key="extras-divider" />}
        {extraGroups.map(({ key, primaryWin, wins }) => {
          const itemKey = `unpin-${key}`;
          const isSpotify = primaryWin.processName.toLowerCase().includes("spotify");
          const cleanLabel = primaryWin.processName.replace(/\.exe$/i, "");
          const winIcon = (primaryWin.exePath && pinnedIcons[primaryWin.exePath]) || primaryWin.iconDataUrl;
          itemInfoRef.current.set(itemKey, { title: cleanLabel, isSpotify, wins, iconUrl: winIcon });
          return (
            <DockAppItem
              key={key}
              view={{
                itemKey,
                launchPath: primaryWin.exePath,
                name: cleanLabel,
                ariaName: primaryWin.title || "Window",
                closeName: primaryWin.processName,
                wins,
                primaryWin,
                icon: winIcon ? <img src={winIcon} alt={primaryWin.processName} /> : <AppWindow size={19} strokeWidth={1.8} />,
                barLabel: wins.length === 1 ? primaryWin.title : cleanLabel,
                hasHoverCard: true,
                unread: notifBadgeFor(notifCounts, cleanLabel, primaryWin.title),
                urgent: attentionFor(attention, ...wins.map((w) => w.exePath), ...wins.map((w) => w.processName)),
              }}
              dragging={dragKey === itemKey}
              dragOver={dragOverKey === itemKey}
              fileDrop={dropKey === itemKey}
              launching={launchingId === `win-${primaryWin.hwnd}`}
              pulsing={wins.some((w) => pulseHwnds.has(w.hwnd))}
              showLabels={showLabels}
              isBar={isBar}
              onWheel={scrollCycles ? (e) => cycleWindows(itemKey, wins, e.deltaY) : undefined}
              onPointerDown={(e) => beginItemDrag(e, itemKey, false)}
              onHover={(el) => openHoverCardForItem(el, itemKey, cleanLabel, isSpotify, wins, winIcon)}
              onLeave={scheduleHoverClose}
              onCloseAll={() => closeWindows(wins)}
              onActivate={() => {
                if (suppressClickRef.current) return;
                setHoverCard(null);
                triggerLaunchAnim(`win-${primaryWin.hwnd}`);
                invoke("focus_window_cmd", { hwnd: activationTarget(wins, primaryWin) ?? primaryWin.hwnd }).catch(dockFail("switch to that window"));
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                if (e.altKey) {
                  openMagicForDockItem(`win-${primaryWin.hwnd}`, primaryWin.title, primaryWin.exePath || null);
                  return;
                }
                const r = e.currentTarget.getBoundingClientRect();
                openMenu({
                  kind: "app",
                  x: r.left + r.width / 2,
                  y: r.top,
                  title: primaryWin.title,
                  windows: wins,
                  launchPath: primaryWin.exePath,
                });
              }}
              onAuxClick={(e) => {
                if (e.button === 1 && config.func.middleClickNewInstance && primaryWin.exePath) {
                  void dockDo("launch_app_cmd", { path: primaryWin.exePath }, `open ${cleanLabel}`);
                }
              }}
            />
          );
        })}

        <div className="dock-divider" data-reflow-key="tail-divider" />

        {/* Plug-in icons, then System and tasks and the Settings gear. */}
        <PluginSlot slot="dock" />

        <div className="dock-item-wrap">
          <span className="dock-tooltip">System and tasks</span>
          <button
            type="button"
            aria-label="System and tasks"
            data-weight="medium"
            data-opens="settings"
            aria-expanded={settingsHere && activeSettingsTab === "monitor"}
            className={`dock-item ${settingsHere && activeSettingsTab === "monitor" ? "is-running" : ""} ${launchingId === "monitor" ? "is-launching" : ""}`}
            onClick={() => {
              triggerLaunchAnim("monitor");
              if (settingsHere && activeSettingsTab === "monitor") {
                setSettingsOpen(false);
                invoke("toggle_settings_docked").catch(dockFail("open Settings"));
              } else {
                setSettingsOpen(true);
                setSettingsHost(myLabel);
                setActiveSettingsTab("monitor");
                void dockDo("open_dock_popout_tab_cmd", { tab: "monitor" }, "open System and tasks");
              }
            }}
          >
            <Activity size={19} strokeWidth={2.15} className="dock-monitor-glyph" />
          </button>
          {settingsHere && activeSettingsTab === "monitor" && <span className="dock-indicator focused" />}
        </div>

                <div className="dock-item-wrap">
          <span className="dock-tooltip">Settings</span>
          <button
            type="button"
            aria-label="Settings"
            data-weight="medium"
            data-opens="settings"
            aria-expanded={settingsHere && activeSettingsTab !== "monitor"}
            className={`dock-item ${settingsHere && activeSettingsTab !== "monitor" ? "is-running" : ""} ${launchingId === "settings" ? "is-launching" : ""}`}
            onClick={() => {
              triggerLaunchAnim("settings");
              if (settingsHere && activeSettingsTab !== "monitor") {
                setSettingsOpen(false);
                invoke("toggle_settings_docked").catch(dockFail("open Settings"));
              } else {
                setSettingsOpen(true);
                setSettingsHost(myLabel);
                // The gear always opens on Quick settings, never on the page used last.
                setActiveSettingsTab("quick");
                void dockDo("open_dock_popout_tab_cmd", { tab: "quick" }, "open Quick settings");
              }
            }}
          >
            <Settings size={19} strokeWidth={2.15} />
          </button>
          {settingsHere && activeSettingsTab !== "monitor" && <span className="dock-indicator" />}
        </div>
        {systemInDock && !isBar && dockStyle !== "split" && (
          <>
            <div className="dock-divider" data-reflow-key="sys-divider" />
            <DockSystemArea
              trayHost={config.func.trayHost ?? false}
              unread={unreadTotal}
              vertical={isVertical}
              variant="inline"
              clock={dockStyle === "unified" ? "stacked" : "default"}
              reflowKey="sys"
            />
          </>
        )}
        </div>
        {musicMini === "dock" && (
          <MiniPlayer variant="dock" onOpen={() => invoke("open_surface", { label: "nowplaying" }).catch(dockFail("open Now Playing"))} />
        )}
        {voiceDock.enabled && (
          <>
            <VoiceDockView
              style={(dockStyle === "islands" || dockStyle === "unified" ? "floating" : dockStyle) as VoiceDockStyle}
              edge={edge as VoiceEdge}
              width={lockedDockWidth ?? pillRef.current?.getBoundingClientRect().width ?? 480}
              height={pillRef.current?.getBoundingClientRect().height ?? 56}
              morph={voiceDock.morph}
              levels={voiceDock.levels}
              reducedMotion={prefersReducedMotion()}
              onUndo={voiceDock.undo}
              onAnswer={voiceDock.answer}
            />
            <DockMicButton size={36} live={voiceDock.live} />
          </>
        )}
        <DockNotice />
        <DockFindChip find={dockKeys.find} />
        {isBar && systemInDock && (
          <DockSystemArea
            trayHost={config.func.trayHost ?? false}
            unread={unreadTotal}
            vertical={isVertical}
            variant="bar"
          />
        )}
      </nav>
      {dockStyle === "split" && systemInDock && (
        <div
          ref={splitPillRef}
          className={`dock-split-pill ${!dockVisible ? "is-hidden" : ""}`}
          aria-label="System"
        >
          <DockSystemArea
            trayHost={config.func.trayHost ?? false}
            unread={unreadTotal}
            vertical={isVertical}
            variant="pill"
          />
        </div>
      )}
    </div>
  );
};

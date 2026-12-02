import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FlyoutClose } from "../ui/FlyoutClose";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Folder, ChevronRight, ChevronLeft } from "lucide-react";
import { useLensState } from "../hooks/useLensState";
import "./DesktopFolderSurface.css";
import "./desktop/desktopOrganiser.css";
import { glide, glideIn, glideOut, staggerDelay, staggerStep, type Pose } from "../ui/motion";
import type { LensConfig } from "../types/lens";
import { readDesktopGroups, type DesktopGroupsConfig } from "../utils/desktopGroups";
import { ToastHost } from "../ui";
import { oops, quiet } from "../ui/oops";
import { toast } from "../ui/toastBus";
import { DrawerHome, type UndoOffer } from "./desktop/DrawerHome";
import { OrganisePanel, type GroupChange } from "./desktop/OrganisePanel";
import { listDesktopItems, openDesktopItem, organiseHistory, organiseUndo, type OrganiseRun } from "./desktop/api";
import { formatWhen, type DItem } from "./desktop/organiseModel";

const ROUNDED_ARIAL = '"Arial Rounded MT Bold", "Arial Rounded", "Segoe UI Variable", sans-serif';

type ConfigWithGroups = LensConfig & { desktopGroups?: unknown };

type TabEdge = "left" | "right" | "free";
/** At most this many items fly; the rest (scrolled out of view) simply appear. */
const FLY_MAX = 40;
/** A press that travels this far (px) moves the tab instead of opening it. */
const DRAG_SLOP = 5;
/** An Organise run is offered for undo in the drawer's footer for this long. */
const UNDO_OFFER_MS = 24 * 60 * 60 * 1000;

/** The items in view inside the drawer, in reading order. */
function flyTargets(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  const box = root.getBoundingClientRect();
  return Array.from(root.querySelectorAll<HTMLElement>(".df-tile, .df-row"))
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.bottom > box.top && r.top < box.bottom;
    })
    .slice(0, FLY_MAX);
}

/** The pose that puts `el` small and see-through at the tab (`origin`, window coordinates). */
function tabPose(el: HTMLElement, origin: [number, number]): Pose {
  const r = el.getBoundingClientRect();
  return {
    x: origin[0] - (r.left + r.width / 2),
    y: origin[1] - (r.top + r.height / 2),
    scale: 0.3,
    opacity: 0,
  };
}

/** Desktop items fly out of the tab into their places, one after another. */
function flyOut(root: HTMLElement | null, origin: [number, number] | null) {
  if (!origin) return;
  const step = Math.round(staggerStep() / 2);
  flyTargets(root).forEach((el, i) => {
    glide(el, tabPose(el, origin), { opacity: 1 }, { duration: "slower", ease: "drawer", delay: staggerDelay(i, step, 16) });
  });
}

/** …and back into the tab, last one first, before the drawer closes. */
function flyIn(root: HTMLElement | null, origin: [number, number] | null): Promise<void> {
  if (!origin) return Promise.resolve();
  const items = flyTargets(root).reverse();
  const step = Math.round(staggerStep() / 3);
  return Promise.all(
    items.map((el, i) => glide(el, { opacity: 1 }, tabPose(el, origin), { duration: "base", ease: "exit", delay: staggerDelay(i, step, 10), hold: true }).finished)
  ).then(() => undefined);
}

export const DesktopFolderSurface: React.FC = () => {
  const { config, updateConfig } = useLensState();
  const groupsCfg: DesktopGroupsConfig = useMemo(
    () => readDesktopGroups((config as ConfigWithGroups | null)?.desktopGroups),
    [config]
  );
  const saveGroups = (next: DesktopGroupsConfig) => {
    if (!config) return;
    // Groups are only a view: this writes config, never touches the files themselves.
    updateConfig({ ...(config as ConfigWithGroups), desktopGroups: next } as LensConfig);
  };
  const [expanded, setExpanded] = useState(false);
  // "home" is the drawer; "organise" is the wide Organise view.
  const [mode, setMode] = useState<"home" | "organise">("home");
  const [items, setItems] = useState<DItem[]>([]);
  // Lens leaves the desktop icons where they are until the person tucks them away.
  const [iconsHidden, setIconsHidden] = useState(false);
  const [edge, setEdge] = useState<TabEdge>("left");
  // Alt over the tab: it turns see-through and lets clicks reach the desktop icon underneath.
  const [peeking, setPeeking] = useState(false);
  const originRef = useRef<[number, number] | null>(null);
  // Undo for Organise: the latest file run (from the journal) and the latest group change.
  const [lastRun, setLastRun] = useState<OrganiseRun | null>(null);
  const [groupChange, setGroupChange] = useState<GroupChange | null>(null);
  const busyRef = useRef(false);

  const refresh = () => {
    listDesktopItems()
      .then(setItems)
      .catch(() => {});
    invoke<boolean>("get_desktop_icons_hidden_cmd")
      .then(setIconsHidden)
      .catch(() => {});
  };
  const refreshHistory = () =>
    void organiseHistory()
      .then((h) => setLastRun(h[0] ?? null))
      .catch(() => setLastRun(null));

  // The drawer and its window (docs/SMOOTHNESS.md, G-10). The window changes size in one native
  // step, and never while anything is moving: opening grows the window first and then glides the
  // drawer in; closing glides the drawer out first and then shrinks the window around the tab.
  const drawerRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef(false);
  const setNativeExpanded = (open: boolean, wide = false) =>
    invoke<[number, number] | null>("set_desktop_folder_expanded_cmd", { expanded: open, wide })
      .then((o) => {
        originRef.current = o ?? null;
      })
      .catch(() => {});
  const collapseRef = useRef<() => void>(() => {});

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 5000);
    const unlistenCollapse = listen("lens://desktopfolder-collapse", () => collapseRef.current());
    const unlistenLayout = listen<{ edge: TabEdge }>("lens://desktopfolder-layout", (e) => setEdge(e.payload.edge));
    const unlistenPeek = listen<boolean>("lens://desktopfolder-peek", (e) => setPeeking(e.payload));
    const unlistenIcons = listen<boolean>("lens://desktop-icons-hidden", (e) => setIconsHidden(e.payload));
    invoke<{ edge: TabEdge }>("desktop_folder_layout_cmd")
      .then((l) => setEdge(l.edge))
      .catch(() => {});
    return () => {
      window.clearInterval(timer);
      for (const u of [unlistenCollapse, unlistenLayout, unlistenPeek, unlistenIcons]) u.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (mode === "organise") {
        if (!busyRef.current) switchMode("home");
        return;
      }
      collapse();
    };
    // Clicking away closes the drawer, but never in the middle of a suggestion or a move.
    const onBlur = () => {
      window.setTimeout(() => {
        if (!document.hasFocus() && !busyRef.current && mode === "home") collapse();
      }, 150);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, [expanded, mode]);

  const openDrawer = () => {
    refresh();
    refreshHistory();
    closingRef.current = false;
    setMode("home");
    void setNativeExpanded(true).then(() => setExpanded(true));
  };

  // The drawer slides out from the side its tab sits on (or just settles in, away from an edge).
  const drawerPose = (dist: number): Pose =>
    edge === "left" ? { x: -dist, opacity: 0 } : edge === "right" ? { x: dist, opacity: 0 } : { scale: 0.96, opacity: 0 };

  const collapse = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    // Whatever happens to the animations, the drawer always ends closed and the tab comes back.
    void flyIn(drawerRef.current, originRef.current)
      .then(() => glideOut(drawerRef.current, drawerPose(10)).finished)
      // An interrupted animation still ends with the drawer closed (below).
      .catch(quiet)
      .finally(() => {
        closingRef.current = false;
        setExpanded(false);
        setMode("home");
        void setNativeExpanded(false);
      });
  };
  collapseRef.current = collapse;

  // Drawer <-> Organise: glide the panel out, resize the window in one step, glide the new view in.
  const switchingRef = useRef(false);
  const switchMode = (next: "home" | "organise") => {
    if (switchingRef.current || next === mode) return;
    switchingRef.current = true;
    void glideOut(drawerRef.current, { scale: 0.98, opacity: 0 }, { duration: "fast" })
      .finished.then(() => setNativeExpanded(true, next === "organise"))
      .then(() => {
        switchingRef.current = false;
        setMode(next);
        if (next === "home") refreshHistory();
      });
  };

  // Entry pose first, in the same frame the drawer mounts, then the glide.
  useLayoutEffect(() => {
    if (!expanded) return;
    glideIn(drawerRef.current, drawerPose(12));
    flyOut(drawerRef.current, originRef.current);
  }, [expanded]);
  // The view that replaced the other settles in (the drawer root is keyed per view).
  const firstModeRef = useRef(true);
  useLayoutEffect(() => {
    if (!expanded) return;
    if (firstModeRef.current) {
      firstModeRef.current = false;
      return;
    }
    glideIn(drawerRef.current, { scale: 0.98, opacity: 0 });
  }, [mode]);

  // Dragging the tab (app/desktop_folder.rs owns it): a press that travels a few px starts a drag;
  // while the button is held the page asks the backend to follow the OS cursor once per frame
  // (pointer capture keeps the events coming if the pointer outruns the window); on release the
  // backend snaps the tab to a side, saves the spot and glides it there.
  const pressRef = useRef<{ x: number; y: number; gx: number; gy: number; id: number } | null>(null);
  const draggedRef = useRef(false);
  const dragFrameRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  const stopFollowing = () => {
    window.cancelAnimationFrame(dragFrameRef.current);
    dragFrameRef.current = 0;
  };
  const endDrag = (phase: "end" | "cancel") => {
    pressRef.current = null;
    if (!dragFrameRef.current) return;
    stopFollowing();
    setDragging(false);
    // The backend's watchdog ends a drag whose end never arrives.
    invoke<{ edge: TabEdge } | null>("desktop_folder_drag_cmd", { phase })
      .then((l) => l && setEdge(l.edge))
      .catch(quiet);
  };
  useEffect(() => () => stopFollowing(), []);
  const onTabPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    // Where the press landed inside the tab, so the tab stays under the same spot of the cursor.
    pressRef.current = { x: e.screenX, y: e.screenY, gx: e.clientX, gy: e.clientY, id: e.pointerId };
    draggedRef.current = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      quiet(); // no capture: the backend's watchdog still ends the drag
    }
  };
  const onTabPointerMove = (e: React.PointerEvent) => {
    const p = pressRef.current;
    if (p && dragFrameRef.current) {
      // Also on every move event, in case frames are throttled while the window is moving.
      void invoke("desktop_folder_drag_cmd", { phase: "move" }).catch(quiet); // the next frame tries again
      return;
    }
    if (!p || Math.hypot(e.screenX - p.x, e.screenY - p.y) < DRAG_SLOP) return;
    draggedRef.current = true;
    setDragging(true);
    void invoke("desktop_folder_drag_cmd", { phase: "start", grabX: p.gx, grabY: p.gy }).catch(quiet);
    const follow = () => {
      void invoke("desktop_folder_drag_cmd", { phase: "move" }).catch(quiet); // the next frame tries again
      dragFrameRef.current = window.requestAnimationFrame(follow);
    };
    dragFrameRef.current = window.requestAnimationFrame(follow);
  };
  const onTabClick = () => {
    pressRef.current = null;
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    openDrawer();
  };

  const setNativeIcons = (hide: boolean) => {
    setIconsHidden(hide);
    invoke<boolean>("set_desktop_icons_hidden_cmd", { hide })
      .then(setIconsHidden)
      .catch((e) => {
        setIconsHidden(!hide);
        oops(hide ? "tuck the icons away" : "show the icons")(e);
      });
  };
  const toggleNativeIcons = () => setNativeIcons(!iconsHidden);

  const openItem = (item: DItem) => {
    void openDesktopItem(item.path).catch(oops(`open ${item.name}`));
    collapse();
  };

  // Group changes from Organise remember the groups before, so one press puts them back.
  const saveGroupsUndoable = (next: DesktopGroupsConfig, label: string) => {
    const before = groupsCfg;
    saveGroups(next);
    setGroupChange({
      label,
      at: Date.now(),
      undo: () => {
        saveGroups(before);
        setGroupChange(null);
        toast.success("Groups are back as they were");
      },
    });
  };

  const undoRun = (run: OrganiseRun) => {
    void organiseUndo(run.id)
      .then((u) => {
        if (u.skipped.length === 0) toast.success(u.restored === 1 ? "1 item is back on your Desktop" : `${u.restored} items are back on your Desktop`);
        else toast(`${u.restored} back, ${u.skipped.length} left where they are: ${u.skipped[0].reason}`, { kind: "info" });
        refresh();
        refreshHistory();
      })
      .catch(oops("undo that"));
  };

  const undoOffer: UndoOffer | null = useMemo(() => {
    const runFresh = lastRun && !lastRun.undone && Date.now() - lastRun.at < UNDO_OFFER_MS ? lastRun : null;
    if (groupChange && (!runFresh || groupChange.at > runFresh.at)) {
      return { label: groupChange.label, detail: `Groups · ${formatWhen(groupChange.at)}`, run: groupChange.undo };
    }
    if (!runFresh) return null;
    const n = runFresh.moves.length;
    return { label: runFresh.label, detail: `${n === 1 ? "1 item moved" : `${n} items moved`} · ${formatWhen(runFresh.at)}`, run: () => undoRun(runFresh) };
  }, [lastRun, groupChange]);

  if (!expanded) {
    return (
      <div
        key="df-tab"
        className="df-tab-host"
        data-edge={dragging ? "free" : edge}
        data-dragging={dragging ? "true" : undefined}
        data-peek={peeking ? "true" : undefined}
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: dragging ? "center" : edge === "right" ? "flex-end" : edge === "free" ? "center" : "flex-start",
          fontFamily: ROUNDED_ARIAL,
        }}
      >
        <button
          type="button"
          onPointerDown={onTabPointerDown}
          onPointerMove={onTabPointerMove}
          onPointerUp={() => endDrag("end")}
          onPointerCancel={() => endDrag("end")}
          onLostPointerCapture={() => endDrag("end")}
          onClick={onTabClick}
          onContextMenu={(e) => {
            e.preventDefault();
            toggleNativeIcons();
          }}
          aria-label="Open Desktop. Drag to move. Right-click to tuck away or show desktop icons. Hold Alt to click through."
          className="df-tab"
          style={
            {
              "--df-tab-border": iconsHidden ? "var(--lens-border)" : "rgb(56 189 248 / 0.45)",
              height: 60,
              background: "var(--lens-bg-surface)",
              backdropFilter: "blur(var(--lens-blur, 20px)) saturate(1.3)",
              boxShadow: "0 8px 24px rgb(0 0 0 / calc(0.5 * var(--lens-shade-k, 1)))",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 4,
              cursor: "pointer",
              fontFamily: ROUNDED_ARIAL,
            } as React.CSSProperties
          }
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              flex: 1,
            }}
          >
            {/* Minimalist outline folder matching the Bottom Dock with a subtle sky-blue hue */}
            <Folder
              size={22}
              strokeWidth={2.4}
              color="#38BDF8"
              style={{
                filter: iconsHidden
                  ? "drop-shadow(0 0 6px rgba(56, 189, 248, 0.32))"
                  : "drop-shadow(0 0 10px rgba(56, 189, 248, 0.65))",
              }}
            />
            <span
              style={{
                fontFamily: ROUNDED_ARIAL,
                fontSize: 10.5,
                fontWeight: 700,
                color: "var(--lens-fg)",
                letterSpacing: "0.01em",
                lineHeight: 1,
              }}
            >
              Desktop
            </span>
          </div>

          {/* Outer right-edge arrow: points right (>) when condensed, points left (<) when expanded onto desktop */}
          {iconsHidden ? (
            <ChevronRight
              size={14}
              strokeWidth={2.6}
              color="rgb(var(--lens-ink) / 0.65)"
              style={{ flexShrink: 0 }}
            />
          ) : (
            <ChevronLeft
              size={14}
              strokeWidth={2.6}
              color="#38BDF8"
              style={{ flexShrink: 0 }}
            />
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      // Its own key per view, never the tab's: the drawer and the tab never share a DOM node, so the
      // drawer's held exit pose (opacity 0) can never be left on the tab (that made the tab vanish).
      key={`df-drawer-${mode}`}
      ref={drawerRef}
      className="df-drawer"
      data-edge={edge}
      data-mode={mode}
    >
      <div className="lens-flyout-host df-drawer-panel dfo-panel">
        {mode === "home" ? (
          <DrawerHome
            items={items}
            iconsHidden={iconsHidden}
            onIconsHidden={setNativeIcons}
            groups={groupsCfg}
            onGroups={saveGroups}
            onOpen={openItem}
            onOrganise={() => switchMode("organise")}
            undo={undoOffer}
            keepIconsClear={config?.func.keepIconsClear === true}
            onKeepIconsClear={(on) => config && updateConfig({ ...config, func: { ...config.func, keepIconsClear: on } })}
          />
        ) : (
          <OrganisePanel
            items={items}
            groups={groupsCfg}
            onGroups={saveGroupsUndoable}
            groupChange={groupChange}
            onBack={() => switchMode("home")}
            onChanged={() => {
              refresh();
              refreshHistory();
            }}
            onBusy={(b) => {
              busyRef.current = b;
            }}
          />
        )}
        <FlyoutClose onClose={collapse} />
        <ToastHost />
      </div>
    </div>
  );
};

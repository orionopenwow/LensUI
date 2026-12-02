// The Desktop drawer's main view, kept calm (DESIGN.md P2, P8): a header with the icons on/off
// button, one search row with a single View menu (groups, types or list; sort; group options),
// then everything on the Desktop as plain sections of tiles, with Organise one press away.
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Folder,
  FolderSearch,
  LayoutGrid,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { oops } from "../../ui/oops";
import { toast } from "../../ui/toastBus";
import {
  DESKTOP_RULES,
  UNSORTED_ID,
  arrangeDesktop,
  newGroupId,
  placeItem,
  setAllCollapsed,
  setCollapsed,
  type DesktopGroupsConfig,
} from "../../utils/desktopGroups";
import { ItemIcon } from "./ItemIcon";
import { IconsClear } from "./IconsClear";
import {
  SORTS,
  SWATCHES,
  formatSize,
  formatWhen,
  kindOf,
  moveGroup,
  recolourGroup,
  removeGroup,
  renameGroup,
  sectionsByKind,
  sortItems,
  toggleRule,
  type DItem,
  type SortKey,
} from "./organiseModel";
import { revealDesktopItem } from "./api";

export type DrawerView = "groups" | "types" | "list";

const VIEWS: { id: DrawerView; label: string }[] = [
  { id: "groups", label: "Groups" },
  { id: "types", label: "Types" },
  { id: "list", label: "List" },
];

/** Pure: a tile's name as File Explorer shows it by default (no ".exe", ".lnk" and so on). Folders keep theirs. */
export function tileName(name: string, isDir: boolean): string {
  if (isDir) return name;
  const m = /^(.+)\.([a-z0-9]{1,5})$/i.exec(name);
  return m ? m[1] : name;
}

export interface UndoOffer {
  label: string;
  detail: string;
  run: () => void;
}

/** A colour for a dot or swatch, as a custom property (no inline style objects in new files). */
const tint = (c: string) => ({ "--dfo-c": c }) as React.CSSProperties;
/** Where a menu opens (window coordinates). */
const at = (left: number, top: number): React.CSSProperties => ({ left, top });

function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}
function writePref(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    // Private or blocked storage: the choice just isn't remembered.
  }
}

interface Props {
  items: DItem[];
  iconsHidden: boolean;
  onIconsHidden: (hide: boolean) => void;
  groups: DesktopGroupsConfig;
  onGroups: (next: DesktopGroupsConfig) => void;
  onOpen: (item: DItem) => void;
  onOrganise: () => void;
  undo: UndoOffer | null;
  /** "Keep icons clear of the Dock" (off by default). */
  keepIconsClear: boolean;
  onKeepIconsClear: (on: boolean) => void;
}

export const DrawerHome: React.FC<Props> = ({ items, iconsHidden, onIconsHidden, groups, onGroups, onOpen, onOrganise, undo, keepIconsClear, onKeepIconsClear }) => {
  const [view, setViewState] = useState<DrawerView>(() => readPref("lens.desktop.view", ["groups", "types", "list"] as const, "groups"));
  const [sort, setSortState] = useState<SortKey>(() => readPref("lens.desktop.sort", ["name", "modified", "size", "kind"] as const, "name"));
  const [query, setQuery] = useState("");
  const [viewOpen, setViewOpen] = useState(false);
  const [menu, setMenu] = useState<{ item: DItem; x: number; y: number } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [newGroup, setNewGroup] = useState("");
  const [foldedKinds, setFoldedKinds] = useState<Set<string>>(new Set());
  const searchRef = useRef<HTMLInputElement>(null);

  const setView = (v: DrawerView) => {
    setViewState(v);
    writePref("lens.desktop.view", v);
    setViewOpen(false);
  };
  const setSort = (s: SortKey) => {
    setSortState(s);
    writePref("lens.desktop.sort", s);
    setViewOpen(false);
  };

  useEffect(() => {
    searchRef.current?.focus({ preventScroll: true });
  }, []);

  // Escape closes a menu first (the drawer handles Escape when nothing is open).
  useEffect(() => {
    if (!menu && !viewOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setMenu(null);
      setViewOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [menu, viewOpen]);

  const q = query.trim().toLowerCase();
  const visible = useMemo(() => (q ? items.filter((i) => i.name.toLowerCase().includes(q)) : items), [items, q]);
  const arranged = useMemo(
    () => arrangeDesktop(visible, groups).map((s) => ({ ...s, items: sortItems(s.items as DItem[], sort) })),
    [visible, groups, sort]
  );
  const kinds = useMemo(() => sectionsByKind(visible, sort), [visible, sort]);
  const list = useMemo(() => sortItems(visible, sort), [visible, sort]);
  const viewLabel = VIEWS.find((v) => v.id === view)?.label ?? "Groups";

  const anyOpen = view === "groups" ? groups.groups.some((g) => !g.collapsed) : kinds.some((k) => !foldedKinds.has(k.kind.id));
  const foldAll = () => {
    if (view === "groups") onGroups(setAllCollapsed(groups, anyOpen));
    else setFoldedKinds(anyOpen ? new Set(kinds.map((k) => k.kind.id)) : new Set());
  };

  const addGroup = () => {
    const name = newGroup.trim();
    if (!name) return;
    onGroups({
      ...groups,
      groups: [...groups.groups, { id: newGroupId(), name: name.slice(0, 40), color: SWATCHES[groups.groups.length % SWATCHES.length], collapsed: false, rules: [], paths: [] }],
    });
    setNewGroup("");
  };

  const copyPath = (p: string) => {
    void navigator.clipboard
      .writeText(p)
      .then(() => toast.success("Path copied"))
      .catch(oops("copy the path"));
  };

  const tile = (item: DItem) => (
    <button
      key={item.path}
      type="button"
      className="df-tile"
      aria-label={`${item.name}, ${kindOf(item).label.replace(/s$/, "").toLowerCase()}`}
      onClick={() => onOpen(item)}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setMenu({ item, x: e.clientX, y: e.clientY });
      }}
    >
      <span className="df-tile-icon">
        <ItemIcon item={item} shellSize={32} />
      </span>
      <span className="df-tile-name">{tileName(item.name, item.isDir)}</span>
    </button>
  );

  const meta = (i: DItem) => [kindOf(i).label.replace(/s$/, ""), formatSize(i.size), formatWhen(i.modified)].filter(Boolean).join(" · ");

  return (
    <div className="dfo-home" onClick={() => (setMenu(null), setViewOpen(false))}>
      <header className="dfo-head">
        <Folder className="dfo-head-icon" size={16} strokeWidth={2.4} aria-hidden />
        <div className="dfo-head-text">
          <span className="dfo-title">Desktop</span>
          <span className="dfo-sub">
            {items.length === 1 ? "1 item" : `${items.length} items`}
            {iconsHidden ? " · icons tucked away" : " · icons on the desktop"}
          </span>
        </div>
        {/* Tuck away / show icons: one plain button; nothing on the Desktop moves either way. */}
        <button
          type="button"
          className="dfo-btn dfo-eye"
          aria-pressed={iconsHidden}
          data-tip={iconsHidden ? "Put the icons back on the desktop" : "Tuck the icons in here for a clean wallpaper. Nothing moves."}
          data-tip-pos="below"
          onClick={() => onIconsHidden(!iconsHidden)}
        >
          {iconsHidden ? <Eye size={13} strokeWidth={2.5} aria-hidden /> : <EyeOff size={13} strokeWidth={2.5} aria-hidden />}
          {iconsHidden ? "Show icons" : "Tuck away"}
        </button>
      </header>
      {!iconsHidden && <IconsClear on={keepIconsClear} onChange={onKeepIconsClear} />}

      <div className="dfo-tools">
        <label className="dfo-search">
          <Search size={13} strokeWidth={2.4} aria-hidden />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.stopPropagation();
                e.nativeEvent.stopImmediatePropagation();
                setQuery("");
              } else if (e.key === "Enter" && list.length > 0 && q) onOpen(list[0]);
            }}
            placeholder="Search the desktop"
            aria-label="Search the desktop"
          />
          {query && (
            <button type="button" className="dfo-clear" aria-label="Clear search" onClick={() => setQuery("")}>
              <X size={12} strokeWidth={2.6} />
            </button>
          )}
        </label>
        {/* One View menu instead of a row of controls: how to show, how to sort, group options. */}
        <div className="dfo-sort">
          <button
            type="button"
            className="dfo-chip dfo-view"
            aria-haspopup="menu"
            aria-expanded={viewOpen}
            aria-label={`View: ${viewLabel.toLowerCase()}, sorted by ${(SORTS.find((x) => x.id === sort)?.label ?? "Name").toLowerCase()}`}
            onClick={(e) => {
              e.stopPropagation();
              setMenu(null);
              setViewOpen((o) => !o);
            }}
          >
            <LayoutGrid size={12} strokeWidth={2.5} aria-hidden />
            <span>{viewLabel}</span>
            <ChevronDown size={11} strokeWidth={2.6} aria-hidden />
          </button>
          {viewOpen && (
            <div className="df-menu dfo-sort-menu" role="menu" onClick={(e) => e.stopPropagation()}>
              <div className="df-menu-label">Show as</div>
              {VIEWS.map((v) => (
                <button key={v.id} type="button" role="menuitemradio" aria-checked={view === v.id} onClick={() => setView(v.id)}>
                  <span className="dfo-check">{view === v.id && <Check size={12} strokeWidth={2.8} aria-hidden />}</span>
                  {v.label}
                </button>
              ))}
              <div className="df-menu-label">Sort by</div>
              {SORTS.map((x) => (
                <button key={x.id} type="button" role="menuitemradio" aria-checked={sort === x.id} onClick={() => setSort(x.id)}>
                  <span className="dfo-check">{sort === x.id && <Check size={12} strokeWidth={2.8} aria-hidden />}</span>
                  {x.long}
                </button>
              ))}
              {view === "groups" && (
                <>
                  <div className="df-menu-label">Groups</div>
                  <button type="button" role="menuitemcheckbox" aria-checked={groups.autoSort} onClick={() => onGroups({ ...groups, autoSort: !groups.autoSort })}>
                    <span className="dfo-check">{groups.autoSort && <Check size={12} strokeWidth={2.8} aria-hidden />}</span>
                    New items join matching groups
                  </button>
                  <button type="button" role="menuitemcheckbox" aria-checked={groups.showUnsorted} onClick={() => onGroups({ ...groups, showUnsorted: !groups.showUnsorted })}>
                    <span className="dfo-check">{groups.showUnsorted && <Check size={12} strokeWidth={2.8} aria-hidden />}</span>
                    Show "Everything else"
                  </button>
                </>
              )}
              {view !== "list" && (
                <>
                  <div className="dfo-menu-rule" />
                  <button type="button" role="menuitem" onClick={() => (foldAll(), setViewOpen(false))}>
                    <span className="dfo-check">{anyOpen ? <ChevronsDownUp size={12} strokeWidth={2.6} aria-hidden /> : <ChevronsUpDown size={12} strokeWidth={2.6} aria-hidden />}</span>
                    {anyOpen ? "Fold every section" : "Unfold every section"}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="df-groups dfo-body">
        {items.length === 0 && <div className="dfo-empty">Your desktop is empty. Lovely.</div>}
        {items.length > 0 && visible.length === 0 && <div className="dfo-empty">Nothing on the desktop matches "{query.trim()}".</div>}

        {view === "groups" &&
          arranged.map(({ group, items: groupItems }) => {
            const isUnsorted = group.id === UNSORTED_ID;
            if (q && groupItems.length === 0) return null;
            const collapsed = !isUnsorted && group.collapsed && !q;
            const idx = groups.groups.findIndex((g) => g.id === group.id);
            return (
              <section key={group.id} className="df-group">
                <div className="dfo-group-row">
                  <button
                    type="button"
                    className="df-group-head"
                    aria-expanded={!collapsed}
                    disabled={isUnsorted}
                    onClick={() => onGroups(setCollapsed(groups, group.id, !group.collapsed))}
                  >
                    {isUnsorted ? <span className="dfo-chev-gap" /> : collapsed ? <ChevronRight size={12} strokeWidth={2.6} /> : <ChevronDown size={12} strokeWidth={2.6} />}
                    <span className="df-group-dot dfo-dot" style={tint(group.color)} />
                    <span className="df-group-name">{group.name}</span>
                    <span className="df-group-count">{groupItems.length}</span>
                  </button>
                  {!isUnsorted && (
                    <button
                      type="button"
                      className="df-icon-btn dfo-group-more"
                      aria-label={`Edit the ${group.name} group`}
                      aria-expanded={editing === group.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditing(editing === group.id ? null : group.id);
                      }}
                    >
                      <MoreHorizontal size={14} strokeWidth={2.4} />
                    </button>
                  )}
                </div>
                {editing === group.id && (
                  <div className="dfo-gedit" onClick={(e) => e.stopPropagation()}>
                    <input
                      className="dfo-input"
                      defaultValue={group.name}
                      maxLength={40}
                      aria-label="Group name"
                      autoFocus
                      onBlur={(e) => onGroups(renameGroup(groups, group.id, e.target.value))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      }}
                    />
                    <div className="dfo-swatches" role="radiogroup" aria-label="Group colour">
                      {SWATCHES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          role="radio"
                          aria-checked={group.color.toLowerCase() === c.toLowerCase()}
                          aria-label={`Colour ${c}`}
                          className="dfo-swatch"
                          style={tint(c)}
                          onClick={() => onGroups(recolourGroup(groups, group.id, c))}
                        />
                      ))}
                    </div>
                    <div className="dfo-gedit-label">Collects new items that are</div>
                    <div className="dfo-rules">
                      {DESKTOP_RULES.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          className="dfo-rule"
                          aria-pressed={group.rules.includes(r.id)}
                          onClick={() => onGroups(toggleRule(groups, group.id, r.id))}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                    <div className="dfo-gedit-actions">
                      <button type="button" className="df-icon-btn" aria-label="Move group up" disabled={idx <= 0} onClick={() => onGroups(moveGroup(groups, group.id, -1))}>
                        <ArrowUp size={13} strokeWidth={2.5} />
                      </button>
                      <button
                        type="button"
                        className="df-icon-btn"
                        aria-label="Move group down"
                        disabled={idx >= groups.groups.length - 1}
                        onClick={() => onGroups(moveGroup(groups, group.id, 1))}
                      >
                        <ArrowDown size={13} strokeWidth={2.5} />
                      </button>
                      <span className="dfo-grow" />
                      <button
                        type="button"
                        className="dfo-btn dfo-btn-quiet"
                        onClick={() => {
                          onGroups(removeGroup(groups, group.id));
                          setEditing(null);
                        }}
                      >
                        <Trash2 size={12} strokeWidth={2.4} aria-hidden />
                        Remove group
                      </button>
                    </div>
                    <p className="dfo-fine">Groups only change how Lens shows things. Files stay where they are.</p>
                  </div>
                )}
                {!collapsed && groupItems.length > 0 && <div className="df-grid">{groupItems.map((i) => tile(i as DItem))}</div>}
                {!collapsed && groupItems.length === 0 && !isUnsorted && <div className="df-empty">Right-click any item to move it here.</div>}
              </section>
            );
          })}

        {view === "groups" && !q && (
          <div className="dfo-groups-foot">
            <div className="df-new-group">
              <input
                value={newGroup}
                maxLength={40}
                onChange={(e) => setNewGroup(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addGroup();
                }}
                placeholder="New group…"
                aria-label="New group name"
              />
              <button type="button" className="df-icon-btn" aria-label="Add group" onClick={addGroup}>
                <Plus size={14} strokeWidth={2.6} />
              </button>
            </div>
          </div>
        )}

        {view === "types" &&
          kinds.map(({ kind, items: kindItems }) => {
            const folded = foldedKinds.has(kind.id) && !q;
            return (
              <section key={kind.id} className="df-group">
                <button
                  type="button"
                  className="df-group-head"
                  aria-expanded={!folded}
                  onClick={() =>
                    setFoldedKinds((s) => {
                      const n = new Set(s);
                      if (n.has(kind.id)) n.delete(kind.id);
                      else n.add(kind.id);
                      return n;
                    })
                  }
                >
                  {folded ? <ChevronRight size={12} strokeWidth={2.6} /> : <ChevronDown size={12} strokeWidth={2.6} />}
                  <span className="df-group-dot dfo-dot" style={tint(kind.color)} />
                  <span className="df-group-name">{kind.label}</span>
                  <span className="df-group-count">{kindItems.length}</span>
                </button>
                {!folded && <div className="df-grid">{kindItems.map(tile)}</div>}
              </section>
            );
          })}

        {view === "list" && (
          <div className="dfo-list">
            {list.map((item) => (
              <button
                key={item.path}
                type="button"
                className="df-row dfo-row"
                onClick={() => onOpen(item)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setMenu({ item, x: e.clientX, y: e.clientY });
                }}
              >
                <ItemIcon item={item} shellSize={22} />
                <span className="dfo-row-text">
                  <span className="dfo-row-name">{item.name}</span>
                  <span className="dfo-row-meta">{meta(item)}</span>
                </span>
                <ExternalLink size={12} color="var(--lens-fg-muted)" aria-hidden />
              </button>
            ))}
          </div>
        )}

        {menu && (
          <div
            className="df-menu dfo-item-menu"
            role="menu"
            style={at(Math.max(6, Math.min(menu.x, window.innerWidth - 206)), Math.max(6, Math.min(menu.y, window.innerHeight - (150 + (groups.groups.length + 1) * 29) - 10)))}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="df-menu-label dfo-menu-title">{menu.item.name}</div>
            <button type="button" role="menuitem" onClick={() => (onOpen(menu.item), setMenu(null))}>
              <ExternalLink size={12} strokeWidth={2.4} aria-hidden />
              Open
            </button>
            <button type="button" role="menuitem" onClick={() => (void revealDesktopItem(menu.item.path).catch(oops("show it in File Explorer")), setMenu(null))}>
              <FolderSearch size={12} strokeWidth={2.4} aria-hidden />
              Show in File Explorer
            </button>
            <button type="button" role="menuitem" onClick={() => (copyPath(menu.item.path), setMenu(null))}>
              <Copy size={12} strokeWidth={2.4} aria-hidden />
              Copy path
            </button>
            {groups.groups.length > 0 && <div className="df-menu-label">Show in group</div>}
            {groups.groups.map((g) => (
              <button
                key={g.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  onGroups(placeItem(groups, menu.item.path, g.id));
                  setMenu(null);
                }}
              >
                <span className="df-group-dot dfo-dot" style={tint(g.color)} />
                {g.name}
              </button>
            ))}
            {groups.groups.length > 0 && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onGroups(placeItem(groups, menu.item.path, null));
                  setMenu(null);
                }}
              >
                <span className="df-group-dot dfo-dot dfo-dot-ring" />
                Automatic
              </button>
            )}
          </div>
        )}
      </div>

      <footer className="dfo-foot">
        {undo && (
          <div className="dfo-undo" role="status">
            <span className="dfo-undo-text">
              <b>{undo.label}</b>
              <span>{undo.detail}</span>
            </span>
            <button type="button" className="dfo-btn" onClick={undo.run}>
              <Undo2 size={12} strokeWidth={2.5} aria-hidden />
              Undo
            </button>
          </div>
        )}
        <button type="button" className="dfo-organise" data-tip="Tidy up by type, by date or with Lens Magic. Nothing moves until you say so." onClick={onOrganise}>
          <Sparkles size={14} strokeWidth={2.4} aria-hidden />
          <span>Organise desktop</span>
        </button>
      </footer>
    </div>
  );
};

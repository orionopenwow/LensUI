// Real Windows icons for the file lists in Lens flyouts (Desktop drawer, Organise, search, recent
// files). Settings › Theme › Icons › "File and folder icons": "windows" (default) shows the icons
// and thumbnails File Explorer shows; "minimal" keeps Lens's line icons.
//
// Icons come from Lens Core (`get_shell_icon`, shell_icons.rs), which asks the shell on its own
// worker threads and caches the answers. Here every webview keeps its own small cache, asks only
// for icons that scroll into view, and runs at most four requests at once. The line icon shows
// until the real one arrives, and stays when there is none.
import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { LensConfig } from "../types/lens";
import { quiet } from "../ui/oops";

export type FileIconStyle = "windows" | "minimal";

export const FILE_ICON_CHOICES: { id: FileIconStyle; label: string }[] = [
  { id: "windows", label: "Windows" },
  { id: "minimal", label: "Minimal" },
];

export function normalizeFileIcons(v: unknown): FileIconStyle {
  return v === "minimal" ? "minimal" : "windows";
}

/** Pixel sizes Lens Core fetches (shell_icons.rs `SIZES`); a request rounds up to one. */
const SIZES = [16, 24, 32, 48, 64, 96, 128];
export function iconBucket(px: number): number {
  const n = Math.max(1, Math.ceil(px));
  return SIZES.find((s) => s >= n) ?? SIZES[SIZES.length - 1];
}

// ---- The setting, shared by every icon in this webview ----

let style: FileIconStyle = "windows";
let started = false;
const subs = new Set<() => void>();

function setStyle(next: FileIconStyle) {
  if (next === style) return;
  style = next;
  subs.forEach((fn) => fn());
}

function start() {
  if (started) return;
  started = true;
  invoke<LensConfig | null>("get_config")
    .then((c) => setStyle(normalizeFileIcons(c?.func?.fileIcons)))
    .catch(quiet);
  listen<LensConfig>("lens://config-updated", (e) => setStyle(normalizeFileIcons(e.payload?.func?.fileIcons))).catch(quiet);
}

function subscribe(fn: () => void) {
  start();
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

/** The current "File and folder icons" choice; follows Settings live. */
export function useFileIconStyle(): FileIconStyle {
  return useSyncExternalStore(subscribe, () => style, () => style);
}

/** Tests and the demo pages set the style directly. */
export function setFileIconStyleForTests(next: FileIconStyle) {
  setStyle(next);
}

// ---- Icon requests: cached, deduplicated, at most four at once ----

const cache = new Map<string, string | null>();
const waiters = new Map<string, ((url: string | null) => void)[]>();
const queue: { key: string; path: string; size: number; thumb: boolean }[] = [];
let active = 0;
const MAX_ACTIVE = 4;
const MAX_CACHE = 800;

function remember(key: string, url: string | null) {
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, url);
}

function pump() {
  while (active < MAX_ACTIVE && queue.length > 0) {
    const job = queue.shift()!;
    active += 1;
    invoke<string | null>("get_shell_icon", { path: job.path, size: job.size, thumb: job.thumb })
      .catch(noIcon)
      .then((url) => {
        const u = url ?? null;
        remember(job.key, u);
        (waiters.get(job.key) ?? []).forEach((fn) => fn(u));
        waiters.delete(job.key);
        active -= 1;
        pump();
      });
  }
}

/** A failed fetch is not an error worth showing: the line icon simply stays. */
const noIcon = (): null => null;

const keyOf = (path: string, size: number, thumb: boolean) => `${size}|${thumb ? "t" : "i"}|${path.toLowerCase()}`;

export function requestShellIcon(path: string, size: number, thumb: boolean, cb: (url: string | null) => void) {
  const key = keyOf(path, size, thumb);
  const hit = cache.get(key);
  if (hit !== undefined) return cb(hit);
  const waiting = waiters.get(key);
  if (waiting) return void waiting.push(cb);
  waiters.set(key, [cb]);
  queue.push({ key, path, size, thumb });
  pump();
}

/** Paths Lens Core will ask the shell about (absolute local or network paths). */
export function isShellPath(path: string | undefined | null): path is string {
  return !!path && (/^[a-zA-Z]:[\\/]/.test(path) || path.startsWith("\\\\"));
}

const dpr = () => (typeof window !== "undefined" && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1);

/**
 * A file or folder's icon: the real Windows one (thumbnail when `thumb`) when the setting says so,
 * otherwise, and until it arrives, `fallback`.
 */
export const FileIcon: React.FC<{
  path: string | undefined | null;
  size: number;
  fallback: React.ReactNode;
  /** Pictures and videos show their thumbnail (folders show their contents, like Explorer). */
  thumb?: boolean;
  className?: string;
}> = ({ path, size, fallback, thumb = false, className }) => {
  const mode = useFileIconStyle();
  const ref = useRef<HTMLSpanElement>(null);
  const want = mode === "windows" && isShellPath(path);
  const px = iconBucket(size * dpr());
  const key = want ? keyOf(path, px, thumb) : "";
  const [url, setUrl] = useState<string | null>(() => (want ? cache.get(key) ?? null : null));

  useEffect(() => {
    if (!want) {
      setUrl(null);
      return;
    }
    const hit = cache.get(key);
    if (hit !== undefined) {
      setUrl(hit);
      return;
    }
    setUrl(null);
    let alive = true;
    const el = ref.current;
    const ask = () =>
      requestShellIcon(path, px, thumb, (u) => {
        if (alive) setUrl(u);
      });
    if (!el || typeof IntersectionObserver === "undefined") {
      ask();
      return () => {
        alive = false;
      };
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          ask();
        }
      },
      { rootMargin: "160px" }
    );
    io.observe(el);
    return () => {
      alive = false;
      io.disconnect();
    };
    // `key` covers path, size and thumb.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, key]);

  return (
    <span ref={ref} className={`lens-file-icon${url ? " is-shell" : ""}${className ? ` ${className}` : ""}`} data-file-icons={mode}>
      {url ? <img src={url} alt="" width={size} height={size} draggable={false} /> : fallback}
    </span>
  );
};

// "Tab · Lens Music": what Tab would complete the search box to (docs/plans/search-0.6.md A1).
// Every search box that uses useUnifiedSearch draws this beside its input and calls `acceptTab`.

import React from "react";
import type { KeyboardEvent } from "react";
import { ghostSuffix } from "./quick";
import "./tabHint.css";

/** Handles Tab in a search box. Returns true when it completed the text (and stopped focus moving). */
export function acceptTab(e: KeyboardEvent, query: string, completion: string | null, setQuery: (q: string) => void): boolean {
  if (e.key !== "Tab" || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return false;
  if (!completion || !ghostSuffix(query, completion)) return false;
  e.preventDefault();
  setQuery(completion);
  return true;
}

export function TabHint({ query, completion }: { query: string; completion: string | null }) {
  const extra = ghostSuffix(query, completion);
  if (!completion || !extra) return null;
  return (
    <span className="lens-tabhint" aria-live="polite">
      <kbd>Tab</kbd>
      <span className="lens-tabhint-text">{completion.trim()}</span>
    </span>
  );
}

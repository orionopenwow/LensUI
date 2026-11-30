import React from "react";
import { AppWindow, Archive, FileCode2, FileText, Folder, Image as ImageIcon, Music, Package, File } from "lucide-react";
import { kindOf } from "./organiseModel";
import type { DesktopItemLike } from "../../utils/desktopGroups";

/** One icon per kind, in the kind's colour (full colour, like Dock app icons). */
export function ItemIcon({ item, size = 16 }: { item: DesktopItemLike; size?: number }) {
  const k = kindOf(item);
  const p = { size, strokeWidth: 2.3, color: k.color, "aria-hidden": true } as const;
  switch (k.id) {
    case "folders":
      return <Folder {...p} />;
    case "shortcuts":
      return <AppWindow {...p} />;
    case "images":
      return <ImageIcon {...p} />;
    case "code":
      return <FileCode2 {...p} />;
    case "documents":
      return <FileText {...p} />;
    case "media":
      return <Music {...p} />;
    case "archives":
      return <Archive {...p} />;
    case "installers":
      return <Package {...p} />;
    default:
      return <File {...p} />;
  }
}

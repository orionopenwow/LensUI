import { describe, expect, test } from "bun:test";
import { DEFAULT_WIDGET_ORDER, DRAWER_WIDGETS, toggleWidget } from "../settings/widgetAccess";

const DEFAULT = ["clock", "telemetry", "notes", "quick-actions"];

describe("widget access toggles", () => {
  test("the default order matches config.rs, and every row is in it", () => {
    expect(DEFAULT_WIDGET_ORDER).toEqual(DEFAULT);
    const rs = require("node:fs").readFileSync(require("node:path").join(import.meta.dir, "../../src-tauri/src/config.rs"), "utf8");
    expect(rs).toContain(DEFAULT.map((id) => `"${id}".into(),`).join("\n                    "));
    expect(DRAWER_WIDGETS.map((w) => w.id).sort()).toEqual([...DEFAULT].sort());
  });
  test("off then on restores the list exactly, for every widget", () => {
    for (const id of DEFAULT) expect(toggleWidget(toggleWidget(DEFAULT, id, false), id, true)).toEqual(DEFAULT);
  });
  test("unknown ids keep their place and an unknown id goes last", () => {
    expect(toggleWidget(["clock", "weather"], "notes", true)).toEqual(["clock", "notes", "weather"]);
    expect(toggleWidget(["clock"], "weather", true)).toEqual(["clock", "weather"]);
  });
  test("switching on twice adds it once", () => {
    expect(toggleWidget(DEFAULT, "clock", true)).toEqual(DEFAULT);
  });
});

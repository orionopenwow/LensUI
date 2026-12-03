# Dock finishes (0.6)

Campton's inspiration boards (Modern, Retro & Skeuomorphism, Futuristic & Texture, Tactile Analog
Materials) asked for many more Dock looks. They are inspiration only: every finish below is an original
Lens design, drawn with CSS, with no third-party icons, brands or bitmap textures.

## 1. The idea: a second axis

Lens already has eight Dock **styles** (`dock.style`: Floating, Slim, Taskbar, Studio, Minimal, Split,
Islands, Unified). They decide *layout*: where the Dock sits, how wide it is, where the clock goes.

The boards are about *material*: what the plate and the icon tiles are made of. So 0.6 adds a second,
independent setting, **`dock.finish`**. Any finish works on any style (8 styles x 39 finishes x 8 edges) without
new layout code, which is what keeps magnify, auto-hide, hover previews, per-monitor Docks, search,
drag-reorder and the system area working everywhere: none of that code knows finishes exist.

`classic` is the default and is exactly today's Dock (it keeps the theme pack's icon tiles), so no
config migration is needed: a missing `dock.finish` reads as `classic` (serde default).

## 2. The finishes (curated from nine boards)

Campton sent nine inspiration boards (Modern, Retro & Skeuomorphism, Futuristic & Texture, Tactile
Analog Materials, two Practical Dock Variations sheets, Bevels/Insets/Edges, Material Textures). The
best of them were curated into 39 finishes; near-duplicates were merged (aliases keep the old words
searchable, e.g. "smoky" finds Glass Shelf, "sandblasted" finds Charcoal).

| Family | Finishes |
|---|---|
| Everyday | Classic (default), Matte, Charcoal, Slate, Trench, Soft Bevel, Tint, Lifted, Glare, Gunmetal, Bezel, Sharp, Bare, Navy, Paper, Halo |
| Modern | Soft Clay, Flat, Prism, Hairline, Pods |
| Glass & light | Frost, Daylight, Glass Shelf |
| Retro & skeuomorphic | Beige Box, Brushed, Gel, Machined |
| Futuristic & materials | Neon, Carbon, Anodized, Ribbed, Mesh, Concrete, Linen, Grove (wood), Saddle (stitched leather), Porcelain (gold inlay), Enamel (pin board), Foundry (cast iron, rivets) |

Left out on purpose: shapes that need `clip-path` (angled skirt, 45-degree chamfers), which would clip
tooltips and magnified icons; hex lattices and stone that need bitmap textures to read well.

**Edges** (`dock.edge`) are a small second axis from the Bevels board: Chamfer, Pillow, Trench,
Stepped, Lip, Groove, Razor. They are inset shadows layered over any finish, Classic included.

## 3. Design pipeline

1. **Tokens** (`src/dock/finishes.css`). A finish is a block of CSS custom properties on
   `.dock-finish-<id>`: plate background, border, shadow, radius factor, padding factor, tile
   background/border/shadow/radius, utility-glyph colour, divider, running indicator, and an optional
   `::before` overlay for stitching, rivets, sheen or weave. Every value is a gradient, colour or
   shadow. No images, no animation at rest, no `filter` on the plate.
2. **One renderer for both**. The real Dock (`.dock-pill`, `.dock-item`, split pill, island pills) and
   the picker thumbnail (`DockFinishPreview`, a tiny real-DOM Dock) read the same tokens, so a preview
   cannot drift from the real Dock.
3. **Light and dark**. Each finish has a dark block and a `[data-scheme="light"]` block. Material
   finishes (Brushed, Porcelain, Grove...) keep their material in both schemes and only re-tune
   glyph ink and shadow depth; neutral ones (Flat, Hairline, Frost) flip with the theme.
4. **Accent**. Tint, Halo, Hairline (hover) and Pods (hover) pick up `--lens-accent-ui`, so they
   follow the theme pack and the Windows accent. Material finishes keep their own colours.
5. **App icons are never recoloured** (AGENTS.md section 1). Finishes restyle the tile behind the
   icon and may add a drop shadow; they never apply grayscale or tint filters to app icons.
6. **Metadata** (`src/dock/finishes.ts`): id, label, family, description, plus sample plate and glyph
   colours per scheme, used by the contrast test and by search/AI ("make my Dock look like leather").

## 4. Where they show up

* Settings > Dock: a "Finish" row of live thumbnails grouped by family, under the style picker.
* Customise (0.6 restyle): the Dock row's summary names the finish and opens the same picker.
* Dock flyouts: tooltips, the app menu, window and music previews, notices, the find chip, the AI
  drop menu, the voice Dock's cards and the joined search panel wear the finish, edge and ink, on
  a solid base (`--df-flyout-base`: the finish's sample colour, or the theme surface for glass and
  theme finishes) so text never sits on see-through glass. Bare leaves them as they are. Quick
  Settings opened from the Dock (bottom-right) wears it too. Screenshots:
  `node tools/parity/finishes/flyouts.mjs`.
* Theme packs may name a default finish later; 0.6 keeps packs as they are.

## 5. Agentic workflow

* **Wave 0 (lead)**: setting + Rust default, tokens contract, renderer, preview, picker, parity
  scene (`?dockFinish=`), tests. Classic must be pixel-identical to today's golden.
* **Wave 1 (per family)**: one worker per family writes its token blocks, renders the matrix
  (Floating, Taskbar, Islands, left edge x dark/light x 100%/150%), and self-reviews against the
  rubric: legible glyphs, icons pop, plate reads as the material at 40 px and at 24 px, no hard
  edges clipped by magnify. For this PR the lead ran the waves in sequence for consistency; the
  same split works for parallel agents when finishes are added later.
* **Wave 2 (screenshot review)**: a reviewer looks only at the screenshot sheet (not the code) and
  files fixes.

## 6. Polish and parity passes

* **Parity**: every finish x {magnify classic, auto-hide hidden/shown, hover card, search open,
  left/right/top edge, Split/Islands extra pills, per-monitor Dock} renders without errors; the
  test asserts every finish id has a token block, a light block, a label and a preview.
* **Contrast**: glyph vs plate sample >= 3:1 in both schemes (unit test); focus ring stays the
  theme's.
* **DPI**: tokens are px-free where possible (radius and padding scale with icon size); 100/125/150%
  screenshots.
* **Performance**: gradients and shadows only; overlays are `pointer-events:none` and static; the
  magnify transform stays on the icon, never the textured plate; reduced motion untouched.
* **High contrast / forced colors**: finishes switch off under `forced-colors: active`.

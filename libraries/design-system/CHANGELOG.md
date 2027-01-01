# Changelog

Versions track the `VERSION` file. Consumers: compare your extracted copy's version, then
re-run `node tools/extract.mjs design-system <target>` to catch up.

## 3.16.0 (2027-01-01)

Quieter, smaller text buttons. Every `.btn` changes look, so check your screens after the upgrade.

- **Look:** `.btn` has a quiet fill, a soft edge, light from above and 14 px medium text. The new tokens are `--button-base`, `--button-bg`, `--button-bg-hover`, `--button-edge` and `--button-shadow`. `.btn-secondary` and `.btn-danger` are tints of the same fill, and a danger label takes some of the danger hue (`--danger-text`, new, also `text-danger-text` in Tailwind).
- **Size:** a text button is drawn 36 px tall (`--button-height`) and can still be hit over 44 px. It is 44 px tall on touch screens, as an `.icon-btn`, and inside `.control-row`, `.switcher`, `.row-list`, `.card-grid` and `[data-align]`. Beside a field or an icon button anywhere else, set `--button-height: var(--control-height)` on the row. The hit area reaches 4 px past the drawn edge: keep `--space-2` between stacked buttons, and give a row that scrolls or clips 4 px of block padding.
- **Edge:** the edge of a filled text button is now under 3:1. SC 1.4.11 doesn't ask for more when a readable label identifies the button. `.btn-ghost`, `.icon-btn` and fields keep the 3:1 `--control-border`, and `prefers-contrast: more` brings it back on every quiet fill. A primary button keeps its accent edge, with an icon too.
- **Positioning:** `.btn` is now `position: relative` and uses `::after` for its hit area.
- **`wend` palette:** its own red danger channel, in dark and light. Alerts, badges and toasts follow.
- **Fixes:** a `.btn` built as a link keeps its own label color on hover and focus and is no longer underlined. A focused pressed button shows the whole focus ring, and a pressed primary button has a readable label.

## 3.15.5 (2026-12-31)

A fix in `base/base.css`: the focused `.skip-link` now shows its focus ring on all four sides. The link sits in the top left corner of the window and the ring was drawn outside its box, so the top and left sides fell off screen. The outline and its halo are now drawn inside the box, at the same width and spacing as the base ring. A test keeps the ring's inner edge at 3:1 or more against the link's own fill in every palette.

## 3.15.4 (2026-12-31)

A fix in `base/base.css`: `.skip-link` now takes its height from `--control-height` (44 px), like the buttons and inputs. Before, padding and one line of text gave 41.6 px. The text is centered in the box, and a label that wraps still grows it.

## 3.15.3 (2026-12-28)

A fix in `tokens/palettes/graphite.css`: graphite never set `--secondary-rgb`, so it inherited the warm default and `.btn-secondary` turned brown on a palette with no hue. It now uses `145 145 145` in dark mode and `124 124 124` in light mode, grays with the same luminance as the browns they replace. `--secondary`, `--secondary-soft`, the button edge and `--color-chart-2` follow. The zero-hue test now covers the secondary channel in both modes.

## 3.15.2 (2026-12-28)

American spelling in comments, docs and gallery text (color, gray, center, license), and a few em dashes in the same lines rewritten. No token, class, export or CSS rule changes. In `components/brand-icons.js`, the comment block above each mark now says `License:` instead of `Licence:`, and the test that checks it follows.

Three stale notes corrected:

- **`tokens/colors.css`:** of `gold`, `wend` and `tidsro`, only `gold` inherits the `:root` surfaces.
- **`docs/oled-palettes.md`:** the same mix-up. Only `gold` is accent-only.
- **The 1.5:1 border ratio** in `colors.css`, `kenaz.css` and `hugin.css` is the library's own floor for decorative borders, not WCAG 1.4.11. That criterion asks for 3:1, which `--control-border` carries.

## 3.15.1 (2026-12-23)

A fix in `components/picker.css`: `.picker-row` now uses `--radius-xs` (4 px) instead of `--radius-sm` (6 px). The row sits inside an 8 px `.picker-list` with 4 px padding and a 1 px border. The nested-radius rule in `DESIGN.md` gives 8 − 5 = 3 px, which the rule's `--radius-xs` floor lifts to 4 px. At 6 px the row corners looked rounder than the list around them. A test now computes the expected radius from the list's tokens, and the Shapes paragraph in `DESIGN.md` names picker rows as the exception to "buttons use `--radius-sm`".

## 3.15.0 (2026-12-22)

New palette: `graphite` (`<html data-palette="graphite">`). Neutral zero-hue black and gray: in dark mode every surface, text, border and accent channel has R = G = B, so separation comes from lightness steps alone. Dark values come from the tech inventory mockup (cards on `#131313`, borders `#262626` and `#363636`, accent `#d4d4d4`). Light mode keeps the base light surfaces with a `#525252` accent and white ink on the solid button. A test pins the zero-hue rule and the registration. `DESIGN.md` now lists 10 palettes, so 20 palette contexts.

New token hook: `--link-decoration`. `base/base.css` reads it (fallback `none`, so nothing changes elsewhere) for every link outside `nav` and `footer`, skipping link components (`.btn`, `.skip-link`, anything with a `role`). At (0,0,1) it beats `reset.css`, and a consumer's own unlayered link rule loaded later (or one in a later cascade layer) still wins. Graphite sets it to `underline`, because its accent sits too close to `--text` in lightness for color alone to mark a link (SC 1.4.1).

## 3.14.1 (2026-12-15)

A fix in `base/base.css`: the `.skip-link` transition named `--motion-base` and `--ease-out`, which no token defines. That made the declaration invalid at computed-value time, so it fell back to no transition and the link jumped into view. It now uses `--duration-base` and `--ease-standard`. A test in `tools/design-system.test.mjs` now fails on any `var()` with no fallback that names an undefined token.

## 3.14.0 (2026-12-15)

`DESIGN.md` describes the design system for agents in one file. Its YAML front matter holds the default identity's colors, type roles, radius, spacing and motion. The body holds the surface roles, all 9 palettes in dark and light, the type skins, shadows and the component rules. `tools/design-md.mjs` in workbench generates it from the token CSS and `design-md.source.md`, and a test fails when the committed file is stale. Extract now copies it into consumers as `design-system/DESIGN.md`, and the web scaffolds ship a short project `DESIGN.md` that points at it.

`docs/system-spec.md` is gone. Its prose moved into DESIGN.md and was corrected on the way: cards sit on `--surface-2` in light mode, not `--surface-3`, links use `--accent-strong`, never `--accent`, and the warm amber-gold default identity is described.

`.label` now carries `--weight-label`.

`<small>` and `.text-faint` inside `.toast` and a hovered `.card-hover` or `.panel-hover` now use `--text-muted`. Both sit on `--elevated-bg`, where `--text-faint` measured 4.06:1 in ignite, 4.39:1 in wend and 4.44:1 in daily dark.

Retuned tokens, dark theme only. `--control-border` fell under 3:1 on cards or `--elevated-bg` in seven contexts, and daily's `--accent-strong` fell under 4.5:1 on `--elevated-bg`. Each value moved by the smallest step that clears the ratio:

- **default dark:** `--control-border` `#6e5f48` to `#72634b`.
- **daily dark:** `--control-border` `#6e6354` to `#7a6e5d`. `_oled.css` is one shared block, so daily takes ignite's larger step.
- **daily dark:** `--accent-strong-rgb` `210 100 50` (`#d26432`) to `214 102 51` (`#d66633`).
- **ignite dark:** `--control-border` `#6e6354` to `#7a6e5d`.
- **`:root` dark:** `--control-border` `#516377` to `#56697e`. Gold and classic inherit it.
- **wend dark:** `--control-border` `#536a8e` to `#5c759d`.
- **kenaz dark:** `--control-border` `#516377` to `#56697e`.
- **hugin dark:** `--control-border` `#5a656e` to `#616d76`.

Tidsro and every light theme were already green and are unchanged.

## 3.13.0 (2026-12-01)

`components/tooltip.css` uses CSS anchor positioning where the browser supports it (Chrome 131, Firefox 147, Safari 26.2), behind `@supports`. The gate also requires `position-visibility`, so Safari 26.0 and 26.1 keep the fallback. The tip is `position: fixed` and anchored to its own host (`anchor-scope`), so the browser flips it to the side with room and shifts it inward at a screen edge. It also escapes any `overflow: hidden` ancestor, and it hides when its host scrolls out of view (`position-visibility: anchors-visible`). The fallback rules are unchanged, so older browsers place tips as before. No markup change: keep `tip-above`, `tip-start` and `tip-end`. With anchor positioning `tip-above` only sets the preferred side, and the edge classes no longer pull the bubble off center when it fits. The hover gap is now padding on both block sides, so the bubble stays reachable after a flip (WCAG 1.4.13).

Behavior changes to check:

- **Transformed ancestors:** an ancestor with `transform`, `translate`, `scale`, `rotate`, `perspective`, `filter`, `backdrop-filter`, `contain: layout` or `paint`, or `will-change` on one of those becomes the tip's frame, and the tip is kept inside it. In a dialog that means the tip flips within the dialog instead of the viewport. `container-type` does not: a host in a tall `.row-list` still flips against the viewport (measured).
- **Hosts carry no transform:** on the host itself, any of those properties, in any state, puts the tip on the control. A `.btn` that is also a `tip-host` therefore no longer scales down while pressed in these browsers.
- **Hover strip:** the far-side padding leaves an 8 px transparent strip past the bubble that still counts as the host while the tip shows. A `deferred:` note in the CSS names the fix (anchored container queries, Chrome only today).

`libraries/layout-audit/selftest/gallery-tooltip.mjs` checks placement in a real browser (manual, like `gallery-footer.mjs`). In Chromium at 320, 375, 768, 1024, 1280, 1600 and 1920 px every footer tip sits centered above its control with an 8 px gap, inside the viewport. Hosts pinned to the four screen corners flip to the side with room and stay inside. A pressed `.btn` host keeps its tip off the control. A host in an `overflow: hidden` box shows its tip outside it, a host in a tall `.row-list` flips against the viewport, and a focused host scrolled out of an `overflow: auto` panel hides its tip. `tools/design-system.test.mjs` pins the declarations.

All 26 headings in this file now read `## X.Y.Z (date)` instead of using an em dash.

## 3.12.1 (2026-11-18)

A layout fix in `components/tabs.css`: `.tab-list` now wraps (`flex-wrap: wrap`). A strip too wide for the viewport becomes two rows instead of pushing the page sideways; measured in the gallery, the three-tab specimen at 320 px and 200 % text went from 288 px of overflow to none. The known-gap line in `docs/component-rules.md` § Tabs is replaced by the rule. Pinned in `tools/design-system-layout.test.mjs`.

## 3.12.0 (2026-11-18)

Rules and hygiene. No visual change in a left-to-right page.

- **`docs/component-rules.md`:** every component now has the same block: Do, Don't, WCAG criteria, states to check and the contrast ratio it needs. Tabs got their own section. A static test fails when a section is missing a line.
- **New `tools/check-tokens.mjs`** (`npm run tokens`, and a test in the CI suite): flags raw colors, physical properties and `:focus` without `:focus-visible` in components, compositions and primitives. `/* token-check: allow <reason> */` exempts one line.
- **Logical properties:** `nav.css`, `skeleton.css`, `table.css` and `tabs.css` swap `border-bottom`, `margin-top` and `text-align: left` for `border-block-end`, `margin-block-start` and `text-align: start`. The toast's darker shadow stays raw on purpose (allow comment); it has no light-theme value yet.

## 3.11.1 (2026-11-09)

A fix in `theme/theme-toggle.js`: when storage refuses the write and an older valid key is still stored (a quota error), the pill now presses the session choice the page shows, not the stale key. Pinned in `tools/design-system-dom.test.mjs`. Gallery only, not extracted: the sidebar shell is gated on `@container (min-width: 48rem)` on `body` instead of a 768 px media query, so 200 % text stacks it instead of overflowing the page.

## 3.11.0 (2026-11-09)

The site footer pattern (`docs/specs/2026-10-17-site-footer.md`). Additive. One behavior change to check: `theme-toggle.js` now writes `aria-pressed` on every `button[data-theme-set][aria-pressed]`, so a consumer with its own pressed logic on such buttons has two writers and should drop its own.

- **New `compositions/site-footer.css`:** lead, labelled text links, two-line note, a `.control-row` bar of brand marks and the theme pill. A stack below 1024 px, a wrapping row from 1024 px (groups spread on one line when they fit, wrap whole when they do not). The note is each project's own true statement.
- **New `components/theme-pill.css`:** light, system, dark as three 44 px round icon buttons in one pill; pressed state from `aria-pressed`, `Highlight` fill in forced colors.
- **New `components/tooltip.css` + `tooltip.js`:** hover and focus tooltips on pointer devices only, `tip-above`, `tip-start`, `tip-end`; Escape hides them per `[data-tips]` container until the pointer or focus returns (WCAG 1.4.13).
- **New `components/brand-icons.js`:** `brandIcon(name)`, filled marks with their provenance; ships `github` (Octicons, MIT).
- **`theme/theme-toggle.js` v3:** marks `aria-pressed` on opt-in buttons (load, click, `storage`, `prefers-color-scheme`); writes the group and button name into every `[data-theme-status]` after every click on such a button, the pressed one included. No strings in the script; guarded against a double install. The gallery's `app.js` dropped its own loop.
- **`icons.js`:** `monitor`. Fifteen icons.
- **Rules:** `docs/component-rules.md` § Icons or text (an icon where the meaning is universal, short text where it is not; a safety, legal or trust link is always text), and the brand-mark exception under § Icons.
- Static tests pin every file; `tools/design-system-dom.test.mjs` runs the two scripts in jsdom.

## 3.10.0 (2026-11-04)

Layout by construction (loadout spec `2026-10-15-layout-by-construction-design.md`). Additive classes, but the collapse fixes move existing layouts, so syncing a project to 3.10.0 is an adoption.

- **New `--control-height` token** (`2.75rem`). `.btn`, `.icon-btn`, `.input`/`.select`, `.tab` and `.picker-row` take it as `min-block-size` instead of a literal `min-height`, so a control grows with zoomed text but never drops under 44 px. `.textarea` `min-height` became `min-block-size` and `.icon-btn` `width` became `inline-size` (no change in behavior).
- **New primitives:** `.control-row`, `.switcher`, `.row-list` (subgrid plus a container query), `.card-grid` with subgrid `.card` slots. Each class is a contract that `libraries/layout-audit` checks.
- **Collapse fixes:** `.grid-2`, `.grid-3`, `.grid-auto`, `.split` and `.sidebar-layout` drop their `max-width` media queries for intrinsic sizing; `.dashboard-grid` and `.kpi-row` minimums can no longer overflow. Change a grid's gap with `--grid-gap`, never with `gap`: the column cap reads `--grid-gap`, so a plain `gap` override drops a column. Collapse points move:

  | Primitive | Now collapses at about | Was |
  |---|---|---|
  | `.grid-2` | 600 px | 768 px |
  | `.grid-3` | 3 to 2 columns at 720 px, 2 to 1 at 472 px | 768 px |
  | `.split` | 736 px | 896 px |
  | `.sidebar-layout` | 720 px | 992 px |

- **Text:** headings `text-wrap: balance` and break long words; body text `text-wrap: pretty`; body text (`p`, `li`, `dd`, `blockquote`, `figcaption`) also gets `overflow-wrap: break-word`, so a long URL or path cannot make a page scroll sideways; every fluid `clamp()` has a rem term (WCAG 1.4.4).
- **Labels:** `dt` and `[data-align="label"]` use `--text` at the new `--weight-label` (600); `dd` is muted, and `blockquote` and `figcaption` join `p`, `li` and `dd` in the muted text color.
- Static tests in `tools/design-system-layout.test.mjs` pin the token, the primitives, no `max-width`, no `order` or reverse, no bare rem `minmax()` and rem terms in `clamp()`.

## 3.9.1 (2026-10-08)

- **Every `@import url("x.css")` in the shipped CSS is now `@import "x.css"`.** Browsers treat
  the two the same. Tailwind v4's bundler does not: it inlines the quoted form and leaves the
  `url()` form where it stands, which puts an `@import` after other rules, so the browser drops
  it and the whole design system silently fails to load behind the bridge. Found wiring the
  React scaffold (phase 2 of the shadcn spec). A DS test now fails on any `url()` import in
  `tokens/`, `base/`, `primitives/`, `components/`, `compositions/`, `utilities/` or `theme/`.

## 3.9.0 (2026-10-08)

The Tailwind bridge from the shadcn spec (`docs/specs/2026-10-08-shadcn-web-react-ts.md`).
Additive; nothing existing changes.

- **New `tokens/tailwind.css`**: one `@theme inline` block that maps Tailwind's `--color-*`
  names onto DS tokens (`--color-background: var(--page-bg)`, `--color-primary:
  var(--accent-solid)`, `--color-input: var(--control-border)`, the semantic and chart
  colors, the sidebar set), plus `--font-heading` and `--shadow-ring` (the DS focus ring as
  a Tailwind shadow). It resets Tailwind's default palette first, so a stray `bg-red-500`
  renders nothing, and declares the `dark` variant on `html[data-theme="dark"]`. shadcn's bare
  names (`--background`, `--primary`, `--radius`) are never defined: they collide with DS
  names. Radius, font families, text sizes and small shadows are not mapped on purpose;
  the DS declares the same names in a later cascade layer and wins.
- `tokens/index.css` does **not** import it. The React scaffold's CSS entry imports it
  unlayered after `tailwindcss/theme.css`; web-vite receives it through extract and ignores
  it. Browsers ignore `@theme`, so the file is inert without Tailwind.
- A test checks that every `var()` in the bridge exists in `tokens/`, that `index.css` leaves
  it out, and that the dark variant targets `data-theme`.

## 3.8.0 (2026-10-01)

Preference pickers and the theme model from the locale standard
(`docs/specs/2026-10-01-locale-standard.md`). Additive, with one deprecation.

- **New `components/picker.css` + `components/picker.js`**: a `<details class="picker"
  data-picker="lang|theme|currency">` disclosure with the `.icon-btn` on its `<summary>`,
  a content-sized `.picker-list` under the trigger anchored to its right edge (the script
  shifts it right when it would run off the left of a 320px viewport), and `.picker-row`
  rows (44px floor, full-width hit area, long names wrap). The active row carries
  `aria-current` and the check icon; forced-colors paints it `Highlight`. The list caps with
  `max-block-size` and scrolls, so 200% text size never clips. The script is one set of
  delegated listeners on `document`, like `theme-toggle.js`: opening focuses the active row,
  arrows wrap, Home and End jump, Escape closes and refocuses the trigger, a pointer-down
  outside or focus leaving closes, choosing a row closes, one picker open at a time. Rows
  may be `<button>` or `<a>`. `.picker-flag` and `.picker-code` build a currency row.
- **New `theme/preferences.js`** (ES module): `readPreference(key, valid)` returns the stored
  value only when valid and removes anything else on first read; `writePreference(key, value)`
  stores, or removes the key for `""`/`null` (the System row); `systemTheme()`,
  `applyTheme()`, `watchSystemTheme()`, `watchStorage()` and `initTheme()` keep the theme
  following `prefers-color-scheme` and other tabs while no key is stored. Every helper
  catches storage errors (Safari private mode) and behaves as System.
- **`theme/theme-toggle.js` v2**: `[data-theme-set="light|dark|system"]` is the standard.
  `system` removes the key and follows the OS. `[data-theme-toggle]` still cycles light and
  dark for consumers that have not migrated: deprecated, removed in 4.0.0, logs nothing.
- **`theme/theme-init-snippet.html` v2**: stored key `?? prefers-color-scheme`, no stored
  dark default; an invalid stored value is removed on first read. The snippet now carries
  `<meta name="color-scheme" content="dark light">`.
- **`icons.js` gains `globe`** (the language trigger). Fourteen icons.
- **New `assets/flags/`**: `no se dk eu us gb pl ua`.svg for the default currency set,
  copied from circle-flags (HatScripts, MIT, licence confirmed 2026-10-01) with its notice in
  `assets/flags/LICENSE`. Rendered as `<img alt="">`, never inline. A test fails if any
  flag carries `<script`, `<foreignObject`, `href="http` or an `on*=` attribute.
- Gallery: a **Pickers** panel with all three pickers in a demo header; its theme rows
  drive the gallery's own theme.

## 3.7.1 (2026-09-25)

Fields now match the 44px button height. Fix: one rule in `components/input.css`.

- **`.input` and `.select` drop their block padding.** `0.75rem` above and below the
  25.6px line box overshot `min-height: 2.75rem`, so a text input rendered 51.6px, a date
  input 53.6px and a select 47px beside a 44px `.btn`. `min-height` alone now sizes a
  single-line field; inline padding is unchanged. Measured in the sandbox: input, date
  input, select, `.btn` and `.icon-btn` all 44px on one bottom edge, and all 88px at 200%
  text size (the floor grows, nothing clips).
- **`.textarea` keeps `padding-block: 0.75rem`**, now set on its own rule.
- Consumers that pinned `block-size: 2.75rem` on fields to work around this (Hugin) can
  drop the override after syncing.

## 3.7.0 (2026-09-23)

Pressed state for toggle buttons. Additive: one rule in `components/button.css`.

- **`.btn[aria-pressed="true"]`**: accent wash (`--accent-soft`), accent border and a 1px
  inset accent ring, so the on state differs by edge weight as well as hue (SC 1.4.1).
  Forced-colors mode paints it `Highlight`/`HighlightText`. Before this, both scaffolds'
  language switchers marked the active language only in the accessibility tree.
- Gallery: the **Buttons** panel gains a toggle-group specimen.

## 3.6.0 (2026-09-21)

File-picker pattern, promoted from Spindle. Additive: two classes in `components/input.css`,
nothing existing changes.

- **`.file-input-hidden` + `.file-input-label`**: the native "Choose File" control cannot
  be styled, so the real `<input type="file">` goes off screen (`clip-path: inset(50%)`,
  still in the tab order, still labelled) and a `<label class="btn file-input-label" for=…>`
  is the visible control. `display: none` / `visibility: hidden` would drop the input from
  the tab order, which is why neither is used. The focus ring moves to the label
  (`:focus-visible + .file-input-label`, same ring as `base.css`, forced-colors aware) and a
  disabled input dims its label like any other disabled control.
- Gallery: the **Inputs** panel gains a file-picker specimen that echoes the chosen name.
- Tests pin the off-screen technique, the moved focus ring and the README/CHANGELOG entry.

## 3.5.0 (2026-09-18)

Icon set: the system's first icon layer, promoted from Spindle where it replaced emoji.
Additive; the only visible change on existing surfaces is a `gap` inside `.btn`
(a no-op for single-child buttons).

- **New `components/icons.js`**: `icon(name, { size, strokeWidth })` returns an inline
  SVG string: 24-unit grid, `stroke: currentColor` so it follows the control's color and
  the theme, `aria-hidden` + `focusable="false"` (decorative: the control carries the
  name). Default box 20px; stroke thins from 1.75 to 1.25 at ≥40px so a 48px empty-state
  icon does not read as a heavier version of a 20px one. Unknown name returns `""`.
  Thirteen icons: `disc`, `plus`, `close`, `check`, `search`, `pin`, `calendar`, `star`,
  `lock`, `image`, `moon`, `sun`, `menu`. `ICON_NAMES` exports the list. ES module:
  import it from a view. No sprite, no request, nothing for a CSP `img-src`.
- **New `components/icon.css`**: `.icon { display: block; flex-shrink: 0 }` so the SVG
  centers inside an inline-flex control instead of sitting on the text baseline.
- **`.btn` gains `gap: var(--space-2)`**: a flex box drops the whitespace between an
  icon and its label, so they touched without it.
- Gallery: new **Icons** panel (the set, the size ramp, in-button usage).
- Tests pin the decorative attributes, currentColor, the stroke ramp and the bundling.

## 3.4.0 (2026-08-31)

Light-mode redesign: crisp near-neutral ground. Visible change on every light-mode
surface in every palette (they all share the one light block). Re-extract.

- **Near-neutral grey ramp replaces the blue-tinted one.** The old ramp's tint
  (`--surface-5` was `#e2e8ee`, blue spread 12) bends pink under a warm display shift
  (Night Light, QD-OLED ambient cast). This was the reported "light mode looks pink on
  every palette". New surfaces hold a blue spread ≤8 (`#f7f8f9` page → `#dee2e6`), pinned by
  a direction test (R ≤ G ≤ B, spread ≤ 8) like hugin's cool-cast test.
- **Crisper text and borders.** `--text` `#12161b` (18.2:1), `--text-muted` `#4e565f`
  (7.45:1, was 6.46), `--text-faint` `#697079` (5.01:1). The old `#6f7b87` measured
  4.32:1 on the white field, under AA. A new test pins the 4.5 floor. Borders darken
  a step for edge definition; `--control-border` is `#82888f` (3.37:1 page, 3.58:1
  field). That is more headroom than 3.2.0's 3.16.
- **Neutral-first accent washes.** The dark wash formula (accent at 14% alpha) reads
  salmon over white for every warm accent. The old light washes carried an R-B excess
  of 19–25 on ember/amber/rust palettes. Light `--accent-soft`/`--accent-ghost` now mix
  a small accent share into the grey ramp (8% into `--surface-4`, 5% into `--surface-3`),
  opaque, so active/hover fills read as warm-neutral grey with a whisper of brand. A
  test caps the wash R-B excess at 10 for every palette's light scope.
- **Light-tuned shadows.** `shadows.css` shipped only the dark set (16–24% black,
  24–40px blurs). On white they read as grey smears. A light block under the same selector pair
  carries lighter ink and tighter blurs; `--shadow-focus` stays derived.
- Light accents untouched (pinned by the classic freeze test); dark mode untouched.

## 3.3.0 (2026-08-31)

Hugin palette v3 "ember on slate": a redesign of the hugin ground. Visible change on
every surface under `data-palette="hugin"`. Re-extract.

- **Cool-slate ramp replaces the warm v2 ramp.** v2 put surfaces, borders and the ember
  accent in one warm hue family and everything blended. Every grey is re-found at its
  exact v2 contrast ratio (±0.001) on a cool cast (R ≤ G ≤ B), so nothing got lighter
  or darker. Only the cast flipped. Ember `214 106 48` is now the sole warm element
  and is pinned by test; ivory `--text` stays; `--text-muted`/`--text-faint`
  desaturate to near-neutral. `--control-border` is `#5a656e` (3.34:1 page, 3.17:1
  field); `--border` `#2f3439` holds 1.51:1 on `--surface-2`. A new test asserts the
  cool-cast direction so a retune can't silently warm the ground back up.
- **Brand typography weights folded in** (previously local overrides in hugin-web):
  `--weight-display: 700` (Space Grotesk ships 700 only; root's 600 faux-bolded) and
  `th/strong/b` pinned to `font-weight: 600` (Figtree ships 400/500/600; the browser
  default 700 rendered synthesized).
- Light-mode ember values and all component wiring unchanged.

## 3.2.0 (2026-08-28)

Accessibility fix ([#16](https://github.com/malinfossum/workbench/issues/16)): control
boundaries now clear WCAG 2.2 SC 1.4.11's 3:1. Visible change on every input and
bordered button in every theme. Re-extract.

- **New token `--control-border`**: the edge that identifies an interactive control.
  `--border` measured 1.22–1.50:1 against the page in every theme and palette, and no
  decorative border token cleared 3:1, so this is a new token per theme/palette
  (hue-matched to each ground), not a token swap. Every value clears 3:1 against both
  `--page-bg` and the field fill `--surface-2`, with headroom (3.15:1+). `tidsro`
  aliases its existing `--border-strong`, which was already tuned as its control
  affordance (4.17:1). Light mode carries one shared value, since palettes keep the
  base light surfaces.
- **`.input` / `.textarea` / `.select` and the bordered `.btn` variants point at it.**
  The base `.btn` (and so `.btn-ghost`) uses it directly; `.btn-secondary` /
  `.btn-danger` keep their hue by mixing 28% of their tint over it, which keeps the
  floor. Hovers strengthen toward the text ink via `color-mix`. `--border-strong` now
  sits *below* the resting boundary, so pointing hover at it would dim the edge.
- **Decorative edges do not move**: `.card`, `.alert`, `.table`, `.toast`, `.modal`
  keep `--border`/`--border-soft`, per the issue's scope. SC 1.4.11 doesn't apply to
  them, and a test now pins that they never adopt the control token.
- **Tests**: new contrast loop asserts the 3:1 floor for the token *and* the composed
  secondary/danger borders across every theme × palette (tidsro and the `_oled.css`
  foundation joined the loop while it was being built). Floors, not equalities: a
  palette may raise its value; only a drop fails.
- **`--border` / `--border-strong` values are untouched.** The fix takes the same route as
  the 42px control floor in 2.0.2: fixed here, synced out, no consumer-local overrides.

## 3.1.0 (2026-08-25)

Kenaz's palette is replaced. No change to the default identity, any other palette,
tokens, or components. Re-extract only if you consume `kenaz`.

- **`kenaz` is now the Lantern brand identity**: cool blue-grey accent (`124 154 179`)
  over the true-black / cool near-black surface ramp, Sora display over Figtree body
  (both inherited from `:root`: the palette sets no `--font-display`). It replaces the
  torchlight-amber ramp shipped in 2.1.0. The Kenaz app's brand pack was designed in
  these colors, and the palette existed to serve that app; the amber version was the
  one that didn't match. It also removes a real collision: amber Kenaz differed from
  3.0.0's default only in the accent (`217 154 78` vs `222 166 72`), which is not a
  visible difference.
- **These are the same values `classic` carries**, on purpose. `classic` is a frozen
  compatibility pin that must keep tracking the plain `:root` blocks; `kenaz` is a
  living brand that may diverge. Both files say so, and both are covered by tests.
- **The default identity is untouched.** It is still the warm amber-gold ramp with the
  `222 166 72` accent, byte-for-byte. Its comments no longer describe it as "a
  Kenaz/Gold blend", since Kenaz no longer looks like that; the values it was blended
  from in 3.0.0 are recorded as history instead. Prose only, no behavior change.
- MINOR, not MAJOR: the "no palette chosen" state renders exactly what it did in
  3.0.0, so no unpinned consumer changes. Consumers that opted into `data-palette="kenaz"`
  do get a full visual replacement. Today that is the Kenaz app, deliberately.

## 3.0.0 (2026-08-24)

Identity pivot. Visual break for anyone on the default look. Re-extract rather than
cherry-pick.

- **Default identity is a Kenaz/Gold blend.** The "no palette chosen" state (no
  `data-palette` attribute, or `data-palette="default"`, which the init snippet writes
  when nothing is saved) now renders Kenaz's warm near-black ground, warm ivory text
  and warm borders, with an amber-gold accent at the arithmetic midpoint of Kenaz's
  torchlight amber and Gold's brass-gold (`222 166 72`), and Sora display type
  (inherited from `:root` with no typography override). In 2.1.0 (the last release) this
  state rendered the true-black / cool-blue-grey / Sora identity carried in `colors.css`'s
  plain `:root` blocks.
- **Those 2.1.0 values are not gone.** The plain `:root` blocks in `colors.css` and
  `typography.css` still declare them, unedited. `gold`, `wend`, `tidsro` and `kenaz`
  never carried their own surfaces or `--font-display`, so they've always derived those
  from `:root` directly; leaving it untouched and layering the blend on as a
  higher-priority-but-mutually-exclusive `[data-palette="default"], html:not([data-palette])`
  block means those four palettes keep resolving exactly the colors and type they did
  before.
- **New palette: `classic`** (`data-palette="classic"`). It preserves the pre-3.0.0
  default identity as an opt-in: true-black surfaces, cool blue-grey accent, Sora
  display over Figtree body, every value copied byte-for-byte from the (unedited)
  plain `:root` blocks. For any unpinned consumer that wants to keep the 2.1.0 look
  on their next sync instead of adopting the new default.
- **New palette: `hugin`** (`data-palette="hugin"`). Hardened ember for the Hugin
  app: deeper ground, wider surface steps, brighter muted text and stronger borders
  than the shared OLED foundation (`daily`/`ignite`), plus a hotter ember accent.
  Declares its own `--text`/`--border` ramp rather than sharing `_oled.css`'s.
  It isn't in that file's selector list. Separation over cozy: less blending between
  background and text, per spec item 1 ("current look is too soft/cozy"). `--border`
  sits at `#3b3227` rather than the round `#3a3126` to clear the 1.5:1 WCAG 1.4.11
  non-text floor kenaz.css documents (1.48:1 on `--surface-2` otherwise).
- **Daily is unaffected.** It is still a standalone opt-in palette (`data-palette="daily"`),
  same as `ignite`.
- MAJOR bump because this changes what unpinned consumers render, the same reasoning
  2.0.0 used for its own identity change.

## 2.1.0 (2026-08-18)

Two new opt-in brand palettes. No changes to tokens, components, or the default identity.
Re-extract to pick them up.

- **Kenaz palette** (`data-palette="kenaz"`): the low-energy sibling to Ignite, with warm
  near-black surfaces over a true-black OLED page and a torchlight amber accent. Border sits at
  `#322b22` to hold non-text contrast parity with the default palette (WCAG 1.4.11).
- **Tidsro palette** (`data-palette="tidsro"`): the Tidsro WPF app's palette ported to web
  tokens. Neutral (hue-free) near-black surfaces start at `#0a0a0a` so drop shadows still
  read. The brass-gold accent is the only saturated color, and `--surface-0` is reserved true
  black for non-casting overlays.
- Housekeeping: these palettes first landed on `main` without a version bump, which left the
  scaffold bundles stamped 2.0.2 while canonical content moved. The extract tool then
  (correctly) refused to sync, reading the same-version diff as local edits. This release
  stamps them properly; the rule stands that any canonical content change bumps `VERSION`.

## 2.0.2 (2026-08-13)

Accessibility patch with no new tokens or components. Re-extract to pick up the fix.

- **Controls return to a 44px floor.** `.btn`, `.input`/`.textarea`/`.select` and `.tab` go back
  to `min-height: 2.75rem` from the `2.625rem` (42px) that 2.0.0's shape pass introduced as
  "42px controls". WCAG 2.5.8 (AA) only requires 24×24, so 42px was never a conformance failure.
  But 44×44 is the house standard, taken from 2.5.5 Enhanced, and it is the number consumers
  write their own a11y checks against. Found when Wend synced 1.2.0 → 2.0.1 and its 44px rule
  met a 42px bundle with nothing in between to object.
- **Two tests now hold the floor**, because the 2.0.0 change was deliberate and documented and
  still wrong for consumers. The guard has to be a test rather than a habit. One asserts the
  shortest `min-height` on each of the three control components; the other asserts no file in
  the bundle sets a root `font-size`, since that would rescale every rem-based floor without
  touching a single `min-height` value.
- **Not changed:** `.nav-link` stays at `2.5rem` (40px). It predates the shape pass rather than
  coming from it, so it is its own decision rather than part of this fix. Flagged, not folded in.

## 2.0.1 (2026-08-11)

Correctness patch with no new tokens or components. Re-extract to pick up the fixes.

- **`[hidden]` now always hides** (#6): one `!important` guard in `base/reset.css`. An
  author `display` beats the UA `[hidden]` rule, so button, badge, input, nav and toast
  rendered visible and keyboard-focusable while hidden. The local `.tab-panel[hidden]`
  patch in tabs is removed. The root rule covers it.
- **Daily palette body is Figtree** (#9): the stack named Inter, which is not bundled, and
  silently fell back to system-ui. A test now asserts every palette's lead typeface has a
  bundled `@font-face`.
- **Light-theme solid button gains contrast headroom** (#10): the fill steps down to the
  strong accent (4.59:1 → 5.62:1) and hover mixes 16% toward black (7.25:1). Both stay
  derived, so palette light modes resolve to their own ramp; ignite light rises to 6.17:1.
  Default identity is now test-held at ≥5.0:1, above the general 4.5 floor.
- Extract tooling (repo-side, #7 #8): `--check` detects within-version content drift, and
  the `VERSION` file is copied into consumers, so this file's "compare your version"
  instruction works from the vendored tree alone.

## 2.0.0 (2026-07-14)

The identity release. Visual break from 1.x. Re-extract rather than cherry-pick.

- **Type identity:** Sora 600 display + Figtree body, self-hosted OFL woff2 (latin incl.
  æøå). Replaces Inter and kills the Inter→Segoe silent-fallback bug.
- **Crisp shape scale:** 6px buttons/inputs, 8px cards, 4px badges, 12px modals,
  42px controls.
- **Solid primary button** via new `--accent-solid`, `--accent-solid-strong`, and
  `--on-accent` tokens; WCAG ≥4.5:1 contrast is script-tested across all themes+palettes.
- **Type skins** via new `data-typeskin` attribute (composes with `data-palette`):
  `fraunces`, `instrument`, `nordic` (Schibsted Grotesk + Atkinson Hyperlegible Next).
  Serif skins return h3/h4 to the body sans.
- Mid-tone palette accents (e.g. daily's ember) override the button fill only; accent
  identity is untouched.

## 1.3.0 (2026-06-23)

- OLED palettes: `daily`, `ignite`.

## 1.2.0 (2026-06-18)

- Brand palette layer: `gold`, `wend`. Display font slot introduced.

## 1.1.0 (2026-06-10)

- MVC gallery and sandbox.
- Channel-token cascade.
- New components: toast, tabs, skeleton.

## 1.0.0 (2026-04-27)

- Initial release: tokens, primitives, components, compositions, utilities, theme.

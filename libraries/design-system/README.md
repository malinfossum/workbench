# Design System

Reusable UI foundation. Tokens, primitives, components, compositions, utilities, theme. Dark-mode-first, mobile-first, semantic.

Current version: see `VERSION`.

## Local preview

Serve the folder over HTTP. Opening the files directly via `file://` (double-click) won't load the linked CSS/JS, so the page renders blank. From this folder:

```powershell
python -m http.server 8099
```

Then open <http://localhost:8099/gallery/>, or `/sandbox/` for the scratch page.

## Principles

- Warm near-black dark mode (the house amber-gold, the default identity) with a restrained accent;
  the page itself is true black (`--surface-0` and `--surface-1`, which `--page-bg` uses), and raised
  surfaces start at the warm near-black `--surface-2`
- Semantic tokens over hard-coded values
- Primitives before page-specific layout
- Subtle motion only when it improves clarity
- Accessible defaults from the start (focus rings, reduced-motion, forced-colors, skip link)
- Reusable structure for both small and growing projects

## DESIGN.md

`DESIGN.md` describes this design system for agents: every token value, the roles and the rules, in Google's DESIGN.md format. Workbench's `tools/design-md.mjs` writes it from the token CSS and `design-md.source.md`. Edit the source, run `npm run design-md`, and never edit DESIGN.md by hand. Extract copies it into every consumer.

## Structure

- `tokens/`: colors, spacing, typography, radius, shadows, motion, layers (the values), plus `palettes/` (opt-in brand palettes) and `tailwind.css` (the Tailwind bridge, not part of `index.css`)
- `base/`: `reset.css` and `base.css` (HTML defaults, focus rings, reduced motion, forced colors, skip link)
- `primitives/`: layout helpers (`stack`, `cluster`, `grid`, `sidebar`, `split`, `center`, `container`) and the layout-contract primitives (`control-row`, `switcher`, `row-list`, `card-grid`)
- `components/`: `button`, `card`, `input`, `nav`, `modal`, `alert`, `badge`, `progress`, `stat`, `table`, `toast`, `tabs`, `skeleton`, `icon`, `picker`, `theme-pill`, `tooltip` (CSS) + `icons.js` (the SVG set) + `brand-icons.js` (filled brand marks) + `picker.js` and `tooltip.js` (behavior)
- `compositions/`: page patterns (`app-shell`, `dashboard`, `settings`, `hero`, `empty-state`, `site-footer`)
- `utilities/`: single-purpose helpers
- `theme/`: `theme-toggle.js`, `palette-switch.js`, `preferences.js` (stored preferences and the theme model) and `theme-init-snippet.html` (inline `<head>` snippet)
- `assets/fonts/`: self-hosted fonts (Sora, Figtree, Fraunces, Instrument Serif, Schibsted Grotesk, Atkinson Hyperlegible Next, Space Grotesk, Bricolage Grotesque, Hanken Grotesk)
- `assets/flags/`: circle flags for the default currency set (NO, SE, DK, EU, US, GB, PL, UA), from circle-flags (MIT, notice in `assets/flags/LICENSE`)
- `gallery/`: panel-swap MVC reference (browse every component live)
- `sandbox/`: scratch page for quick experiments
- `docs/`: system spec and usage notes

## Icons

`components/icons.js` is an ES module: `icon(name, { size = 20, strokeWidth })` returns an
inline SVG string on a 24-unit grid with `stroke: currentColor`, so an icon takes the color
of the control it sits in and follows the theme. Every icon is decorative (`aria-hidden`,
`focusable="false"`). The control carries the name: visible text beside the icon, or an
`aria-label` on an icon-only `.btn.icon-btn`. Stroke thins from 1.75 to 1.25 at 40px and up,
so a 48px empty-state icon keeps the weight of a 20px one. `ICON_NAMES` lists the set.

```js
import { icon } from "./design-system/components/icons.js";

`<button class="btn btn-primary" type="button">${icon("plus")} Add</button>`;
`<button class="btn icon-btn" type="button" aria-label="Close">${icon("close")}</button>`;
```

## Brand marks

`components/brand-icons.js` is the one place a filled icon is allowed: `brandIcon(name, { size = 20 })`
returns a brand's own mark, unaltered, colored through `currentColor`, decorative like every icon.
It ships `github` only; a project that needs another mark adds it here with the same comment block
(source, license, logo guidelines, checked date). An unknown name returns `""`. `BRAND_NAMES` lists the set.

## Icons or text

An icon where the meaning is universal, short text where it is not. A safety, legal or trust link
is always text. Every icon-only control has a hidden name (`.sr-only`) in every language the app
ships and a tooltip with the same name for mouse users. The rule and its examples:
`docs/component-rules.md` § Icons or text.

## Tooltip

Inside any control that carries `tip-host`: `<span class="tip" aria-hidden="true"><span class="tip-bubble">Name</span></span>`.
Below by default; `tip-above` for controls near the bottom of the screen. In browsers with anchor
positioning (Chrome 131, Firefox 147, Safari 26.2) the tip is placed against the viewport: it flips to
the other side when there is no room and shifts inward at a screen edge, so `tip-above` only sets the
preferred side. Older browsers keep the fallback, where `tip-start` and `tip-end` align the bubble to
the control's edge for the first and last control at a page edge. Keep both classes in the markup.
A host never carries a transform, `translate`, `scale`, `filter` or `contain`, in any state: that
puts its tip on the control. The same on an ancestor keeps the tip inside that ancestor (a dialog).
Known issue with anchor positioning: an 8 px transparent strip past the bubble still counts as the
host while the tip shows, so a click on it activates the host (`deferred:` note in
`components/tooltip.css`).
Tips show on `:focus-visible` on every device and on hover only on pointer devices (`(hover: hover)
and (pointer: fine)`), at once and with no motion. Wrap the controls in a `[data-tips]` container and load
`components/tooltip.js` (a classic script): Escape hides the container's tips until the pointer or
focus returns to a host (WCAG 1.4.13).

## Theme pill

`<div class="theme-pill" role="group" aria-label="Theme">` with three `button.theme-pill-btn.tip-host`
in the order light, system, dark, each `data-theme-set` plus `aria-pressed="false"`, an icon (`sun`,
`monitor`, `moon`), a `.sr-only` name and a tip. `theme-toggle.js` marks the pressed one. A screen
uses the pill or the 3.8.0 picker, never both. The Footer panel in the gallery shows the markup.

## Site footer

`compositions/site-footer.css`: a lead that must be read, text links under a small label, a two-line
note and a bar with brand marks and the theme pill. A stack below 1024 px. From 1024 px one wrapping row: the groups spread apart on one line when they fit and wrap whole, never mid-group, when they do not.
The same reading order at every width. The bar is a `.control-row`, so layout-audit checks it; the
label carries `data-align="label"`. The full markup and the rules for the note and the status element
sit in the comment at the top of the file. The note is each project's own true statement: "No analytics.
No cookies." is the gallery's own sample and holds for the gallery; a project writes what holds for it.

Browser check: the layout-audit job in CI runs the library's own fixtures, not the gallery, so the
footer's check over the shared matrix runs by hand before a tag:
`node selftest/serve.mjs` and `node selftest/gallery-footer.mjs` from `libraries/layout-audit`, with
the counts pasted into the PR. The audit skips the visually hidden label from 1024 px (a 1 px box), so
the label contract is proven below 1024 px and pinned by a static test above it.

## File picker

The native file control's "Choose File" button cannot be styled. `.file-input-hidden` moves
the real `<input type="file">` off screen without taking it out of the tab order, and a
`<label class="btn file-input-label">` pointed at it by `for` becomes the visible control.
Clicking the label opens the picker, Tab lands on the input and the focus ring shows on
the label, and a screen reader still announces the field by its label. Because the native
filename text is gone with the control, reflect the choice yourself: write the name into
the field's `.help`, or show a preview.

```html
<div class="field">
  <span class="label" id="cover-label">Cover image</span>
  <input class="file-input-hidden" id="cover" type="file" accept="image/*" aria-labelledby="cover-label" aria-describedby="cover-help" />
  <label class="btn file-input-label" for="cover">Choose image</label>
  <span class="help" id="cover-help">JPEG, PNG or WebP.</span>
</div>
```

## Toggle buttons

A `.btn` with `aria-pressed="true"` gets the on look: an accent wash and a doubled accent
edge, so the state shows by shape as well as color, and `Highlight` in forced-colors mode.
Use it for a set of options where one is active, such as a language switcher. Screen
readers announce the state from `aria-pressed` itself, so keep the attribute in sync.

```html
<nav aria-label="Language" class="cluster">
  <button class="btn btn-ghost" type="button" aria-pressed="true" lang="en">English</button>
  <button class="btn btn-ghost" type="button" aria-pressed="false" lang="nb">Norsk</button>
</nav>
```

### Setting toggles

A setting with two values (On/Off, Metric/Imperial) is not an option pair: two buttons read
as two controls. Use one full-width button that shows the current value and keep
`aria-pressed="true"` on it. The shown value is always the selected one, and flipping the
attribute to `false` makes NVDA say "not pressed" for the second value. Put the button in a
`role="group"` whose `aria-labelledby` lists the title id and then the description id, so a
screen reader hears both on entry, before the button (`aria-describedby` on the button reads
the description last). A press swaps the text and writes one status line that names the
setting and the new value ("Reminders off"). Verified with NVDA, 2026-10-07.

```html
<div class="card stack stack-sm">
  <strong id="reminders-label">Reminders</strong>
  <p class="text-muted" id="reminders-desc">Notify me when a plant is thirsty.</p>
  <div role="group" aria-labelledby="reminders-label reminders-desc">
    <button class="btn btn-secondary btn-full" type="button" aria-pressed="true">On</button>
  </div>
</div>
```

## Pickers

A preference picker is a `<details class="picker" data-picker="lang|theme|currency">`
disclosure: the `.btn.icon-btn` on its `<summary>` is the trigger (one icon, the name in a
`.sr-only` span), and a `.picker-list` of `.picker-row` buttons (or links on a per-URL site)
opens under it, anchored to its right edge. The System row goes first and names what it
resolves to right now. The active row carries `aria-current` and a check icon. Currency rows
add a `.picker-flag` image and a `.picker-code` column. The markup works without JavaScript;
`components/picker.js` (a classic script, loaded like `theme-toggle.js`) adds the keyboard
and focus rules for every `details[data-picker]` on the page: open on the active row,
arrows wrap, Home and End, Escape refocuses the trigger, outside pointer-down and Tab out
close, one picker open at a time. Full anatomy and behavior: the locale standard spec.

```html
<details class="picker" data-picker="theme">
  <summary class="btn icon-btn">${icon("moon")}<span class="sr-only">Theme: Dark</span></summary>
  <ul class="picker-list" aria-label="Theme">
    <li><button class="picker-row" type="button" data-theme-set="system">System (Dark)</button></li>
    <li><button class="picker-row" type="button" data-theme-set="light">Light</button></li>
    <li><button class="picker-row" type="button" data-theme-set="dark" aria-current="true">Dark ${icon("check")}</button></li>
  </ul>
</details>
```

## Theme behavior

The rule for every preference is `stored key (if valid) ?? system value`, and System is the
absence of the key. The initial theme is set by an **inline `<head>` snippet** so there's no
flash on first paint. Copy `theme/theme-init-snippet.html` into every scaffold's `<head>`,
before stylesheets; it also carries `<meta name="color-scheme" content="dark light">`. The
click handler in `theme/theme-toggle.js` sets the theme from any `[data-theme-set="light"]`,
`"dark"` or `"system"` element; `system` removes the key, and while no key is stored the page
follows `prefers-color-scheme` and other tabs. `[data-theme-toggle]` (cycle light and dark)
still works for consumers that have not migrated; it is deprecated and goes in 4.0.0.

Since 3.11.0 the script also marks every `button[data-theme-set][aria-pressed]` (`"true"` on the
current choice, System when no key is stored) on load, after every click and on the `storage` and
`prefers-color-scheme` events; a button without `aria-pressed` in its markup is never touched. A view
that renders such a button after load sets `aria-pressed` itself from `readPreference`. After a click
on such a button, the pressed one included, every `[data-theme-status]` element gets "Theme: Dark"
(the group's `aria-label`, the button's `.sr-only` text), cleared first and written on the next frame
so a repeated press is announced. Put one live region in the page's first HTML, outside anything a view
re-renders, as `<p class="sr-only" role="status" data-theme-status></p>`; a second element with the
attribute and no role is a visible echo, which is how the gallery shows the line.

`theme/preferences.js` is the ES-module half for a controller: `readPreference(key, valid)`
(an invalid stored value is removed on first read), `writePreference(key, value)` (`""` or
`null` removes the key), `systemTheme()`, `applyTheme()`, `watchSystemTheme()`,
`watchStorage()` and `initTheme()`. Every helper catches storage errors, so Safari private
mode behaves as System and the model still holds the choice for the open page.

**Brand palettes** use a separate `data-palette` axis. Set `data-palette="gold"`, `"wend"`, `"daily"`, `"ignite"`, `"kenaz"`, `"tidsro"`, `"hugin"`, `"classic"` or `"graphite"` on `<html>` to recolor the accent (and, for full brands, the surfaces and gradient), with every derived token following automatically. The OLED palettes (`daily`, `ignite`, `hugin`) go further and also carry **type**: switching one swaps fonts and heading treatment along with color, so the whole feel changes. `palette-switch.js` sets it on `[data-palette-set]` clicks; the init snippet restores the saved palette. **No attribute (or `data-palette="default"`) renders the house amber-gold**. Since 3.0.0 the default identity is a warm near-black ground with a `222 166 72` accent; Sora stays the display face, inherited from `:root` with no typography override. It was blended out of the Kenaz and Gold palettes as they stood in 3.0.0; `kenaz` has since moved to its Lantern brand colors, so the default is now its own identity rather than a mirror of a shipped palette. See the "Default identity" comment block in `tokens/colors.css` for the exact mechanism. Daily (`data-palette="daily"`) is a standalone opt-in palette again, not the default's source. `classic` opts back into the pre-3.0.0 default byte-for-byte, for a consumer that wants to keep it; `kenaz` (3.1.0) carries the same values as a living brand rather than a frozen pin. `graphite` (3.15.0) is neutral zero-hue black and gray: in dark mode every surface, text, border, accent and secondary channel has R = G = B. Its light mode keeps the base light surfaces and changes only the accent and the secondary color, and it sets `--link-decoration: underline` so links outside navigation stay visible without hue. Each palette ships dark + a contrast-tuned light variant. See `docs/oled-palettes.md`.

## Type skins

The default identity (3.0.0+) is Sora display over a Figtree body, inherited straight from
`:root`. It's the same pairing `gold`, `wend`, `tidsro` and `kenaz` resolve to, since none of them
set their own `--font-display` either. Only `daily` carries its own type (Space Grotesk); it's
a standalone opt-in palette, not the default's source. `data-palette="classic"` opts back into
the pre-3.0 default wholesale: same type as today's default, different color. Three opt-in
type skins swap the display face (and for nordic, the body) without touching color, and compose
with any palette including the default:

| Skin | Headings | Body |
|---|---|---|
| `fraunces` | Fraunces 600 (h1/h2/stats only) | Figtree |
| `instrument` | Instrument Serif (h1/h2/stats only) | Figtree |
| `nordic` | Schibsted Grotesk 700 | Atkinson Hyperlegible Next |

Opt in with `<html data-typeskin="fraunces">`. Skins compose with color palettes
(`data-palette`). Set both attributes to combine them.

## Tailwind and shadcn

`tokens/tailwind.css` (3.9.0) maps Tailwind's theme namespace onto the DS tokens so shadcn/ui
components paint with the DS colors, fonts and focus ring in both themes and every palette.
It is one `@theme inline` block: `--color-background` is `var(--page-bg)`, `--color-primary`
and `--color-primary-foreground` are the solid-button pair, `--color-input` is the SC 1.4.11
control boundary, `--color-ring` is `--accent-strong`, and `--shadow-ring` is `--shadow-focus`
so `focus-visible:shadow-ring` draws the DS focus ring on a shadcn control. shadcn's own
"secondary" and "accent" are quiet fills, so they map to `--interactive-bg` and
`--accent-ghost`; the DS brand hue is exposed as `--color-brand-secondary`. The file resets
Tailwind's default palette first (a stray `bg-red-500` renders nothing) and declares the
`dark` variant on `html[data-theme="dark"]`, so no `.dark` class ever exists.

Three things are deliberate. shadcn's bare names (`--background`, `--primary`, `--radius`)
are never defined: `--accent`, `--secondary` and `--radius-*` already mean something else
here. Radius, font families, text sizes and the small shadows are not mapped: the DS declares
the same names in a later cascade layer, so `rounded-md` and `font-sans` read DS values
anyway. And `tokens/index.css` does not import the file: the React scaffold's CSS entry imports
it unlayered, after `tailwindcss/theme.css`. Browsers ignore `@theme`, so the file is inert
wherever Tailwind is not installed; `web-vite` ships it unused. The cascade order, the house
edits and the components live in `docs/specs/2026-10-08-shadcn-web-react-ts.md`.

## Layout contracts

Layout is decided per group, never per item. Each of these primitives makes the decision once for the whole group, and its class is also a test contract that `libraries/layout-audit` checks in a browser.

| Primitive | Behavior | Contract |
|---|---|---|
| `--control-height` | `2.75rem` (44 px), the `min-block-size` of every control but a text button | Every control inside a primitive is at least 44 px tall |
| `--button-height` | `2.25rem` (36 px), how tall a text button is drawn; the invisible hit area is still 44 px | Set back to `--control-height` on touch screens, on `.icon-btn` and inside a primitive |
| `.control-row` | Flex row with `align-items: stretch` | Per visual row: one height, one bottom edge |
| `.switcher` | Side by side until `--switcher-threshold` (30rem), then all stacked | All in one row, or all in one column |
| `.row-list` | Rows share one `minmax(0, 1fr) auto` grid (subgrid); a container query decides beside or below | One arrangement, one action edge |
| `.card-grid` + `.card` | Auto-fit columns of at least `--card-min`; each card spans `--card-slots` rows as a subgrid | Slot k on one row shares one top edge |
| `dt` / `dd`, `[data-align="label"]` | Label in `--text` at `--weight-label`, value muted | Label and value differ |

A text button beside a field or an icon button goes in a `.control-row`, which makes them all 44 px. Its hit area reaches 4 px past the drawn edge, so keep at least `--space-2` between stacked text buttons, and give a row that scrolls or clips 4 px of block padding or `--button-height: var(--control-height)`.

Change a grid's gap with `--grid-gap`, never with `gap`: the `.grid-2`/`.grid-3` column cap reads `--grid-gap`, so a plain `gap` override drops a column. Set `--card-slots` on `.card-grid` for every card, or on one card to change only that card.

For custom markup, `data-align="row|switch|rows|slots|label"` applies the matching contract. No primitive uses `order` or a reverse direction, so visual order is DOM order. Grids, `.split` and `.sidebar-layout` collapse by their own size (auto-fit, flex wrap), never by a `max-width` media query, and every fluid `clamp()` has a rem term so it follows text zoom.

In React, use the scaffold's thin components (`<ControlRow>`, `<Switcher>`, `<RowList>`, `<CardGrid>`, `<Card>`). A row of controls hand-rolled with Tailwind utilities when a primitive fits is a review finding.

Syncing an existing project to 3.10.0 or later is an adoption and gets an adoption preview first: the collapse fixes move layouts.

## Versioning

Bump `VERSION` when the system changes in a way that would affect existing projects:

- **MAJOR**: breaking change (renamed token, removed component)
- **MINOR**: additive (new component, new utility)
- **PATCH**: fix (bug, accessibility correction, doc update)

When bumping, sync the lean parts (`tokens/`, `base/`, `primitives/`, `components/`, `compositions/`, `utilities/`, `theme/`, `assets/`) into each scaffold's bundled `design-system/`.

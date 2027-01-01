<!-- design-md
name: Workbench design system
description: Dark-first tokens, base styles, layout primitives and components for my web projects. The default look is a warm amber-gold accent on a true-black page.
-->

## Overview

Write `var(--name)` in code, never the hex values below. The values are here so you can reason about contrast and mood.

A calm, reusable standard for static sites, MVC apps, dashboards and small games. The default identity is a warm amber-gold accent on a true-black page with warm near-black surfaces. It renders when `<html>` has no `data-palette`, or has `data-palette="default"`.

Design language:

- True-black dark mode with clear but restrained surface separation.
- A damped accent, never a bright highlight color.
- Simple geometry, medium rounding, low-noise shadows.
- Subtle interaction, no playful hover motion.
- Accessible and responsive by default.

Themes: dark is the default, and `data-theme="light"` on `<html>` switches to light. `body.light` is a legacy alias for the light theme, so don't write it in new code. A palette (`data-palette`) changes the colors and sometimes the display face. A type skin (`data-typeskin`) changes only the type and combines with any palette.

Layer order, from foundation to project:

1. Tokens
2. Base
3. Primitives
4. Components
5. Compositions
6. Project-specific UI

Growth rule: add a reusable component or composition only when at least two real projects need it.

This file follows Google's DESIGN.md format (`alpha`) with two departures:

1. Fluid sizes (`--text-2xl` to `--text-4xl`, `--section-space`, `--container-padding`) keep their `clamp()` strings, because the format's dimension type takes only a number and a unit.
2. Themes and palettes live in the tables below, not in the YAML front matter. The front matter holds the default identity in dark.

## Colors

Paint with the role, not the surface step. A card is `var(--card-bg)`, never `var(--surface-3)`, because the step behind a role changes between themes:

<!-- tokens:surface-roles -->

Text: `--text` for headings, labels and strong copy, `--text-muted` for body copy and for metadata lines such as timestamps and bylines. `--text-faint` is for placeholders, form help text (`.help`), the base styles' `<small>` and `.text-faint`, and the hero's `.eyebrow`, on the page, cards and fields, where it clears 4.5:1. `--text-faint` never sits on raised surfaces such as `--elevated-bg`, where it falls under 4.5:1 in some palettes. Hover cards (`.card-hover`, `.panel-hover`) turn `--elevated-bg` on hover, so they count as raised surfaces. Inside `.toast` and a hovered card, the components already turn `<small>` and `.text-faint` to `--text-muted`. Anything else faint on a raised surface takes `--text-muted` too.

Accent:

- `--accent` is for UI parts: borders, indicators, icons and the active nav marker, which need 3:1. It is never body or link text, because it falls under 4.5:1 on the page in some palettes and themes.
- Links and any text in the accent color use `--accent-strong`.
- Links take their underline from `--link-decoration`, `none` by default. Links inside `nav` or `footer`, and link components (`.btn`, `.skip-link`, anything with a `role`), are skipped and style their own decoration. A palette whose accent has no hue, like `graphite`, sets it to `underline` so a link never relies on lightness alone (SC 1.4.1).
- The solid primary button fills with `--accent-solid`, hovers to `--accent-solid-strong` and writes its label in `--on-accent`.
- `--accent-soft` and `--accent-ghost` are washes for active and hover fills.
- Use the accent for the primary action, the active nav state, focus and selection, and progress emphasis.
- Don't use it for large page backgrounds, decorative gradients or random card fills.

Edges: `--control-border` is the edge of an interactive control (inputs, selects, ghost and icon buttons) and clears 3:1 on the page, on cards, on `--elevated-bg` and on the field fill `--surface-2`. A filled text button has the soft `--button-edge` and `--button-shadow` instead, because its label identifies it. `--border`, `--border-strong`, `--border-soft` and `--line` are decorative and never carry a control on their own.

Palettes: set `data-palette` on `<html>`. Each row is the resolved value in that palette and theme:

<!-- tokens:palettes -->

Some palettes and skins also style elements directly:

<!-- tokens:element-notes -->

## Typography

<!-- tokens:typography -->

Headings use `--font-display` and body text uses `--font-sans`. Code uses `--font-mono`. The page title (`h1`) is `--text-4xl`, a section title (`h2`) `--text-2xl`, a card title (`h3`) `--text-xl`, body `--text-md`, labels `--text-sm` with `--weight-label`, and help text `--text-sm` at the body weight.

Type skins: set `data-typeskin` on `<html>`.

<!-- tokens:typeskins -->

## Layout

Space with the scale, never raw lengths. Every control is at least `--control-height` tall to hit, and it grows with zoomed text. With a mouse, a text button is drawn at `--button-height`.

<!-- tokens:spacing -->

Reach for a layout primitive before hand-rolling a row. `.stack`, `.cluster`, `.switcher`, `.card-grid`, `.row-list`, `.control-row`, `.split`, `.sidebar-layout`, `.center` and `.container` live in `primitives/`. They read `--grid-gap`, `--card-min`, `--card-slots` and `--switcher-threshold`. `.container` caps content at `--content-width`, `.container-reading` at `--reading-width`, and `.section` spaces sections with `--section-space`.

## Elevation & Depth

Separate layers with surface steps and borders first. Shadows only suggest elevation, and the light theme has its own lighter set.

<!-- tokens:shadows -->

## Shapes

Badges and chips use `--radius-xs`. Buttons and inputs use `--radius-sm`, except rows inside a padded list (picker rows), which follow the nested-radius rule under Components > Cards. Cards, tables and alerts use `--radius-md`. Modals use `--radius-lg`. Hero surfaces use `--radius-xl`, and pills use `--radius-pill`.

<!-- tokens:radius -->

## Motion

The default is `--duration-base` with `--ease-standard`. Hover feedback changes the border, background or shadow. Buttons only get a tiny press scale. Reduced motion is supported: under `prefers-reduced-motion: reduce` the base styles cut every animation and transition to zero.

<!-- tokens:motion -->

## Components

<!-- include:docs/component-rules.md -->

## Do's and Don'ts

- Do use a spacing token wherever one exists. Don't write raw spacing in components.
- Don't put project-specific color values inside reusable components.
- Don't make headers sticky by default.
- Don't add large hover lifts or pop-out effects.
- Do keep a visible focus state on every control. Keep the base outline ring on `:focus-visible`: `--shadow-focus` is a halo beside it, never the only indicator, and never write `outline: none`. The forced-colors fallback in `base.css` depends on that outline.
- Do keep touch targets usable on a phone: at least `--control-height`.

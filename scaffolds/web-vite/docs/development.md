# Development

Module-based MVC starter, Vite + Biome. Use this for personal projects and anything that benefits from a build step.

## What's included

- Full design system (`design-system/`): tokens, primitives, components, compositions, utilities, theme
- Translations (`i18n/` + `src/locales/`): `t()` in the view, English + Norwegian bundles, `<html lang>`, `<title>` and the skip link kept in sync, prices through `money()`
- Three header pickers (language, theme, currency) on one preference model, no-flash theme on first load
- Mobile-first responsive baseline
- Accessibility defaults (focus rings, reduced-motion, forced-colors, skip link)
- Biome (formatter + linter + import organizer)
- VS Code setup (`.vscode/`): recommends Biome and EditorConfig, formats, fixes and sorts imports on save
- Tests via node's built-in runner (`tests/`): model, controller and view tests, locale key-drift check, axe-core component a11y tests, Puppeteer e2e tests for the pickers
- Google's [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance) skill for Claude Code (`.claude/skills/modern-web-guidance/`, source commit pinned in `skills-lock.json`): Claude searches its guides before it writes HTML, CSS or client-side JS. Copied unmodified from that repository; code under [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0), guides under [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## First 5 steps

1. Replace the title and the one-sentence description in `README.md` with the project's own, and add a screenshot below them once there is a UI to show. Check the year and the name in `LICENSE`. Then run `npm install`.
2. Set `<title>` and `<meta name="description">` in `index.html`
3. Put every UI string in `src/locales/en.json` and `nb.json`, render it with `t("key")` in the view
4. Add project-specific styles in `src/styles/main.css` (mobile-first, no `max-width` queries)
5. `npm run dev` and start building

## Scripts

```bash
npm run dev            # start dev server
npm run build          # build for production
npm run preview        # preview the build
npm test               # run tests (node --test, discovers *.test.js)
npm run test:a11y      # only the component a11y tests
npm run test:e2e       # only the browser tests (Vite + Puppeteer, in-process)
npm run a11y:scan      # Pa11y full-page scan (needs `npm run preview` running)

npm run format         # format files in place
npm run format:check   # report files that would be reformatted
npm run lint           # run linter
npm run check          # format + lint + organize imports (write changes)
```

## Modern Web Guidance

The installer and the skill's own `npx` calls send usage data unless `DISABLE_TELEMETRY=1` is set. `.claude/settings.json` sets it for every Claude Code session in this project, so the skill's calls stay off on any machine. The installer runs in your own shell, so set it there too (the command below does). To update the skill, run this in PowerShell from the project root (it replaces the folder and `skills-lock.json`):

```powershell
$env:DISABLE_TELEMETRY = "1"; npx -y modern-web-guidance@latest install --agent claude-code --copy
```

Keep `--agent claude-code --copy`: without it the skill lands in `.agents/` with a symlink in `.claude/skills/` that breaks when the project is copied or cloned on Windows. The command runs the newest release, and Claude follows the skill with full agent permissions, so read the diff of `.claude/skills/` before you commit an update. Then run `gitleaks dir .`: an update can move the lines `.gitleaksignore` names, and the pre-commit hook only scans lines a commit changes.

## Folder layout

- `index.html`: app shell, contains the skip link, `<header id="header">` and `<main id="main">`
- `src/main.js`: boots the app
- `src/app.js`: wires `createModel` / `createView` / `createController`
- `src/model/`, `src/view/`, `src/controller/`: MVC layers
- `src/locales/`: UI strings, one JSON bundle per language; `tests/locales.test.js` fails when bundles drift, a value hard-codes a price, or a picker key is missing
- `src/styles/main.css`: project-specific overrides
- `tests/`: model and controller tests (DOM-free), view tests (jsdom), `tests/a11y/` component a11y tests (jsdom + axe-core), `tests/e2e/` browser tests (Puppeteer), node's built-in runner
- `DESIGN.md`: this project's design notes. Read `design-system/DESIGN.md` first.
- `design-system/`: read-only foundation, do not edit. `tokens/tailwind.css` rides along from extract and is never imported here; it only does something under Tailwind, which this scaffold does not use
- `.claude/skills/modern-web-guidance/` and `skills-lock.json`: vendored skill, do not edit; the update command replaces both
- `.claude/settings.json`: project settings for Claude Code; switches telemetry off for the skill
- `i18n/`: read-only translator (`t`, `plural`, `resolveLang`, `displayName`, `money`), refresh with the extract tool
- `docs/`: `glossary.md` holds one term per concept, filled in as the project names things. `adr/` holds one short record per decision that is hard to reverse, and `adr/README.md` has the template. Both start as templates.
- `biome.json`: formatter and linter config
- `vite.config.js`: Vite config
- `.gitattributes`: checks every text file out LF whatever `core.autocrlf` says, so `format:check` passes on Windows
- `.gitleaksignore`: gitleaks false positives in the vendored skill (a WebCrypto algorithm name). After a skill update, run `gitleaks dir .` and move any line number it reports here.

## Preferences: language, theme, currency

One rule for all three: `value = stored key (if valid) ?? system value`. The keys are `lang`, `theme` and `currency` in `localStorage`; System is the absence of a key, never a stored `"system"`, and the System row removes it. An invalid stored value is removed on first read. Language resolves from `navigator.languages` through `i18n.resolveLang`, theme from `prefers-color-scheme` (followed live while no key is stored, and across tabs), currency from the region of `navigator.languages` through the table in `src/model/model.js` (`currencies`, `baseCurrency`, `regions`, `flags`), else the base currency. The controller reads and writes the keys through `design-system/theme/preferences.js`; the model holds the values; the view renders the header pickers in `renderHeader(state)`, re-rendered only when a preference changes. Picker rows need the bundle keys `picker.language`, `picker.theme`, `picker.currency`, `picker.system`, `theme.light` and `theme.dark`; language and currency names come from `Intl.DisplayNames`, prices from `money(lang, amount, currency)`, so no bundle carries a language name or a price string.

## Accessibility

Three layers catch accessibility issues:

1. **axe DevTools** browser extension: manual checks while you build.
2. **Component tests** (`npm test`): `tests/a11y/` renders each view into jsdom and asserts axe-core finds no violations. Copy `tests/a11y/view.test.js` for every new view.
3. **Pa11y scan** (`npm run build`, `npm run preview`, then `npm run a11y:scan`): scans the built page in a real browser; catches color contrast and document-level issues the component tests can't. `.pa11yci.json` waits for a rendered element, so a blank page fails instead of passing, and scans the page once more with each picker open. Add every route to `urls` as you build them. Run it before a pull request; it returns to CI when Ward's accessibility module turns on.

`.github/workflows/ward.yml` calls [Ward](https://github.com/malinfossum/ward), which runs the linter, `npm test` and `npm run test:e2e` on every pull request.

`tests/e2e/` drives the real page with Puppeteer: the theme rules (fresh profile, stored key, System, another tab), the keyboard walk of a picker and the 320 px header measurements. Automated checks still catch only a third to a half of WCAG issues. They never catch whether labels make sense. Before shipping a view, check it with a keyboard (tab order, arrow and Escape on menus, focus return on close) and a screen reader.

`tests/e2e/layout.test.js` runs the layout audit (extracted from the workbench into `tests/e2e/layout-audit/`) over the real page: every width from 320 to 1920 px, 100 and 200 % text, both locales, plus WCAG 1.4.12 text spacing. A failure names the element and the measured numbers and saves an outlined screenshot to `test-results/`. Build rows of controls, switchers, row lists and card grids from the design system's layout primitives. `tests/bundle.test.js` fails if the audit reaches the build.

`pa11y-ci` pulls in Puppeteer, which downloads its own Chrome on `npm install` (about 190 MB, cached in `~/.cache/puppeteer`). npm 11 blocks install scripts it has not been told about, so `package.json` carries an `allowScripts` entry for the exact Puppeteer version; when a dependency update bumps Puppeteer, run `npm install-scripts approve puppeteer` and commit the change. If Chrome is still missing, `npx puppeteer browsers install chrome` fetches it. Set `PUPPETEER_SKIP_DOWNLOAD=1` before installing if you only want the component tests locally; `npm test` then needs `node --test "tests/*.test.js" "tests/a11y/*.test.js"` instead, since it includes `tests/e2e/`.

`package.json` also carries `overrides` that lift `pa11y-ci`'s own `pa11y` 9 and Puppeteer 24 to `pa11y` 10 and Puppeteer 25. Puppeteer 24's browser downloader depends on `extract-zip`, which has two unpatched path-traversal advisories (GHSA-7pqw-9j4j-h8q3, GHSA-jmr9-qjv8-65gv); Puppeteer 25 dropped it. Remove those two once a `pa11y-ci` release depends on `pa11y` 10 itself. `pa11y` 10 needs Node 22.13 or later in 22.x, or 24 and up; Puppeteer 25 needs 22.12. A third override lifts `css-what` to 8.1.0 for GHSA-4x64-245j-54h4: `pa11y-ci` reaches it through `cheerio`, whose `cheerio-select` and `css-select` still ask for 6.x. Version 8 is ESM-only and loads through `require`, which the Node versions `pa11y` 10 asks for support. Remove it once those two depend on `css-what` 8.1 or newer.

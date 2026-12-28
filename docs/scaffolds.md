# Scaffolds

What each scaffold ships with, and what to change in your copy. To pick one, see the [README](../README.md#pick-a-scaffold).

## Every scaffold

- **CI:** the [Ward](https://github.com/malinfossum/ward) caller, `.github/workflows/ward.yml`, with its modules set for that stack.
- **Docs:** `docs/glossary.md` and `docs/adr/README.md` as templates. One term per concept, and one short record per decision that is hard to reverse.
- **License:** an MIT `LICENSE` in my name. Check the year and the name in your copy.
- **README:** a short front page to make your own. `docs/development.md` has the first setup steps, the folder structure and the working rules.

`csharp-console` is the exception on the last point. `init.sh` copies neither file, so that project's README starts from [`readme-template.md`](readme-template.md).

## Both web scaffolds

- A bundled copy of the design system.
- A no-flash dark/light toggle, a mobile-first responsive baseline and accessibility defaults.
- The i18n library with English and Norwegian bundles.
- Google's [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance) skill for Claude Code in `.claude/skills/`. The scaffold's `docs/development.md` has the update command with telemetry off.

They differ in how they wire translations and test accessibility:

| | `web-vite` | `web-react-ts` |
|---|---|---|
| Translations | Wired through the MVC layers | A `PreferencesProvider` and a `useI18n()` hook with typed keys |
| Component tests | axe-core, in `npm test` | Vitest in Chromium, in `npm run test:e2e` |
| Page scan | Pa11y, with `npm run a11y:scan` | Playwright and axe, in `npm run test:e2e` |

## Ward's accessibility input

Every scaffold sets `a11y: "off"` in its Ward caller. The input controls the project's own `test:a11y` script: `off` skips it, `warn` reports a failure and `strict` fails the run. `web-vite` ships that script, so there you only change the input. In `web-react-ts` you add the script first.

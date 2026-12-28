# Development

How to test and change the workbench. What it holds is in the [README](../README.md).

## Commands

```bash
npm install
npm test
npm run links
```

| Command | What it does |
|---|---|
| `npm test` | Runs every `tools/*.test.mjs`: extract, translate, the libraries, the dashboard, and scaffold structure and drift |
| `npm run links` | Checks the relative links on the dashboard, the guide and the docs page |
| `npm run tokens` | Checks the design system's CSS for raw colors, physical properties and `:focus` without `:focus-visible` |
| `npm run design-md` | Generates the design system's `DESIGN.md` from its tokens |

The layout audit has its own suite. Run `npm install`, `npx playwright install chromium` and `npm test` in `libraries/layout-audit/`.

The tests that compare the scaffolds' callers with [Ward](https://github.com/malinfossum/ward) read Ward's templates from a checkout beside this one (`../ward`), at the release the root caller pins. Without that checkout they are skipped.

## What CI runs

- **`ci.yml`:** the tests and the link check on Linux and Windows, and the layout audit's own suite on Linux.
- **`ward.yml`:** Ward's checks, with the `dotnet` module pointed at `scaffolds/csharp-api`, plus CodeQL and Dependabot auto-merge.

The repo-hygiene checker used to live in `tools/`. It is now in [Ward](https://github.com/malinfossum/ward/blob/main/docs/repo-hygiene.md).

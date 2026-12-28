# Workbench

[![CI](https://github.com/malinfossum/workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/malinfossum/workbench/actions/workflows/ci.yml)

One source-of-truth home for my **reusable libraries** and **copy-to-start scaffolds**. Libraries are edited here and extracted into projects. Scaffolds are copied once and owned by the project.

**[Open the dashboard](https://malinfossum.github.io/workbench/):** it links every tier, and its scaffold cards link into the setup guide. GitHub Pages serves it from [`index.html`](index.html).

---

## Quick start

> **Requires:** Node, with nothing to install for the extract and translate tools. The C# scaffolds need the .NET SDK.

**Start a project:** copy a folder from [`scaffolds/`](scaffolds) and follow its card in the [setup guide](https://malinfossum.github.io/workbench/guide/).

**Reuse a library:** copy it into any project, web or C#.

```bash
node tools/extract.mjs design-system ../my-app
```

---

## Pick a scaffold

| Scaffold | Use it for | Build step |
|---|---|---|
| [`web-vite`](scaffolds/web-vite) | Web projects: vanilla-JS MVC, Vite + Biome, accessibility tests + CI gate | `npm install` |
| [`web-react-ts`](scaffolds/web-react-ts) | Web projects: React + TypeScript, Vite + Biome + Vitest, shadcn/ui on Base UI painted by the design system | `npm install` |
| [`csharp-console`](scaffolds/csharp-console) | Single-project console app. `init.sh` injects editor configs | `dotnet build` |
| [`csharp-layered`](scaffolds/csharp-layered) | Solution with class library, console front-end, NUnit | `dotnet build` |
| [`csharp-wpf`](scaffolds/csharp-wpf) | WPF/MVVM desktop: CommunityToolkit.Mvvm, tokens.xaml, JSON localizer + language picker, xUnit | `dotnet build` |
| [`csharp-api`](scaffolds/csharp-api) | ASP.NET Core Web API: layered API + repository, EF Core + SQLite, JSON `IStringLocalizer`, NUnit | `dotnet build` |

What each one ships with, and what to change in your copy: [docs/scaffolds.md](docs/scaffolds.md)

---

## Reuse a library

| Library | What it is |
|---|---|
| [`design-system`](libraries/design-system/README.md) | Tokens, primitives, components, compositions, utilities and theme, with a live gallery |
| [`storyboard`](libraries/storyboard/README.md) | Design-first planning: clickable app mocks as plain scripts, no build step |
| [`i18n`](libraries/i18n/README.md) | A one-file, DOM-free translator |
| [`layout-audit`](libraries/layout-audit/README.md) | Layout checks in a real browser. For test folders only |

Edit a library **in the workbench**, never in a consuming project, then run extract again. Upgrades, local edits, formatter setup and keeping translations current: [docs/libraries.md](docs/libraries.md)

---

## Structure

| Tier | What it is |
|---|---|
| [`libraries/`](libraries) | The source of truth. Versioned, reused as-is |
| [`scaffolds/`](scaffolds) | Starters you copy once to begin a project, then own |
| [`tools/`](tools) | The extract, translate and `DESIGN.md` scripts, and the test suite |
| [`guide/`](guide) | Setup guide |
| [`docs/`](docs) | Specs, plans and workbench notes, plus [`readme-template.md`](docs/readme-template.md), the README every new project starts from |

App content (screens, flows, data) never lives here. It lives in the project you spin up from a scaffold.

---

## Stack

HTML, CSS, JavaScript · React, TypeScript, Vite · C#, .NET, WPF, ASP.NET Core, EF Core · `node:test`, Vitest, Playwright, NUnit, xUnit · CI via Ward

---

## Development

Commands, tests and what CI runs: [docs/development.md](docs/development.md)

---

## Links

- [Dashboard](https://malinfossum.github.io/workbench/)
- [Specs and plans](https://malinfossum.github.io/workbench/docs/)
- [Report an issue](https://github.com/malinfossum/workbench/issues)

## License

MIT, see [LICENSE](LICENSE).

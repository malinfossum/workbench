# Development

Editor configs for VS Code (F5 debug, build task).
Auto-scaffolds into a new project. No placeholders to remember.

## What it adds

- `Properties/launchSettings.json`: launch profile (args, env, working dir); used by `dotnet run` and the VS Code debugger
- `.vscode/launch.json`: F5 debug config for VS Code
- `.vscode/tasks.json`: `dotnet build` task for VS Code
- `.github/`: the Ward caller (`ward.yml`, dotnet module off until the repo has a solution and a test project), the Dependabot baseline and the repo-hygiene check
- `.editorconfig`, `.gitattributes`, `Directory.Build.props`: the C# baseline (CRLF sources, analyzers on, warnings fail the build)
- `docs/`: `glossary.md` holds one term per concept, filled in as the project names things. `adr/` holds one short record per decision that is hard to reverse, and `adr/README.md` has the template. Both start as templates, and a file that already exists is left alone.
- `LICENSE`: MIT, skipped when the project, or a folder above it in the same git repo, already has a license. Check the year and the name in it. On Windows and macOS a source folder named `License/` is the same path, so the script skips the file there too: copy it in as `LICENSE.md`.

`init.sh` copies neither `README.md` nor this file: both describe the overlay, not the new project. Start the project's own README from
[`docs/readme-template.md`](https://github.com/malinfossum/workbench/blob/main/docs/readme-template.md) in the workbench.

## Optional alias

Add to `~/.bashrc` so `init.sh` is one word:

```bash
alias new-csharp='bash ~/Documents/Development/GitHub/repos/workbench/scaffolds/csharp-console/init.sh'
```

Change the path to where your workbench clone lives. Then the full workflow becomes: `dotnet new console -n MyProject -o my-project && cd my-project && new-csharp`.

## Localization

Not included: a single console project has no UI strings worth a bundle. The JSON readers
live in [`scaffolds/csharp-api/`](https://github.com/malinfossum/workbench/tree/main/scaffolds/csharp-api) and [`scaffolds/csharp-wpf/`](https://github.com/malinfossum/workbench/tree/main/scaffolds/csharp-wpf).

## If you don't have bash

Copy `.vscode/`, `.github/`, `Properties/`, `docs/glossary.md`, `docs/adr/`, `LICENSE`, `.editorconfig`,
`.gitattributes` and `Directory.Build.props` into your new project manually, then find-replace `TemplateProject`
with your project name in `.vscode/launch.json` and `.vscode/tasks.json`. Skip `LICENSE` if the project or its repo already has a license.

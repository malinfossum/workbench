# csharp-console template

Editor configs for VS Code (F5 debug, build task). Rider needs no setup. It runs console apps out of the box.
Auto-scaffolds into a new project. No placeholders to remember.

## Use

```bash
# 1. Create a new console project
dotnet new console -n MyProject -o my-project
cd my-project

# 2. Initialize editor configs (auto-detects project name and TFM from .csproj)
bash ~/Documents/Development/workbench/scaffolds/csharp-console/init.sh

# 3. Open and run
code .   # then press F5
```

## What it adds

- `Properties/launchSettings.json`: launch profile (args, env, working dir); used by `dotnet run` and the VS Code debugger
- `.vscode/launch.json`: F5 debug config for VS Code
- `.vscode/tasks.json`: `dotnet build` task for VS Code
- `.github/`: the Ward caller (`ward.yml`, dotnet module off until the repo has a solution and a test project), the Dependabot baseline and the repo-hygiene check
- `.editorconfig`, `.gitattributes`, `Directory.Build.props`: the C# baseline (CRLF sources, analyzers on, warnings fail the build)
- `docs/`: `glossary.md` holds one term per concept, filled in as the project names things. `adr/` holds one short record per decision that is hard to reverse, and `adr/README.md` has the template. Both start as templates, and a file that already exists is left alone.

## Optional alias

Add to `~/.bashrc` so `init.sh` is one word:

```bash
alias new-csharp='bash ~/Documents/Development/workbench/scaffolds/csharp-console/init.sh'
```

Then the full workflow becomes: `dotnet new console -n MyProject -o my-project && cd my-project && new-csharp`.

## Localization

Not included: a single console project has no UI strings worth a bundle. The JSON readers
live in [`scaffolds/csharp-api/`](../csharp-api) and [`scaffolds/csharp-wpf/`](../csharp-wpf).

## If you don't have bash

Copy `.vscode/`, `.github/`, `Properties/`, `docs/`, `.editorconfig`, `.gitattributes` and
`Directory.Build.props` into your new project manually, then find-replace `TemplateProject`
with your project name in `.vscode/launch.json` and `.vscode/tasks.json`.

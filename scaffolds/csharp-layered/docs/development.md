# Development

C# starter for console-based projects. Solution with a class library, a console front-end, and an NUnit test project. It's the same layering that later scales to an API.

## Folder structure

- `App.Core/`: domain model and rules. No `Console`, no `File`, no IO.
- `App.Console/`: `Program.cs` only. Calls into `App.Core`.
- `App.Tests/`: NUnit. References `App.Core` only, never `App.Console`.
- `docs/`: `glossary.md` holds one term per concept, filled in as the project names things. `adr/` holds one short record per decision that is hard to reverse, and `adr/README.md` has the template. Both start as templates.

## First 5 steps in a new project

1. Copy this folder to wherever the project lives. Replace the title and the one-sentence description in `README.md` with the project's own. Check the year and the name in `LICENSE`.
2. Rename `App.slnx` and each `App.*` project + folder to `<YourName>.*` (find/replace `App.` across files).
3. Run `dotnet restore && dotnet build && dotnet test`.
4. Open the folder in VS Code.
5. Start writing domain types in `App.Core/Models/`. Wire them from `Program.cs`.

## Working rules

- State, rules, and pure logic live in `App.Core`. If a class needs `Console.WriteLine` or `File.ReadAllText`, it belongs in `App.Console`, not `App.Core`.
- `App.Tests` references `App.Core` only. If something can't be unit-tested without IO, it doesn't belong in `App.Core`.
- `dotnet format` is the formatter (see `.editorconfig`); VS Code's C# extension follows the same rules, on save when `editor.formatOnSave` is on.

## Adding an API project later

When a project outgrows the console, don't bolt an API on. Start the next one from
[`scaffolds/csharp-api/`](https://github.com/malinfossum/workbench/tree/main/scaffolds/csharp-api), which ships this same layering with controllers,
EF Core + SQLite, and NUnit already wired.

## What's deliberately not here

- No DI container. Add `Microsoft.Extensions.DependencyInjection` when the project earns it.
- No API project. See "Adding an API project later".
- No async, no JSON serialization. They're added per project.
- No localization. Console output has no UI strings worth a bundle; when a project grows a UI or a response body, take the JSON reader from [`scaffolds/csharp-api/`](https://github.com/malinfossum/workbench/tree/main/scaffolds/csharp-api) (`App.Api/Localization/`) or [`scaffolds/csharp-wpf/`](https://github.com/malinfossum/workbench/tree/main/scaffolds/csharp-wpf) (`Services/Localizer.cs`).

// tools/csharp-api.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCAFFOLD = join(ROOT, "scaffolds", "csharp-api");
const read = (p) => readFileSync(join(SCAFFOLD, p), "utf8").replaceAll("\r\n", "\n");

test("scaffold ships every load-bearing file", () => {
  for (const p of [
    "App.slnx", "global.json", ".editorconfig", ".gitignore", ".gitattributes",
    ".config/dotnet-tools.json", "README.md", "docs/development.md",
    "App.Api/Program.cs", "App.Api/Controllers/NotesController.cs", "App.Api/App.Api.http",
    "App.Core/Models/Note.cs", "App.Core/Dtos/NoteDtos.cs",
    "App.Core/Interfaces/INoteRepository.cs", "App.Core/Services/NoteService.cs",
    "App.Data/AppDbContext.cs", "App.Data/Repositories/NoteRepository.cs",
    "App.Tests/Unit/NoteServiceTests.cs", "App.Tests/Integration/NotesApiTests.cs",
    "App.Api/Localization/JsonStringLocalizer.cs", "App.Api/Localization/AliasRequestCultureProvider.cs",
    "App.Api/Locales/en.json", "App.Api/Locales/nb.json",
    "App.Tests/Unit/JsonStringLocalizerTests.cs", "App.Tests/Integration/LocalizationTests.cs",
    "CLAUDE.md", "App.Core/Authorization/Policy.cs",
    "App.Core/Interfaces/ICurrentUser.cs", "App.Core/Interfaces/ITenantProvider.cs",
    "App.Core/Models/NoteMember.cs", "App.Data/AuthEntities.cs",
    "App.Api/Auth/Sessions.cs", "App.Api/Auth/Context.cs", "App.Api/Auth/Passwords.cs",
    "App.Api/Auth/Tokens.cs", "App.Api/Auth/AccountService.cs", "App.Api/Auth/DevFileAuthEmail.cs",
    "App.Api/Auth/StartupGuard.cs", "App.Api/Auth/Http/AuthEndpoints.cs",
    "App.Api/Auth/Http/AppEndpoints.cs", "App.Api/Auth/Http/Web.cs",
    "App.Api/wwwroot/passkeys.js", "App.Api/DevPages/index.html", "App.Api/DevPages/auth-check.js",
    "App.Api/appsettings.Development.json",
    "App.Tests/Auth/TestUsers.cs", "App.Tests/Auth/TestDb.cs", "App.Tests/Auth/TestApp.cs",
    "App.Tests/Auth/MatrixTests.cs", "App.Tests/Auth/AgreementTests.cs", "App.Tests/Auth/GuardTests.cs",
    "App.Tests/Auth/HttpTests.cs", "App.Tests/Auth/ConfigTests.cs", "App.Tests/Auth/PrivacyTests.cs",
    "App.Tests/Auth/CopyTests.cs", "App.Tests/Auth/DevTests.cs", "App.Tests/Browser/auth-check.mjs",
  ]) assert.ok(existsSync(join(SCAFFOLD, p)), `missing ${p}`);
});

test("App.Core stays dependency-free", () => {
  const csproj = read("App.Core/App.Core.csproj");
  assert.doesNotMatch(csproj, /<(Package|Project)Reference/, "App.Core must reference nothing");
});

test("gitignore blocks database files", () => {
  assert.match(read(".gitignore"), /^\*\.db$/m);
});

test("Program stays visible to WebApplicationFactory and never EnsureCreates", () => {
  const program = read("App.Api/Program.cs");
  assert.match(program, /public partial class Program \{ \}/);
  assert.doesNotMatch(program, /EnsureCreated/);
});

test("development.md pins the exact EF commands with both flags", () => {
  const guide = read("docs/development.md");
  assert.match(guide, /--project <YourName>\.Data --startup-project <YourName>\.Api/);
  assert.match(guide, /user-secrets/);
});

test("SDK pin matches csharp-layered", () => {
  const ours = JSON.parse(read("global.json"));
  const theirs = JSON.parse(readFileSync(join(ROOT, "scaffolds", "csharp-layered", "global.json"), "utf8"));
  assert.deepEqual(ours.sdk, theirs.sdk);
});

test("dashboard and guide surface the scaffold", () => {
  const dashboard = readFileSync(join(ROOT, "index.html"), "utf8");
  const guide = readFileSync(join(ROOT, "guide", "index.html"), "utf8");
  assert.ok(dashboard.includes('guide/#csharp-api'), "dashboard card missing");
  assert.ok(guide.includes('id="csharp-api"'), "guide section missing");
});

test("scaffold CLAUDE.md carries the auth skill line", () => {
  assert.match(read("CLAUDE.md"), /Permissions live in `App\.Core\/Authorization\/`\. Follow the loadout `auth` skill; never check a role outside that folder\./);
});

test("development.md names the recipe it was synced from, and the pins match it", () => {
  const sync = read("docs/development.md").match(/Synced from loadout auth v(\d+\.\d+\.\d+), recipe verified (\d{2}\.\d{2}\.\d{4}) on packages (\d+\.\d+\.\d+)/);
  assert.ok(sync, "sync line missing");
  const version = sync[3].replaceAll(".", "\\.");
  for (const [file, pkg] of [
    ["App.Data/App.Data.csproj", "Microsoft.AspNetCore.Identity.EntityFrameworkCore"],
    ["App.Data/App.Data.csproj", "Microsoft.EntityFrameworkCore.Sqlite"],
    ["App.Api/App.Api.csproj", "Microsoft.EntityFrameworkCore.Design"],
    ["App.Tests/App.Tests.csproj", "Microsoft.AspNetCore.Mvc.Testing"],
  ]) assert.match(read(file), new RegExp(`Include="${pkg.replaceAll(".", "\\.")}" Version="${version}"`), `${pkg} is not on ${sync[3]}`);
  const tool = JSON.parse(read(".config/dotnet-tools.json")).tools["dotnet-ef"];
  assert.equal(tool.version, sync[3], "dotnet-ef is not on the sync-line version");
});

// The root config scans the scaffold in place and the scaffold's own config ships to new
// projects, so a rule added to one has to land in the other. There is no YAML parser at the
// root: this reads the one shape both files use, an `ignore:` key in a nuget block with its
// rules indented under it. Comments and blank lines are skipped, so the rules compare in order.
const ignoreRules = (yaml, isBlock) => {
  const block = yaml.split(/^  - package-ecosystem: /m).slice(1).find(isBlock);
  assert.ok(block, "nuget block missing");
  const lines = block.split("\n").map((line) => line.replace(/\s*#.*$/, "")).filter((line) => line.trim() !== "");
  const rules = [];
  for (const line of lines.slice(lines.indexOf("    ignore:") + 1)) {
    if (!line.startsWith("      ")) break;
    rules.push(line);
  }
  return rules;
};

test("root and scaffold Dependabot configs ignore the same NuGet updates", () => {
  const root = readFileSync(join(ROOT, ".github", "dependabot.yml"), "utf8").replaceAll("\r\n", "\n");
  const rootRules = ignoreRules(root, (b) => b.startsWith("nuget") && b.includes("directory: /scaffolds/csharp-api\n"));
  const scaffoldRules = ignoreRules(read(".github/dependabot.yml"), (b) => b.startsWith("nuget"));
  assert.ok(rootRules.length > 0, "root config has no ignore rules, or the reader no longer matches its layout");
  assert.deepEqual(scaffoldRules, rootRules);
});

test("gitignore keeps keys and the dev mailbox out", () => {
  const gitignore = read(".gitignore");
  assert.match(gitignore, /^keys\/$/m);
  assert.match(gitignore, /^\.dev-mail\/$/m);
});

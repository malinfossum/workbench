# C# Console

Editor and repo setup for a new C# console app: **F5 debugging in VS Code**, the **C# baseline files** and the **CI workflows**, added by one script.

---

## Quick start

> **Requires:** .NET SDK, bash with GNU grep and sed (Git Bash on Windows, any common Linux; stock macOS has neither), VS Code with the C# extension

```bash
# 1. Create a new console project
dotnet new console -n MyProject -o my-project
cd my-project

# 2. Initialize editor configs (auto-detects project name and TFM from .csproj)
bash ~/Documents/Development/GitHub/repos/workbench/scaffolds/csharp-console/init.sh

# 3. Open and run
code .   # then press F5
```

Change the path in step 2 to where your workbench clone lives.

---

## Stack

C#, .NET 10 · VS Code · CI via Ward

---

## Development

What the script adds, a one-word alias and the manual steps without bash: [docs/development.md](docs/development.md)

---

## License

MIT, see [LICENSE](LICENSE).

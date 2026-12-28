# C# API

A starter for web APIs in C# with **passkey sign-in**, **permission rules that double as query filters** and a **layered controller, service and repository structure**.

---

## Quick start

> **Requires:** .NET SDK 10.0.300 or a later .NET 10 SDK

```bash
dotnet tool restore
dotnet restore
dotnet ef database update --project App.Data --startup-project App.Api
dotnet run --project App.Api
```

The API runs on `http://localhost:5005`. Send the requests in [App.Api/App.Api.http](App.Api/App.Api.http), or walk through sign-in on the check page at `http://localhost:5005/dev/auth-check/`.

---

## Stack

C#, .NET 10, ASP.NET Core, EF Core, SQLite · NUnit · CI via Ward

---

## Development

First steps in a new project, folder structure, sign-in, working rules and the checklist before you ship: [docs/development.md](docs/development.md)

---

## License

MIT, see [LICENSE](LICENSE).

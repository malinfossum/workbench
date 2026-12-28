#!/usr/bin/env bash
# Usage: run from inside a freshly `dotnet new console` directory.
#   bash ~/Documents/Development/GitHub/repos/workbench/scaffolds/csharp-console/init.sh
#
# Auto-detects project name and TargetFramework from the .csproj in the
# current directory, copies in the VS Code editor configs, the .github folder,
# the C# baseline files, the starter docs and the MIT license, and replaces
# placeholders.
# Verifies the build at the end.

set -e

CSPROJ=$(ls *.csproj 2>/dev/null | head -n 1)
if [ -z "$CSPROJ" ]; then
    echo "Error: no .csproj found. Run from inside a project directory."
    exit 1
fi

PROJECT_NAME="${CSPROJ%.csproj}"
TARGET_FRAMEWORK=$(grep -oP '(?<=<TargetFramework>)[^<]+' "$CSPROJ" | head -n 1)
TEMPLATE_DIR="$(cd "$(dirname "$0")" && pwd)"

# Copy template files into the new project
cp -r "$TEMPLATE_DIR/.vscode" .
cp -r "$TEMPLATE_DIR/.github" .
cp "$TEMPLATE_DIR/.editorconfig" "$TEMPLATE_DIR/.gitattributes" "$TEMPLATE_DIR/Directory.Build.props" .
mkdir -p Properties
cp "$TEMPLATE_DIR/Properties/launchSettings.json" Properties/
# Starter docs. A file that is already there is left alone, so a glossary or a
# decision index someone wrote is never overwritten. docs/development.md is not in
# the list: it describes this overlay, not the project.
for doc in docs/glossary.md docs/adr/README.md; do
    if [ ! -e "$doc" ] && [ ! -L "$doc" ]; then
        if mkdir -p "$(dirname "$doc")" 2>/dev/null; then
            cp "$TEMPLATE_DIR/$doc" "$doc"
        else
            echo "Skipped $doc: could not create the folder $(dirname "$doc")."
        fi
    fi
done
# A project that already has a license, under any spelling or extension, keeps it.
if [ -z "$(find . -maxdepth 1 -iname 'licen[sc]e*')" ]; then
    cp "$TEMPLATE_DIR/LICENSE" LICENSE
fi

# Replace placeholders
find .vscode -type f -name "*.json" -exec sed -i "s/TemplateProject/$PROJECT_NAME/g" {} +
if [ -n "$TARGET_FRAMEWORK" ] && [ "$TARGET_FRAMEWORK" != "net10.0" ]; then
    sed -i "s|bin/Debug/net10.0|bin/Debug/$TARGET_FRAMEWORK|g" .vscode/launch.json
fi

# Verify the build still works after scaffolding
echo "Running dotnet build to verify..."
if dotnet build > /dev/null 2>&1; then
    echo "✓ Initialized $PROJECT_NAME (target: ${TARGET_FRAMEWORK:-net10.0}). F5 will work in VS Code"
else
    echo "✗ Build failed after scaffolding. Inspect output of: dotnet build"
    exit 1
fi

# Crafting Helper

A data-driven Angular crafting-tree planner. The initial dataset is a small World of Warcraft example, but game content is kept separate from the generic domain and calculation engine.

## Installation requirements

- Node.js `22.22.3` or newer within the Node 22 release line, Node.js `24.15.0` or newer within the Node 24 release line, or Node.js 26 or newer.
- npm 8 or newer is recommended. The installed Angular CLI also supports npm 6.11+, 7.5.6+, or 8+.
- A terminal application such as Windows PowerShell, Command Prompt, macOS Terminal, or a Linux shell.

No global Angular CLI installation is required. `npm` uses the project-local Angular CLI from `node_modules`.

## Run locally

```bash
npm ci
npm start
```

Open the local URL printed by Angular CLI (normally http://localhost:4200).

Use `npm install` instead of `npm ci` only when intentionally adding or updating dependencies.

## Production build

```bash
npm run build
```

Deploy the contents of `dist/crafting-helper/browser/` to any static web server. Configure the server to fall back to `index.html` for application routes if routes are added later.

The `outDir` setting in `tsconfig.json` (`dist/out-tsc`) is TypeScript's internal compilation directory. It is separate from Angular's deployable build output in `dist/crafting-helper/browser`.

## Project structure

- `src/app/core/models`: game-agnostic profession, recipe, material and source contracts.
- `src/app/core/calculations`: pure crafting-tree resolver.
- `src/app/core/services`: dataset and local-storage state.
- `src/assets/game-data/wow`: game-specific data, separate from application logic.
- `src/app/features`: UI feature components.

## Adding another game

1. Add a game data folder under `src/assets/game-data/<game-id>/`.
2. Provide profession, recipe and material JSON files using the existing contracts.
3. Register the dataset in `GameDataService` (or replace the active dataset selection with a game selector).
4. Keep game-specific IDs stable and unique within the dataset.

Profession order is the order in `professions.json`. Recipe categories are attached to individual recipes and are therefore scoped by profession.

## Admin scripts

Use Node.js scripts to add game data without editing JSON manually. Run them from the `scripts` folder. The optional `--game` value is the folder name under `src/assets/game-data`; when omitted, it defaults to the sole game folder. If there are multiple game folders, `--game` is required.

Add a material:

```bash
cd scripts
node add-material.js --game wow --name "Copper Ore" --source "drop, profession:skinning"
```

Add a recipe:

```bash
cd scripts
node add-recipe.js --game wow --professionId blacksmithing --name "Copper Chain" --category "Armor" --minYield 1 --maxYield 2 --materials "1 Copper Ore, 1 Tin Ore"
```

The scripts reject duplicate names/IDs, missing professions or ingredients, malformed sources/material lists, and invalid yields. Recipe ingredients may be material names or existing recipe names. `minYield` and `maxYield` are optional and default to `1`. Material sources can be `drop` or `profession:<professionId>` entries separated by commas.

## Crafting calculation behavior

- User quantities represent desired output quantities.
- For a recipe with yield `[min, max]`, craft counts are calculated as `ceil(requiredMin / maxYield)` through `ceil(requiredMax / minYield)`.
- Recipe ingredients are recursively expanded.
- Shared intermediate recipe demand is aggregated before its craft count is calculated.
- Raw materials are aggregated across all final recipes.
- Intermediate recipes are displayed in dependency order (deepest dependencies first).
- Circular recipe dependencies are reported as calculation errors.
- The app stores the final crafting-list selections in versioned local storage. Derived totals are recalculated on load and are not persisted.

## Notes

The supplied sample data intentionally contains only the information provided. Bronze Bar and Silver Bar are craftable through Mining; Coarse Grinding Stone is craftable through Blacksmithing. Some referenced materials (such as Bronze Bar, Silver Bar, Pristine Leather and Small Lustrous Pearl) do not have complete source metadata in the supplied data, so the UI labels their source as not yet configured rather than inventing one.

# Recipe Exporter Data

> [!WARNING]
> Do not copy this folder to your WoW addon folder.

## Export recipes from WoW

1. Install the addon.
2. Log in to each character.
3. Open each profession window and run:

   ```text
   /exportrecipes
   ```

4. Repeat this for every profession on every character.

## Prepare the exported data

1. Copy the `RecipeExporter.lua` file from your WoW `SavedVariables` folder into this directory.
2. Review the file for items named like `Item #3466`.
3. Look up each unnamed item on [Wowhead's Forever database](https://wowhead.com/forever) and replace its placeholder name with the resolved recipe name.

## Convert the data to JSON

Run the conversion script with Node.js:

```bash
node ConvertToJson.js
```
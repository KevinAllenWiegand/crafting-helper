After installing the Addon, log into each character. Open your profession window and type /exportrecipes. Do this for every profession.

Once you've done this with all of your characters, copy the RecipeExporter.lua file from you SavedVariables to here.

You may notice, in this lua file, that some items are named something like "Item #3466". You're going to have to manually resolve these by looking up the recipe on https://wowhead.com/forever. Update these now, so that the convert script picks them up.

Run ConvertToJson.js via Node: node ConvertToJson.js
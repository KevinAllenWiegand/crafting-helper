const fs = require('node:fs');
const path = require('node:path');
const {
  findById,
  findByNameIgnoringCase,
  getOptionalArg,
  parseArgs,
  parsePositiveInteger,
  printError,
  readJsonArray,
  resolveGameDirectory,
  slugify,
  writeJsonArray,
} = require('./admin-data-utils');

const GATHERING_PROFESSION_BY_MATERIAL = {
  'Briarthorn': 'herbalism',
  'Bruiseweed': 'herbalism',
  'Citrine': 'mining',
  'Coarse Stone': 'mining',
  'Copper Ore': 'mining',
  'Earthroot': 'herbalism',
  'Firefin Snapper': 'fishing',
  'Frilled Lichen': 'herbalism',
  'Goldthorn': 'herbalism',
  'Heavy Hide': 'skinning',
  'Heavy Stone': 'mining',
  'Iron Ore': 'mining',
  'Jade': 'mining',
  'Kingsblood': 'herbalism',
  'Lesser Moonstone': 'mining',
  'Liferoot': 'herbalism',
  'Light Hide': 'skinning',
  'Mageroyal': 'herbalism',
  'Malachite': 'mining',
  'Medium Hide': 'skinning',
  'Mithril Ore': 'mining',
  'Moss Agate': 'mining',
  'Oily Blackmouth': 'fishing',
  'Peacebloom': 'herbalism',
  'Pristine Leather': 'skinning',
  'Pyrite': 'mining',
  'Raw Brilliant Smallfish': 'fishing',
  'Raw Bristle Whisker Catfish': 'fishing',
  'Raw Longjaw Mud Snapper': 'fishing',
  'Raw Redgill': 'fishing',
  'Raw Rockscale Cod': 'fishing',
  'Raw Spotted Yellowtail': 'fishing',
  'Raw Whitescale Salmon': 'fishing',
  'Rough Stone': 'mining',
  'Rugged Leather': 'skinning',
  'Ruined Leather Scraps': 'skinning',
  'Scorpid Scale': 'skinning',
  'Shadowgem': 'mining',
  'Silver Ore': 'mining',
  'Silverleaf': 'herbalism',
  'Slimy Murloc Scale': 'skinning',
  'Stranglekelp': 'herbalism',
  'Swiftthistle': 'herbalism',
  'Thick Hide': 'skinning',
  'Tigerseye': 'mining',
  'Tin Ore': 'mining',
  'Turtle Scale': 'skinning',
};

function usage() {
  console.log(
    [
      'Usage:',
      '  node import-recipes.js [--game <game>] [--source <exported recipes.json>] [--dry-run true]',
      '',
      'The default source is WoWAddons/Forever/RecipeExporter/data/recipes.json.',
      'The importer adds missing materials and recipes, and updates matching recipes.',
    ].join('\n'),
  );
}

function readExportedRecipes(sourcePath) {
  let parsed;

  try {
    parsed = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
  } catch (error) {
    throw new Error(`Could not read exported recipes from "${sourcePath}": ${error.message}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Exported recipes must contain a JSON object keyed by profession.');
  }

  return parsed;
}

function findProfessionByName(professions, name) {
  const normalizedName = name.toLowerCase();
  return professions.find(
    (profession) => profession.name.toLowerCase() === normalizedName,
  );
}

function findProfessionById(professions, id) {
  const normalizedId = id.toLowerCase();
  return professions.find(
    (profession) => profession.id.toLowerCase() === normalizedId,
  );
}

function sourceKey(source) {
  return JSON.stringify(source);
}

function addSource(sources, source) {
  if (!sources.some((entry) => sourceKey(entry) === sourceKey(source))) {
    sources.push(source);
  }
}

function validatePositiveInteger(value, label) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`"${label}" must be a positive integer.`);
  }
}

function parseExportedRecipes(exportedRecipes, professions) {
  const recipes = [];
  const recipeByName = new Map();

  for (const [professionName, exportedEntries] of Object.entries(exportedRecipes)) {
    const profession = findProfessionByName(professions, professionName);
    if (!profession) {
      throw new Error(`Exported profession "${professionName}" does not exist in this game.`);
    }
    if (!Array.isArray(exportedEntries)) {
      throw new Error(`Exported profession "${professionName}" must contain an array.`);
    }

    for (const entry of exportedEntries) {
      if (!entry || typeof entry !== 'object') {
        throw new Error(`Exported recipe for profession "${professionName}" is invalid.`);
      }
      if (typeof entry.recipe !== 'string' || !entry.recipe.trim()) {
        throw new Error(`Exported recipe for profession "${professionName}" has no name.`);
      }
      if (typeof entry.category !== 'string' || !entry.category.trim()) {
        throw new Error(`Recipe "${entry.recipe}" has no category.`);
      }
      if (!Array.isArray(entry.materials)) {
        throw new Error(`Recipe "${entry.recipe}" has no materials array.`);
      }

      validatePositiveInteger(entry.yieldMin, `yieldMin for "${entry.recipe}"`);
      validatePositiveInteger(entry.yieldMax, `yieldMax for "${entry.recipe}"`);
      if (entry.yieldMax < entry.yieldMin) {
        throw new Error(`yieldMax must be greater than or equal to yieldMin for "${entry.recipe}".`);
      }

      const normalizedName = entry.recipe.toLowerCase();
      if (recipeByName.has(normalizedName)) {
        throw new Error(`Exported recipe "${entry.recipe}" appears more than once.`);
      }

      const id = slugify(entry.recipe);
      const recipe = {
        id,
        professionId: profession.id,
        name: entry.recipe,
        category: entry.category,
        yield: {
          min: entry.yieldMin,
          max: entry.yieldMax,
        },
        materials: entry.materials,
      };
      recipeByName.set(normalizedName, recipe);
      recipes.push(recipe);
    }
  }

  return { recipes, recipeByName };
}

function collectMaterialSources(
  exportedRecipes,
  professions,
  recipeByName,
  existingRecipes,
) {
  const materialByName = new Map();
  const recipeMaterialNames = new Set();

  for (const entries of Object.values(exportedRecipes)) {
    for (const recipe of entries) {
      for (const material of recipe.materials) {
        if (!material || typeof material !== 'object') {
          throw new Error(`Recipe "${recipe.recipe}" contains an invalid material.`);
        }
        if (typeof material.name !== 'string' || !material.name.trim()) {
          throw new Error(`Recipe "${recipe.recipe}" contains a material with no name.`);
        }
        if (!Number.isSafeInteger(material.count) || material.count < 1) {
          throw new Error(
            `Material "${material.name}" in recipe "${recipe.recipe}" has an invalid count.`,
          );
        }

        const normalizedName = material.name.toLowerCase();
        if (material.source === 'recipe') {
          recipeMaterialNames.add(normalizedName);
          if (
            typeof material.craftedBy !== 'string'
            || !findProfessionByName(professions, material.craftedBy)
          ) {
            throw new Error(
              `Recipe material "${material.name}" has an invalid craftedBy profession.`,
            );
          }
          const craftedBy = findProfessionByName(professions, material.craftedBy);
          const targetRecipe =
            recipeByName.get(normalizedName)
            || existingRecipes.find(
              (recipe) =>
                recipe.name.toLowerCase() === normalizedName
                && recipe.professionId === craftedBy.id,
            );
          if (!targetRecipe) {
            throw new Error(
              `Recipe material "${material.name}" does not exist for profession "${craftedBy.id}".`,
            );
          }
          if (targetRecipe.professionId !== craftedBy.id) {
            throw new Error(
              `Recipe material "${material.name}" says it is crafted by "${material.craftedBy}", but its exported recipe is "${targetRecipe.professionId}".`,
            );
          }
          continue;
        }

        let source;
        if (material.source === 'drop') {
          source = { type: 'drop' };
        } else if (material.source === 'vendor') {
          source = { type: 'vendor' };
        } else if (material.source === 'disenchant') {
          source = { type: 'profession', professionId: 'enchanting' };
        } else if (material.source === 'gathering') {
          const professionId = GATHERING_PROFESSION_BY_MATERIAL[material.name];
          if (!professionId) {
            throw new Error(
              `No gathering profession mapping exists for material "${material.name}".`,
            );
          }
          source = { type: 'profession', professionId };
        } else {
          throw new Error(
            `Material "${material.name}" has unsupported source "${material.source}".`,
          );
        }

        const existingRecipe = existingRecipes.find(
          (recipe) => recipe.name.toLowerCase() === normalizedName,
        );
        if (recipeByName.has(normalizedName) || existingRecipe) {
          recipeMaterialNames.add(normalizedName);
          continue;
        }

        if (!findProfessionById(professions, source.professionId || '')) {
          if (source.professionId) {
            throw new Error(
              `Material "${material.name}" refers to missing profession "${source.professionId}".`,
            );
          }
        }

        const existing = materialByName.get(normalizedName);
        if (existing) {
          addSource(existing.sources, source);
        } else {
          materialByName.set(normalizedName, {
            id: slugify(material.name),
            name: material.name,
            sources: [source],
          });
        }
      }
    }
  }

  return { materialByName, recipeMaterialNames };
}

function validateExistingData(materials, recipes) {
  const materialIds = new Map();
  const recipeIds = new Map();

  for (const material of materials) {
    if (materialIds.has(material.id)) {
      throw new Error(`Existing material ID "${material.id}" is duplicated.`);
    }
    materialIds.set(material.id, material);
  }
  for (const recipe of recipes) {
    if (recipeIds.has(recipe.id)) {
      throw new Error(`Existing recipe ID "${recipe.id}" is duplicated.`);
    }
    recipeIds.set(recipe.id, recipe);
  }

}

function mergeMaterials(materialByName, existingMaterials, recipeMaterialNames) {
  const merged = existingMaterials.filter(
    (material) => !recipeMaterialNames.has(material.name.toLowerCase()),
  );
  const existingByName = new Map(
    merged.map((material) => [material.name.toLowerCase(), material]),
  );
  const existingById = new Map(merged.map((material) => [material.id, material]));
  let added = 0;
  let updated = 0;

  for (const [normalizedName, importedMaterial] of materialByName) {
    const existing = existingByName.get(normalizedName);
    if (existing) {
      if (existing.id !== importedMaterial.id) {
        throw new Error(
          `Existing material "${existing.name}" has ID "${existing.id}", but exported ID is "${importedMaterial.id}".`,
        );
      }
      for (const source of importedMaterial.sources) {
        addSource(existing.sources, source);
      }
      updated += 1;
      continue;
    }

    const idCollision = existingById.get(importedMaterial.id);
    if (idCollision) {
      throw new Error(
        `Material ID "${importedMaterial.id}" is already used by "${idCollision.name}".`,
      );
    }

    merged.push(importedMaterial);
    existingByName.set(normalizedName, importedMaterial);
    existingById.set(importedMaterial.id, importedMaterial);
    added += 1;
  }

  merged.sort((left, right) => left.name.localeCompare(right.name));
  return { merged, added, updated };
}

function getRecipeTarget(recipeName, craftedBy, recipeByName, existingRecipes) {
  const normalizedName = recipeName.toLowerCase();
  const exportedRecipe = recipeByName.get(normalizedName);
  if (exportedRecipe) {
    if (exportedRecipe.professionId !== craftedBy.id) {
      throw new Error(
        `Recipe material "${recipeName}" says it is crafted by "${craftedBy.name}", but exported recipe is "${exportedRecipe.professionId}".`,
      );
    }
    return exportedRecipe;
  }

  const existingRecipe = existingRecipes.find(
    (recipe) =>
      recipe.name.toLowerCase() === normalizedName
      && recipe.professionId === craftedBy.id,
  );
  if (!existingRecipe) {
    throw new Error(
      `Recipe material "${recipeName}" does not exist for profession "${craftedBy.id}".`,
    );
  }
  return existingRecipe;
}

function getRecipeByName(recipeName, recipeByName, existingRecipes) {
  const normalizedName = recipeName.toLowerCase();
  const exportedRecipe = recipeByName.get(normalizedName);
  if (exportedRecipe) {
    return exportedRecipe;
  }

  const matches = existingRecipes.filter(
    (recipe) => recipe.name.toLowerCase() === normalizedName,
  );
  if (matches.length !== 1) {
    throw new Error(
      `Recipe "${recipeName}" must match exactly one existing recipe.`,
    );
  }
  return matches[0];
}

function orderExportedRecipes(recipes, recipeByName, existingRecipes, professions) {
  const visiting = new Set();
  const visited = new Set();
  const ordered = [];

  function visit(recipe) {
    if (visited.has(recipe.id)) {
      return;
    }
    if (visiting.has(recipe.id)) {
      throw new Error(`Recipe dependency cycle includes "${recipe.name}".`);
    }

    visiting.add(recipe.id);
    for (const material of recipe.materials) {
      if (material.source !== 'recipe') {
        continue;
      }
      const craftedBy = findProfessionByName(professions, material.craftedBy);
      const target = getRecipeTarget(
        material.name,
        craftedBy,
        recipeByName,
        existingRecipes,
      );
      if (target && recipeByName.has(target.name.toLowerCase())) {
        visit(target);
      }
    }
    visiting.delete(recipe.id);
    visited.add(recipe.id);
    ordered.push(recipe);
  }

  for (const recipe of recipes) {
    visit(recipe);
  }
  return ordered;
}

function mergeRecipes(
  exportedRecipes,
  recipeByName,
  existingRecipes,
  materialByName,
  recipeMaterialNames,
  professions,
) {
  const merged = [...existingRecipes];
  const existingByNameAndProfession = new Map(
    existingRecipes.map((recipe) => [
      `${recipe.name.toLowerCase()}|${recipe.professionId}`,
      recipe,
    ]),
  );
  const existingById = new Map(existingRecipes.map((recipe) => [recipe.id, recipe]));
  const idMigrations = new Map();
  const ordered = orderExportedRecipes(
    exportedRecipes,
    recipeByName,
    existingRecipes,
    professions,
  );
  let added = 0;
  let updated = 0;

  for (const exportedRecipe of exportedRecipes) {
    const key = `${exportedRecipe.name.toLowerCase()}|${exportedRecipe.professionId}`;
    const existing = existingByNameAndProfession.get(key);
    if (existing && existing.id !== exportedRecipe.id) {
      const idCollision = existingById.get(exportedRecipe.id);
      if (idCollision && idCollision !== existing) {
        throw new Error(
          `Recipe ID "${exportedRecipe.id}" is already used by "${idCollision.name}".`,
        );
      }
      idMigrations.set(existing.id, exportedRecipe.id);
    }
  }

  for (const exportedRecipe of ordered) {
    const key = `${exportedRecipe.name.toLowerCase()}|${exportedRecipe.professionId}`;
    const existing = existingByNameAndProfession.get(key);
    const idCollision = existingById.get(exportedRecipe.id);
    if (idCollision && idCollision !== existing) {
      throw new Error(
        `Recipe ID "${exportedRecipe.id}" is already used by "${idCollision.name}".`,
      );
    }

    const convertedMaterials = [];
    const seenIds = new Set();
    for (const material of exportedRecipe.materials) {
      let ingredientId;
      if (material.source === 'recipe') {
        const craftedBy = findProfessionByName(professions, material.craftedBy);
        const target = getRecipeTarget(
          material.name,
          craftedBy,
          recipeByName,
          existingRecipes,
        );
        ingredientId = target.id;
      } else {
        if (recipeMaterialNames.has(material.name.toLowerCase())) {
          ingredientId = getRecipeByName(
            material.name,
            recipeByName,
            existingRecipes,
          ).id;
        } else {
          const materialEntry = materialByName.get(material.name.toLowerCase());
          if (!materialEntry) {
            throw new Error(
              `Material "${material.name}" is missing from the imported material set.`,
            );
          }
          ingredientId = materialEntry.id;
        }
      }
      ingredientId = idMigrations.get(ingredientId) || ingredientId;

      if (seenIds.has(ingredientId)) {
        throw new Error(
          `Recipe "${exportedRecipe.name}" lists ingredient "${material.name}" more than once.`,
        );
      }
      seenIds.add(ingredientId);
      convertedMaterials.push({
        materialId: ingredientId,
        quantity: material.count,
      });
    }

    const convertedRecipe = {
      id: exportedRecipe.id,
      professionId: exportedRecipe.professionId,
      name: exportedRecipe.name,
      category: exportedRecipe.category,
      yield: exportedRecipe.yield,
      materials: convertedMaterials,
    };
    if (existing?.sources) {
      convertedRecipe.sources = existing.sources;
    }

    if (existing) {
      const index = merged.indexOf(existing);
      merged[index] = convertedRecipe;
      existingByNameAndProfession.set(key, convertedRecipe);
      existingById.delete(existing.id);
      existingById.set(convertedRecipe.id, convertedRecipe);
      updated += 1;
    } else {
      merged.push(convertedRecipe);
      existingByNameAndProfession.set(key, convertedRecipe);
      existingById.set(convertedRecipe.id, convertedRecipe);
      added += 1;
    }
  }

  for (const recipe of merged) {
    for (const material of recipe.materials) {
      material.materialId = idMigrations.get(material.materialId) || material.materialId;
    }
  }

  merged.sort((left, right) => left.name.localeCompare(right.name));
  return { merged, added, updated };
}

function importRecipes(argv) {
  const args = parseArgs(argv);

  if (Object.hasOwn(args, 'help')) {
    usage();
    return;
  }

  const game = getOptionalArg(args, ['game']);
  const sourceInput = getOptionalArg(args, ['source', 'source-file']);
  const dryRunInput = getOptionalArg(args, ['dryRun', 'dry-run']);
  if (dryRunInput && dryRunInput !== 'true' && dryRunInput !== 'false') {
    throw new Error('--dry-run must be "true" or "false".');
  }
  const dryRun = dryRunInput === 'true';

  const projectDirectory = path.resolve(__dirname, '..');
  const sourcePath = sourceInput
    ? path.resolve(sourceInput)
    : path.join(
      projectDirectory,
      'WoWAddons',
      'Forever',
      'RecipeExporter',
      'data',
      'recipes.json',
    );
  const gameDirectory = resolveGameDirectory(game);
  const resolvedGame = path.basename(gameDirectory);
  const professions = readJsonArray(gameDirectory, 'professions.json');
  const existingMaterials = readJsonArray(gameDirectory, 'materials.json');
  const existingRecipes = readJsonArray(gameDirectory, 'recipes.json');
  const exportedRecipes = readExportedRecipes(sourcePath);

  validateExistingData(existingMaterials, existingRecipes);
  const { recipes: parsedRecipes, recipeByName } = parseExportedRecipes(
    exportedRecipes,
    professions,
  );
  const materialResult = collectMaterialSources(
    exportedRecipes,
    professions,
    recipeByName,
    existingRecipes,
  );
  const materialByName = materialResult.materialByName;
  const recipeMaterialNames = materialResult.recipeMaterialNames;
  const mergedMaterialResult = mergeMaterials(
    materialByName,
    existingMaterials,
    recipeMaterialNames,
  );
  const recipeResult = mergeRecipes(
    parsedRecipes,
    recipeByName,
    existingRecipes,
    materialByName,
    recipeMaterialNames,
    professions,
  );

  if (!dryRun) {
    writeJsonArray(gameDirectory, 'materials.json', mergedMaterialResult.merged);
    writeJsonArray(gameDirectory, 'recipes.json', recipeResult.merged);
  }

  const action = dryRun ? 'Validated' : 'Imported';
  console.log(
    `${action} ${parsedRecipes.length} recipes into game "${resolvedGame}". `
    + `Materials: ${mergedMaterialResult.added} added, ${mergedMaterialResult.updated} updated. `
    + `Recipes: ${recipeResult.added} added, ${recipeResult.updated} updated.`,
  );
}

try {
  importRecipes(process.argv.slice(2));
} catch (error) {
  printError(error);
}

const {
  findById,
  findByIdIgnoringCase,
  findByNameIgnoringCase,
  getArg,
  getOptionalArg,
  parseArgs,
  parseMaterials,
  parsePositiveInteger,
  printError,
  readJsonArray,
  resolveGameDirectory,
  slugify,
  writeJsonArray,
} = require('./admin-data-utils');
const path = require('node:path');

function usage() {
  console.log(
    [
      'Usage:',
      '  node add-recipe.js [--game <game>] --professionId <id> --name <name>',
      '    --category <category> [--minYield <number>] [--maxYield <number>]',
      '    --materials "<quantity> <material name>, <quantity> <material name>"',
      '',
      'Omitted yields default to 1.',
      '',
      'Example:',
      '  node add-recipe.js --game wow-forever --professionId blacksmithing',
      '    --name "Copper Chain" --category "Armor" --minYield 1 --maxYield 2',
      '    --materials "1 Copper Ore, 1 Tin Ore"',
    ].join('\n'),
  );
}

function addRecipe(argv) {
  const args = parseArgs(argv);

  if (Object.hasOwn(args, 'help')) {
    usage();
    return;
  }

  const game = getOptionalArg(args, ['game']);
  const professionInput = getArg(args, ['professionId', 'profession-id']);
  const name = getArg(args, ['name']);
  const category = getArg(args, ['category']);
  const minYieldInput = getOptionalArg(args, ['minYield', 'min-yield']);
  const maxYieldInput = getOptionalArg(args, ['maxYield', 'max-Yield', 'max-yield']);
  const materialsInput = getArg(args, ['materials']);

  const gameDirectory = resolveGameDirectory(game);
  const resolvedGame = path.basename(gameDirectory);
  const professions = readJsonArray(gameDirectory, 'professions.json');
  const materials = readJsonArray(gameDirectory, 'materials.json');
  const recipes = readJsonArray(gameDirectory, 'recipes.json');

  const profession = findByIdIgnoringCase(professions, professionInput);
  if (!profession) {
    throw new Error(`Profession "${professionInput}" does not exist in game "${resolvedGame}".`);
  }

  const duplicateRecipe = recipes.find(
    (recipe) =>
      recipe.professionId === profession.id &&
      recipe.name.toLowerCase() === name.toLowerCase(),
  );
  if (duplicateRecipe) {
    throw new Error(
      `Recipe "${name}" already exists for profession "${profession.id}".`,
    );
  }

  const id = slugify(name);
  if (findById(recipes, id)) {
    throw new Error(`Recipe ID "${id}" already exists in game "${resolvedGame}".`);
  }

  const minYield = minYieldInput
    ? parsePositiveInteger(minYieldInput, 'minYield')
    : 1;
  const maxYield = maxYieldInput
    ? parsePositiveInteger(maxYieldInput, 'maxYield')
    : 1;
  if (maxYield < minYield) {
    throw new Error('maxYield must be greater than or equal to minYield.');
  }

  const recipeMaterials = parseMaterials(materialsInput, materials, recipes);
  recipes.push({
    id,
    professionId: profession.id,
    name,
    category,
    yield: {
      min: minYield,
      max: maxYield,
    },
    materials: recipeMaterials,
  });
  recipes.sort((left, right) => left.name.localeCompare(right.name));

  writeJsonArray(gameDirectory, 'recipes.json', recipes);
  console.log(`Added recipe "${name}" to game "${resolvedGame}".`);
}

try {
  addRecipe(process.argv.slice(2));
} catch (error) {
  printError(error);
}

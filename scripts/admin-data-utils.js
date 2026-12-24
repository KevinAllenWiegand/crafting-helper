const fs = require('node:fs');
const path = require('node:path');

function parseArgs(argv) {
  const args = {};

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (!argument.startsWith('--')) {
      throw new Error(`Unexpected argument "${argument}". Use --name value.`);
    }

    const equalsIndex = argument.indexOf('=');
    const name = equalsIndex === -1 ? argument.slice(2) : argument.slice(2, equalsIndex);
    const inlineValue = equalsIndex === -1 ? undefined : argument.slice(equalsIndex + 1);

    if (!name) {
      throw new Error('Argument names cannot be empty.');
    }

    if (Object.hasOwn(args, name)) {
      throw new Error(`Argument "--${name}" was provided more than once.`);
    }

    if (inlineValue !== undefined) {
      args[name] = inlineValue;
      continue;
    }

    if (name === 'help') {
      args[name] = true;
      continue;
    }

    if (index + 1 >= argv.length || argv[index + 1].startsWith('--')) {
      throw new Error(`Argument "--${name}" requires a value.`);
    }

    args[name] = argv[index + 1];
    index += 1;
  }

  return args;
}

function getArg(args, names, label = names[0]) {
  for (const name of names) {
    if (Object.hasOwn(args, name)) {
      const value = args[name].trim();
      if (!value) {
        throw new Error(`"${label}" cannot be empty.`);
      }
      return value;
    }
  }

  throw new Error(`Missing required argument "--${label}".`);
}

function getOptionalArg(args, names) {
  for (const name of names) {
    if (Object.hasOwn(args, name)) {
      const value = args[name].trim();
      if (!value) {
        throw new Error(`"${names[0]}" cannot be empty.`);
      }
      return value;
    }
  }

  return undefined;
}

function resolveGameDirectory(game) {
  const projectDirectory = path.resolve(__dirname, '..');
  const gameDataDirectory = path.join(projectDirectory, 'src', 'assets', 'game-data');

  if (game === undefined) {
    const gameFolders = fs
      .readdirSync(gameDataDirectory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);

    if (gameFolders.length !== 1) {
      throw new Error(
        `--game is required because src/assets/game-data contains ${gameFolders.length} game folders.`,
      );
    }

    game = gameFolders[0];
  }

  if (!/^[a-z0-9_-]+$/i.test(game)) {
    throw new Error('Game must be a folder name containing only letters, numbers, hyphens, and underscores.');
  }

  const gameDirectory = path.join(gameDataDirectory, game);
  if (!fs.existsSync(gameDirectory) || !fs.statSync(gameDirectory).isDirectory()) {
    throw new Error(`Game folder "${game}" does not exist under src/assets/game-data.`);
  }

  return gameDirectory;
}

function readJsonArray(gameDirectory, fileName) {
  const filePath = path.join(gameDirectory, fileName);
  let parsed;

  try {
    parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Could not read ${fileName}: ${error.message}`);
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`${fileName} must contain a JSON array.`);
  }

  return parsed;
}

function writeJsonArray(gameDirectory, fileName, entries) {
  const filePath = path.join(gameDirectory, fileName);
  fs.writeFileSync(filePath, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
}

function slugify(value) {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!slug) {
    throw new Error(`Cannot create an ID from "${value}".`);
  }

  return slug;
}

function parsePositiveInteger(value, label) {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(`"${label}" must be a positive integer.`);
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`"${label}" is too large.`);
  }

  return parsed;
}

function findById(entries, id) {
  return entries.find((entry) => entry.id === id);
}

function findByIdIgnoringCase(entries, id) {
  const normalizedId = id.toLowerCase();
  return entries.find((entry) => entry.id.toLowerCase() === normalizedId);
}

function findByNameIgnoringCase(entries, name) {
  const normalizedName = name.toLowerCase();
  return entries.find((entry) => entry.name.toLowerCase() === normalizedName);
}

function parseMaterials(value, materials, recipes) {
  const entries = value.split(',').map((entry) => entry.trim());
  if (entries.some((entry) => !entry)) {
    throw new Error('Materials must be a comma-separated list such as "1 Copper Ore, 1 Tin Ore".');
  }

  const materialByName = new Map(
    materials.map((material) => [material.name.toLowerCase(), material]),
  );
  const recipeByName = new Map(
    recipes.map((recipe) => [recipe.name.toLowerCase(), recipe]),
  );
  const seenMaterialIds = new Set();

  return entries.map((entry) => {
    const match = /^([1-9]\d*)\s+(.+)$/.exec(entry);
    if (!match) {
      throw new Error(`Invalid material "${entry}". Use "<quantity> <material name>".`);
    }

    const quantity = parsePositiveInteger(match[1], `quantity for "${match[2]}"`);
    const ingredientName = match[2].trim();
    const normalizedName = ingredientName.toLowerCase();
    const material = materialByName.get(normalizedName);
    const recipe = recipeByName.get(normalizedName);

    if (material && recipe) {
      throw new Error(
        `Ingredient "${ingredientName}" exists as both a material and a recipe.`,
      );
    }

    const ingredient = material || recipe;
    if (!ingredient) {
      throw new Error(
        `Ingredient "${ingredientName}" does not exist as a material or recipe in this game.`,
      );
    }

    if (seenMaterialIds.has(ingredient.id)) {
      throw new Error(`Ingredient "${ingredientName}" was listed more than once.`);
    }

    seenMaterialIds.add(ingredient.id);
    return { materialId: ingredient.id, quantity };
  });
}

function parseSources(value, professions) {
  const entries = value.split(',').map((entry) => entry.trim());
  if (entries.some((entry) => !entry)) {
    throw new Error('Sources must be a comma-separated list such as "drop, profession:skinning".');
  }

  const professionById = new Map(
    professions.map((profession) => [profession.id.toLowerCase(), profession]),
  );
  const seenSources = new Set();

  return entries.map((entry) => {
    let source;

    if (entry.toLowerCase() === 'drop') {
      source = { type: 'drop' };
    } else if (entry.toLowerCase() === 'vendor') {
      source = { type: 'vendor' };
    } else {
      const match = /^profession:(.+)$/i.exec(entry);
      if (!match) {
        throw new Error(`Invalid source "${entry}". Use "drop", "vendor" or "profession:<professionId>".`);
      }

      const professionId = match[1].trim();
      const profession = professionById.get(professionId.toLowerCase());
      if (!profession) {
        throw new Error(`Profession "${professionId}" does not exist in this game.`);
      }

      source = { type: 'profession', professionId: profession.id };
    }

    const sourceKey = JSON.stringify(source);
    if (seenSources.has(sourceKey)) {
      throw new Error(`Source "${entry}" was listed more than once.`);
    }

    seenSources.add(sourceKey);
    return source;
  });
}

function printError(error) {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
}

module.exports = {
  findById,
  findByIdIgnoringCase,
  findByNameIgnoringCase,
  getArg,
  getOptionalArg,
  parseArgs,
  parseMaterials,
  parsePositiveInteger,
  parseSources,
  printError,
  readJsonArray,
  resolveGameDirectory,
  slugify,
  writeJsonArray,
};

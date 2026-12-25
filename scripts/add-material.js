const {
  findById,
  findByNameIgnoringCase,
  getArg,
  getOptionalArg,
  parseArgs,
  parseSources,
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
      '  node add-material.js [--game <game>] --name <name> --source <sources>',
      '',
      'Sources are comma-separated. Use "drop", "vendor" or "profession:<professionId>".',
      'Example:',
      '  node add-material.js --game wow-forever --name "Copper Ore"',
      '    --source "drop, vendor, profession:skinning"',
    ].join('\n'),
  );
}

function addMaterial(argv) {
  const args = parseArgs(argv);

  if (Object.hasOwn(args, 'help')) {
    usage();
    return;
  }

  const game = getOptionalArg(args, ['game']);
  const name = getArg(args, ['name']);
  const sourceInput = getArg(args, ['source', 'sources']);

  const gameDirectory = resolveGameDirectory(game);
  const resolvedGame = path.basename(gameDirectory);
  const professions = readJsonArray(gameDirectory, 'professions.json');
  const materials = readJsonArray(gameDirectory, 'materials.json');

  if (findByNameIgnoringCase(materials, name)) {
    throw new Error(`Material "${name}" already exists in game "${resolvedGame}".`);
  }

  const id = slugify(name);
  if (findById(materials, id)) {
    throw new Error(`Material ID "${id}" already exists in game "${resolvedGame}".`);
  }

  const sources = parseSources(sourceInput, professions);
  materials.push({
    id,
    name,
    sources,
  });
  materials.sort((left, right) => left.name.localeCompare(right.name));

  writeJsonArray(gameDirectory, 'materials.json', materials);
  console.log(`Added material "${name}" to game "${resolvedGame}".`);
}

try {
  addMaterial(process.argv.slice(2));
} catch (error) {
  printError(error);
}

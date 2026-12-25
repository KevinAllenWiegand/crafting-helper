const fs = require('fs');
const path = require('path');

const INPUT_PATH = path.join(__dirname, 'RecipeExporter.lua');
const VENDOR_LIST_PATH = path.join(__dirname, 'vendor-items.json');
const GATHERED_LIST_PATH = path.join(__dirname, 'gathered-items.json');
const OUTPUT_PATH = path.join(__dirname, 'recipes.json');

function loadVendorItems(filePath) {
  const items = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return new Set(items.map((name) => name.trim()));
}

function loadGatheredAndDisenchantItems(filePath) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const disenchantSet = new Set((raw.disenchant || []).map((name) => name.trim()));
  const gatherMap = new Map();

  for (const [skill, items] of Object.entries(raw)) {
    if (skill === 'disenchant') continue;
    for (const name of items) {
      gatherMap.set(name.trim(), skill);
    }
  }

  return { gatherMap, disenchantSet };
}

function parseLuaTable(luaText) {
  const startIndex = luaText.indexOf('{');
  if (startIndex === -1) throw new Error('Could not find a Lua table in the input file.');

  let src = luaText.slice(startIndex);
  let pos = 0;

  function skipWhitespaceAndComments() {
    while (pos < src.length) {
      if (/\s/.test(src[pos])) pos++;
      else if (src[pos] === '-' && src[pos + 1] === '-') {
        while (pos < src.length && src[pos] !== '\n') pos++;
      } else break;
    }
  }

  function parseString() {
    const quote = src[pos++];
    let str = '';
    while (pos < src.length) {
      const ch = src[pos++];
      if (ch === '\\') {
        const next = src[pos++];
        if (next === 'n') str += '\n';
        else if (next === 'r') str += '\r';
        else if (next === 't') str += '\t';
        else str += next;
      } else if (ch === quote) return str;
      else str += ch;
    }
    throw new Error('Unterminated string in Lua file');
  }

  function parseNumber() {
    const match = src.slice(pos).match(/^-?\d+(\.\d+)?/);
    if (!match) throw new Error(`Expected number at position ${pos}`);
    pos += match[0].length;
    return Number(match[0]);
  }

  function parseIdentifier() {
    const match = src.slice(pos).match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (!match) throw new Error(`Expected identifier at position ${pos}`);
    pos += match[0].length;
    return match[0];
  }

  function parseValue() {
    skipWhitespaceAndComments();
    const ch = src[pos];
    if (ch === '{') return parseObjectOrArray();
    if (ch === '"' || ch === "'") return parseString();
    if (ch === '-' || /\d/.test(ch)) return parseNumber();

    const ident = parseIdentifier();
    if (ident === 'true') return true;
    if (ident === 'false') return false;
    if (ident === 'nil') return null;
    return ident;
  }

  function parseObjectOrArray() {
    pos++;
    const obj = {};
    const arr = [];
    let isArray = true;

    while (pos < src.length) {
      skipWhitespaceAndComments();
      if (src[pos] === '}') {
        pos++;
        break;
      }

      if (src[pos] === '[') {
        isArray = false;
        pos++;
        skipWhitespaceAndComments();
        const key = parseValue();
        skipWhitespaceAndComments();
        if (src[pos] !== ']') throw new Error(`Expected ']' at position ${pos}`);
        pos++;
        skipWhitespaceAndComments();
        if (src[pos] !== '=') throw new Error(`Expected '=' at position ${pos}`);
        pos++;
        obj[key] = parseValue();
      } else {
        const lookahead = src.slice(pos).match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=/);
        if (lookahead) {
          isArray = false;
          const key = lookahead[1];
          pos += lookahead[0].length;
          obj[key] = parseValue();
        } else {
          arr.push(parseValue());
        }
      }

      skipWhitespaceAndComments();
      if (src[pos] === ',' || src[pos] === ';') pos++;
    }

    return isArray ? arr : obj;
  }

  return parseValue();
}

try {
  const vendorItems = loadVendorItems(VENDOR_LIST_PATH);
  const { gatherMap, disenchantSet } = loadGatheredAndDisenchantItems(GATHERED_LIST_PATH);
  const luaContent = fs.readFileSync(INPUT_PATH, 'utf8');
  const parsedData = parseLuaTable(luaContent);

  // 1. Map all crafted recipe outputs -> profession name
  const craftedOutputs = new Map();
  for (const [profName, recipes] of Object.entries(parsedData)) {
    for (const item of recipes) {
      craftedOutputs.set(item.recipe, profName);
    }
  }

  const dropMaterials = new Set();

  // 2. Tag every material
  for (const recipes of Object.values(parsedData)) {
    for (const item of recipes) {
      item.materials = item.materials.map((mat) => {
        if (craftedOutputs.has(mat.name)) {
          return {
            ...mat,
            source: 'recipe',
            craftedBy: craftedOutputs.get(mat.name)
          };
        }
        if (vendorItems.has(mat.name)) {
          return {
            ...mat,
            source: 'vendor'
          };
        }
        if (gatherMap.has(mat.name)) {
          return {
            ...mat,
            source: 'gathering',
            gatherSkill: gatherMap.get(mat.name)
          };
        }
        if (disenchantSet.has(mat.name)) {
          return {
            ...mat,
            source: 'disenchant'
          };
        }

        dropMaterials.add(mat.name);
        return {
          ...mat,
          source: 'drop'
        };
      });
    }
  }

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(parsedData, null, 2), 'utf8');
  console.log(`Successfully converted recipes to ${OUTPUT_PATH}`);
  console.log(`Unique drop materials (${dropMaterials.size}):`);
  console.log([...dropMaterials].sort().join(', '));
} catch (err) {
  console.error('Failed to convert RecipeExporter.lua:', err.message);
  process.exit(1);
}

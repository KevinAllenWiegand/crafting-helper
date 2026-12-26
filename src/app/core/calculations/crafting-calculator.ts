import {
  CraftingCalculation, CraftingSelection, GameDataset, MaterialRequirement,
  PreCraftRequirement, QuantityRange, Recipe
} from '../models/game-data.models';

interface Demand {
  min: number;
  max: number;
}

export function calculateCraftingList(
  selections: CraftingSelection[],
  dataset: GameDataset,
  ownedPreCrafts: Readonly<Record<string, number>> = {}
): CraftingCalculation {
  const recipes = new Map(dataset.recipes.map(recipe => [recipe.id, recipe]));
  const materials = new Map(dataset.materials.map(material => [material.id, material]));
  const professions = new Map(dataset.professions.map(profession => [profession.id, profession]));
  const demand = new Map<string, Demand>();
  const finalIds = new Set(selections.map(selection => selection.recipeId));
  const depthMemo = new Map<string, number>();
  const visiting = new Set<string>();
  const hasGatheringSource = (recipe: Recipe): boolean =>
    recipe.sources?.some(source =>
      source.type === 'profession'
      && professions.get(String(source['professionId']))?.type === 'gathering'
    ) ?? false;

  const getDepth = (recipeId: string): number => {
    const cached = depthMemo.get(recipeId);
    if (cached !== undefined) return cached;
    if (visiting.has(recipeId)) throw new Error(`Circular recipe dependency detected at "${recipes.get(recipeId)?.name ?? recipeId}".`);
    visiting.add(recipeId);
    const recipe = recipes.get(recipeId);
    if (!recipe) throw new Error(`Recipe "${recipeId}" was not found.`);
    let depth = 0;
    if (hasGatheringSource(recipe)) {
      depthMemo.set(recipeId, depth);
      visiting.delete(recipeId);
      return depth;
    }
    for (const ingredient of recipe.materials) {
      if (recipes.has(ingredient.materialId)) {
        depth = Math.max(depth, getDepth(ingredient.materialId) + 1);
      }
    }
    visiting.delete(recipeId);
    depthMemo.set(recipeId, depth);
    return depth;
  };

  try {
    // Validate the complete reachable dependency graph before doing any arithmetic.
    for (const selection of selections) {
      if (!recipes.has(selection.recipeId)) throw new Error(`Recipe "${selection.recipeId}" was not found.`);
      if (!Number.isInteger(selection.quantity) || selection.quantity < 1) {
        throw new Error('Crafting quantities must be positive whole numbers.');
      }
      getDepth(selection.recipeId);
      addDemand(demand, selection.recipeId, selection.quantity, selection.quantity);
    }

    // Process parent recipes before their dependencies. This ensures shared demand
    // is combined before a dependency's variable-yield craft count is rounded.
    const ordered = topologicalParentFirst([...demand.keys()], recipes, hasGatheringSource);
    const preCraftMap = new Map<string, {
      min: number;
      max: number;
      maximumMin: number;
      maximumMax: number;
      depth: number;
    }>();
    const materialMap = new Map<string, Demand>();

    for (const recipeId of ordered) {
      const recipe = recipes.get(recipeId)!;
      const required = demand.get(recipeId);
      if (!required) continue;

      if (hasGatheringSource(recipe)) {
        const current = materialMap.get(recipeId) ?? { min: 0, max: 0 };
        current.min += required.min;
        current.max += required.max;
        materialMap.set(recipeId, current);
        continue;
      }

      const maximumMin = Math.ceil(required.min / recipe.yield.max);
      const maximumMax = Math.ceil(required.max / recipe.yield.min);
      const owned = !finalIds.has(recipeId) ? ownedPreCrafts[recipeId] ?? 0 : 0;
      const craftMin = Math.max(0, maximumMin - owned);
      const craftMax = Math.max(0, maximumMax - owned);

      if (!finalIds.has(recipeId)) {
        const existing = preCraftMap.get(recipeId) ?? {
          min: 0,
          max: 0,
          maximumMin: 0,
          maximumMax: 0,
          depth: depthMemo.get(recipeId) ?? 0
        };
        existing.min += craftMin;
        existing.max += craftMax;
        existing.maximumMin += maximumMin;
        existing.maximumMax += maximumMax;
        preCraftMap.set(recipeId, existing);
      }

      for (const ingredient of recipe.materials) {
        const ingredientMin = ingredient.quantity * craftMin;
        const ingredientMax = ingredient.quantity * craftMax;
        const ingredientRecipe = recipes.get(ingredient.materialId);
        if (ingredientRecipe && !hasGatheringSource(ingredientRecipe)) {
          addDemand(demand, ingredient.materialId, ingredientMin, ingredientMax);
        } else {
          const current = materialMap.get(ingredient.materialId) ?? { min: 0, max: 0 };
          current.min += ingredientMin;
          current.max += ingredientMax;
          materialMap.set(ingredient.materialId, current);
        }
      }
    }

    const preCrafts: PreCraftRequirement[] = [...preCraftMap.entries()]
      .map(([recipeId, quantity]) => {
        const recipe = recipes.get(recipeId)!;
        const profession = professions.get(recipe.professionId);
        if (!profession) throw new Error(`Profession "${recipe.professionId}" for "${recipe.name}" was not found.`);
        return {
          recipe,
          profession,
          quantity: { min: quantity.min, max: quantity.max },
          maximum: { min: quantity.maximumMin, max: quantity.maximumMax },
          depth: quantity.depth
        };
      })
      .sort((a, b) => b.depth - a.depth || a.profession.sortOrder - b.profession.sortOrder || a.recipe.name.localeCompare(b.recipe.name));

    const materialRequirements: MaterialRequirement[] = [...materialMap.entries()]
      .map(([materialId, quantity]) => {
        const material = materials.get(materialId);
        if (!material) throw new Error(`Material "${materialId}" was referenced but is not defined in the material dataset.`);
        return { material, quantity };
      })
      .sort((a, b) => a.material.name.localeCompare(b.material.name));

    return { preCrafts, materials: materialRequirements };
  } catch (error) {
    return { preCrafts: [], materials: [], error: error instanceof Error ? error.message : 'Unable to calculate crafting requirements.' };
  }
}

function addDemand(map: Map<string, Demand>, id: string, min: number, max: number): void {
  const current = map.get(id) ?? { min: 0, max: 0 };
  current.min += min;
  current.max += max;
  map.set(id, current);
}

function topologicalParentFirst(
  rootIds: string[],
  recipes: Map<string, Recipe>,
  hasGatheringSource: (recipe: Recipe) => boolean
): string[] {
  const reachable = new Set<string>();
  const collect = (id: string): void => {
    if (reachable.has(id)) return;
    reachable.add(id);
    const recipe = recipes.get(id);
    if (!recipe) return;
    if (hasGatheringSource(recipe)) return;
    for (const ingredient of recipe.materials) {
      if (recipes.has(ingredient.materialId)) collect(ingredient.materialId);
    }
  };
  rootIds.forEach(collect);

  const indegree = new Map([...reachable].map(id => [id, 0]));
  for (const id of reachable) {
    const recipe = recipes.get(id)!;
    if (hasGatheringSource(recipe)) continue;
    for (const ingredient of recipe.materials) {
      if (reachable.has(ingredient.materialId)) {
        indegree.set(ingredient.materialId, (indegree.get(ingredient.materialId) ?? 0) + 1);
      }
    }
  }

  const queue = [...reachable].filter(id => indegree.get(id) === 0);
  const ordered: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    ordered.push(id);
    for (const ingredient of recipes.get(id)!.materials) {
      if (!reachable.has(ingredient.materialId)) continue;
      const next = (indegree.get(ingredient.materialId) ?? 0) - 1;
      indegree.set(ingredient.materialId, next);
      if (next === 0) queue.push(ingredient.materialId);
    }
  }
  if (ordered.length !== reachable.size) throw new Error('Circular recipe dependency detected.');
  return ordered;
}

export function formatRange(range: QuantityRange): string {
  return range.min === range.max ? `${range.min}` : `${range.min}–${range.max}`;
}
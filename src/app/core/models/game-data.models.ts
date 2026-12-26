export type ProfessionType = 'crafting' | 'gathering';

export interface Profession {
  id: string;
  name: string;
  type: ProfessionType;
  sortOrder: number;
}

export interface YieldRange {
  min: number;
  max: number;
}

export interface RecipeIngredient {
  materialId: string;
  quantity: number;
}

export interface Recipe {
  id: string;
  professionId: string;
  name: string;
  category: string;
  yield: YieldRange;
  materials: RecipeIngredient[];
  sources?: MaterialSource[];
}

export type MaterialSource =
  | { type: 'profession'; professionId: string; location?: string; [extra: string]: unknown }
  | { type: 'vendor'; vendorName?: string; location?: string; [extra: string]: unknown }
  | { type: 'drop'; droppedBy?: string[]; location?: string; [extra: string]: unknown }
  | { type: string; [extra: string]: unknown };

export interface Material {
  id: string;
  name: string;
  sources: MaterialSource[];
}

export interface GameSettings {
  itemSearchUrlTemplate: string;
}

export interface GameDataset {
  gameId: string;
  gameName: string;
  settings: GameSettings;
  professions: Profession[];
  recipes: Recipe[];
  materials: Material[];
}

export interface CraftingSelection {
  recipeId: string;
  quantity: number;
}

export interface QuantityRange {
  min: number;
  max: number;
}

export interface PreCraftRequirement {
  recipe: Recipe;
  profession: Profession;
  quantity: QuantityRange;
  maximum: QuantityRange;
  depth: number;
}

export interface MaterialRequirement {
  material: Material;
  quantity: QuantityRange;
}

export interface CraftingCalculation {
  preCrafts: PreCraftRequirement[];
  materials: MaterialRequirement[];
  error?: string;
}

export interface PersistedCraftingList {
  version: number;
  selections: CraftingSelection[];
  ownedPreCrafts?: Record<string, number>;
}
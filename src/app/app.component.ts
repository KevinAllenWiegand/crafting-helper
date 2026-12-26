import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CraftingListService } from './core/services/crafting-list.service';
import { GameDataService } from './core/services/game-data.service';
import { CraftingSelection, MaterialSource, Profession, Recipe } from './core/models/game-data.models';
import { formatRange } from './core/calculations/crafting-calculator';

const SELECTED_PROFESSION_STORAGE_KEY = 'crafting-helper:selected-profession:v1';

@Component({
  selector: 'ch-root',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppComponent {
  readonly gameData = inject(GameDataService);
  readonly craftingList = inject(CraftingListService);
  readonly selectedProfessionId = signal(this.loadSelectedProfession());
  readonly searchTerm = signal('');
  readonly showClearConfirmation = signal(false);

  readonly professions = computed(() => {
    const dataset = this.gameData.dataset();
    const professionIdsWithRecipes = new Set(dataset.recipes.map(recipe => recipe.professionId));
    return dataset.professions
      .filter(profession => professionIdsWithRecipes.has(profession.id))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  });
  readonly selectedProfession = computed(() => this.professions().find(p => p.id === this.selectedProfessionId()) ?? this.professions()[0]);
  readonly professionRecipes = computed(() => {
    const profession = this.selectedProfession();
    if (!profession) return [];
    const query = this.searchTerm().trim().toLowerCase();
    return this.gameData.dataset().recipes
      .filter(recipe => recipe.professionId === profession.id)
      .filter(recipe => !query || recipe.name.toLowerCase().includes(query) || recipe.category.toLowerCase().includes(query));
  });
  readonly groupedRecipes = computed(() => {
    const groups = new Map<string, Recipe[]>();
    for (const recipe of this.professionRecipes()) {
      const group = groups.get(recipe.category) ?? [];
      group.push(recipe);
      groups.set(recipe.category, group);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  });
  readonly selectedRecipes = computed(() => {
    const dataset = this.gameData.dataset();
    const professionOrder = new Map(this.professions().map((p, index) => [p.id, index]));
    return this.craftingList.selections()
      .map(selection => ({ selection, recipe: dataset.recipes.find(r => r.id === selection.recipeId) }))
      .filter((item): item is { selection: CraftingSelection; recipe: Recipe } => !!item.recipe)
      .sort((a, b) => (professionOrder.get(a.recipe.professionId) ?? 999) - (professionOrder.get(b.recipe.professionId) ?? 999)
        || a.recipe.name.localeCompare(b.recipe.name));
  });
  readonly professionName = (id: string): string => this.gameData.dataset().professions.find(p => p.id === id)?.name ?? id;
  readonly formatRange = formatRange;

  itemSearchUrl(name: string): string {
    const template = this.gameData.dataset().settings.itemSearchUrlTemplate;
    return template.replaceAll('{name}', encodeURIComponent(name));
  }

  recipeIngredients(recipe: Recipe): { id: string; name: string; quantity: number }[] {
    const dataset = this.gameData.dataset();
    return recipe.materials.map(ingredient => {
      const item = dataset.recipes.find(recipe => recipe.id === ingredient.materialId)
        ?? dataset.materials.find(material => material.id === ingredient.materialId);
      return {
        id: ingredient.materialId,
        name: item?.name ?? ingredient.materialId,
        quantity: ingredient.quantity,
      };
    });
  }

  recipeSourceLabel(recipe: Recipe): string {
    const source = recipe.sources?.[0];
    if (source?.type === 'profession') {
      const sourceProfession = this.gameData.dataset().professions
        .find(profession => profession.id === source['professionId']);
      if (sourceProfession?.type === 'gathering') {
        return this.sourceLabel(source);
      }
    }
    return this.professionName(recipe.professionId);
  }

  selectProfession(profession: Profession): void {
    this.selectedProfessionId.set(profession.id);
    try {
      localStorage.setItem(SELECTED_PROFESSION_STORAGE_KEY, profession.id);
    } catch {
      // Storage may be unavailable.
    }
    this.searchTerm.set('');
  }

  addRecipe(recipe: Recipe): void { this.craftingList.add(recipe.id); }

  sourceLabel(source: MaterialSource): string {
    switch (source.type) {
      case 'profession': return `Profession · ${this.professionName(String(source['professionId'] ?? ''))}`;
      case 'vendor': return `Vendor${source['vendorName'] ? ` · ${String(source['vendorName'])}` : ''}`;
      case 'drop': return `Drop${Array.isArray(source['droppedBy']) ? ` · ${(source['droppedBy'] as string[]).join(', ')}` : ''}`;
      default: return `${source.type.charAt(0).toUpperCase()}${source.type.slice(1)}`;
    }
  }

  clearAll(): void {
    this.craftingList.clear();
    this.showClearConfirmation.set(false);
  }

  updateQuantity(recipeId: string, value: string): void {
    const quantity = Number(value);
    if (value.trim() === '') return;
    this.craftingList.setQuantity(recipeId, quantity);
  }

  updateOwnedPreCraftQuantity(recipeId: string, value: string, max: number): void {
    const quantity = value.trim() === '' ? 0 : Number(value);
    if (!Number.isFinite(quantity)) return;
    this.craftingList.setOwnedPreCraftQuantity(recipeId, Math.min(max, Math.max(0, Math.trunc(quantity))));
  }

  trackById(_index: number, item: { id?: string; recipeId?: string }): string {
    return item.id ?? item.recipeId ?? String(_index);
  }

  private loadSelectedProfession(): string {
    const professions = this.gameData.dataset().professions;
    const defaultProfessionId = professions[0]?.id ?? '';
    try {
      const storedProfessionId = localStorage.getItem(SELECTED_PROFESSION_STORAGE_KEY);
      return storedProfessionId && professions.some(profession => profession.id === storedProfessionId)
        ? storedProfessionId
        : defaultProfessionId;
    } catch {
      return defaultProfessionId;
    }
  }
}
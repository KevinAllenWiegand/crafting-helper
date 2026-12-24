import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { CraftingSelection, PersistedCraftingList } from '../models/game-data.models';
import { GameDataService } from './game-data.service';
import { calculateCraftingList } from '../calculations/crafting-calculator';

const STORAGE_KEY = 'crafting-helper:list:v1';
const STORAGE_VERSION = 1;

@Injectable({ providedIn: 'root' })
export class CraftingListService {
  private readonly gameData = inject(GameDataService);
  readonly selections = signal<CraftingSelection[]>(this.load());
  readonly calculation = computed(() => calculateCraftingList(this.selections(), this.gameData.dataset()));

  constructor() {
    effect(() => {
      const payload: PersistedCraftingList = { version: STORAGE_VERSION, selections: this.selections() };
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(payload)); } catch { /* Storage may be unavailable. */ }
    });
  }

  add(recipeId: string): void {
    this.selections.update(items => {
      const existing = items.find(item => item.recipeId === recipeId);
      return existing
        ? items.map(item => item.recipeId === recipeId ? { ...item, quantity: item.quantity + 1 } : item)
        : [...items, { recipeId, quantity: 1 }];
    });
  }

  setQuantity(recipeId: string, quantity: number): void {
    if (!Number.isInteger(quantity) || quantity < 1) {
      this.remove(recipeId);
      return;
    }
    this.selections.update(items => items.map(item => item.recipeId === recipeId ? { ...item, quantity } : item));
  }

  remove(recipeId: string): void {
    this.selections.update(items => items.filter(item => item.recipeId !== recipeId));
  }

  clear(): void { this.selections.set([]); }

  private load(): CraftingSelection[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as PersistedCraftingList;
      if (parsed.version !== STORAGE_VERSION || !Array.isArray(parsed.selections)) return [];
      return parsed.selections.filter(item =>
        typeof item.recipeId === 'string' && Number.isInteger(item.quantity) && item.quantity > 0
      );
    } catch {
      return [];
    }
  }
}
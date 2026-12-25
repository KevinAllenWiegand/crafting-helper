import { Injectable, signal } from '@angular/core';
import { GameDataset, Profession } from '../models/game-data.models';
import professions from '../../../assets/game-data/wow/professions.json';
import recipes from '../../../assets/game-data/wow/recipes.json';
import materials from '../../../assets/game-data/wow/materials.json';

const initialDataset: GameDataset = {
  gameId: 'wow',
  gameName: 'World of Warcraft',
  settings: {
    itemSearchUrlTemplate: 'https://www.wowhead.com/forever/search?q={name}'
  },
  professions: professions as Profession[],
  recipes,
  materials
};

@Injectable({ providedIn: 'root' })
export class GameDataService {
  readonly dataset = signal<GameDataset>(initialDataset);
}

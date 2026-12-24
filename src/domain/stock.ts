import type { Item, Recipe, Snapshot } from './types';
import { convert, round } from './units';

export interface Needs {
  amounts: Map<string, number>;
  /** Nomes dos ingredientes cuja unidade não converte para a do estoque. */
  conflicts: string[];
}

export function recipeNeeds(s: Snapshot, recipe: Recipe | undefined, servings: number): Needs {
  const amounts = new Map<string, number>();
  const conflicts: string[] = [];
  for (const ing of recipe?.ingredients ?? []) {
    const item = s.items.find((i) => i.id === ing.id);
    const q = item ? convert((ing.amount * servings) / recipe!.servings, ing.unit, item.unit) : null;
    if (q === null) conflicts.push(item?.name ?? ing.name);
    else amounts.set(ing.id, round((amounts.get(ing.id) ?? 0) + q));
  }
  return { amounts, conflicts };
}

export function plannedNeeds(s: Snapshot): Needs {
  const amounts = new Map<string, number>();
  const conflicts = new Set<string>();
  for (const meal of s.meals) {
    const part = recipeNeeds(s, s.recipes.find((r) => r.id === meal.recipeId), meal.servings);
    for (const [id, q] of part.amounts) amounts.set(id, round((amounts.get(id) ?? 0) + q));
    part.conflicts.forEach((c) => conflicts.add(c));
  }
  return { amounts, conflicts: [...conflicts] };
}

/** Reposição = ideal + refeições planejadas − estoque, nunca negativa. Unidades compram-se inteiras. */
export function automatic(s: Snapshot, item: Item, planned = plannedNeeds(s)) {
  const lack = round(Math.max(0, (item.target ?? 0) + (planned.amounts.get(item.id) ?? 0) - item.stock));
  return item.unit === 'un' ? Math.ceil(lack) : lack;
}

export const toBuy = (s: Snapshot, item: Item, planned = plannedNeeds(s)) => s.overrides[item.id] ?? automatic(s, item, planned);

export interface BuyLine {
  item: Item;
  /** Quantidade na lista. */
  total: number;
  /** Quantidade que vai mesmo para o estoque. */
  taking: number;
  auto: number;
  manual: boolean;
  checked: boolean;
  storeId: string | null;
}

export type ListFilter = 'all' | 'none' | (string & {});

export function shoppingList(s: Snapshot, filter: ListFilter = 'all'): BuyLine[] {
  const planned = plannedNeeds(s);
  return s.items
    .map((item) => {
      const total = toBuy(s, item, planned);
      return {
        item,
        total,
        taking: s.actual[item.id] ?? total,
        auto: automatic(s, item, planned),
        manual: item.id in s.overrides,
        checked: Boolean(s.checked[item.id]),
        storeId: s.assignments[item.id] ?? null,
      };
    })
    .filter((l) => l.total > 0 && (filter === 'all' || (filter === 'none' ? !l.storeId : l.storeId === filter)));
}

export interface RecipeStatus extends Needs {
  missing: { item: Item; lack: number }[];
  ready: boolean;
}

export function recipeStatus(s: Snapshot, recipe: Recipe, servings = recipe.servings): RecipeStatus {
  const needs = recipeNeeds(s, recipe, servings);
  const missing = [...needs.amounts].flatMap(([id, q]) => {
    const item = s.items.find((i) => i.id === id)!;
    return item.stock < q ? [{ item, lack: round(q - item.stock) }] : [];
  });
  return { ...needs, missing, ready: !missing.length && !needs.conflicts.length };
}

export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

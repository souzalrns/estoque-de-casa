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

/** O que falta para as refeições do menu. */
const lackForMenu = (item: Item, planned: Needs) => round(Math.max(0, (planned.amounts.get(item.id) ?? 0) - item.stock));

/**
 * Falta comprar o que for maior: chegar ao ideal ou fazer as refeições do menu. Não se somam:
 * se o que há em casa chega para as duas coisas, não há nada a comprar.
 * Em unidades, uma embalagem aberta ainda conta como uma, e compra-se sempre inteira.
 */
export function automatic(s: Snapshot, item: Item, planned = plannedNeeds(s)) {
  const whole = item.unit === 'un';
  const lackForIdeal = round(Math.max(0, (item.target ?? 0) - (whole ? Math.ceil(item.stock) : item.stock)));
  const lack = Math.max(lackForIdeal, lackForMenu(item, planned));
  return whole ? Math.ceil(lack) : lack;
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
  /** Receitas do menu para as quais este produto não chega. */
  recipes: string[];
}

export type ListFilter = 'all' | 'none' | (string & {});

export function shoppingList(s: Snapshot, filter: ListFilter = 'all'): BuyLine[] {
  const planned = plannedNeeds(s);
  const menu = new Set(s.meals.map((m) => m.recipeId));
  const cooking = s.recipes.filter((r) => menu.has(r.id));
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
        recipes: lackForMenu(item, planned) > 0 ? cooking.filter((r) => r.ingredients.some((i) => i.id === item.id)).map((r) => r.name) : [],
      };
    })
    .filter((l) => l.total > 0 && (filter === 'all' || (filter === 'none' ? !l.storeId : l.storeId === filter)));
}

export interface RecipeStatus extends Needs {
  missing: { item: Item; lack: number }[];
  /** O que já há em quantidade suficiente. */
  enough: Item[];
  ready: boolean;
}

export function recipeStatus(s: Snapshot, recipe: Recipe, servings = recipe.servings): RecipeStatus {
  const needs = recipeNeeds(s, recipe, servings);
  const missing = [...needs.amounts].flatMap(([id, q]) => {
    const item = s.items.find((i) => i.id === id)!;
    return item.stock < q ? [{ item, lack: round(q - item.stock) }] : [];
  });
  const enough = [...needs.amounts.keys()].filter((id) => !missing.some((m) => m.item.id === id)).map((id) => s.items.find((i) => i.id === id)!);
  return { ...needs, missing, enough, ready: !missing.length && !needs.conflicts.length };
}

/**
 * O estado de cada refeição do menu, por ordem de dia: o que uma refeição gasta já não
 * conta para a seguinte. Sem isto, o mesmo tomate aparecia como "tem" em cinco dias.
 */
export function menuStatus(s: Snapshot): Map<string, RecipeStatus> {
  const left = new Map(s.items.map((i) => [i.id, i.stock]));
  const result = new Map<string, RecipeStatus>();
  for (const meal of [...s.meals].sort((a, b) => a.date.localeCompare(b.date))) {
    const recipe = s.recipes.find((r) => r.id === meal.recipeId);
    if (!recipe) continue;
    const status = recipeStatus({ ...s, items: s.items.map((i) => ({ ...i, stock: left.get(i.id)! })) }, recipe, meal.servings);
    for (const [id, q] of status.amounts) left.set(id, round(Math.max(0, left.get(id)! - q)));
    result.set(meal.id, status);
  }
  return result;
}

/** Primeira linha do preparo, quando é o resumo da receita: "★ 4,8 · 40 min · Fácil". */
export const recipeNote = (recipe: Recipe) => {
  const first = recipe.steps.split('\n', 1)[0]!.trim();
  return first.startsWith('★') ? first : '';
};

/** Os próximos dias, a começar em hoje. Meio-dia, para a mudança de hora não saltar um dia. */
export const nextDays = (count: number, from = new Date()) =>
  Array.from({ length: count }, (_, i) => localDate(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, 12)));

export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

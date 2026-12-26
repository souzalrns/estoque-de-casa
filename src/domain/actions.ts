// Todas as alterações ao estado passam por aqui. Cada função recebe um estado e devolve outro, sem mexer no original.
import { MAX_STEPS } from '../../shared/snapshot.mjs';
import type { Ingredient, Item, Recipe, Snapshot, Unit } from './types';
import { recipeStatus, shoppingList, toBuy, type ListFilter } from './stock';
import { convert, MAX_QTY, normName, round } from './units';

export class ActionError extends Error {}
const fail = (message: string): never => {
  throw new ActionError(message);
};

export const newId = (): string => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
export const emptySnapshot = (): Snapshot => ({ items: [], recipes: [], meals: [], stores: [], overrides: {}, checked: {}, actual: {}, assignments: {} });
export const hasContent = (s: Snapshot) => Boolean(s.items.length || s.recipes.length || s.meals.length || s.stores.length);

function change(s: Snapshot, edit: (draft: Snapshot) => void): Snapshot {
  const draft = structuredClone(s);
  edit(draft);
  return draft;
}
const itemOf = (s: Snapshot, id: string): Item => s.items.find((i) => i.id === id) ?? fail('Esse produto já não existe.');
const byName = (s: Snapshot, name: string) => s.items.find((i) => normName(i.name) === normName(name));

export function cleanName(name: string, max = 100): string {
  const n = name.trim().replace(/\s+/g, ' ');
  if (!n) fail('Escreva um nome.');
  if (n.length > max) fail('O nome é muito longo.');
  return n.charAt(0).toLocaleUpperCase('pt') + n.slice(1);
}
function cleanQty(q: number): number {
  if (!Number.isFinite(q) || q < 0 || q > MAX_QTY) fail('Quantidade fora do limite permitido.');
  return round(q);
}
function dropCart(d: Snapshot, id: string) {
  delete d.checked[id];
  delete d.actual[id];
}

// ---------- Estoque ----------

export interface ItemInput {
  name: string;
  unit: Unit;
  stock: number;
  target: number | null;
}

export function addItem(s: Snapshot, input: ItemInput): Snapshot {
  const name = cleanName(input.name);
  if (byName(s, name)) fail('Esse produto já existe.');
  return change(s, (d) => {
    d.items.push({ id: newId(), name, unit: input.unit, stock: cleanQty(input.stock), target: input.target === null ? null : cleanQty(input.target) });
  });
}

/** Guarda o que foi escrito na ficha. As quantidades já vêm na unidade escolhida. */
export function editItem(s: Snapshot, id: string, input: ItemInput): Snapshot {
  const before = itemOf(s, id);
  const name = cleanName(input.name);
  const same = byName(s, name);
  if (same && same.id !== id) fail('Já existe outro produto com esse nome.');
  return change(s, (d) => {
    if (before.unit !== input.unit) changeUnit(d, id, input.unit);
    const item = itemOf(d, id);
    const stock = cleanQty(input.stock);
    const target = input.target === null ? null : cleanQty(input.target);
    if (stock !== item.stock || target !== item.target) dropCart(d, id);
    Object.assign(item, { name, stock, target });
    for (const r of d.recipes) for (const ing of r.ingredients) if (ing.id === id) ing.name = name;
  });
}

function changeUnit(d: Snapshot, id: string, unit: Unit) {
  const item = itemOf(d, id);
  const from = item.unit;
  const to = (q: number) => {
    const c = convert(q, from, unit);
    if (c === null || c > MAX_QTY || (q > 0 && c === 0)) fail('Essa quantidade não cabe na unidade escolhida.');
    return c!;
  };
  if (convert(1, from, unit) === null) {
    // Sem conversão possível (ex.: un → g): a lista manual antiga deixa de fazer sentido.
    delete d.overrides[id];
    dropCart(d, id);
  } else {
    for (const map of [d.overrides, d.actual]) if (id in map) map[id] = to(map[id]);
    item.stock = to(item.stock);
    if (item.target !== null) item.target = to(item.target);
  }
  item.unit = unit;
}

export function removeItem(s: Snapshot, id: string): Snapshot {
  itemOf(s, id);
  const used = s.recipes.filter((r) => r.ingredients.some((i) => i.id === id)).map((r) => r.name);
  if (used.length) fail(`Está na receita ${used.join(', ')}. Retire-o de lá primeiro.`);
  return change(s, (d) => {
    d.items = d.items.filter((i) => i.id !== id);
    dropCart(d, id);
    delete d.overrides[id];
    delete d.assignments[id];
  });
}

export function adjustStock(s: Snapshot, id: string, delta: number): Snapshot {
  return change(s, (d) => {
    const item = itemOf(d, id);
    item.stock = cleanQty(Math.max(0, item.stock + delta));
    delete d.actual[id];
  });
}

// ---------- Compras ----------

export function setOverride(s: Snapshot, id: string, q: number | null): Snapshot {
  itemOf(s, id);
  return change(s, (d) => {
    if (q === null) delete d.overrides[id];
    else d.overrides[id] = cleanQty(q);
    dropCart(d, id);
  });
}
export function setTaking(s: Snapshot, id: string, q: number | null): Snapshot {
  itemOf(s, id);
  return change(s, (d) => {
    if (q === null) delete d.actual[id];
    else d.actual[id] = cleanQty(q);
  });
}
export function setChecked(s: Snapshot, id: string, on: boolean): Snapshot {
  return change(s, (d) => {
    if (on) d.checked[id] = true;
    else dropCart(d, id);
  });
}
export function assignStore(s: Snapshot, id: string, storeId: string | null): Snapshot {
  return change(s, (d) => {
    if (storeId && d.stores.some((x) => x.id === storeId)) d.assignments[id] = storeId;
    else delete d.assignments[id];
  });
}

export function addToList(s: Snapshot, input: { name: string; q: number; unit: Unit; storeId: string | null }): Snapshot {
  const name = cleanName(input.name);
  const q = cleanQty(input.q);
  if (q <= 0) fail('Indique a quantidade.');
  return change(s, (d) => {
    let item = byName(d, name);
    if (!item) {
      item = { id: newId(), name, unit: input.unit, stock: 0, target: null };
      d.items.push(item);
    }
    const amount = convert(q, input.unit, item.unit);
    if (amount === null) fail(`No estoque, ${item.name} está em ${item.unit}. Use essa unidade.`);
    d.overrides[item.id] = cleanQty(toBuy(d, item) + amount!);
    dropCart(d, item.id);
    if (input.storeId) d.assignments[item.id] = input.storeId;
  });
}

export function addStore(s: Snapshot, rawName: string, id = newId()): Snapshot {
  const name = cleanName(rawName);
  if (s.stores.some((x) => normName(x.name) === normName(name)) || ['lista geral', 'sem loja'].includes(normName(name))) fail('Essa lista já existe.');
  return change(s, (d) => void d.stores.push({ id, name }));
}
export function removeStore(s: Snapshot, id: string): Snapshot {
  return change(s, (d) => {
    d.stores = d.stores.filter((x) => x.id !== id);
    for (const [item, store] of Object.entries(d.assignments)) if (store === id) delete d.assignments[item];
  });
}

/** Passa o que está no carrinho para o estoque. Uma compra parcial deixa o resto na lista. */
export function finishShopping(s: Snapshot, filter: ListFilter = 'all'): { state: Snapshot; bought: number } {
  const lines = shoppingList(s, filter).filter((l) => l.checked && l.taking > 0);
  const state = change(s, (d) => {
    for (const l of lines) {
      const item = itemOf(d, l.item.id);
      item.stock = cleanQty(item.stock + l.taking);
      if (l.manual) {
        const rest = round(l.total - l.taking);
        if (rest > 0) d.overrides[item.id] = rest;
        else delete d.overrides[item.id];
      }
      dropCart(d, item.id);
    }
  });
  return { state, bought: lines.length };
}

// ---------- Receitas e menu ----------

export interface RecipeInput {
  id?: string;
  name: string;
  servings: number;
  steps: string;
  ingredients: { name: string; amount: number; unit: Unit }[];
}

export function saveRecipe(s: Snapshot, input: RecipeInput): { state: Snapshot; id: string } {
  const name = cleanName(input.name);
  if (!Number.isInteger(input.servings) || input.servings < 1 || input.servings > 100) fail('As porções vão de 1 a 100.');
  if (input.steps.length > MAX_STEPS) fail('O modo de preparo é muito longo.');
  if (!input.ingredients.length) fail('Adicione pelo menos um ingrediente.');
  const id = input.id ?? newId();
  const state = change(s, (d) => {
    const ingredients: Ingredient[] = [];
    for (const raw of input.ingredients) {
      if (!raw.name.trim() || !(raw.amount > 0)) fail('Preencha o nome e a quantidade de todos os ingredientes.');
      const amount = cleanQty(raw.amount);
      if (amount <= 0) fail('Quantidade fora do limite permitido.');
      let item = byName(d, raw.name);
      if (!item) {
        item = { id: newId(), name: cleanName(raw.name), unit: raw.unit, stock: 0, target: null };
        d.items.push(item);
      }
      if (convert(amount, raw.unit, item.unit) === null) fail(`No estoque, ${item.name} está em ${item.unit}. Use uma unidade compatível.`);
      const repeated = ingredients.find((x) => x.id === item!.id);
      if (repeated) repeated.amount = cleanQty(repeated.amount + convert(amount, raw.unit, repeated.unit)!);
      else ingredients.push({ id: item.id, name: item.name, unit: raw.unit, amount });
    }
    const recipe: Recipe = { id, name, servings: input.servings, steps: input.steps.trim(), ingredients };
    const at = d.recipes.findIndex((r) => r.id === id);
    if (at >= 0) d.recipes[at] = recipe;
    else d.recipes.push(recipe);
  });
  return { state, id };
}

export function removeRecipe(s: Snapshot, id: string): Snapshot {
  if (s.meals.some((m) => m.recipeId === id)) fail('Remova primeiro as refeições planejadas com esta receita.');
  return change(s, (d) => void (d.recipes = d.recipes.filter((r) => r.id !== id)));
}

export function planMeal(s: Snapshot, recipeId: string, servings: number, date: string): Snapshot {
  const recipe = s.recipes.find((r) => r.id === recipeId) ?? fail('Essa receita já não existe.');
  if (!Number.isInteger(servings) || servings < 1 || servings > 100) fail('As porções vão de 1 a 100.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('Escolha o dia da refeição.');
  const { conflicts } = recipeStatus(s, recipe, servings);
  if (conflicts.length) fail(`Confira a unidade de ${conflicts.join(', ')} na receita.`);
  return change(s, (d) => void d.meals.push({ id: newId(), recipeId, servings, date }));
}
export const removeMeal = (s: Snapshot, id: string): Snapshot => change(s, (d) => void (d.meals = d.meals.filter((m) => m.id !== id)));

export function cookMeal(s: Snapshot, id: string): Snapshot {
  const meal = s.meals.find((m) => m.id === id) ?? fail('Essa refeição já não existe.');
  const recipe = s.recipes.find((r) => r.id === meal.recipeId) ?? fail('Essa receita já não existe.');
  const status = recipeStatus(s, recipe, meal.servings);
  if (status.conflicts.length) fail(`Confira a unidade de ${status.conflicts.join(', ')}.`);
  if (status.missing.length) fail(`Falta ${status.missing.map((m) => m.item.name).join(', ')}. Atualize o estoque antes.`);
  return change(s, (d) => {
    for (const [itemId, q] of status.amounts) {
      const item = itemOf(d, itemId);
      item.stock = round(item.stock - q);
      delete d.actual[itemId];
    }
    d.meals = d.meals.filter((m) => m.id !== id);
  });
}

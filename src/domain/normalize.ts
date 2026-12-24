import { validSnapshot } from '../../shared/snapshot.mjs';
import { newId } from './actions';
import type { Item, Snapshot, Unit } from './types';
import { round } from './units';
import { localDate } from './stock';

type Raw = Record<string, any>;
const LEGACY: Record<string, [number, Unit]> = { leite: [250, 'ml'], massa: [150, 'g'], ricota: [200, 'g'], tomate: [300, 'g'] };

/**
 * Lê qualquer versão já guardada (incluindo a primeira, com uma única receita fixa) e devolve o formato atual.
 * null = os dados não são reconhecíveis e não devem ser usados.
 */
export function normalize(value: unknown): Snapshot | null {
  if (!value || typeof value !== 'object' || !Array.isArray((value as Raw).items)) return null;
  const raw = structuredClone(value) as Raw;
  const items: Item[] = raw.items.map((i: Raw) => ({ id: i?.id, name: i?.name, unit: i?.unit, stock: i?.stock ?? 0, target: i?.target ?? null }));

  if (!Array.isArray(raw.recipes)) {
    const known = raw.items.filter((i: Raw) => i?.id in LEGACY);
    raw.recipes = known.length
      ? [
          {
            id: 'lasanha',
            name: 'Lasanha de ricota',
            servings: 2,
            steps: '',
            ingredients: known.map((i: Raw) => {
              const [amount, unit] = LEGACY[i.id];
              const lost = i.recipeFactor === null;
              return { id: i.id, name: i.name, unit: lost ? unit : i.unit, amount: lost ? amount : round(amount * (i.recipeFactor ?? 1)) };
            }),
          },
        ]
      : [];
  }
  if (!Array.isArray(raw.meals)) raw.meals = raw.plan && raw.recipes.length ? [{ id: newId(), recipeId: 'lasanha', servings: raw.plan, date: localDate() }] : [];

  const ids = new Set(items.map((i) => i.id));
  const stores = Array.isArray(raw.stores) ? raw.stores.map((x: Raw) => ({ id: x?.id, name: x?.name })) : [];
  const storeIds = new Set(stores.map((x: Raw) => x.id));
  const map = <T>(source: unknown, keep: (v: any) => boolean): Record<string, T> =>
    Object.fromEntries(Object.entries((source && typeof source === 'object' ? source : {}) as Raw).filter(([k, v]) => ids.has(k) && keep(v)));
  const isNumber = (v: unknown) => typeof v === 'number';

  const next = {
    items,
    recipes: raw.recipes.map((r: Raw) => ({
      id: r?.id,
      name: r?.name,
      servings: r?.servings,
      steps: r?.steps ?? '',
      ingredients: r?.ingredients?.map?.((i: Raw) => ({ id: i?.id, name: i?.name, unit: i?.unit, amount: i?.amount })),
    })),
    meals: raw.meals.map((m: Raw) => ({ id: m?.id, recipeId: m?.recipeId, servings: m?.servings, date: m?.date })),
    stores,
    overrides: map<number>(raw.overrides, isNumber),
    checked: map<boolean>(raw.checked, (v) => v === true),
    actual: map<number>(raw.actual, isNumber),
    assignments: map<string>(raw.assignments, (v) => storeIds.has(v)),
  };
  return validSnapshot(next) ? next : null;
}

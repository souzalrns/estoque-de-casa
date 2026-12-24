// Regra única do que é um estado válido. Usada pela app, pelos dois servidores e pelo restauro de cópias.
export const MAX_BYTES = 1_000_000;
export const MAX_STEPS = 30_000;
const units = new Set(['un', 'g', 'kg', 'ml', 'lt']);
const dict = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const id = (v) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(v) && !['__proto__', 'constructor', 'prototype'].includes(v);
const text = (v, max = 100) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const number = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e9;
const servings = (v) => Number.isSafeInteger(v) && v >= 1 && v <= 100;
const mapOK = (v, test) => dict(v) && Object.entries(v).every(([k, x]) => id(k) && test(x));
const list = (v, max, test) =>
  Array.isArray(v) && v.length <= max && v.every((x) => dict(x) && id(x.id) && test(x)) && new Set(v.map((x) => x.id)).size === v.length;

export function validSnapshot(s) {
  if (!dict(s)) return false;
  if (!list(s.items, 5000, (i) => text(i.name) && units.has(i.unit) && number(i.stock) && (i.target == null || number(i.target)))) return false;
  if (!list(s.stores, 300, (i) => text(i.name))) return false;
  const products = new Set(s.items.map((x) => x.id));
  const stores = new Set(s.stores.map((x) => x.id));
  const ingredient = (i) => dict(i) && products.has(i.id) && text(i.name) && units.has(i.unit) && number(i.amount) && i.amount > 0;
  if (
    !list(
      s.recipes,
      3000,
      (r) =>
        text(r.name) &&
        servings(r.servings) &&
        typeof r.steps === 'string' &&
        r.steps.length <= MAX_STEPS &&
        Array.isArray(r.ingredients) &&
        r.ingredients.length > 0 &&
        r.ingredients.length <= 500 &&
        r.ingredients.every(ingredient),
    )
  )
    return false;
  const recipes = new Set(s.recipes.map((x) => x.id));
  if (!list(s.meals, 5000, (m) => recipes.has(m.recipeId) && servings(m.servings) && typeof m.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m.date))) return false;
  const quantity = (v) => v === null || number(v);
  return (
    mapOK(s.overrides, quantity) &&
    mapOK(s.actual, quantity) &&
    mapOK(s.checked, (v) => typeof v === 'boolean') &&
    mapOK(s.assignments, (v) => stores.has(v))
  );
}

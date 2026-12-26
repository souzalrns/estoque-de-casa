// Junta as alterações de dois aparelhos a partir da última versão que ambos conheciam.
// Só pergunta à pessoa quando os dois mexeram no mesmo dado.
import type { Item, Snapshot } from './types';
import { qty } from './units';
import { normalize } from './normalize';

export type Side = 'local' | 'remote';
export interface MergeConflict {
  label: string;
  local: string;
  remote: string;
}
export interface MergeResult {
  state: Snapshot;
  conflicts: MergeConflict[];
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => same((a as any)[k], (b as any)[k]));
};

type ListKey = 'recipes' | 'meals' | 'stores';
type MapKey = 'overrides' | 'checked' | 'actual' | 'assignments';

/** Em conflito fica o lado `prefer`; `conflicts` diz o que ficou por decidir. */
export function merge(base: Snapshot, local: Snapshot, remote: Snapshot, prefer: Side = 'local'): MergeResult {
  const conflicts: MergeConflict[] = [];
  const index = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const order = <T extends { id: string }>(r: T[], l: T[]) => [...new Set([...r, ...l].map((x) => x.id))];
  const pick = <T>(b: T, l: T, r: T, describe: () => MergeConflict): T => {
    if (same(l, r) || same(r, b)) return l;
    if (same(l, b)) return r;
    conflicts.push(describe());
    return prefer === 'local' ? l : r;
  };

  const names = (id: string) => (local.items.find((i) => i.id === id) ?? remote.items.find((i) => i.id === id) ?? base.items.find((i) => i.id === id))?.name ?? 'Produto';
  const out: Snapshot = { items: [], recipes: [], meals: [], stores: [], overrides: {}, checked: {}, actual: {}, assignments: {} };

  // Produtos: nome, quantidade em casa e ideal são independentes, exceto quando a unidade mudou.
  const B = index(base.items);
  const L = index(local.items);
  const R = index(remote.items);
  const unitMoved = new Set<string>();
  for (const id of order(remote.items, local.items)) {
    const b = B.get(id);
    const l = L.get(id);
    const r = R.get(id);
    const text = (i?: Item) => (i ? `${qty(i.stock, i.unit)} em casa` : 'apagado');
    if (!b || !l || !r) {
      const kept = pick(b, l, r, () => ({ label: names(id), local: text(l), remote: text(r) }));
      if (kept) out.items.push(kept);
      continue;
    }
    if (l.unit !== b.unit || r.unit !== b.unit) {
      unitMoved.add(id);
      const group = (s: Snapshot, i: Item) => ({ unit: i.unit, stock: i.stock, target: i.target, override: s.overrides[id] ?? null, actual: s.actual[id] ?? null });
      const g = pick(group(base, b), group(local, l), group(remote, r), () => ({ label: names(id), local: text(l), remote: text(r) }));
      out.items.push({ id, name: pick(b.name, l.name, r.name, () => ({ label: 'Nome do produto', local: l.name, remote: r.name })), unit: g.unit, stock: g.stock, target: g.target });
      if (g.override !== null) out.overrides[id] = g.override;
      if (g.actual !== null) out.actual[id] = g.actual;
      continue;
    }
    // Duas baixas iguais (5 → 4 nos dois) podem ser uma contagem ou dois consumos: não se adivinha.
    let stock: number;
    if (l.stock !== b.stock && r.stock !== b.stock) {
      conflicts.push({ label: names(id), local: text(l), remote: text(r) });
      stock = prefer === 'local' ? l.stock : r.stock;
    } else stock = l.stock !== b.stock ? l.stock : r.stock;
    const ideal = (i: Item) => (i.target === null ? 'sem ideal' : `ideal ${qty(i.target, i.unit)}`);
    out.items.push({
      id,
      name: pick(b.name, l.name, r.name, () => ({ label: 'Nome do produto', local: l.name, remote: r.name })),
      unit: b.unit,
      stock,
      target: pick(b.target, l.target, r.target, () => ({ label: names(id), local: ideal(l), remote: ideal(r) })),
    });
  }

  const lists: [ListKey, string][] = [
    ['recipes', 'Receita'],
    ['meals', 'Refeição do menu'],
    ['stores', 'Loja'],
  ];
  for (const [key, title] of lists) {
    const b = index(base[key] as { id: string }[]);
    const l = index(local[key] as { id: string }[]);
    const r = index(remote[key] as { id: string }[]);
    for (const id of order(remote[key] as { id: string }[], local[key] as { id: string }[])) {
      const x = pick(b.get(id), l.get(id), r.get(id), () => {
        const name = ((l.get(id) ?? r.get(id)) as { name?: string }).name;
        return { label: name ? `${title}: ${name}` : title, local: l.has(id) ? 'alterada' : 'apagada', remote: r.has(id) ? 'alterada' : 'apagada' };
      });
      if (x) (out[key] as unknown[]).push(x);
    }
  }

  const maps: [MapKey, string][] = [
    ['overrides', 'quantidade a comprar'],
    ['actual', 'quantidade no carrinho'],
    ['checked', 'marcado no carrinho'],
    ['assignments', 'loja'],
  ];
  const storeName = (id: string) => [...local.stores, ...remote.stores].find((x) => x.id === id)?.name ?? id;
  const show = (v: unknown) => (v === undefined ? 'automático' : v === true ? 'sim' : typeof v === 'string' ? storeName(v) : String(v));
  for (const [key, title] of maps) {
    const [b, l, r] = [base[key], local[key], remote[key]] as Record<string, unknown>[];
    for (const id of new Set([...Object.keys(l), ...Object.keys(r)])) {
      if ((key === 'overrides' || key === 'actual') && unitMoved.has(id)) continue;
      const v = pick(b[id], l[id], r[id], () => ({ label: `${names(id)}: ${title}`, local: show(l[id]), remote: show(r[id]) }));
      if (v !== undefined) (out[key] as Record<string, unknown>)[id] = v;
    }
  }

  // Nada pode ficar a apontar para algo que o outro aparelho apagou.
  const restore = <T extends { id: string }>(list: T[], id: string, ...from: T[][]) => {
    if (list.some((x) => x.id === id)) return;
    const found = from.flat().find((x) => x.id === id);
    if (found) list.push(found);
  };
  for (const m of out.meals) restore(out.recipes, m.recipeId, local.recipes, remote.recipes, base.recipes);
  for (const r of out.recipes) for (const i of r.ingredients) restore(out.items, i.id, local.items, remote.items, base.items);

  const state = normalize(out);
  if (!state) return { state: prefer === 'local' ? local : remote, conflicts: [{ label: 'Toda a casa', local: 'versão deste aparelho', remote: 'versão do outro aparelho' }] };
  return { state, conflicts };
}

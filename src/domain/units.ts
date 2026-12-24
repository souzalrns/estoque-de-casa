import type { Unit } from './types';

export const UNITS: Unit[] = ['un', 'g', 'kg', 'ml', 'lt'];
export const UNIT_LABELS: Record<Unit, string> = { un: 'Unidade (un)', g: 'Gramas (g)', kg: 'Quilos (kg)', ml: 'Mililitros (ml)', lt: 'Litros (lt)' };
/** Quanto os botões − e + alteram de cada vez. */
export const STEP: Record<Unit, number> = { un: 1, g: 100, kg: 0.1, ml: 100, lt: 0.1 };
export const MAX_QTY = 1_000_000;

const base: Record<Unit, [string, number]> = { g: ['massa', 1], kg: ['massa', 1000], ml: ['volume', 1], lt: ['volume', 1000], un: ['contagem', 1] };

export const round = (q: number) => Math.round(q * 1e6) / 1e6;

/** Converte só dentro da mesma grandeza. null = não há conversão sem adivinhar embalagem ou densidade. */
export function convert(q: number, from: Unit, to: Unit): number | null {
  const [a, fa] = base[from];
  const [b, fb] = base[to];
  return a === b ? round((q * fa) / fb) : null;
}

const format = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 3 });
export const num = (q: number) => format.format(q);
export const qty = (q: number, unit: Unit) => `${num(q)}\u00a0${unit}`;

export const normName = (name: string) =>
  name.toLocaleLowerCase('pt').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ');

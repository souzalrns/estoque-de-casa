import type { Snapshot, Unit } from './types';
import { ActionError, cleanName, newId } from './actions';
import { convert, MAX_QTY, normName, round } from './units';

export interface ParsedLine {
  name: string;
  unit: Unit;
  amount: number;
}
export interface Parsed {
  rows: ParsedLine[];
  errors: string[];
}

const WORDS: [RegExp, Unit][] = [
  [/^(kg|kgs|quilos?|quilogramas?)$/i, 'kg'],
  [/^(g|gr|grs|gramas?)$/i, 'g'],
  [/^(ml|mls|mililitros?)$/i, 'ml'],
  [/^(l|lt|lts|litros?)$/i, 'lt'],
  [/^(un|uns|unid|unidades?)$/i, 'un'],
];
const LINE = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)\s*(.+)$/;

function parseAmount(raw: string): number {
  return raw
    .replace(',', '.')
    .split(/\s+/)
    .reduce((sum, part) => {
      const [a, b] = part.split('/').map(Number);
      return sum + (b === undefined ? a : a / b);
    }, 0);
}

/** Uma quantidade e um produto por linha: "200 g de farinha", "2 ovos", "1/2 lt de leite". */
export function parseList(raw: string): Parsed {
  const rows = new Map<string, ParsedLine>();
  const errors: string[] = [];
  for (const source of raw.split(/\r?\n/)) {
    const line = source.trim().replace(/^[-•*]\s*/, '');
    if (!line) continue;
    const m = line.match(LINE);
    if (!m) {
      errors.push(line);
      continue;
    }
    const amount = round(parseAmount(m[1]));
    let unit: Unit = 'un';
    let name = m[2].trim();
    const [first, ...rest] = name.split(/\s+/);
    const known = rest.length ? WORDS.find(([re]) => re.test(first)) : undefined;
    if (known) {
      unit = known[1];
      name = rest.join(' ').replace(/^(de|da|do|das|dos)\s+/i, '');
    }
    if (!Number.isFinite(amount) || amount < 0 || amount > MAX_QTY || !name || name.length > 100) {
      errors.push(line);
      continue;
    }
    const key = normName(name);
    const previous = rows.get(key);
    if (!previous) rows.set(key, { name, unit, amount });
    else {
      const extra = convert(amount, unit, previous.unit);
      if (extra === null) errors.push(`${line} (o mesmo produto aparece noutra unidade)`);
      else previous.amount = round(previous.amount + extra);
    }
  }
  return { rows: [...rows.values()], errors };
}

export interface ImportRow extends ParsedLine {
  itemId: string | null;
  /** Unidade em que fica no estoque. */
  finalUnit: Unit;
  /** null quando a unidade da lista não converte: a pessoa confirma a quantidade. */
  finalAmount: number | null;
}

export function prepareImport(s: Snapshot, raw: string): { rows: ImportRow[]; errors: string[] } {
  const { rows, errors } = parseList(raw);
  return {
    errors,
    rows: rows.map((r) => {
      const item = s.items.find((i) => normName(i.name) === normName(r.name));
      return { ...r, itemId: item?.id ?? null, finalUnit: item?.unit ?? r.unit, finalAmount: item ? convert(r.amount, r.unit, item.unit) : r.amount };
    }),
  };
}

/** Substitui o estoque atual dos produtos da lista. O ideal e os outros produtos ficam como estão. */
export function applyImport(s: Snapshot, rows: ImportRow[]): Snapshot {
  const next = structuredClone(s);
  for (const r of rows) {
    if (r.finalAmount === null || !Number.isFinite(r.finalAmount) || r.finalAmount < 0 || r.finalAmount > MAX_QTY)
      throw new ActionError(`Confira a quantidade de ${r.name}.`);
    let item = next.items.find((i) => i.id === r.itemId);
    if (!item) {
      item = { id: newId(), name: cleanName(r.name), unit: r.finalUnit, stock: 0, target: null };
      next.items.push(item);
    }
    item.stock = round(r.finalAmount);
    delete next.checked[item.id];
    delete next.actual[item.id];
  }
  return next;
}

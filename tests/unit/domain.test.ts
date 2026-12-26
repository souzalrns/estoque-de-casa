import { describe, expect, it } from 'vitest';
import { validSnapshot } from '../../shared/snapshot.mjs';
import * as a from '../../src/domain/actions';
import { applyImport, parseList, prepareImport } from '../../src/domain/importer';
import { normalize } from '../../src/domain/normalize';
import { menuStatus, nextDays, recipeNote, recipeStatus, shoppingList } from '../../src/domain/stock';
import type { Snapshot, Unit } from '../../src/domain/types';

const home = (...items: [string, number, number | null, Unit][]): Snapshot => ({
  ...a.emptySnapshot(),
  items: items.map(([id, stock, target, unit]) => ({ id, name: id, stock, target, unit })),
});
const list = (s: Snapshot) => Object.fromEntries(shoppingList(s).map((l) => [l.item.id, l.total]));
const stock = (s: Snapshot, id: string) => s.items.find((i) => i.id === id)!.stock;

describe('estoque e lista automática', () => {
  it('o que baixa do ideal aparece sozinho na lista e sai quando é reposto', () => {
    let s = home(['leite', 4, 4, 'un']);
    expect(list(s)).toEqual({});
    s = a.adjustStock(a.adjustStock(s, 'leite', -1), 'leite', -1);
    expect(list(s)).toEqual({ leite: 2 });
    const done = a.finishShopping(a.setChecked(s, 'leite', true));
    expect(done.bought).toBe(1);
    expect(stock(done.state, 'leite')).toBe(4);
    expect(list(done.state)).toEqual({});
    expect(validSnapshot(done.state)).toBe(true);
  });
  it('uma embalagem aberta conta até acabar e compra-se inteira; peso e volume são exatos', () => {
    let s = home(['mel', 0.2, 1, 'un'], ['queijo', 0.3, 1, 'kg'], ['leite', 1.5, 4, 'un']);
    expect(list(s)).toEqual({ queijo: 0.7, leite: 2 });
    s = a.adjustStock(s, 'mel', -0.2);
    expect(list(s)).toMatchObject({ mel: 1 });
  });
  it('o que chega para a receita não vai para as compras, mesmo no mínimo', () => {
    const r = a.saveRecipe(home(['azeite', 1, 1, 'un'], ['ovos', 2, 6, 'un'], ['carne', 0, null, 'kg']), {
      name: 'Assado', servings: 1, steps: '', ingredients: [{ name: 'azeite', unit: 'un', amount: 0.02 }, { name: 'ovos', unit: 'un', amount: 9 }, { name: 'carne', unit: 'kg', amount: 1 }],
    });
    let s = a.planMeal(r.state, r.id, 1, '2026-12-26');
    expect(list(s)).toEqual({ ovos: 7, carne: 1 });
    s = a.cookMeal(a.finishShopping(a.setChecked(a.setChecked(s, 'ovos', true), 'carne', true)).state, s.meals[0].id);
    expect(stock(s, 'azeite')).toBe(0.98);
    expect(list(s)).toEqual({ ovos: 6 });
  });
  it('nunca fica negativo e não altera o estado recebido', () => {
    const s = home(['ovos', 1, null, 'un']);
    expect(stock(a.adjustStock(s, 'ovos', -5), 'ovos')).toBe(0);
    expect(stock(s, 'ovos')).toBe(1);
  });
  it('compra parcial deixa o resto na lista, no automático e no manual', () => {
    let s = a.setTaking(a.setChecked(home(['arroz', 0, 5, 'kg']), 'arroz', true), 'arroz', 2);
    expect(list(a.finishShopping(s).state)).toEqual({ arroz: 3 });
    s = a.setTaking(a.setChecked(a.setOverride(home(['sal', 3, null, 'kg']), 'sal', 4), 'sal', true), 'sal', 1);
    expect(list(a.finishShopping(s).state)).toEqual({ sal: 3 });
  });
  it('finalizar só mexe na loja aberta', () => {
    let s = a.addStore(home(['pao', 0, 1, 'un'], ['cha', 0, 1, 'un']), 'Lidl', 'lidl');
    s = a.setChecked(a.setChecked(a.assignStore(s, 'pao', 'lidl'), 'pao', true), 'cha', true);
    const { state, bought } = a.finishShopping(s, 'lidl');
    expect(bought).toBe(1);
    expect(list(state)).toEqual({ cha: 1 });
    expect(a.removeStore(s, 'lidl').assignments).toEqual({});
  });
  it('adicionar à lista soma ao automático e converte a unidade', () => {
    const s = a.addToList(home(['arroz', 0, 1, 'kg']), { name: ' Arroz ', q: 500, unit: 'g', storeId: null });
    expect(list(s)).toEqual({ arroz: 1.5 });
    expect(() => a.addToList(s, { name: 'arroz', q: 1, unit: 'un', storeId: null })).toThrow(/kg/);
  });
  it('recusa nomes repetidos sem ligar a acentos ou maiúsculas', () => {
    const s = home(['Feijão', 1, null, 'kg'], ['Sal', 1, null, 'kg']);
    expect(() => a.addItem(s, { name: 'feijao', unit: 'kg', stock: 0, target: null })).toThrow(/já existe/);
    expect(() => a.editItem(s, 'Sal', { name: 'FEIJÃO', unit: 'kg', stock: 0, target: null })).toThrow(/outro produto/);
  });
});

describe('unidades', () => {
  it('trocar g por kg mantém a quantidade real; un por g não inventa conversão', () => {
    let s = a.setOverride(home(['ricota', 400, 600, 'g']), 'ricota', 250);
    s = a.editItem(s, 'ricota', { name: 'ricota', unit: 'kg', stock: 0.4, target: 0.6 });
    expect(s.overrides.ricota).toBe(0.25);
    const un = a.editItem(a.setOverride(home(['queijo', 2, null, 'un']), 'queijo', 1), 'queijo', { name: 'queijo', unit: 'g', stock: 300, target: null });
    expect(un.items[0]).toMatchObject({ unit: 'g', stock: 300 });
    expect(un.overrides).toEqual({});
  });
});

describe('receitas e menu', () => {
  const withRecipe = () => {
    const r = a.saveRecipe(home(['ricota', 0, null, 'g']), { name: 'Teste', servings: 2, steps: '', ingredients: [{ name: 'Ricota', unit: 'kg', amount: 0.2 }] });
    return { s: a.planMeal(a.planMeal(r.state, r.id, 2, '2026-12-24'), r.id, 4, '2026-12-25'), id: r.id };
  };
  it('soma as refeições, converte, compra e desconta ao cozinhar', () => {
    let { s } = withRecipe();
    expect(list(s)).toEqual({ ricota: 600 });
    expect(shoppingList(s)[0].recipes).toEqual(['Teste']);
    const meal = s.meals[0].id;
    expect(() => a.cookMeal(s, meal)).toThrow(/Falta/);
    s = a.finishShopping(a.setChecked(s, 'ricota', true)).state;
    expect(stock(s, 'ricota')).toBe(600);
    s = a.cookMeal(s, meal);
    expect(stock(s, 'ricota')).toBe(400);
    expect(s.meals).toHaveLength(1);
    expect(list(s)).toEqual({});
  });
  it('não deixa apagar o que está em uso', () => {
    const { s, id } = withRecipe();
    expect(() => a.removeItem(s, 'ricota')).toThrow(/Teste/);
    expect(() => a.removeRecipe(s, id)).toThrow(/refeições/);
  });
  it('ingrediente repetido é somado e unidade incompatível é recusada', () => {
    const s = home(['leite', 0, null, 'lt']);
    const base = { name: 'R', servings: 1, steps: '' };
    const r = a.saveRecipe(s, { ...base, ingredients: [{ name: 'leite', unit: 'ml', amount: 250 }, { name: 'Leite', unit: 'lt', amount: 1 }] });
    expect(r.state.recipes[0].ingredients).toEqual([{ id: 'leite', name: 'leite', unit: 'ml', amount: 1250 }]);
    expect(recipeStatus(r.state, r.state.recipes[0]).missing[0].lack).toBe(1.25);
    expect(recipeStatus(a.adjustStock(r.state, 'leite', 2), r.state.recipes[0])).toMatchObject({ missing: [], ready: true, enough: [{ id: 'leite' }] });
    expect(() => a.saveRecipe(s, { ...base, ingredients: [{ name: 'leite', unit: 'un', amount: 1 }] })).toThrow(/lt/);
  });
});

describe('importar lista', () => {
  it('lê frações, vírgulas, unidades por extenso e ignora o "de"', () => {
    expect(parseList('3 maçãs\n1/2 queijo\n400g de chocolate\n1 1/2 lt de leite\n- 2,5 quilos de arroz\n200 gramas chocolate').rows).toEqual([
      { name: 'maçãs', unit: 'un', amount: 3 },
      { name: 'queijo', unit: 'un', amount: 0.5 },
      { name: 'chocolate', unit: 'g', amount: 600 },
      { name: 'leite', unit: 'lt', amount: 1.5 },
      { name: 'arroz', unit: 'kg', amount: 2.5 },
    ]);
    expect(parseList('sal\n1/0 pão').errors).toEqual(['sal', '1/0 pão']);
  });
  it('converte para a unidade do estoque e pede confirmação quando não dá', () => {
    const s = home(['arroz', 9, 2, 'kg'], ['leite', 0, null, 'lt']);
    const { rows } = prepareImport(s, '500 g arroz\n6 leite\n2 pão');
    expect(rows.map((r) => r.finalAmount)).toEqual([0.5, null, 2]);
    expect(() => applyImport(s, rows)).toThrow(/leite/);
    rows[1].finalAmount = 6;
    const next = applyImport(s, rows);
    expect(next.items.map((i) => [i.name, i.stock, i.target])).toEqual([['arroz', 0.5, 2], ['leite', 6, null], ['Pão', 2, null]]);
  });
});

describe('dados guardados por versões anteriores', () => {
  it('converte o primeiro formato, com receita fixa e plano', () => {
    const s = normalize({
      items: [{ id: 'leite', name: 'Leite', unit: 'ml', stock: 500, target: 1000 }, { id: 'ricota', name: 'Ricota', unit: 'kg', stock: null, target: null, recipeFactor: 0.001 }],
      plan: 4, overrides: { leite: null, fantasma: 3 }, checked: {}, actual: {}, stores: [], assignments: {},
    })!;
    expect(s.meals).toMatchObject([{ recipeId: 'lasanha', servings: 4 }]);
    expect(s.recipes[0].ingredients).toEqual([{ id: 'leite', name: 'Leite', unit: 'ml', amount: 250 }, { id: 'ricota', name: 'Ricota', unit: 'kg', amount: 0.2 }]);
    expect(s.overrides).toEqual({});
    expect(s.items[1].stock).toBe(0);
  });
  it('recusa o que não é uma casa', () => {
    for (const bad of [null, [], 'x', {}, { items: [{ id: 'a', name: 'A', unit: 'un', stock: -1 }] }, { items: [{ id: '"><img', name: 'A', unit: 'un', stock: 1 }] }]) expect(normalize(bad)).toBeNull();
  });
});

describe('menu por dias', () => {
  const plan = () => {
    let s = home(['Tomate', 3, null, 'un']);
    s = a.saveRecipe(s, { id: 'r', name: 'Salada', servings: 2, steps: '★ 4,8 · 10 min\nCortar.', ingredients: [{ name: 'Tomate', amount: 2, unit: 'un' }] }).state;
    // Guardadas fora de ordem de propósito.
    return a.planMeal(a.planMeal(s, 'r', 2, '2027-01-02'), 'r', 2, '2026-12-30');
  };
  it('o que a primeira refeição gasta não conta para a seguinte', () => {
    const s = plan();
    const at = (date: string) => menuStatus(s).get(s.meals.find((m) => m.date === date)!.id)!;
    expect(at('2026-12-30').ready).toBe(true);
    expect(at('2027-01-02').missing[0]!.lack).toBe(1);
    expect(shoppingList(s).map((l) => l.total)).toEqual([1]);
    expect(stock(s, 'Tomate')).toBe(3);
  });
  it('mostra a nota só quando o preparo começa por ela', () => {
    expect(recipeNote(plan().recipes[0]!)).toBe('★ 4,8 · 10 min');
    expect(recipeNote({ ...plan().recipes[0]!, steps: 'Cortar.' })).toBe('');
  });
  it('os dias seguidos passam o ano sem saltar', () => {
    expect(nextDays(3, new Date(2026, 11, 30, 23, 50))).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });
});

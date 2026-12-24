import { describe, expect, it } from 'vitest';
import * as a from '../../src/domain/actions';
import { merge } from '../../src/domain/merge';
import type { Snapshot } from '../../src/domain/types';
import { SyncError, type Backend } from '../../src/sync/backend';
import { Engine, META_KEY, RECOVERY_KEY, STATE_KEY } from '../../src/sync/engine';
import { httpBackend } from '../../src/sync/http';

const memory = (init: Record<string, string> = {}) => {
  const data = new Map(Object.entries(init));
  return { data, get: async (k: string) => data.get(k) ?? null, set: async (k: string, v: string) => void data.set(k, v), remove: async (k: string) => void data.delete(k) };
};
class Server implements Backend {
  scope = 'teste';
  revision = 0;
  data: Snapshot | null = null;
  error: SyncError | null = null;
  beforeWrite?: () => void;
  async read(known: number | null) {
    if (this.error) throw this.error;
    return known === this.revision && this.data ? { revision: known, data: null, unchanged: true } : { revision: this.revision, data: structuredClone(this.data) };
  }
  async write(revision: number, data: Snapshot) {
    this.beforeWrite?.();
    this.beforeWrite = undefined;
    if (revision !== this.revision) return { ok: false as const };
    this.data = structuredClone(data);
    return { ok: true as const, revision: ++this.revision };
  }
}
const device = async (server: Backend | null, storage = memory()) => {
  const e = new Engine(storage, 1e6);
  await e.load();
  if (server) await e.attach(server);
  return e;
};
const base = (): Snapshot => ({
  ...a.emptySnapshot(),
  items: [{ id: 'leite', name: 'Leite', unit: 'un', stock: 5, target: 6 }, { id: 'ovos', name: 'Ovos', unit: 'un', stock: 12, target: 12 }],
});
const stockOf = (e: Engine) => Object.fromEntries(e.getView().state.items.map((i) => [i.id, i.stock]));
const pair = async () => {
  const server = new Server();
  const one = await device(server);
  one.commit(base());
  await one.sync();
  return { server, one, two: await device(server) };
};

describe('dois aparelhos', () => {
  it('alterações em produtos diferentes juntam-se sem perguntar', async () => {
    const { one, two, server } = await pair();
    one.commit(a.adjustStock(one.getView().state, 'leite', -1));
    two.commit(a.adjustStock(two.getView().state, 'ovos', -2));
    await one.sync();
    await two.sync();
    await one.sync();
    expect(stockOf(two)).toEqual({ leite: 4, ovos: 10 });
    expect(stockOf(one)).toEqual({ leite: 4, ovos: 10 });
    expect(server.data!.items).toEqual(one.getView().state.items);
    expect(two.getView().status).toBe('saved');
  });
  it.each([['local', 3], ['remote', 4]] as const)('o mesmo produto nos dois pergunta, e %s decide só esse', async (side, leite) => {
    const { one, two } = await pair();
    one.commit(a.adjustStock(one.getView().state, 'leite', -1));
    two.commit(a.adjustStock(a.adjustStock(two.getView().state, 'leite', -2), 'ovos', -1));
    await one.sync();
    await two.sync();
    expect(two.getView().conflict).toEqual({ whole: false, items: [{ label: 'Leite', local: '3\u00a0un em casa', remote: '4\u00a0un em casa' }] });
    await two.resolve(side);
    await one.sync();
    expect(stockOf(one)).toEqual({ leite, ovos: 11 });
    expect(two.getView()).toMatchObject({ status: 'saved', conflict: null });
  });
  it('duas baixas iguais também perguntam, para não perder um consumo', async () => {
    const { one, two } = await pair();
    for (const e of [one, two]) e.commit(a.adjustStock(e.getView().state, 'leite', -1));
    await one.sync();
    await two.sync();
    expect(two.getView().status).toBe('conflict');
  });
  it('gravação do outro no meio do envio é absorvida', async () => {
    const { one, two, server } = await pair();
    two.commit(a.adjustStock(two.getView().state, 'ovos', -1));
    server.beforeWrite = () => {
      server.data = a.adjustStock(server.data!, 'leite', -1);
      server.revision++;
    };
    await two.sync();
    await one.sync();
    expect(stockOf(one)).toEqual({ leite: 4, ovos: 11 });
  });
});

describe('segurança dos dados locais', () => {
  it('sem ligação guarda no aparelho e envia depois', async () => {
    const server = new Server();
    server.error = new SyncError('unavailable');
    const storage = memory();
    const e = await device(server, storage);
    e.commit(base());
    await e.sync();
    expect(e.getView().status).toBe('error');
    server.error = null;
    const again = await device(server, storage);
    expect(server.data).toEqual(base());
    expect(again.dirty).toBe(false);
  });
  it('aparelho com dados próprios e servidor com outros: escolhe a pessoa', async () => {
    const { server } = await pair();
    const other = { ...a.emptySnapshot(), items: [{ id: 'cha', name: 'Chá', unit: 'un' as const, stock: 1, target: null }] };
    const storage = memory({ [STATE_KEY]: JSON.stringify(other) });
    const e = await device(server, storage);
    expect(e.getView().conflict?.whole).toBe(true);
    expect(e.getView().state).toEqual(other);
    await e.resolve('remote');
    expect(e.getView().state).toEqual(base());
  });
  it('dados ilegíveis são postos de lado e nunca substituem o servidor', async () => {
    const { server } = await pair();
    const storage = memory({ [STATE_KEY]: '{estragado', [META_KEY]: '{"revision":1,"dirty":true}' });
    const e = await device(server, storage);
    expect(storage.data.get(RECOVERY_KEY)).toBe('{estragado');
    expect(e.getView()).toMatchObject({ recovered: true, status: 'saved', state: base() });
    expect(server.revision).toBe(1);
  });
  it('lê a sincronização da primeira versão', async () => {
    const { server } = await pair();
    const e = await device(server, memory({ [STATE_KEY]: JSON.stringify(base()), [META_KEY]: '{"revision":1,"dirty":false}' }));
    server.data = a.adjustStock(base(), 'ovos', -1);
    server.revision = 2;
    e.commit(a.adjustStock(e.getView().state, 'leite', -1));
    await e.sync();
    expect(stockOf(e)).toEqual({ leite: 4, ovos: 11 });
  });
  it('mudar de casa não mistura históricos e terminar sessão limpa tudo', async () => {
    const { one } = await pair();
    const other = new Server();
    other.scope = 'outra';
    await one.attach(other);
    expect(other.data).toEqual(base());
    await one.clear();
    expect(one.getView().state).toEqual(a.emptySnapshot());
  });
});

describe('juntar versões', () => {
  it('apagar num lado e alterar no outro é conflito; o que ainda é usado volta', () => {
    const b = a.saveRecipe(base(), { id: 'r', name: 'Omelete', servings: 1, steps: '', ingredients: [{ name: 'Ovos', unit: 'un', amount: 2 }] }).state;
    const noRecipe = a.removeRecipe(b, 'r');
    const planned = a.planMeal(b, 'r', 1, '2026-12-24');
    const kept = merge(b, noRecipe, planned);
    expect(kept.conflicts).toEqual([]);
    expect(kept.state.recipes).toHaveLength(1);
    expect(merge(base(), a.removeItem(base(), 'leite'), a.adjustStock(base(), 'leite', -1)).conflicts).toHaveLength(1);
  });
  it('unidade alterada num lado e quantidade no outro não se misturam', () => {
    const b = { ...base(), items: [{ id: 'sal', name: 'Sal', unit: 'kg' as const, stock: 1, target: null }] };
    const l = a.editItem(b, 'sal', { name: 'Sal', unit: 'g', stock: 1000, target: null });
    const m = merge(b, l, a.setOverride(b, 'sal', 2), 'remote');
    expect(m.conflicts).toHaveLength(1);
    expect([m.state.items[0].unit, m.state.overrides.sal]).toEqual(['kg', 2]);
  });
});

describe('servidor HTTP', () => {
  const reply = (body: string, init: ResponseInit) => httpBackend((async () => new Response(body, init)) as typeof fetch);
  it.each([
    ['none', 404, 'text/html'], ['none', 200, 'text/html'], ['auth', 401, 'application/json'], ['rejected', 422, 'application/json'], ['too-big', 413, 'application/json'], ['unavailable', 503, 'application/json'],
  ])('reconhece %s (%i)', async (kind, status, type) => {
    await expect(reply('{}', { status, headers: { 'content-type': type } }).read(1)).rejects.toMatchObject({ kind });
  });
});

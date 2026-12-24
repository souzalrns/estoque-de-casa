import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { emptySnapshot } from '../../src/domain/actions';

// PostgreSQL verdadeiro em memória, com o mínimo que o Supabase fornece (auth.users, auth.uid e papéis).
const [ANA, RUI, EVA] = ['1', '2', '3'].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
let db: PGlite;
const as = async <T = any>(user: string | null, sql: string, args: unknown[] = []): Promise<T[]> => {
  await db.exec(`reset role; select set_config('test.uid', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`);
  try {
    return (await db.query<T>(sql, args)).rows;
  } finally {
    await db.exec('reset role');
  }
};
const save = async (user: string, house: string, rev: number, data: unknown = emptySnapshot()) =>
  Number((await as(user, 'select save_state($1, $2, $3::jsonb) r', [house, rev, JSON.stringify(data)]))[0].r);

let house: string;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    insert into auth.users values ('${ANA}'), ('${RUI}'), ('${EVA}');`);
  await db.exec(readFileSync('supabase/migrations/20261224160000_casas.sql', 'utf8'));
  house = (await as(ANA, `select create_household('Casa') id`))[0].id;
});

describe('base de dados', () => {
  it('grava com revisão e recusa uma revisão antiga', async () => {
    expect(await save(ANA, house, 0)).toBe(1);
    expect(await save(ANA, house, 1)).toBe(2);
    expect((await as(ANA, 'select save_state($1, 1, $2::jsonb) r', [house, JSON.stringify(emptySnapshot())]))[0].r).toBeNull();
    expect((await as(ANA, 'select save_state($1, 0, $2::jsonb) r', [house, JSON.stringify(emptySnapshot())]))[0].r).toBeNull();
    await expect(save(ANA, house, 2, { items: 'x' })).rejects.toThrow(/invalidos/);
    await expect(save(ANA, house, 2, [])).rejects.toThrow(/invalidos/);
  });
  it('quem é de fora não vê nem grava nada', async () => {
    for (const t of ['households', 'household_members', 'household_state']) {
      expect(await as(EVA, `select * from ${t}`)).toEqual([]);
      await expect(as(null, `select * from ${t}`)).rejects.toThrow(/permission/);
    }
    await expect(save(EVA, house, 2)).rejects.toThrow(/sem acesso/);
    await expect(as(null, `select create_household('x')`)).rejects.toThrow(/permission/);
  });
  it('nem quem é da casa escreve diretamente nas tabelas ou lê convites', async () => {
    await expect(as(ANA, 'update household_state set revision = 99')).rejects.toThrow(/permission/);
    await expect(as(EVA, `insert into household_members values ('${house}', '${EVA}')`)).rejects.toThrow(/permission/);
    await expect(as(ANA, 'select * from private.household_invites')).rejects.toThrow(/permission/);
  });
  it('convite: uso único, com prazo, e uma casa por pessoa', async () => {
    const [{ code }] = await as(ANA, 'select create_invite() code');
    expect(code).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect((await as(RUI, 'select join_household($1) id', [code.toLowerCase()]))[0].id).toBe(house);
    await expect(as(EVA, 'select join_household($1)', [code])).rejects.toThrow(/convite/);
    await expect(as(RUI, `select create_household('outra')`)).rejects.toThrow(/unique/);
    const [{ code: late }] = await as(ANA, 'select create_invite() code');
    await db.exec(`update private.household_invites set expires_at = now() - interval '1 minute'`);
    await expect(as(EVA, 'select join_household($1)', [late])).rejects.toThrow(/convite/);
    await expect(as(EVA, 'select create_invite()')).rejects.toThrow(/sem casa/);
    expect(await save(RUI, house, 2)).toBe(3);
  });
  it('apagar a conta sai da casa; a última pessoa leva os dados', async () => {
    await as(ANA, 'select delete_account()');
    expect(await as(RUI, 'select name from households')).toEqual([{ name: 'Casa' }]);
    await as(RUI, 'select leave_household()');
    for (const t of ['households', 'household_state']) expect((await db.query(`select * from ${t}`)).rows).toEqual([]);
    expect((await db.query('select id from auth.users order by id')).rows).toEqual([{ id: RUI }, { id: EVA }]);
  });
});

// Contas, convites e casas separadas no navegador, com as regras reais da base de dados.
// O servidor do Supabase é simulado aqui; as permissões correm num PostgreSQL em memória.
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const API = 'http://supabase.test';
process.env.VITE_SUPABASE_URL = API;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'chave-publicavel-de-teste';
const outDir = 'dist/e2e-contas';
await build({ logLevel: 'error', build: { outDir } });
const site = await preview({ logLevel: 'error', build: { outDir }, preview: { port: 0 } });
const url = site.resolvedUrls.local[0];

const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
  create table auth.users(id uuid primary key default gen_random_uuid(), email text unique, password text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;`);
await db.exec(readFileSync('supabase/migrations/20261224160000_casas.sql', 'utf8'));
let queue = Promise.resolve();
const as = (uid, sql, args = []) =>
  (queue = queue.catch(() => {}).then(async () => {
    await db.exec(`reset role; select set_config('test.uid', '${uid}', false); set role ${uid ? 'authenticated' : 'anon'}`);
    try {
      return (await db.query(sql, args)).rows;
    } finally {
      await db.exec('reset role');
    }
  }));
const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function session(user) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return { access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, exp })}.x`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user: { id: user.id, email: user.email, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } };
}
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
async function answer(route) {
  const req = route.request();
  const send = (status, body) => route.fulfill({ status, headers, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return send(200);
  const u = new URL(req.url());
  const body = req.postData() ? req.postDataJSON() : {};
  const token = (req.headers().authorization ?? '').split('.')[1];
  const uid = token ? JSON.parse(Buffer.from(token, 'base64url')).sub : '';
  try {
    if (u.pathname === '/auth/v1/signup') {
      const [user] = (await db.query('insert into auth.users(email, password) values ($1, $2) returning id, email', [body.email, body.password])).rows;
      return send(200, session(user));
    }
    if (u.pathname === '/auth/v1/token') {
      const [user] = (await db.query('select id, email from auth.users where email = $1 and password = $2', [body.email, body.password])).rows;
      return user ? send(200, session(user)) : send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
    }
    if (u.pathname === '/auth/v1/logout') return send(204);
    const rpc = u.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
    if (rpc) {
      const names = Object.keys(body);
      const args = names.map((k) => (k === 'p_snapshot' ? JSON.stringify(body[k]) : body[k]));
      const [row] = await as(uid, `select public.${rpc}(${names.map((k, i) => `${k} => $${i + 1}`)}) r`, args);
      return send(200, row.r === '' ? null : row.r);
    }
    const table = u.pathname.match(/^\/rest\/v1\/(households|household_state)$/)[1];
    const house = u.searchParams.get('household_id')?.replace('eq.', '');
    const rows = await as(uid, `select ${u.searchParams.get('select')} from ${table} ${house ? 'where household_id = $1' : ''}`, house ? [house] : []);
    const single = req.headers().accept?.includes('pgrst.object');
    return send(200, single ? rows[0] : rows);
  } catch (e) {
    return send(400, { code: e.code, message: e.message });
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
const errors = [];
async function phone() {
  const context = await browser.newContext({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await context.route(API + '/**', answer);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  const button = (name) => page.getByRole('button', { name, exact: true }).click();
  const fill = (label, v) => page.getByLabel(label).fill(v);
  await page.click('nav button:has-text("Casa")');
  return {
    page,
    button,
    fill,
    tab: (t) => page.click(`nav button:has-text("${t}")`),
    pill: (t) => page.waitForSelector(`.pill:text-is("${t}")`),
    async signUp(email) {
      await button('Criar conta');
      await fill('E-mail', email);
      await fill('Senha', 'senha-de-teste-1');
      await page.locator('form button').click();
      await page.waitForSelector('text=Escolha a casa');
    },
  };
}
try {
  const ana = await phone();
  await ana.fill('E-mail', 'ana@casa.test');
  await ana.fill('Senha', 'errada');
  await ana.button('Entrar');
  await ana.page.waitForSelector('text=E-mail ou senha incorretos.');
  // O que já existia no aparelho sobe para a casa nova.
  await ana.tab('Estoque');
  await ana.button('Adicionar produto');
  await ana.fill('Nome', 'Café');
  await ana.fill('Tenho agora', '2');
  await ana.button('Guardar');
  await ana.tab('Casa');
  await ana.signUp('ana@casa.test');
  await ana.button('Criar casa');
  await ana.pill('Sincronizado');
  await ana.button('Convidar alguém');
  const code = await ana.page.locator('.code strong').innerText();
  if (process.env.E2E_SHOTS) await ana.page.screenshot({ path: join(process.env.E2E_SHOTS, '12-convite.png') });

  const rui = await phone();
  await rui.signUp('rui@casa.test');
  await rui.button('Tenho um código');
  await rui.fill('Código do convite', code);
  await rui.button('Entrar na casa');
  await rui.pill('Sincronizado');
  await rui.tab('Estoque');
  await rui.page.getByRole('button', { name: /Usei 1 un de Café/ }).click();
  await rui.pill('Sincronizado');
  await ana.button('Sincronizar agora');
  await ana.tab('Estoque');
  await ana.page.waitForFunction(() => document.querySelector('output')?.innerText.startsWith('1'));

  const eva = await phone();
  await eva.signUp('eva@casa.test');
  await eva.button('Tenho um código');
  await eva.fill('Código do convite', code);
  await eva.button('Entrar na casa');
  await eva.page.waitForSelector('text=já foi usado');
  await eva.button('Criar uma casa');
  await eva.button('Criar casa');
  await eva.pill('Sincronizado');
  await eva.tab('Estoque');
  await eva.page.waitForSelector('text=O estoque está vazio');

  // Sair apaga a cópia local; entrar outra vez traz a casa.
  await rui.tab('Casa');
  await rui.button('Terminar sessão');
  await rui.button('Terminar');
  await rui.page.waitForSelector('text=Partilhar a casa');
  assert.equal(await rui.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('estq')).length), 0);
  await rui.fill('E-mail', 'rui@casa.test');
  await rui.fill('Senha', 'senha-de-teste-1');
  await rui.button('Entrar');
  await rui.pill('Sincronizado');
  await rui.button('Apagar a minha conta');
  await rui.button('Apagar conta');
  await rui.page.waitForSelector('text=Partilhar a casa');
  assert.deepEqual((await db.query('select email from auth.users order by email')).rows.map((r) => r.email), ['ana@casa.test', 'eva@casa.test']);
  assert.deepEqual(errors, []);
  console.log('E2E CONTAS PASS');
} catch (e) {
  for (const [i, c] of browser.contexts().entries()) if (process.env.E2E_SHOTS) await c.pages()[0].screenshot({ path: join(process.env.E2E_SHOTS, `falha-${i}.png`) });
  console.error(errors);
  throw e;
} finally {
  await browser.close();
  await site.close();
  await db.close();
  rmSync(outDir, { recursive: true, force: true });
}

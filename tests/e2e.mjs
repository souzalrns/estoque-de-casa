// Fluxo completo no navegador: dois aparelhos ligados ao mesmo servidor próprio.
// Requer `npm run build:web`. Imagens em E2E_SHOTS, se definido.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createStandalone } from '../standalone/server.mjs';

const password = 'senha-so-para-testes-'.repeat(2);
const dir = mkdtempSync(join(tmpdir(), 'estoque-e2e-'));
const config = { password, origin: 'http://127.0.0.1:0', secure: false, dbPath: join(dir, 'e2e.sqlite') };
const server = createStandalone(config);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
config.origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
const errors = [];
const shots = process.env.E2E_SHOTS;

async function phone(options = {}) {
  const context = await browser.newContext({ viewport: { width: 375, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'pt-PT', reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|401|Failed to load/.test(m.text()) && errors.push(m.text()));
  await page.goto(config.origin);
  await page.fill('input[name=password]', password);
  await page.click('button');
  await page.waitForSelector('h1:text("Estoque")');
  const ui = {
    page,
    context,
    tab: (name) => page.click(`nav button:has-text("${name}")`),
    button: (name) => page.getByRole('button', { name, exact: true }).click(),
    fill: (label, value) => page.getByLabel(label, { exact: true }).fill(value),
    pill: (text) => page.waitForSelector(`.pill:text-is("${text}")`),
    stock: async (name) => (await page.locator('.row', { hasText: name }).locator('output').innerText()).replace(/\s+/g, ' '),
    // Nada pode sair do ecrã nem ficar pequeno demais para o dedo.
    async look(name) {
      const bad = await page.evaluate(() => {
        const out = [];
        if (document.documentElement.scrollWidth > innerWidth) out.push('largura ' + document.documentElement.scrollWidth);
        for (const el of document.querySelectorAll('button, select, input:not([hidden])')) {
          const r = el.getBoundingClientRect();
          if (r.width && (r.right > innerWidth + 1 || r.left < -1 || (el.type !== 'checkbox' && r.height < 36))) out.push(el.outerHTML.slice(0, 80));
        }
        for (const g of document.querySelectorAll('.two')) {
          const w = new Set([...g.children].map((c) => Math.round(c.getBoundingClientRect().width)));
          if (w.size > 1) out.push('colunas desiguais: ' + g.innerText);
        }
        return out;
      });
      assert.deepEqual(bad, [], name);
      if (shots) await page.screenshot({ path: join(shots, name + '.png') });
    },
  };
  return ui;
}
async function add(ui, name, unit, stock, target) {
  await ui.button('Adicionar produto');
  await ui.fill('Nome', name);
  await ui.page.selectOption('dialog select', unit);
  await ui.fill('Tenho agora', stock);
  await ui.fill('Quero ter sempre', target);
  await ui.button('Guardar');
  await ui.page.waitForSelector('dialog', { state: 'detached' });
}

try {
  const a = await phone();
  await a.look('01-vazio');
  await add(a, 'Leite', 'lt', '4', '4');
  await add(a, 'Ovos', 'un', '6', '6');
  await add(a, 'Arroz', 'kg', '1,5', '1');

  // Nome repetido: o aviso tem de se ver com a folha aberta.
  await a.button('Adicionar produto');
  await a.fill('Nome', 'leite');
  await a.look('02-novo-produto');
  await a.button('Guardar');
  await a.page.locator('dialog >> text=Esse produto já existe.').waitFor();
  await a.button('Fechar');

  // O pedido original: baixar com um toque e a lista fazer-se sozinha.
  for (let i = 0; i < 2; i++) await a.page.getByRole('button', { name: 'Usei 1 un de Ovos' }).click();
  assert.equal(await a.stock('Ovos'), '4 un');
  await a.pill('Sincronizado');
  await a.look('03-estoque');
  await a.tab('Compras');
  await a.page.locator('.row', { hasText: 'Ovos' }).locator('text=2 un').waitFor();
  assert.equal(await a.page.locator('.row').count(), 1);

  await a.button('Nova loja');
  await a.fill('Nome', 'Mercado');
  await a.button('Criar');
  await a.button('Adicionar item');
  await a.fill('Produto', 'Tomate');
  await a.fill('Quantidade', '3');
  await a.button('Adicionar');
  await a.page.locator('.option', { hasText: 'Todas as lojas' }).click();
  await a.page.getByLabel('Ovos no carrinho').check();
  await a.look('04-compras');
  await a.page.locator('.what', { hasText: 'Tomate' }).click();
  await a.look('05-item');
  await a.button('Fechar');
  await a.button('Finalizar compra (1)');
  await a.button('Finalizar');
  await a.tab('Estoque');
  assert.equal(await a.stock('Ovos'), '6 un');

  // Receita: falta ingrediente, vai ao menu, compra-se e cozinha-se.
  await a.tab('Receitas');
  await a.button('Nova receita');
  await a.page.getByRole('main').getByLabel('Nome').fill('Omelete de tomate');
  await a.page.click('summary');
  await a.page.locator('details textarea').fill('4 ovos\n200 g de queijo\n- 1/4 lt de leite');
  await a.button('Passar para a receita');
  await a.look('06-receita-editar');
  await a.button('Guardar receita');
  await a.page.locator('text=Falta 200 g').waitFor();
  await a.look('07-receita');
  await a.button('Pôr no menu');
  // Diz logo o que há e o que falta; às compras só vai o que falta.
  await a.page.locator('.day', { hasText: 'Falta comprar: Queijo' }).locator('text=Já tem em casa: Ovos, Leite').waitFor();
  await a.look('14-menu-falta');
  await a.button('Ver compras');
  await a.page.locator('.row', { hasText: 'queijo' }).locator('text=para Omelete de tomate').waitFor();
  assert.equal(await a.page.locator('.row', { hasText: 'Leite' }).count(), 0);
  await a.page.locator('.row', { hasText: 'queijo' }).locator('text=200 g').waitFor();
  await a.page.getByLabel('Queijo no carrinho').check();
  await a.button('Finalizar compra (1)');
  await a.button('Finalizar');
  await a.tab('Menu');
  assert.equal(await a.page.locator('.day').count(), 10);
  await a.page.locator('.day', { hasText: 'Omelete de tomate' }).locator('.what').click();
  await a.look('08-menu');
  await a.button('Cozinhei');
  await a.page.locator('text=Toque num dia para escolher a receita').waitFor();
  // Um dia livre leva às receitas já com esse dia escolhido.
  await a.page.locator('.day').nth(3).getByRole('button', { name: 'Escolher receita' }).click();
  await a.page.locator('.what', { hasText: 'Omelete de tomate' }).click();
  assert.equal(await a.page.locator('.option[aria-pressed=true]').count(), 1);
  assert.equal(await a.page.locator('.option').nth(3).getAttribute('aria-pressed'), 'true');
  await a.tab('Estoque');
  assert.equal(await a.stock('Ovos'), '2 un');
  assert.equal(await a.stock('Leite'), '3,75 lt');
  await a.button('Desfazer');
  assert.equal(await a.stock('Ovos'), '6 un');
  await a.pill('Sincronizado');

  // Segundo aparelho, em ecrã pequeno e modo escuro.
  const b = await phone({ viewport: { width: 320, height: 640 }, colorScheme: 'dark' });
  await b.pill('Sincronizado');
  assert.equal(await b.stock('Ovos'), '6 un');
  await b.look('09-escuro-320');

  // Sem internet nos dois: alterações diferentes juntam-se, iguais perguntam.
  await a.page.waitForFunction(() => navigator.serviceWorker.controller);
  await a.context.setOffline(true);
  await a.page.reload();
  await a.page.waitForSelector('h1:text("Estoque")');
  await a.page.getByRole('button', { name: 'Usei 1 un de Ovos' }).click();
  await a.page.getByRole('button', { name: 'Usei 0,1 lt de Leite' }).click();
  await a.pill('Sem ligação');
  await b.page.getByRole('button', { name: 'Usei 0,1 kg de Arroz' }).click();
  await b.page.getByRole('button', { name: 'Usei 1 un de Ovos' }).click();
  await b.page.getByRole('button', { name: 'Usei 1 un de Ovos' }).click();
  await b.page.waitForTimeout(700);
  await b.pill('Sincronizado');
  await a.context.setOffline(false);
  await a.pill('Escolher versão');
  await a.look('10-conflito');
  assert.equal(await a.page.locator('.alert li').count(), 1);
  await a.button('Ficar com o outro');
  await a.pill('Sincronizado');
  assert.deepEqual([await a.stock('Ovos'), await a.stock('Leite'), await a.stock('Arroz')], ['4 un', '3,9 lt', '1,4 kg']);
  await b.tab('Casa');
  await b.button('Sincronizar agora');
  await b.pill('Sincronizado');
  await b.look('11-casa');
  await b.tab('Estoque');
  assert.equal(await b.stock('Leite'), '3,9 lt');

  // Cópia de segurança: exportar, estragar, restaurar.
  await a.tab('Casa');
  const [download] = await Promise.all([a.page.waitForEvent('download'), a.button('Exportar')]);
  const copy = await download.path();
  assert.equal(JSON.parse(readFileSync(copy, 'utf8')).items.length, 5);
  const input = a.page.locator('input[type=file]');
  await a.button('Restaurar');
  await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"items":[{}]}') });
  await a.page.locator('dialog >> text=não é uma cópia').waitFor();
  await a.look('13-restaurar');
  await a.button('Fechar');
  await a.tab('Estoque');
  await a.page.locator('.what', { hasText: 'Tomate' }).click();
  await a.button('Apagar');
  await a.page.locator('dialog dialog, dialog').last().getByRole('button', { name: 'Apagar', exact: true }).click();
  await a.page.waitForFunction(() => document.querySelectorAll('.row').length === 4);
  await a.tab('Casa');
  // Por ficheiro abre a confirmação; colado também, que é o caminho no telemóvel.
  await a.button('Restaurar');
  await input.setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: readFileSync(copy) });
  await a.page.locator('text=Substitui os dados atuais').waitFor();
  await a.button('Cancelar');
  await a.button('Restaurar');
  await a.page.locator('dialog textarea').fill(readFileSync(copy, 'utf8'));
  await a.button('Continuar');
  await a.page.locator('text=Substitui os dados atuais').waitFor();
  await a.page.locator('dialog').getByRole('button', { name: 'Restaurar', exact: true }).click();
  await a.tab('Estoque');
  await a.page.waitForFunction(() => document.querySelectorAll('.row').length === 5);
  await a.pill('Sincronizado');

  // Terminar sessão apaga a cópia local.
  await a.tab('Casa');
  await a.button('Terminar sessão neste aparelho');
  await a.button('Terminar');
  await a.page.waitForURL('**/login');
  assert.equal(await a.page.evaluate(() => localStorage.length), 0);
  assert.deepEqual(errors, []);
  console.log('E2E PASS');
} catch (e) {
  if (shots) for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: join(shots, `falha-${i}.png`) });
  console.error('Erros da página:', errors);
  throw e;
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  rmSync(dir, { recursive: true, force: true });
}

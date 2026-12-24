// Gera todos os ícones e ecrãs de abertura a partir de assets/icon.svg. Só é preciso quando o desenho muda.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const svg = 'data:image/svg+xml;base64,' + readFileSync('assets/icon.svg').toString('base64');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
const page = await browser.newPage();
/** scale: tamanho do desenho em relação ao lado menor. */
async function draw(file, width, height, { scale = 1, background = '#164239', round = false } = {}) {
  await page.setViewportSize({ width, height });
  const side = Math.min(width, height) * scale;
  await page.setContent(`<style>*{margin:0}div{width:${width}px;height:${height}px;display:grid;place-items:center;overflow:hidden;${background ? `background:${background};` : ''}${round ? 'border-radius:50%;' : ''}}</style><div><img src="${svg}" width="${side}" height="${side}"></div>`);
  await page.locator('img').evaluate((i) => i.decode());
  writeFileSync(file, await page.screenshot({ omitBackground: !background || round }));
}
await draw('public/icon-192.png', 192, 192);
await draw('public/icon-512.png', 512, 512);
await draw('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', 1024, 1024);
const splash = 'ios/App/App/Assets.xcassets/Splash.imageset';
for (const f of readdirSync(splash).filter((f) => f.endsWith('.png'))) await draw(join(splash, f), 2732, 2732, { scale: 0.3 });

const res = 'android/app/src/main/res';
for (const [density, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  await draw(`${res}/mipmap-${density}/ic_launcher.png`, 48 * k, 48 * k);
  await draw(`${res}/mipmap-${density}/ic_launcher_round.png`, 48 * k, 48 * k, { round: true });
  await draw(`${res}/mipmap-${density}/ic_launcher_foreground.png`, 108 * k, 108 * k, { scale: 0.72, background: null });
}
for (const dir of readdirSync(res).filter((d) => d.startsWith('drawable'))) {
  if (!readdirSync(join(res, dir)).includes('splash.png')) continue;
  const png = readFileSync(join(res, dir, 'splash.png'));
  await draw(join(res, dir, 'splash.png'), png.readUInt32BE(16), png.readUInt32BE(20), { scale: 0.4 });
}
await browser.close();

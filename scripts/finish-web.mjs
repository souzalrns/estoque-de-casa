// Diz ao service worker que ficheiros guardar para a app abrir sem internet.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = 'dist/web';
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== 'sw.js')
  .map((f) => relative(root, join(f.parentPath, f.name)).split(sep).join('/'))
  .sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(root, f)));
const shell = ['./', ...files.filter((f) => f !== 'index.html').map((f) => './' + f)];
const sw = readFileSync('public/sw.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace("['__SHELL__']", JSON.stringify(shell));
if (sw.includes('__SHELL__')) throw Error('sw.js sem a lista de ficheiros');
writeFileSync(join(root, 'sw.js'), sw);
console.log(`Service worker: ${shell.length} ficheiros`);

// Junta a app e a API num só ficheiro para o ChatGPT Sites: dist/server/index.js.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';

const types = { '.html': 'text/html; charset=utf-8', '.webmanifest': 'application/manifest+json', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };
const root = 'dist/web';
const assets = {};
for (const f of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!f.isFile()) continue;
  const file = join(f.parentPath, f.name);
  const type = types[extname(file)];
  if (!type) throw Error('Tipo de ficheiro desconhecido: ' + file);
  const binary = type === 'image/png';
  assets['/' + relative(root, file).split(sep).join('/')] = { type, binary, body: readFileSync(file).toString(binary ? 'base64' : 'utf8') };
}
rmSync('dist/server', { recursive: true, force: true });
await build({
  stdin: { contents: `import { makeWorker } from './worker/handler.mjs';\nexport default makeWorker(${JSON.stringify(assets)});`, resolveDir: '.', loader: 'js' },
  bundle: true,
  format: 'esm',
  target: 'es2022',
  charset: 'utf8',
  outfile: 'dist/server/index.js',
});
mkdirSync('dist/.openai', { recursive: true });
cpSync('.openai/hosting.json', 'dist/.openai/hosting.json');

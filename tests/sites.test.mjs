import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';

const get=path=>worker.fetch(new Request('https://casa.example'+path),{});
test('Sites artefact serves the built app, its assets and the API',async()=>{
 const page=await get('/');assert.equal(page.status,200);
 const html=await page.text();
 for(const [,path] of html.matchAll(/(?:src|href)="\.(\/[^"]+)"/g)){const r=await get(path);assert.equal(r.status,200,path);assert.ok((await r.arrayBuffer()).byteLength>0);}
 const sw=await (await get('/sw.js')).text();assert.doesNotMatch(sw,/__(SHELL|VERSION)__/);
 for(const path of JSON.parse(sw.match(/SHELL = (\[.*?\]);/)[1]))assert.equal((await get(path.slice(1))).status,200,path);
 assert.equal((await get('/api/state')).status,401);
 assert.equal((await get('/nada')).status,404);
});

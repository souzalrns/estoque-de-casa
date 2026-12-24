import fs from 'node:fs/promises';
const assets={};
const original=await fs.readFile('worker/handler.mjs','utf8');
const validation=original.slice(original.indexOf('const units='),original.indexOf('const read=')).replace('export function validSnapshot','function validSnapshot');

for(const [name,type] of Object.entries({'index.html':'text/html; charset=utf-8','manifest.webmanifest':'application/manifest+json','sw.js':'text/javascript; charset=utf-8','icon-192.png':'image/png','icon-512.png':'image/png'})){
 let b=await fs.readFile('public/'+name);const binary=type==='image/png';
 if(name==='index.html'){let html=b.toString('utf8');html=html.replace('/* BACKUP_VALIDATION */return false;',validation+'return validSnapshot(s);');b=Buffer.from(html);}
 assets['/'+name]={type,binary,body:b.toString(binary?'base64':'utf8')};
}
await fs.rm('dist',{recursive:true,force:true});await fs.mkdir('dist/server',{recursive:true});await fs.mkdir('dist/.openai',{recursive:true});
const handler=(await fs.readFile('worker/handler.mjs','utf8')).replaceAll('export function ','function ').replaceAll('export async function ','async function ');
await fs.writeFile('dist/server/index.js',handler+'\nconst assets='+JSON.stringify(assets)+';\nexport default makeWorker(assets);\n');
await fs.copyFile('.openai/hosting.json','dist/.openai/hosting.json');

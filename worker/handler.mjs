const MAX_BYTES=1000000;
const json=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const units=new Set(['un','g','kg','ml','lt']);
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const text=(v,max=100)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e9;
const servings=v=>Number.isSafeInteger(v)&&v>=1&&v<=100;
const dict=v=>v&&typeof v==='object'&&!Array.isArray(v);
const mapOK=(v,test)=>dict(v)&&Object.entries(v).every(([k,x])=>id(k)&&test(x));
const unique=a=>new Set(a.map(x=>x.id)).size===a.length;
export function validSnapshot(s){
 if(!dict(s)||!Array.isArray(s.items)||s.items.length>5000||!s.items.every(i=>dict(i)&&id(i.id)&&text(i.name)&&units.has(i.unit)&&number(i.stock)&&(i.target==null||number(i.target)))||!unique(s.items))return false;
 if(!Array.isArray(s.stores)||s.stores.length>300||!s.stores.every(i=>dict(i)&&id(i.id)&&text(i.name))||!unique(s.stores))return false;
 const products=new Set(s.items.map(x=>x.id)),storeIds=new Set(s.stores.map(x=>x.id));
 if(!Array.isArray(s.recipes)||s.recipes.length>3000||!s.recipes.every(r=>dict(r)&&id(r.id)&&text(r.name)&&servings(r.servings)&&typeof r.steps==='string'&&r.steps.length<=30000&&Array.isArray(r.ingredients)&&r.ingredients.length>0&&r.ingredients.length<=500&&r.ingredients.every(i=>dict(i)&&products.has(i.id)&&text(i.name)&&units.has(i.unit)&&number(i.amount)&&i.amount>0))||!unique(s.recipes))return false;
 const recipes=new Set(s.recipes.map(x=>x.id));
 if(!Array.isArray(s.meals)||s.meals.length>5000||!s.meals.every(m=>dict(m)&&id(m.id)&&recipes.has(m.recipeId)&&servings(m.servings)&&typeof m.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(m.date))||!unique(s.meals))return false;
 return mapOK(s.overrides,v=>v===null||number(v))&&mapOK(s.actual,v=>v===null||number(v))&&mapOK(s.checked,v=>typeof v==='boolean')&&mapOK(s.assignments,v=>storeIds.has(v));
}
const read=async db=>{
 const r=await db.prepare("SELECT revision, snapshot, updated_at FROM household_state WHERE household_id = ?").bind('home').first();
 return r?{revision:r.revision,data:JSON.parse(r.snapshot),updatedAt:r.updated_at}:{revision:0,data:null};
};
export async function api(request,env){
 if(!request.headers.get('oai-authenticated-user-id'))return json({error:'Autenticação necessária'},401);
 if(!env.DB)return json({error:'Base indisponível'},503);
 const method=request.method;
 if(method==='GET')return json(await read(env.DB));
 if(method!=='PUT')return json({error:'Método não permitido'},405);
 if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Origem não autorizada'},403);
 if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return json({error:'Formato inválido'},415);
 const bytes=await request.arrayBuffer();
 if(bytes.byteLength>MAX_BYTES)return json({error:'Limite de dados excedido'},413);
 let body;try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{return json({error:'JSON inválido'},400);}
 if(!Number.isSafeInteger(body?.revision)||body.revision<0||!validSnapshot(body.data))return json({error:'Dados inválidos'},422);
 const snapshot=JSON.stringify(body.data),now=new Date().toISOString();
 const write=body.revision===0
 ?await env.DB.prepare("INSERT INTO household_state(household_id,revision,snapshot,updated_at) VALUES (?,1,?,?) ON CONFLICT(household_id) DO NOTHING").bind('home',snapshot,now).run()
 :await env.DB.prepare("UPDATE household_state SET revision=revision+1, snapshot=?, updated_at=? WHERE household_id=? AND revision=?").bind(snapshot,now,'home',body.revision).run();
 if(write.meta.changes!==1)return json(await read(env.DB),409);
 return json({revision:body.revision+1,updatedAt:now});
}
export function makeWorker(assets){
 return {async fetch(request,env){
   const path=new URL(request.url).pathname;
   if(path==='/api/state'){try{return await api(request,env);}catch(e){console.error('State storage failure',e?.message);return json({error:'Armazenamento indisponível'},503);}}
   if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405});
   const asset=assets[path==='/'?'/index.html':path];
   if(!asset)return new Response('Not found',{status:404});
   const body=asset.binary?Uint8Array.from(atob(asset.body),c=>c.charCodeAt(0)):asset.body;
   return new Response(request.method==='HEAD'?null:body,{headers:{'Content-Type':asset.type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff',...(path==='/sw.js'?{'Service-Worker-Allowed':'/'}:{})}});
 }};
}

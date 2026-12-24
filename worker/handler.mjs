import {MAX_BYTES,validSnapshot} from '../shared/snapshot.mjs';
export {validSnapshot};
const json=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const read=async db=>{
 const r=await db.prepare("SELECT revision, snapshot, updated_at FROM household_state WHERE household_id = ?").bind('home').first();
 return r?{revision:r.revision,data:JSON.parse(r.snapshot),updatedAt:r.updated_at}:{revision:0,data:null};
};
export async function api(request,env){
 if(!request.headers.get('oai-authenticated-user-id'))return json({error:'Autenticação necessária'},401);
 if(!env.DB)return json({error:'Base indisponível'},503);
 const method=request.method;
 if(method==='GET'){
  // A app manda a revisão que já tem: se for a última, não se reenviam os dados.
  const known=new URL(request.url).searchParams.get('revision'),state=await read(env.DB);
  return json(known!==null&&state.data&&Number(known)===state.revision?{revision:state.revision,data:null,unchanged:true}:state);
 }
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
   return new Response(request.method==='HEAD'?null:body,{headers:{'Content-Type':asset.type,'Cache-Control':path.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache','X-Content-Type-Options':'nosniff',...(path==='/sw.js'?{'Service-Worker-Allowed':'/'}:{})}});
 }};
}

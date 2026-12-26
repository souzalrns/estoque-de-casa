import http from 'node:http';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { api } from '../worker/handler.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const maxBody=1_020_000;
const sessionAge=7*24*60*60;
const loopback=new Set(['localhost','127.0.0.1','[::1]']);
const hash=value=>createHash('sha256').update(value).digest();
const equal=(a,b)=>timingSafeEqual(hash(a),hash(b));
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const redirect=(where,headers={})=>new Response(null,{status:303,headers:{Location:where,'Cache-Control':'no-store',...headers}});
const types={'.html':'text/html; charset=utf-8','.webmanifest':'application/manifest+json','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};

// Configuração explícita: uma casa por instância. Não aceitar HTTP remoto.
export function configuration(env=process.env){
 const password=env.ESTOQUE_PASSWORD;
 if(typeof password!=='string'||password.length<32||password.length>512)throw Error('ESTOQUE_PASSWORD obrigatório: use uma senha aleatória de pelo menos 32 caracteres.');
 const origin=new URL(env.ESTOQUE_ORIGIN||'http://127.0.0.1:8787');
 if(origin.origin!==(env.ESTOQUE_ORIGIN||'http://127.0.0.1:8787')||origin.username||origin.password)throw Error('ESTOQUE_ORIGIN deve ser a origem exata, sem caminho ou barra final.');
 if(origin.protocol!=='https:'&&!(origin.protocol==='http:'&&loopback.has(origin.hostname)))throw Error('Acesso remoto exige HTTPS.');
 const host=env.ESTOQUE_HOST||'127.0.0.1',port=Number(env.ESTOQUE_PORT||8787);
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Porta inválida.');
 if(origin.protocol==='http:'&&!loopback.has(host))throw Error('Em HTTP, escutar apenas em loopback.');
 return {password,origin:origin.origin,secure:origin.protocol==='https:',host,port,dbPath:resolve(env.ESTOQUE_DB||resolve(root,'data','estoque.sqlite'))};
}
export function openDatabase(filename){
 if(filename!==':memory:'){mkdirSync(dirname(filename),{recursive:true,mode:0o700});}
 const sql=new DatabaseSync(filename);
 if(filename!==':memory:')chmodSync(filename,0o600);
 sql.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
 sql.exec(readFileSync(resolve(root,'drizzle/0000_household.sql'),'utf8'));
 return {close:()=>sql.close(),prepare(query){return {bind(...args){const stmt=sql.prepare(query);return {first:async()=>stmt.get(...args),run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}})};}};}};
}
function sessionManager(config){
 const cookieName=config.secure?'__Host-estoque_session':'estoque_session';
 const key=createHmac('sha256',config.password).update('estoque-session-v1').digest();
 const sign=value=>createHmac('sha256',key).update(value).digest('base64url');
 const flags='Path=/; HttpOnly; SameSite=Strict'+(config.secure?'; Secure':'');
 return {
  issue(){const part=String(Math.floor(Date.now()/1000)+sessionAge)+'.'+randomBytes(24).toString('base64url');return cookieName+'='+part+'.'+sign(part)+'; '+flags+'; Max-Age='+sessionAge;},
  clear(){return cookieName+'=; '+flags+'; Max-Age=0';},
  valid(raw){
   const value=(raw||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
   if(!value||value.length>200)return false;
   const [expiry,nonce,signature,...extra]=value.split('.');
   if(extra.length||!/^\d{10}$/.test(expiry)||!nonce||!signature||Number(expiry)<=Date.now()/1000)return false;
   return equal(signature,sign(expiry+'.'+nonce));
  }
 };
}
const loginPage=(message='')=>new Response(`<!doctype html><html lang="pt"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Estoque de Casa</title><style>
*{box-sizing:border-box}body{margin:0;background:#f5f7f3;color:#172e28;font:16px/1.5 system-ui,sans-serif;display:grid;min-height:100vh;place-items:center;padding:20px}main{width:min(100%,390px);background:white;border:1px solid #dce4da;border-radius:20px;padding:24px}h1{font-size:1.75rem;margin:0 0 8px}p{color:#4d635b;margin:0 0 20px}label{display:grid;gap:6px;font-weight:650}input,button{font:inherit;width:100%;min-height:48px;border-radius:9px;padding:10px;border:1px solid #aebfb4}button{background:#164239;color:white;border:0;margin-top:12px;font-weight:700}.error{color:#8a4228;margin-top:12px}
</style><main><h1>Estoque de Casa</h1><p>Entre com a senha partilhada da sua casa.</p><form method="post" action="/login"><label>Senha da casa<input name="password" type="password" autocomplete="current-password" maxlength="512" required></label><button>Entrar</button></form>${message?'<p role="alert" class="error">'+message+'</p>':''}</main></html>`,{status:message?401:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
function assets(){
 const folder=resolve(root,'dist/web');
 if(!existsSync(resolve(folder,'index.html')))throw Error('Falta preparar a aplicação: corra npm run build:web.');
 const files=new Map();
 for(const entry of readdirSync(folder,{recursive:true,withFileTypes:true})){
  if(!entry.isFile())continue;
  const file=resolve(entry.parentPath,entry.name),path='/'+relative(folder,file).split(sep).join('/');
  const type=types[extname(file)];
  if(type)files.set(path,{type,body:readFileSync(file)});
 }
 // A mesma interface de todas as versões. A marca só diz que aqui existe sessão por senha da casa.
 const html=files.get('/index.html');
 html.body=html.body.toString('utf8').replace('<body>','<body data-standalone="true">');
 files.set('/',html);
 return files;
}
export function createStandalone(config,{db=openDatabase(config.dbPath)}={}){
 const sessions=sessionManager(config),files=assets(),attempts=new Map();
 let globalWindow={count:0,until:0};
 function canAttempt(address){
  const now=Date.now();
  if(globalWindow.until<=now)globalWindow={count:0,until:now+60_000};
  for(const [key,val] of attempts)if(val.until<=now)attempts.delete(key);
  if(attempts.size>=1000&&!attempts.has(address))return false;
  const previous=attempts.get(address)||{count:0,until:now+60_000};
  if(previous.count>=8||globalWindow.count>=60)return false;
  previous.count++;globalWindow.count++;attempts.set(address,previous);return true;
 }
 function response(r,method){
  // same-origin e não no-referrer: com no-referrer o navegador envia Origin: null e o formulário de entrada seria recusado.
  const h=new Headers(r.headers);
  h.set('X-Content-Type-Options','nosniff');h.set('Referrer-Policy','same-origin');h.set('X-Frame-Options','DENY');
  h.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  if(config.secure)h.set('Strict-Transport-Security','max-age=31536000');
  return new Response(method==='HEAD'?null:r.body,{status:r.status,headers:h});
 }
 const server=http.createServer(async(req,res)=>{
  let result;
  try{
   const method=req.method||'GET',path=req.url||'/';
   if(!path.startsWith('/')||path.startsWith('//')){result=json({error:'Caminho inválido'},400);}
   else{
    const url=new URL(path,config.origin);
    if(url.origin!==config.origin)throw Error('Origem inválida');
    const authenticated=sessions.valid(req.headers.cookie);
    const validOrigin=req.headers.origin===config.origin;
    const fetchSite=req.headers['sec-fetch-site'];
    const crossSite=fetchSite==='cross-site';
    if(url.pathname==='/login'){
      if(method==='GET'||method==='HEAD')result=authenticated?redirect('/'):loginPage();
      else if(method==='POST'){
        if(!validOrigin||crossSite)result=json({error:'Origem não autorizada'},403);
        else if(!canAttempt(req.socket.remoteAddress||'unknown'))result=new Response('Muitas tentativas. Tente novamente daqui a um minuto.',{status:429,headers:{'Retry-After':'60','Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'}});
        else if(!String(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded'))result=json({error:'Formato inválido'},415);
        else {
         const body=await readBody(req,4096);const password=new URLSearchParams(body.toString('utf8')).get('password')||'';
         result=equal(password,config.password)?redirect('/',{'Set-Cookie':sessions.issue()}):loginPage('Senha incorreta.');
        }
      }else result=json({error:'Método não permitido'},405);
    }else if(url.pathname==='/logout'){
      if(method!=='POST')result=json({error:'Método não permitido'},405);
      else if(!validOrigin||crossSite)result=json({error:'Origem não autorizada'},403);
      else result=redirect('/login',{'Set-Cookie':sessions.clear()});
    }else if(url.pathname==='/api/state'){
      if(!authenticated)result=json({error:'Autenticação necessária'},401);
      else if(crossSite)result=json({error:'Origem não autorizada'},403);
      else{
       // Não confiar em headers de identidade recebidos da rede.
       const headers=new Headers();
       headers.set('oai-authenticated-user-id','standalone-household');
       if(req.headers.origin)headers.set('origin',req.headers.origin);
       if(req.headers['content-type'])headers.set('content-type',req.headers['content-type']);
       const body=method==='PUT'?await readBody(req,maxBody):undefined;
       result=await api(new Request(url,{method,headers,...(body===undefined?{}:{body})}),{DB:db});
      }
    }else if(files.has(url.pathname)){
      if(method!=='GET'&&method!=='HEAD')result=json({error:'Método não permitido'},405);
      else if((url.pathname==='/'||url.pathname==='/index.html')&&!authenticated)result=redirect('/login');
      else{
       const asset=files.get(url.pathname);
       result=new Response(asset.body,{headers:{'Content-Type':asset.type,'Cache-Control':url.pathname.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache',...(url.pathname==='/sw.js'?{'Service-Worker-Allowed':'/'}:{})}});
      }
    }else result=json({error:'Não encontrado'},404);
   }
  }catch(error){result=json({error:error?.code==='BODY_LIMIT'?'Limite de dados excedido':'Pedido indisponível'},error?.code==='BODY_LIMIT'?413:500);}
  const safe=response(result,req.method);
  res.writeHead(safe.status,Object.fromEntries(safe.headers));
  if(safe.body)res.end(Buffer.from(await safe.arrayBuffer()));else res.end();
 });
 server.requestTimeout=15_000;server.headersTimeout=10_000;server.maxHeadersCount=60;
 server.on('close',()=>db.close());
 return server;
}
async function readBody(req,limit){
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>limit){const e=new Error('Too large');e.code='BODY_LIMIT';throw e;}chunks.push(chunk);}
 return Buffer.concat(chunks);
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const config=configuration();const server=createStandalone(config);
  server.listen(config.port,config.host,()=>console.log('Estoque de Casa disponível em '+config.origin));
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
 }catch(e){console.error(e.message);process.exitCode=1;}
}

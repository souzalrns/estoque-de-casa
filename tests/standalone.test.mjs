import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStandalone, configuration } from '../standalone/server.mjs';

const password=randomBytes(32).toString('base64url');
const blank=()=>({items:[],recipes:[],meals:[],stores:[],actual:{},checked:{},overrides:{},assignments:{}});
const dbdir=mkdtempSync(join(tmpdir(),'estoque-test-'));
const dbPath=join(dbdir,'test.sqlite');
async function launch(){
 const config={password,origin:'http://127.0.0.1:0',secure:false,dbPath};
 const server=createStandalone(config);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 config.origin='http://127.0.0.1:'+server.address().port;
 const origin=config.origin;
 const call=(route,options={})=>fetch(origin+route,{redirect:'manual',...options});
 const login=async()=>{const r=await call('/login',{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({password})});assert.equal(r.status,303);const cookie=r.headers.get('set-cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);return cookie.split(';')[0];};
 const close=()=>new Promise(resolve=>server.close(resolve));
 return{origin,call,login,close};
}
test('config fails closed and only permits HTTPS remotely',()=>{
 assert.throws(()=>configuration({}),/senha aleatória/);
 assert.throws(()=>configuration({ESTOQUE_PASSWORD:password,ESTOQUE_ORIGIN:'http://public.example'}),/HTTPS/);
 assert.throws(()=>configuration({ESTOQUE_PASSWORD:password,ESTOQUE_HOST:'0.0.0.0'}),/loopback/);
 assert.equal(configuration({ESTOQUE_PASSWORD:password,ESTOQUE_ORIGIN:'https://example.test'}).secure,true);
});
test('auth, shared household, conflict, logout and persistent database',async()=>{
 let app=await launch();
 try{
  const {call,origin,login}=app;
  assert.equal((await call('/')).status,303);
  assert.equal((await call('/api/state',{headers:{'oai-authenticated-user-id':'forged'}})).status,401);
  assert.equal((await call('/login',{method:'POST',headers:{origin:'https://other.invalid','content-type':'application/x-www-form-urlencoded'},body:'password=x'})).status,403);
  const a=await login(),b=await login();assert.notEqual(a,b);
  const ui=await call('/',{headers:{cookie:a}});assert.equal(ui.status,200);assert.match(await ui.text(),/data-standalone="true"/);
  const data=blank();data.items.push({id:'arroz',name:'Arroz',stock:1,target:3,unit:'kg'});
  const put=(cookie,revision,data,from=origin)=>call('/api/state',{method:'PUT',headers:{cookie,origin:from,'content-type':'application/json'},body:JSON.stringify({revision,data})});
  assert.equal((await put(a,0,data,'https://other.invalid')).status,403);
  assert.equal((await put(a,0,data)).status,200);
  assert.deepEqual((await (await call('/api/state',{headers:{cookie:b}})).json()).data,data);
  assert.equal((await put(b,0,blank())).status,409);
  assert.equal((await call('/api/state',{headers:{cookie:a+'tamper'}})).status,401);
  const signedOut=await call('/logout',{method:'POST',headers:{cookie:a,origin}});assert.equal(signedOut.status,303);assert.match(signedOut.headers.get('set-cookie'),/Max-Age=0/);
  await app.close();app=await launch();const next=await app.login();
  assert.deepEqual((await(await app.call('/api/state',{headers:{cookie:next}})).json()).data,data);
 }finally{await app.close();rmSync(dbdir,{recursive:true,force:true});}
});

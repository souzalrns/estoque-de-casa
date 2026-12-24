import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {api,validSnapshot,makeWorker} from '../worker/handler.mjs';
function db(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('drizzle/0000_household.sql','utf8'));
 return {prepare(query){return {bind(...args){const stmt=sql.prepare(query);return {first:async()=>stmt.get(...args),run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}})};}};}};
}
const blank=()=>({items:[],recipes:[],meals:[],stores:[],actual:{},checked:{},overrides:{},assignments:{}});
const req=(method='GET',body,identity='user-one',origin='https://test.example')=>new Request('https://test.example/api/state',{method,headers:{...(identity?{'oai-authenticated-user-id':identity}:{}),...(method==='PUT'?{'content-type':'application/json',origin}:{})},...(body?{body:JSON.stringify(body)}:{})});
test('new database, stored revision and separate authorised device',async()=>{
 const env={DB:db()};let r=await api(req(),env);assert.deepEqual(await r.json(),{revision:0,data:null});
 const data=blank();data.items.push({id:'arroz',name:'Arroz',stock:1,target:3,unit:'kg'});
 r=await api(req('PUT',{revision:0,data}),env);assert.equal(r.status,200);assert.equal((await r.json()).revision,1);
 r=await api(req('GET',undefined,'user-two'),env);assert.deepEqual((await r.json()).data,data);
});
test('known revision is not sent again',async()=>{
 const env={DB:db()},data=blank(),get=q=>api(new Request('https://test.example/api/state'+q,{headers:{'oai-authenticated-user-id':'user-one'}}),env).then(r=>r.json());
 assert.deepEqual(await get('?revision=0'),{revision:0,data:null});
 await api(req('PUT',{revision:0,data}),env);
 assert.deepEqual(await get('?revision=1'),{revision:1,data:null,unchanged:true});
 assert.deepEqual((await get('?revision=0')).data,data);
});
test('stale version cannot overwrite latest data',async()=>{
 const env={DB:db()},data=blank();
 await api(req('PUT',{revision:0,data}),env);
 const a={...data,items:[{id:'p',name:'Pão',stock:2,target:null,unit:'un'}]};
 assert.equal((await api(req('PUT',{revision:1,data:a}),env)).status,200);
 const r=await api(req('PUT',{revision:1,data}),env);assert.equal(r.status,409);assert.deepEqual((await r.json()).data,a);
});
test('authentication, origin, reference and quantity rules',async()=>{
 const env={DB:db()},data=blank();
 assert.equal((await api(req('GET',undefined,''),env)).status,401);
 assert.equal((await api(req('PUT',{revision:0,data},'owner','https://other.example'),env)).status,403);
 assert.equal((await api(req('PUT',{revision:0,data:{...data,items:[{id:'p',name:'Pão',stock:-1,unit:'un'}]}}),env)).status,422);
 assert.equal(validSnapshot({...data,meals:[{id:'m',recipeId:'missing',servings:4,date:'2026-12-24'}]}),false);
});
test('worker serves assets and refuses unknown routes',async()=>{
 const worker=makeWorker({'/index.html':{body:'ok',type:'text/html',binary:false}});
 assert.equal(await (await worker.fetch(new Request('https://test.example/'),{})).text(),'ok');
 assert.equal((await worker.fetch(new Request('https://test.example/not-found'),{})).status,404);
});

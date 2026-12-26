import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(new URL('./cloud.js',import.meta.url),'utf8');
const fake='a'.repeat(64);
const key='sintonia:dndegtwywqylyvvnfyzg:device';
function storage(map=new Map()){
 return {map,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
}
function browser(local=storage(),session=storage(),valid=true){
 const listeners={};const events=[];const requests=[];
 const window={addEventListener:(name,fn)=>listeners[name]=fn,dispatchEvent:e=>events.push(e.type)};
 const fetch=async(_url,req)=>{const body=JSON.parse(req.body);requests.push(body);
  return {ok:true,json:async()=>body.p_action==='create'?{sessionToken:fake,snapshot:{authenticated:true}}:body.p_action==='unlink'?{authenticated:false}:{authenticated:valid&&body.p_token===fake}};
 };
 vm.runInNewContext(code,{window,localStorage:local,sessionStorage:session,fetch,AbortSignal,Event});
 return {client:window.SintoniaCloud,local,session,events,requests,listeners};
}
test('first setup remembers only token; reopened browser stays linked; logout removes token',async()=>{
 const device=storage();const a=browser(device);
 const result=await a.client.call('create',{setupKey:'fake'});
 assert.equal(result.sessionToken,undefined);
 assert.deepEqual([...device.map.entries()],[[key,fake]]);
 const reopened=browser(device);
 assert.equal(reopened.client.hasToken(),true);
 assert.equal((await reopened.client.call('state')).authenticated,true);
 reopened.client.forget();
 assert.equal(device.getItem(key),null);
 a.listeners.storage({key,newValue:null,storageArea:device});
 assert.equal(a.client.hasToken(),false);assert.deepEqual(a.events,['sintonia-access-changed']);
 assert.equal(browser(device).client.hasToken(),false);
});
test('migrates prior session, revokes expired or unlinked access and recovers on demand',async()=>{
 const local=storage(),session=storage(new Map([[key,fake]]));
 const migrated=browser(local,session);
 assert.equal(migrated.client.hasToken(),true);
 assert.equal(local.getItem(key),fake);assert.equal(session.getItem(key),null);
 const expired=browser(local,storage(),false);
 assert.equal((await expired.client.call('state')).authenticated,false);
 assert.equal(local.getItem(key),null);
 const recovered=browser(local);
 assert.equal((await recovered.client.recover(fake)).authenticated,true);
 assert.equal(local.getItem(key),fake);
 await recovered.client.call('unlink');assert.equal(local.getItem(key),null);
});
test('blocked persistent storage falls back to session storage',async()=>{
 const blocked={getItem:()=>{throw Error('blocked')},setItem:()=>{throw Error('blocked')},removeItem:()=>{throw Error('blocked')}};
 const session=storage();const b=browser(blocked,session);
 await b.client.recover(fake);assert.equal(session.getItem(key),fake);
 b.client.forget();assert.equal(session.getItem(key),null);
});

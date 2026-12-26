import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('./push.js',import.meta.url),'utf8'),worker=readFileSync(new URL('./sw.js',import.meta.url),'utf8');
const credential='a'.repeat(64),endpoint='https://fcm.googleapis.com/example';
function browser({permission='granted',fail=false}={}){
 const events=[];let s=null,enabled=false;
 const subscription={endpoint,toJSON:()=>({endpoint,keys:{p256dh:'a'.repeat(87),auth:'b'.repeat(22)}}),unsubscribe:async()=>{s=null;events.push('browser-unsubscribe');return true;}};
 const registration={pushManager:{getSubscription:async()=>s,subscribe:async options=>{assert.equal(options.userVisibleOnly,true);events.push('browser-subscribe');s=subscription;return s;}}};
 const navigator={userAgent:'iPhone',serviceWorker:{register:async()=>registration,ready:Promise.resolve(registration)}};
 const window={PushManager:{},Notification:{}};
 const Notification={requestPermission:async()=>{events.push('permission');return permission;}};
 const fetch=async(_url,request)=>{const body=JSON.parse(request.body);assert.equal(body.p_token,credential);events.push(body.p_action);
 return {ok:true,json:async()=>body.p_action==='config'?{publicKey:'A'.repeat(87)}:body.p_action==='status'?{enabled}:body.p_action==='subscribe'&&fail?{error:'register failed'}:(enabled=body.p_action==='subscribe',{ok:true})};};
 vm.runInNewContext(source,{window,navigator,Notification,fetch,AbortSignal,Uint8Array,atob});
 return {client:window.SintoniaPush,events};
}
test('push requires gesture permission; register, status, disable',async()=>{
 const {client,events}=browser();await client.enable(credential);assert.deepEqual(events,['permission','config','browser-subscribe','subscribe']);
 assert.equal(await client.status(credential),true);await client.disable(credential);assert.equal(await client.status(credential),false);
 assert.deepEqual(events.slice(-2),['unsubscribe','browser-unsubscribe']);
});
test('permission denied causes no API calls; server rejection removes local subscription',async()=>{
 const denied=browser({permission:'denied'});await assert.rejects(denied.client.enable(credential));assert.deepEqual(denied.events,['permission']);
 const bad=browser({fail:true});await assert.rejects(bad.client.enable(credential));assert.equal(bad.events.at(-1),'browser-unsubscribe');
});
test('service worker ignores private push data and opens only Sintonía',async()=>{
 const handlers={},notifications=[],opened=[];let pending;
 const self={registration:{scope:'https://example.com/repo/sintonia/',showNotification:async(title,data)=>notifications.push({title,...data})},clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)},addEventListener:(n,f)=>handlers[n]=f};
 vm.runInNewContext(worker,{self,URL});
 handlers.push({data:{json:()=>{throw Error('must not read payload');}},waitUntil:p=>pending=p});
 await pending;assert.equal(notifications[0].body,'Tu pareja actualizó su estado.');
 handlers.notificationclick({notification:{close(){}},waitUntil:p=>pending=p});await pending;assert.deepEqual(opened,['https://example.com/repo/sintonia/']);
});
import {makeServer} from './server.mjs';
import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,existsSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const port=18787,origin='http://127.0.0.1:'+port;
const cloudTest=process.env.SINTONIA_CLOUD_TEST==='1';
const setupKey=cloudTest?process.env.SINTONIA_TEMP_TEST_KEY:'fictional-test-only-12345678901234';
if(cloudTest&&!/^[0-9a-f]{64}$/.test(setupKey||''))throw Error('Temporary cloud test key required. Never use a real couple code.');
const server=makeServer({origin,setupKey,dbPath:':memory:'});
const temp=mkdtempSync(join(tmpdir(),'sintonia-browser-test-'));
const candidates=[process.env.EDGE_PATH,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].filter(Boolean);
const exe=candidates.find(existsSync);if(!exe)throw Error('Microsoft Edge not found (use EDGE_PATH).');
const browser=spawn(exe,['--headless=new','--remote-debugging-port=0','--user-data-dir='+temp,'--disable-background-networking','--no-first-run','--no-default-browser-check','about:blank'],{stdio:'ignore',windowsHide:true});
let ws,seq=0;const requests=new Map();
function command(method,params={},sessionId){return new Promise((resolve,reject)=>{const id=++seq;requests.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));setTimeout(()=>{if(requests.delete(id))reject(Error('Timeout '+method));},8000).unref();});}
async function evaluate(sid,expr){const r=await command('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true},sid);if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
async function until(fn,message){for(let i=0;i<80;i++){if(await fn())return;await wait(150)}throw Error('Timeout '+message);}
async function page(width){const {browserContextId}=await command('Target.createBrowserContext');const {targetId}=await command('Target.createTarget',{url:'about:blank',browserContextId});const {sessionId}=await command('Target.attachToTarget',{targetId,flatten:true});await command('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true},sessionId);await command('Page.navigate',{url:origin+'/sintonia/'+(cloudTest?'?cloud=1':'')},sessionId);await until(()=>evaluate(sessionId,"!!document.querySelector('#welcome')&&!document.querySelector('#welcome').hidden"),'landing');return sessionId;}
try{
 server.listen(port,'127.0.0.1');await once(server,'listening');
 const portFile=join(temp,'DevToolsActivePort');await until(()=>existsSync(portFile),'Edge launch');
 const [dp,path]=readFileSync(portFile,'utf8').trim().split(/\r?\n/);ws=new WebSocket('ws://127.0.0.1:'+dp+path);await once(ws,'open');ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(!m.id)return;const p=requests.get(m.id);if(!p)return;requests.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);});
 const a=await page(390),b=await page(375);
 await evaluate(a,`document.querySelector('#setup-key').value=${JSON.stringify(setupKey)};document.querySelector('#create-form').requestSubmit();true`);
 await until(()=>evaluate(a,"!document.querySelector('#invite-code').hidden&&document.querySelector('#invite-code').textContent.length>20"),'create');
 const code=await evaluate(a,"document.querySelector('#invite-code').textContent");
 await evaluate(b,`document.querySelector('#invite-input').value=${JSON.stringify(code)};document.querySelector('#join-form').requestSubmit();true`);
 await until(()=>evaluate(b,"!document.querySelector('#linked').hidden&&document.querySelector('#connection').textContent.includes('Vinculados')"),'join');
 await evaluate(a,"document.querySelector('#refresh').click();true");
 await until(()=>evaluate(a,"document.querySelector('#connection').textContent.includes('Vinculados')"),'pair refresh');
 await evaluate(a,"document.querySelector('input[name=affection][value=green]').click();document.querySelector('input[name=intimacy][value=red]').click();document.querySelector('#note').value='Ejemplo ficticio';document.querySelector('#state-form').requestSubmit();true");
 await until(()=>evaluate(a,"document.querySelector('#my-info').textContent.includes('Compartido hasta')"),'publish');
 await evaluate(b,"document.querySelector('#refresh').click();true");
 await until(()=>evaluate(b,"document.querySelector('#partner-affection').dataset.value==='green'&&document.querySelector('#partner-intimacy').dataset.value==='red'"),'synchronized');
 assert.equal(await evaluate(b,"document.querySelector('#partner-note').textContent"),'Ejemplo ficticio');
 assert.equal(await evaluate(b,"document.querySelector('input[name=affection]:checked').value"),'gray');
 assert.equal(await evaluate(b,"document.documentElement.scrollWidth<=innerWidth"),true);
 assert.equal(await evaluate(a,"document.documentElement.scrollWidth<=innerWidth"),true);
 const screenshot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},b);
 const preview=join(temp,'sintonia-phone.png');writeFileSync(preview,Buffer.from(screenshot.data,'base64'));console.log('PREVIEW '+preview);
 await evaluate(a,"document.querySelector('#clear').click();true");
 await until(()=>evaluate(a,"document.querySelector('#my-info').textContent==='Sin estado vigente.'"),'clear');
 await evaluate(b,"document.querySelector('#refresh').click();true");
 await until(()=>evaluate(b,"document.querySelector('#partner-affection').dataset.value==='gray'"),'clear sync');
 if(cloudTest){
  const c=await page(390);
  const device=await evaluate(a,"window.SintoniaCloud.deviceCode()");
  await evaluate(c,"document.querySelector('#device-input').value="+JSON.stringify(device)+";document.querySelector('#recover-form').requestSubmit();true");
  await until(()=>evaluate(c,"!document.querySelector('#linked').hidden"),'recover access');
  await evaluate(a,"window.confirm=()=>true;document.querySelector('#unlink').click();true");
  await until(()=>evaluate(a,"!document.querySelector('#welcome').hidden"),'unlink');
  await evaluate(b,"document.querySelector('#refresh').click();true");
  await until(()=>evaluate(b,"!document.querySelector('#welcome').hidden"),'second session revoked');
  console.log('PASS: live Supabase browser pairing, recovery and unlink.');
 }
 await command('Page.navigate',{url:origin+'/sintonia/?demo=1'},b);
 await until(()=>evaluate(b,"document.querySelector('#connection')?.textContent.includes('Vista de prueba')"),'static preview');
 assert.equal(await evaluate(b,"document.querySelector('#welcome').hidden && !document.querySelector('#linked').hidden && document.querySelector('#note').hidden"),true);
 await evaluate(b,"document.querySelector('input[name=affection][value=red]').click();document.querySelector('#state-form').requestSubmit();true");
 assert.equal(await evaluate(b,"document.querySelector('#feedback').textContent.includes('Nada se guard')"),true);
 assert.equal(await evaluate(b,"performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/sintonia/')).length"),0);
 await evaluate(b,"document.querySelector('#clear').click();true");
 assert.equal(await evaluate(b,"document.querySelector('input[name=affection]:checked').value"),'gray');
 console.log('PASS: static preview shows fictional states, clear and no API requests.');
 console.log('PASS: 2 isolated Edge sessions, 390/375px, pair, publish, sync, clear and horizontal layout.');
}finally{if(ws&&ws.readyState===WebSocket.OPEN){try{await command('Browser.close');}catch{}ws.close();}browser.kill();await new Promise(r=>server.close(r));}

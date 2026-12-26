'use strict';
// The publishable key identifies the API, not a user; database tables are private.
// Only an individual high-entropy device token authorizes requests.
window.SintoniaCloud=(()=>{
 const endpoint='https://dndegtwywqylyvvnfyzg.supabase.co/rest/v1/rpc/sintonia_request';
 const key='sb_publishable_0u_UX1NN_8lvHYKdfUIXgw_8tss2ybH';
 const storageKey='sintonia:dndegtwywqylyvvnfyzg:device';
 let token='';
 const valid=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
 // Remember only the device credential, never feelings or notes.
 // Private browsing may discard storage.
 function remember(value){
  token=valid(value)?value:'';
  let stored=false;
  try{if(token)localStorage.setItem(storageKey,token);else localStorage.removeItem(storageKey);stored=true;}catch{}
  try{if(token&&!stored)sessionStorage.setItem(storageKey,token);else sessionStorage.removeItem(storageKey);}catch{}
 }
 try{const saved=localStorage.getItem(storageKey);if(valid(saved))token=saved;}catch{}
 if(!token){try{const previous=sessionStorage.getItem(storageKey);if(valid(previous))remember(previous);}catch{}}
 // Logging out in another tab clears this tab as well.
 window.addEventListener('storage',event=>{
  if(event.key!==storageKey&&event.key!==null)return;
  try{if(event.storageArea!==localStorage)return;}catch{return;}
  token=valid(event.newValue)?event.newValue:'';
  try{sessionStorage.removeItem(storageKey);}catch{}
  window.dispatchEvent(new Event('sintonia-access-changed'));
 });
 async function request(action,credential,body={}){
  let r;try{r=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({p_action:action,p_token:credential||'',p_data:body}),signal:AbortSignal.timeout(12000)});}catch{throw Error('No hay conexi\u00f3n con Sinton\u00eda.');}
  if(!r.ok)throw Error('No se pudo consultar el espacio privado.');
  const data=await r.json();if(data.error)throw Error(data.error);
  return data;
 }
 async function call(action,body={}){
  const requestToken=token;const result=await request(action,requestToken,body);
  if(requestToken!==token)throw Error('La sesi\u00f3n cambi\u00f3. Volv\u00e9 a intentar.');
  if(result.sessionToken){remember(result.sessionToken);delete result.sessionToken;}
  if(action==='unlink'||(action==='state'&&!result.authenticated))remember('');
  return result;
 }
 async function recover(code){
  if(!/^[0-9a-f]{64}$/.test(code))throw Error('C\u00f3digo de acceso inv\u00e1lido.');
  const result=await request('state',code);
  if(!result.authenticated)throw Error('C\u00f3digo vencido o inv\u00e1lido.');
  remember(code);return result;
 }
 return {call,recover,hasToken:()=>Boolean(token),deviceCode:()=>token,forget:()=>remember('')};
})();

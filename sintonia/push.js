'use strict';
window.SintoniaPush=(()=>{
 const endpoint='https://dndegtwywqylyvvnfyzg.supabase.co/rest/v1/rpc/sintonia_push_request';
 const publicKey='sb_publishable_0u_UX1NN_8lvHYKdfUIXgw_8tss2ybH';
 const supported=()=>Boolean('serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window);
 function installationHint(){return /iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);}
 let registration;
 async function prepare(){
  if(!supported())return null;
  if(!registration)registration=navigator.serviceWorker.register('./sw.js',{scope:'./'}).then(()=>navigator.serviceWorker.ready).catch(e=>{registration=null;throw e;});
  return registration;
 }
 async function api(action,token,subscription={}){
  const response=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',headers:{apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify({p_action:action,p_token:token,p_subscription:subscription}),signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Las notificaciones aún no están disponibles.');
  const result=await response.json();
  if(result.error)throw Error(result.error);
  return result;
 }
 function bytes(base64){return Uint8Array.from(atob(base64.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-base64.length%4)%4)),c=>c.charCodeAt(0));}
 async function status(token){if(!supported())return false;try{const s=await (await prepare()).pushManager.getSubscription();return Boolean(s&&(await api("status",token,{endpoint:s.endpoint})).enabled);}catch{return false;}}
 async function enable(token){
  if(!supported())throw Error('Agregá Sintonía a la pantalla de inicio y abrila desde su icono.');
  // Ask directly from the user gesture before any network wait.
  if(await Notification.requestPermission()!=='granted')throw Error('Permití las notificaciones en los ajustes del dispositivo.');
  const reg=await prepare();
  const config=await api('config',token);
  if(!config.publicKey)throw Error('Las notificaciones todavía no están configuradas.');
  let subscription=await reg.pushManager.getSubscription();
  if(!subscription)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(config.publicKey)});
  try{await api('subscribe',token,subscription.toJSON());}catch(e){try{await subscription.unsubscribe();}catch{}throw e;}
 }
 async function disable(token){
  if(!supported())return;
  const reg=await prepare();
  const subscription=await reg.pushManager.getSubscription();
  if(!subscription)return;
  // Remove the server's registration first: no later updates can target it.
  await api('unsubscribe',token,{endpoint:subscription.endpoint});
  await subscription.unsubscribe();
 }
 async function forgetLocal(){
  if(!supported())return;
  try{const s=await (await prepare()).pushManager.getSubscription();if(s)await s.unsubscribe();}catch{}
 }
 return {supported,installationHint,prepare,status,enable,disable,forgetLocal};
})();
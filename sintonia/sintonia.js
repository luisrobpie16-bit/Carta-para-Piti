'use strict';
const $=id=>document.getElementById(id);
const levels={gray:'Sin definir',green:'Receptivo/a',yellow:'Con calma',red:'Necesito espacio'};
const params=new URLSearchParams(location.search);const cloud=(location.hostname==='luisrobpie16-bit.github.io'||params.get('cloud')==='1')&&window.SintoniaCloud;const demo=params.get('demo')==='1'||(location.hostname.endsWith('.github.io')&&!cloud);
const push=window.SintoniaPush;let pushToken=null;let pushEnabled=false;let connected=false, pendingCode='', fresh=false, dirty=false, busy=false, refreshing=false, current=null, myVersion=null;
const empty={affection:'gray',intimacy:'gray',note:'',updatedAt:null,expiresAt:null};
const apiRoot=new URL('/api/sintonia/',location.origin === 'null'?'https://invalid.invalid':location.origin);
function show(el,on=true){el.hidden=!on;}
function feedback(msg=''){ $('feedback').textContent=msg;show($('feedback'),Boolean(msg)); }
function connection(message,error=false){$('connection').textContent=message;$('connection').dataset.error=String(error);}
function makeOptions(field){const container=$(field+'-options');for(const value of ['green','yellow','red','gray']){const label=document.createElement('label');label.className='option';label.dataset.value=value;const input=document.createElement('input');input.type='radio';input.name=field;input.value=value;input.checked=value==='gray';const dot=document.createElement('span');dot.className='dot';dot.setAttribute('aria-hidden','true');const span=document.createElement('span');span.textContent=levels[value];label.append(input,dot,span);container.append(label);}}
makeOptions('affection');makeOptions('intimacy');
show($('recover-section'),Boolean(cloud&&!demo));show($('device-access'),Boolean(cloud&&!demo));
async function call(path, method='GET', payload){if(demo)throw Error('Vista de prueba.');if(cloud)return cloud.call(path,payload);let response;try{response=await fetch(new URL(path,apiRoot),{method,credentials:'same-origin',cache:'no-store',headers:method==='GET'?{}:{'Content-Type':'application/json'},body:method==='GET'?undefined:JSON.stringify(payload??{})});}catch{throw Error('No hay conexión con el servidor privado.');}if(!response.headers.get('content-type')?.includes('application/json'))throw Error('Este módulo necesita el servidor privado de Sintonía.');const data=await response.json();if(!response.ok)throw Error(data.error||'No se pudo completar la acción.');return data;}
function stamp(value){return value?new Intl.DateTimeFormat('es-CR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value)):'';}
function stateBadge(el,value){el.dataset.value=value||'gray';el.lastElementChild.textContent=levels[value]||levels.gray;}
function setForm(state){for(const field of ['affection','intimacy']){const value=state[field]||'gray';document.querySelectorAll('input[name="'+field+'"]').forEach(i=>i.checked=i.value===value);}$('note').value=state.note||'';}
function setPartner(snapshot){const p=snapshot.partner||empty;stateBadge($('partner-affection'),p.affection);stateBadge($('partner-intimacy'),p.intimacy);$('partner-note').textContent=p.note||'';show($('partner-note'),Boolean(p.note));$('partner-info').textContent=!snapshot.paired?'Aún falta vincular el otro teléfono.':p.expiresAt?'Actualizado: '+stamp(p.updatedAt)+' · Vigente hasta '+stamp(p.expiresAt):'Sin estado vigente.';}
function pushDisplay(){
 show($('push-enable'),!pushEnabled);show($('push-disable'),pushEnabled);
 if(!push?.supported()){$('push-enable').hidden=true;$('push-status').textContent=push?.installationHint()?'En iPhone, agregá Sintonía a la pantalla de inicio y abrila desde su icono.':'Este navegador no admite notificaciones web.';return;}
 $('push-status').textContent=pushEnabled?'Notificaciones activadas en este dispositivo.':'Recibí avisos aunque no tengas Sintonía abierta.';
}
async function syncPush(authenticated){
 if(!cloud||demo||!push)return;
 show($('push-panel'),authenticated);
 const code=authenticated?cloud.deviceCode():'';
 if(pushToken===code)return;
 pushToken=code;pushEnabled=false;pushDisplay();
 if(!code){await push.forgetLocal();return;}
 try{await push.prepare();const enabled=await push.status(code);if(pushToken===code){pushEnabled=enabled;pushDisplay();}}catch{}
}
$('push-enable').addEventListener('click',()=>action(async()=>{if(!cloud?.hasToken())return;await push.enable(cloud.deviceCode());pushEnabled=true;pushDisplay();feedback('Notificaciones activadas en este dispositivo.');}));
$('push-disable').addEventListener('click',()=>action(async()=>{if(!cloud?.hasToken())return;await push.disable(cloud.deviceCode());pushEnabled=false;pushDisplay();feedback('Notificaciones desactivadas.');}));
if(cloud&&!demo&&push?.supported())push.prepare().catch(()=>{});
function update(snapshot){void syncPush(snapshot.authenticated);connected=true;fresh=true;show($('welcome'),!snapshot.authenticated);show($('linked'),snapshot.authenticated);if(!snapshot.authenticated){show($('device-access'),false);current=null;myVersion=null;dirty=false;pendingCode='';setPartner({paired:false});setForm(empty);connection('Espacio privado listo para vincular.');return;}
show($('device-access'),Boolean(cloud&&!demo));current=snapshot;const mine=snapshot.me||empty;const version=mine.updatedAt||null;if(!dirty||version!==myVersion){setForm(mine);dirty=false;myVersion=version;}
$('my-info').textContent=mine.expiresAt?'Compartido hasta '+stamp(mine.expiresAt):'Sin estado vigente.';
setPartner(snapshot);show($('pending'),!snapshot.paired);if(snapshot.paired){pendingCode='';$('invite-code').textContent='';show($('invite-code'),false);show($('copy-invite'),false);}
connection(snapshot.paired?'Vinculados · estado compartido en privado':'Tu espacio está listo. Falta vincular a tu pareja.');$('save').disabled=false;$('clear').disabled=false;}
function disconnected(error){fresh=false;connection(error.message+' No tomés un estado anterior como vigente.',true);setPartner({paired:true});$('save').disabled=true;$('clear').disabled=true;if(!connected){show($('welcome'),false);show($('linked'),false);}}
async function refresh(){if(demo||refreshing||busy)return;if(cloud&&!cloud.hasToken()){update({authenticated:false});return;}refreshing=true;try{const snapshot=await call('state');if(!busy)update(snapshot);}catch(e){if(!busy)disconnected(e);}finally{refreshing=false;}}
async function action(fn){if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);feedback();try{await fn();}catch(e){feedback(e.message);}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);if(!fresh){$('save').disabled=true;$('clear').disabled=true;}await refresh();}}
function invite(code){pendingCode=code;$('invite-code').textContent=code;show($('invite-code'));show($('copy-invite'));}
$('create-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{const res=await call('create','POST',{setupKey:$('setup-key').value.trim()});$('setup-key').value='';update(res.snapshot);invite(res.invite);});});
$('join-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{const res=await call('join','POST',{invite:$('invite-input').value.trim()});$('invite-input').value='';update(res.snapshot);});});
$('new-invite').addEventListener('click',()=>action(async()=>{const res=await call('invite','POST');invite(res.invite);}));
$('copy-invite').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(pendingCode);feedback('Código copiado. Compartilo en privado.');}catch{feedback('Seleccioná el código para copiarlo manualmente.');}});
$('state-form').addEventListener('input',()=>{dirty=true;});
$('state-form').addEventListener('submit',e=>{e.preventDefault();if(demo){feedback('Simulaci\u00f3n completada. Nada se guard\u00f3 ni se envi\u00f3.');return;}if(!fresh)return;action(async()=>{const form=new FormData($('state-form'));const payload={affection:form.get('affection'),intimacy:form.get('intimacy'),note:$('note').value,expiresIn:Number($('expiry').value)};const res=await call('update','POST',payload);dirty=false;update(res.snapshot);feedback('Tu estado se compartió. Podés cambiarlo cuando quieras.');});});
$('clear').addEventListener('click',()=>{if(demo){setForm(empty);feedback('Simulaci\u00f3n reiniciada.');return;}if(!fresh)return;action(async()=>{const res=await call('update','POST',{affection:'gray',intimacy:'gray',note:'',expiresIn:1});dirty=false;update(res.snapshot);});});
$('unlink').addEventListener('click',()=>{if(!confirm('¿Desvincular los dos teléfonos y eliminar los estados compartidos?'))return;action(async()=>{await call('unlink','POST');update({authenticated:false});feedback('Vínculo eliminado.');});});
$('refresh').addEventListener('click',refresh);window.addEventListener('focus',refresh);window.addEventListener('offline',()=>{if(!demo)disconnected(Error('Sin conexión'));});document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
$('recover-form').addEventListener('submit',e=>{e.preventDefault();if(!cloud||demo)return;action(async()=>{const res=await cloud.recover($('device-input').value.trim());$('device-input').value='';update(res);feedback('Acceso recuperado.');});});
$('copy-device').addEventListener('click',async()=>{if(!cloud||demo)return;try{await navigator.clipboard.writeText(cloud.deviceCode());feedback('C\u00f3digo copiado. Guardalo de forma privada, no lo compartas.');}catch{feedback('No se pudo copiar el c\u00f3digo.');}});
$('forget-device').addEventListener('click',()=>{if(!cloud||demo)return;if(!confirm('Cerrar esta sesi\u00f3n sin desvincular el espacio? Necesitar\u00e1s tu c\u00f3digo personal para volver a entrar.'))return;action(async()=>{if(push?.supported()){try{await push.disable(cloud.deviceCode());}catch{await push.forgetLocal();}}cloud.forget();update({authenticated:false});feedback('Sesi\u00f3n cerrada.');});});
window.addEventListener('sintonia-access-changed',()=>{if(!cloud||demo)return;fresh=false;current=null;myVersion=null;dirty=false;void syncPush(false);setForm(empty);setPartner({paired:false});show($('linked'),false);show($('welcome'),!cloud.hasToken());connection(cloud.hasToken()?'Actualizando tu acceso.':'Sesi\u00f3n cerrada.');refresh();});
setInterval(()=>{if(current?.partner?.expiresAt&&Date.now()>=current.partner.expiresAt)setPartner({...current,partner:empty});if(!document.hidden)refresh();},5000);
if(demo){
  connection('Vista de prueba: no sincroniza ni guarda estados. No ingreses informaci\u00f3n personal.');
  show($('welcome'),false);show($('linked'));show($('pending'),false);
  $('partner-heading').textContent='Ejemplo ficticio';
  $('my-info').textContent='Prob\u00e1 los colores con datos de ejemplo.';
  $('partner-info').textContent='Estos colores son solo ilustrativos.';
  stateBadge($('partner-affection'),'green');stateBadge($('partner-intimacy'),'yellow');
  show($('partner-note'),false);show($('refresh'),false);show($('note'),false);
  for(const label of document.querySelectorAll('label[for="note"]'))show(label,false);
  document.querySelectorAll('.about').forEach(el=>show(el,false));
  $('save').textContent='Simular estado';$('clear').textContent='Reiniciar ejemplo';
}else{
  refresh();
}

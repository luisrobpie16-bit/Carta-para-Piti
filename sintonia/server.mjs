import { createServer } from 'node:http';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve, sep, extname, relative } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const cookie='sintonia_session';
const hours=3600000, sessionMs=30*24*hours;
const hash=s=>createHash('sha256').update(s).digest('hex');
const token=()=>randomBytes(32).toString('base64url');
const safeEqual=(a,b)=>typeof a==='string'&&typeof b==='string'&&timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)));
const states=new Set(['gray','green','yellow','red']);
const none=()=>({affection:'gray',intimacy:'gray',note:'',updatedAt:null,expiresAt:null});
const mimetypes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpeg':'image/jpeg','.jpg':'image/jpeg','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json'};
const allowed=new Set(['index.html','carta.html','cancion.html','hub.css','support.js','image-slot.js','image-slots.state.json','sintonia/index.html','sintonia/sintonia.js','sintonia/cloud.js','sintonia/push.js','sintonia/sw.js','sintonia/manifest.webmanifest','sintonia/icon-192.png','sintonia/icon-512.png','sintonia/sintonia.css']);
const allowedAssets=/^(?:image|uploads)\/[\w.-]+\.(?:jpeg|jpg|png)$|^ds\/[\w.-]+\/(?:styles\.css|ds_bundle\.js)$/i;
function fail(status,message){const error=new Error(message);error.status=status;throw error;}
function setupDatabase(path){
 if(path!==':memory:'){
  path=resolve(path);
  if(path.toLowerCase()===root.toLowerCase()||path.toLowerCase().startsWith((root+sep).toLowerCase()))throw Error('La base privada debe estar fuera del repositorio público.');
  mkdirSync(dirname(path),{recursive:true,mode:0o700});
 }
 const db=new DatabaseSync(path);
 db.exec('PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA journal_mode=DELETE; CREATE TABLE IF NOT EXISTS pair(singleton INTEGER PRIMARY KEY CHECK(singleton=1), invite_hash TEXT, invite_until INTEGER); CREATE TABLE IF NOT EXISTS member(slot INTEGER PRIMARY KEY CHECK(slot IN (1,2)), token_hash TEXT UNIQUE NOT NULL, token_until INTEGER NOT NULL, affection TEXT NOT NULL DEFAULT \'gray\', intimacy TEXT NOT NULL DEFAULT \'gray\', note TEXT NOT NULL DEFAULT \'\', updated_at INTEGER, expires_at INTEGER);');
 return db;
}
export function makeServer({origin='http://127.0.0.1:8787',dbPath=resolve(homedir(),'.sintonia-private','state.sqlite'),setupKey,now=Date.now}={}){
 if(typeof setupKey!=='string'||setupKey.length<24)throw Error('SINTONIA_SETUP_KEY debe tener al menos 24 caracteres aleatorios.');
 const URLOrigin=new URL(origin);if(URLOrigin.origin!==origin||!['http:','https:'].includes(URLOrigin.protocol))throw Error('Origen inválido.');
 const secure=URLOrigin.protocol==='https:';if(!secure&&!['127.0.0.1','localhost','[::1]'].includes(URLOrigin.hostname))throw Error('HTTPS obligatorio fuera de loopback.');
 const db=setupDatabase(dbPath);
 const pair=()=>db.prepare('SELECT * FROM pair WHERE singleton=1').get();
 const count=()=>db.prepare('SELECT COUNT(*) n FROM member').get().n;
 const clearExpired=()=>{db.prepare("UPDATE member SET affection='gray', intimacy='gray', note='', updated_at=NULL, expires_at=NULL WHERE expires_at<=?").run(now());db.prepare('UPDATE pair SET invite_hash=NULL,invite_until=NULL WHERE invite_until<=?').run(now());};
 const member=req=>{const value=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1);return value&&/^[A-Za-z0-9_-]{43}$/.test(value)?db.prepare('SELECT * FROM member WHERE token_hash=? AND token_until>?').get(hash(value),now()):null;};
 const readable=m=>m&&m.expires_at>now()?{affection:m.affection,intimacy:m.intimacy,note:m.note,updatedAt:m.updated_at,expiresAt:m.expires_at}:none();
 const snapshot=m=>m?{authenticated:true,paired:count()===2,me:readable(db.prepare('SELECT * FROM member WHERE slot=?').get(m.slot)),partner:readable(db.prepare('SELECT * FROM member WHERE slot<>?').get(m.slot))}:{authenticated:false};
 function session(res,value){res.setHeader('Set-Cookie',cookie+'='+value+'; Path=/api/sintonia/; HttpOnly; SameSite=Strict'+(secure?'; Secure':'')+'; Max-Age='+(value?sessionMs/1000:0));}
 function addMember(slot,res){const value=token();db.prepare('INSERT INTO member(slot,token_hash,token_until) VALUES(?,?,?)').run(slot,hash(value),now()+sessionMs);session(res,value);return {slot};}
 function issueInvite(){const value=randomBytes(24).toString('base64url');db.prepare('UPDATE pair SET invite_hash=?,invite_until=? WHERE singleton=1').run(hash(value),now()+15*60000);return value;}
 function output(res,data,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(JSON.stringify(data));}
 async function body(req){if(req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site')fail(403,'Origen no autorizado.');if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))fail(415,'Formato no admitido.');let chunks=[],n=0;for await(const chunk of req){n+=chunk.length;if(n>4096)fail(413,'Solicitud demasiado grande.');chunks.push(chunk);}try{const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch{fail(400,'Solicitud inválida.');}}
 async function handle(req,res){
 const reqURL=new URL(req.url,origin);if(reqURL.pathname.startsWith('/api/sintonia/')){
  clearExpired();const route=reqURL.pathname.slice('/api/sintonia/'.length);let m=member(req);
  if(req.method==='GET'&&route==='state')return output(res,snapshot(m));
  if(req.method!=='POST')fail(405,'Método no admitido.');
  const data=await body(req); clearExpired(); m=member(req);
  if(route==='create'){
   if(!safeEqual(data.setupKey,setupKey))fail(403,'Clave inválida.');
   if(pair())fail(409,'Ya existe un espacio. Vinculate mediante una invitación.');
   db.exec('BEGIN IMMEDIATE');
   try{db.prepare('INSERT INTO pair(singleton) VALUES(1)').run();m=addMember(1,res);const invite=issueInvite();db.exec('COMMIT');return output(res,{snapshot:snapshot(m),invite});}catch(e){db.exec('ROLLBACK');throw e;}
  }
  if(route==='join'){
   if(m)fail(409,'Este teléfono ya está vinculado.');
   const p=pair();if(!p||count()===2||p.invite_until<=now()||!safeEqual(hash(String(data.invite||'')),p.invite_hash))fail(403,'Invitación inválida o vencida.');
   db.exec('BEGIN IMMEDIATE');
   try{m=addMember(2,res);db.prepare('UPDATE pair SET invite_hash=NULL,invite_until=NULL').run();db.exec('COMMIT');return output(res,{snapshot:snapshot(m)});}catch(e){db.exec('ROLLBACK');throw e;}
  }
  if(!m)fail(401,'Necesitás vincularte.');
  if(route==='invite'){if(m.slot!==1||count()!==1)fail(409,'No hay un vínculo pendiente.');return output(res,{invite:issueInvite()});}
  if(route==='update'){
   const {affection,intimacy,note,expiresIn}=data;if(!states.has(affection)||!states.has(intimacy)||typeof note!=='string'||note.length>240||![1,3,6,12,24].includes(expiresIn))fail(400,'Estado o vigencia inválidos.');
   const t=now(),n=note.trim(),has=affection!=='gray'||intimacy!=='gray'||n!=='';db.prepare('UPDATE member SET affection=?,intimacy=?,note=?,updated_at=?,expires_at=? WHERE slot=?').run(affection,intimacy,n,has?t:null,has?t+expiresIn*hours:null,m.slot);return output(res,{snapshot:snapshot(m)});
  }
  if(route==='unlink'){db.exec('BEGIN IMMEDIATE; DELETE FROM member; DELETE FROM pair; COMMIT;');session(res,'');return output(res,{ok:true});}
  fail(404,'Ruta no encontrada.');
 }
 if(!['GET','HEAD'].includes(req.method))fail(405,'Método no admitido.');let path=decodeURIComponent(reqURL.pathname).replace(/^\/+/, '');if(!path)path='index.html';if(path==='sintonia/')path='sintonia/index.html';
 if(!allowed.has(path)&&!allowedAssets.test(path))fail(404,'Ruta no encontrada.');
 const file=resolve(root,path);if(relative(root,file).startsWith('..'))fail(404,'Ruta no encontrada.');
 let content;try{if(!statSync(file).isFile())fail(404,'Archivo no encontrado.');content=readFileSync(file);}catch{fail(404,'Archivo no encontrado.');}
 const headers={'Content-Type':mimetypes[extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store'};
 if(path.startsWith('sintonia/')){headers['Content-Security-Policy']="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' https://dndegtwywqylyvvnfyzg.supabase.co; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; worker-src 'self'; manifest-src 'self'; form-action 'self'";headers['X-Robots-Tag']='noindex,nofollow';}
 res.writeHead(200,headers);res.end(req.method==='HEAD'?undefined:content);
 }
 const server=createServer((req,res)=>handle(req,res).catch(error=>{if(!res.headersSent)output(res,{error:error.status?error.message:'Error del servidor privado.'},error.status||500);else res.end();}));
 server.requestTimeout=15000;const timer=setInterval(clearExpired,60000);timer.unref();server.once('close',()=>{clearInterval(timer);db.close();});return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const host=process.env.SINTONIA_HOST||'127.0.0.1',port=Number(process.env.PORT||8787),origin=process.env.SINTONIA_ORIGIN||'http://127.0.0.1:'+port;
 if(!origin.startsWith('https://')&&!['127.0.0.1','localhost','::1'].includes(host))throw Error('El modo HTTP local no se expone a la red.');
 const server=makeServer({origin,setupKey:process.env.SINTONIA_SETUP_KEY,dbPath:process.env.SINTONIA_DB});server.listen(port,host,()=>console.log('Sintonía lista en '+origin+'/sintonia/'));
}

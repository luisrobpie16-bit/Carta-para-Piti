import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { timingSafeEqual } from "node:crypto";
const allowed=(value:string)=>{
 try{
  const u=new URL(value);
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.hash&&(
   u.hostname==="push.apple.com"||u.hostname.endsWith(".push.apple.com")||
   u.hostname==="fcm.googleapis.com"||u.hostname==="updates.push.services.mozilla.com"||
   u.hostname==="notify.windows.com"||u.hostname.endsWith(".notify.windows.com"));
 }catch{return false;}
};
const respond=(status:number,body:object)=>Response.json(body,{status});
Deno.serve(async req=>{
 if(req.method!=="POST")return respond(405,{ok:false});
 const secret=Deno.env.get("SINTONIA_PUSH_HOOK")||"";
 const supplied=req.headers.get("x-sintonia-hook")||"";
 if(!/^[0-9a-f]{64}$/.test(secret)||!/^[0-9a-f]{64}$/.test(supplied)||!timingSafeEqual(new TextEncoder().encode(secret),new TextEncoder().encode(supplied)))return respond(401,{ok:false});
 let event:string; try{event=(await req.json()).event;}catch{return respond(400,{ok:false});}
 if(typeof event!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(event))return respond(400,{ok:false});
 const publicKey=Deno.env.get("SINTONIA_VAPID_PUBLIC")||"",privateKey=Deno.env.get("SINTONIA_VAPID_PRIVATE")||"";
 const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default;
 if(!publicKey||!privateKey||!serviceKey)return respond(503,{ok:false});
 const db=createClient(Deno.env.get("SUPABASE_URL")!,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
 try{webpush.setVapidDetails("https://luisrobpie16-bit.github.io/Carta-para-Piti/sintonia/",publicKey,privateKey);}catch{return respond(503,{ok:false});}
 const {data,error}=await db.rpc("sintonia_push_claim",{p_event:event});
 if(error)return respond(500,{ok:false});
 // No emotional state, notes, member token or identifying data in payload.
 const outcomes=await Promise.all((data||[]).map(async (s:{endpoint:string,p256dh:string,auth:string})=>{
  if(!allowed(s.endpoint))return false;
  try{await webpush.sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}},"{}",{TTL:600,urgency:"normal",topic:"sintonia-update",timeout:7000});return true;}
  catch(err){const status=(err as {statusCode?:number}).statusCode;if(status===404||status===410)await db.rpc("sintonia_push_drop",{p_endpoint:s.endpoint,p_p256dh:s.p256dh,p_auth:s.auth});return false;}
 }));
 return respond(200,{ok:true,sent:outcomes.filter(Boolean).length});
});
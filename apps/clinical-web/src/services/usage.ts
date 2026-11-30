/**
 * First-party usage measurement. Inert unless an administrator has switched it on:
 * one config check at load; when off (or when the browser sends Global Privacy
 * Control) nothing is queued or sent. Events go only to this project's database.
 * User identity is taken from the session on the server, never from the client.
 */
export type UsageEvent='session_start'|'sign_in'|'page_view'|'variant_open'|'search'|'search_no_result'|'verify_open'|
 'export_preview'|'export_pdf'|'export_data'|'report_open'|'report_pdf'|'batch_run'|'genotype_compare'|'review_decision'|'access_request'|'error_shown';
export interface UsageData{readonly route?:string|null;readonly variantId?:string|number|null;readonly props?:Record<string,unknown>}
interface Queued{event:UsageEvent;route?:string;variantId?:string;props?:Record<string,string|number|boolean>}

export interface UsageDeps{
 readonly endpoint:string;readonly publishableKey:string;
 readonly getToken:()=>Promise<string|null>;
 readonly transport?:typeof fetch;
 readonly privacySignal?:boolean;
 readonly sessionKey?:string;
 readonly flushEveryMs?:number;
}
const ROUTE=/^\/[A-Za-z0-9/_:-]*$/;
/** Router patterns only (never concrete paths with identifiers or queries). */
export function routePattern(p:string|null|undefined):string|undefined{
 if(!p)return undefined;const r=p.replace(/\([^)]*\)/g,'').replace(/\*+$/,'').slice(0,80);
 return ROUTE.test(r)?r:undefined;
}
/** Small, flat, primitive props only. */
export function cleanProps(p:Record<string,unknown>|undefined):Record<string,string|number|boolean>|undefined{
 if(!p)return undefined;const out:Record<string,string|number|boolean>={};let n=0;
 for(const [k,v] of Object.entries(p)){
  if(n>=6||!/^[a-zA-Z][a-zA-Z0-9_]{0,23}$/.test(k))continue;
  if(typeof v==='string'&&v.length<=80){out[k]=v;n++;}
  else if(typeof v==='number'&&Number.isFinite(v)){out[k]=v;n++;}
  else if(typeof v==='boolean'){out[k]=v;n++;}
 }
 return n?out:undefined;
}
/** Search text is kept only when it looks like variant notation (has a digit, no spaces-only names). */
export function notationOnly(q:string):string|null{
 const t=q.trim();return /^(?=.*\d)[A-Za-z0-9.+>_*:;()[\]\-]{2,40}$/.test(t)?t:null;
}
function uuid():string{
 const c=globalThis.crypto;if(c&&'randomUUID' in c)return c.randomUUID();
 return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g,()=>Math.floor(Math.random()*16).toString(16));
}

export interface UsageTracker{
 readonly phase:()=> 'unknown'|'on'|'off';
 start():Promise<void>;
 track(event:UsageEvent,data?:UsageData):void;
 flush(keepalive?:boolean):Promise<void>;
}
export function createUsageTracker(d:UsageDeps):UsageTracker{
 const transport=d.transport??fetch;const session=d.sessionKey??uuid();
 let phase:'unknown'|'on'|'off'=d.privacySignal?'off':'unknown';
 let queue:Queued[]=[];let timer:ReturnType<typeof setInterval>|null=null;
 const url=(fn:string)=>new URL('/rest/v1/rpc/'+fn,d.endpoint).toString();
 async function headers(){const t=await d.getToken().catch(()=>null);
  return {apikey:d.publishableKey,Authorization:'Bearer '+(t??d.publishableKey),'Content-Type':'application/json',Accept:'application/json'};}
 const off=()=>{phase='off';queue=[];if(timer){clearInterval(timer);timer=null;}};
 const api:UsageTracker={
  phase:()=>phase,
  async start(){
   if(phase!=='unknown')return;
   try{
    const r=await transport(url('nfq_usage_config'),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',headers:await headers()});
    const body:unknown=r.ok?await r.json():null;
    if(body&&typeof body==='object'&&(body as {enabled?:unknown}).enabled===true){
     phase='on';
     timer=setInterval(()=>{void api.flush();},d.flushEveryMs??10000);
     if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')void api.flush(true);});
     void api.flush();
    }else off();
   }catch{off();}
  },
  track(event,data={}){
   if(phase==='off')return;
   if(phase==='unknown'&&queue.length>=20)return;
   const q:Queued={event};
   const route=routePattern(data.route??undefined);if(route)q.route=route;
   if(data.variantId!==undefined&&data.variantId!==null&&/^[1-9]\d{0,17}$/.test(String(data.variantId)))q.variantId=String(data.variantId);
   const props=cleanProps(data.props);if(props)q.props=props;
   queue.push(q);
   if(phase==='on'&&queue.length>=40)void api.flush();
  },
  async flush(keepalive=false){
   if(phase!=='on'||!queue.length)return;
   const batch=queue.splice(0,50);
   try{
    const r=await transport(url('nfq_usage_record'),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',keepalive,
     headers:await headers(),body:JSON.stringify({p_session:session,p_events:batch})});
    const body:unknown=r.ok?await r.json().catch(()=>null):null;
    if(body&&typeof body==='object'&&(body as {enabled?:unknown}).enabled===false)off(); // switched off meanwhile
   }catch{/* best effort: a lost batch is acceptable */}
  }
 };
 return api;
}

/* ---------- app singleton ---------- */
let tracker:UsageTracker|null=null;
export function installUsage(t:UsageTracker|null):void{tracker=t;void t?.start();}
export function track(event:UsageEvent,data?:UsageData):void{tracker?.track(event,data);}

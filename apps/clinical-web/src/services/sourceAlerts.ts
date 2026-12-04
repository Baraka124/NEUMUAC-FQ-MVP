/**
 * Source alerts from the nightly source watch (public.nfq_source_alerts): a new revision of a
 * product information or label, a new CIPM session that names a CF medicine, or an EMA safety
 * letter. A reviewer closes each one with a note; "accept" also moves the source registry to the
 * new revision, so the answers show it. Accept only once the rule data matches the new text.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import {dayText} from './sourceFreshness';

export type AlertKind='revised'|'new_session'|'safety_letter'|'unreadable'|'trial_new'|'trial_recruiting'|'trial_results';
export type AlertStatus='open'|'closed'|'logged';
export interface SourceAlert{
 readonly id:number;readonly foundAt:string;readonly sourceKey:string|null;readonly sourceTitle:string|null;readonly kind:AlertKind;readonly title:string;
 readonly was:string|null;readonly now:string|null;readonly issuedOn:string|null;readonly url:string;readonly detail:string|null;
 readonly status:AlertStatus;readonly closedAt:string|null;readonly closeNote:string|null;readonly closedBy:string|null;readonly registryUpdated:boolean;
}
export interface WatchRun{readonly ranAt:string;readonly confirmed:number;readonly alerts:number;readonly errors:readonly string[]}
export interface SourceAlerts{readonly open:number;readonly lastRun:WatchRun|null;readonly alerts:readonly SourceAlert[]}
export class SourceAlertError extends Error{constructor(readonly kind:'forbidden'|'unavailable'|'refused',message:string){super(message);this.name='SourceAlertError';}}

export const KIND_TEXT:Readonly<Record<AlertKind,string>>={revised:'New revision',new_session:'New CIPM session',safety_letter:'Safety letter (DHPC)',unreadable:'Could not be read',
 trial_new:'New trial',trial_recruiting:'Trial recruiting',trial_results:'Trial results posted'};
const KINDS:readonly AlertKind[]=['revised','new_session','safety_letter','unreadable','trial_new','trial_recruiting','trial_results'];
const STATUSES:readonly AlertStatus[]=['open','closed','logged'];
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const s=(v:unknown,max=2000)=>typeof v==='string'&&v.length>0&&v.length<=max?v:null;
const int=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
const bad=()=>new SourceAlertError('unavailable','The source alerts could not be verified.');

export function decodeSourceAlerts(p:unknown):SourceAlerts{
 if(!isObj(p)||!Array.isArray(p.alerts))throw bad();
 const alerts=p.alerts.filter(isObj).filter(a=>int(a.id)!==null&&KINDS.includes(a.kind as AlertKind)&&STATUSES.includes(a.status as AlertStatus)&&s(a.url,400)?.startsWith('https://'))
  .map(a=>Object.freeze({id:int(a.id)!,foundAt:s(a.foundAt,40)??'',sourceKey:s(a.sourceKey,60),sourceTitle:s(a.sourceTitle,200),kind:a.kind as AlertKind,
   title:s(a.title,300)??'Source alert',was:s(a.was,120),now:s(a.now,120),issuedOn:s(a.issuedOn,10),url:s(a.url,400)!,detail:s(a.detail),
   status:a.status as AlertStatus,closedAt:s(a.closedAt,40),closeNote:s(a.closeNote,1000),closedBy:s(a.closedBy,200),registryUpdated:a.registryUpdated===true}));
 const r=isObj(p.lastRun)?p.lastRun:null;
 const lastRun=r&&s(r.ranAt,40)?Object.freeze({ranAt:s(r.ranAt,40)!,confirmed:int(r.confirmed)??0,alerts:int(r.alerts)??0,
  errors:Object.freeze(Array.isArray(r.errors)?r.errors.filter((e):e is string=>typeof e==='string').slice(0,10):[])}):null;
 return Object.freeze({open:int(p.open)??alerts.filter(a=>a.status==='open').length,lastRun,alerts:Object.freeze(alerts)});
}

/** "WS2551 → PSUR/0000344411, 2 Dec 2026" */
export function changeLine(a:SourceAlert):string{
 const when=a.issuedOn?dayText(a.issuedOn):null;
 if(a.kind==='revised')return (a.was??'—')+' → '+(a.now??'—')+(when?', '+when:'');
 if(a.kind==='new_session'||a.kind==='unreadable')return 'Session '+(a.was??'—')+' → '+(a.now??'—');
 return when?'Published '+when:'';
}

async function call(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,fn:string,body:unknown,transport:typeof fetch):Promise<unknown>{
 const token=await session.getAccessToken();
 if(!token)throw new SourceAlertError('forbidden','Sign in as a reviewer or administrator.');
 let r:Response;
 try{r=await transport(new URL('/rest/v1/rpc/'+fn,config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});}
 catch{throw new SourceAlertError('unavailable','The source alerts could not be reached.');}
 const payload:unknown=await r.json().catch(()=>null);
 if(!r.ok){
  if(isObj(payload)&&payload.code==='42501')throw new SourceAlertError('forbidden','Source alerts are for reviewers and administrators.');
  if(isObj(payload)&&typeof payload.message==='string'&&['22023','55000','P0002'].includes(String(payload.code)))throw new SourceAlertError('refused',payload.message.slice(0,200));
  throw new SourceAlertError('unavailable','The source alerts are unavailable.');
 }
 return payload;
}
export async function fetchSourceAlerts(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):Promise<SourceAlerts>{
 return decodeSourceAlerts(await call(config,session,'nfq_source_alerts',{},transport));
}
export async function closeSourceAlert(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,id:number,note:string,accept:boolean,transport:typeof fetch=fetch):Promise<void>{
 if(!note.trim())throw new SourceAlertError('refused','Say what the new text changes, or why it changes nothing.');
 const p=await call(config,session,'nfq_source_alert_close',{p_id:id,p_note:note.trim(),p_accept:accept},transport);
 if(!isObj(p)||p.status!=='closed')throw bad();
}
export function configuredSourceAlerts(session:Pick<AuthController,'getAccessToken'>|null|undefined){
 if(!session)return null;const c=readConfigFromEnvironment();
 return c?{list:()=>fetchSourceAlerts(c,session),close:(id:number,note:string,accept:boolean)=>closeSourceAlert(c,session,id,note,accept)}:null;
}

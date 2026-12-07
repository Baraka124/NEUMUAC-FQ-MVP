/** Administrator record of issued documents and system activity (nfq_admin_activity). Read only. */
import type {ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';

export const ACTIVITY_KINDS=['database','rule','correction','passport','reference','source','alert','literature','helios','setting','access','case','cohort','response','dossier'] as const;
export type ActivityKind=typeof ACTIVITY_KINDS[number];
export const ACTIVITY_LABEL:Readonly<Record<ActivityKind,string>>=Object.freeze({database:'Database changes',rule:'Rules',correction:'Corrections',
 passport:'Change passports',reference:'Reference checks',source:'Source checks',alert:'Source alerts',literature:'Literature',helios:'Helios',setting:'Settings',access:'Access',case:'Case watch',cohort:'Clinic view',response:'Response evidence',dossier:'Evidence requests'});
export interface IssuedDocument{readonly code:string;readonly kind:string;readonly title:string;readonly issuedAt:string;readonly issuedBy:string|null}
export interface ActivityEvent{readonly at:string;readonly kind:ActivityKind;readonly title:string;readonly detail:string|null;readonly by:string|null}
export interface AdminActivity{readonly since:string;readonly documents:readonly IssuedDocument[];readonly events:readonly ActivityEvent[]}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const s=(v:unknown,max=2000)=>typeof v==='string'&&v.length>0?v.slice(0,max):null;
export function decodeAdminActivity(p:unknown):AdminActivity{
 if(!isObj(p)||!Array.isArray(p.documents)||!Array.isArray(p.events))throw new Error('The activity record could not be verified.');
 const documents=p.documents.filter(isObj).flatMap(d=>{const code=s(d.code,40),kind=s(d.kind,80),title=s(d.title,300),at=s(d.issuedAt,40);
  return code&&kind&&title&&at?[Object.freeze({code,kind,title,issuedAt:at,issuedBy:s(d.issuedBy,200)})]:[];});
 const events=p.events.filter(isObj).flatMap(e=>{const at=s(e.at,40),title=s(e.title,400),kind=e.kind;
  return at&&title&&typeof kind==='string'&&(ACTIVITY_KINDS as readonly string[]).includes(kind)?[Object.freeze({at,kind:kind as ActivityKind,title,detail:s(e.detail),by:s(e.by,200)})]:[];});
 return Object.freeze({since:s(p.since,40)??'',documents:Object.freeze(documents),events:Object.freeze(events)});
}
export interface AdminActivityClient{load(days:number):Promise<AdminActivity>}
export function createAdminActivityClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):AdminActivityClient{
 return {async load(days){
  const token=await session.getAccessToken();if(!token)throw new Error('Administrator access is required.');
  const r=await transport(new URL('/rest/v1/rpc/nfq_admin_activity',config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({p_days:days})});
  const payload:unknown=await r.json().catch(()=>null);
  if(!r.ok)throw new Error(isObj(payload)&&payload.code==='42501'?'Administrator access is required.':'The activity record could not be read.');
  return decodeAdminActivity(payload);
 }};
}

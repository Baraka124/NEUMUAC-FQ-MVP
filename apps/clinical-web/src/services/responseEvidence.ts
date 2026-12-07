/**
 * Observed response evidence, administrator review (public.nfq_response_evidence_queue / _decide).
 * Every record starts as "awaiting clinical review"; the passport shows a record only once a
 * clinician administrator has approved it. Each decision is recorded under the signed-in account
 * and appears in administrator activity.
 */
import type {ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import type {ObservedCategory} from './allelePassport';

export type ReviewStatus='awaiting_review'|'approved'|'rejected'|'needs_change';
export type MatchMethod='catalogue'|'confirmed'|'suggested'|'unmatched';
export type PredictionGroup='fda_approved'|'predicted_responsive'|'predicted_non_responsive'|'unknown';
export type Decision=ReviewStatus;
export interface CatalogueRef{readonly id:number;readonly legacyName:string;readonly cdnaName:string|null}
export interface EvidenceRecord{
 readonly id:number;readonly source:string;readonly locator:string;readonly regimen:string;readonly printedName:string;
 readonly group:PredictionGroup;readonly category:ObservedCategory;readonly n:number|null;readonly complex:boolean;
 readonly match:MatchMethod;readonly variant:CatalogueRef|null;readonly suggested:CatalogueRef|null;
 readonly status:ReviewStatus;readonly note:string|null;readonly reviewedAt:string|null;readonly reviewedBy:string|null;
}
export interface EvidenceSource{readonly key:string;readonly title:string;readonly citation:string;readonly url:string}
export interface EvidenceQueue{readonly sources:readonly EvidenceSource[];readonly items:readonly EvidenceRecord[]}

export const STATUS_LABEL:Readonly<Record<ReviewStatus,string>>=Object.freeze({awaiting_review:'Awaiting clinical review',approved:'Approved · shown to users',rejected:'Rejected',needs_change:'Needs change'});
export const CATEGORY_LABEL:Readonly<Record<ObservedCategory,string>>=Object.freeze({responsive:'Responsive',probably_responsive:'Probably responsive',probably_non_responsive:'Probably non-responsive',non_responsive:'Non-responsive',inconclusive:'Inconclusive'});
export const GROUP_LABEL:Readonly<Record<PredictionGroup,string>>=Object.freeze({fda_approved:'FDA-approved',predicted_responsive:'Predicted responsive',predicted_non_responsive:'Predicted non-responsive',unknown:'Unknown prediction'});
export const MATCH_LABEL:Readonly<Record<MatchMethod,string>>=Object.freeze({catalogue:'Matched in the catalogue',confirmed:'Match confirmed by reviewer',suggested:'Suggested match · confirm',unmatched:'Not in the catalogue'});

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const s=(v:unknown,max=300)=>typeof v==='string'&&v.length>0&&v.length<=max?v:null;
const id=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>0?v:null;
const oneOf=<T extends string>(v:unknown,all:readonly T[]):T|null=>typeof v==='string'&&(all as readonly string[]).includes(v)?v as T:null;
const STATUSES:readonly ReviewStatus[]=['awaiting_review','approved','rejected','needs_change'];
const MATCHES:readonly MatchMethod[]=['catalogue','confirmed','suggested','unmatched'];
const GROUPS:readonly PredictionGroup[]=['fda_approved','predicted_responsive','predicted_non_responsive','unknown'];
const CATEGORIES:readonly ObservedCategory[]=['responsive','probably_responsive','probably_non_responsive','non_responsive','inconclusive'];

function ref(v:unknown):CatalogueRef|null{
 if(!isObj(v))return null;const i=id(v.id),l=s(v.legacyName,200);
 return i&&l?Object.freeze({id:i,legacyName:l,cdnaName:s(v.cdnaName,400)}):null;
}
function record(v:unknown):EvidenceRecord|null{
 if(!isObj(v))return null;
 const rid=id(v.id),source=s(v.source,60),locator=s(v.locator,60),regimen=s(v.regimen,40),printedName=s(v.printedName,200);
 const group=oneOf(v.group,GROUPS),category=oneOf(v.category,CATEGORIES),match=oneOf(v.match,MATCHES),status=oneOf(v.status,STATUSES);
 if(!rid||!source||!locator||!regimen||!printedName||!group||!category||!match||!status)return null;
 const variant=ref(v.variant);
 // An approved record without a catalogue match would be shown to nobody: treat it as unverifiable.
 if(status==='approved'&&!variant)return null;
 return Object.freeze({id:rid,source,locator,regimen,printedName,group,category,n:v.n===1||v.n===2?v.n:null,complex:v.complex===true,
  match,variant,suggested:ref(v.suggested),status,note:s(v.note,1000),reviewedAt:s(v.reviewedAt,40),reviewedBy:s(v.reviewedBy,200)});
}
export function decodeQueue(p:unknown):EvidenceQueue{
 if(!isObj(p)||!Array.isArray(p.items)||!Array.isArray(p.sources))throw new Error('The review queue could not be verified.');
 const sources=p.sources.flatMap(x=>{
  if(!isObj(x))return [];const key=s(x.key,60),title=s(x.title,300),citation=s(x.citation,200),url=s(x.url);
  return key&&title&&citation&&url&&/^https:\/\/doi\.org\//.test(url)?[Object.freeze({key,title,citation,url})]:[];
 });
 const items=p.items.map(record);
 if(items.some(x=>x===null))throw new Error('The review queue could not be verified.');
 return Object.freeze({sources:Object.freeze(sources),items:Object.freeze(items as EvidenceRecord[])});
}

/** Records an approval can be given to now: a catalogue match exists and the record is not yet approved. */
export const approvable=(r:EvidenceRecord)=>r.status!=='approved'&&r.variant!==null;
export function counts(items:readonly EvidenceRecord[]):Readonly<Record<ReviewStatus,number>>{
 const c:Record<ReviewStatus,number>={awaiting_review:0,approved:0,rejected:0,needs_change:0};
 for(const r of items)c[r.status]++;
 return Object.freeze(c);
}
export function decisionProblem(d:Decision,ids:readonly number[],note:string,items:readonly EvidenceRecord[],variant:number|null=null):string|null{
 if(!ids.length)return 'Select at least one record.';
 if(ids.length>300)return 'Select at most 300 records at a time.';
 if(d!=='approved'&&note.trim().length<3)return 'Write a short note explaining the decision.';
 if(note.length>1000)return 'The note is too long.';
 if(variant!==null&&ids.length!==1)return 'A catalogue match is confirmed one record at a time.';
 if(d==='approved'&&variant===null){
  const byId=new Map(items.map(r=>[r.id,r]));
  if(ids.some(i=>!byId.get(i)?.variant))return 'Records without a catalogue match cannot be approved.';
 }
 return null;
}

export interface ResponseEvidenceClient{
 queue():Promise<EvidenceQueue>;
 decide(ids:readonly number[],decision:Decision,note:string|null,variant?:number|null):Promise<number>;
}
export function createResponseEvidenceClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):ResponseEvidenceClient{
 async function call(fn:string,body:Record<string,unknown>,failed:string):Promise<unknown>{
  const token=await session.getAccessToken();if(!token)throw new Error('Administrator access is required.');
  const r=await transport(new URL('/rest/v1/rpc/'+fn,config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});
  const payload:unknown=await r.json().catch(()=>null);
  if(!r.ok){
   if(isObj(payload)&&payload.code==='42501')throw new Error('Administrator access is required.');
   throw new Error(isObj(payload)&&typeof payload.message==='string'&&payload.message.length<200?payload.message:failed);
  }
  return payload;
 }
 return {
  async queue(){return decodeQueue(await call('nfq_response_evidence_queue',{},'The review queue could not be read.'));},
  async decide(ids,decision,note,variant=null){
   const p=await call('nfq_response_evidence_decide',{p_ids:[...ids],p_decision:decision,p_note:note,p_variant:variant},'The decision could not be recorded.');
   const n=isObj(p)?id(p.updated):null;
   if(n!==ids.length)throw new Error('The server did not confirm every record.');
   return n;
  }
 };
}

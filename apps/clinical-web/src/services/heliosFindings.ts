/**
 * NFQ-022/023 — HELIOS findings review client.
 * Reads and decisions go through server functions that check research membership and
 * take identity from the session token; the browser never supplies a reviewer name.
 */
import {readConfigFromEnvironment,validateReadOnlyConfig,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import type {ResearchRoleState} from './researchRole';

export const FINDING_STATUSES=['pending','deferred','approved','rejected','superseded'] as const;
export type FindingStatus=typeof FINDING_STATUSES[number];
export type FindingPriority='URGENT'|'ROUTINE'|'LOW';
export type FindingActionKind='apply_change'|'confirm_duplicate'|'acknowledge';
export type FindingDecision='approved'|'rejected'|'deferred';
export const ETI_TIERS=['fda_approved','fda_non_responsive','literature','insufficient'] as const;
export const ALYFTREK_TIERS=['clinical_trial','frt_assay','extrapolation','insufficient'] as const;

export type EvidenceReference=Readonly<{title:string;pmid:string|null;year:number|null;journal:string|null}>;
export type HeliosFinding=Readonly<{
 id:string;itemType:string;priority:FindingPriority;variantId:string|null;variantName:string|null;
 summary:string;reasoning:string|null;confidence:number|null;
 proposedField:string|null;proposedValue:string|null;currentValue:string|null;liveValue:string|null;
 actionKind:FindingActionKind;evidence:readonly EvidenceReference[];evidenceNote:string|null;scanSource:string|null;
 status:FindingStatus;deferredUntil:string|null;deferCount:number;createdAt:string;updatedAt:string|null;
 claimedBy:string|null;claimedByMe:boolean;claimExpiresAt:string|null;
 reviewedBy:string|null;reviewedAt:string|null;reviewerNote:string|null;
}>;
export type HeliosFindingsPage=Readonly<{items:readonly HeliosFinding[];total:number;offset:number;counts:Readonly<Record<string,number>>}>;
export type HeliosTrailEntry=Readonly<{
 id:string;reviewId:string|null;action:string;by:string|null;role:string|null;variantName:string|null;
 itemType:string|null;note:string|null;field:string|null;oldValue:string|null;newValue:string|null;at:string;
}>;
export type HeliosCalibrationRow=Readonly<{
 scanSource:string;itemType:string;approved:number;rejected:number;deferred:number;superseded:number;pending:number;
 precision:number|null;
}>;
export type FindingQuery=Readonly<{status:FindingStatus;itemType:string|null;priority:FindingPriority|null;offset:number}>;
export type DecisionInput=Readonly<{
 decision:FindingDecision;note:string;deferUntil?:string|null;evidenceTier?:string|null;authoritySource?:string|null;
}>;

export class HeliosFindingsError extends Error{
 constructor(public readonly kind:'invalid'|'not-authorized'|'changed'|'claimed'|'unavailable'|'uncertain',message:string){
  super(message);this.name='HeliosFindingsError';
 }
}

export const FINDINGS_PAGE_SIZE=25;
/** HELIOS helper: the server checks a finding against every official source the platform holds. */
export type VerifyStance='supports'|'contradicts'|'silent';
export type VerifyVerdict='supported'|'contradicted'|'conflict'|'undecided';
export type FindingVerification=Readonly<{findingId:string;verdict:VerifyVerdict;reason:string;computedAt:string;
 checks:readonly Readonly<{source:string;date:string;says:string;stance:VerifyStance}>[]}>;
const VERDICTS:readonly VerifyVerdict[]=['supported','contradicted','conflict','undecided'];
const STANCES:readonly VerifyStance[]=['supports','contradicts','silent'];
export function decodeVerification(raw:unknown,expectedId:string):FindingVerification{
 const r=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:null;
 const str=(v:unknown,max=400)=>typeof v==='string'&&v.length<=max?v:null;
 if(!r||id(r.findingId)!==expectedId||!VERDICTS.includes(r.verdict as VerifyVerdict)||!str(r.reason)||!Array.isArray(r.checks))
  throw new HeliosFindingsError('uncertain','The verification could not be read.');
 const checks=r.checks.flatMap(c=>{
  const o=c&&typeof c==='object'?c as Record<string,unknown>:{};
  const source=str(o.source,120),says=str(o.says),date=str(o.date,60)??'';
  return source&&says&&STANCES.includes(o.stance as VerifyStance)?[Object.freeze({source,date,says,stance:o.stance as VerifyStance})]:[];
 });
 return Object.freeze({findingId:expectedId,verdict:r.verdict as VerifyVerdict,reason:r.reason as string,computedAt:str(r.computedAt,40)??'',checks:Object.freeze(checks)});
}
const idPattern=/^[1-9][0-9]{0,17}$/;
const itemTypePattern=/^[A-Z_]{3,40}$/;
const control=/[\u0000-\u001f]/;
const datePattern=/^\d{4}-\d\d-\d\d$/;

export function canReadHeliosFindings(enabled:boolean,authPhase:string,role:Pick<ResearchRoleState,'phase'|'role'>):boolean{
 return enabled&&authPhase==='signed-in'&&role.phase==='verified'&&role.role!==null;
}
export function canReviewHeliosFindings(enabled:boolean,authPhase:string,role:Pick<ResearchRoleState,'phase'|'role'>):boolean{
 return canReadHeliosFindings(enabled,authPhase,role)&&(role.role==='reviewer'||role.role==='administrator');
}

function str(v:unknown,max:number):string|null{
 if(v===null||v===undefined)return null;
 if(typeof v!=='string'||v.length>max)throw new HeliosFindingsError('unavailable','Invalid HELIOS text field.');
 return v;
}
function id(v:unknown):string|null{
 if(v===null||v===undefined)return null;
 const s=typeof v==='number'&&Number.isSafeInteger(v)&&v>0?String(v):v;
 if(typeof s!=='string'||!idPattern.test(s))throw new HeliosFindingsError('unavailable','Invalid HELIOS identifier.');
 return s;
}
function time(v:unknown,nullable:boolean):string|null{
 if((v===null||v===undefined)&&nullable)return null;
 if(typeof v!=='string'||!Number.isFinite(Date.parse(v)))throw new HeliosFindingsError('unavailable','Invalid HELIOS timestamp.');
 return v;
}
function count(v:unknown):number{
 if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0)throw new HeliosFindingsError('unavailable','Invalid HELIOS count.');
 return v;
}

/** Evidence payloads are historical: references, objects or free text. Keep only what can be shown safely. */
export function decodeEvidence(raw:unknown):{refs:EvidenceReference[];note:string|null}{
 const refs:EvidenceReference[]=[];
 let note:string|null=null;
 const list=Array.isArray(raw)?raw:raw&&typeof raw==='object'?[raw]:[];
 for(const entry of list.slice(0,20)){
  if(typeof entry==='string'){note=entry.slice(0,500);continue;}
  if(!entry||typeof entry!=='object')continue;
  const e=entry as Record<string,unknown>;
  const title=typeof e.title==='string'?e.title.slice(0,300):null;
  const pmid=typeof e.pmid==='string'&&/^[0-9]{1,9}$/.test(e.pmid)?e.pmid:
   typeof e.pmid==='number'&&Number.isSafeInteger(e.pmid)?String(e.pmid):null;
  if(title){
   refs.push(Object.freeze({title,pmid,
    year:typeof e.year==='number'&&Number.isSafeInteger(e.year)?e.year:null,
    journal:typeof e.journal==='string'?e.journal.slice(0,200):null}));
  }else{
   const keys=Object.keys(e).slice(0,8);
   const parts=keys.map(k=>{const v=e[k];return typeof v==='string'||typeof v==='number'||typeof v==='boolean'?k+': '+String(v).slice(0,120):null;}).filter(Boolean);
   if(parts.length)note=parts.join(' · ').slice(0,500);
  }
 }
 return {refs,note};
}

export function decodeFinding(raw:unknown):HeliosFinding{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new HeliosFindingsError('unavailable','Invalid HELIOS finding.');
 const x=raw as Record<string,unknown>;
 const findingId=id(x.id);
 if(!findingId||typeof x.itemType!=='string'||!itemTypePattern.test(x.itemType)||
    (x.priority!=='URGENT'&&x.priority!=='ROUTINE'&&x.priority!=='LOW')||
    (x.actionKind!=='apply_change'&&x.actionKind!=='confirm_duplicate'&&x.actionKind!=='acknowledge')||
    !FINDING_STATUSES.includes(x.status as FindingStatus)||typeof x.summary!=='string'||x.summary.length>2000||
    !(x.confidence===null||x.confidence===undefined||(typeof x.confidence==='number'&&x.confidence>=0&&x.confidence<=100))||
    !(x.claimedByMe===null||x.claimedByMe===undefined||typeof x.claimedByMe==='boolean')||
    !(x.deferredUntil===null||x.deferredUntil===undefined||(typeof x.deferredUntil==='string'&&datePattern.test(x.deferredUntil))))
  throw new HeliosFindingsError('unavailable','Invalid HELIOS finding metadata.');
 const evidence=decodeEvidence(x.evidence);
 return Object.freeze({
  id:findingId,itemType:x.itemType,priority:x.priority,variantId:id(x.variantId),variantName:str(x.variantName,300),
  summary:x.summary,reasoning:str(x.reasoning,6000),confidence:typeof x.confidence==='number'?x.confidence:null,
  proposedField:str(x.proposedField,60),proposedValue:str(x.proposedValue,500),currentValue:str(x.currentValue,500),
  liveValue:str(x.liveValue,500),actionKind:x.actionKind,evidence:Object.freeze(evidence.refs),evidenceNote:evidence.note,
  scanSource:str(x.scanSource,60),status:x.status as FindingStatus,deferredUntil:(x.deferredUntil as string|null)??null,
  deferCount:x.deferCount===undefined||x.deferCount===null?0:count(x.deferCount),
  createdAt:time(x.createdAt,false) as string,updatedAt:time(x.updatedAt,true),
  claimedBy:str(x.claimedBy,200),claimedByMe:x.claimedByMe===true,claimExpiresAt:time(x.claimExpiresAt,true),
  reviewedBy:str(x.reviewedBy,200),reviewedAt:time(x.reviewedAt,true),reviewerNote:str(x.reviewerNote,1200)
 });
}

export function decodeFindingsPage(raw:unknown,expectedOffset:number):HeliosFindingsPage{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new HeliosFindingsError('unavailable','Invalid HELIOS queue.');
 const v=raw as Record<string,unknown>;
 if(v.offset!==expectedOffset||!Array.isArray(v.items)||v.items.length>FINDINGS_PAGE_SIZE||
    !v.counts||typeof v.counts!=='object'||Array.isArray(v.counts))
  throw new HeliosFindingsError('unavailable','Invalid HELIOS queue pagination.');
 const total=count(v.total);
 const seen=new Set<string>();
 const items=v.items.map(item=>{
  const f=decodeFinding(item);
  if(seen.has(f.id))throw new HeliosFindingsError('unavailable','Duplicate HELIOS finding.');
  seen.add(f.id);return f;
 });
 const counts:Record<string,number>={};
 for(const [k,n] of Object.entries(v.counts as Record<string,unknown>)){
  if(!itemTypePattern.test(k))throw new HeliosFindingsError('unavailable','Invalid HELIOS count key.');
  counts[k]=count(n);
 }
 return Object.freeze({items:Object.freeze(items),total,offset:expectedOffset,counts:Object.freeze(counts)});
}

export function decodeTrail(raw:unknown):readonly HeliosTrailEntry[]{
 if(!Array.isArray(raw)||raw.length>50)throw new HeliosFindingsError('unavailable','Invalid HELIOS trail.');
 return Object.freeze(raw.map(r=>{
  if(!r||typeof r!=='object'||Array.isArray(r))throw new HeliosFindingsError('unavailable','Invalid trail entry.');
  const e=r as Record<string,unknown>;
  if(typeof e.action!=='string'||!/^[a-z_]{3,20}$/.test(e.action))throw new HeliosFindingsError('unavailable','Invalid trail action.');
  return Object.freeze({id:id(e.id) as string,reviewId:id(e.reviewId),action:e.action,by:str(e.by,200),role:str(e.role,40),
   variantName:str(e.variantName,300),itemType:str(e.itemType,40),note:str(e.note,1500),field:str(e.field,60),
   oldValue:str(e.oldValue,500),newValue:str(e.newValue,500),at:time(e.at,false) as string});
 }));
}

export function decodeCalibration(raw:unknown):readonly HeliosCalibrationRow[]{
 if(!Array.isArray(raw)||raw.length>200)throw new HeliosFindingsError('unavailable','Invalid HELIOS calibration.');
 return Object.freeze(raw.map(r=>{
  if(!r||typeof r!=='object'||Array.isArray(r))throw new HeliosFindingsError('unavailable','Invalid calibration row.');
  const c=r as Record<string,unknown>;
  if(typeof c.scanSource!=='string'||c.scanSource.length>60||typeof c.itemType!=='string'||!itemTypePattern.test(c.itemType)||
     !(c.precision===null||(typeof c.precision==='number'&&c.precision>=0&&c.precision<=1)))
   throw new HeliosFindingsError('unavailable','Invalid calibration metadata.');
  return Object.freeze({scanSource:c.scanSource,itemType:c.itemType,approved:count(c.approved),rejected:count(c.rejected),
   deferred:count(c.deferred),superseded:count(c.superseded),pending:count(c.pending),precision:c.precision as number|null});
 }));
}

/** Client-side guard mirroring the server rules, so reviewers get immediate, specific feedback. */
export function decisionProblem(finding:HeliosFinding,input:DecisionInput,today:string):string|null{
 const note=input.note.trim();
 if(finding.status!=='pending'&&finding.status!=='deferred')return 'This finding has already been decided.';
 if(note.length<15||note.length>900||control.test(note))return 'Write a review note of 15–900 characters.';
 if(input.decision==='deferred'){
  const d=input.deferUntil??'';
  if(!datePattern.test(d)||d<=today)return 'Choose a future date to revisit this finding.';
 }
 if(input.decision==='approved'&&finding.actionKind==='apply_change'){
  const src=(input.authoritySource??'').trim();
  if(src.length<8||src.length>250||control.test(src))return 'Name the authority source (8–250 characters) that supports this change.';
  if(finding.proposedField==='eti_prediction'&&!ETI_TIERS.includes((input.evidenceTier??'') as typeof ETI_TIERS[number]))
   return 'Choose the ETI evidence tier.';
  if(finding.proposedField==='alyftrek_prediction'&&!ALYFTREK_TIERS.includes((input.evidenceTier??'') as typeof ALYFTREK_TIERS[number]))
   return 'Choose the Alyftrek evidence tier.';
  if(finding.liveValue!==finding.currentValue)return 'The record changed since HELIOS raised this finding. Revalidate the queue first.';
 }
 return null;
}

function errorFromBody(status:number,body:unknown):HeliosFindingsError{
 const code=body&&typeof body==='object'&&typeof (body as Record<string,unknown>).code==='string'?(body as Record<string,string>).code:'';
 if(status===401||status===403||code==='42501')return new HeliosFindingsError('not-authorized','Your account is not authorized for this HELIOS action.');
 if(code==='40001')return new HeliosFindingsError('changed','This finding or its variant changed. Reload before deciding.');
 if(code==='55P03')return new HeliosFindingsError('claimed','Another reviewer is working on this finding.');
 if(code==='22023')return new HeliosFindingsError('invalid','The server rejected this request as invalid.');
 return new HeliosFindingsError('unavailable','HELIOS did not confirm the operation. Reload before retrying.');
}

export function createHeliosFindingsClient(
 config:ReadOnlyConfig,session:Pick<AuthController,'state'|'getAccessToken'>,transport:typeof fetch=fetch
){
 const endpoint=validateReadOnlyConfig(config);
 async function rpc(name:string,body:Record<string,unknown>,signal?:AbortSignal):Promise<unknown>{
  const subject=session.state.userId;
  if(session.state.phase!=='signed-in'||!subject)throw new HeliosFindingsError('not-authorized','Sign in with a research account.');
  const token=await session.getAccessToken();
  if(!token||session.state.userId!==subject)throw new HeliosFindingsError('not-authorized','The session changed before the request.');
  let response:Response;
  try{
   response=await transport(new URL('/rest/v1/rpc/'+name,endpoint).toString(),{
    method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal,
    headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},
    body:JSON.stringify(body)
   });
  }catch(error){
   if(signal?.aborted)throw error;
   throw new HeliosFindingsError('uncertain','HELIOS result uncertain. Reload before retrying.');
  }
  if(session.state.userId!==subject)throw new HeliosFindingsError('uncertain','Account changed. Reload HELIOS.');
  let payload:unknown=null;
  if(response.status!==204){
   try{payload=await response.json();}
   catch{if(response.ok)throw new HeliosFindingsError('uncertain','HELIOS response could not be verified.');}
  }
  if(!response.ok)throw errorFromBody(response.status,payload);
  return payload;
 }
 return {
  async list(query:FindingQuery,signal?:AbortSignal):Promise<HeliosFindingsPage>{
   if(!FINDING_STATUSES.includes(query.status)||!Number.isSafeInteger(query.offset)||query.offset<0||query.offset>5000||
      query.offset%FINDINGS_PAGE_SIZE!==0||(query.itemType!==null&&!itemTypePattern.test(query.itemType)))
    throw new HeliosFindingsError('invalid','Unsupported HELIOS queue request.');
   const raw=await rpc('nfq_helios_queue',{p_status:query.status,p_item_type:query.itemType,p_priority:query.priority,
    p_limit:FINDINGS_PAGE_SIZE,p_offset:query.offset},signal);
   return decodeFindingsPage(raw,query.offset);
  },
  async claim(finding:HeliosFinding):Promise<void>{
   const raw=await rpc('nfq_helios_claim',{p_item_id:finding.id});
   if(!raw||typeof raw!=='object'||id((raw as Record<string,unknown>).id)!==finding.id)
    throw new HeliosFindingsError('uncertain','Claim not confirmed. Reload the queue.');
  },
  async release(finding:HeliosFinding):Promise<void>{
   await rpc('nfq_helios_release',{p_item_id:finding.id});
  },
  async decide(finding:HeliosFinding,input:DecisionInput,today:string):Promise<{applied:boolean}>{
   const problem=decisionProblem(finding,input,today);
   if(problem)throw new HeliosFindingsError('invalid',problem);
   const raw=await rpc('nfq_helios_decide',{p_item_id:finding.id,p_decision:input.decision,p_note:input.note.trim(),
    p_expected_updated_at:finding.updatedAt,p_defer_until:input.decision==='deferred'?input.deferUntil:null,
    p_evidence_tier:input.decision==='approved'?input.evidenceTier??null:null,
    p_authority_source:input.decision==='approved'?(input.authoritySource??'').trim()||null:null});
   const r=raw as Record<string,unknown>|null;
   if(!r||id(r.id)!==finding.id||r.status!==input.decision||typeof r.applied!=='boolean')
    throw new HeliosFindingsError('uncertain','Decision not confirmed. Reload the queue.');
   return {applied:r.applied};
  },
  /** Pre-computed verdicts (nightly) for the findings on screen, and totals per verdict. */
  async verdicts(ids:readonly string[],signal?:AbortSignal):Promise<{byId:Readonly<Record<string,VerifyVerdict>>;totals:Readonly<Record<string,number>>}>{
   if(!ids.length)return {byId:{},totals:{}};
   const raw=await rpc('nfq_helios_verdicts',{p_ids:ids.slice(0,50).map(Number)},signal) as Record<string,unknown>|null;
   const byId:Record<string,VerifyVerdict>={},totals:Record<string,number>={};
   for(const it of Array.isArray(raw?.items)?raw!.items as unknown[]:[]){
    const o=it&&typeof it==='object'?it as Record<string,unknown>:{};
    const key=id(o.id);if(key&&VERDICTS.includes(o.verdict as VerifyVerdict))byId[key]=o.verdict as VerifyVerdict;
   }
   const t=raw?.totals&&typeof raw.totals==='object'?raw.totals as Record<string,unknown>:{};
   for(const v of VERDICTS)if(typeof t[v]==='number'&&Number.isSafeInteger(t[v]))totals[v]=t[v] as number;
   return {byId:Object.freeze(byId),totals:Object.freeze(totals)};
  },
  async verify(finding:HeliosFinding,signal?:AbortSignal):Promise<FindingVerification>{
   return decodeVerification(await rpc('nfq_helios_verify',{p_item_id:finding.id},signal),finding.id);
  },
  /** Closes the pending findings the overnight check contradicts, each as the caller's own decision. */
  async closeContradicted():Promise<{closed:number;skipped:number}>{
   const raw=await rpc('nfq_helios_close_contradicted',{}) as Record<string,unknown>|null;
   const ok=(x:unknown)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
   if(!raw||!ok(raw.closed)||!ok(raw.skipped))throw new HeliosFindingsError('uncertain','The closure was not confirmed. Reload to see the current queue.');
   return {closed:raw.closed as number,skipped:raw.skipped as number};
  },
  async revalidate():Promise<number>{
   const raw=await rpc('nfq_helios_revalidate',{});
   if(typeof raw!=='number'||!Number.isSafeInteger(raw)||raw<0)throw new HeliosFindingsError('uncertain','Revalidation not confirmed.');
   return raw;
  },
  async trail(offset=0,signal?:AbortSignal):Promise<readonly HeliosTrailEntry[]>{
   return decodeTrail(await rpc('nfq_helios_trail',{p_limit:25,p_offset:offset},signal));
  },
  async calibration(signal?:AbortSignal):Promise<readonly HeliosCalibrationRow[]>{
   return decodeCalibration(await rpc('nfq_helios_calibration',{},signal));
  }
 };
}
export type HeliosFindingsClient=ReturnType<typeof createHeliosFindingsClient>;

export function configuredHeliosFindingsClient(session:Pick<AuthController,'state'|'getAccessToken'>|null|undefined):HeliosFindingsClient|null{
 if(import.meta.env.VITE_NFQ_HELIOS_FINDINGS_ENABLED!=='true'||!session)return null;
 const cfg=readConfigFromEnvironment();
 if(!cfg)return null;
 try{return createHeliosFindingsClient(cfg,session);}catch{return null;}
}

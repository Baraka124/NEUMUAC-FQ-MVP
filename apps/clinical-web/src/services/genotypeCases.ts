import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import {decodeGenotypeAnswer,REGIMEN_SHORT,type GenotypeAnswer,type RegimenId} from './genotypeAnswer';

/**
 * NFQ-040 — saved genotype cases. Reads and writes go only through the database
 * functions nfq_genotype_case_save/list/get/archive (signed-in research members;
 * direct table access is closed). A case freezes the genotype answer at the moment it is
 * saved (the server refuses later edits), so the MDT report shows exactly what the team saw.
 * Opening a case also returns today's answer and whether it differs. Cases saved under the
 * retired original rules keep their stored verdict, labelled with that rule.
 * Case codes must not carry patient identifiers.
 */
export const CASE_CODE_PATTERN=/^[A-Za-z0-9_-]{1,24}$/;
export const CASE_NOTE_MAX=500;

export interface SavedCaseSummary{
 readonly id:string;readonly caseCode:string|null;readonly note:string|null;readonly savedAt:string;
 readonly allele1Id:string;readonly allele2Id:string;readonly allele1Name:string;readonly allele2Name:string;
 readonly ruleVersion:string;
 /** EU status per medicine, as frozen when saved; null for a case saved under the retired original rules. */
 readonly eu:Readonly<Partial<Record<RegimenId,string>>>|null;
}
/** A case saved before 4 Dec 2026 under the retired original rules (FDA-label oriented). */
export interface RetiredVerdict{readonly rule:string;readonly label:string;readonly eligible:readonly string[];readonly summary:string}
export interface SavedCase{
 readonly id:string;readonly caseCode:string|null;readonly note:string|null;readonly savedAt:string;
 readonly author:string;readonly ruleVersion:string;
 /** The answer frozen at saving; null only for a retired-rule case. */
 readonly answer:GenotypeAnswer|null;
 readonly retired:RetiredVerdict|null;
 /** The answer under today's rules, and whether it differs from the frozen one. */
 readonly current:GenotypeAnswer;readonly changed:boolean;
}
export class GenotypeCaseError extends Error{
 constructor(readonly kind:'invalid'|'forbidden'|'not-found'|'unavailable',message:string){super(message);this.name='GenotypeCaseError';}
}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const bad=()=>new GenotypeCaseError('unavailable','Saved case response could not be verified.');
const sid=(v:unknown)=>{if(typeof v==='number'&&Number.isSafeInteger(v)&&v>0)return String(v);throw bad();};
const s=(v:unknown,max=600)=>{if(typeof v==='string'&&v.length<=max)return v;throw bad();};
const os=(v:unknown,max=600)=>v===null||v===undefined?null:s(v,max);

export function caseInputProblem(code:string,note:string):string|null{
 const c=code.trim();
 if(c&&!CASE_CODE_PATTERN.test(c))return 'Case code: 1–24 letters, digits, - or _. Never a name, NHC or ID number.';
 if(note.trim().length>CASE_NOTE_MAX)return 'Note is limited to '+CASE_NOTE_MAX+' characters.';
 return null;
}
export function decodeCaseSummaries(payload:unknown):SavedCaseSummary[]{
 if(!Array.isArray(payload))throw bad();
 return payload.map(r=>{
  if(!isObj(r))throw bad();
  return Object.freeze({id:sid(r.id),caseCode:os(r.caseCode,24),note:os(r.note,500),savedAt:s(r.savedAt,60),
   allele1Id:sid(r.allele1Id),allele2Id:sid(r.allele2Id),allele1Name:s(r.allele1Name,200),allele2Name:s(r.allele2Name,200),
   ruleVersion:s(r.ruleVersion,40),eu:euOf(r.eu)});
 });
}
function euOf(v:unknown):Readonly<Partial<Record<RegimenId,string>>>|null{
 if(v===null||v===undefined)return null;
 if(!isObj(v))throw bad();
 const o:Partial<Record<RegimenId,string>>={};
 for(const [k,x] of Object.entries(v))if(k in REGIMEN_SHORT&&typeof x==='string'&&x.length<=20)o[k as RegimenId]=x;
 return Object.freeze(o);
}
function answerOf(v:unknown):GenotypeAnswer{try{return decodeGenotypeAnswer(v);}catch{throw bad();}}
export function decodeSavedCase(payload:unknown):SavedCase{
 if(!isObj(payload))throw bad();
 const answer=payload.answer===null||payload.answer===undefined?null:answerOf(payload.answer);
 const r=payload.retired;
 const retired=isObj(r)?Object.freeze({rule:s(r.rule,40),label:s(r.label??'',120),summary:s(r.summary??'',400),
  eligible:Object.freeze(Array.isArray(r.eligible)?r.eligible.filter((x):x is string=>typeof x==='string'&&x.length<=80):[])}):null;
 if(!answer&&!retired)throw bad();
 const ruleVersion=s(payload.ruleVersion,40);
 if(answer&&answer.rule!==ruleVersion)throw bad();
 return Object.freeze({id:sid(payload.id),caseCode:os(payload.caseCode,24),note:os(payload.note,500),savedAt:s(payload.savedAt,60),
  author:s(payload.author,200),ruleVersion,answer,retired,current:answerOf(payload.current),changed:payload.changed===true});
}

/** Case watch: a saved case whose answer changed after a nightly re-check (nfq_case_notices). */
export type NoticeRole='eu'|'us'|'ch';
export interface CaseNoticeChange{readonly regimen:string;readonly role:NoticeRole;readonly from:string;readonly to:string;readonly product:string|null;readonly basis:string|null;readonly source:string|null}
export interface CaseNotice{readonly id:string;readonly caseId:string;readonly caseCode:string|null;readonly alleles:readonly [string,string];readonly detectedAt:string;readonly since:'saved'|'last_check';readonly ruleFrom:string|null;readonly ruleTo:string|null;readonly changes:readonly CaseNoticeChange[];readonly seen:boolean}
const OFFICIAL_SOURCE=/^https:\/\/(www\.ema\.europa\.eu|www\.accessdata\.fda\.gov|www\.swissmedicinfo-pro\.ch)\//;
const opt=(v:unknown,max=600)=>typeof v==='string'&&v.length>0&&v.length<=max?v:null;
export function decodeCaseNotices(p:unknown):CaseNotice[]{
 if(!Array.isArray(p))throw bad();
 return p.filter(isObj).flatMap(n=>{
  const al=Array.isArray(n.alleles)?n.alleles:[];const changes=(Array.isArray(n.changes)?n.changes:[]).filter(isObj).flatMap(c=>{
   const role=c.role;if(role!=='eu'&&role!=='us'&&role!=='ch')return [];const regimen=opt(c.regimen,60),from=opt(c.from,30),to=opt(c.to,30);if(!regimen||!from||!to)return [];
   const src=opt(c.source,400);return [Object.freeze({regimen,role,from,to,product:opt(c.product,80),basis:opt(c.basis,1200),source:src&&OFFICIAL_SOURCE.test(src)?src:null})];});
  if(!changes.length||typeof al[0]!=='string'||typeof al[1]!=='string'||(n.since!=='saved'&&n.since!=='last_check'))return [];
  try{return [Object.freeze({id:sid(n.id),caseId:sid(n.caseId),caseCode:opt(n.caseCode,24),alleles:Object.freeze([al[0].slice(0,200),al[1].slice(0,200)]) as readonly [string,string],
   detectedAt:s(n.detectedAt,60),since:n.since,ruleFrom:opt(n.ruleFrom,60),ruleTo:opt(n.ruleTo,60),changes:Object.freeze(changes),seen:n.seen===true})];}catch{return [];}
 });
}
export interface GenotypeCaseClient{
 notices(includeSeen?:boolean):Promise<CaseNotice[]>;
 markSeen(ids:readonly string[]):Promise<number>;
 save(first:string,second:string,caseCode:string,note:string):Promise<{id:string;savedAt:string}>;
 list():Promise<SavedCaseSummary[]>;
 get(id:string):Promise<SavedCase>;
 archive(id:string):Promise<void>;
}

const ID=/^[1-9]\d{0,17}$/;
export function createGenotypeCaseClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):GenotypeCaseClient{
 const endpoint=new URL(config.endpoint);
 if(endpoint.protocol!=='https:'&&endpoint.hostname!=='127.0.0.1'&&endpoint.hostname!=='localhost')throw new Error('Case endpoint must use HTTPS');
 async function call(fn:string,body:Record<string,unknown>):Promise<unknown>{
  const token=await session.getAccessToken();
  if(!token)throw new GenotypeCaseError('forbidden','Sign in with a research account to use saved cases.');
  let response:Response;
  try{
   response=await transport(new URL('/rest/v1/rpc/'+fn,endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
    headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});
  }catch{throw new GenotypeCaseError('unavailable','The case service could not be reached.');}
  const text=await response.text();
  let payload:unknown=null;
  if(text){try{payload=JSON.parse(text);}catch{payload=null;}}
  if(!response.ok){
   const code=isObj(payload)?payload.code:null;
   const message=isObj(payload)&&typeof payload.message==='string'?payload.message:'';
   if(code==='42501')throw new GenotypeCaseError('forbidden','Sign in with a research account to use saved cases.');
   if(code==='22023')throw new GenotypeCaseError('invalid',message.slice(0,200)||'The case details were not accepted.');
   if(code==='P0002')throw new GenotypeCaseError('not-found','That saved case is no longer available.');
   throw new GenotypeCaseError('unavailable','The case service did not answer.');
  }
  return payload;
 }
 return {
  async save(first,second,caseCode,note){
   if(!ID.test(first)||!ID.test(second))throw new GenotypeCaseError('invalid','Select two recorded variants.');
   const problem=caseInputProblem(caseCode,note);
   if(problem)throw new GenotypeCaseError('invalid',problem);
   const r=await call('nfq_genotype_case_save',{p_allele1:Number(first),p_allele2:Number(second),p_case_code:caseCode.trim()||null,p_note:note.trim()||null});
   if(!isObj(r))throw bad();
   return {id:sid(r.id),savedAt:s(r.savedAt,60)};
  },
  async list(){return decodeCaseSummaries(await call('nfq_genotype_case_list',{p_limit:50}));},
  async notices(includeSeen=false){return decodeCaseNotices(await call('nfq_case_notices',{p_include_seen:includeSeen,p_limit:50}));},
  async markSeen(ids){const ok=ids.filter(i=>ID.test(i)).map(Number);if(!ok.length)return 0;const r=await call('nfq_case_notice_seen',{p_ids:ok});return typeof r==='number'?r:0;},
  async get(id){
   if(!ID.test(id))throw new GenotypeCaseError('not-found','That saved case is no longer available.');
   return decodeSavedCase(await call('nfq_genotype_case_get',{p_id:Number(id)}));
  },
  async archive(id){
   if(!ID.test(id))throw new GenotypeCaseError('not-found','That saved case is no longer available.');
   await call('nfq_genotype_case_archive',{p_id:Number(id)});
  },
 };
}

export function configuredGenotypeCaseClient(session:Pick<AuthController,'getAccessToken'>|null|undefined):GenotypeCaseClient|null{
 if(!session)return null;
 const cfg=readConfigFromEnvironment();
 if(!cfg)return null;
 try{return createGenotypeCaseClient(cfg,session);}catch{return null;}
}

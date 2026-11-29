import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import {decodeGenotypeVerdict,type GenotypeVerdict} from './genotypeInterpretation';

/**
 * NFQ-040 — saved genotype cases. Reads and writes go only through the database
 * functions nfq_genotype_case_save/list/get/archive (signed-in research members;
 * direct table access is closed). A case stores a verdict snapshot so the MDT
 * report can be reproduced exactly. Case codes must not carry patient identifiers.
 */
export const CASE_CODE_PATTERN=/^[A-Za-z0-9_-]{1,24}$/;
export const CASE_NOTE_MAX=500;

export interface SavedCaseSummary{
 readonly id:string;readonly caseCode:string|null;readonly note:string|null;readonly savedAt:string;
 readonly allele1Id:string;readonly allele2Id:string;readonly allele1Name:string;readonly allele2Name:string;
 readonly ruleVersion:string;readonly label:string;readonly category:string;
}
export interface SavedCase{
 readonly id:string;readonly caseCode:string|null;readonly note:string|null;readonly savedAt:string;
 readonly author:string;readonly verdict:GenotypeVerdict;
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
   ruleVersion:s(r.ruleVersion,40),label:s(r.label,80),category:s(r.category,40)});
 });
}
export function decodeSavedCase(payload:unknown):SavedCase{
 if(!isObj(payload))throw bad();
 return Object.freeze({id:sid(payload.id),caseCode:os(payload.caseCode,24),note:os(payload.note,500),savedAt:s(payload.savedAt,60),
  author:s(payload.author,200),verdict:decodeGenotypeVerdict(payload.verdict)});
}

export interface GenotypeCaseClient{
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

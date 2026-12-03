/**
 * Validation study: the platform's EU answer against the MDT decision, case by case.
 * public.nfq_validation_record freezes the platform answer at entry (server-side), so agreement is
 * never rewritten by later rule changes. Study codes only; no patient identifiers anywhere.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import {REGIMEN_SHORT,type RegimenId} from './genotypeAnswer';

export const STUDY_CODE=/^[A-Z0-9][A-Z0-9-]{2,23}$/;
export const normaliseCode=(s:string)=>s.trim().toUpperCase();
export type MdtDecision='eligible'|'not_eligible';
export type MdtInput=Partial<Record<RegimenId,MdtDecision>>;

export interface MedicineAgreement{
 readonly regimenId:RegimenId;readonly assessed:number;readonly decided:number;readonly undecided:number;readonly agree:number;
 readonly platformYesMdtNo:number;readonly platformNoMdtYes:number;readonly agreement:number|null;readonly kappa:number|null;
}
export interface ValidationCase{
 readonly caseCode:string;readonly allele1:string;readonly allele2:string;readonly rule:string;
 readonly platform:Readonly<Record<string,string>>;readonly mdt:Readonly<Record<string,string>>;readonly enteredAt:string;
}
export interface ValidationSummary{readonly total:number;readonly perMedicine:readonly MedicineAgreement[];readonly cases:readonly ValidationCase[]}
export class ValidationError extends Error{constructor(readonly kind:'forbidden'|'invalid'|'duplicate'|'unavailable',message:string){super(message);this.name='ValidationError';}}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
const s=(v:unknown,max=200)=>typeof v==='string'&&v.length<=max?v:null;
const strMap=(v:unknown)=>{const o:Record<string,string>={};if(isObj(v))for(const [k,x] of Object.entries(v))if(k in REGIMEN_SHORT&&typeof x==='string')o[k]=x;return Object.freeze(o);};

export function decodeSummary(p:unknown):ValidationSummary{
 if(!isObj(p)||!Array.isArray(p.perMedicine)||!Array.isArray(p.cases))throw new ValidationError('unavailable','The validation summary could not be verified.');
 const perMedicine=p.perMedicine.filter(isObj).flatMap(r=>{
  if(typeof r.regimenId!=='string'||!(r.regimenId in REGIMEN_SHORT))return [];
  const assessed=n(r.assessed),decided=n(r.decided),agree=n(r.agree);
  if(assessed===null||decided===null||agree===null)return [];
  return [Object.freeze({regimenId:r.regimenId as RegimenId,assessed,decided,undecided:n(r.undecided)??assessed-decided,agree,
   platformYesMdtNo:n(r.platformYesMdtNo)??0,platformNoMdtYes:n(r.platformNoMdtYes)??0,agreement:n(r.agreement),kappa:n(r.kappa)})];
 });
 const cases=p.cases.filter(isObj).flatMap(c=>{
  const code=s(c.caseCode,24),a=s(c.allele1),b=s(c.allele2);
  if(!code||!STUDY_CODE.test(code)||!a||!b)return [];
  return [Object.freeze({caseCode:code,allele1:a,allele2:b,rule:s(c.rule,60)??'',platform:strMap(c.platform),mdt:strMap(c.mdt),enteredAt:s(c.enteredAt,40)??''})];
 });
 return Object.freeze({total:cases.length,perMedicine:Object.freeze(perMedicine),cases:Object.freeze(cases)});
}

/** Cases where the platform and the MDT disagree, for the case review. */
export function disagreements(c:ValidationCase):RegimenId[]{
 return (Object.keys(c.mdt) as RegimenId[]).filter(k=>{const p=c.platform[k];return (p==='eligible'||p==='not_eligible')&&p!==c.mdt[k];});
}
export const pct=(x:number|null)=>x===null?'—':Math.round(x*1000)/10+'%';

export interface ValidationClient{
 record(code:string,a:number,b:number,mdt:MdtInput):Promise<Readonly<Record<string,string>>>;
 summary():Promise<ValidationSummary>;
 remove(code:string):Promise<boolean>;
}
export function createValidationClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):ValidationClient{
 async function call(fn:string,body:Record<string,unknown>,read=false){
  const token=await session.getAccessToken();if(!token)throw new ValidationError('forbidden','Sign in with a research account.');
  const url=new URL('/rest/v1/rpc/'+fn,config.endpoint);
  let r:Response;
  try{r=await transport(url.toString(),{method:read?'GET':'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,Accept:'application/json',...(read?{}:{'Content-Type':'application/json'})},
   ...(read?{}:{body:JSON.stringify(body)})});}
  catch{throw new ValidationError('unavailable','The validation service could not be reached.');}
  const payload:unknown=await r.json().catch(()=>null);
  if(!r.ok){const code=isObj(payload)?payload.code:null,msg=isObj(payload)?s(payload.message,200):null;
   if(code==='42501')throw new ValidationError('forbidden','Your research role does not allow this.');
   if(code==='23505')throw new ValidationError('duplicate','This study code is already recorded.');
   if(code==='22023')throw new ValidationError('invalid',msg??'Check the study code and the decisions.');
   throw new ValidationError('unavailable','The validation service did not answer.');}
  return payload;
 }
 return {
  async record(code,a,b,mdt){
   const c=normaliseCode(code);
   if(!STUDY_CODE.test(c))throw new ValidationError('invalid','Use a study code of 3-24 letters, digits or hyphens.');
   if(!Object.keys(mdt).length)throw new ValidationError('invalid','Record the MDT decision for at least one medicine.');
   const p=await call('nfq_validation_record',{p_code:c,p_allele1:a,p_allele2:b,p_mdt:mdt});
   if(!isObj(p)||p.caseCode!==c)throw new ValidationError('unavailable','The case was not confirmed.');
   return strMap(p.platform);
  },
  async summary(){return decodeSummary(await call('nfq_validation_summary',{},true));},
  async remove(code){return (await call('nfq_validation_delete',{p_code:normaliseCode(code)}))===true;}
 };
}
export function configuredValidationClient(session:Pick<AuthController,'getAccessToken'>|null|undefined):ValidationClient|null{
 if(!session)return null;const c=readConfigFromEnvironment();return c?createValidationClient(c,session):null;
}

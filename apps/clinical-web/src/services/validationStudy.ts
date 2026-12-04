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

/** One row of a CSV of past MDT decisions, as written by the unit; the server resolves the names. */
export interface ImportRow{readonly caseCode:string;readonly allele1:string;readonly allele2:string;readonly mdt:MdtInput}
export interface ImportResult{
 readonly dryRun:boolean;readonly recorded:number;readonly refused:number;readonly ready:number;
 readonly rows:readonly {readonly row:number;readonly caseCode:string;readonly status:'ready'|'recorded'|'refused';readonly message:string|null;readonly allele1:string|null;readonly allele2:string|null}[];
}
export const CSV_HEADERS=['study_code','allele1','allele2','eti','alyftrek','ivacaftor','tezacaftor_ivacaftor','lumacaftor_ivacaftor'] as const;
export const CSV_TEMPLATE=CSV_HEADERS.join(',')+'\nMDT-2024-001,F508del,G542X,eligible,eligible,,,\nMDT-2024-002,F508del,F508del,eligible,,,eligible,not_eligible\n';
const YES=new Set(['eligible','elegible','yes','si','sí','y','1']),NO=new Set(['not_eligible','not eligible','no elegible','no_elegible','no','n','0']);
function decision(v:string):MdtDecision|''|null{const x=v.trim().toLowerCase();if(!x)return '';if(YES.has(x))return 'eligible';if(NO.has(x))return 'not_eligible';return null;}
function splitCsv(line:string,sep:string):string[]{
 const out:string[]=[];let cur='',q=false;
 for(let i=0;i<line.length;i++){const c=line[i]!;
  if(q){if(c==='"'&&line[i+1]==='"'){cur+='"';i++;}else if(c==='"')q=false;else cur+=c;}
  else if(c==='"')q=true;else if(c===sep){out.push(cur);cur='';}else cur+=c;}
 out.push(cur);return out.map(x=>x.trim());
}
/** Reads the CSV (comma or semicolon, as Spanish Excel writes it). Refuses the file, not rows, when the shape is wrong. */
export function parseMdtCsv(text:string):{rows:ImportRow[];problems:string[]}{
 const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());
 if(lines.length<2)return {rows:[],problems:['The file has no rows under the header.']};
 const sep=(lines[0]!.match(/;/g)?.length??0)>(lines[0]!.match(/,/g)?.length??0)?';':',';
 const head=splitCsv(lines[0]!,sep).map(h=>h.toLowerCase());
 const missing=['study_code','allele1','allele2'].filter(h=>!head.includes(h));
 if(missing.length)return {rows:[],problems:['Missing columns: '+missing.join(', ')+'. Use the template.']};
 if(lines.length-1>500)return {rows:[],problems:['At most 500 rows per file.']};
 const rows:ImportRow[]=[];const problems:string[]=[];
 lines.slice(1).forEach((l,i)=>{
  const c=splitCsv(l,sep);const get=(h:string)=>c[head.indexOf(h)]??'';
  const mdt:Partial<Record<RegimenId,MdtDecision>>={};
  for(const id of Object.keys(REGIMEN_SHORT) as RegimenId[]){if(!head.includes(id))continue;
   const d=decision(get(id));if(d===null){problems.push('Row '+(i+1)+': "'+get(id)+'" for '+REGIMEN_SHORT[id]+' is not eligible / not_eligible.');return;}
   if(d)mdt[id]=d;}
  rows.push({caseCode:normaliseCode(get('study_code')),allele1:get('allele1'),allele2:get('allele2'),mdt});
 });
 return {rows,problems};
}

export interface ValidationClient{
 importCases(rows:readonly ImportRow[],dryRun:boolean):Promise<ImportResult>;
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
  async importCases(rows,dryRun){
   if(!rows.length||rows.length>500)throw new ValidationError('invalid','Send 1 to 500 rows.');
   const p=await call('nfq_validation_import',{p_rows:rows.map(r=>({caseCode:r.caseCode,allele1:r.allele1,allele2:r.allele2,...r.mdt})),p_dry_run:dryRun});
   if(!isObj(p)||!Array.isArray(p.rows))throw new ValidationError('unavailable','The import was not confirmed.');
   const list=p.rows.filter(isObj).map(r=>Object.freeze({row:n(r.row)??0,caseCode:s(r.caseCode,24)??'',
    status:(r.status==='recorded'||r.status==='ready'?r.status:'refused') as 'ready'|'recorded'|'refused',message:s(r.message,400),allele1:s(r.allele1),allele2:s(r.allele2)}));
   return Object.freeze({dryRun:p.dryRun===true,recorded:n(p.recorded)??0,refused:n(p.refused)??0,ready:n(p.ready)??0,rows:Object.freeze(list)});
  },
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

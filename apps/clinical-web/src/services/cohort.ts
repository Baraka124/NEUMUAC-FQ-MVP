/**
 * Clinic view (public.nfq_cohort_answer): a unit's list of genotype pairs, answered with the current
 * rules for every medicine in the EU, the US and Switzerland. The list is never stored; only codes
 * of the form [A-Za-z0-9_-]{1,24} are sent as row references, so a patient name cannot leave the page.
 */
import type {ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import {REGIMEN_SHORT,type RegimenId} from './genotypeAnswer';

export const COHORT_MAX=500;
export const ROLES=['eu','us','ch'] as const;
export type Role=typeof ROLES[number];
export type CellStatus='eligible'|'not_eligible'|'check'|'undetermined';
const STATUSES:readonly CellStatus[]=['eligible','not_eligible','check','undetermined'];
export interface CohortInputRow{readonly ref:string|null;readonly a:string;readonly b:string;readonly line:number}
export interface ParseIssue{readonly line:number;readonly kind:'unreadable'|'ref_dropped'}
const REF=/^[A-Za-z0-9_-]{1,24}$/;

/** Split outside brackets, so c.[a;b] stays one name. */
function splitOutside(s:string,sep:string):string[]{
 const out:string[]=[];let depth=0,cur='';
 for(const ch of s){if(ch==='['||ch==='(')depth++;else if(ch===']'||ch===')')depth=Math.max(0,depth-1);
  if(ch===sep&&depth===0){out.push(cur);cur='';}else cur+=ch;}
 out.push(cur);return out.map(x=>x.trim());
}
const HEADER=/^(c[oó]digo|code|ref|id|alelo|allele|variante|variant)(\s*[12])?$/i;
/** One pair per line: tab-separated (pasted from a sheet), "A / B" or "A; B"; an optional first column is a code. */
export function parseCohort(text:string):{rows:CohortInputRow[];issues:ParseIssue[]}{
 const rows:CohortInputRow[]=[];const issues:ParseIssue[]=[];
 text.split(/\r?\n/).forEach((raw,i)=>{
  const line=i+1,t=raw.trim();if(!t||t.startsWith('#'))return;
  let parts:string[];
  if(t.includes('\t'))parts=t.split('\t').map(x=>x.trim()).filter(Boolean);
  else if(/\s\/\s/.test(t))parts=t.split(/\s+\/\s+/).flatMap(x=>splitOutside(x,';')).filter(Boolean);
  else parts=splitOutside(t,';').filter(Boolean);
  if(rows.length===0&&parts.length>0&&parts.every(x=>HEADER.test(x)))return;
  if(parts.length===2){rows.push({ref:null,a:parts[0]!,b:parts[1]!,line});return;}
  if(parts.length===3){const ok=REF.test(parts[0]!);if(!ok)issues.push({line,kind:'ref_dropped'});rows.push({ref:ok?parts[0]!:null,a:parts[1]!,b:parts[2]!,line});return;}
  issues.push({line,kind:'unreadable'});
 });
 return {rows,issues};
}

export interface Resolved{readonly term:string;readonly status:string;readonly id:number|null;readonly name:string|null;readonly reading:string|null}
export interface CohortRow{readonly row:number;readonly ref:string|null;readonly a:Resolved;readonly b:Resolved;readonly cells:Readonly<Record<RegimenId,readonly (CellStatus|null)[]>>|null}
export interface CohortResult{readonly rule:string|null;readonly rows:readonly CohortRow[];readonly pending:number;readonly done:boolean}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=200)=>typeof v==='string'&&v.length>0?v.slice(0,max):null;
function resolved(v:unknown):Resolved{const o=isObj(v)?v:{};const id=typeof o.id==='number'&&Number.isSafeInteger(o.id)&&o.id>0?o.id:null;
 return Object.freeze({term:str(o.term,120)??'',status:str(o.status,30)??'not_found',id,name:id?str(o.name,120):null,reading:id?str(o.reading,300):null});}
function cells(v:unknown):CohortRow['cells']{
 if(!isObj(v))return null;const out:Record<string,(CellStatus|null)[]>={};
 for(const k of Object.keys(REGIMEN_SHORT)){const a=v[k];out[k]=Array.isArray(a)?[0,1,2].map(i=>STATUSES.includes(a[i] as CellStatus)?a[i] as CellStatus:null):[null,null,null];}
 return Object.freeze(out) as CohortRow['cells'];
}
export function decodeCohort(p:unknown):CohortResult{
 if(!isObj(p)||!Array.isArray(p.rows))throw new Error('The clinic analysis could not be verified.');
 const rows=p.rows.filter(isObj).map(r=>Object.freeze({row:typeof r.row==='number'?r.row:0,ref:typeof r.ref==='string'&&REF.test(r.ref)?r.ref:null,a:resolved(r.a),b:resolved(r.b),cells:cells(r.cells)}));
 return Object.freeze({rule:str(p.rule,60),rows:Object.freeze(rows),pending:typeof p.pending==='number'?p.pending:0,done:p.done===true});
}

export interface CohortSummary{
 readonly total:number;readonly answered:number;readonly unresolved:readonly CohortRow[];
 readonly counts:Readonly<Record<RegimenId,Readonly<Record<Role,Readonly<Record<CellStatus,number>>>>>>;
 /** Answered pairs with no medicine within the label in that jurisdiction. */
 readonly noneWithin:Readonly<Record<Role,readonly CohortRow[]>>;
}
export function summarize(rows:readonly CohortRow[]):CohortSummary{
 const ids=Object.keys(REGIMEN_SHORT) as RegimenId[];
 const counts={} as Record<RegimenId,Record<Role,Record<CellStatus,number>>>;
 for(const id of ids){counts[id]={eu:{eligible:0,not_eligible:0,check:0,undetermined:0},us:{eligible:0,not_eligible:0,check:0,undetermined:0},ch:{eligible:0,not_eligible:0,check:0,undetermined:0}};}
 const answered=rows.filter(r=>r.cells);
 for(const r of answered)for(const id of ids)ROLES.forEach((role,i)=>{const st=r.cells![id]?.[i];if(st)counts[id][role][st]++;});
 const none=(i:number)=>answered.filter(r=>ids.every(id=>r.cells![id]?.[i]!=='eligible')&&ids.some(id=>r.cells![id]?.[i]!=null));
 return Object.freeze({total:rows.length,answered:answered.length,unresolved:rows.filter(r=>!r.a.id||!r.b.id),counts,noneWithin:{eu:none(0),us:none(1),ch:none(2)}});
}

const CSV_HEAD={en:['Row','Code','Allele 1','Allele 2'],es:['Fila','Código','Alelo 1','Alelo 2']};
const ROLE_CODE={en:{eu:'EU',us:'US',ch:'CH'},es:{eu:'UE',us:'EEUU',ch:'CH'}};
const STATUS_CODE={en:{eligible:'within',not_eligible:'outside',check:'check',undetermined:'undetermined'},es:{eligible:'dentro',not_eligible:'fuera',check:'revisar',undetermined:'sin decidir'}};
const q=(v:string)=>/[",;\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;
export function cohortCsv(rows:readonly CohortRow[],rule:string|null,lang:'en'|'es'):string{
 const ids=Object.keys(REGIMEN_SHORT) as RegimenId[];
 const head=[...CSV_HEAD[lang],...ids.flatMap(id=>ROLES.map(r=>REGIMEN_SHORT[id]+' '+ROLE_CODE[lang][r]))];
 const body=rows.map(r=>[String(r.row),r.ref??'',r.a.name??r.a.term+(lang==='es'?' (no encontrada)':' (not found)'),r.b.name??r.b.term+(lang==='es'?' (no encontrada)':' (not found)'),
  ...ids.flatMap(id=>ROLES.map((_,i)=>{const st=r.cells?.[id]?.[i];return st?STATUS_CODE[lang][st]:'';}))]);
 const note=(lang==='es'?'# Respuesta NeumuacFQ, regla ':'# NeumuacFQ answer, rule ')+(rule??'')+'. '+(lang==='es'?'Investigación; no es una prescripción.':'Research; not a prescription.');
 return [note,head.map(q).join(','),...body.map(x=>x.map(q).join(','))].join('\n')+'\n';
}

export interface CohortClient{analyse(rows:readonly CohortInputRow[],onProgress?:(done:number,total:number)=>void,signal?:AbortSignal):Promise<CohortResult>}
export function createCohortClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):CohortClient{
 return {async analyse(rows,onProgress,signal){
  if(!rows.length||rows.length>COHORT_MAX)throw new Error('Send between 1 and '+COHORT_MAX+' pairs.');
  const body=JSON.stringify({p_rows:rows.map(r=>({ref:r.ref,a:r.a,b:r.b})),p_budget_ms:5000});
  // Each call answers what it can within its time budget; cached answers come back at once next time.
  for(let attempt=0;attempt<40;attempt++){
   const token=await session.getAccessToken();if(!token)throw new Error('Sign in with a research account to use the clinic view.');
   const r=await transport(new URL('/rest/v1/rpc/nfq_cohort_answer',config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:signal??null,
    headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body});
   const payload:unknown=await r.json().catch(()=>null);
   if(!r.ok)throw new Error(isObj(payload)&&payload.code==='42501'?'Sign in with a research account to use the clinic view.':'The clinic analysis could not be completed.');
   const res=decodeCohort(payload);
   onProgress?.(rows.length-res.pending,rows.length);
   if(res.done)return res;
  }
  throw new Error('The clinic analysis did not finish. Try a shorter list.');
 }};
}
import {readConfigFromEnvironment} from './liveVariants';
export function configuredCohortClient(session:Pick<AuthController,'getAccessToken'>|null|undefined):CohortClient|null{
 if(!session)return null;const cfg=readConfigFromEnvironment();if(!cfg)return null;
 try{return createCohortClient(cfg,session);}catch{return null;}
}

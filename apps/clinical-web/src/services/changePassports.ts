/**
 * Change passports (public.nfq_change_passports): one record per significant change in what the
 * platform answers. The platform drafts it; a reviewer or administrator approves or dismisses it
 * under their own account. Approval freezes the shared copy as an issued document with a
 * verification code; the shared copy and its PDF carry no case counts or study codes.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import {REGIMEN_SHORT,type RegimenId} from './genotypeAnswer';
import {dayText} from './sourceFreshness';
import {inline,nowIso,safeFilename,type Block,type ExportDocument,type Inline} from '../documents/model';

export const PASSPORT_SCHEMA='nfq-change-passport-1';
export type Significance='answer'|'safety'|'financing'|'evidence';
export type PassportStatus='draft'|'approved'|'dismissed';
export type ImpactRole='eu'|'us'|'sns';
export interface PassportSource{readonly key:string;readonly title:string;readonly issuer:string;readonly url:string;readonly revision:string|null;readonly issuedText:string;readonly issuedYear:number;readonly checkedOn:string}
export interface Impact{readonly regimenId:RegimenId;readonly role:ImpactRole;readonly before:string;readonly after:string}
export interface Concern{readonly label:string;readonly variants:string}
/** The copy shared with clinicians, as frozen at approval. */
export interface SharedPassport{
 readonly passportId:number;readonly effectiveOn:string;readonly significance:Significance;readonly headline:string;readonly summary:string;
 readonly before:string;readonly after:string;readonly concerns:readonly Concern[];readonly impact:readonly Impact[];readonly action:string;
 readonly ruleFrom:string|null;readonly ruleTo:string|null;readonly supersedes:{readonly passportId:number;readonly code:string|null;readonly headline:string}|null;
 readonly sources:readonly PassportSource[];
}
export interface Affected{readonly savedCases:number;readonly validationCases:number;readonly issuedDocuments:number}
/** The reviewer's view: the shared copy plus the decision and, for the administrator, what it touched. */
/** The first of the two approvals a passport needs; mine = given by the signed-in reviewer. */
export interface FirstApproval{readonly by:string|null;readonly at:string;readonly mine:boolean;readonly note:string|null}
export interface ChangePassport extends SharedPassport{
 readonly firstApproval:FirstApproval|null;
 readonly status:PassportStatus;readonly createdAt:string;readonly decidedAt:string|null;readonly decidedBy:string|null;readonly decisionNote:string|null;
 readonly documentCode:string|null;readonly affected:Affected|null;
}
export interface PassportList{readonly open:number;readonly passports:readonly ChangePassport[]}
export class ChangePassportError extends Error{constructor(readonly kind:'forbidden'|'unavailable'|'refused',message:string){super(message);this.name='ChangePassportError';}}

export const SIGNIFICANCE_TEXT:Readonly<Record<Significance,string>>={answer:'Changes the genotype answer',safety:'Safety or dosing text',financing:'Spanish financing',evidence:'New evidence'};
export const STATUS_TEXT:Readonly<Record<PassportStatus,string>>={draft:'Awaiting review',approved:'Approved · shareable',dismissed:'Dismissed'};
export const ROLE_TEXT:Readonly<Record<ImpactRole,string>>={eu:'EU (EMA)',us:'US (FDA)',sns:'Spain · SNS'};

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const s=(v:unknown,max=2000)=>typeof v==='string'&&v.length>0&&v.length<=max?v:null;
const bad=()=>new ChangePassportError('unavailable','The change passports could not be verified.');
const req=(v:unknown,max=2000)=>{const x=s(v,max);if(x===null)throw bad();return x;};
const int=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
const SIG:readonly Significance[]=['answer','safety','financing','evidence'];
const STATUSES:readonly PassportStatus[]=['draft','approved','dismissed'];

export function decodeShared(p:unknown):SharedPassport{
 if(!isObj(p)||!Array.isArray(p.impact)||!Array.isArray(p.concerns)||!Array.isArray(p.sources))throw bad();
 const id=int(p.passportId);if(id===null||!SIG.includes(p.significance as Significance))throw bad();
 const impact=p.impact.filter(isObj).filter(i=>typeof i.regimenId==='string'&&i.regimenId in REGIMEN_SHORT&&(i.role==='eu'||i.role==='us'||i.role==='sns'))
  .map(i=>Object.freeze({regimenId:i.regimenId as RegimenId,role:i.role as ImpactRole,before:req(i.before,300),after:req(i.after,300)}));
 const concerns=p.concerns.filter(isObj).map(c=>Object.freeze({label:req(c.label,200),variants:req(c.variants)}));
 const sources=p.sources.filter(isObj).map(x=>{const url=req(x.url,400);if(!url.startsWith('https://'))throw bad();
  return Object.freeze({key:req(x.key,60),title:req(x.title,200),issuer:req(x.issuer,120),url,revision:s(x.revision,80),issuedText:req(x.issuedText,120),
   issuedYear:int(x.issuedYear)??0,checkedOn:req(x.checkedOn,10)});});
 if(!impact.length||!concerns.length||!sources.length)throw bad();
 const sup=isObj(p.supersedes)&&int(p.supersedes.passportId)!==null?Object.freeze({passportId:int(p.supersedes.passportId)!,code:s(p.supersedes.code,14),headline:req(p.supersedes.headline,200)}):null;
 return Object.freeze({passportId:id,effectiveOn:req(p.effectiveOn,10),significance:p.significance as Significance,headline:req(p.headline,200),summary:req(p.summary),
  before:req(p.before),after:req(p.after),concerns:Object.freeze(concerns),impact:Object.freeze(impact),action:req(p.action),
  ruleFrom:s(p.ruleFrom,60),ruleTo:s(p.ruleTo,60),supersedes:sup,sources:Object.freeze(sources)});
}
export const isSharedPassport=(v:unknown)=>isObj(v)&&v.schema===PASSPORT_SCHEMA;

export function decodePassportList(p:unknown):PassportList{
 if(!isObj(p)||!Array.isArray(p.passports))throw bad();
 const passports=p.passports.filter(isObj).map(x=>{
  const st=x.status as PassportStatus;if(!STATUSES.includes(st))throw bad();
  const a=isObj(x.affected)?Object.freeze({savedCases:int(x.affected.savedCases)??0,validationCases:int(x.affected.validationCases)??0,issuedDocuments:int(x.affected.issuedDocuments)??0}):null;
  return Object.freeze({...decodeShared(x),status:st,createdAt:req(x.createdAt,40),decidedAt:s(x.decidedAt,40),decidedBy:s(x.decidedBy,200),
   decisionNote:s(x.decisionNote,1000),documentCode:s(x.documentCode,14),affected:a,
   firstApproval:isObj(x.firstApproval)?Object.freeze({by:s(x.firstApproval.by,200),at:req(x.firstApproval.at,40),mine:x.firstApproval.mine===true,note:s(x.firstApproval.note,1000)}):null});
 });
 return Object.freeze({open:int(p.open)??passports.filter(x=>x.status==='draft').length,passports:Object.freeze(passports)});
}

/** Admin only: what the change touched on this platform. Never in the shared copy. */
export function affectedLine(a:Affected):string{
 const parts=[[a.savedCases,'saved case'],[a.validationCases,'MDT validation case'],[a.issuedDocuments,'issued document']] as const;
 const hit=parts.filter(([k])=>k>0).map(([k,w])=>k+' '+w+(k===1?'':'s'));
 return hit.length?hit.join(', ')+' recorded before the change':'No saved case, MDT validation case or issued document recorded before the change';
}
export const sourceLine=(x:PassportSource)=>x.issuer+' · '+x.issuedText+(x.revision&&!x.issuedText.includes('(')&&!x.issuedText.includes(x.revision)?' ('+x.revision+')':'')+' · checked '+dayText(x.checkedOn);

/** The shared copy as a document for clinicians, in the same words as the page. */
export function changePassportDocument(p:SharedPassport):ExportDocument{
 const blocks:Block[]=[
  {type:'note',tone:'info',text:inline(p.summary)},
  {type:'heading',level:2,text:'What changed'},
  {type:'table',columns:[{label:'Before'},{label:'Now'}],rows:[[inline(p.before),inline(p.after)]]},
  {type:'heading',level:2,text:'Per medicine'},
  {type:'table',columns:[{label:'Medicine'},{label:'Where'},{label:'Before'},{label:'Now'}],
   rows:p.impact.map(i=>[inline(REGIMEN_SHORT[i.regimenId],{strong:true}),inline(ROLE_TEXT[i.role]),inline(i.before),inline(i.after)])},
  {type:'heading',level:2,text:'Who it concerns'},
  {type:'list',items:p.concerns.map(c=>[{text:c.label+': ',strong:true},{text:c.variants}] as Inline)},
  {type:'heading',level:2,text:'What to do'},
  {type:'paragraph',text:inline(p.action)},
  {type:'heading',level:2,text:'Sources'},
  {type:'list',items:p.sources.map(x=>[{text:x.title,href:x.url,strong:true},{text:' · '+sourceLine(x)}] as Inline)},
 ];
 if(p.supersedes)blocks.push({type:'paragraph',tone:'muted',text:inline('This passport follows passport '+p.supersedes.passportId+(p.supersedes.code?' ('+p.supersedes.code+')':'')+': '+p.supersedes.headline)});
 return {kind:'Change passport',title:p.headline,subtitle:SIGNIFICANCE_TEXT[p.significance]+' · effective '+dayText(p.effectiveOn),generatedAt:nowIso(),
  meta:[{label:'Passport',value:inline('No. '+p.passportId)},{label:'Effective',value:inline(dayText(p.effectiveOn))},
   ...(p.ruleFrom||p.ruleTo?[{label:'Rule',value:inline((p.ruleFrom??'—')+' → '+(p.ruleTo??'—'))}]:[])],
  blocks,filename:safeFilename('neumuacFQ-change-passport-'+p.passportId+'-'+p.effectiveOn),orientation:'portrait',
  footnote:'Change passport from neumuacFQ, approved by a reviewer. It reports a change in the platform\'s answer and its official sources; the clinical decision stays with the treating team.'};
}

async function call(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,fn:string,body:unknown,transport:typeof fetch):Promise<unknown>{
 const token=await session.getAccessToken();
 if(!token)throw new ChangePassportError('forbidden','Sign in as a reviewer or administrator.');
 let r:Response;
 try{r=await transport(new URL('/rest/v1/rpc/'+fn,config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});}
 catch{throw new ChangePassportError('unavailable','The change passports could not be reached.');}
 const payload:unknown=await r.json().catch(()=>null);
 if(!r.ok){
  if(isObj(payload)&&payload.code==='42501')throw new ChangePassportError('forbidden','Change passports are for reviewers and administrators.');
  if(isObj(payload)&&typeof payload.message==='string'&&['22023','55000','P0002'].includes(String(payload.code)))throw new ChangePassportError('refused',payload.message.slice(0,200));
  throw new ChangePassportError('unavailable','The change passports are unavailable.');
 }
 return payload;
}
export async function fetchChangePassports(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):Promise<PassportList>{
 return decodePassportList(await call(config,session,'nfq_change_passports',{},transport));
}
export async function decideChangePassport(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,id:number,decision:'approved'|'dismissed',note:string,transport:typeof fetch=fetch):Promise<{status:PassportStatus;documentCode:string|null;firstSignoff:boolean}>{
 if(decision==='dismissed'&&!note.trim())throw new ChangePassportError('refused','Say why the passport is dismissed.');
 const p=await call(config,session,'nfq_change_passport_decide',{p_id:id,p_decision:decision,p_note:note.trim()||null},transport);
 if(isObj(p)&&decision==='approved'&&p.status==='draft'&&p.signoff==='first')return {status:'draft',documentCode:null,firstSignoff:true};
 if(!isObj(p)||p.status!==decision)throw bad();
 return {status:decision,documentCode:s(p.documentCode,14),firstSignoff:false};
}
/** The before-and-after check: the reference genotypes and the last runs. */
export interface ReferenceRun{readonly id:number;readonly startedAt:string;readonly finishedAt:string|null;readonly reason:'nightly'|'request'|'baseline';
 readonly total:number;readonly checked:number;readonly added:number;readonly changed:number;readonly passportId:number|null;readonly rule:string|null}
export interface ReferenceCheck{readonly genotypes:number;readonly runs:readonly ReferenceRun[]}
export function decodeReferenceCheck(p:unknown):ReferenceCheck{
 if(!isObj(p)||!Array.isArray(p.runs))throw bad();
 const runs=p.runs.filter(isObj).filter(r=>int(r.id)!==null&&(r.reason==='nightly'||r.reason==='request'||r.reason==='baseline')).map(r=>Object.freeze({
  id:int(r.id)!,startedAt:req(r.startedAt,40),finishedAt:s(r.finishedAt,40),reason:r.reason as ReferenceRun['reason'],
  total:int(r.total)??0,checked:int(r.checked)??0,added:int(r.added)??0,changed:int(r.changed)??0,passportId:int(r.passportId),rule:s(r.rule,60)}));
 return Object.freeze({genotypes:int(p.genotypes)??0,runs:Object.freeze(runs)});
}
/** One line for a run, in plain words. */
export function runLine(r:ReferenceRun):string{
 const what=r.reason==='baseline'?'Reference recorded':r.reason==='nightly'?'Nightly check':'Check on request';
 if(!r.finishedAt)return what+': '+r.checked+' of '+r.total+' genotypes so far.';
 if(r.reason==='baseline')return what+': '+r.checked+' genotypes under '+(r.rule??'the rules in force')+'.';
 return what+': '+r.checked+' genotypes, '+(r.changed?r.changed+' with a different answer'+(r.passportId?' (passport '+r.passportId+')':''):'no answer changed')+(r.added?', '+r.added+' new':'')+'.';
}
export async function fetchReferenceCheck(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):Promise<ReferenceCheck>{
 return decodeReferenceCheck(await call(config,session,'nfq_reference_check',{},transport));
}
export async function requestReferenceCheck(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):Promise<number>{
 const p=await call(config,session,'nfq_reference_check_request',{},transport);
 const id=isObj(p)?int(p.run):null;if(id===null)throw bad();return id;
}
export function configuredChangePassports(session:Pick<AuthController,'getAccessToken'>|null|undefined){
 if(!session)return null;const c=readConfigFromEnvironment();
 return c?{list:()=>fetchChangePassports(c,session),decide:(id:number,d:'approved'|'dismissed',note:string)=>decideChangePassport(c,session,id,d,note),
  check:()=>fetchReferenceCheck(c,session),runCheck:()=>requestReferenceCheck(c,session)}:null;
}

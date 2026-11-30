/**
 * Literature watch (nfq_audit.literature_hits). Every month the source bot reads all new PubMed
 * records about cystic fibrosis/CFTR and matches them to catalogue variant names. A hit is a
 * draft: a contributor adopts it as a pending reference (verified against the abstract and graded
 * by evidence-design-v1) and a reviewer decides as for any other reference. Nothing is added
 * to the evidence automatically.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';

export type HitStatus='open'|'background'|'adopted'|'dismissed';
export const HIT_STATUSES:readonly HitStatus[]=['open','background','adopted','dismissed'];
export const STATUS_LABEL:Readonly<Record<HitStatus,string>>=Object.freeze({
 open:'To review',background:'Background mentions',adopted:'Adopted',dismissed:'Dismissed'});
export const STATUS_NOTE:Readonly<Record<HitStatus,string>>=Object.freeze({
 open:'New papers naming a catalogue variant. Title mentions come first.',
 background:'Variants named only in the abstract of more than 8 new papers in one run (usually study populations, e.g. F508del). Kept as a count; adopt any that matter.',
 adopted:'Turned into pending references. A reviewer accepts or rejects them in the evidence review queue.',
 dismissed:'Not relevant, with the reason recorded.'});
export const GRADE_LABEL:Readonly<Record<string,string>>=Object.freeze({
 high:'High',moderate:'Moderate',low:'Low',very_low:'Very low',not_graded:'Not graded',ungraded:'Design not established'});
export const DESIGN_LABEL:Readonly<Record<string,string>>=Object.freeze({
 randomized_trial:'Randomised trial',systematic_review:'Systematic review',clinical_trial:'Clinical trial',observational:'Observational',
 case_report:'Case report',laboratory:'Laboratory study',narrative_review:'Narrative review',expert_opinion:'Expert opinion',
 database_record:'Database record',search_link:'Search link',unclassified:'Design not established'});

export interface LiteratureHit{
 readonly id:number;readonly variantId:number;readonly legacyName:string;readonly proteinName:string|null;
 readonly pmid:string;readonly url:string;readonly matchedName:string;readonly inTitle:boolean;readonly status:HitStatus;
 readonly createdAt:string;readonly title:string|null;readonly journal:string|null;readonly year:number|null;
 readonly abstractExcerpt:string|null;readonly design:string;readonly grade:string;readonly gradeBasis:string;
 readonly decisionNote:string|null;readonly linkId:number|null;
}
export interface HitPage{readonly total:number;readonly counts:Readonly<Partial<Record<HitStatus,number>>>;readonly items:readonly LiteratureHit[]}
export interface WatchRun{
 readonly id:number;readonly from:string;readonly to:string;readonly status:'running'|'completed'|'failed';
 readonly finishedAt:string|null;readonly papersFound:number|null;readonly papersRead:number;readonly hits:number;
 readonly drafts:number;readonly background:number;readonly error:string|null;readonly searchUrl:string;
}
export class LiteratureError extends Error{constructor(readonly kind:'forbidden'|'invalid'|'not-open'|'busy'|'unavailable',message:string){super(message);this.name='LiteratureError';}}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=2000)=>typeof v==='string'&&v.length<=max?v:null;
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
const PUBMED=/^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/[1-9][0-9]{0,11}\/$/;

export function decodeHit(d:unknown):LiteratureHit|null{
 if(!isObj(d))return null;
 const id=num(d.id),variantId=num(d.variantId),legacyName=str(d.legacyName,200),pmid=str(d.pmid,12),url=str(d.url,80),matchedName=str(d.matchedName,200);
 if(id===null||variantId===null||!legacyName||!pmid||!/^[1-9][0-9]{0,11}$/.test(pmid)||!url||!PUBMED.test(url)||!matchedName)return null;
 if(!HIT_STATUSES.includes(d.status as HitStatus)||typeof d.inTitle!=='boolean')return null;
 const g=isObj(d.grade)?d.grade:{};
 return Object.freeze({id,variantId,legacyName,proteinName:str(d.proteinName,200),pmid,url,matchedName,inTitle:d.inTitle,
  status:d.status as HitStatus,createdAt:str(d.createdAt,40)??'',title:str(d.title,1000),journal:str(d.journal,300),year:num(d.year),
  abstractExcerpt:str(d.abstractExcerpt,700),design:str(g.design,40)??'unclassified',grade:str(g.grade,20)??'ungraded',
  gradeBasis:str(g.basis,40)??'none',decisionNote:str(d.decisionNote,600),linkId:num(d.linkId)});
}
export function decodeHitPage(p:unknown):HitPage{
 if(!isObj(p)||!Array.isArray(p.items)||num(p.total)===null)throw new LiteratureError('unavailable','Literature hits could not be verified.');
 const counts:Partial<Record<HitStatus,number>>={};
 if(isObj(p.counts))for(const k of HIT_STATUSES){const v=num(p.counts[k]);if(v!==null)counts[k]=v;}
 return Object.freeze({total:p.total as number,counts:Object.freeze(counts),items:Object.freeze(p.items.map(decodeHit).filter((h):h is LiteratureHit=>h!==null))});
}
export function decodeRuns(p:unknown):readonly WatchRun[]{
 if(!Array.isArray(p))throw new LiteratureError('unavailable','Literature runs could not be verified.');
 return Object.freeze(p.filter(isObj).flatMap(r=>{
  const id=num(r.id),from=str(r.from,10),to=str(r.to,10),url=str(r.searchUrl,1200);
  if(id===null||!from||!to||!['running','completed','failed'].includes(String(r.status))||!url||!url.startsWith('https://pubmed.ncbi.nlm.nih.gov/?term='))return [];
  return [Object.freeze({id,from,to,status:r.status as WatchRun['status'],finishedAt:str(r.finishedAt,40),papersFound:num(r.papersFound),
   papersRead:num(r.papersRead)??0,hits:num(r.hits)??0,drafts:num(r.drafts)??0,background:num(r.background)??0,error:str(r.error,600),searchUrl:url})];
 }));
}

export interface LiteratureClient{
 list(status:HitStatus|null,variantId:number|null,limit:number,offset:number):Promise<HitPage>;
 runs():Promise<readonly WatchRun[]>;
 adopt(id:number):Promise<number>;
 dismiss(id:number,note:string):Promise<void>;
 requestRun():Promise<void>;
}
export function createLiteratureClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):LiteratureClient{
 async function call(fn:string,body:Record<string,unknown>,read=false){
  const token=await session.getAccessToken();if(!token)throw new LiteratureError('forbidden','Sign in with a research account.');
  const url=new URL('/rest/v1/rpc/'+fn,config.endpoint);
  if(read)for(const [k,v] of Object.entries(body))if(v!==null&&v!==undefined)url.searchParams.set(k,String(v));
  let r:Response;
  try{r=await transport(url.toString(),{method:read?'GET':'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,Accept:'application/json',...(read?{}:{'Content-Type':'application/json'})},
   ...(read?{}:{body:JSON.stringify(body)})});}
  catch{throw new LiteratureError('unavailable','The literature service could not be reached.');}
  const payload:unknown=await r.json().catch(()=>null);
  if(!r.ok){const code=isObj(payload)?payload.code:null;
   if(code==='42501')throw new LiteratureError('forbidden','Your research role does not allow this.');
   if(code==='P0002')throw new LiteratureError('not-open','This paper was already handled.');
   if(code==='22023')throw new LiteratureError('invalid','Give a reason of 5 to 600 characters.');
   if(code==='55P03')throw new LiteratureError('busy','A literature run is already in progress.');
   throw new LiteratureError('unavailable','The literature service did not answer.');}
  return payload;
 }
 return {
  async list(status,variantId,limit,offset){return decodeHitPage(await call('nfq_literature_hits_list',{p_status:status??'any',p_variant_id:variantId,p_limit:limit,p_offset:offset},true));},
  async runs(){return decodeRuns(await call('nfq_literature_watch_runs',{},true));},
  async adopt(id){const p=await call('nfq_literature_hit_adopt',{p_id:id});const l=isObj(p)?p.linkId:null;
   if(typeof l!=='number')throw new LiteratureError('unavailable','The reference was not confirmed.');return l;},
  async dismiss(id,note){await call('nfq_literature_hit_dismiss',{p_id:id,p_note:note});},
  async requestRun(){await call('nfq_literature_watch_request',{});}
 };
}
export function configuredLiteratureClient(session:Pick<AuthController,'getAccessToken'>|null|undefined):LiteratureClient|null{
 if(!session)return null;const c=readConfigFromEnvironment();return c?createLiteratureClient(c,session):null;
}

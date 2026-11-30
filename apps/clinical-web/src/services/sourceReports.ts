/**
 * Source divergence reports (nfq_audit.source_reports), produced by the background refresh.
 * Members list and read them; administrators request a new background run.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import {decodeVariantSources,type VariantSources} from './variantSources';

export type ReportSection='catalogue_only'|'sources_disagree'|'source_changes'|'catalogue_missing'|'official_uncertain';
export const REPORT_SECTIONS:readonly ReportSection[]=['catalogue_only','sources_disagree','source_changes','catalogue_missing','official_uncertain'];
export interface ReportPaper{readonly pmid:string;readonly title:string;readonly journal:string|null;readonly year:number|null;readonly url:string;readonly pubTypes:readonly string[];readonly review?:string|null}
export interface ReportChange{readonly source:'cftr2'|'clinvar';readonly kind:string;readonly from:string|null;readonly to:string|null;readonly toSnapshot:string}
export interface ReportItem{
 readonly variantId:number;readonly legacyName:string;readonly proteinName:string|null;readonly cdnaName:string|null;readonly addedAt:string|null;
 readonly sources:VariantSources;readonly links:{readonly cftr2:string|null;readonly clinvar:string|null};
 readonly catalogPapers:readonly ReportPaper[];readonly pendingChanges:readonly ReportChange[];
}
export interface ReportSummary{readonly id:number;readonly generatedAt:string;readonly trigger:'scheduled'|'manual';readonly cftr2Release:string|null;
 readonly clinvarSnapshot:string|null;readonly literatureAt:string|null;readonly variants:number;readonly sections:Readonly<Record<ReportSection,number>>}
export interface SourceReport extends ReportSummary{
 readonly items:Readonly<Record<ReportSection,readonly ReportItem[]>>;
 readonly literature:Readonly<Record<string,{readonly total:number;readonly searchUrl:string|null;readonly papers:readonly ReportPaper[]}>>;
}
export class SourceReportError extends Error{constructor(readonly kind:'forbidden'|'not-found'|'busy'|'unavailable',message:string){super(message);this.name='SourceReportError';}}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=600)=>typeof v==='string'&&v.trim()&&v.length<=max?v.trim():null;
const date=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(0,10):null;
const https=(v:unknown)=>{const s=str(v,2000);if(!s)return null;try{const u=new URL(s);return u.protocol==='https:'?u.toString():null;}catch{return null;}};
const bad=()=>new SourceReportError('unavailable','The report could not be verified.');

function paper(p:unknown):ReportPaper|null{
 if(!isObj(p))return null;const pmid=str(p.pmid,12);const url=https(p.url);
 if(!pmid||!/^\d{1,12}$/.test(pmid)||!url||!url.startsWith('https://pubmed.ncbi.nlm.nih.gov/'))return null;
 const year=typeof p.year==='number'&&Number.isInteger(p.year)?p.year:null;
 return Object.freeze({pmid,title:str(p.title)??'Untitled',journal:str(p.journal,300),year,url,
  pubTypes:Object.freeze(Array.isArray(p.pubTypes)?p.pubTypes.filter((t):t is string=>typeof t==='string'&&t.length<=160).slice(0,12):[]),
  review:str(p.review,20)});
}
function summary(x:Record<string,unknown>):ReportSummary{
 const id=x.id,s=isObj(x.summary)?x.summary:{};const secs=isObj(s.sections)?s.sections:{};
 if(typeof id!=='number'||!Number.isSafeInteger(id)||typeof x.generatedAt!=='string')throw bad();
 const sections=Object.fromEntries(REPORT_SECTIONS.map(k=>[k,typeof secs[k]==='number'?secs[k] as number:0])) as Record<ReportSection,number>;
 return {id,generatedAt:x.generatedAt,trigger:x.trigger==='manual'?'manual':'scheduled',cftr2Release:date(x.cftr2Release),
  clinvarSnapshot:date(x.clinvarSnapshot),literatureAt:str(x.literatureAt,40),variants:typeof s.variants==='number'?s.variants:0,sections:Object.freeze(sections)};
}
export function decodeReportList(p:unknown):readonly ReportSummary[]{
 if(!Array.isArray(p)||p.length>120)throw bad();
 return Object.freeze(p.filter(isObj).map(x=>Object.freeze(summary(x))));
}
export function decodeReport(p:unknown):SourceReport{
 if(!isObj(p)||!isObj(p.sections))throw bad();
 const base=summary(p);const sec=p.sections;
 const items=Object.fromEntries(REPORT_SECTIONS.map(k=>{
  const list=Array.isArray(sec[k])?sec[k] as unknown[]:[];
  return [k,Object.freeze(list.slice(0,3000).filter(isObj).flatMap(it=>{
   const vid=it.variantId;if(typeof vid!=='number'||!Number.isSafeInteger(vid))return [];
   let sources:VariantSources;try{sources=decodeVariantSources(it.sources);}catch{return [];}
   const links=isObj(it.links)?it.links:{};
   const changes=Array.isArray(it.pendingChanges)?it.pendingChanges.filter(isObj).flatMap(c=>{
    const src=c.source==='cftr2'||c.source==='clinvar'?c.source:null;const to=date(c.toSnapshot);
    return src&&to?[Object.freeze({source:src,kind:String(c.kind??''),from:str(c.from),to:str(c.to),toSnapshot:to})]:[];
   }):[];
   return [Object.freeze({variantId:vid,legacyName:str(it.legacyName,200)??'Unnamed variant',proteinName:str(it.proteinName,200),cdnaName:str(it.cdnaName,200),
    addedAt:date(it.addedAt),sources,links:Object.freeze({cftr2:https(links.cftr2),clinvar:https(links.clinvar)}),
    catalogPapers:Object.freeze((Array.isArray(it.papers)?it.papers:[]).map(paper).filter((x):x is ReportPaper=>!!x)),
    pendingChanges:Object.freeze(changes)})];
  }))];
 })) as Record<ReportSection,readonly ReportItem[]>;
 const lit:Record<string,{total:number;searchUrl:string|null;papers:readonly ReportPaper[]}>={};
 if(isObj(p.literature))for(const [k,v] of Object.entries(p.literature)){
  if(!/^\d{1,12}$/.test(k)||!isObj(v))continue;
  lit[k]=Object.freeze({total:typeof v.total==='number'?v.total:0,searchUrl:https(v.searchUrl),
   papers:Object.freeze((Array.isArray(v.papers)?v.papers:[]).map(paper).filter((x):x is ReportPaper=>!!x))});
 }
 return Object.freeze({...base,items:Object.freeze(items),literature:Object.freeze(lit)});
}

export interface SourceReportClient{
 list():Promise<readonly ReportSummary[]>;get(id:number):Promise<SourceReport>;requestRun(mode:'report'|'full'):Promise<void>;
}
export function createSourceReportClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):SourceReportClient{
 async function call(fn:string,body:Record<string,unknown>){
  const token=await session.getAccessToken();
  if(!token)throw new SourceReportError('forbidden','Sign in with a research account.');
  let r:Response;
  try{r=await transport(new URL('/rest/v1/rpc/'+fn,config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});}
  catch{throw new SourceReportError('unavailable','The report service could not be reached.');}
  const payload:unknown=await r.json().catch(()=>null);
  if(!r.ok){const code=isObj(payload)?payload.code:null;
   if(code==='42501')throw new SourceReportError('forbidden','Your research role does not allow this action.');
   if(code==='P0002')throw new SourceReportError('not-found','This report does not exist.');
   if(code==='55P03')throw new SourceReportError('busy','A run was requested in the last five minutes.');
   throw new SourceReportError('unavailable','The report service did not answer.');}
  return payload;
 }
 return {
  async list(){return decodeReportList(await call('nfq_source_reports_list',{p_limit:24}));},
  async get(id){if(!Number.isSafeInteger(id)||id<=0)throw new SourceReportError('not-found','This report does not exist.');return decodeReport(await call('nfq_source_report_get',{p_id:id}));},
  async requestRun(mode){await call('nfq_source_refresh_request',{p_mode:mode});}
 };
}
export function configuredSourceReportClient(session:Pick<AuthController,'getAccessToken'>|null|undefined):SourceReportClient|null{
 if(!session)return null;const c=readConfigFromEnvironment();if(!c)return null;
 try{return createSourceReportClient(c,session);}catch{return null;}
}
export const SECTION_TITLE:Readonly<Record<ReportSection,string>>=Object.freeze({
 catalogue_only:'Only the catalogue interprets these variants',
 sources_disagree:'Sources disagree',
 source_changes:'Official sources changed',
 catalogue_missing:'Official sources interpret; the catalogue does not',
 official_uncertain:'Catalogue is definite; official sources are uncertain'
});
export const SECTION_NOTE:Readonly<Record<ReportSection,string>>=Object.freeze({
 catalogue_only:'Neither CFTR2 (any release since 2016) nor ClinVar classifies these variants. Each needs a source or a review decision.',
 sources_disagree:'One witness says disease-causing, another benign.',
 source_changes:'CFTR2 releases or ClinVar refreshes changed these variants since they were last reviewed.',
 catalogue_missing:'An official classification exists that the catalogue could adopt after review.',
 official_uncertain:'The catalogue states a firm classification; CFTR2 and ClinVar report uncertain or conflicting significance.'
});

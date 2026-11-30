/**
 * Clinical trials that name a variant, retrieved live from ClinicalTrials.gov (API v2,
 * public, CORS-enabled). Open trials first, then the rest. Nothing is stored.
 */
import {reportNames,type SourceCheckInput} from './liveSourceCheck';

const BASE='https://clinicaltrials.gov/api/v2/studies';
export const OPEN_STATUSES=['RECRUITING','NOT_YET_RECRUITING','ENROLLING_BY_INVITATION','ACTIVE_NOT_RECRUITING'] as const;
const FIELDS='NCTId,BriefTitle,OverallStatus,Phase,LeadSponsorName,StartDate,EnrollmentCount,InterventionName';
export interface Trial{
 readonly nctId:string;readonly title:string;readonly status:string;readonly phases:readonly string[];readonly sponsor:string|null;
 readonly start:string|null;readonly enrollment:number|null;readonly interventions:readonly string[];readonly url:string;readonly open:boolean;
}
export interface TrialSearch{readonly total:number;readonly openTotal:number;readonly trials:readonly Trial[];readonly searchUrl:string;readonly term:string}
export class TrialSearchError extends Error{constructor(message:string){super(message);this.name='TrialSearchError';}}

/** Essie expression: any of the variant's reported names, as phrases. */
export function trialTerm(names:readonly string[]):string{
 return names.map(n=>'"'+n.replace(/"/g,'')+'"').join(' OR ');
}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const get=(o:unknown,...path:string[]):unknown=>path.reduce<unknown>((a,k)=>isObj(a)?a[k]:undefined,o);
export function decodeTrials(payload:unknown):{total:number;trials:Trial[]}{
 if(!isObj(payload)||!Array.isArray(payload.studies))throw new TrialSearchError('ClinicalTrials.gov returned an unexpected response.');
 const trials=payload.studies.flatMap(s=>{
  const p=get(s,'protocolSection');
  const nctId=get(p,'identificationModule','nctId');const title=get(p,'identificationModule','briefTitle');
  if(typeof nctId!=='string'||!/^NCT\d{8}$/.test(nctId)||typeof title!=='string')return [];
  const status=String(get(p,'statusModule','overallStatus')??'UNKNOWN');
  const phases=get(p,'designModule','phases');
  const interventions=get(p,'armsInterventionsModule','interventions');
  const enrollment=get(p,'designModule','enrollmentInfo','count');
  const sponsor=get(p,'sponsorCollaboratorsModule','leadSponsor','name');
  const start=get(p,'statusModule','startDateStruct','date');
  return [Object.freeze({nctId,title:title.replace(/^[:\s]+/,'').slice(0,400),status,
   phases:Object.freeze(Array.isArray(phases)?phases.filter((x):x is string=>typeof x==='string'&&x!=='NA'):[]),
   sponsor:typeof sponsor==='string'?sponsor.slice(0,200):null,start:typeof start==='string'?start:null,
   enrollment:typeof enrollment==='number'?enrollment:null,
   interventions:Object.freeze(Array.isArray(interventions)?[...new Set(interventions.map(i=>get(i,'name')).filter((x):x is string=>typeof x==='string'))].slice(0,4):[]),
   url:'https://clinicaltrials.gov/study/'+nctId,open:(OPEN_STATUSES as readonly string[]).includes(status)})];
 });
 return {total:typeof payload.totalCount==='number'?payload.totalCount:trials.length,trials};
}
export const STATUS_LABEL:Readonly<Record<string,string>>=Object.freeze({RECRUITING:'Recruiting',NOT_YET_RECRUITING:'Not yet recruiting',
 ENROLLING_BY_INVITATION:'Enrolling by invitation',ACTIVE_NOT_RECRUITING:'Active, not recruiting',COMPLETED:'Completed',TERMINATED:'Terminated',
 WITHDRAWN:'Withdrawn',SUSPENDED:'Suspended',UNKNOWN:'Status unknown'});
export const phaseLabel=(p:readonly string[])=>p.map(x=>x.replace('EARLY_PHASE1','Early phase 1').replace(/^PHASE(\d)$/,'Phase $1')).join('/');

export async function searchTrials(input:SourceCheckInput,opts:{signal?:AbortSignal;transport?:typeof fetch;limit?:number}={}):Promise<TrialSearch>{
 const names=reportNames(input);
 if(!names.length)throw new TrialSearchError('This variant has no reportable name to search for.');
 const transport=opts.transport??fetch;const term=trialTerm(names);const limit=opts.limit??6;
 const url=(open:boolean)=>{const u=new URL(BASE);u.searchParams.set('query.cond','cystic fibrosis');u.searchParams.set('query.term',term);
  if(open)u.searchParams.set('filter.overallStatus',OPEN_STATUSES.join(','));
  u.searchParams.set('pageSize',String(limit));u.searchParams.set('countTotal','true');u.searchParams.set('fields',FIELDS);u.searchParams.set('format','json');return u.toString();};
 const load=async(open:boolean)=>{
  let r:Response;
  try{r=await transport(url(open),{method:'GET',credentials:'omit',cache:'no-store',redirect:'follow',signal:opts.signal??null,headers:{Accept:'application/json'}});}
  catch(e){if(opts.signal?.aborted)throw e;throw new TrialSearchError('ClinicalTrials.gov could not be reached.');}
  if(!r.ok)throw new TrialSearchError('ClinicalTrials.gov did not answer ('+r.status+').');
  return decodeTrials(await r.json());
 };
 const [open,all]=await Promise.all([load(true),load(false)]);
 const seen=new Set(open.trials.map(t=>t.nctId));
 const rest=all.trials.filter(t=>!seen.has(t.nctId)).sort((a,b)=>(b.start??'').localeCompare(a.start??''));
 const site=new URL('https://clinicaltrials.gov/search');site.searchParams.set('cond','cystic fibrosis');site.searchParams.set('term',term);
 return Object.freeze({total:all.total,openTotal:open.total,trials:Object.freeze([...open.trials,...rest].slice(0,limit)),searchUrl:site.toString(),term});
}

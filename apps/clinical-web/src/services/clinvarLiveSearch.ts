/**
 * Live ClinVar lookup for names our snapshots do not know (advanced search fallback).
 * Only text that looks like variant notation is ever sent to NCBI, never free text
 * that could be a person's name. Nothing is stored.
 */
import {starsFor,TOOL} from './liveSourceCheck';
import {notationOnly} from './usage';

const EUTILS='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
export interface LiveClinVarRecord{readonly variationId:number;readonly accession:string;readonly title:string;readonly classification:string|null;readonly stars:number;readonly url:string}
export interface LiveClinVarResult{readonly term:string;readonly sent:boolean;readonly total:number;readonly records:readonly LiveClinVarRecord[];readonly searchUrl:string|null}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const wait=(ms:number,signal?:AbortSignal)=>new Promise<void>((res,rej)=>{const t=setTimeout(res,ms);signal?.addEventListener('abort',()=>{clearTimeout(t);rej(new DOMException('Aborted','AbortError'));},{once:true});});

export function clinvarTerm(name:string):string{return 'CFTR[gene] AND "'+name.replace(/"/g,'')+'"';}
export function decodeLiveClinVar(payload:unknown):LiveClinVarRecord[]{
 const result=isObj(payload)&&isObj(payload.result)?payload.result:null;
 const uids=result&&Array.isArray(result.uids)?result.uids.filter((u):u is string=>typeof u==='string'&&/^\d{1,10}$/.test(u)):[];
 return uids.map(u=>result![u]).filter(isObj).filter(d=>/^NM_000492/.test(String(d.title??''))).flatMap(d=>{
  const id=Number(d.uid);if(!Number.isSafeInteger(id)||id<=0)return [];
  const g=isObj(d.germline_classification)?d.germline_classification:{};
  const review=typeof g.review_status==='string'?g.review_status:null;
  return [Object.freeze({variationId:id,accession:typeof d.accession==='string'?d.accession:'VCV'+String(id).padStart(9,'0'),
   title:String(d.title).slice(0,300),classification:typeof g.description==='string'?g.description.slice(0,120):null,stars:starsFor(review),
   url:'https://www.ncbi.nlm.nih.gov/clinvar/variation/'+id+'/'})];
 });
}
/** Sequential, spaced requests (NCBI allows 3/s without a key). */
export async function lookupClinVarLive(names:readonly string[],opts:{signal?:AbortSignal;transport?:typeof fetch;spacingMs?:number;max?:number}={}):Promise<readonly LiveClinVarResult[]>{
 const transport=opts.transport??fetch,spacing=opts.spacingMs??380;const out:LiveClinVarResult[]=[];
 const get=async(path:string,params:Record<string,string>)=>{
  const u=new URL(path,EUTILS);u.search=new URLSearchParams({...params,retmode:'json',tool:TOOL}).toString();
  const r=await transport(u.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:opts.signal??null});
  if(!r.ok)throw new Error('NCBI did not answer');return r.json() as Promise<unknown>;
 };
 let first=true;
 for(const raw of names.slice(0,opts.max??3)){
  const name=notationOnly(raw);
  if(!name){out.push({term:raw,sent:false,total:0,records:[],searchUrl:null});continue;}
  if(!first)await wait(spacing,opts.signal);first=false;
  const s=await get('esearch.fcgi',{db:'clinvar',term:clinvarTerm(name),retmax:'5'});
  const r=isObj(s)&&isObj(s.esearchresult)?s.esearchresult:{};
  const ids=Array.isArray(r.idlist)?r.idlist.filter((x):x is string=>typeof x==='string').slice(0,5):[];
  const total=Number(r.count??0)||0;
  let records:LiveClinVarRecord[]=[];
  if(ids.length){await wait(spacing,opts.signal);records=decodeLiveClinVar(await get('esummary.fcgi',{db:'clinvar',id:ids.join(',')}));}
  out.push({term:raw,sent:true,total,records,searchUrl:'https://www.ncbi.nlm.nih.gov/clinvar/?term='+encodeURIComponent(clinvarTerm(name))});
 }
 return out;
}

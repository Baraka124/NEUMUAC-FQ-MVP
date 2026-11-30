/**
 * Side-by-side source witnesses for a variant (public.nfq_variant_sources).
 * The catalogue is one witness next to CFTR2 and ClinVar, none is master. Status:
 * all_agree | catalogue_only | sources_disagree | official_uncertain | official_only | no_interpretation.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';

export type SourceStatus='all_agree'|'catalogue_only'|'sources_disagree'|'official_uncertain'|'official_only'|'no_interpretation';
export type Tone='causing'|'benign'|'varying'|'uncertain'|null;
export interface SourceChange{readonly source:'cftr2'|'clinvar';readonly kind:'added'|'removed'|'reclassified'|'review_changed';
 readonly from:string|null;readonly to:string|null;readonly fromSnapshot:string|null;readonly toSnapshot:string;readonly reviewed:boolean}
export interface VariantSources{
 readonly variantId:number;readonly status:SourceStatus;
 readonly catalogue:{readonly value:string|null;readonly tone:Tone;readonly origin:'matches_cftr2'|'submitted'|'none'};
 readonly cftr2:{readonly listed:boolean;readonly value:string|null;readonly tone:Tone;readonly release:string|null;
  readonly previousValue:string|null;readonly previousRelease:string|null;readonly newInRelease:boolean;readonly alleles:number|null};
 readonly clinvar:{readonly listed:boolean;readonly value:string|null;readonly tone:Tone;readonly stars:number|null;
  readonly reviewStatus:string|null;readonly lastEvaluated:string|null;readonly accession:string|null;readonly variationId:number|null};
 readonly changes:readonly SourceChange[];
}
export class VariantSourcesError extends Error{constructor(message:string){super(message);this.name='VariantSourcesError';}}

const STATUSES:readonly SourceStatus[]=['all_agree','catalogue_only','sources_disagree','official_uncertain','official_only','no_interpretation'];
const TONES=['causing','benign','varying','uncertain'];
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=200)=>typeof v==='string'&&v.trim()&&v.length<=max?v.trim():null;
const date=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(0,10):null;
const tone=(v:unknown):Tone=>typeof v==='string'&&TONES.includes(v)?v as Tone:null;
const int=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max?v:null;
const bad=()=>new VariantSourcesError('Source comparison response could not be verified.');

export function decodeVariantSources(p:unknown):VariantSources{
 if(!isObj(p)||!STATUSES.includes(p.status as SourceStatus)||!isObj(p.catalogue)||!isObj(p.cftr2)||!isObj(p.clinvar))throw bad();
 const id=int(p.variantId,1,Number.MAX_SAFE_INTEGER);if(!id)throw bad();
 const c=p.catalogue,c2=p.cftr2,cv=p.clinvar;
 const origin=c.origin==='matches_cftr2'||c.origin==='submitted'||c.origin==='none'?c.origin:null;if(!origin)throw bad();
 const changes=Array.isArray(p.changes)?p.changes.slice(0,100).filter(isObj).flatMap(x=>{
  const src=x.source==='cftr2'||x.source==='clinvar'?x.source:null;
  const kind=['added','removed','reclassified','review_changed'].includes(String(x.kind))?x.kind as SourceChange['kind']:null;
  const to=date(x.toSnapshot);
  return src&&kind&&to?[Object.freeze({source:src,kind,from:str(x.from),to:str(x.to),fromSnapshot:date(x.fromSnapshot),toSnapshot:to,reviewed:x.reviewed===true})]:[];
 }):[];
 return Object.freeze({variantId:id,status:p.status as SourceStatus,
  catalogue:Object.freeze({value:str(c.value),tone:tone(c.tone),origin}),
  cftr2:Object.freeze({listed:c2.listed===true,value:str(c2.value),tone:tone(c2.tone),release:date(c2.release),
   previousValue:str(c2.previousValue),previousRelease:date(c2.previousRelease),newInRelease:c2.newInRelease===true,alleles:int(c2.alleles,0,10_000_000)}),
  clinvar:Object.freeze({listed:cv.listed===true,value:str(cv.value),tone:tone(cv.tone),stars:int(cv.stars,0,4),
   reviewStatus:str(cv.reviewStatus),lastEvaluated:date(cv.lastEvaluated),accession:str(cv.accession,20),variationId:int(cv.variationId,1,10_000_000_000)}),
  changes:Object.freeze(changes)});
}

export interface VariantSourcesClient{get(variantId:number,signal?:AbortSignal):Promise<VariantSources|null>}
export function createVariantSourcesClient(config:ReadOnlyConfig,transport:typeof fetch=fetch):VariantSourcesClient{
 const endpoint=new URL(config.endpoint);
 if(endpoint.protocol!=='https:'&&endpoint.hostname!=='127.0.0.1'&&endpoint.hostname!=='localhost')throw new Error('Sources endpoint must use HTTPS');
 return {async get(variantId,signal){
  if(!Number.isSafeInteger(variantId)||variantId<=0)return null;
  let r:Response;
  // Read-only (STABLE) function: GET keeps the dossier free of write-shaped requests.
  const url=new URL('/rest/v1/rpc/nfq_variant_sources',endpoint);url.searchParams.set('p_variant_id',String(variantId));
  try{r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal,
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,Accept:'application/json'}});}
  catch(e){if(signal?.aborted)throw e;throw new VariantSourcesError('The source comparison could not be reached.');}
  if(!r.ok)throw new VariantSourcesError('The source comparison did not answer.');
  const payload:unknown=await r.json().catch(()=>null);
  return payload===null?null:decodeVariantSources(payload);
 }};
}
export function configuredVariantSourcesClient():VariantSourcesClient|null{
 const c=readConfigFromEnvironment();if(!c)return null;
 try{return createVariantSourcesClient(c);}catch{return null;}
}

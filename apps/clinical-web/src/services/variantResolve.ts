/**
 * Advanced search: resolve typed names through the catalogue, CFTR2 and ClinVar
 * (public.nfq_variant_resolve over local snapshots; no outside call).
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';

export type ResolveStatus='catalogue'|'ambiguous'|'official_only'|'not_found';
export interface ResolveVia{readonly origin:'catalogue'|'cftr2'|'clinvar';readonly kind:'legacy'|'protein'|'cdna'|'alias';readonly raw:string}
/** reading: set when the typed name matched only as an equivalent writing (other intron anchor, CNV breakpoint notation, cis order). */
export interface ResolveMatch{readonly variantId:number;readonly legacyName:string;readonly proteinName:string|null;readonly cdnaName:string|null;readonly via:readonly ResolveVia[];readonly reading?:string|null}
export interface OfficialRecord{readonly origin:'cftr2'|'clinvar';readonly name:string;readonly raw:string;readonly cftr2Determination:string|null;
 readonly clinvarAccession:string|null;readonly clinvarClassification:string|null;readonly clinvarStars:number|null;readonly variationId:number|null}
export interface Suggestion{readonly raw:string;readonly variantId:number|null;readonly legacyName:string|null;readonly origin:string;readonly similarity:number;readonly reading:string|null}
export interface Resolution{
 readonly term:string;readonly status:ResolveStatus;readonly matches:readonly ResolveMatch[];readonly official:readonly OfficialRecord[];
 readonly suggestions:readonly Suggestion[];readonly aliasNotes:readonly {readonly variantId:number;readonly legacyName:string}[];
}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const s=(v:unknown,max=400)=>typeof v==='string'&&v.length<=max?v:null;
const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
const ORIGINS=['catalogue','cftr2','clinvar'],KINDS=['legacy','protein','cdna','alias'];
export function decodeResolutions(p:unknown):readonly Resolution[]{
 if(!Array.isArray(p)||p.length>100)throw new Error('The search result could not be verified.');
 return Object.freeze(p.filter(isObj).map(r=>{
  const status=(['catalogue','ambiguous','official_only','not_found'].includes(String(r.status))?r.status:'not_found') as ResolveStatus;
  const arr=(v:unknown)=>Array.isArray(v)?v.filter(isObj):[];
  return Object.freeze({term:s(r.term,120)??'',status,
   matches:Object.freeze(arr(r.matches).flatMap(m=>n(m.variantId)&&s(m.legacyName,200)?[{variantId:n(m.variantId)!,legacyName:s(m.legacyName,200)!,
    proteinName:s(m.proteinName,200),cdnaName:s(m.cdnaName,400),reading:s(m.reading,240),
    via:arr(m.via).flatMap(v=>ORIGINS.includes(String(v.origin))&&KINDS.includes(String(v.kind))&&s(v.raw)?[{origin:v.origin,kind:v.kind,raw:v.raw} as ResolveVia]:[])}]:[])),
   official:Object.freeze(arr(r.official).flatMap(o=>(o.origin==='cftr2'||o.origin==='clinvar')&&s(o.name)?[{origin:o.origin,name:s(o.name)!,raw:s(o.raw)??'',
    cftr2Determination:s(o.cftr2Determination,80),clinvarAccession:s(o.clinvarAccession,20),clinvarClassification:s(o.clinvarClassification,120),
    clinvarStars:n(o.clinvarStars),variationId:n(o.variationId)} as OfficialRecord]:[])),
   suggestions:Object.freeze(arr(r.suggestions).flatMap(g=>s(g.raw,200)?[{raw:s(g.raw,200)!,variantId:n(g.variantId),legacyName:s(g.legacyName,200),
    origin:String(g.origin??''),similarity:n(g.similarity)??0,reading:s(g.reading,240)}]:[])),
   aliasNotes:Object.freeze(arr(r.aliasNotes).flatMap(a=>n(a.variantId)&&s(a.legacyName,200)?[{variantId:n(a.variantId)!,legacyName:s(a.legacyName,200)!}]:[]))});
 }));
}
/** Postgres array literal for a GET parameter: every element quoted and escaped. */
export function pgArrayLiteral(items:readonly string[]):string{
 return '{'+items.map(t=>'"'+t.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"').join(',')+'}';
}
/** Read-only lookup (GET), so it is safe to run automatically from search. */
export async function resolveVariants(config:ReadOnlyConfig,terms:readonly string[],signal?:AbortSignal,transport:typeof fetch=fetch):Promise<readonly Resolution[]>{
 const clean=[...new Set(terms.map(t=>t.trim()).filter(Boolean))].slice(0,100);
 if(!clean.length)return [];
 const url=new URL('/rest/v1/rpc/nfq_variant_resolve',config.endpoint);url.searchParams.set('p_terms',pgArrayLiteral(clean));
 const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',
  signal:signal??null,headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,Accept:'application/json'}});
 if(!r.ok)throw new Error('Official sources could not be searched.');
 return decodeResolutions(await r.json());
}
export function configuredResolver():((terms:readonly string[],signal?:AbortSignal)=>Promise<readonly Resolution[]>)|null{
 const c=readConfigFromEnvironment();return c?(t,sig)=>resolveVariants(c,t,sig):null;
}
const ORIGIN_LABEL={catalogue:'your catalogue',cftr2:'CFTR2',clinvar:'ClinVar'} as const;
const KIND_LABEL={legacy:'legacy name',protein:'protein name',cdna:'cDNA',alias:'alias'} as const;
/** "via CFTR2 cDNA c.1647T>G" — the strongest explanation of a match. */
export function matchReason(m:ResolveMatch):string{
 if(m.reading)return m.reading;
 const order=['catalogue','cftr2','clinvar'];const kinds=['legacy','cdna','protein','alias'];
 const best=[...m.via].sort((a,b)=>order.indexOf(a.origin)-order.indexOf(b.origin)||kinds.indexOf(a.kind)-kinds.indexOf(b.kind))[0];
 if(!best)return '';
 return best.origin==='catalogue'?`recorded ${KIND_LABEL[best.kind]} ${best.raw}`:`${ORIGIN_LABEL[best.origin]} lists ${KIND_LABEL[best.kind]} ${best.raw} for this variant`;
}

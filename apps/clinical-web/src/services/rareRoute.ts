// Outside the label: the ECFS next steps and the Spanish legal route (public.nfq_rare_route), shown
// when no modulator is within the EU label for the genotype, or when published evidence suggests a
// reduced response to the one that is.
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import {REGIMEN_SHORT,type AlleleAnswer,type GenotypeAnswer} from './genotypeAnswer';

export type RouteKey='confirm'|'lab'|'ex_vivo'|'n_of_1'|'spain'|'trials'|'care';
export interface RouteStep{readonly key:RouteKey;readonly title:string;readonly body:string;readonly sourceLabel:string;readonly sourceUrl:string;readonly extra:{readonly label:string;readonly url:string}|null}
const KEYS:readonly RouteKey[]=['confirm','lab','ex_vivo','n_of_1','spain','trials','care'];
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=700)=>typeof v==='string'&&v.length>0&&v.length<=max?v:null;
const SOURCE=/^https:\/\/(eprints\.soton\.ac\.uk|www\.boe\.es|cftr\.iurc\.montp\.inserm\.fr)\//;

export function decodeRoute(raw:unknown):readonly RouteStep[]{
 if(!Array.isArray(raw))throw new Error('The next steps could not be verified.');
 return Object.freeze(raw.flatMap(r=>{
  if(!isObj(r)||!KEYS.includes(r.key as RouteKey))return [];
  const title=str(r.title,120),body=str(r.body),sourceLabel=str(r.sourceLabel,160),sourceUrl=str(r.sourceUrl,300);
  if(!title||!body||!sourceLabel||!sourceUrl||!SOURCE.test(sourceUrl))return [];
  const el=str(r.extraLabel,120),eu=str(r.extraUrl,300);
  return [Object.freeze({key:r.key as RouteKey,title,body,sourceLabel,sourceUrl,extra:el&&eu&&SOURCE.test(eu)?Object.freeze({label:el,url:eu}):null})];
 }));
}

/** Why the route is shown for this genotype, or null when a licensed option is within the EU label. */
export function routeReason(g:GenotypeAnswer):string|null{
 const eligible=g.regimens.filter(r=>r.eu.status==='eligible');
 if(!eligible.length){
  const undecided=g.regimens.some(r=>r.eu.status==='undetermined'||r.eu.status==='check');
  return undecided?'No modulator is clearly within the EU label for this genotype; part of the answer cannot be decided from the catalogue.'
   :'No modulator is within the EU label for this genotype.';
 }
 const reduced=eligible.flatMap(r=>r.complexEvidence.filter(e=>e.finding==='reduced').map(e=>REGIMEN_SHORT[r.id]+' ('+e.alleleName+')'));
 return reduced.length?'Within the EU label, but published evidence suggests reduced or no response: '+[...new Set(reduced)].join(', ')+'.':null;
}

/** What CFTR2 says of each allele, for the first step. */
export function alleleCausality(a:AlleleAnswer):string{
 const v=a.cftr2.value;
 if(!v)return a.legacyName+': not listed in CFTR2; check CFTR-France and the literature.';
 if(v==='CF-causing')return a.legacyName+': CF-causing in CFTR2.';
 if(/varying/i.test(v))return a.legacyName+': varying clinical consequence in CFTR2.';
 return a.legacyName+': "'+v+'" in CFTR2; it may not explain CF on its own.';
}

export async function fetchRoute(config:ReadOnlyConfig,signal?:AbortSignal,transport:typeof fetch=fetch):Promise<readonly RouteStep[]>{
 const url=new URL('/rest/v1/rpc/nfq_rare_route',config.endpoint);
 const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:signal??null,
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,Accept:'application/json'}});
 if(!r.ok)throw new Error('The next steps are unavailable.');
 return decodeRoute(await r.json());
}
export function configuredRoute(){const c=readConfigFromEnvironment();return c?(signal?:AbortSignal)=>fetchRoute(c,signal):null;}

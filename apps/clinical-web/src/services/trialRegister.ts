/**
 * The trial register kept by the nightly trial watch (public.nfq_trials_for): studies on
 * ClinicalTrials.gov that name one of the genotype's variants (F508del aside), with the date their
 * results were posted. Posted results are what can change what is known about a variant.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
export interface RegisteredTrial{readonly nctId:string;readonly title:string;readonly status:string;readonly resultsPosted:string|null;readonly names:readonly string[];readonly url:string}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const day=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;
export function decodeRegister(p:unknown):readonly RegisteredTrial[]{
 if(!Array.isArray(p))return [];
 return Object.freeze(p.filter(isObj).filter(t=>typeof t.nctId==='string'&&/^NCT\d{8}$/.test(t.nctId)&&typeof t.title==='string').slice(0,40).map(t=>Object.freeze({
  nctId:t.nctId as string,title:(t.title as string).slice(0,400),status:typeof t.status==='string'?t.status:'UNKNOWN',resultsPosted:day(t.resultsPosted),
  names:Object.freeze(Array.isArray(t.names)?t.names.filter((n):n is string=>typeof n==='string').slice(0,12):[]),url:'https://clinicaltrials.gov/study/'+t.nctId})));
}
/** Studies of the register with posted results, newest first. */
export const withResults=(r:readonly RegisteredTrial[])=>[...r].filter(t=>t.resultsPosted).sort((a,b)=>(b.resultsPosted??'').localeCompare(a.resultsPosted??''));
export async function fetchRegister(config:ReadOnlyConfig,a:number,b:number,signal?:AbortSignal,transport:typeof fetch=fetch):Promise<readonly RegisteredTrial[]>{
 const r=await transport(new URL('/rest/v1/rpc/nfq_trials_for',config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:signal??null,
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({p_allele1:a,p_allele2:b})});
 if(!r.ok)throw new Error('The trial register is unavailable.');
 return decodeRegister(await r.json());
}
export function configuredRegister(){const c=readConfigFromEnvironment();return c?(a:number,b:number,signal?:AbortSignal)=>fetchRegister(c,a,b,signal):null;}

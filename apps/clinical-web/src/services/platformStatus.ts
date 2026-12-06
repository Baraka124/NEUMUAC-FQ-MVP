/**
 * Sidebar status line (public.nfq_platform_status): the last clean nightly source check,
 * the jurisdictions with regulatory sources, the current genotype rule and the last full re-check.
 * Read-only and public; nothing here is entered by hand.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';

export interface PlatformStatus{
 readonly sourcesCheckedAt:string|null;
 readonly jurisdictions:readonly ('EU'|'US'|'CH')[];
 readonly rule:string|null;
 readonly recheck:{readonly finishedAt:string;readonly checked:number;readonly total:number;readonly rule:string|null}|null;
}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const iso=(v:unknown)=>typeof v==='string'&&v.length<=40&&!Number.isNaN(Date.parse(v))?v:null;
const ruleId=(v:unknown)=>typeof v==='string'&&/^[a-z0-9-]{3,60}$/.test(v)?v:null;
const count=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0?v:null;

export function decodePlatformStatus(raw:unknown):PlatformStatus{
 if(!isObj(raw))throw new Error('The platform status could not be verified.');
 const j=Array.isArray(raw.jurisdictions)?raw.jurisdictions.filter((x):x is 'EU'|'US'|'CH'=>x==='EU'||x==='US'||x==='CH'):[];
 const r=isObj(raw.recheck)?raw.recheck:null;
 const finishedAt=r?iso(r.finishedAt):null,checked=r?count(r.checked):null,total=r?count(r.total):null;
 return Object.freeze({sourcesCheckedAt:iso(raw.sourcesCheckedAt),jurisdictions:Object.freeze([...new Set(j)]),rule:ruleId(raw.rule),
  recheck:finishedAt&&checked!==null&&total!==null&&checked<=total?Object.freeze({finishedAt,checked,total,rule:r?ruleId(r.rule):null}):null});
}
/** "genotype-answer-v8" → "v8". */
export function ruleShort(rule:string|null):string|null{const m=rule?/-(v\d+)$/.exec(rule):null;return m?m[1]!:rule;}

export async function fetchPlatformStatus(config:ReadOnlyConfig,signal?:AbortSignal,transport:typeof fetch=fetch):Promise<PlatformStatus>{
 const url=new URL('/rest/v1/rpc/nfq_platform_status',config.endpoint);
 const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:signal??null,
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,Accept:'application/json'}});
 if(!r.ok)throw new Error('The platform status could not be read.');
 return decodePlatformStatus(await r.json());
}
export function configuredPlatformStatus():((signal?:AbortSignal)=>Promise<PlatformStatus>)|null{
 const c=readConfigFromEnvironment();return c?s=>fetchPlatformStatus(c,s):null;
}

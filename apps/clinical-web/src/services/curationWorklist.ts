import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';

/**
 * NFQ-006 / NFQ-029 — curation worklist (nfq_curation_worklist) and reviewer decisions on
 * missed searches (nfq_search_miss_decide). Members read; reviewers/administrators decide.
 */
export interface SearchMiss{readonly id:string;readonly query:string;readonly missCount:number;readonly uniqueSessions:number;readonly lastSeenAt:string;readonly status:string}
export interface DemandVariant{readonly id:string;readonly legacyName:string;readonly searchHits:number;readonly gapScore:number|null;readonly gapLevel:string|null}
export interface CurationWorklist{readonly misses:readonly SearchMiss[];readonly variants:readonly DemandVariant[];readonly unclassifiedTotal:number;readonly openMissTotal:number}
export type MissDecision='mapped'|'dismissed';
export class CurationError extends Error{constructor(readonly kind:'forbidden'|'invalid'|'not-found'|'unavailable',message:string){super(message);this.name='CurationError';}}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const bad=()=>new CurationError('unavailable','Worklist response could not be verified.');
const id=(v:unknown)=>{if(typeof v==='number'&&Number.isSafeInteger(v)&&v>0)return String(v);throw bad();};
const str=(v:unknown,max=200)=>{if(typeof v==='string'&&v.length<=max)return v;throw bad();};
const num=(v:unknown)=>{if(typeof v==='number'&&Number.isFinite(v)&&v>=0)return v;throw bad();};
const optNum=(v:unknown)=>v===null||v===undefined?null:num(v);
const optStr=(v:unknown)=>v===null||v===undefined?null:str(v,40);

export function decodeWorklist(p:unknown):CurationWorklist{
 if(!isObj(p)||!Array.isArray(p.misses)||!Array.isArray(p.variants))throw bad();
 return Object.freeze({
  misses:p.misses.map(m=>{if(!isObj(m))throw bad();return Object.freeze({id:id(m.id),query:str(m.query,120),missCount:num(m.missCount),uniqueSessions:num(m.uniqueSessions),lastSeenAt:str(m.lastSeenAt,60),status:str(m.status,20)});}),
  variants:p.variants.map(v=>{if(!isObj(v))throw bad();return Object.freeze({id:id(v.id),legacyName:str(v.legacyName,200),searchHits:num(v.searchHits),gapScore:optNum(v.gapScore),gapLevel:optStr(v.gapLevel)});}),
  unclassifiedTotal:num(p.unclassifiedTotal),openMissTotal:num(p.openMissTotal),
 });
}

export interface CurationClient{
 worklist(limit?:number):Promise<CurationWorklist>;
 decide(missId:string,decision:MissDecision,variantId:string|null,note:string):Promise<void>;
}

export function createCurationClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):CurationClient{
 async function call(fn:string,body:Record<string,unknown>):Promise<unknown>{
  const token=await session.getAccessToken();
  if(!token)throw new CurationError('forbidden','Sign in with a research account.');
  let r:Response;
  try{r=await transport(new URL('/rest/v1/rpc/'+fn,config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});}
  catch{throw new CurationError('unavailable','The curation service could not be reached.');}
  const text=await r.text();let payload:unknown=null;if(text){try{payload=JSON.parse(text);}catch{payload=null;}}
  if(!r.ok){
   const code=isObj(payload)?payload.code:null;const msg=isObj(payload)&&typeof payload.message==='string'?payload.message.slice(0,200):'';
   if(code==='42501')throw new CurationError('forbidden','Your research role does not allow this action.');
   if(code==='22023')throw new CurationError('invalid',msg||'The decision was not accepted.');
   if(code==='P0002')throw new CurationError('not-found','This search has already been decided.');
   throw new CurationError('unavailable','The curation service did not answer.');
  }
  return payload;
 }
 return {
  async worklist(limit=10){return decodeWorklist(await call('nfq_curation_worklist',{p_limit:limit}));},
  async decide(missId,decision,variantId,note){
   const n=note.trim();
   if(n.length<10||n.length>500)throw new CurationError('invalid','Write a note of 10–500 characters.');
   if(decision==='mapped'&&!(variantId&&/^[1-9]\d{0,17}$/.test(variantId)))throw new CurationError('invalid','Choose the recorded variant this search should find.');
   await call('nfq_search_miss_decide',{p_id:Number(missId),p_decision:decision,p_variant_id:decision==='mapped'?Number(variantId):null,p_note:n});
  },
 };
}

export function configuredCurationClient(session:Pick<AuthController,'getAccessToken'>|null|undefined):CurationClient|null{
 if(!session)return null;const c=readConfigFromEnvironment();return c?createCurationClient(c,session):null;
}

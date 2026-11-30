/** Watchlists: follow variants and see CFTR2/ClinVar changes since you last looked. */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';

export interface FollowChange{readonly source:'cftr2'|'clinvar';readonly kind:string;readonly from:string|null;readonly to:string|null;readonly toSnapshot:string;readonly isNew:boolean}
export interface FollowPaper{readonly pmid:string;readonly title:string|null;readonly year:number|null;readonly inTitle:boolean;readonly isNew:boolean}
export interface FollowedVariant{
 readonly variantId:number;readonly legacyName:string;readonly proteinName:string|null;readonly status:string|null;
 readonly newCount:number;readonly changes:readonly FollowChange[];readonly pendingProposals:number;readonly openDrafts:number;readonly lastSeenAt:string;
 readonly newPapers:number;readonly papers:readonly FollowPaper[];
}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const s=(v:unknown,max=300)=>typeof v==='string'&&v.length<=max?v:null;
const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:0;
export function decodeFollows(p:unknown):readonly FollowedVariant[]{
 if(!Array.isArray(p)||p.length>500)throw new Error('Followed variants could not be verified.');
 return Object.freeze(p.filter(isObj).flatMap(f=>{
  if(typeof f.variantId!=='number'||!s(f.legacyName,200)||!s(f.lastSeenAt,40))return [];
  const changes=(Array.isArray(f.changes)?f.changes:[]).filter(isObj).flatMap(c=>(c.source==='cftr2'||c.source==='clinvar')&&s(c.toSnapshot,20)?
   [{source:c.source,kind:String(c.kind??''),from:s(c.from),to:s(c.to),toSnapshot:c.toSnapshot as string,isNew:c.isNew===true} as FollowChange]:[]);
  const papers=(Array.isArray(f.papers)?f.papers:[]).filter(isObj).flatMap(p=>typeof p.pmid==='string'&&/^[1-9][0-9]{0,11}$/.test(p.pmid)?
   [{pmid:p.pmid,title:s(p.title,1000),year:typeof p.year==='number'?p.year:null,inTitle:p.inTitle===true,isNew:p.isNew===true} as FollowPaper]:[]);
  return [Object.freeze({variantId:f.variantId,newPapers:n(f.newPapers),papers:Object.freeze(papers),legacyName:f.legacyName as string,proteinName:s(f.proteinName,200),status:s(f.status,40),
   newCount:n(f.newCount),changes:Object.freeze(changes),pendingProposals:n(f.pendingProposals),openDrafts:n(f.openDrafts),lastSeenAt:f.lastSeenAt as string})];
 }));
}
export interface FollowClient{
 status(variantId:number):Promise<boolean>;
 set(variantId:number,follow:boolean):Promise<boolean>;
 list():Promise<readonly FollowedVariant[]>;
 markSeen(variantId?:number):Promise<void>;
}
export function createFollowClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):FollowClient{
 async function call(fn:string,body:Record<string,unknown>|null){
  const token=await session.getAccessToken();if(!token)throw new Error('Sign in with a research account.');
  const url=new URL('/rest/v1/rpc/'+fn,config.endpoint);
  if(!body)url.search='';
  const r=await transport(url.toString(),{method:body?'POST':'GET',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},
   ...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok)throw new Error('The follow service did not answer.');
  return r.json() as Promise<unknown>;
 }
 return {
  async status(variantId){
   const token=await session.getAccessToken();if(!token)return false;
   const url=new URL('/rest/v1/rpc/nfq_follow_status',config.endpoint);url.searchParams.set('p_variant_id',String(variantId));
   const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,Accept:'application/json'}});
   if(!r.ok)return false;const p:unknown=await r.json().catch(()=>null);return isObj(p)&&p.following===true;
  },
  async set(variantId,follow){const p=await call('nfq_follow_set',{p_variant_id:variantId,p_follow:follow});return isObj(p)&&p.following===true;},
  async list(){return decodeFollows(await call('nfq_follows_list',null));},
  async markSeen(variantId){await call('nfq_follows_mark_seen',{p_variant_id:variantId??null});}
 };
}
export function configuredFollowClient(session:Pick<AuthController,'getAccessToken'>|null|undefined):FollowClient|null{
 if(!session)return null;const c=readConfigFromEnvironment();return c?createFollowClient(c,session):null;
}
const KIND:Record<string,string>={reclassified:'reclassified',removed:'removed',review_changed:'changed review status',added:'added'};
export function changeText(c:FollowChange):string{
 const src=c.source==='cftr2'?'CFTR2':'ClinVar';
 if(c.kind==='added')return `${src} added it as ${c.to??'—'}`;
 if(c.kind==='removed')return `${src} removed it (was ${c.from??'—'})`;
 return `${src} ${KIND[c.kind]??c.kind}: ${c.from??'—'} → ${c.to??'—'}`;
}

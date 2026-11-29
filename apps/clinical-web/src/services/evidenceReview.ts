import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import {VERIFICATION_STATUSES,type VerificationStatus} from '../domain/evidenceReview';

/** Review queue (nfq_evidence_review_worklist, members) and decisions (nfq_evidence_review_decide, reviewers). */
export interface ReviewItem{
 readonly id:number;readonly variantId:number;readonly variantName:string;readonly title:string|null;
 readonly indexedTitle:string|null;readonly indexedYear:number|null;readonly indexedJournal:string|null;
 readonly pmid:string|null;readonly url:string|null;readonly type:string|null;readonly addedBy:string|null;
 readonly verification:VerificationStatus;readonly matchedName:string|null;readonly evidenceGrade:string|null;
 readonly duplicateOf:number|null;readonly variantsSharingPmid:number;
}
export type ReviewDecision='accepted'|'rejected';
export class EvidenceReviewError extends Error{constructor(readonly kind:'forbidden'|'invalid'|'not-found'|'unavailable',message:string){super(message);this.name='EvidenceReviewError';}}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const bad=()=>new EvidenceReviewError('unavailable','Review queue response could not be verified.');
const pos=(v:unknown)=>{if(typeof v==='number'&&Number.isSafeInteger(v)&&v>0)return v;throw bad();};
const optPos=(v:unknown)=>v===null||v===undefined?null:pos(v);
const optStr=(v:unknown,max:number)=>{if(v===null||v===undefined)return null;if(typeof v==='string'&&v.length<=max)return v||null;throw bad();};
const safeUrl=(v:unknown)=>{const s=optStr(v,2000);if(!s)return null;try{const u=new URL(s);return u.protocol==='https:'?u.toString():null;}catch{return null;}};

export function decodeReviewQueue(p:unknown):readonly ReviewItem[]{
 if(!Array.isArray(p)||p.length>200)throw bad();
 return Object.freeze(p.map(x=>{
  if(!isObj(x))throw bad();
  const v=x.verification_status;if(typeof v!=='string'||!VERIFICATION_STATUSES.includes(v as VerificationStatus))throw bad();
  const pmid=optStr(x.pmid,12);if(pmid&&!/^[1-9]\d{0,11}$/.test(pmid))throw bad();
  const share=x.variants_sharing_pmid;if(typeof share!=='number'||!Number.isSafeInteger(share)||share<0)throw bad();
  const yr=x.indexed_year;
  return Object.freeze({id:pos(x.id),variantId:pos(x.variant_id),variantName:optStr(x.legacy_name,200)??'Unnamed variant',
   title:optStr(x.title,1000),indexedTitle:optStr(x.indexed_title,1000),indexedYear:typeof yr==='number'&&Number.isInteger(yr)?yr:null,
   indexedJournal:optStr(x.indexed_journal,300),pmid,url:safeUrl(x.url),type:optStr(x.type,40),addedBy:optStr(x.added_by,120),
   verification:v as VerificationStatus,matchedName:optStr(x.matched_name,200),evidenceGrade:optStr(x.evidence_grade,20),
   duplicateOf:optPos(x.duplicate_of),variantsSharingPmid:share});
 }));
}

export interface EvidenceReviewClient{
 queue(limit?:number):Promise<readonly ReviewItem[]>;
 decide(linkId:number,decision:ReviewDecision,note:string):Promise<void>;
}
export function createEvidenceReviewClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):EvidenceReviewClient{
 async function call(fn:string,body:Record<string,unknown>):Promise<unknown>{
  const token=await session.getAccessToken();
  if(!token)throw new EvidenceReviewError('forbidden','Sign in with a research account.');
  let r:Response;
  try{r=await transport(new URL('/rest/v1/rpc/'+fn,config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});}
  catch{throw new EvidenceReviewError('unavailable','The review service could not be reached.');}
  const text=await r.text();let payload:unknown=null;if(text){try{payload=JSON.parse(text);}catch{payload=null;}}
  if(!r.ok){
   const code=isObj(payload)?payload.code:null;
   if(code==='42501')throw new EvidenceReviewError('forbidden','Your research role does not allow this action.');
   if(code==='22023')throw new EvidenceReviewError('invalid','The decision was not accepted. Check the note.');
   if(code==='P0002')throw new EvidenceReviewError('not-found','This reference has already been decided.');
   throw new EvidenceReviewError('unavailable','The review service did not answer.');
  }
  return payload;
 }
 return {
  async queue(limit=50){return decodeReviewQueue(await call('nfq_evidence_review_worklist',{p_limit:Math.max(1,Math.min(200,limit))}));},
  async decide(linkId,decision,note){
   const n=note.trim();
   if(!Number.isSafeInteger(linkId)||linkId<=0)throw new EvidenceReviewError('invalid','Unknown reference.');
   if(n.length<10||n.length>500)throw new EvidenceReviewError('invalid','Write a note of 10–500 characters.');
   await call('nfq_evidence_review_decide',{p_link_id:linkId,p_decision:decision,p_note:n});
  }
 };
}
export function configuredEvidenceReviewClient(session:Pick<AuthController,'getAccessToken'>|null|undefined):EvidenceReviewClient|null{
 if(!session)return null;const c=readConfigFromEnvironment();if(!c)return null;
 try{return createEvidenceReviewClient(c,session);}catch{return null;}
}

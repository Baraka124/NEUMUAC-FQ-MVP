/**
 * Evidence verification and review gate (v1). Every reference — bot- or human-added —
 * needs a reviewer's acceptance before it counts as evidence. Verification is computed
 * in the database against cached NCBI records (title + abstract only).
 */
export type VerificationStatus='unverified'|'not_pubmed'|'id_not_found'|'not_in_abstract'|'component_in_abstract'|'variant_in_abstract';
export type ReviewStatus='pending'|'accepted'|'rejected';
export const VERIFICATION_STATUSES:readonly VerificationStatus[]=['unverified','not_pubmed','id_not_found','not_in_abstract','component_in_abstract','variant_in_abstract'];
export const REVIEW_STATUSES:readonly ReviewStatus[]=['pending','accepted','rejected'];

export const VERIFICATION_LABEL:Readonly<Record<VerificationStatus,string>>=Object.freeze({
 unverified:'Not yet checked against PubMed',
 not_pubmed:'Not a PubMed record',
 id_not_found:'PMID not found in PubMed',
 not_in_abstract:'Variant not named in PubMed title or abstract',
 component_in_abstract:'Only part of the complex allele named in the abstract',
 variant_in_abstract:'Variant named in PubMed title or abstract'
});
export const REVIEW_LABEL:Readonly<Record<ReviewStatus,string>>=Object.freeze({
 pending:'Awaiting review',accepted:'Accepted by reviewer',rejected:'Rejected by reviewer'
});

export interface EvidenceReviewState{
 readonly verification:VerificationStatus;readonly review:ReviewStatus;
 readonly matchedName:string|null;readonly indexedTitle:string|null;readonly indexedYear:number|null;readonly indexedJournal:string|null;
}
/** Decodes review/verification columns; null when the row predates the gate. */
export function decodeReviewState(row:Record<string,unknown>):EvidenceReviewState|null{
 const v=row.verification_status,r=row.review_status;
 if(v===undefined&&r===undefined)return null;
 if(typeof v!=='string'||!VERIFICATION_STATUSES.includes(v as VerificationStatus)||typeof r!=='string'||!REVIEW_STATUSES.includes(r as ReviewStatus))return null;
 const s=(x:unknown,max:number)=>typeof x==='string'&&x.length>0&&x.length<=max?x:null;
 const y=row.indexed_year;
 return Object.freeze({verification:v as VerificationStatus,review:r as ReviewStatus,
  matchedName:s(row.matched_name,200),indexedTitle:s(row.indexed_title,1000),
  indexedYear:typeof y==='number'&&Number.isInteger(y)&&y>=1900&&y<=2100?y:null,indexedJournal:s(row.indexed_journal,300)});
}
/** Only accepted references count as evidence. */
export const countsAsEvidence=(s:EvidenceReviewState|null|undefined)=>s?.review==='accepted';

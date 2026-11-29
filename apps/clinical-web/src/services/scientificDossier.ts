import {validateReadOnlyConfig,type ReadOnlyConfig,VariantConnectionError} from './liveVariants';
export interface ScientificDossier{
  id:string; functionalClass:string|null; subtype:string|null; confidence:string|null;
  recordedDetermination:string|null; sourceSummary:string|null; dataStatus:string|null;
  validationCount:number|null; lastValidatedAt:string|null; lastEvidenceUpdate:string|null; clinvarId:string|null;
  /** CFTR2 release date the determination was taken from (ISO date). */
  cftr2Release?:string|null;
  /** ClinVar germline classification, review stars (0–4) and its provenance. */
  clinvarSignificance?:string|null; clinvarStars?:number|null;
  clinvarVariationId?:number|null; clinvarReviewStatus?:string|null; clinvarLastEvaluated?:string|null; clinvarFetchedAt?:string|null;
  /** Check against the official CFTR2 variant list: matches it, or the variant is not listed in CFTR2. */
  cftr2Status?:'matches_official'|'differs_from_official'|'not_in_cftr2'|null; cftr2VerifiedAt?:string|null;
}
const columns='id,cftr_class,class_subtype,class_confidence,final_determination,source_summary,data_status,validation_count,last_validated_at,last_evidence_update,clinvar_id,cftr2_release,clinvar_significance,clinvar_stars,clinvar_provenance:field_provenance->clinvar,cftr2_provenance:field_provenance->cftr2';
export function decodeScientificDossier(input:unknown):ScientificDossier{
 if(!input||typeof input!=='object'||Array.isArray(input))throw new VariantConnectionError('schema-mismatch','Invalid scientific profile');
 const x=input as Record<string,unknown>;
 if((typeof x.id!=='number'||!Number.isSafeInteger(x.id)||x.id<=0)&&
    !(typeof x.id==='string'&&/^[1-9]\d{0,17}$/.test(x.id)))
    throw new VariantConnectionError('schema-mismatch','Scientific profile identifier missing');
 const field=(n:string)=>typeof x[n]==='string'&&String(x[n]).trim()?String(x[n]).trim():null;
 return {id:String(x.id),functionalClass:field('cftr_class'),subtype:field('class_subtype'),
 confidence:field('class_confidence'),recordedDetermination:field('final_determination'),
 sourceSummary:field('source_summary'),dataStatus:field('data_status'),
 validationCount:typeof x.validation_count==='number'&&Number.isSafeInteger(x.validation_count)?x.validation_count:null,
 lastValidatedAt:field('last_validated_at'),lastEvidenceUpdate:field('last_evidence_update'),clinvarId:field('clinvar_id'),
 cftr2Release:typeof x.cftr2_release==='string'&&/^\d{4}-\d{2}-\d{2}/.test(x.cftr2_release)?x.cftr2_release.slice(0,10):null,
 clinvarSignificance:field('clinvar_significance'),
 clinvarStars:typeof x.clinvar_stars==='number'&&Number.isInteger(x.clinvar_stars)&&x.clinvar_stars>=0&&x.clinvar_stars<=4?x.clinvar_stars:null,
 ...clinvarProvenance(x.clinvar_provenance),...cftr2Provenance(x.cftr2_provenance)};
}
function cftr2Provenance(p:unknown){
 const o=p&&typeof p==='object'&&!Array.isArray(p)?p as Record<string,unknown>:{};
 const st=o.status;
 return {cftr2Status:st==='matches_official'||st==='differs_from_official'||st==='not_in_cftr2'?st:null,
  cftr2VerifiedAt:typeof o.verified_at==='string'&&o.verified_at.length<=40?o.verified_at:null} as const;
}
function clinvarProvenance(p:unknown){
 if(!p||typeof p!=='object'||Array.isArray(p))return {clinvarVariationId:null,clinvarReviewStatus:null,clinvarLastEvaluated:null,clinvarFetchedAt:null};
 const o=p as Record<string,unknown>;
 const s=(v:unknown,max=120)=>typeof v==='string'&&v.length<=max&&v.trim()?v.trim():null;
 return {clinvarVariationId:typeof o.variation_id==='number'&&Number.isSafeInteger(o.variation_id)&&o.variation_id>0?o.variation_id:null,
  clinvarReviewStatus:s(o.review_status),clinvarLastEvaluated:s(o.last_evaluated,40),clinvarFetchedAt:s(o.fetched_at,40)};
}
export function createScientificDossierSource(config:ReadOnlyConfig,transport:typeof fetch=fetch){
 const root=validateReadOnlyConfig(config);
 const headers:Record<string,string>={apikey:config.publishableKey,Accept:'application/json'};
 if(!config.publishableKey.startsWith('sb_publishable_'))headers.Authorization='Bearer '+config.publishableKey;
 return Object.freeze({
  async get(id:string,signal?:AbortSignal):Promise<ScientificDossier|null>{
    if(!/^[1-9]\d{0,17}$/.test(id))return null;
    const url=new URL('/rest/v1/variants',root);
    url.search=new URLSearchParams({select:columns,id:'eq.'+id,limit:'2'}).toString();
    let r:Response;
    try{r=await transport(url.toString(),{method:'GET',headers,credentials:'omit',cache:'no-store',redirect:'error',signal});}
    catch(e){if(signal?.aborted)throw e;throw new VariantConnectionError('request-failed','Scientific fields unavailable');}
    if(!r.ok)throw new VariantConnectionError(r.status===403?'access-denied':'request-failed','Scientific fields unavailable');
    const rows:unknown=await r.json();
    if(!Array.isArray(rows))throw new VariantConnectionError('schema-mismatch','Unexpected scientific profile response');
    if(rows.length>1)throw new VariantConnectionError('schema-mismatch','Multiple scientific profiles returned for one variant.');
    if(!rows.length)return null;
    const result=decodeScientificDossier(rows[0]);
    if(result.id!==id)throw new VariantConnectionError('schema-mismatch','Scientific profile does not match the requested variant.');
    return result;
  }
 });
}

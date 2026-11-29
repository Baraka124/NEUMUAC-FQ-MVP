import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import {decodeStoredClassification,type EvidenceClassification} from '../domain/evidenceGrade';

/**
 * NFQ-010 — a signed-in research member records the NCBI publication types they
 * retrieved for a reference. The database re-grades the reference (rubric
 * evidence-design-v1) and keeps who recorded it in an audit table that is not public.
 */
export class EvidenceGradeError extends Error{
 constructor(readonly kind:'invalid'|'forbidden'|'not-found'|'unavailable',message:string){super(message);this.name='EvidenceGradeError';}
}
export interface EvidencePubTypeClient{record(linkId:number,publicationTypes:readonly string[]):Promise<EvidenceClassification>}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);

export function createEvidencePubTypeClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):EvidencePubTypeClient{
 const endpoint=new URL(config.endpoint);
 if(endpoint.protocol!=='https:'&&endpoint.hostname!=='127.0.0.1'&&endpoint.hostname!=='localhost')throw new Error('Grading endpoint must use HTTPS');
 return {
  async record(linkId,publicationTypes){
   if(!Number.isSafeInteger(linkId)||linkId<=0)throw new EvidenceGradeError('invalid','Unknown reference.');
   const types=publicationTypes.map(t=>t.trim()).filter(Boolean);
   if(!types.length||types.length>32||types.some(t=>t.length>160))throw new EvidenceGradeError('invalid','No usable publication types to record.');
   const token=await session.getAccessToken();
   if(!token)throw new EvidenceGradeError('forbidden','Sign in with a research account to record publication types.');
   let response:Response;
   try{
    response=await transport(new URL('/rest/v1/rpc/nfq_evidence_record_pubtypes',endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
     headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},
     body:JSON.stringify({p_link_id:linkId,p_pub_types:types})});
   }catch{throw new EvidenceGradeError('unavailable','The grading service could not be reached.');}
   let payload:unknown=null;
   try{payload=await response.json();}catch{payload=null;}
   if(!response.ok){
    const code=isObj(payload)?payload.code:null;
    if(code==='42501')throw new EvidenceGradeError('forbidden','Sign in with a research account to record publication types.');
    if(code==='22023')throw new EvidenceGradeError('invalid','The publication types were not accepted.');
    if(code==='P0002')throw new EvidenceGradeError('not-found','This reference has no recorded PMID.');
    throw new EvidenceGradeError('unavailable','The grading service did not answer.');
   }
   const c=isObj(payload)&&payload.id===linkId?decodeStoredClassification({study_design:payload.design,evidence_grade:payload.grade,grade_basis:payload.basis,grade_rule_version:payload.rule_version}):null;
   if(!c)throw new EvidenceGradeError('unavailable','The grading response could not be verified.');
   return c;
  }
 };
}
export function configuredEvidencePubTypeClient(session:Pick<AuthController,'getAccessToken'>|null|undefined):EvidencePubTypeClient|null{
 if(!session)return null;
 const cfg=readConfigFromEnvironment();
 if(!cfg)return null;
 try{return createEvidencePubTypeClient(cfg,session);}catch{return null;}
}

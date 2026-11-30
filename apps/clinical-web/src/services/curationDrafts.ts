/**
 * Bot-drafted curation proposals (nfq_audit.curation_drafts). The bot drafts from official
 * sources; a curator adopts a draft (submitted under the curator's name through the normal
 * submission rules) and an independent reviewer decides. Reviewers can dismiss with a reason.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';

export type DraftCategory='cdna_partial'|'cdna_notation'|'protein_notation'|'alias_additions'|'therapy_text';
export const DRAFT_CATEGORIES:readonly DraftCategory[]=['therapy_text','cdna_partial','cdna_notation','alias_additions','protein_notation'];
export const CATEGORY_LABEL:Readonly<Record<DraftCategory,string>>=Object.freeze({
 therapy_text:'Therapy text vs label',cdna_partial:'Incomplete cDNA list',cdna_notation:'cDNA notation update',alias_additions:'Missing aliases',protein_notation:'Protein notation update'});
export const CATEGORY_NOTE:Readonly<Record<DraftCategory,string>>=Object.freeze({
 therapy_text:'On the FDA Trikafta Table 6, but the ETI recommendation says "not CF-causing" while CFTR2 does not. The draft rewrites the text to what the FDA label and the EU non-class I rule say.',
 cdna_partial:'CFTR2 lists several cDNA changes for the variant; the catalogue records one of them.',
 cdna_notation:'Same change; the official form omits bases the catalogue spells out (current HGVS).',
 alias_additions:'Names CFTR2 lists for the variant that the catalogue does not include. Existing aliases are kept.',
 protein_notation:'Same protein change; moves to the current HGVS form.'});
const FIELD_LABEL:Record<string,string>={eti_recommendation:'ETI recommendation',alyftrek_recommendation:'Alyftrek recommendation',cdna_name:'cDNA',protein_name:'Protein',alt_names:'Aliases',legacy_name:'Legacy name'};
export const fieldLabel=(f:string)=>FIELD_LABEL[f]??f;
export interface CurationDraft{
 readonly id:number;readonly variantId:number;readonly legacyName:string;readonly field:string;readonly category:DraftCategory;
 readonly currentValue:string|null;readonly proposedValue:string;readonly sourceReference:string;readonly rationale:string;
}
export interface DraftList{readonly counts:Readonly<Partial<Record<DraftCategory,number>>>;readonly drafts:readonly CurationDraft[]}
export class DraftError extends Error{constructor(readonly kind:'forbidden'|'invalid'|'not-open'|'unavailable',message:string){super(message);this.name='DraftError';}}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const s=(v:unknown,max=900)=>typeof v==='string'&&v.length<=max?v:null;
export function decodeDrafts(p:unknown):DraftList{
 if(!isObj(p)||!Array.isArray(p.drafts))throw new DraftError('unavailable','Drafts could not be verified.');
 const counts:Partial<Record<DraftCategory,number>>={};
 if(isObj(p.counts))for(const c of DRAFT_CATEGORIES){const n=p.counts[c];if(typeof n==='number')counts[c]=n;}
 const drafts=p.drafts.filter(isObj).flatMap(d=>{
  if(typeof d.id!=='number'||typeof d.variantId!=='number'||!s(d.legacyName,200)||!s(d.proposedValue,500)||!s(d.sourceReference,250)||!s(d.rationale)
   ||!DRAFT_CATEGORIES.includes(d.category as DraftCategory)||!['cdna_name','protein_name','alt_names','legacy_name','eti_recommendation','alyftrek_recommendation'].includes(String(d.field)))return [];
  return [Object.freeze({id:d.id,variantId:d.variantId,legacyName:d.legacyName as string,field:String(d.field),category:d.category as DraftCategory,
   currentValue:s(d.currentValue,500),proposedValue:d.proposedValue as string,sourceReference:d.sourceReference as string,rationale:d.rationale as string})];
 });
 return Object.freeze({counts:Object.freeze(counts),drafts:Object.freeze(drafts)});
}
export interface DraftClient{
 list(category:DraftCategory|null,limit:number,offset:number):Promise<DraftList>;
 adopt(id:number):Promise<number>;
 dismiss(id:number,note:string):Promise<void>;
}
export function createDraftClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):DraftClient{
 async function call(fn:string,body:Record<string,unknown>){
  const token=await session.getAccessToken();if(!token)throw new DraftError('forbidden','Sign in with a research account.');
  let r:Response;
  try{r=await transport(new URL('/rest/v1/rpc/'+fn,config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});}
  catch{throw new DraftError('unavailable','The draft service could not be reached.');}
  const payload:unknown=await r.json().catch(()=>null);
  if(!r.ok){const code=isObj(payload)?payload.code:null;
   if(code==='42501')throw new DraftError('forbidden','Your research role does not allow this.');
   if(code==='P0002')throw new DraftError('not-open','This draft was already handled.');
   if(code==='22023')throw new DraftError('invalid','The catalogue value changed or the draft is no longer valid. Refresh the list.');
   throw new DraftError('unavailable','The draft service did not answer.');}
  return payload;
 }
 return {
  async list(category,limit,offset){return decodeDrafts(await call('nfq_curation_drafts_list',{p_category:category,p_limit:limit,p_offset:offset}));},
  async adopt(id){const p=await call('nfq_curation_draft_adopt',{p_id:id});const pid=isObj(p)?p.proposalId:null;
   if(typeof pid!=='number')throw new DraftError('unavailable','The proposal was not confirmed.');return pid;},
  async dismiss(id,note){await call('nfq_curation_draft_dismiss',{p_id:id,p_note:note});}
 };
}
export function configuredDraftClient(session:Pick<AuthController,'getAccessToken'>|null|undefined):DraftClient|null{
 if(!session)return null;const c=readConfigFromEnvironment();return c?createDraftClient(c,session):null;
}

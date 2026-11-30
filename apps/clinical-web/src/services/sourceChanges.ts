/** Pending changes in official sources (CFTR2 releases, ClinVar refreshes) affecting catalogue variants. */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';

export interface SourceChangeItem{
 readonly id:number;readonly source:'cftr2'|'clinvar';readonly variantId:number;readonly variantName:string;
 readonly catalogueValue:string|null;readonly kind:'reclassified'|'removed'|'review_changed';
 readonly oldValue:string|null;readonly newValue:string|null;readonly fromSnapshot:string|null;readonly toSnapshot:string;
}
export class SourceChangesError extends Error{constructor(readonly kind:'forbidden'|'not-found'|'unavailable',message:string){super(message);this.name='SourceChangesError';}}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=200)=>typeof v==='string'&&v.trim()&&v.length<=max?v.trim():null;
const date=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;

export function decodeSourceChanges(p:unknown):readonly SourceChangeItem[]{
 if(!Array.isArray(p)||p.length>300)throw new SourceChangesError('unavailable','Source changes could not be verified.');
 return Object.freeze(p.filter(isObj).flatMap(x=>{
  const id=x.id,vid=x.variant_id;
  const source=x.source==='cftr2'||x.source==='clinvar'?x.source:null;
  const kind=x.change_kind==='reclassified'||x.change_kind==='removed'||x.change_kind==='review_changed'?x.change_kind:null;
  const to=date(x.to_snapshot);
  if(typeof id!=='number'||!Number.isSafeInteger(id)||typeof vid!=='number'||!Number.isSafeInteger(vid)||!source||!kind||!to)return [];
  return [Object.freeze({id,source,variantId:vid,variantName:str(x.legacy_name)??'Unnamed variant',catalogueValue:str(x.catalogue_value),
   kind,oldValue:str(x.old_value),newValue:str(x.new_value),fromSnapshot:date(x.from_snapshot),toSnapshot:to})];
 }));
}
export interface SourceChangesClient{list():Promise<readonly SourceChangeItem[]>;acknowledge(id:number):Promise<void>}
export function createSourceChangesClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):SourceChangesClient{
 async function call(fn:string,body:Record<string,unknown>){
  const token=await session.getAccessToken();
  if(!token)throw new SourceChangesError('forbidden','Sign in with a research account.');
  let r:Response;
  try{r=await transport(new URL('/rest/v1/rpc/'+fn,config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});}
  catch{throw new SourceChangesError('unavailable','The source change service could not be reached.');}
  const payload:unknown=await r.json().catch(()=>null);
  if(!r.ok){const code=isObj(payload)?payload.code:null;
   if(code==='42501')throw new SourceChangesError('forbidden','Your research role does not allow this action.');
   if(code==='P0002')throw new SourceChangesError('not-found','This change was already acknowledged.');
   throw new SourceChangesError('unavailable','The source change service did not answer.');}
  return payload;
 }
 return {
  async list(){return decodeSourceChanges(await call('nfq_source_changes_worklist',{p_limit:300}));},
  async acknowledge(id){if(!Number.isSafeInteger(id)||id<=0)throw new SourceChangesError('not-found','Unknown change.');await call('nfq_source_change_acknowledge',{p_id:id});}
 };
}
export function configuredSourceChangesClient(session:Pick<AuthController,'getAccessToken'>|null|undefined):SourceChangesClient|null{
 if(!session)return null;const c=readConfigFromEnvironment();if(!c)return null;
 try{return createSourceChangesClient(c,session);}catch{return null;}
}

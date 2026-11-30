/** Administrator controls for usage measurement (nfq_usage_settings / nfq_usage_set). */
import type {ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';

export interface UsageSettings{
 readonly enabled:boolean;readonly retentionDays:number;readonly activatedAt:string|null;readonly updatedAt:string|null;
 readonly events:number;readonly firstEvent:string|null;
 readonly history:readonly {readonly at:string;readonly enabled:boolean}[];
}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
export function decodeUsageSettings(p:unknown):UsageSettings{
 if(!isObj(p)||typeof p.enabled!=='boolean')throw new Error('Usage settings could not be verified.');
 const str=(v:unknown)=>typeof v==='string'&&v.length<=40?v:null;
 return Object.freeze({enabled:p.enabled,retentionDays:typeof p.retentionDays==='number'?p.retentionDays:395,
  activatedAt:str(p.activatedAt),updatedAt:str(p.updatedAt),events:typeof p.events==='number'?p.events:0,firstEvent:str(p.firstEvent),
  history:Object.freeze((Array.isArray(p.history)?p.history:[]).filter(isObj).flatMap(h=>typeof h.at==='string'&&typeof h.enabled==='boolean'?[{at:h.at,enabled:h.enabled}]:[]).slice(0,10))});
}
export interface UsageAdminClient{settings():Promise<UsageSettings>;set(enabled:boolean,retentionDays:number,note:string):Promise<void>}
export function createUsageAdminClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):UsageAdminClient{
 async function rpc(fn:string,body:Record<string,unknown>){
  const token=await session.getAccessToken();if(!token)throw new Error('Administrator access is required.');
  const r=await transport(new URL('/rest/v1/rpc/'+fn,config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});
  const payload:unknown=await r.json().catch(()=>null);
  if(!r.ok)throw new Error(isObj(payload)&&payload.code==='42501'?'Administrator access is required.':'The setting could not be changed.');
  return payload;
 }
 return {
  async settings(){return decodeUsageSettings(await rpc('nfq_usage_settings',{}));},
  async set(enabled,retentionDays,note){await rpc('nfq_usage_set',{p_enabled:enabled,p_retention_days:retentionDays,p_note:note||null});}
 };
}

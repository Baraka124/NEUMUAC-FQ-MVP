// Spain: SNS financing of each modulator regimen (public.nfq_es_financing), as the Ministry of
// Health published it. Shown beside the EU decision; it never changes that decision.
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import {REGIMEN_SHORT,type LabelStatus,type RegimenId} from './genotypeAnswer';

export interface EsFinancing{
 readonly regimenId:RegimenId;readonly product:string;readonly scope:string;readonly ages:string;
 readonly outside:string|null;readonly conditions:string;readonly decision:string;
 readonly sourceLabel:string;readonly sourceUrl:string;readonly checkedOn:string;
}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=400)=>typeof v==='string'&&v.length>0&&v.length<=max?v:null;

export function decodeEsFinancing(raw:unknown):ReadonlyMap<RegimenId,EsFinancing>{
 if(!Array.isArray(raw))throw new Error('The Spanish financing data could not be verified.');
 const out=new Map<RegimenId,EsFinancing>();
 for(const r of raw){
  if(!isObj(r)||typeof r.regimenId!=='string'||!(r.regimenId in REGIMEN_SHORT))continue;
  const product=str(r.product,120),scope=str(r.scope),ages=str(r.ages,60),conditions=str(r.conditions),decision=str(r.decision),
   sourceLabel=str(r.sourceLabel,200),sourceUrl=str(r.sourceUrl,300),checkedOn=str(r.checkedOn,10);
  if(!product||!scope||!ages||!conditions||!decision||!sourceLabel||!sourceUrl||!sourceUrl.startsWith('https://')||!checkedOn)continue;
  out.set(r.regimenId as RegimenId,Object.freeze({regimenId:r.regimenId as RegimenId,product,scope,ages,outside:str(r.outside),conditions,decision,sourceLabel,sourceUrl,checkedOn}));
 }
 return out;
}

export async function fetchEsFinancing(config:ReadOnlyConfig,signal?:AbortSignal,transport:typeof fetch=fetch):Promise<ReadonlyMap<RegimenId,EsFinancing>>{
 const url=new URL('/rest/v1/rpc/nfq_es_financing',config.endpoint);
 const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:signal??null,
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,Accept:'application/json'}});
 if(!r.ok)throw new Error('The Spanish financing data is unavailable.');
 return decodeEsFinancing(await r.json());
}
export function configuredEsFinancing(){const c=readConfigFromEnvironment();return c?(signal?:AbortSignal)=>fetchEsFinancing(c,signal):null;}

export type SnsTone='yes'|'no'|'maybe';
/** One line for the page and the PDF, so both always say the same thing. Follows the EU decision. */
export function snsLine(f:EsFinancing,eu:LabelStatus):{tone:SnsTone;text:string}{
 if(eu==='eligible')return {tone:'yes',text:'Financed by the SNS, '+f.ages+'. '+(f.outside?f.outside+' ':'')+f.conditions};
 if(eu==='not_eligible')return {tone:'no',text:'Not financed for this genotype: it is outside the EU authorisation.'};
 return {tone:'maybe',text:'Financed '+f.ages+' only where the EU authorisation applies: '+f.scope};
}

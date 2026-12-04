// Before starting: the checks each EU product information asks for (public.nfq_smpc_safety), per
// regimen, with their SmPC section, plus the ECFS standards that apply to every modulator.
// Text only; nothing about the patient is asked or stored.
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import {REGIMEN_SHORT,type RegimenId} from './genotypeAnswer';

export type SafetyTopic='cyp3a_moderate'|'cyp3a_strong'|'cyp3a_inducers'|'grapefruit'|'hepatic_mild'|'hepatic_moderate'|'hepatic_severe'|
 'liver_monitoring'|'liver_interrupt'|'dosing'|'renal'|'eyes'|'respiratory'|'blood_pressure'|'drug_history'|'follow_up';
export const TOPIC_LABEL:Readonly<Record<SafetyTopic,string>>=Object.freeze({
 cyp3a_moderate:'Moderate CYP3A inhibitors',cyp3a_strong:'Strong CYP3A inhibitors',cyp3a_inducers:'CYP3A inducers',grapefruit:'Grapefruit',
 hepatic_mild:'Mild hepatic impairment',hepatic_moderate:'Moderate hepatic impairment',hepatic_severe:'Severe hepatic impairment',
 liver_monitoring:'Liver tests',liver_interrupt:'When to interrupt',dosing:'How it is taken',renal:'Renal impairment',eyes:'Eyes (children)',
 respiratory:'Respiratory events',blood_pressure:'Blood pressure',drug_history:'Drug history',follow_up:'Follow-up'});
export const TOPIC_GROUPS:readonly {readonly title:string;readonly topics:readonly SafetyTopic[]}[]=Object.freeze([
 {title:'Interactions',topics:['cyp3a_moderate','cyp3a_strong','cyp3a_inducers','grapefruit']},
 {title:'Liver',topics:['liver_monitoring','liver_interrupt','hepatic_mild','hepatic_moderate','hepatic_severe']},
 {title:'Other checks',topics:['dosing','renal','eyes','respiratory','blood_pressure']}]);

export interface SafetyItem{readonly topic:SafetyTopic;readonly recommendation:string;readonly section:string;readonly sourceLabel:string;readonly sourceUrl:string}
export interface SafeStart{readonly byRegimen:ReadonlyMap<RegimenId,readonly SafetyItem[]>;readonly general:readonly SafetyItem[];readonly checkedOn:string}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=600)=>typeof v==='string'&&v.length>0&&v.length<=max?v:null;
const SOURCE=/^https:\/\/(www\.ema\.europa\.eu|eprints\.soton\.ac\.uk)\//;

export function decodeSafeStart(raw:unknown):SafeStart{
 if(!Array.isArray(raw))throw new Error('The product information checks could not be verified.');
 const by=new Map<RegimenId,SafetyItem[]>();const general:SafetyItem[]=[];let checkedOn='';
 for(const r of raw){
  if(!isObj(r)||typeof r.topic!=='string'||!(r.topic in TOPIC_LABEL))continue;
  const recommendation=str(r.recommendation),section=str(r.section,60),sourceLabel=str(r.sourceLabel,200),sourceUrl=str(r.sourceUrl,300);
  if(!recommendation||!section||!sourceLabel||!sourceUrl||!SOURCE.test(sourceUrl))continue;
  const item=Object.freeze({topic:r.topic as SafetyTopic,recommendation,section,sourceLabel,sourceUrl});
  checkedOn=str(r.checkedOn,10)??checkedOn;
  if(r.regimenId==='all')general.push(item);
  else if(typeof r.regimenId==='string'&&r.regimenId in REGIMEN_SHORT){const k=r.regimenId as RegimenId;by.set(k,[...(by.get(k)??[]),item]);}
 }
 return Object.freeze({byRegimen:by,general:Object.freeze(general),checkedOn});
}
/** The items of one regimen in display order, grouped; empty groups are left out. */
export function grouped(items:readonly SafetyItem[]):{title:string;items:SafetyItem[]}[]{
 return TOPIC_GROUPS.map(g=>({title:g.title,items:g.topics.flatMap(t=>items.filter(i=>i.topic===t))})).filter(g=>g.items.length>0);
}
export async function fetchSafeStart(config:ReadOnlyConfig,signal?:AbortSignal,transport:typeof fetch=fetch):Promise<SafeStart>{
 const url=new URL('/rest/v1/rpc/nfq_smpc_safety',config.endpoint);
 const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:signal??null,
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,Accept:'application/json'}});
 if(!r.ok)throw new Error('The product information checks are unavailable.');
 return decodeSafeStart(await r.json());
}
export function configuredSafeStart(){const c=readConfigFromEnvironment();return c?(signal?:AbortSignal)=>fetchSafeStart(c,signal):null;}

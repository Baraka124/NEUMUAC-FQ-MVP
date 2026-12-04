/**
 * Age check: for one age, per medicine, whether it is within the EU authorised age, the
 * formulation for that age (EU product information) and whether it is within the Spanish (SNS)
 * financing window. public.nfq_age_check holds the rule; the age is sent once and stored nowhere.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import {REGIMEN_SHORT,type RegimenId,type LabelAnswer} from './genotypeAnswer';

export type AgeWindow='within'|'below'|'above';
export interface AgeRow{
 readonly regimenId:RegimenId;readonly euFromMonths:number;readonly euAge:'within'|'below';
 readonly formulation:{readonly text:string;readonly source:string;readonly url:string}|null;
 readonly snsAge:AgeWindow|null;readonly snsFromMonths:number|null;readonly snsToMonths:number|null;
}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const int=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
const s=(v:unknown,max=400)=>typeof v==='string'&&v.length<=max?v:null;

/** Years and months as typed into the form, to months; null when not a valid age. */
export function toMonths(years:string,months:string):number|null{
 const y=years.trim()===''?0:Number(years),m=months.trim()===''?0:Number(months);
 if(years.trim()===''&&months.trim()==='')return null;
 if(!Number.isInteger(y)||!Number.isInteger(m)||y<0||y>120||m<0||m>11)return null;
 return y*12+m;
}
export function ageLabel(months:number):string{
 if(months<12)return months+(months===1?' month':' months');
 const y=Math.floor(months/12),m=months%12;
 return y+(y===1?' year':' years')+(m?' '+m+(m===1?' month':' months'):'');
}

export function decodeAgeCheck(raw:unknown):ReadonlyMap<RegimenId,AgeRow>{
 if(!Array.isArray(raw))throw new Error('The age check could not be verified.');
 const out=new Map<RegimenId,AgeRow>();
 for(const r of raw){
  if(!isObj(r)||typeof r.regimenId!=='string'||!(r.regimenId in REGIMEN_SHORT))continue;
  const from=int(r.euFromMonths);if(from===null||(r.euAge!=='within'&&r.euAge!=='below'))continue;
  const f=isObj(r.formulation)&&s(r.formulation.text)&&s(r.formulation.source,200)&&s(r.formulation.url,300)?
   Object.freeze({text:r.formulation.text as string,source:r.formulation.source as string,url:r.formulation.url as string}):null;
  const sns=r.snsAge==='within'||r.snsAge==='below'||r.snsAge==='above'?r.snsAge:null;
  out.set(r.regimenId as RegimenId,Object.freeze({regimenId:r.regimenId as RegimenId,euFromMonths:from,euAge:r.euAge,formulation:f,
   snsAge:sns,snsFromMonths:int(r.snsFromMonths),snsToMonths:int(r.snsToMonths)}));
 }
 if(!out.size)throw new Error('The age check could not be verified.');
 return out;
}

/** One line under the EU decision, combining the genotype decision with the age. */
export function ageLine(row:AgeRow,eu:LabelAnswer['status'],months:number):{tone:'yes'|'no'|'maybe';text:string}{
 const at='At '+ageLabel(months)+': ';
 if(row.euAge==='below')return {tone:'no',text:at+'below the authorised age (from '+ageLabel(row.euFromMonths)+').'};
 const form=row.formulation?row.formulation.text:'';
 if(eu!=='eligible')return {tone:'maybe',text:at+'within the authorised age. '+form};
 const sns=row.snsAge==='below'?' Not yet in the SNS financing (from '+ageLabel(row.snsFromMonths??0)+').'
  :row.snsAge==='above'?' Past the SNS financing window (up to '+ageLabel((row.snsToMonths??1)-1)+').':'';
 return {tone:row.snsAge&&row.snsAge!=='within'?'maybe':'yes',text:at+'within the authorised age. '+form+sns};
}

export async function fetchAgeCheck(config:ReadOnlyConfig,months:number,signal?:AbortSignal,transport:typeof fetch=fetch):Promise<ReadonlyMap<RegimenId,AgeRow>>{
 if(!Number.isInteger(months)||months<0||months>1440)throw new Error('Enter an age from 0 months to 120 years.');
 const url=new URL('/rest/v1/rpc/nfq_age_check',config.endpoint);url.searchParams.set('p_age_months',String(months));
 const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:signal??null,
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,Accept:'application/json'}});
 if(!r.ok)throw new Error('The age check is unavailable.');
 return decodeAgeCheck(await r.json());
}
export function configuredAgeCheck(){const c=readConfigFromEnvironment();return c?(m:number,signal?:AbortSignal)=>fetchAgeCheck(c,m,signal):null;}

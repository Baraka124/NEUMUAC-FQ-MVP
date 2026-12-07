// Evidence passport: every official source the platform holds for one allele, as the server
// returns it (public.nfq_allele_evidence). Facts with their source; no verdict is drawn here.
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';

export type LabResponse='responsive'|'borderline'|'non_responsive';
export interface AllelePassport{
 readonly variantId:number;
 readonly kalydecoEu:string|null;
 readonly symkeviEu:string|null;
 readonly alyftrekEu:Readonly<{name:string;clinical:boolean;nonCanonicalSplice:boolean;complex:boolean;hbe:boolean}>|null;
 readonly kalydecoUs:string|null;
 readonly classI:Readonly<{group:string;meaning:string}>|null;
 readonly lab:Readonly<{name:string;response:LabResponse;spliceFlag:boolean}>|null;
 /** Response observed in people (Burgel 2024, Table 4), only after a clinician has approved the record. */
 readonly observed:readonly ObservedResponse[];
}
export type ObservedCategory='responsive'|'probably_responsive'|'probably_non_responsive'|'non_responsive'|'inconclusive';
export interface ObservedResponse{readonly regimen:string;readonly category:ObservedCategory;readonly n:number|null;readonly printedName:string;readonly complex:boolean;readonly citation:string;readonly locator:string;readonly url:string}
const OBSERVED:readonly ObservedCategory[]=['responsive','probably_responsive','probably_non_responsive','non_responsive','inconclusive'];
function observedOf(v:unknown):readonly ObservedResponse[]{
 if(!Array.isArray(v))return Object.freeze([]);
 return Object.freeze(v.flatMap(o=>{
  if(!isObj(o))return [];
  const regimen=str(o.regimen,40),printedName=str(o.printedName,200),citation=str(o.citation,200),locator=str(o.locator,60),url=str(o.url,300);
  const n=o.n===1||o.n===2?o.n:null;
  if(!regimen||!printedName||!citation||!locator||!url||!/^https:\/\/doi\.org\//.test(url)||!OBSERVED.includes(o.category as ObservedCategory))return [];
  // 1-2 people are printed only for the "probably" categories; anything else is not what the source says.
  if((o.category==='probably_responsive'||o.category==='probably_non_responsive')!==(n!==null))return [];
  return [Object.freeze({regimen,category:o.category as ObservedCategory,n,printedName,complex:o.complex===true,citation,locator,url})];
 }));
}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=120)=>typeof v==='string'&&v.length>0&&v.length<=max?v:null;
const first=(v:unknown)=>Array.isArray(v)&&isObj(v[0])?v[0]:null;
const LAB:readonly LabResponse[]=['responsive','borderline','non_responsive'];

export function decodePassport(raw:unknown,variantId:number):AllelePassport{
 if(!isObj(raw)||!isObj(raw.allele)||raw.allele.id!==variantId)throw new Error('The evidence passport could not be verified.');
 const eu=isObj(raw.euLabels)?raw.euLabels:{},us=isObj(raw.usLabels)?raw.usLabels:{};
 const t4=first(eu.alyftrekTable4),c1=isObj(raw.classI)?raw.classI:{},lab=first(isObj(raw.laboratory)?raw.laboratory.bihler2026:null);
 return Object.freeze({
  variantId,
  kalydecoEu:str(eu.kalydecoMonotherapy),
  symkeviEu:str(eu.symkeviSecondAllele),
  alyftrekEu:t4&&str(t4.name)?Object.freeze({name:t4.name as string,clinical:t4.clinical===true,nonCanonicalSplice:t4.nonCanonicalSplice===true,complex:t4.complex===true,hbe:t4.hbe===true}):null,
  kalydecoUs:str(us.kalydecoTable3),
  classI:c1.listed===true&&str(c1.meaning,200)?Object.freeze({group:str(c1.group,4)??'',meaning:c1.meaning as string}):null,
  lab:lab&&str(lab.name)&&LAB.includes(lab.response as LabResponse)?Object.freeze({name:lab.name as string,response:lab.response as LabResponse,spliceFlag:lab.spliceFlag===true}):null,
  observed:observedOf(raw.observedResponse)
 });
}

export async function fetchPassport(config:ReadOnlyConfig,variantId:number,signal?:AbortSignal,transport:typeof fetch=fetch):Promise<AllelePassport>{
 const url=new URL('/rest/v1/rpc/nfq_allele_evidence',config.endpoint);
 url.searchParams.set('p_variant',String(variantId));
 const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:signal??null,
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,Accept:'application/json'}});
 if(!r.ok)throw new Error('The evidence passport is unavailable.');
 return decodePassport(await r.json(),variantId);
}

/** Plain-language lines, shared by the page and the PDF so the two always say the same thing. */
export const LAB_TEXT:Readonly<Record<LabResponse,string>>=Object.freeze({responsive:'Responsive',borderline:'Borderline',non_responsive:'Non-responsive'});
export function euLabelText(p:AllelePassport):string{
 const parts:string[]=[];
 if(p.kalydecoEu)parts.push('Kalydeco monotherapy');
 if(p.symkeviEu)parts.push('Symkevi (with F508del)');
 if(p.alyftrekEu)parts.push('Alyftrek Table 4'+(p.alyftrekEu.clinical?' · clinical data':p.alyftrekEu.hbe?' · ETI clinical + HBE data':p.alyftrekEu.nonCanonicalSplice?' · extrapolated (splice)':' · in vitro data'));
 return parts.length?parts.join('; '):'Not named in the EU texts held';
}
export const classIText=(p:AllelePassport)=>p.classI?p.classI.meaning:'Not on the list';
export const labText=(p:AllelePassport)=>p.lab?LAB_TEXT[p.lab.response]+' in vitro'+(p.lab.spliceFlag?' (may affect splicing)':''):'Not tested in the study';
/** One line per approved record; null when nothing has been approved, so the row is not shown at all. */
export function observedText(p:AllelePassport,lang:'en'|'es'='en'):string|null{
 if(!p.observed.length)return null;
 return p.observed.map(o=>(o.regimen==='eti'?'ETI':o.regimen)+' · '+observedCategoryText(o,lang)).join('; ');
}
export function observedCategoryText(o:Pick<ObservedResponse,'category'|'n'>,lang:'en'|'es'='en'):string{
 const n=o.n??0;
 if(lang==='es')switch(o.category){
  case 'responsive':return 'con respuesta (3 o más personas respondieron)';
  case 'probably_responsive':return `probablemente con respuesta (${n} ${n===1?'persona respondió':'personas respondieron'})`;
  case 'probably_non_responsive':return `probablemente sin respuesta (${n} ${n===1?'persona no respondió':'personas no respondieron'})`;
  case 'non_responsive':return 'sin respuesta (3 o más personas no respondieron)';
  default:return 'no concluyente';
 }
 switch(o.category){
  case 'responsive':return 'responsive (3 or more people responded)';
  case 'probably_responsive':return `probably responsive (${n} ${n===1?'person':'people'} responded)`;
  case 'probably_non_responsive':return `probably non-responsive (${n} ${n===1?'person':'people'} did not respond)`;
  case 'non_responsive':return 'non-responsive (3 or more people did not respond)';
  default:return 'inconclusive';
 }
}
export const OBSERVED_SOURCE='Observed response: Burgel PR et al., Lancet Respir Med 2024;12(11):888-900, Table 4 (French compassionate programme), shown only after clinical review by the team.';
export const OBSERVED_SOURCE_ES='Respuesta observada: Burgel PR et al., Lancet Respir Med 2024;12(11):888-900, tabla 4 (programa compasivo francés); se muestra solo tras revisión clínica del equipo.';
export const PASSPORT_SOURCES='EU: EMA product information (Kalydeco and Symkevi SmPC 4.1, Alyftrek SmPC 5.1 Table 4), checked 3 Dec 2026. Class I: Burgel PR et al., eClinicalMedicine 2025;88:103476. Laboratory: Bihler H et al., J Cyst Fibros 2026, doi:10.1016/j.jcf.2026.08.010 (FRT cells, vanzacaftor/tezacaftor/ivacaftor).';
export function configuredPassport(){const c=readConfigFromEnvironment();return c?(id:number,signal?:AbortSignal)=>fetchPassport(c,id,signal):null;}

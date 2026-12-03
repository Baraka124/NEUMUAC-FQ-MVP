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
  lab:lab&&str(lab.name)&&LAB.includes(lab.response as LabResponse)?Object.freeze({name:lab.name as string,response:lab.response as LabResponse,spliceFlag:lab.spliceFlag===true}):null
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
export const PASSPORT_SOURCES='EU: EMA product information (Kalydeco and Symkevi SmPC 4.1, Alyftrek SmPC 5.1 Table 4), checked 3 Dec 2026. Class I: Burgel PR et al., eClinicalMedicine 2025;88:103476. Laboratory: Bihler H et al., J Cyst Fibros 2026, doi:10.1016/j.jcf.2026.08.010 (FRT cells, vanzacaftor/tezacaftor/ivacaftor).';
export function configuredPassport(){const c=readConfigFromEnvironment();return c?(id:number,signal?:AbortSignal)=>fetchPassport(c,id,signal):null;}

import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';

/**
 * NFQ-025 — genotype interpretation computed by the database function
 * public.nfq_genotype_interpret (rule version 'original-ef2d371'), a faithful
 * port of the original computeCompoundHetVerdict + MODULATOR_MAP. Verified
 * against the original JavaScript over every variant pair (tools/validation/
 * genotype-verdict). Output is rule matching for MDT review, not a prescription.
 */
export const REGIMEN_NAMES=Object.freeze(['Trikafta (ETI)','Kalydeco (IVA)','Symdeko (TEZ/IVA)','Orkambi (LUM/IVA)','Alyftrek (VNZ/TEZ/D-IVA)'] as const);
export type RegimenName=typeof REGIMEN_NAMES[number];
export type VerdictCategory='eti_candidate'|'eti_confirm'|'alyftrek_only'|'alternative'|'none';
const CATEGORIES:readonly VerdictCategory[]=['eti_candidate','eti_confirm','alyftrek_only','alternative','none'];

export interface RegimenMatch{readonly name:RegimenName;readonly eligible:boolean;readonly requiresMdtConfirmation:boolean}
export interface InterpretedAllele{
 readonly id:string;readonly legacyName:string|null;readonly proteinName:string|null;
 readonly functionalClass:string;readonly classSubtype:string;
 readonly etiPrediction:string;readonly etiEvidenceTier:string;
 readonly alyftrekPrediction:string;readonly alyftrekEvidenceTier:string;
 readonly onOriginalEtiLabelList:boolean;readonly onOriginalIvacaftorList:boolean;
}
export interface GenotypeVerdict{
 readonly ruleVersion:string;
 readonly category:VerdictCategory;
 readonly label:string;
 readonly regimens:readonly RegimenMatch[];
 readonly dominantAllele:1|2;
 readonly responsiveAllele:1|2|null;
 readonly flags:{
  readonly trikaftaEligible:boolean;readonly alyftrekEligible:boolean;readonly alyftrekOnlyEligible:boolean;
  readonly alyftrekExpansionMutation:boolean;readonly anyEligible:boolean;readonly eligibilityUncertain:boolean;
  readonly hasUnknownEti:boolean;readonly eti1Unknown:boolean;readonly eti2Unknown:boolean;
  readonly hasExceptionalClassI:boolean;readonly bothSameClass:boolean;readonly etiMismatch:boolean;
 };
 readonly alleles:readonly [InterpretedAllele,InterpretedAllele];
 readonly phaseAssumed:'trans';
 readonly computedAt:string;
 readonly notice:string;
}

export class GenotypeInterpretationError extends Error{
 constructor(readonly kind:'invalid'|'not-found'|'unavailable',message:string){super(message);this.name='GenotypeInterpretationError';}
}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
function bool(o:Record<string,unknown>,k:string):boolean{
 if(typeof o[k]!=='boolean')throw new GenotypeInterpretationError('unavailable','Interpretation response could not be verified.');
 return o[k] as boolean;
}
function str(o:Record<string,unknown>,k:string,max=200):string{
 const v=o[k];
 if(typeof v!=='string'||v.length>max)throw new GenotypeInterpretationError('unavailable','Interpretation response could not be verified.');
 return v;
}
function optStr(o:Record<string,unknown>,k:string):string|null{
 const v=o[k];
 if(v===null||v===undefined)return null;
 if(typeof v!=='string'||v.length>200)throw new GenotypeInterpretationError('unavailable','Interpretation response could not be verified.');
 return v;
}
function allele(v:unknown):InterpretedAllele{
 if(!isObj(v))throw new GenotypeInterpretationError('unavailable','Interpretation response could not be verified.');
 const id=v.id;
 if(!(typeof id==='number'&&Number.isSafeInteger(id)&&id>0))throw new GenotypeInterpretationError('unavailable','Interpretation response could not be verified.');
 return Object.freeze({
  id:String(id),legacyName:optStr(v,'legacyName'),proteinName:optStr(v,'proteinName'),
  functionalClass:str(v,'cls',20),classSubtype:str(v,'sub',40),
  etiPrediction:str(v,'eti',40),etiEvidenceTier:str(v,'etiTier',40),
  alyftrekPrediction:str(v,'aly',40),alyftrekEvidenceTier:str(v,'alyTier',40),
  onOriginalEtiLabelList:bool(v,'onLabel'),onOriginalIvacaftorList:bool(v,'iva'),
 });
}

export function decodeGenotypeVerdict(payload:unknown):GenotypeVerdict{
 if(!isObj(payload))throw new GenotypeInterpretationError('unavailable','Interpretation response could not be verified.');
 const p=payload;
 const category=p.category;
 if(!CATEGORIES.includes(category as VerdictCategory))throw new GenotypeInterpretationError('unavailable','Interpretation response could not be verified.');
 if(!Array.isArray(p.regimens)||p.regimens.length!==REGIMEN_NAMES.length)throw new GenotypeInterpretationError('unavailable','Interpretation response could not be verified.');
 const regimens=p.regimens.map((r,i)=>{
  if(!isObj(r)||r.name!==REGIMEN_NAMES[i])throw new GenotypeInterpretationError('unavailable','Interpretation response could not be verified.');
  return Object.freeze({name:REGIMEN_NAMES[i],eligible:bool(r,'eligible'),requiresMdtConfirmation:bool(r,'requiresMdtConfirmation')});
 });
 const dom=p.dominantAllele,resp=p.responsiveAllele;
 if(dom!==1&&dom!==2)throw new GenotypeInterpretationError('unavailable','Interpretation response could not be verified.');
 if(resp!==1&&resp!==2&&resp!==null&&resp!==undefined)throw new GenotypeInterpretationError('unavailable','Interpretation response could not be verified.');
 if(p.phaseAssumed!=='trans')throw new GenotypeInterpretationError('unavailable','Interpretation response could not be verified.');
 const flags=Object.freeze({
  trikaftaEligible:bool(p,'trikaftaEligible'),alyftrekEligible:bool(p,'alyftrekEligible'),alyftrekOnlyEligible:bool(p,'alyftrekOnlyEligible'),
  alyftrekExpansionMutation:bool(p,'alyftrekExpansionMutation'),anyEligible:bool(p,'anyEligible'),eligibilityUncertain:bool(p,'eligibilityUncertain'),
  hasUnknownEti:bool(p,'hasUnknownEti'),eti1Unknown:bool(p,'eti1Unknown'),eti2Unknown:bool(p,'eti2Unknown'),
  hasExceptionalClassI:bool(p,'hasExceptionalClassI'),bothSameClass:bool(p,'bothSameClass'),etiMismatch:bool(p,'etiMismatch'),
 });
 return Object.freeze({
  ruleVersion:str(p,'ruleVersion',40),category:category as VerdictCategory,label:str(p,'label',80),
  regimens:Object.freeze(regimens),dominantAllele:dom,responsiveAllele:resp??null,flags,
  alleles:Object.freeze([allele(p.allele1),allele(p.allele2)]) as readonly [InterpretedAllele,InterpretedAllele],
  phaseAssumed:'trans',computedAt:str(p,'computedAt',60),notice:str(p,'notice',300),
 });
}

export interface GenotypeInterpretationClient{
 interpret(first:string,second:string,signal?:AbortSignal):Promise<GenotypeVerdict>;
}

const ID=/^[1-9]\d{0,17}$/;
export function createGenotypeInterpretationClient(
 config:ReadOnlyConfig,getAccessToken:()=>Promise<string|null>=async()=>null,transport:typeof fetch=fetch
):GenotypeInterpretationClient{
 const endpoint=new URL(config.endpoint);
 if(endpoint.protocol!=='https:'&&endpoint.hostname!=='127.0.0.1'&&endpoint.hostname!=='localhost')throw new Error('Interpretation endpoint must use HTTPS');
 return {
  async interpret(first,second,signal){
   if(!ID.test(first)||!ID.test(second))throw new GenotypeInterpretationError('invalid','Select two recorded variants.');
   const token=(await getAccessToken())||config.publishableKey;
   let response:Response;
   try{
    response=await transport(new URL('/rest/v1/rpc/nfq_genotype_interpret',endpoint).toString(),{
     method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal,
     headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},
     body:JSON.stringify({p_allele1:Number(first),p_allele2:Number(second)}),
    });
   }catch(error){
    if(signal?.aborted)throw error;
    throw new GenotypeInterpretationError('unavailable','The interpretation service could not be reached.');
   }
   let payload:unknown=null;
   try{payload=await response.json();}catch{payload=null;}
   if(!response.ok){
    const code=isObj(payload)?payload.code:null;
    if(code==='P0002')throw new GenotypeInterpretationError('not-found','One of the selected variants is no longer recorded.');
    if(code==='22023')throw new GenotypeInterpretationError('invalid','Select two recorded variants.');
    throw new GenotypeInterpretationError('unavailable','The interpretation service did not answer.');
   }
   return decodeGenotypeVerdict(payload);
  },
 };
}

export function configuredGenotypeInterpretationClient(getAccessToken?:()=>Promise<string|null>):GenotypeInterpretationClient|null{
 const config=readConfigFromEnvironment();
 return config?createGenotypeInterpretationClient(config,getAccessToken):null;
}

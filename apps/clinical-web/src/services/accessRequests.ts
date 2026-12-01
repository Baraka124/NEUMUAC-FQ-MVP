/**
 * Access requests from outside researchers (nfq_audit.access_requests).
 * Submitting is public and grants nothing; administrators approve or decline, and an
 * approval continues through the normal guest invitation, which proves the address.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';

export type Capability='read'|'contribute'|'review';
export type RequestStatus='pending'|'approved'|'declined'|'withdrawn';
export interface AccessRequestInput{
 readonly email:string;readonly fullName:string;readonly institution:string;readonly purpose:string;
 readonly capability:Capability;readonly position?:string;readonly country?:string;readonly orcid?:string;
 readonly language:'en'|'es';readonly website?:string;
}
export interface AccessRequest{
 readonly id:number;readonly email:string;readonly fullName:string;readonly institution:string;readonly position:string|null;
 readonly country:string|null;readonly orcid:string|null;readonly capability:Capability;readonly purpose:string|null;readonly language:'en'|'es';
 readonly status:RequestStatus;readonly createdAt:string;readonly decidedAt:string|null;readonly decisionNote:string|null;
 readonly invitation:{readonly status:string;readonly at:string}|null;readonly hasAccount:boolean;
}
export class AccessRequestError extends Error{
 constructor(readonly kind:'invalid'|'busy'|'forbidden'|'not-pending'|'unavailable',message:string){super(message);this.name='AccessRequestError';}
}

const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ORCID=/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
/** The research purpose is optional (1 Dec 2026); when given it is capped at PURPOSE_MAX. */
export const PURPOSE_MAX=1200;
/** Same rules as the database checks, so the form can explain before sending. */
export function validateAccessRequest(i:AccessRequestInput):Partial<Record<keyof AccessRequestInput,string>>{
 const e:Partial<Record<keyof AccessRequestInput,string>>={};
 const email=i.email.trim().toLowerCase();
 if(email.length<6||email.length>254||!EMAIL.test(email)||email.includes('..'))e.email='Enter a valid institutional email address.';
 if(i.fullName.trim().length<2||i.fullName.trim().length>120)e.fullName='Enter your full name.';
 if(i.institution.trim().length<2||i.institution.trim().length>160)e.institution='Enter your institution.';
 if(i.purpose.trim().length>PURPOSE_MAX)e.purpose=`Keep the purpose under ${PURPOSE_MAX} characters.`;
 if(i.orcid&&i.orcid.trim()&&!ORCID.test(i.orcid.trim().toUpperCase()))e.orcid='ORCID iDs look like 0000-0002-1825-0097.';
 if((i.position??'').length>120)e.position='Keep this under 120 characters.';
 if((i.country??'').length>80)e.country='Keep this under 80 characters.';
 return e;
}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const s=(v:unknown,max=1200)=>typeof v==='string'&&v.length<=max?v:null;
export function decodeAccessRequests(p:unknown):readonly AccessRequest[]{
 if(!Array.isArray(p)||p.length>200)throw new AccessRequestError('unavailable','Access requests could not be verified.');
 return Object.freeze(p.filter(isObj).flatMap(r=>{
  if(typeof r.id!=='number'||!s(r.email,254)||!s(r.fullName,120)||!s(r.institution,160)||!s(r.createdAt,40))return [];
  if(!['read','contribute','review'].includes(String(r.capability))||!['pending','approved','declined','withdrawn'].includes(String(r.status)))return [];
  const inv=isObj(r.invitation)&&s(r.invitation.status,20)&&s(r.invitation.at,40)?{status:r.invitation.status as string,at:r.invitation.at as string}:null;
  return [Object.freeze({id:r.id,email:r.email as string,fullName:r.fullName as string,institution:r.institution as string,
   position:s(r.position,120),country:s(r.country,80),orcid:typeof r.orcid==='string'&&ORCID.test(r.orcid)?r.orcid:null,
   capability:r.capability as Capability,purpose:typeof r.purpose==='string'&&r.purpose.trim()?s(r.purpose):null,language:r.language==='es'?'es':'en',
   status:r.status as RequestStatus,createdAt:r.createdAt as string,decidedAt:s(r.decidedAt,40),decisionNote:s(r.decisionNote,600),
   invitation:inv,hasAccount:r.hasAccount===true})];
 }));
}

async function rpc(config:ReadOnlyConfig,fn:string,body:Record<string,unknown>,token:string|null,transport:typeof fetch):Promise<unknown>{
 let r:Response;
 try{r=await transport(new URL('/rest/v1/rpc/'+fn,config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+(token??config.publishableKey),'Content-Type':'application/json',Accept:'application/json'},
  body:JSON.stringify(body)});}
 catch{throw new AccessRequestError('unavailable','The access service could not be reached.');}
 const payload:unknown=await r.json().catch(()=>null);
 if(!r.ok){
  const code=isObj(payload)?payload.code:null;
  if(code==='53400')throw new AccessRequestError('busy','Too many requests right now. Please try again later.');
  if(code==='22023')throw new AccessRequestError('invalid','Some details could not be accepted. Check the form and try again.');
  if(code==='42501')throw new AccessRequestError('forbidden','Administrator access is required.');
  if(code==='P0002')throw new AccessRequestError('not-pending','This request has already been decided.');
  throw new AccessRequestError('unavailable','The access service did not answer.');
 }
 return payload;
}

export function submitAccessRequest(config:ReadOnlyConfig,i:AccessRequestInput,transport:typeof fetch=fetch):Promise<void>{
 return rpc(config,'nfq_access_request_submit',{p_email:i.email.trim().toLowerCase(),p_full_name:i.fullName.trim(),p_institution:i.institution.trim(),
  p_purpose:i.purpose.trim()||null,p_capability:i.capability,p_position:i.position?.trim()||null,p_country:i.country?.trim()||null,
  p_orcid:i.orcid?.trim().toUpperCase()||null,p_language:i.language,p_website:i.website??null},null,transport).then(()=>undefined);
}
export function configuredAccessRequestSubmit():((i:AccessRequestInput)=>Promise<void>)|null{
 const c=readConfigFromEnvironment();return c?i=>submitAccessRequest(c,i):null;
}

export interface AccessRequestAdminClient{
 list(status:'pending'|'all'):Promise<readonly AccessRequest[]>;
 decide(id:number,decision:'approved'|'declined',note?:string):Promise<void>;
}
export function createAccessRequestAdminClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):AccessRequestAdminClient{
 const token=async()=>{const t=await session.getAccessToken();if(!t)throw new AccessRequestError('forbidden','Administrator access is required.');return t;};
 return {
  async list(status){return decodeAccessRequests(await rpc(config,'nfq_access_requests_list',{p_status:status},await token(),transport));},
  async decide(id,decision,note){await rpc(config,'nfq_access_request_decide',{p_id:id,p_decision:decision,p_note:note??null},await token(),transport);}
 };
}
export const CAPABILITY_LABEL:Readonly<Record<Capability,string>>=Object.freeze({read:'Read and export',contribute:'Propose corrections',review:'Scientific review'});

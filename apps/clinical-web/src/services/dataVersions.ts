/**
 * Reproducibility: the data versions behind every answer, verification codes for saved PDFs,
 * and the record a code points to. Versions and verification are public (GET); issuing a code
 * needs a research account because the document content is kept.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import type {ExportDocument} from '../documents/model';

export interface DataVersions{
 readonly at:string;readonly catalogue:{readonly version:number;readonly since:string}|null;
 readonly cftr2:{readonly release:string;readonly label:string}|null;readonly clinvar:{readonly snapshot:string;readonly label:string}|null;
 readonly fdaTable6:string|null;readonly literature:{readonly run:number;readonly to:string}|null;readonly rules:Readonly<Record<string,string>>;
}
export interface IssuedDocument{readonly code:string;readonly sha256:string;readonly dataVersions:DataVersions;readonly issuedAt:string}
export interface VerifiedDocument extends IssuedDocument{readonly kind:string;readonly title:string;readonly content:ExportDocument|null;
 /** Issued content that is not a document layout, such as a change passport; decoded by its own reader. */
 readonly raw:unknown}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const s=(v:unknown,max=200)=>typeof v==='string'&&v.length<=max?v:null;
export const CODE=/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export function decodeVersions(p:unknown):DataVersions{
 if(!isObj(p)||!s(p.at,40))throw new Error('Data versions could not be verified.');
 const c=isObj(p.catalogue)&&typeof p.catalogue.version==='number'&&s(p.catalogue.since,40)?{version:p.catalogue.version,since:p.catalogue.since as string}:null;
 const c2=isObj(p.cftr2)&&s(p.cftr2.release,10)?{release:p.cftr2.release as string,label:s(p.cftr2.label,80)??''}:null;
 const cv=isObj(p.clinvar)&&s(p.clinvar.snapshot,10)?{snapshot:p.clinvar.snapshot as string,label:s(p.clinvar.label,80)??''}:null;
 const lit=isObj(p.literature)&&typeof p.literature.run==='number'&&s(p.literature.to,10)?{run:p.literature.run,to:p.literature.to as string}:null;
 const rules:Record<string,string>={};if(isObj(p.rules))for(const [k,v] of Object.entries(p.rules))if(s(v,60))rules[k]=v as string;
 return Object.freeze({at:p.at as string,catalogue:c,cftr2:c2,clinvar:cv,fdaTable6:s(p.fdaTable6,20),literature:lit,rules:Object.freeze(rules)});
}
const day=(iso:string)=>{const d=new Date(iso.length===10?iso+'T00:00:00Z':iso);return Number.isNaN(d.getTime())?iso:d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});};
/** One line for footers: "Catalogue v3 · CFTR2 30 Jan 2026 · ClinVar 30 Nov 2026 · FDA Table 6 rev. 03/2026". */
export function versionsLine(v:DataVersions):string{
 return [v.catalogue?'Catalogue v'+v.catalogue.version:null,v.cftr2?'CFTR2 '+day(v.cftr2.release):null,v.clinvar?'ClinVar '+day(v.clinvar.snapshot):null,
  v.fdaTable6?'FDA Table 6 rev. '+v.fdaTable6:null,v.literature?'Literature to '+day(v.literature.to):null].filter(Boolean).join(' · ');
}
export function verifyUrl(code:string,base=location.origin+location.pathname):string{return base.replace(/#.*$/,'')+'#/verify/'+code;}
/** The content that is kept and hashed: the document as shown, without the data file or stamp. */
export function documentContent(doc:ExportDocument):ExportDocument{
 const {dataFile:_d,stamp:_s,...rest}=doc;return rest as ExportDocument;
}

function headers(config:ReadOnlyConfig,token:string|null,json=false):Record<string,string>{
 return {apikey:config.publishableKey,Authorization:'Bearer '+(token??config.publishableKey),Accept:'application/json',...(json?{'Content-Type':'application/json'}:{})};
}
export async function fetchDataVersions(config:ReadOnlyConfig,signal?:AbortSignal,transport:typeof fetch=fetch):Promise<DataVersions>{
 const r=await transport(new URL('/rest/v1/rpc/nfq_data_versions',config.endpoint).toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:signal??null,headers:headers(config,null)});
 if(!r.ok)throw new Error('Data versions are unavailable.');
 return decodeVersions(await r.json());
}
export async function issueDocument(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,doc:ExportDocument,transport:typeof fetch=fetch):Promise<IssuedDocument|null>{
 const token=await session.getAccessToken();if(!token)return null;
 const r=await transport(new URL('/rest/v1/rpc/nfq_document_issue',config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
  headers:headers(config,token,true),body:JSON.stringify({p_kind:doc.kind,p_title:doc.title,p_content:documentContent(doc)})});
 if(!r.ok)return null;
 const p:unknown=await r.json().catch(()=>null);
 if(!isObj(p)||!s(p.code,14)||!CODE.test(p.code as string)||!s(p.sha256,64))return null;
 return Object.freeze({code:p.code as string,sha256:p.sha256 as string,dataVersions:decodeVersions(p.dataVersions),issuedAt:s(p.issuedAt,40)??''});
}
export async function verifyDocument(config:ReadOnlyConfig,code:string,transport:typeof fetch=fetch):Promise<VerifiedDocument|null>{
 const c=code.trim().toUpperCase();if(!CODE.test(c))return null;
 const url=new URL('/rest/v1/rpc/nfq_document_verify',config.endpoint);url.searchParams.set('p_code',c);
 const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',headers:headers(config,null)});
 if(!r.ok)throw new Error('The verification service did not answer.');
 const p:unknown=await r.json().catch(()=>null);
 if(!isObj(p)||p.code!==c)return null;
 const content=isObj(p.content)&&Array.isArray(p.content.blocks)&&s(p.content.title,300)?p.content as unknown as ExportDocument:null;
 return Object.freeze({code:c,sha256:s(p.sha256,64)??'',dataVersions:decodeVersions(p.dataVersions),issuedAt:s(p.issuedAt,40)??'',
  kind:s(p.kind,80)??'',title:s(p.title,300)??'',content,raw:content?null:p.content??null});
}
export function configuredReproducibility(){const c=readConfigFromEnvironment();return c;}

export interface VariantAsOf{
 readonly at:string;readonly versions:DataVersions;
 readonly catalogue:{readonly recorded:true;readonly version:number;readonly since:string;readonly reason:string;readonly content:Readonly<Record<string,unknown>>}|{readonly recorded:false;readonly note:string};
 readonly cftr2:{readonly listed:boolean;readonly release:string|null;readonly determination:string|null};
 readonly clinvar:{readonly listed:boolean;readonly snapshot:string|null;readonly classification:string|null;readonly stars:number|null};
}
export function decodeAsOf(p:unknown):VariantAsOf{
 if(!isObj(p)||!s(p.at,40)||!isObj(p.catalogue))throw new Error('The record could not be verified.');
 const c=p.catalogue;
 const catalogue=c.recorded===true&&typeof c.version==='number'&&isObj(c.content)
  ?{recorded:true as const,version:c.version,since:s(c.since,40)??'',reason:s(c.reason,200)??'',content:Object.freeze({...c.content})}
  :{recorded:false as const,note:s(c.note,300)??'Not recorded at that moment.'};
 const c2=isObj(p.cftr2)?p.cftr2:{},cv=isObj(p.clinvar)?p.clinvar:{};
 return Object.freeze({at:p.at as string,versions:decodeVersions(p.dataVersions),catalogue,
  cftr2:{listed:c2.listed===true,release:s(c2.release,10),determination:s(c2.determination,80)},
  clinvar:{listed:cv.listed===true,snapshot:s(cv.snapshot,10),classification:s(cv.classification,120),stars:typeof cv.stars==='number'?cv.stars:null}});
}
export async function fetchVariantAsOf(config:ReadOnlyConfig,variantId:string|number,at:Date,transport:typeof fetch=fetch):Promise<VariantAsOf>{
 const url=new URL('/rest/v1/rpc/nfq_variant_as_of',config.endpoint);
 url.searchParams.set('p_variant_id',String(variantId));url.searchParams.set('p_at',at.toISOString());
 const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',headers:headers(config,null)});
 if(!r.ok)throw new Error('The record history is unavailable.');
 return decodeAsOf(await r.json());
}

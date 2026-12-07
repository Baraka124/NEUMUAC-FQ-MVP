/**
 * Evidence requests (public.nfq_evidence_submit / _requests / _dossier): a member submits variants and
 * chooses what to know; the platform researches in the background and freezes a dated evidence dossier.
 * Everything shown here comes from that frozen dossier, with its source and the date it was checked.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import {decodePassport,euLabelText,labText,classIText,observedText,type AllelePassport} from './allelePassport';
import {inline,safeFilename,nowIso,type Block,type ExportDocument,type Inline} from '../documents/model';

export const MODULES=['official','labels','response','lab','papers','records','trials'] as const;
export type Module=typeof MODULES[number];
export const EXTERNAL:readonly Module[]=['papers','records','trials'];
export const MAX_VARIANTS=200;
export const MODULE_LABEL:Readonly<Record<'en'|'es',Readonly<Record<Module,string>>>>=Object.freeze({
 en:{official:'Official status & class',labels:'Label listings (EU · US)',response:'Observed response',lab:'Laboratory data',
  papers:'Published papers (PubMed)',records:'Preprints & other records (Europe PMC)',trials:'Clinical trials (ClinicalTrials.gov)'},
 es:{official:'Estado oficial y clase',labels:'Fichas técnicas (UE · EE. UU.)',response:'Respuesta observada',lab:'Datos de laboratorio',
  papers:'Artículos publicados (PubMed)',records:'Preprints y otros registros (Europe PMC)',trials:'Ensayos clínicos (ClinicalTrials.gov)'}});
export type RequestStatus='queued'|'running'|'ready'|'failed';
export interface RequestSummary{
 readonly id:number;readonly title:string|null;readonly modules:readonly Module[];readonly keepWatching:boolean;readonly status:RequestStatus;
 readonly total:number;readonly resolved:number;readonly createdAt:string;readonly finishedAt:string|null;readonly error:string|null;
 readonly progress:{readonly needed:number;readonly waiting:number}|null;
}
export interface Paper{readonly id:string;readonly title:string;readonly authors:string|null;readonly journal:string|null;readonly year:number|null;
 readonly kind:string;readonly doi:string|null;readonly url:string;readonly matchedName:string;readonly inTitle:boolean;readonly openAccessUrl:string|null;readonly source:'pubmed'|'europepmc'}
export interface Trial{readonly nctId:string;readonly title:string;readonly status:string;readonly open:boolean;readonly phases:readonly string[];
 readonly sponsor:string|null;readonly interventions:readonly string[];readonly lastUpdate:string|null;readonly resultsPosted:string|null;readonly url:string;readonly matchedName:string}
export interface ModuleResult<T>{readonly checkedAt:string;readonly error:string|null;readonly total:number;readonly notConfirmed:number;readonly searchUrl:string|null;readonly items:readonly T[]}
export interface Official{readonly cftr2:string|null;readonly cftr2Release:string|null;readonly clinvar:string|null;readonly clinvarStars:number|null;readonly cftrClass:string|null;
 readonly fdaTable6:string|null;readonly euTable4:string|null}
export interface DossierVariant{
 readonly position:number;readonly term:string;readonly variantId:number|null;readonly resolve:'found'|'ambiguous'|'not_found';readonly legacyName:string|null;
 readonly proteinName:string|null;readonly cdnaName:string|null;readonly official:Official|null;readonly passport:AllelePassport|null;
 readonly papers:ModuleResult<Paper>|null;readonly records:ModuleResult<Paper>|null;readonly trials:ModuleResult<Trial>|null;
}
export interface Dossier extends RequestSummary{readonly requestedBy:string|null;readonly variants:readonly DossierVariant[]}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const s=(v:unknown,max=600)=>typeof v==='string'&&v.length>0&&v.length<=max?v:null;
const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
const https=(v:unknown)=>{const u=s(v,500);return u&&/^https:\/\//.test(u)?u:null;};
const STATUSES:readonly RequestStatus[]=['queued','running','ready','failed'];
const modulesOf=(v:unknown)=>Object.freeze((Array.isArray(v)?v:[]).filter((m):m is Module=>(MODULES as readonly string[]).includes(m as string)));

function summary(v:unknown):RequestSummary|null{
 if(!isObj(v))return null;
 const id=n(v.id),status=STATUSES.find(x=>x===v.status),total=n(v.total),resolved=n(v.resolved),createdAt=s(v.createdAt,40);
 if(id===null||!status||total===null||resolved===null||!createdAt)return null;
 const pg=isObj(v.progress)&&n(v.progress.needed)!==null&&n(v.progress.waiting)!==null?Object.freeze({needed:v.progress.needed as number,waiting:v.progress.waiting as number}):null;
 return Object.freeze({id,title:s(v.title,120),modules:modulesOf(v.modules),keepWatching:v.keepWatching===true,status,total,resolved,createdAt,
  finishedAt:s(v.finishedAt,40),error:s(v.error,500),progress:pg});
}
export function decodeRequests(p:unknown):readonly RequestSummary[]{
 if(!Array.isArray(p))throw new Error('Your requests could not be verified.');
 return Object.freeze(p.map(summary).filter((x):x is RequestSummary=>x!==null));
}

function moduleResult<T>(v:unknown,item:(x:unknown)=>T|null):ModuleResult<T>|null{
 if(!isObj(v)||!s(v.checkedAt,40))return null;
 const p=isObj(v.payload)?v.payload:{};
 return Object.freeze({checkedAt:v.checkedAt as string,error:s(v.error,500),total:n(p.total)??0,notConfirmed:n(p.notConfirmed)??0,searchUrl:https(p.searchUrl),
  items:Object.freeze((Array.isArray(p.items)?p.items:[]).map(item).filter((x):x is T=>x!==null))});
}
function pubmedPaper(v:unknown):Paper|null{
 if(!isObj(v))return null;
 const id=s(v.pmid,12),title=s(v.title),url=https(v.url),matched=s(v.matchedName,80);
 if(!id||!/^[1-9]\d{0,11}$/.test(id)||!title||!url||!matched)return null;
 const pmc=s(v.pmcid,20);
 return Object.freeze({id,title,authors:s(v.authors,300),journal:s(v.journal,300),year:n(v.year),kind:s(v.kind,40)??'article',doi:s(v.doi,200),url,
  matchedName:matched,inTitle:v.inTitle===true,openAccessUrl:pmc&&/^PMC\d+$/.test(pmc)?`https://pmc.ncbi.nlm.nih.gov/articles/${pmc}/`:null,source:'pubmed'});
}
function epmcRecord(v:unknown):Paper|null{
 if(!isObj(v))return null;
 const id=s(v.id,40),title=s(v.title),url=https(v.url),matched=s(v.matchedName,80);
 if(!id||!title||!url||!matched)return null;
 return Object.freeze({id,title,authors:s(v.authors,300),journal:s(v.journal,300),year:n(v.year),kind:s(v.kind,40)??'record',doi:s(v.doi,200),url,
  matchedName:matched,inTitle:v.inTitle===true,openAccessUrl:v.openAccess===true?url:null,source:'europepmc'});
}
function trial(v:unknown):Trial|null{
 if(!isObj(v))return null;
 const nct=s(v.nctId,12),title=s(v.title,400),url=https(v.url),matched=s(v.matchedName,80);
 if(!nct||!/^NCT\d{8}$/.test(nct)||!title||!url||!matched)return null;
 const arr=(x:unknown)=>Object.freeze((Array.isArray(x)?x:[]).filter((y):y is string=>typeof y==='string'&&y.length<=120).slice(0,8));
 return Object.freeze({nctId:nct,title,status:s(v.status,40)??'UNKNOWN',open:v.open===true,phases:arr(v.phases),sponsor:s(v.sponsor,200),interventions:arr(v.interventions),
  lastUpdate:s(v.lastUpdate,20),resultsPosted:s(v.resultsPosted,20),url,matchedName:matched});
}
function official(ev:unknown):Official|null{
 if(!isObj(ev)||!isObj(ev.allele))return null;
 const a=ev.allele,src=isObj(a.sources)?a.sources:{},c2=isObj(src.cftr2)?src.cftr2:{},cv=isObj(src.clinvar)?src.clinvar:{};
 return Object.freeze({cftr2:c2.listed===false?null:s(c2.value,80),cftr2Release:s(c2.release,20),clinvar:cv.listed===false?null:s(cv.value,80),clinvarStars:n(cv.stars),
  cftrClass:s(a.cftrClass,10),fdaTable6:isObj(a.fdaTable6)?s(a.fdaTable6.name,120)&&(a.fdaTable6.name+' · '+String(a.fdaTable6.sublist??'').replace('_',' ')):null,
  euTable4:isObj(a.euTable4)?s(a.euTable4.name,120):null});
}
function variant(v:unknown):DossierVariant|null{
 if(!isObj(v)||n(v.position)===null||!s(v.term,120))return null;
 const resolve=v.resolve==='found'||v.resolve==='ambiguous'?v.resolve:'not_found';
 const variantId=n(v.variantId);
 const snap=isObj(v.snapshot)?v.snapshot:null,mods=snap&&isObj(snap.modules)?snap.modules:{};
 let passport:AllelePassport|null=null;
 if(snap&&variantId!==null){try{passport=decodePassport(snap.evidence,variantId);}catch{passport=null;}}
 const allele=snap&&isObj(snap.evidence)&&isObj(snap.evidence.allele)?snap.evidence.allele:{};
 return Object.freeze({position:v.position as number,term:v.term as string,variantId,resolve,legacyName:s(v.legacyName,200),
  proteinName:s(allele.proteinName,200),cdnaName:s(allele.cdnaName,400),official:snap?official(snap.evidence):null,passport,
  papers:moduleResult(mods.papers,pubmedPaper),records:moduleResult(mods.records,epmcRecord),trials:moduleResult(mods.trials,trial)});
}
export function decodeDossier(p:unknown):Dossier{
 const base=summary(p);
 if(!base||!isObj(p)||!Array.isArray(p.items))throw new Error('The dossier could not be verified.');
 return Object.freeze({...base,requestedBy:s(p.requestedBy,200),variants:Object.freeze(p.items.map(variant).filter((x):x is DossierVariant=>x!==null))});
}

/** One name per line (also tab- or semicolon-free spreadsheet columns): commas stay, since names like CFTRdele2,3 contain them. */
export function parseTerms(text:string):{terms:readonly string[];duplicates:number;tooLong:readonly string[]}{
 const seen=new Set<string>(),terms:string[]=[],tooLong:string[]=[];let duplicates=0;
 for(const raw of text.split(/\r?\n|\t/)){
  const t=raw.trim();if(!t)continue;
  if(t.length>120){tooLong.push(t.slice(0,40)+'…');continue;}
  if(seen.has(t)){duplicates++;continue;}
  seen.add(t);terms.push(t);
 }
 return {terms:Object.freeze(terms),duplicates,tooLong:Object.freeze(tooLong)};
}
export const progressShare=(r:Pick<RequestSummary,'progress'|'status'>)=>r.status==='ready'?1:!r.progress||r.progress.needed===0?0:(r.progress.needed-r.progress.waiting)/r.progress.needed;

export interface EvidenceClient{
 submit(terms:readonly string[],modules:readonly Module[],keepWatching:boolean,title:string|null):Promise<{id:number;resolved:number;unresolved:readonly {term:string;status:string}[]}>;
 list():Promise<readonly RequestSummary[]>;
 dossier(id:number):Promise<Dossier>;
}
export function createEvidenceClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):EvidenceClient{
 async function call(fn:string,body:Record<string,unknown>,failed:string):Promise<unknown>{
  const token=await session.getAccessToken();if(!token)throw new Error('Sign in with your platform account.');
  const r=await transport(new URL('/rest/v1/rpc/'+fn,config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});
  const payload:unknown=await r.json().catch(()=>null);
  if(!r.ok){
   if(isObj(payload)&&payload.code==='42501')throw new Error('Sign in with your platform account.');
   throw new Error(isObj(payload)&&typeof payload.message==='string'&&payload.message.length<200?payload.message:failed);
  }
  return payload;
 }
 return {
  async submit(terms,modules,keepWatching,title){
   if(!terms.length||terms.length>MAX_VARIANTS)throw new Error(`Enter between 1 and ${MAX_VARIANTS} variants.`);
   if(!modules.length)throw new Error('Choose what the dossier should contain.');
   const p=await call('nfq_evidence_submit',{p_terms:[...terms],p_modules:[...modules],p_keep_watching:keepWatching,p_title:title},'The request could not be submitted.');
   if(!isObj(p)||n(p.id)===null||n(p.resolved)===null)throw new Error('The server did not confirm the request.');
   const unresolved=(Array.isArray(p.unresolved)?p.unresolved:[]).flatMap(u=>isObj(u)&&s(u.term,120)?[{term:u.term as string,status:s(u.status,20)??'not_found'}]:[]);
   return {id:p.id as number,resolved:p.resolved as number,unresolved};
  },
  async list(){return decodeRequests(await call('nfq_evidence_requests',{},'Your requests could not be read.'));},
  async dossier(id){return decodeDossier(await call('nfq_evidence_dossier',{p_id:id},'The dossier could not be read.'));}
 };
}
export function configuredEvidenceClient(session:Pick<AuthController,'getAccessToken'>|null|undefined):EvidenceClient|null{
 if(!session)return null;const cfg=readConfigFromEnvironment();if(!cfg)return null;
 try{return createEvidenceClient(cfg,session);}catch{return null;}
}

// --- Shared wording (page, PDF and CSV say the same thing) -------------------------------------------
const day=(iso:string|null)=>iso?iso.slice(0,10):'—';
export const officialText=(o:Official|null)=>!o?'—':[o.cftr2?'CFTR2: '+o.cftr2:'CFTR2: not listed',o.clinvar?'ClinVar: '+o.clinvar+(o.clinvarStars!==null?` (${o.clinvarStars}★)`:''):'ClinVar: not listed',o.cftrClass?'Class '+o.cftrClass:null].filter(Boolean).join(' · ');
export const labelsText=(v:DossierVariant)=>[v.official?.fdaTable6?'FDA Trikafta Table 6: '+v.official.fdaTable6:'FDA Trikafta Table 6: not listed',
 v.passport?'EU: '+euLabelText(v.passport):null,v.passport?.kalydecoUs?'FDA Kalydeco Table 3: listed':null].filter(Boolean).join(' · ');
export const responseText=(v:DossierVariant)=>v.passport?[(observedText(v.passport)??'No reviewed observed-response record'),'Class I list: '+classIText(v.passport)].join(' · '):'—';
export const labLine=(v:DossierVariant)=>v.passport?labText(v.passport):'—';
export const paperCitation=(p:Paper)=>[p.authors,p.title.replace(/\.$/,'')+'.',[p.journal,p.year].filter(Boolean).join(' '),p.source==='pubmed'?'PMID '+p.id:null,p.doi?'doi:'+p.doi:null].filter(Boolean).join(' ');

/** The dossier as a printable document: a summary table, then one section per variant. */
export function dossierDocument(d:Dossier):ExportDocument{
 const found=d.variants.filter(v=>v.variantId!==null),has=(m:Module)=>d.modules.includes(m);
 const blocks:Block[]=[];
 blocks.push({type:'note',tone:'info',text:inline('Frozen on '+day(d.finishedAt)+'. Every finding carries its source and the date it was checked. Papers, records and trials are listed only when the variant\'s name appears in their title or abstract (trials: title, summary or eligibility).')});
 const missing=d.variants.filter(v=>v.variantId===null);
 if(missing.length)blocks.push({type:'note',tone:'caution',text:inline('Not found in the catalogue or ambiguous, so not researched: '+missing.map(v=>v.term).join(', '))});
 const cols=[{label:'Variant'},...(has('official')?[{label:'Official status'}]:[]),...(has('papers')?[{label:'Papers',align:'right' as const}]:[]),
  ...(has('records')?[{label:'Other records',align:'right' as const}]:[]),...(has('trials')?[{label:'Trials (open)',align:'right' as const}]:[])];
 blocks.push({type:'heading',level:2,text:'Summary'},{type:'table',columns:cols,rows:found.map(v=>[
  inline(v.legacyName??v.term,{strong:true}),...(has('official')?[inline(officialText(v.official))]:[]),
  ...(has('papers')?[inline(v.papers?String(v.papers.items.length)+(v.papers.total>v.papers.items.length?' of '+v.papers.total:''):'—')]:[]),
  ...(has('records')?[inline(v.records?String(v.records.items.length):'—')]:[]),
  ...(has('trials')?[inline(v.trials?`${v.trials.items.length} (${v.trials.items.filter(t=>t.open).length})`:'—')]:[])])});
 for(const v of found){
  blocks.push({type:'heading',level:2,text:(v.legacyName??v.term)+(v.term!==v.legacyName?` (entered as ${v.term})`:'')});
  const names=[v.proteinName,v.cdnaName].filter(Boolean).join(' · ');
  if(names)blocks.push({type:'paragraph',tone:'muted',text:inline(names)});
  const facts:Inline[]=[];
  if(has('official'))facts.push(inline('Official status: '+officialText(v.official)+(v.official?.cftr2Release?` (CFTR2 release ${v.official.cftr2Release})`:'')));
  if(has('labels'))facts.push(inline('Label listings: '+labelsText(v)));
  if(has('response'))facts.push(inline('Observed response: '+responseText(v)));
  if(has('lab'))facts.push(inline('Laboratory (Bihler 2026, vanzacaftor/tezacaftor/ivacaftor): '+labLine(v)));
  if(facts.length)blocks.push({type:'list',items:facts});
  const papersBlock=(title:string,r:ModuleResult<Paper>|null)=>{
   blocks.push({type:'heading',level:3,text:title});
   if(!r){blocks.push({type:'paragraph',tone:'muted',text:inline('Not researched.')});return;}
   if(r.error){blocks.push({type:'note',tone:'caution',text:inline('The source could not be reached on '+day(r.checkedAt)+'.')});return;}
   blocks.push({type:'paragraph',tone:'muted',text:[...inline(`${r.items.length} confirmed · ${r.total} found by the search · checked ${day(r.checkedAt)}`+(r.notConfirmed?` · ${r.notConfirmed} named the variant only in the full text or could not be confirmed`:'')),
    ...(r.searchUrl?[{text:' · '},{text:'open the full search',href:r.searchUrl}]:[])]});
   if(r.items.length)blocks.push({type:'list',ordered:true,items:r.items.map(p=>[...inline(paperCitation(p)+' ['+p.kind+(p.inTitle?', named in title':'')+'] '),{text:p.url,href:p.url},
    ...(p.openAccessUrl&&p.openAccessUrl!==p.url?[{text:' · free full text: '},{text:p.openAccessUrl,href:p.openAccessUrl}]:[])])});
  };
  if(has('papers'))papersBlock('Published papers (PubMed)',v.papers);
  if(has('records'))papersBlock('Preprints and other records (Europe PMC)',v.records);
  if(has('trials')){
   blocks.push({type:'heading',level:3,text:'Clinical trials (ClinicalTrials.gov)'});
   const t=v.trials;
   if(!t)blocks.push({type:'paragraph',tone:'muted',text:inline('Not researched.')});
   else if(t.error)blocks.push({type:'note',tone:'caution',text:inline('ClinicalTrials.gov could not be reached on '+day(t.checkedAt)+'.')});
   else{
    blocks.push({type:'paragraph',tone:'muted',text:[...inline(`${t.items.length} naming the variant · ${t.items.filter(x=>x.open).length} open · checked ${day(t.checkedAt)}`),
     ...(t.searchUrl?[{text:' · '},{text:'open the full search',href:t.searchUrl}]:[])]});
    if(t.items.length)blocks.push({type:'table',columns:[{label:'Study'},{label:'Status'},{label:'Phase'},{label:'Sponsor'}],rows:t.items.map(x=>[
     [{text:x.nctId,href:x.url,strong:true},{text:' '+x.title}],inline(x.status.replace(/_/g,' ').toLowerCase()+(x.resultsPosted?' · results posted':'')),
     inline(x.phases.map(p=>p.replace('PHASE','Phase ').replace('EARLY_','Early ')).join(', ')||'—'),inline(x.sponsor??'—')])});
   }
  }
 }
 const title=d.title??`Evidence dossier · ${found.length} variant${found.length===1?'':'s'}`;
 return {kind:'Evidence dossier',title,subtitle:`Request ${d.id} · ${d.modules.map(m=>MODULE_LABEL.en[m]).join(', ')}`,generatedAt:nowIso(),
  meta:[{label:'Requested by',value:inline(d.requestedBy??'—')},{label:'Submitted',value:inline(day(d.createdAt))},{label:'Frozen',value:inline(day(d.finishedAt))},
   {label:'Variants',value:inline(`${d.resolved} researched of ${d.total} entered`)}],
  blocks,filename:safeFilename('evidence-dossier-'+d.id),orientation:'portrait',
  footnote:'Evidence dossier from neumuacFQ. Research information gathered automatically from public sources and frozen on the date shown; not a clinical report.'};
}

const csvCell=(v:unknown)=>{const t=v===null||v===undefined?'':String(v);return /[",\n;]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t;};
/** One row per finding, for analysis tools. */
export function dossierCsv(d:Dossier):string{
 const rows:unknown[][]=[['variant','entered_as','module','finding','detail','year','status','url','checked_on']];
 for(const v of d.variants){
  const name=v.legacyName??v.term;
  if(v.variantId===null){rows.push([name,v.term,'catalogue',v.resolve==='ambiguous'?'ambiguous name':'not found','','','','','']);continue;}
  if(d.modules.includes('official'))rows.push([name,v.term,'official',officialText(v.official),'','','','',day(d.finishedAt)]);
  if(d.modules.includes('labels'))rows.push([name,v.term,'labels',labelsText(v),'','','','',day(d.finishedAt)]);
  if(d.modules.includes('response'))rows.push([name,v.term,'response',responseText(v),'','','','',day(d.finishedAt)]);
  if(d.modules.includes('lab'))rows.push([name,v.term,'lab',labLine(v),'','','','',day(d.finishedAt)]);
  for(const [m,r] of [['papers',v.papers],['records',v.records]] as const)for(const p of r?.items??[])
   rows.push([name,v.term,m,p.title,paperCitation(p),p.year,p.kind,p.url,day(r!.checkedAt)]);
  for(const t of v.trials?.items??[])rows.push([name,v.term,'trials',t.nctId+' '+t.title,[t.sponsor,...t.interventions].filter(Boolean).join('; '),t.lastUpdate?.slice(0,4)??'',t.status,t.url,day(v.trials!.checkedAt)]);
 }
 return '﻿'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
/** Every paper and record as RIS, for Zotero, EndNote or Mendeley. */
export function dossierRis(d:Dossier):string{
 const seen=new Set<string>(),out:string[]=[];
 for(const v of d.variants)for(const p of [...(v.papers?.items??[]),...(v.records?.items??[])]){
  const key=p.source+':'+p.id;if(seen.has(key))continue;seen.add(key);
  out.push([p.kind==='preprint'?'TY  - UNPB':'TY  - JOUR','TI  - '+p.title,...(p.authors?p.authors.replace(/ et al\.$/,'').split(', ').map(a=>'AU  - '+a):[]),
   p.journal?'JO  - '+p.journal:null,p.year?'PY  - '+p.year:null,p.doi?'DO  - '+p.doi:null,p.source==='pubmed'?'AN  - PMID:'+p.id:'AN  - '+p.id,'UR  - '+p.url,
   'KW  - '+(v.legacyName??v.term),'N1  - Found by neumuacFQ evidence request '+d.id,'ER  - '].filter(Boolean).join('\r\n'));
 }
 return out.join('\r\n\r\n')+'\r\n';
}

// --- A minimal ZIP writer (stored, no compression): the whole dossier as one download -----------------
const CRC=(()=>{const t=new Uint32Array(256);for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[i]=c>>>0;}return t;})();
export function crc32(b:Uint8Array):number{let c=0xffffffff;for(let i=0;i<b.length;i++)c=CRC[(c^b[i]!)&0xff]!^(c>>>8);return (c^0xffffffff)>>>0;}
export function zip(files:readonly {name:string;data:Uint8Array}[],date=new Date()):Uint8Array{
 const enc=new TextEncoder(),chunks:Uint8Array[]=[],central:Uint8Array[]=[];let offset=0;
 const dosTime=(date.getHours()<<11)|(date.getMinutes()<<5)|(date.getSeconds()>>1),dosDate=((date.getFullYear()-1980)<<9)|((date.getMonth()+1)<<5)|date.getDate();
 for(const f of files){
  const name=enc.encode(f.name),crc=crc32(f.data),local=new Uint8Array(30+name.length),dv=new DataView(local.buffer);
  dv.setUint32(0,0x04034b50,true);dv.setUint16(4,20,true);dv.setUint16(6,0x0800,true);dv.setUint16(8,0,true);dv.setUint16(10,dosTime,true);dv.setUint16(12,dosDate,true);
  dv.setUint32(14,crc,true);dv.setUint32(18,f.data.length,true);dv.setUint32(22,f.data.length,true);dv.setUint16(26,name.length,true);local.set(name,30);
  const c=new Uint8Array(46+name.length),cv=new DataView(c.buffer);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(12,dosTime,true);cv.setUint16(14,dosDate,true);
  cv.setUint32(16,crc,true);cv.setUint32(20,f.data.length,true);cv.setUint32(24,f.data.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);c.set(name,46);
  chunks.push(local,f.data);central.push(c);offset+=local.length+f.data.length;
 }
 const size=central.reduce((a,c)=>a+c.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);
 ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,size,true);ev.setUint32(16,offset,true);
 const all=[...chunks,...central,end],out=new Uint8Array(all.reduce((a,c)=>a+c.length,0));let p=0;for(const c of all){out.set(c,p);p+=c.length;}
 return out;
}
export function dossierReadme(d:Dossier):string{
 return [`neumuacFQ evidence dossier · request ${d.id}`,'',`Submitted ${day(d.createdAt)} · frozen ${day(d.finishedAt)} · ${d.resolved} of ${d.total} variants researched`,
  `Contents: ${d.modules.map(m=>MODULE_LABEL.en[m]).join(', ')}`,'','Files',
  '  dossier.pdf     the full dossier: summary, then one section per variant',
  '  findings.csv    one row per finding, for spreadsheets and analysis tools',
  '  references.ris  every paper and record, for Zotero, EndNote or Mendeley','',
  'Papers, records and trials are listed only when the variant\'s name appears in their title or abstract',
  '(trials: title, summary or eligibility). Each finding carries its source and the date it was checked.',
  'Research information gathered automatically from public sources; not a clinical report.',''].join('\r\n');
}

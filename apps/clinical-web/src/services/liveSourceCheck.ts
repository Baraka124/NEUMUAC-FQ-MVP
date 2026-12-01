/**
 * On-demand source verification for one variant. Everything is fetched live from
 * NCBI E-utilities when a user asks for it and is never stored.
 *
 * 1. Identity: the ClinVar record for the variant (NM_000492.4), and whether its HGVS
 *    cDNA matches the catalogue's notation.
 * 2. Studies that name the variant in their PubMed title or abstract (field-restricted
 *    [tiab] search, so the match is not a loose keyword hit), split into
 *    - clinical: trials, cohorts, case reports, reviews of patients;
 *    - functional: patient-derived or cell-model CFTR function and modulator rescue.
 * Each study carries its NCBI publication types and the study-design grade of rubric
 * evidence-design-v1, so the user sees what kind of evidence it is.
 */
import {classifyEvidence,type EvidenceClassification} from '../domain/evidenceGrade';

const EUTILS='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
export const TOOL='neumuacfq';

export interface ClinVarIdentity{
 readonly variationId:number;readonly accession:string;readonly title:string;readonly classification:string|null;
 readonly reviewStatus:string|null;readonly stars:number;readonly lastEvaluated:string|null;readonly url:string;
 readonly matchesCatalogue:boolean;
}
export interface VerifiedStudy{
 readonly pmid:string;readonly title:string;readonly journal:string|null;readonly year:number|null;
 readonly publicationTypes:readonly string[];readonly grade:EvidenceClassification;readonly url:string;
}
/** `since` is the start of the recent window (YYYY/MM/DD); null means no recent paper exists and the
 *  set falls back to the newest older ones. `allQuery` searches every year, for the PubMed link. */
export interface StudySet{readonly total:number;readonly items:readonly VerifiedStudy[];readonly query:string;readonly since:string|null;readonly allQuery:string}
/** Clinical knowledge moves on and new studies build on earlier ones, so the live check reads the last 5 years. */
export const RECENT_YEARS=5;
export function recentSince(now:Date,years=RECENT_YEARS):string{
 const d=new Date(Date.UTC(now.getUTCFullYear()-years,now.getUTCMonth(),now.getUTCDate()));
 return d.getUTCFullYear()+'/'+String(d.getUTCMonth()+1).padStart(2,'0')+'/'+String(d.getUTCDate()).padStart(2,'0');
}
export const withinWindow=(term:string,since:string)=>term+' AND ("'+since+'"[dp] : "3000"[dp])';
export interface SourceCheckResult{
 readonly retrievedAt:string;readonly names:readonly string[];
 readonly clinvar:ClinVarIdentity|null;readonly clinical:StudySet;readonly functional:StudySet;
}
export interface SourceCheckInput{
 readonly legacyName:string|null;readonly proteinName:string|null;readonly cdnaName:string|null;
 readonly aliases:readonly string[];readonly clinvarVariationId:number|null;
}
export class SourceCheckError extends Error{constructor(message:string){super(message);this.name='SourceCheckError';}}

/** Names under which the variant is reported; quoted for a phrase search. Complex alleles and p.? are skipped. */
export function reportNames(i:SourceCheckInput):string[]{
 const raw=[i.legacyName,i.proteinName,i.proteinName?.replace(/^p\./,''),i.cdnaName?.split('|')[0],...i.aliases];
 const out:string[]=[];
 for(const n of raw){
  const t=(n??'').trim();
  if(t.length<4||t.length>60||/^(p\.)?[[(]?\?/.test(t)||/[";\[\]]/.test(t))continue;
  if(!out.some(x=>x.toLowerCase()===t.toLowerCase()))out.push(t);
  if(out.length>=8)break;
 }
 return out;
}
const PT_CLINICAL=['clinical trial','randomized controlled trial','observational study','multicenter study','case reports','comparative study','meta-analysis','systematic review'];
// Errata and retracted papers are never offered as evidence.
// Animal-only studies are excluded with PubMed's standard filter (animals NOT humans).
const EXCLUDE=' NOT ("published erratum"[pt] OR "retracted publication"[pt]) NOT (animals[mh] NOT humans[mh])';
export function studyQueries(names:readonly string[]):{clinical:string;functional:string}{
 const n='('+names.map(x=>'"'+x+'"[tiab]').join(' OR ')+')';
 return {
  clinical:n+' AND (cystic fibrosis[tiab] OR CFTR[tiab]) AND ('+PT_CLINICAL.map(p=>'"'+p+'"[pt]').join(' OR ')+')'+EXCLUDE,
  functional:n+' AND CFTR[tiab] AND (organoid*[tiab] OR "Fischer rat"[tiab] OR FRT[tiab] OR "in vitro"[tiab] OR Ussing[tiab] OR "nasal epithelial"[tiab] OR "bronchial epithelial"[tiab] OR theratyp*[tiab] OR "forskolin-induced swelling"[tiab] OR "clinical, functional"[tiab])'+EXCLUDE
 };
}
/** Quoted names PubMed could not find in its phrase index (esearch warninglist / errorlist). */
export function phrasesNotFound(esearchresult:unknown):string[]{
 const r=isObj(esearchresult)?esearchresult:{};
 const out:string[]=[];
 for(const box of [r.warninglist,r.errorlist])if(isObj(box))for(const k of ['quotedphrasesnotfound','phrasesnotfound']){
  const v=box[k];if(Array.isArray(v))for(const x of v)if(typeof x==='string'&&x.length<=80)out.push(x.replace(/^"|"$/g,''));
 }
 return out;
}
export function cdnaKey(p:string|null|undefined):string|null{
 const s=(p??'').toLowerCase().replace(/\s+/g,'').replace(/^.*?(c\.)/,'$1').replace(/(del|dup)[acgt]+$/,'$1');
 return s.startsWith('c.')?s:null;
}
export const starsFor=(r:string|null)=>({'practice guideline':4,'reviewed by expert panel':3,'criteria provided, multiple submitters, no conflicts':2,
 'criteria provided, conflicting classifications':1,'criteria provided, single submitter':1} as Record<string,number>)[(r??'').toLowerCase()]??0;
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=600)=>typeof v==='string'&&v.trim()&&v.length<=max?v.trim():null;

export function decodeClinVarSummary(payload:unknown,catalogueCdna:string|null):ClinVarIdentity|null{
 const result=isObj(payload)&&isObj(payload.result)?payload.result:null;
 const uids=result&&Array.isArray(result.uids)?result.uids.filter((u):u is string=>typeof u==='string'&&/^\d{1,10}$/.test(u)):[];
 const want=cdnaKey(catalogueCdna);
 const records=uids.map(u=>result![u]).filter(isObj).filter(d=>/^NM_000492/.test(String(d.title??''))&&!/:c\.\[/.test(String(d.title??'')));
 const pick=records.find(d=>want&&cdnaKey(String(d.title).split(' ')[0])===want)??(records.length===1?records[0]:undefined);
 if(!pick)return null;
 const id=Number(pick.uid);if(!Number.isSafeInteger(id)||id<=0)return null;
 const g=isObj(pick.germline_classification)?pick.germline_classification:{};
 const review=str(g.review_status,120);
 const evaluated=str(g.last_evaluated,40);
 return Object.freeze({variationId:id,accession:str(pick.accession,20)??'VCV'+String(id).padStart(9,'0'),title:str(pick.title)??'',
  classification:str(g.description,120),reviewStatus:review,stars:starsFor(review),
  lastEvaluated:evaluated&&/^\d{4}\/\d{2}\/\d{2}/.test(evaluated)?evaluated.slice(0,10).replace(/\//g,'-'):null,
  url:'https://www.ncbi.nlm.nih.gov/clinvar/variation/'+id+'/',
  matchesCatalogue:!!want&&cdnaKey(String(pick.title).split(' ')[0])===want});
}
export function decodeStudies(payload:unknown,ids:readonly string[]):VerifiedStudy[]{
 const result=isObj(payload)&&isObj(payload.result)?payload.result:null;
 if(!result)return [];
 return ids.map(id=>result[id]).filter(isObj).filter(d=>!d.error).map(d=>{
  const types=Array.isArray(d.pubtype)?d.pubtype.filter((t):t is string=>typeof t==='string'&&t.length<=160).slice(0,32):[];
  const title=str(d.title,1000)??'Untitled';
  const year=Number(String(d.pubdate??'').slice(0,4));
  return Object.freeze({pmid:String(d.uid),title,journal:str(d.fulljournalname,300)??str(d.source,300),
   year:Number.isInteger(year)&&year>1900?year:null,publicationTypes:Object.freeze(types),
   grade:classifyEvidence({publicationTypes:types,type:'pubmed',title}),url:'https://pubmed.ncbi.nlm.nih.gov/'+String(d.uid)+'/'});
 }).filter(s=>/^\d{1,12}$/.test(s.pmid));
}

const GRADE_RANK:Record<string,number>={high:0,moderate:1,low:2,very_low:3,ungraded:4,not_graded:5};
const DESIGN_RANK:Record<string,number>={randomized_trial:0,systematic_review:1,clinical_trial:2,observational:3,case_report:4};
const PATIENT_MODEL=/organoid|nasal|bronchial|airway epithel|theratyp|rectal|intestinal|patient-derived|primary/i;
/** Clinical: newest first; within the same year, the strongest design first. */
export function rankClinical(items:readonly VerifiedStudy[]):VerifiedStudy[]{
 return [...items].sort((a,b)=>((b.year??0)-(a.year??0))||(GRADE_RANK[a.grade.grade]-GRADE_RANK[b.grade.grade])||((DESIGN_RANK[a.grade.design]??9)-(DESIGN_RANK[b.grade.design]??9)));
}
/** Functional: newest first; within the same year, patient-derived models (closest to the individual) first. */
export function rankFunctional(items:readonly VerifiedStudy[]):VerifiedStudy[]{
 return [...items].sort((a,b)=>((b.year??0)-(a.year??0))||(Number(!PATIENT_MODEL.test(a.title))-Number(!PATIENT_MODEL.test(b.title))));
}
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
export async function checkVariantSources(input:SourceCheckInput,opts:{transport?:typeof fetch;signal?:AbortSignal;spacingMs?:number;perSet?:number;pool?:number;now?:Date}={}):Promise<SourceCheckResult>{
 const transport=opts.transport??fetch,spacing=opts.spacingMs??380,perSet=opts.perSet??8,pool=opts.pool??20;
 const names=reportNames(input);
 if(!names.length)throw new SourceCheckError('This record has no searchable variant name.');
 async function get(path:string,params:Record<string,string>):Promise<unknown>{
  const u=new URL(path,EUTILS);u.search=new URLSearchParams({...params,retmode:'json',tool:TOOL}).toString();
  let r:Response;
  try{r=await transport(u.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:opts.signal});}
  catch(e){if(opts.signal?.aborted)throw e;throw new SourceCheckError('NCBI could not be reached.');}
  if(!r.ok)throw new SourceCheckError(r.status===429?'NCBI is rate-limiting requests; try again in a moment.':'NCBI did not answer.');
  return r.json();
 }
 // ClinVar: confirm the linked record live, or look it up by cDNA.
 let clinvarIds:string[]=input.clinvarVariationId?[String(input.clinvarVariationId)]:[];
 const cdna=input.cdnaName?.split('|')[0]??null;
 if(!clinvarIds.length&&cdna&&/^c\./.test(cdna)){
  const s=await get('esearch.fcgi',{db:'clinvar',term:'CFTR[gene] AND "'+cdna.replace(/"/g,'')+'"',retmax:'10'});
  clinvarIds=isObj(s)&&isObj(s.esearchresult)&&Array.isArray(s.esearchresult.idlist)?s.esearchresult.idlist.filter((x):x is string=>typeof x==='string').slice(0,10):[];
  await wait(spacing);
 }
 const clinvar=clinvarIds.length?decodeClinVarSummary(await get('esummary.fcgi',{db:'clinvar',id:clinvarIds.join(',')}),cdna):null;
 const q=studyQueries(names);
 const since=recentSince(opts.now??new Date());
 async function search(term:string){
  await wait(spacing);
  // Newest first. Inside the window every paper is current, so date order is the useful order.
  const s=await get('esearch.fcgi',{db:'pubmed',term,retmax:String(pool),sort:'pub_date'});
  const r=isObj(s)&&isObj(s.esearchresult)?s.esearchresult:{};
  const ids=Array.isArray(r.idlist)?r.idlist.filter((x):x is string=>typeof x==='string'&&/^\d{1,12}$/.test(x)):[];
  return {ids,total:Number(r.count)||0,missing:phrasesNotFound(r)};
 }
 // Recent window first; a rare variant with nothing in the window falls back to its newest older papers
 // (one extra search, only when needed), so the panel never goes blank for a variant that has literature.
 async function windowed(term:string){
  const recent=await search(withinWindow(term,since));
  if(recent.total>0)return {...recent,since:since as string|null};
  const all=await search(term);
  return {...all,since:null as string|null,missing:[...recent.missing,...all.missing]};
 }
 const c=await windowed(q.clinical);
 const f=await windowed(q.functional);
 // PubMed ignores quoted names missing from its phrase index (so the counts already exclude
 // them) but shows a warning when the same query is opened; the link carries only the names it matched.
 const missing=new Set([...c.missing,...f.missing].map(x=>x.toLowerCase()));
 const matched=names.filter(n=>!missing.has(n.toLowerCase()));
 const link=matched.length&&matched.length<names.length?studyQueries(matched):q;
 const all=[...new Set([...c.ids,...f.ids])];
 let studies:VerifiedStudy[]=[];
 if(all.length){await wait(spacing);studies=decodeStudies(await get('esummary.fcgi',{db:'pubmed',id:all.join(',')}),all);}
 const pick=(ids:string[])=>ids.map(id=>studies.find(s=>s.pmid===id)).filter((s):s is VerifiedStudy=>!!s);
 const shown=(term:string,w:string|null)=>w?withinWindow(term,w):term;
 return Object.freeze({retrievedAt:new Date().toISOString(),names:Object.freeze(names),clinvar,
  clinical:Object.freeze({total:c.total,items:Object.freeze(rankClinical(pick(c.ids)).slice(0,perSet)),query:shown(link.clinical,c.since),since:c.since,allQuery:link.clinical}),
  functional:Object.freeze({total:f.total,items:Object.freeze(rankFunctional(pick(f.ids.filter(id=>!c.ids.includes(id)))).slice(0,perSet)),query:shown(link.functional,f.since),since:f.since,allQuery:link.functional})});
}
export const pubmedSearchUrl=(query:string)=>'https://pubmed.ncbi.nlm.nih.gov/?term='+encodeURIComponent(query);

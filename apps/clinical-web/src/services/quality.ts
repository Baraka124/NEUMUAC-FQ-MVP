/**
 * Quality and validation (public.nfq_quality_latest): the latest nightly snapshot and its history,
 * readable by anyone, plus the validation report as a designed document.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import {decodeVersions,versionsLine,type DataVersions} from './dataVersions';
import {inline,nowIso,safeFilename,type Block,type ExportDocument} from '../documents/model';

export interface ConsistencyCheck{readonly check:string;readonly label:string;readonly count:number;readonly examples:readonly {readonly id:number;readonly name:string}[]}
export interface BenchmarkFailure{readonly term:string;readonly expected:string|null;readonly got:string|null;readonly status:string|null;readonly note:string|null}
export interface QualitySnapshot{
 readonly takenAt:string;
 readonly sources:{readonly variants:number;readonly comparable:number;readonly agree:number;readonly disagree:number;readonly catalogueOnlyCausing:number;
  readonly inCftr2:number;readonly inClinvar:number;readonly byStatus:Readonly<Record<string,number>>};
 readonly consistency:readonly ConsistencyCheck[];
 readonly benchmark:{readonly total:number;readonly passed:number;readonly accuracy:number|null;readonly ambiguousAccepted:number;
  readonly byOrigin:Readonly<Record<string,{readonly total:number;readonly passed:number}>>;readonly failures:readonly BenchmarkFailure[]};
 readonly evidence:{readonly total:number;readonly byReview:Readonly<Record<string,number>>;readonly byVerification:Readonly<Record<string,number>>;readonly byGrade:Readonly<Record<string,number>>};
 readonly curation:{readonly total:number;readonly byStatus:Readonly<Record<string,number>>;readonly medianHoursToDecision:number|null};
 readonly drafts:Readonly<Record<string,number>>;readonly literature:Readonly<Record<string,number>>;
 readonly versions:DataVersions|null;
 readonly history:readonly {readonly takenAt:string;readonly agree:number;readonly comparable:number;readonly disagree:number;readonly catalogueOnlyCausing:number;readonly benchmark:number|null}[];
}
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:0;
const nn=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
const s=(v:unknown,max=300)=>typeof v==='string'&&v.length<=max?v:null;
const counts=(v:unknown):Record<string,number>=>{const o:Record<string,number>={};if(isObj(v))for(const [k,x] of Object.entries(v))if(typeof x==='number')o[k]=x;return o;};

export function decodeQuality(p:unknown):QualitySnapshot{
 if(!isObj(p)||!isObj(p.metrics)||!s(p.takenAt,40))throw new Error('Quality metrics could not be verified.');
 const m=p.metrics,src=isObj(m.sources)?m.sources:{},b=isObj(m.benchmark)?m.benchmark:{},ev=isObj(m.evidence)?m.evidence:{},cur=isObj(m.curation)?m.curation:{};
 const byOrigin:Record<string,{total:number;passed:number}>={};
 if(isObj(b.byOrigin))for(const [k,v] of Object.entries(b.byOrigin))if(isObj(v))byOrigin[k]={total:n(v.total),passed:n(v.passed)};
 let versions:DataVersions|null=null;try{versions=decodeVersions(m.dataVersions);}catch{versions=null;}
 return Object.freeze({takenAt:p.takenAt as string,
  sources:{variants:n(src.variants),comparable:n(src.comparable),agree:n(src.agree),disagree:n(src.disagree),catalogueOnlyCausing:n(src.catalogueOnlyCausing),
   inCftr2:n(src.inCftr2),inClinvar:n(src.inClinvar),byStatus:counts(src.byStatus)},
  consistency:(Array.isArray(m.consistency)?m.consistency:[]).filter(isObj).flatMap(c=>s(c.check,60)&&s(c.label)?[{check:c.check as string,label:c.label as string,count:n(c.count),
   examples:(Array.isArray(c.examples)?c.examples:[]).filter(isObj).flatMap(e=>typeof e.id==='number'&&s(e.name,200)?[{id:e.id,name:e.name as string}]:[])}]:[]),
  benchmark:{total:n(b.total),passed:n(b.passed),accuracy:nn(b.accuracy),ambiguousAccepted:n(b.ambiguousAccepted),byOrigin,
   failures:(Array.isArray(b.failures)?b.failures:[]).filter(isObj).map(f=>({term:s(f.term,120)??'',expected:s(f.expected,200),got:s(f.got,400),status:s(f.status,30),note:s(f.note)}))},
  evidence:{total:n(ev.total),byReview:counts(ev.byReview),byVerification:counts(ev.byVerification),byGrade:counts(ev.byGrade)},
  curation:{total:n(cur.total),byStatus:counts(cur.byStatus),medianHoursToDecision:nn(cur.medianHoursToDecision)},
  drafts:counts(m.drafts),literature:counts(m.literature),versions,
  history:(Array.isArray(p.history)?p.history:[]).filter(isObj).flatMap(h=>s(h.takenAt,40)?[{takenAt:h.takenAt as string,agree:n(h.agree),comparable:n(h.comparable),
   disagree:n(h.disagree),catalogueOnlyCausing:n(h.catalogueOnlyCausing),benchmark:nn(h.benchmark)}]:[])});
}
export async function fetchQuality(config:ReadOnlyConfig,transport:typeof fetch=fetch):Promise<QualitySnapshot>{
 const r=await transport(new URL('/rest/v1/rpc/nfq_quality_latest',config.endpoint).toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,Accept:'application/json'}});
 if(!r.ok)throw new Error('Quality metrics are unavailable.');
 return decodeQuality(await r.json());
}
export const configuredQuality=()=>{const c=readConfigFromEnvironment();return c?()=>fetchQuality(c):null;};

export const STATUS_LABEL:Readonly<Record<string,string>>=Object.freeze({all_agree:'Catalogue agrees with CFTR2/ClinVar',sources_disagree:'Catalogue and official sources disagree',
 official_uncertain:'Official sources uncertain',official_only:'Official interpretation, none in catalogue',catalogue_only:'Catalogue interpretation only',no_interpretation:'No interpretation anywhere'});
export const pct=(a:number,b:number)=>b>0?Math.round(1000*a/b)/10:0;

/** The validation report: what was measured, how, and the result. */
export function validationReport(q:QualitySnapshot):ExportDocument{
 const sc=q.sources,b=q.benchmark;
 const blocks:Block[]=[
  {type:'heading',level:2,text:'Agreement with official sources'},
  {type:'paragraph',text:inline(`Of ${sc.variants.toLocaleString('en-GB')} catalogue variants, ${sc.comparable.toLocaleString('en-GB')} have both a catalogue interpretation and a definite CFTR2 or ClinVar interpretation. The catalogue agrees with the official sources for ${sc.agree.toLocaleString('en-GB')} of them (${pct(sc.agree,sc.comparable)}%) and contradicts them for ${sc.disagree}.`)},
  {type:'table',columns:[{label:'Comparison'},{label:'Variants',align:'right'}],rows:Object.entries(sc.byStatus).sort((a,b)=>b[1]-a[1]).map(([k,v])=>[inline(STATUS_LABEL[k]??k),inline(v.toLocaleString('en-GB'))])},
  {type:'heading',level:2,text:'Name resolution benchmark'},
  {type:'paragraph',text:inline(`${b.passed} of ${b.total} names resolve as expected (${b.accuracy??0}%). The benchmark is every name CFTR2 publishes for its 100 most frequent variants (legacy, protein and each cDNA) plus hand-checked spellings seen in real requests; one mixed legacy/HGVS form must be offered as a suggestion and never matched. ${b.ambiguousAccepted} CFTR2 protein names belong to two different cDNA changes; for those, reporting both is the correct answer. It is a regression guard on the resolver, not an independent accuracy study: the expected answers come from CFTR2's own naming. It is checked after every deployment.`)},
  {type:'table',columns:[{label:'Set'},{label:'Passed',align:'right'},{label:'Total',align:'right'}],rows:Object.entries(b.byOrigin).map(([k,v])=>[inline(k==='cftr2_top100'?'CFTR2 top 100 (all published names)':'Hand-checked spellings'),inline(v.passed),inline(v.total)])},
 ];
 if(b.failures.length)blocks.push({type:'table',caption:'Failing names',columns:[{label:'Name'},{label:'Expected'},{label:'Result'}],rows:b.failures.map(f=>[inline(f.term),inline(f.expected??'—'),inline((f.status??'')+(f.got?': '+f.got:''))])});
 blocks.push(
  {type:'heading',level:2,text:'Internal consistency'},
  {type:'paragraph',text:inline('Checks of the catalogue against the official label table and CFTR2. Each finding is a record to review, not an automatic correction.')},
  {type:'table',columns:[{label:'Check'},{label:'Records',align:'right'},{label:'Examples'}],rows:q.consistency.map(c=>[inline(c.label),inline(c.count),inline(c.examples.map(e=>e.name).join(', '))])},
  {type:'heading',level:2,text:'Evidence and curation'},
  {type:'table',columns:[{label:'Measure'},{label:'Value'}],rows:[
   [inline('References'),inline(q.evidence.total)],
   [inline('Reviewer decision'),inline(Object.entries(q.evidence.byReview).map(([k,v])=>k+' '+v).join(' · ')||'—')],
   [inline('Variant named in the indexed abstract'),inline(Object.entries(q.evidence.byVerification).map(([k,v])=>k.replace(/_/g,' ')+' '+v).join(' · ')||'—')],
   [inline('Study-design grade (evidence-design-v1)'),inline(Object.entries(q.evidence.byGrade).map(([k,v])=>k.replace(/_/g,' ')+' '+v).join(' · ')||'—')],
   [inline('Curation proposals'),inline(q.curation.total?Object.entries(q.curation.byStatus).map(([k,v])=>k+' '+v).join(' · '):'None yet')],
   [inline('Median time to an independent decision'),inline(q.curation.medianHoursToDecision!==null?Math.round(q.curation.medianHoursToDecision)+' h':'No decisions yet')],
   [inline('Bot-drafted corrections'),inline(Object.entries(q.drafts).map(([k,v])=>k+' '+v).join(' · ')||'—')],
   [inline('Literature watch papers'),inline(Object.entries(q.literature).map(([k,v])=>k+' '+v).join(' · ')||'—')]]},
  {type:'note',tone:'info',text:inline('Measured nightly by the database itself (nfq_audit.quality_compute). Snapshots are kept, so every figure here can be compared over time.')});
 return {kind:'Validation report',title:'neumuacFQ quality and validation',subtitle:'Measured '+new Date(q.takenAt).toLocaleString('en-GB',{dateStyle:'long',timeStyle:'short'}),
  generatedAt:nowIso(),meta:[{label:'Data',value:inline(q.versions?versionsLine(q.versions):'—')}],blocks,filename:safeFilename('neumuacFQ-validation-report-'+q.takenAt.slice(0,10))};
}

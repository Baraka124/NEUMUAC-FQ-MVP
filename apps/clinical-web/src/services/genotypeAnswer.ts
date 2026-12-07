/**
 * Genotype answer (public.nfq_genotype_answer): both alleles with their official verdicts and the
 * two highly effective modulators under the FDA label and the EU (EMA) authorisation. Read-only
 * (GET) and stateless: nothing about the person is stored anywhere.
 */
import {snsLine,type EsFinancing} from './esFinancing';
import {grouped,TOPIC_LABEL,type SafeStart} from './safeStart';
import {alleleCausality,routeReason,type RouteStep} from './rareRoute';
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {SourceCheckInput} from './liveSourceCheck';
import {inline,type Block,type ExportDocument,type Inline,safeFilename,nowIso} from '../documents/model';
import type {TrialSearch} from './liveTrials';
import {STATUS_LABEL as TRIAL_STATUS,phaseLabel} from './liveTrials';
import {freshnessText,freshnessTextEs,type Freshness} from './sourceFreshness';
import {basisEs,STATUS_ES} from './answerEs';
import {classIText,euLabelText,labText,observedText,OBSERVED_SOURCE,PASSPORT_SOURCES,type AllelePassport} from './allelePassport';

export type LabelStatus='eligible'|'not_eligible'|'undetermined'|'check';
export interface LabelAnswer{readonly product:string;readonly status:LabelStatus;readonly basis:string;readonly flag:string|null;readonly minAge:number;readonly ageText:string;readonly source:string}
export type RegimenId='eti'|'alyftrek'|'ivacaftor'|'tezacaftor_ivacaftor'|'lumacaftor_ivacaftor';
export const REGIMEN_SHORT:Readonly<Record<RegimenId,string>>=Object.freeze({eti:'ETI',alyftrek:'Vanza/teza/deu',ivacaftor:'Ivacaftor',tezacaftor_ivacaftor:'Teza/iva',lumacaftor_ivacaftor:'Luma/iva'});
/** Brand names, EU then US where they differ: shown under the active ingredient, never instead of it. */
export const REGIMEN_BRANDS:Readonly<Record<RegimenId,string>>=Object.freeze({eti:'Kaftrio + Kalydeco / Trikafta',alyftrek:'Alyftrek',ivacaftor:'Kalydeco',tezacaftor_ivacaftor:'Symkevi / Symdeko',lumacaftor_ivacaftor:'Orkambi'});
export type ComplexFinding='reduced'|'responds'|'mixed';
/** Published response evidence for a complex allele of this genotype, for one regimen (rule v4). */
export interface ComplexEvidence{readonly allele:1|2;readonly alleleName:string;readonly finding:ComplexFinding;readonly summary:string;readonly citation:string;readonly url:string}
export interface RegimenAnswer{readonly id:RegimenId;readonly name:string;readonly us:LabelAnswer;readonly eu:LabelAnswer;readonly ch:LabelAnswer|null;readonly complexEvidence:readonly ComplexEvidence[]}
/** Several variants in cis on one chromosome; the rules never count it silently as F508del. */
export interface ComplexAllele{readonly components:readonly string[];readonly containsF508del:boolean;readonly nullComponent:boolean}
export interface SourceVerdict{readonly value:string|null;readonly tone:string|null;readonly release:string|null;readonly stars:number|null;readonly accession:string|null;readonly reviewStatus:string|null}
export interface AlleleAnswer{
 readonly id:number;readonly legacyName:string;readonly proteinName:string|null;readonly cdnaName:string|null;readonly cftrClass:string|null;
 readonly predicted:{readonly category:'null'|'not_null'|'undetermined';readonly basis:string}|null;
 readonly f508del:boolean;readonly fdaTable6:{readonly name:string;readonly sublist:string;readonly revision:string}|null;
 readonly catalogue:string|null;readonly cftr2:SourceVerdict;readonly clinvar:SourceVerdict;readonly status:string|null;
 readonly complex:ComplexAllele|null;
 /** Named in the EU Alyftrek product information (section 5.1, Table 4) as responsive: not class I (rule v5). */
 readonly euTable4:{readonly name:string;readonly splice:boolean}|null;
}
export interface GenotypeAnswer{
 readonly rule:string;readonly computedAt:string;readonly alleles:readonly [AlleleAnswer,AlleleAnswer];
 readonly regimens:readonly RegimenAnswer[];readonly jurisdictionNote:string;readonly notice:string;readonly phaseNote:string|null;
}
export const FINDING_TEXT:Readonly<Record<ComplexFinding,string>>=Object.freeze({reduced:'Reduced or no response reported',responds:'Response reported',mixed:'Mixed evidence'});
export const STATUS_TEXT:Readonly<Record<LabelStatus,string>>=Object.freeze({eligible:'Within the label',not_eligible:'Outside the label',undetermined:'Cannot be decided',check:'Check the label'});

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const s=(v:unknown,max=600)=>typeof v==='string'&&v.length<=max?v:null;
const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
// Official label hosts: EMA, FDA and Swissmedic (AIPS professional information).
const OFFICIAL=/^https:\/\/(www\.ema\.europa\.eu|www\.accessdata\.fda\.gov|www\.swissmedicinfo-pro\.ch)\//;
const STATUSES:readonly LabelStatus[]=['eligible','not_eligible','undetermined','check'];

function label(v:unknown):LabelAnswer|null{
 if(!isObj(v))return null;
 const product=s(v.product,80),basis=s(v.basis),source=s(v.source,300),minAge=n(v.minAge);
 if(!product||!basis||!source||!OFFICIAL.test(source)||minAge===null||!STATUSES.includes(v.status as LabelStatus))return null;
 return Object.freeze({product,status:v.status as LabelStatus,basis,flag:s(v.flag),minAge,ageText:s(v.ageText,40)??'age '+minAge+'+',source});
}
const EVIDENCE_URL=/^https:\/\/(pmc\.ncbi\.nlm\.nih\.gov|pubmed\.ncbi\.nlm\.nih\.gov|doi\.org|www\.frontiersin\.org|www\.mdpi\.com)\//;
function evidence(v:unknown):ComplexEvidence|null{
 if(!isObj(v))return null;
 const summary=s(v.summary,600),citation=s(v.citation,200),url=s(v.url,300),alleleName=s(v.alleleName,200);
 if(!summary||!citation||!url||!EVIDENCE_URL.test(url)||!alleleName||(v.allele!==1&&v.allele!==2)||!['reduced','responds','mixed'].includes(String(v.finding)))return null;
 return Object.freeze({allele:v.allele,alleleName,finding:v.finding as ComplexFinding,summary,citation,url});
}
function complexOf(v:unknown):ComplexAllele|null{
 if(!isObj(v)||!Array.isArray(v.components))return null;
 const components=v.components.flatMap(c=>isObj(c)&&s(c.name,120)?[c.name as string]:[]);
 return components.length>=2?Object.freeze({components:Object.freeze(components),containsF508del:v.containsF508del===true,nullComponent:v.nullComponent===true}):null;
}
function verdict(v:unknown):SourceVerdict{
 const o=isObj(v)?v:{};
 return Object.freeze({value:o.listed===false?null:s(o.value,80),tone:s(o.tone,30),release:s(o.release,20),stars:n(o.stars),accession:s(o.accession,20),reviewStatus:s(o.reviewStatus,120)});
}
function allele(v:unknown):AlleleAnswer|null{
 if(!isObj(v)||n(v.id)===null||!s(v.legacyName,200))return null;
 const t6=isObj(v.fdaTable6)&&s(v.fdaTable6.name,120)?{name:v.fdaTable6.name as string,sublist:s(v.fdaTable6.sublist,20)??'',revision:s(v.fdaTable6.revision,20)??''}:null;
 const src=isObj(v.sources)?v.sources:{};
 const pn=isObj(v.predictedNull)&&['null','not_null','undetermined'].includes(String(v.predictedNull.category))&&s(v.predictedNull.basis)
  ?{category:v.predictedNull.category as 'null'|'not_null'|'undetermined',basis:v.predictedNull.basis as string}:null;
 return Object.freeze({id:v.id as number,legacyName:v.legacyName as string,predicted:pn,proteinName:s(v.proteinName,200),cdnaName:s(v.cdnaName,400),
  cftrClass:s(v.cftrClass,10),f508del:v.f508del===true,fdaTable6:t6,catalogue:isObj(src.catalogue)?s(src.catalogue.value,80):null,
  cftr2:verdict(src.cftr2),clinvar:verdict(src.clinvar),status:s(src.status,40),complex:complexOf(v.complex),
  euTable4:isObj(v.euTable4)&&s(v.euTable4.name,120)?Object.freeze({name:v.euTable4.name as string,splice:v.euTable4.splice===true}):null});
}
export function decodeGenotypeAnswer(p:unknown):GenotypeAnswer{
 if(!isObj(p)||!Array.isArray(p.alleles)||!Array.isArray(p.regimens))throw new Error('The genotype answer could not be verified.');
 const a=p.alleles.map(allele);
 const regimens=p.regimens.filter(isObj).flatMap(r=>{
  const us=label(r.us),eu=label(r.eu),ch=isObj(r.ch)?label(r.ch):null;
  const complexEvidence=Object.freeze((Array.isArray(r.complexEvidence)?r.complexEvidence:[]).map(evidence).filter((x):x is ComplexEvidence=>x!==null));
  return typeof r.id==='string'&&r.id in REGIMEN_SHORT&&s(r.name,120)&&us&&eu?[Object.freeze({id:r.id as RegimenId,name:r.name as string,us,eu,ch,complexEvidence}) as RegimenAnswer]:[];
 });
 // ETI and Alyftrek are always answered; the older regimens (rule v3) are added when the server sends them.
 if(a.length!==2||!a[0]||!a[1]||!regimens.some(r=>r.id==='eti')||!regimens.some(r=>r.id==='alyftrek'))throw new Error('The genotype answer could not be verified.');
 return Object.freeze({rule:s(p.rule,40)??'',computedAt:s(p.computedAt,40)??'',alleles:Object.freeze([a[0],a[1]]) as readonly [AlleleAnswer,AlleleAnswer],
  regimens:Object.freeze(regimens),jurisdictionNote:s(p.jurisdictionNote)??'',notice:s(p.notice)??'',phaseNote:s(p.phaseNote)});
}
export async function fetchGenotypeAnswer(config:ReadOnlyConfig,a:string|number,b:string|number,signal?:AbortSignal,transport:typeof fetch=fetch):Promise<GenotypeAnswer>{
 const url=new URL('/rest/v1/rpc/nfq_genotype_answer',config.endpoint);
 url.searchParams.set('p_allele1',String(a));url.searchParams.set('p_allele2',String(b));
 const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:signal??null,
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,Accept:'application/json'}});
 if(!r.ok)throw new Error('The genotype answer is unavailable.');
 return decodeGenotypeAnswer(await r.json());
}
export function configuredGenotypeAnswer(){const c=readConfigFromEnvironment();return c?(a:string|number,b:string|number,signal?:AbortSignal)=>fetchGenotypeAnswer(c,a,b,signal):null;}

/**
 * Trial search for the genotype. F508del is left out unless both alleles are F508del: trials
 * enrolling F508del are the standard modulator programme; the informative search is the other allele.
 */
export function trialInput(answer:GenotypeAnswer):SourceCheckInput{
 const [a,b]=answer.alleles;
 const pick=a.f508del&&b.f508del?[a]:[a,b].filter(x=>!x.f508del);
 const names=pick.flatMap(x=>[x.legacyName,x.proteinName]).filter((x):x is string=>Boolean(x));
 return {legacyName:names[0]??null,proteinName:null,cdnaName:null,aliases:names.slice(1),clinvarVariationId:null};
}

/** Class as shown: the recorded class, or the class I prediction from the change with its basis. */
export function classText(a:AlleleAnswer):string{
 if(a.euTable4)return 'Not class I: named in the EU Alyftrek Table 4 as responsive'+(a.euTable4.splice?' (non-canonical splice)':'')+(a.cftrClass?' (catalogue: class '+a.cftrClass+')':'');
 if(a.cftrClass)return 'Class '+a.cftrClass+' (catalogue)';
 if(!a.predicted||a.predicted.category==='undetermined')return 'Not recorded; not predictable from the change';
 return (a.predicted.category==='null'?'Predicted class I':'Predicted not class I')+' — '+a.predicted.basis;
}
/** The components of a complex allele, as one line. */
export const complexText=(a:AlleleAnswer):string=>a.complex?'Complex allele: '+a.complex.components.join(' + ')+' in cis'+(a.complex.nullComponent?' (includes a change that stops protein production)':''):'Single variant';
export const genotypeTitle=(g:GenotypeAnswer)=>g.alleles[0].legacyName+' / '+g.alleles[1].legacyName;
const sourceLine=(v:SourceVerdict,kind:'cftr2'|'clinvar'):string=>{
 if(!v.value)return kind==='cftr2'?'Not listed':'Not in ClinVar';
 if(kind==='cftr2')return v.value+(v.release?' (release '+v.release+')':'');
 return v.value+(v.stars!==null?' · '+v.stars+'★':'')+(v.accession?' · '+v.accession:'');
};
const statusCell=(l:LabelAnswer,lang:'en'|'es'='en'):Inline=>lang==='es'
 ?[{text:STATUS_ES[l.status],strong:true},{text:' · '+l.product+', '+l.ageText+'. '+basisEs(l.basis).text+(l.flag?' '+basisEs(l.flag).text:'')}]
 :[{text:STATUS_TEXT[l.status],strong:true},{text:' · '+l.product+', '+l.ageText+'. '+l.basis+(l.flag?' '+l.flag:'')}];

function complexEvidenceBlocks(g:GenotypeAnswer):Block[]{
 const rows=g.regimens.flatMap(r=>r.complexEvidence.map(e=>[inline(REGIMEN_SHORT[r.id],{strong:true}),inline(e.alleleName),
  [{text:FINDING_TEXT[e.finding]+'. ',strong:true},{text:e.summary+' '},{text:e.citation,href:e.url}] as Inline]));
 if(!rows.length)return [];
 return [{type:'heading',level:2,text:'Published evidence for the complex allele'},
  {type:'table',columns:[{label:'Medicine'},{label:'Allele'},{label:'Finding'}],rows},
  {type:'paragraph',tone:'muted',text:inline('Published response evidence is shown beside the label decision; it does not change it.')}];
}

/** Outside the label: the ECFS next steps and the Spanish route, when they apply to this genotype. */
export function routeBlocks(g:GenotypeAnswer,route:readonly RouteStep[]|null):Block[]{
 const why=routeReason(g);
 if(!route?.length||!why)return [];
 return [{type:'heading',level:2,text:'Beyond the label: next steps'},
  {type:'note',tone:'caution',text:inline(why)},
  {type:'list',items:route.map(st=>[{text:st.title+'. ',strong:true},{text:st.body+(st.key==='confirm'?' '+g.alleles.map(alleleCausality).join(' '):'')+' ('},
   {text:st.sourceLabel,href:st.sourceUrl},...(st.extra?[{text:'; '},{text:st.extra.label,href:st.extra.url}]:[]),{text:').'}] as Inline)}];
}

/** Before starting: the SmPC checks for each medicine within, or to check against, the EU label. */
export function safeStartBlocks(g:GenotypeAnswer,safe:SafeStart|null):Block[]{
 if(!safe)return [];
 const regs=g.regimens.filter(r=>(r.eu.status==='eligible'||r.eu.status==='check')&&safe.byRegimen.has(r.id));
 if(!regs.length)return [];
 const out:Block[]=[{type:'heading',level:2,text:'Before starting: EU product information'}];
 for(const r of regs){
  const items=safe.byRegimen.get(r.id)!;
  out.push({type:'heading',level:3,text:REGIMEN_SHORT[r.id]+' · '+r.eu.product},
   {type:'table',columns:[{label:'Check'},{label:'What the SmPC says'},{label:'Section'}],
    rows:grouped(items).flatMap(gr=>gr.items.map(i=>[inline(TOPIC_LABEL[i.topic],{strong:true}),inline(i.recommendation),inline(i.section)]))},
   {type:'paragraph',tone:'muted',text:[{text:items[0]!.sourceLabel+': '},{text:items[0]!.sourceUrl,href:items[0]!.sourceUrl}]});
 }
 if(safe.general.length)out.push({type:'list',items:safe.general.map(i=>[{text:TOPIC_LABEL[i.topic]+': ',strong:true},{text:i.recommendation+' ('+i.section+', '},{text:i.sourceLabel,href:i.sourceUrl},{text:').'}] as Inline)});
 return out;
}

/** The designed PDF: answer first, then the evidence behind it. */
/** A saved MDT case: printed with the answer frozen when it was saved. */
export interface CaseDetails{readonly caseCode:string|null;readonly note:string|null;readonly savedAt:string;readonly author:string;readonly changed:boolean}
export const CASE_CHANGED_TEXT='The answer under today\'s rules differs from the one saved with this case. The saved answer is shown; open the genotype to see today\'s answer.';
export function genotypeAnswerDocument(g:GenotypeAnswer,trials:TrialSearch|null,passports:readonly [AllelePassport|null,AllelePassport|null]=[null,null],sns:ReadonlyMap<RegimenId,EsFinancing>|null=null,safe:SafeStart|null=null,route:readonly RouteStep[]|null=null,saved:CaseDetails|null=null,fresh:Freshness|null=null,lang:'en'|'es'='en'):ExportDocument{
 const [a,b]=g.alleles;
 const blocks:Block[]=[
  ...(saved?.changed?[{type:'note',tone:'caution',text:inline(CASE_CHANGED_TEXT)} as Block]:[]),
  ...(saved?.note?[{type:'paragraph',text:[{text:'Case note: ',strong:true},{text:saved.note}]} as Block]:[]),
  {type:'note',tone:'info',text:inline(g.jurisdictionNote)},
  ...(g.phaseNote?[{type:'note',tone:'caution',text:inline(g.phaseNote)} as Block]:[]),
  {type:'heading',level:2,text:'Modulators: one answer per jurisdiction'},
  {type:'table',columns:[{label:'Medicine'},{label:'EU (EMA) — applies in Spain'},{label:'US (FDA)'},...(g.regimens.some(r=>r.ch)?[{label:'Switzerland (Swissmedic)'}]:[])],
   rows:g.regimens.map(r=>{const f=sns?.get(r.id);
    return [inline(r.name,{strong:true}),f?[...statusCell(r.eu,lang),{text:lang==='es'?' España · SNS: ':' Spain · SNS: ',strong:true},{text:snsLine(f,r.eu.status).text}] as Inline:statusCell(r.eu,lang),statusCell(r.us,lang),...(g.regimens.some(x=>x.ch)?[r.ch?statusCell(r.ch,lang):inline('—')]:[])];})},
  {type:'list',items:g.regimens.flatMap(r=>{const f=sns?.get(r.id);
   const age=(role:'eu'|'us'|'sns'|'ch'):Inline=>{const x=fresh?.get(r.id,role);return x?[{text:' · '+(lang==='es'?freshnessTextEs(x):freshnessText(x))}]:[];};
   return [[{text:r.eu.product+' (EU): '},{text:r.eu.source,href:r.eu.source},...age('eu')],...(f?[[{text:f.product+' (Spain, SNS): '+f.decision+' '},{text:f.sourceLabel,href:f.sourceUrl},...age('sns')]]:[]),[{text:r.us.product+' (US): '},{text:r.us.source,href:r.us.source},...age('us')],...(r.ch?[[{text:r.ch.product+' (Switzerland): '},{text:r.ch.source,href:r.ch.source},...age('ch')]]:[])] as Inline[];})},
  ...complexEvidenceBlocks(g),
  ...routeBlocks(g,route),
  ...safeStartBlocks(g,safe),
  {type:'heading',level:2,text:'Alleles'},
  {type:'table',columns:[{label:''},{label:'Allele 1'},{label:'Allele 2'}],rows:[
   [inline('Legacy name'),inline(a.legacyName,{strong:true}),inline(b.legacyName,{strong:true})],
   [inline('Protein'),inline(a.proteinName??'—'),inline(b.proteinName??'—')],
   [inline('cDNA'),inline(a.cdnaName??'—'),inline(b.cdnaName??'—')],
   ...(a.complex||b.complex?[[inline('Structure'),inline(complexText(a)),inline(complexText(b))]]:[]),
   [inline('CFTR class'),inline(classText(a)),inline(classText(b))],
   [inline('CFTR2'),inline(sourceLine(a.cftr2,'cftr2')),inline(sourceLine(b.cftr2,'cftr2'))],
   [inline('ClinVar'),inline(sourceLine(a.clinvar,'clinvar')),inline(sourceLine(b.clinvar,'clinvar'))],
   [inline('FDA Trikafta Table 6'),inline(a.f508del?'F508del (named in the indication)':a.fdaTable6?a.fdaTable6.name+' · '+a.fdaTable6.sublist.replace('_',' ')+' · rev. '+a.fdaTable6.revision:'Not listed'),
    inline(b.f508del?'F508del (named in the indication)':b.fdaTable6?b.fdaTable6.name+' · '+b.fdaTable6.sublist.replace('_',' ')+' · rev. '+b.fdaTable6.revision:'Not listed')]]},
 ];
 // Evidence passport: the further official sources held for each allele, in the same words as the page.
 const [pa,pb]=passports;
 if(pa&&pb){
  blocks.push({type:'heading',level:2,text:'Evidence passport'},
   {type:'table',columns:[{label:''},{label:'Allele 1'},{label:'Allele 2'}],rows:[
    [inline('EU texts'),inline(euLabelText(pa)),inline(euLabelText(pb))],
    [inline('FDA Kalydeco Table 3'),inline(pa.kalydecoUs?'Listed':'Not among the names held'),inline(pb.kalydecoUs?'Listed':'Not among the names held')],
    [inline('Class I list (Burgel 2025)'),inline(classIText(pa)),inline(classIText(pb))],
    [inline('Lab response to vanzacaftor (Bihler 2026)'),inline(labText(pa)),inline(labText(pb))],
    ...(pa.observed.length||pb.observed.length?[[inline('Observed response (Burgel 2024)'),inline(observedText(pa)??'Not in the reviewed records'),inline(observedText(pb)??'Not in the reviewed records')]]:[])]},
   {type:'paragraph',tone:'muted',text:inline(PASSPORT_SOURCES+(pa.observed.length||pb.observed.length?' '+OBSERVED_SOURCE:''))});
 }
 if(trials){
  blocks.push({type:'heading',level:2,text:'Clinical trials (ClinicalTrials.gov)'});
  if(trials.trials.length)blocks.push({type:'table',columns:[{label:'Trial'},{label:'Status'},{label:'Phase'},{label:'Sponsor'}],
   rows:trials.trials.map(t=>[[{text:t.nctId,href:t.url,strong:true},{text:' '+t.title}],inline(TRIAL_STATUS[t.status]??t.status),inline(phaseLabel(t.phases)||'—'),inline(t.sponsor??'—')])});
  blocks.push({type:'paragraph',tone:'muted',text:[{text:trials.openTotal+' open of '+trials.total+' trials naming '+trials.term+'. '},{text:'Full search',href:trials.searchUrl}]});
 }
 blocks.push({type:'note',tone:'caution',text:inline(g.notice)});
 const utc=(iso:string)=>iso.slice(0,16).replace('T',' ')+' UTC';
 return {kind:saved?'MDT case report':'Genotype answer',title:genotypeTitle(g),subtitle:'CFTR genotype, two alleles assumed in trans',generatedAt:nowIso(),
  meta:[...(saved?[{label:'Case',value:inline(saved.caseCode??'No case code')},{label:'Saved',value:inline(utc(saved.savedAt)+' · '+saved.author)}]:[]),
   {label:'Rule',value:inline(g.rule)},{label:saved?'Answer computed':'Computed',value:inline(utc(g.computedAt))},{label:'Patient data',value:inline('None stored')}],
  blocks,filename:safeFilename((saved?'neumuacFQ-case-'+(saved.caseCode??'')+'-':'neumuacFQ-genotype-')+a.legacyName+'-'+b.legacyName)};
}

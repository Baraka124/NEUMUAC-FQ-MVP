/**
 * Genotype answer (public.nfq_genotype_answer): both alleles with their official verdicts and the
 * two highly effective modulators under the FDA label and the EU (EMA) authorisation. Read-only
 * (GET) and stateless: nothing about the person is stored anywhere.
 */
import {snsLine,type EsFinancing} from './esFinancing';
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {SourceCheckInput} from './liveSourceCheck';
import {inline,type Block,type ExportDocument,type Inline,safeFilename,nowIso} from '../documents/model';
import type {TrialSearch} from './liveTrials';
import {STATUS_LABEL as TRIAL_STATUS,phaseLabel} from './liveTrials';
import {classIText,euLabelText,labText,PASSPORT_SOURCES,type AllelePassport} from './allelePassport';

export type LabelStatus='eligible'|'not_eligible'|'undetermined'|'check';
export interface LabelAnswer{readonly product:string;readonly status:LabelStatus;readonly basis:string;readonly flag:string|null;readonly minAge:number;readonly ageText:string;readonly source:string}
export type RegimenId='eti'|'alyftrek'|'ivacaftor'|'tezacaftor_ivacaftor'|'lumacaftor_ivacaftor';
export const REGIMEN_SHORT:Readonly<Record<RegimenId,string>>=Object.freeze({eti:'ETI',alyftrek:'Alyftrek',ivacaftor:'Ivacaftor',tezacaftor_ivacaftor:'Tez/iva',lumacaftor_ivacaftor:'Lum/iva'});
export interface RegimenAnswer{readonly id:RegimenId;readonly name:string;readonly us:LabelAnswer;readonly eu:LabelAnswer}
export interface SourceVerdict{readonly value:string|null;readonly tone:string|null;readonly release:string|null;readonly stars:number|null;readonly accession:string|null;readonly reviewStatus:string|null}
export interface AlleleAnswer{
 readonly id:number;readonly legacyName:string;readonly proteinName:string|null;readonly cdnaName:string|null;readonly cftrClass:string|null;
 readonly predicted:{readonly category:'null'|'not_null'|'undetermined';readonly basis:string}|null;
 readonly f508del:boolean;readonly fdaTable6:{readonly name:string;readonly sublist:string;readonly revision:string}|null;
 readonly catalogue:string|null;readonly cftr2:SourceVerdict;readonly clinvar:SourceVerdict;readonly status:string|null;
}
export interface GenotypeAnswer{
 readonly rule:string;readonly computedAt:string;readonly alleles:readonly [AlleleAnswer,AlleleAnswer];
 readonly regimens:readonly RegimenAnswer[];readonly jurisdictionNote:string;readonly notice:string;
}
export const STATUS_TEXT:Readonly<Record<LabelStatus,string>>=Object.freeze({eligible:'Within the label',not_eligible:'Outside the label',undetermined:'Cannot be decided',check:'Check the label'});

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const s=(v:unknown,max=600)=>typeof v==='string'&&v.length<=max?v:null;
const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
const OFFICIAL=/^https:\/\/(www\.ema\.europa\.eu|www\.accessdata\.fda\.gov)\//;
const STATUSES:readonly LabelStatus[]=['eligible','not_eligible','undetermined','check'];

function label(v:unknown):LabelAnswer|null{
 if(!isObj(v))return null;
 const product=s(v.product,80),basis=s(v.basis),source=s(v.source,300),minAge=n(v.minAge);
 if(!product||!basis||!source||!OFFICIAL.test(source)||minAge===null||!STATUSES.includes(v.status as LabelStatus))return null;
 return Object.freeze({product,status:v.status as LabelStatus,basis,flag:s(v.flag),minAge,ageText:s(v.ageText,40)??'age '+minAge+'+',source});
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
  cftr2:verdict(src.cftr2),clinvar:verdict(src.clinvar),status:s(src.status,40)});
}
export function decodeGenotypeAnswer(p:unknown):GenotypeAnswer{
 if(!isObj(p)||!Array.isArray(p.alleles)||!Array.isArray(p.regimens))throw new Error('The genotype answer could not be verified.');
 const a=p.alleles.map(allele);
 const regimens=p.regimens.filter(isObj).flatMap(r=>{
  const us=label(r.us),eu=label(r.eu);
  return typeof r.id==='string'&&r.id in REGIMEN_SHORT&&s(r.name,120)&&us&&eu?[Object.freeze({id:r.id as RegimenId,name:r.name as string,us,eu}) as RegimenAnswer]:[];
 });
 // ETI and Alyftrek are always answered; the older regimens (rule v3) are added when the server sends them.
 if(a.length!==2||!a[0]||!a[1]||!regimens.some(r=>r.id==='eti')||!regimens.some(r=>r.id==='alyftrek'))throw new Error('The genotype answer could not be verified.');
 return Object.freeze({rule:s(p.rule,40)??'',computedAt:s(p.computedAt,40)??'',alleles:Object.freeze([a[0],a[1]]) as readonly [AlleleAnswer,AlleleAnswer],
  regimens:Object.freeze(regimens),jurisdictionNote:s(p.jurisdictionNote)??'',notice:s(p.notice)??''});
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
 if(a.cftrClass)return 'Class '+a.cftrClass+' (catalogue)';
 if(!a.predicted||a.predicted.category==='undetermined')return 'Not recorded; not predictable from the change';
 return (a.predicted.category==='null'?'Predicted class I':'Predicted not class I')+' — '+a.predicted.basis;
}
export const genotypeTitle=(g:GenotypeAnswer)=>g.alleles[0].legacyName+' / '+g.alleles[1].legacyName;
const sourceLine=(v:SourceVerdict,kind:'cftr2'|'clinvar'):string=>{
 if(!v.value)return kind==='cftr2'?'Not listed':'Not in ClinVar';
 if(kind==='cftr2')return v.value+(v.release?' (release '+v.release+')':'');
 return v.value+(v.stars!==null?' · '+v.stars+'★':'')+(v.accession?' · '+v.accession:'');
};
const statusCell=(l:LabelAnswer):Inline=>[{text:STATUS_TEXT[l.status],strong:true},{text:' · '+l.product+', '+l.ageText+'. '+l.basis+(l.flag?' '+l.flag:'')}];

/** The designed PDF: answer first, then the evidence behind it. */
export function genotypeAnswerDocument(g:GenotypeAnswer,trials:TrialSearch|null,passports:readonly [AllelePassport|null,AllelePassport|null]=[null,null],sns:ReadonlyMap<RegimenId,EsFinancing>|null=null):ExportDocument{
 const [a,b]=g.alleles;
 const blocks:Block[]=[
  {type:'note',tone:'info',text:inline(g.jurisdictionNote)},
  {type:'heading',level:2,text:'Modulators: FDA label and EU authorisation'},
  {type:'table',columns:[{label:'Medicine'},{label:'EU (EMA) — applies in Spain'},{label:'US (FDA)'}],
   rows:g.regimens.map(r=>{const f=sns?.get(r.id);
    return [inline(r.name,{strong:true}),f?[...statusCell(r.eu),{text:' Spain · SNS: ',strong:true},{text:snsLine(f,r.eu.status).text}] as Inline:statusCell(r.eu),statusCell(r.us)];})},
  {type:'list',items:g.regimens.flatMap(r=>{const f=sns?.get(r.id);
   return [[{text:r.eu.product+' (EU): '},{text:r.eu.source,href:r.eu.source}],...(f?[[{text:f.product+' (Spain, SNS): '+f.decision+' '},{text:f.sourceLabel,href:f.sourceUrl}]]:[]),[{text:r.us.product+' (US): '},{text:r.us.source,href:r.us.source}]] as Inline[];})},
  {type:'heading',level:2,text:'Alleles'},
  {type:'table',columns:[{label:''},{label:'Allele 1'},{label:'Allele 2'}],rows:[
   [inline('Legacy name'),inline(a.legacyName,{strong:true}),inline(b.legacyName,{strong:true})],
   [inline('Protein'),inline(a.proteinName??'—'),inline(b.proteinName??'—')],
   [inline('cDNA'),inline(a.cdnaName??'—'),inline(b.cdnaName??'—')],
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
    [inline('Lab response to vanzacaftor (Bihler 2026)'),inline(labText(pa)),inline(labText(pb))]]},
   {type:'paragraph',tone:'muted',text:inline(PASSPORT_SOURCES)});
 }
 if(trials){
  blocks.push({type:'heading',level:2,text:'Clinical trials (ClinicalTrials.gov)'});
  if(trials.trials.length)blocks.push({type:'table',columns:[{label:'Trial'},{label:'Status'},{label:'Phase'},{label:'Sponsor'}],
   rows:trials.trials.map(t=>[[{text:t.nctId,href:t.url,strong:true},{text:' '+t.title}],inline(TRIAL_STATUS[t.status]??t.status),inline(phaseLabel(t.phases)||'—'),inline(t.sponsor??'—')])});
  blocks.push({type:'paragraph',tone:'muted',text:[{text:trials.openTotal+' open of '+trials.total+' trials naming '+trials.term+'. '},{text:'Full search',href:trials.searchUrl}]});
 }
 blocks.push({type:'note',tone:'caution',text:inline(g.notice)});
 return {kind:'Genotype answer',title:genotypeTitle(g),subtitle:'CFTR genotype, two alleles assumed in trans',generatedAt:nowIso(),
  meta:[{label:'Rule',value:inline(g.rule)},{label:'Computed',value:inline(g.computedAt.slice(0,16).replace('T',' ')+' UTC')},{label:'Patient data',value:inline('None stored')}],
  blocks,filename:safeFilename('neumuacFQ-genotype-'+a.legacyName+'-'+b.legacyName)};
}

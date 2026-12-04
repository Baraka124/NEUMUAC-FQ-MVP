/**
 * The genotype answer as a FHIR R4 Bundle following the HL7 Genomics Reporting Implementation Guide
 * 3.0.0 (STU3): a Genomic Report (DiagnosticReport) with two Variant observations, one Genotype
 * observation and one Therapeutic Implication per medicine (the EU decision, which applies in Spain).
 * Built from the same answer the page, the saved case and the PDF show, so the health record gets
 * exactly that answer. No patient is included: the receiving system attaches the subject.
 *
 * Codes checked on 4 Dec 2026 against the published package hl7.fhir.uv.genomics-reporting 3.0.0
 * (profiles, and the code systems used in its examples). The rules extracted from it are in
 * genomics-reporting-3.0.0-rules.json and the tests check every resource against them.
 */
import type {AlleleAnswer,GenotypeAnswer,LabelAnswer,RegimenAnswer} from '../genotypeAnswer';

const IG='http://hl7.org/fhir/uv/genomics-reporting/StructureDefinition/';
const TBD='http://hl7.org/fhir/uv/genomics-reporting/CodeSystem/tbd-codes-cs';
const LOINC='http://loinc.org';
const HGVS='http://varnomen.hgvs.org';
const HGNC='http://www.genenames.org';
const REFSEQ='http://www.ncbi.nlm.nih.gov/refseq';
const CLINVAR='http://www.ncbi.nlm.nih.gov/clinvar';
const SNOMED='http://snomed.info/sct';
/** NeumuacFQ's own codes for the label decision; the IG binding is extensible and holds no label-status concept. */
export const LABEL_STATUS_SYSTEM='https://fq.neumact.org/fhir/CodeSystem/label-status';
export const CASE_CODE_SYSTEM='https://fq.neumact.org/fhir/case-code';
/** CFTR: HGNC:1884; MANE Select transcript NM_000492.4 and its protein NP_000483.3. */
export const CFTR={hgnc:'HGNC:1884',transcript:'NM_000492.4',protein:'NP_000483.3'};

type Json=Record<string,unknown>;
const cc=(system:string,code:string,display?:string):Json=>({coding:[{system,code,...(display?{display}:{})}]});
const cat=[cc('http://terminology.hl7.org/CodeSystem/observation-category','laboratory','Laboratory'),cc('http://terminology.hl7.org/CodeSystem/v2-0074','GE','Genetics')];
const comp=(code:Json,value:Json)=>({code,valueCodeableConcept:value});

export const STATUS_DISPLAY:Readonly<Record<LabelAnswer['status'],string>>={
 eligible:'Within the EU marketing authorisation',not_eligible:'Outside the EU marketing authorisation',
 check:'Check the EU marketing authorisation',undetermined:'Not determined: discuss in the MDT'};

function hgvsCoding(a:AlleleAnswer):string|null{
 const c=a.cdnaName?.trim()??'';
 return /^c\.\S+$/.test(c)&&!c.includes('|')?CFTR.transcript+':'+c:null;
}
function hgvsProtein(a:AlleleAnswer):string|null{
 const p=a.proteinName?.trim()??'';
 return /^p\.\S+$/.test(p)&&!p.includes('|')?CFTR.protein+':'+p:null;
}

function variant(a:AlleleAnswer,homozygous:boolean,status:string):Json{
 const coding=hgvsCoding(a),protein=hgvsProtein(a);
 return {resourceType:'Observation',meta:{profile:[IG+'variant']},status,category:cat,
  code:cc(LOINC,'69548-6','Genetic variant assessment'),
  valueCodeableConcept:cc(LOINC,'LA9633-4','Present'),
  component:[
   comp(cc(LOINC,'48018-6','Gene studied [ID]'),cc(HGNC,CFTR.hgnc,'CFTR')),
   ...(coding?[comp(cc(LOINC,'51958-7','Transcript reference sequence [ID]'),cc(REFSEQ,CFTR.transcript,CFTR.transcript)),
    comp(cc(LOINC,'48004-6','DNA change (c.HGVS)'),cc(HGVS,coding,coding))]:[]),
   ...(protein?[comp(cc(LOINC,'48005-3','Amino acid change (pHGVS)'),cc(HGVS,protein,protein))]:[]),
   ...(a.clinvar.accession?[comp(cc(LOINC,'81252-9','Discrete genetic variant'),cc(CLINVAR,a.clinvar.accession,a.clinvar.accession))]:[]),
   comp(cc(LOINC,'48002-0','Genomic source class'),cc(LOINC,'LA6683-2','Germline')),
   comp(cc(LOINC,'53034-5','Allelic state'),homozygous?cc(LOINC,'LA6705-3','Homozygous'):cc(LOINC,'LA6706-1','Heterozygous')),
   {code:cc(TBD,'conclusion-string'),valueString:'Legacy name '+a.legacyName+(a.cftrClass?'; CFTR class '+a.cftrClass+' in the catalogue':'')+'.'}]};
}

function implication(r:RegimenAnswer,genotypeRef:string,status:string):Json{
 const eu=r.eu;
 return {resourceType:'Observation',meta:{profile:[IG+'therapeutic-implication']},status,category:cat,
  code:cc(TBD,'therapeutic-implication','Therapeutic Implication'),
  derivedFrom:[{reference:genotypeRef}],
  component:[
   comp(cc(LOINC,'51963-7','Medication assessed'),{text:eu.product+' ('+r.name.toLowerCase()+')'}),
   comp(cc(TBD,'therapeutic-implication','Therapeutic Implication'),{...cc(LABEL_STATUS_SYSTEM,eu.status,STATUS_DISPLAY[eu.status]),text:STATUS_DISPLAY[eu.status]}),
   comp(cc(LOINC,'81259-4','Associated phenotype'),cc(SNOMED,'190905008','Cystic fibrosis')),
   {code:cc(TBD,'conclusion-string'),valueString:eu.basis+' Minimum age '+(eu.minAge===0?'from 1 month':eu.minAge+' years')+'. Source: '+eu.source}]};
}

export interface ExportOptions{readonly caseCode?:string|null;readonly status?:'final'|'preliminary';readonly uuid?:()=>string}

/** The answer as a FHIR R4 collection Bundle (Genomics Reporting IG 3.0.0). */
export function genotypeAnswerBundle(g:GenotypeAnswer,opts:ExportOptions={}):Json{
 const uuid=opts.uuid??(()=>crypto.randomUUID());
 const status=opts.status??'final';
 const [a,b]=g.alleles;
 const homozygous=a.id===b.id;
 const ref=()=>'urn:uuid:'+uuid();
 const variants=(homozygous?[a]:[a,b]).map(x=>({fullUrl:ref(),resource:variant(x,homozygous,status)}));
 const genotypeUrl=ref();
 const genotype={fullUrl:genotypeUrl,resource:{resourceType:'Observation',meta:{profile:[IG+'genotype']},status,category:cat,
  code:cc(LOINC,'84413-4','Genotype display name'),
  valueCodeableConcept:{text:'CFTR '+a.legacyName+' / '+b.legacyName},
  component:[comp(cc(LOINC,'48018-6','Gene studied [ID]'),cc(HGNC,CFTR.hgnc,'CFTR')),
   {code:cc(TBD,'conclusion-string'),valueString:g.phaseNote??'The two alleles are assumed to be in trans.'}],
  derivedFrom:variants.map(v=>({reference:v.fullUrl}))}};
 const implications=g.regimens.map(r=>({fullUrl:ref(),resource:implication(r,genotypeUrl,status)}));
 const report={fullUrl:ref(),resource:{resourceType:'DiagnosticReport',meta:{profile:[IG+'genomic-report']},status,
  ...(opts.caseCode?{identifier:[{system:CASE_CODE_SYSTEM,value:opts.caseCode}]}:{}),
  category:[cc('http://terminology.hl7.org/CodeSystem/v2-0074','GE','Genetics')],
  code:cc(LOINC,'51969-4','Genetic analysis report'),
  issued:g.computedAt||new Date().toISOString(),
  result:[...variants,genotype,...implications].map(e=>({reference:e.fullUrl})),
  conclusion:[g.jurisdictionNote,'Rule '+g.rule+'.',g.notice].filter(Boolean).join(' ')}};
 return {resourceType:'Bundle',type:'collection',timestamp:new Date().toISOString(),
  entry:[report,...variants,genotype,...implications]};
}

export function fhirFilename(g:GenotypeAnswer,caseCode?:string|null):string{
 const base=(caseCode?'neumuacFQ-case-'+caseCode+'-':'neumuacFQ-genotype-')+g.alleles[0].legacyName+'-'+g.alleles[1].legacyName;
 return base.normalize('NFKD').replace(/[^\w.-]+/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'').slice(0,120)+'.fhir.json';
}

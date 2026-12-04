import {describe,expect,it} from 'vitest';
import RULES from './genomics-reporting-3.0.0-rules.json';
import {CFTR,genotypeAnswerBundle,fhirFilename,LABEL_STATUS_SYSTEM} from './genomicsExport';
import {decodeGenotypeAnswer} from '../genotypeAnswer';

type Json=Record<string,any>;
type Rule={url:string;type:string;required:string[];forbidden:string[];patterns:{code?:{system:string;code:string};category?:{system:string;code:string}[]};
 components:Record<string,{system:string;code:string;valueMin?:number;valueTypes?:string[]}>};
const PROFILES=RULES.profiles as unknown as Record<string,Rule>;
const byUrl=new Map(Object.values(PROFILES).map(p=>[p.url,p]));
const has=(cc:Json|undefined,p:{system:string;code:string})=>!!cc?.coding?.some((c:Json)=>c.system===p.system&&c.code===p.code);
const valueOf=(o:Json)=>Object.keys(o).find(k=>k.startsWith('value'));

/** Every rule of the published profile that this export can meet or break. */
function conformance(r:Json):string[]{
 const errors:string[]=[];
 const urls:string[]=r.meta?.profile??[];
 if(!urls.length)return ['no profile'];
 for(const url of urls){
  const p=byUrl.get(url);if(!p){errors.push('unknown profile '+url);continue;}
  if(r.resourceType!==p.type)errors.push('type');
  for(const f of p.required){const k=f==='value[x]'?valueOf(r):f;if(!k||r[k]===undefined||(Array.isArray(r[k])&&!r[k].length))errors.push('missing '+f);}
  for(const f of p.forbidden){if(f==='value[x]'?valueOf(r):r[f]!==undefined)errors.push('forbidden '+f);}
  if(p.patterns.code&&!has(r.code,p.patterns.code))errors.push('code');
  for(const c of p.patterns.category??[])if(!(r.category??[]).some((x:Json)=>has(x,c)))errors.push('category '+c.code);
  for(const comp of r.component??[]){
   const slice=Object.entries(p.components).find(([,s])=>has(comp.code,s));
   if(!slice){errors.push('component not in profile: '+JSON.stringify(comp.code));continue;}
   const [name,s]=slice;const k=valueOf(comp);
   if((s.valueMin??0)>=1&&!k)errors.push(name+' has no value');
   if(k&&s.valueTypes?.length&&!s.valueTypes.some(t=>k.toLowerCase()==='value'+t.toLowerCase()))errors.push(name+' value type '+k);
  }
 }
 return errors;
}

const src={cftr2:{value:'CF-causing',listed:true},clinvar:{value:'Pathogenic',stars:4,listed:true,accession:'VCV000007105'},status:'all_agree'};
const lab=(product:string,status:string,minAge=2)=>({product,status,basis:'Basis.',flag:null,minAge,source:'https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio'});
const answer=(second:Json)=>decodeGenotypeAnswer({rule:'genotype-answer-v4',computedAt:'2026-12-04T17:00:00Z',phaseNote:'Assumed in trans.',
 alleles:[{id:18,legacyName:'F508del',proteinName:'p.Phe508del',cdnaName:'c.1521_1523delCTT',cftrClass:'II',f508del:true,sources:src},second],
 regimens:[{id:'eti',name:'Elexacaftor / tezacaftor / ivacaftor',us:lab('Trikafta','eligible'),eu:lab('Kaftrio + Kalydeco','eligible')},
  {id:'alyftrek',name:'Vanzacaftor / tezacaftor / deutivacaftor',us:lab('Alyftrek','eligible',6),eu:lab('Alyftrek','eligible',6)},
  {id:'ivacaftor',name:'Ivacaftor (monotherapy)',us:lab('Kalydeco','check',0),eu:lab('Kalydeco','not_eligible',0)}],
 jurisdictionNote:'In Spain the EU (EMA) marketing authorisation applies.',notice:'Not a prescription.'});
const G542X={id:19,legacyName:'G542X',proteinName:'p.Gly542Ter',cdnaName:'c.1624G>T',cftrClass:'I',sources:{cftr2:{listed:false},clinvar:{listed:false}}};
let n=0;const uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0');

describe('FHIR Genomics Reporting export (IG 3.0.0)',()=>{
 it('every resource meets the published profile it claims',()=>{
  const b=genotypeAnswerBundle(answer(G542X),{uuid,caseCode:'MDT-7'}) as Json;
  expect(b.resourceType).toBe('Bundle');expect(b.type).toBe('collection');
  for(const e of b.entry)expect(conformance(e.resource),e.resource.meta.profile[0]).toEqual([]);
  expect(b.entry.map((e:Json)=>e.resource.meta.profile[0].split('/').pop())).toEqual(
   ['genomic-report','variant','variant','genotype','therapeutic-implication','therapeutic-implication','therapeutic-implication']);
 });
 it('references resolve inside the bundle and nothing names a patient',()=>{
  const b=genotypeAnswerBundle(answer(G542X),{uuid}) as Json;
  const urls=new Set(b.entry.map((e:Json)=>e.fullUrl));
  expect(urls.size).toBe(b.entry.length);
  const refs=JSON.stringify(b).match(/"reference":"[^"]+"/g)!.map(r=>r.slice(13,-1));
  for(const r of refs)expect(urls.has(r),r).toBe(true);
  expect(JSON.stringify(b)).not.toMatch(/"subject"|Patient\//);
 });
 it('carries the EU decision per medicine, the HGVS names on the MANE transcript and the case code',()=>{
  const b=genotypeAnswerBundle(answer(G542X),{uuid,caseCode:'MDT-7'}) as Json;
  const [report,v1,v2,geno,eti,,iva]=b.entry.map((e:Json)=>e.resource);
  expect(report.identifier).toEqual([{system:'https://fq.neumact.org/fhir/case-code',value:'MDT-7'}]);
  expect(report.result).toHaveLength(6);
  const hgvs=(v:Json)=>v.component.find((c:Json)=>c.code.coding[0].code==='48004-6')?.valueCodeableConcept.coding[0].code;
  expect(hgvs(v1)).toBe(CFTR.transcript+':c.1521_1523delCTT');
  expect(hgvs(v2)).toBe('NM_000492.4:c.1624G>T');
  expect(v1.component.find((c:Json)=>c.code.coding[0].code==='81252-9').valueCodeableConcept.coding[0]).toMatchObject({system:'http://www.ncbi.nlm.nih.gov/clinvar',code:'VCV000007105'});
  expect(v2.component.some((c:Json)=>c.code.coding[0].code==='81252-9')).toBe(false);
  expect(geno.valueCodeableConcept.text).toBe('CFTR F508del / G542X');
  const status=(o:Json)=>o.component.find((c:Json)=>c.code.coding[0].code==='therapeutic-implication').valueCodeableConcept.coding[0];
  expect(status(eti)).toMatchObject({system:LABEL_STATUS_SYSTEM,code:'eligible'});
  expect(status(iva)).toMatchObject({code:'not_eligible',display:'Outside the EU marketing authorisation'});
  expect(eti.derivedFrom).toEqual([{reference:b.entry[3].fullUrl}]);
 });
 it('one variant observation, homozygous, for the same allele twice',()=>{
  const g=answer({id:18,legacyName:'F508del',proteinName:'p.Phe508del',cdnaName:'c.1521_1523delCTT',cftrClass:'II',f508del:true,sources:src});
  const b=genotypeAnswerBundle(g,{uuid}) as Json;
  const variants=b.entry.filter((e:Json)=>e.resource.meta.profile[0].endsWith('/variant'));
  expect(variants).toHaveLength(1);
  expect(variants[0].resource.component.find((c:Json)=>c.code.coding[0].code==='53034-5').valueCodeableConcept.coding[0].code).toBe('LA6705-3');
 });
 it('leaves out HGVS names it cannot state exactly',()=>{
  const b=genotypeAnswerBundle(answer({id:929,legacyName:'W1282C',proteinName:'p.Trp1282Cys',cdnaName:'c.3846G>C|c.3846G>T',sources:{}}),{uuid}) as Json;
  const v2=b.entry[2].resource;
  expect(v2.component.some((c:Json)=>c.code.coding[0].code==='48004-6')).toBe(false);
  expect(v2.component.find((c:Json)=>c.code.coding[0].code==='48005-3').valueCodeableConcept.coding[0].code).toBe('NP_000483.3:p.Trp1282Cys');
  expect(conformance(v2)).toEqual([]);
 });
 it('the conformance check itself catches a broken resource',()=>{
  const b=genotypeAnswerBundle(answer(G542X),{uuid}) as Json;
  const impl={...b.entry[4].resource,category:[b.entry[4].resource.category[0]],derivedFrom:undefined,valueString:'x'};
  expect(conformance(impl)).toEqual(['missing derivedFrom','forbidden value[x]','category GE']);
  const v={...b.entry[1].resource,component:[{code:{coding:[{system:'http://loinc.org',code:'48018-6'}]}}]};
  expect(conformance(v)).toEqual(['gene-studied has no value']);
 });
 it('names the file after the case or the genotype',()=>{
  expect(fhirFilename(answer(G542X),'MDT-7')).toBe('neumuacFQ-case-MDT-7-F508del-G542X.fhir.json');
  expect(fhirFilename(answer(G542X))).toBe('neumuacFQ-genotype-F508del-G542X.fhir.json');
 });
});

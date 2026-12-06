import {describe,expect,it} from 'vitest';
import {decodeEsFinancing} from './esFinancing';
import {decodeFreshness} from './sourceFreshness';
import {classText,complexText,decodeGenotypeAnswer,genotypeAnswerDocument,trialInput} from './genotypeAnswer';

const allele=(id:number,legacyName:string,extra:Record<string,unknown>={})=>({id,legacyName,proteinName:null,cdnaName:null,cftrClass:'I',f508del:false,fdaTable6:null,
 sources:{cftr2:{value:'CF-causing',tone:'causing',listed:true,release:'2026-01-30'},clinvar:{value:'Pathogenic',stars:2,listed:true,accession:'VCV000000001'},status:'all_agree'},...extra});
const label=(product:string,status:string,source:string,minAge=2)=>({product,status,basis:'Basis.',flag:null,minAge,source});
const payload={rule:'genotype-answer-v1',computedAt:'2026-11-30T17:00:00Z',
 alleles:[allele(1,'G542X'),allele(2,'M470V',{cftrClass:'II',sources:{cftr2:{value:'Non CF-causing',listed:true}}})],
 regimens:[
  {id:'eti',name:'Elexacaftor / tezacaftor / ivacaftor',us:label('Trikafta','not_eligible','https://www.accessdata.fda.gov/x.pdf'),
   eu:{...label('Kaftrio + Kalydeco','eligible','https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio'),flag:'Confirm with the CF team.'}},
  {id:'alyftrek',name:'Vanzacaftor / tezacaftor / deutivacaftor',us:label('Alyftrek','check','https://www.accessdata.fda.gov/y.pdf',6),
   eu:label('Alyftrek','eligible','https://www.ema.europa.eu/en/medicines/human/EPAR/alyftrek',6)}],
 jurisdictionNote:'In Spain the EU (EMA) marketing authorisation applies.',notice:'Not a prescription.'};

describe('genotype answer',()=>{
 it('decodes both labels per medicine and keeps the EU flag',()=>{
  const g=decodeGenotypeAnswer(payload);
  expect(g.regimens.map(r=>[r.id,r.eu.status,r.us.status])).toEqual([['eti','eligible','not_eligible'],['alyftrek','eligible','check']]);
  expect(g.regimens[0]!.eu.flag).toBe('Confirm with the CF team.');
  expect(g.alleles[1].cftr2.value).toBe('Non CF-causing');
 });
 it('accepts the older regimens from rule v3 with their age wording, and ignores unknown ones',()=>{
  const v3={...payload,rule:'genotype-answer-v3',regimens:[...payload.regimens,
   {id:'ivacaftor',name:'Ivacaftor (monotherapy)',us:{...label('Kalydeco','eligible','https://www.accessdata.fda.gov/k',0),ageText:'from 1 month'},
    eu:{...label('Kalydeco','eligible','https://www.ema.europa.eu/en/medicines/human/EPAR/kalydeco',0),ageText:'from 1 month'}},
   {id:'lumacaftor_ivacaftor',name:'Lumacaftor / ivacaftor',us:label('Orkambi','not_eligible','https://www.accessdata.fda.gov/o',1),eu:label('Orkambi','not_eligible','https://www.ema.europa.eu/o',1)},
   {id:'made_up',name:'X',us:label('X','eligible','https://www.accessdata.fda.gov/x'),eu:label('X','eligible','https://www.ema.europa.eu/x')}]};
  const g=decodeGenotypeAnswer(v3);
  expect(g.regimens.map(r=>r.id)).toEqual(['eti','alyftrek','ivacaftor','lumacaftor_ivacaftor']);
  expect(g.regimens[2]!.eu.ageText).toBe('from 1 month');expect(g.regimens[3]!.eu.ageText).toBe('age 1+');
  const doc=genotypeAnswerDocument(g,null);
  expect(JSON.stringify(doc)).toContain('Kalydeco, from 1 month.');
  // Spain (SNS) financing follows the EU decision: financed when eligible, not financed when outside.
  const sns=decodeEsFinancing([
   {regimenId:'ivacaftor',product:'Kalydeco (monotherapy)',scope:'R117H or gating.',ages:'from 4 months',outside:'Infants from 1 to under 4 months are not financed.',conditions:'Hospital dispensing.',decision:'CIPM 19 Jun 2024.',sourceLabel:'Nota CIPM junio 2024',sourceUrl:'https://www.sanidad.gob.es/n.pdf',checkedOn:'2026-12-04'},
   {regimenId:'lumacaftor_ivacaftor',product:'Orkambi',scope:'F508del homozygous.',ages:'from 1 to 11 years',outside:null,conditions:'Hospital dispensing.',decision:'CIPM 269.',sourceLabel:'Acuerdos CIPM 269',sourceUrl:'https://www.sanidad.gob.es/a.pdf',checkedOn:'2026-12-04'}]);
  const withSns=JSON.stringify(genotypeAnswerDocument(g,null,[null,null],sns));
  expect(withSns).toContain('Financed by the SNS, from 4 months. Infants from 1 to under 4 months are not financed.');
  expect(withSns).toContain('Not financed for this genotype');
  expect(withSns).toContain('https://www.sanidad.gob.es/n.pdf');
  // Each source carries the date of the information itself, then the date it was checked.
  const base={title:'t',kind:'regulatory',url:'https://www.ema.europa.eu/k',issuedOn:null,checkedOn:'2026-12-04',recheckDays:30,overdue:false};
  const fresh=decodeFreshness([
   {...base,key:'ema_kalydeco',issuer:'EMA',revision:'WS2551',issuedYear:2025,issuedText:'revised 4 Apr 2025',regimenId:'ivacaftor',role:'eu'},
   {...base,key:'sns_kalydeco',issuer:'Ministerio de Sanidad (CIPM)',kind:'financing',revision:null,issuedYear:2024,issuedText:'agreed 19 Jun 2024',regimenId:'ivacaftor',role:'sns'},
   {...base,key:'fda_orkambi',issuer:'FDA',revision:'S-018',issuedYear:2024,issuedText:'label of 2024 (supplement 018)',regimenId:'lumacaftor_ivacaftor',role:'us',overdue:true}]);
  const dated=JSON.stringify(genotypeAnswerDocument(g,null,[null,null],sns,null,null,null,fresh));
  expect(dated).toContain('EMA · revised 4 Apr 2025 (WS2551) · checked 4 Dec 2026');
  expect(dated).toContain('Ministerio de Sanidad (CIPM) · agreed 19 Jun 2024 · checked 4 Dec 2026');
  expect(dated).toContain('FDA · label of 2024 (supplement 018) · checked 4 Dec 2026 · recheck overdue');
 });
 it('refuses label links that are not the official regulators',()=>{
  const bad={...payload,regimens:[{...payload.regimens[0],eu:{...payload.regimens[0]!.eu,source:'https://example.com/kaftrio'}},payload.regimens[1]]};
  expect(()=>decodeGenotypeAnswer(bad)).toThrow();
 });
 it('searches trials for the non-F508del allele, or F508del when homozygous',()=>{
  const het=decodeGenotypeAnswer({...payload,alleles:[allele(1,'F508del',{f508del:true}),allele(2,'N1303K',{proteinName:'p.Asn1303Lys'})]});
  expect([trialInput(het).legacyName,...trialInput(het).aliases]).toEqual(['N1303K','p.Asn1303Lys']);
  const hom=decodeGenotypeAnswer({...payload,alleles:[allele(1,'F508del',{f508del:true}),allele(1,'F508del',{f508del:true})]});
  expect(trialInput(hom).legacyName).toBe('F508del');
 });
 it('shows a predicted class with its basis only when no class is recorded',()=>{
  const g=decodeGenotypeAnswer({...payload,alleles:[allele(1,'G542X'),allele(2,'A1006E',{cftrClass:null,predictedNull:{category:'not_null',basis:'Missense change (p.Ala1006Glu)'}})]});
  expect(classText(g.alleles[0])).toBe('Class I (catalogue)');
  expect(classText(g.alleles[1])).toBe('Predicted not class I — Missense change (p.Ala1006Glu)');
  const u=decodeGenotypeAnswer({...payload,alleles:[allele(1,'G542X'),allele(2,'711+5G->A',{cftrClass:null,predictedNull:{category:'undetermined',basis:'x'}})]});
  expect(classText(u.alleles[1])).toBe('Not recorded; not predictable from the change');
 });
 it('an allele named in the EU Alyftrek Table 4 is shown as not class I, even when the catalogue says class I (rule v5)',()=>{
  // Live answer for E831X / G542X, 4 Dec 2026.
  const g=decodeGenotypeAnswer({...payload,rule:'genotype-answer-v5',alleles:[
   allele(1,'E831X',{cftrClass:'I',euTable4:{name:'E831X',splice:true,clinical:false,checkedOn:'2026-12-03'}}),allele(2,'G542X')]});
  expect(g.alleles[0].euTable4).toEqual({name:'E831X',splice:true});
  expect(classText(g.alleles[0])).toBe('Not class I: named in the EU Alyftrek Table 4 as responsive (non-canonical splice) (catalogue: class I)');
  expect(g.alleles[1].euTable4).toBeNull();
 });
 it('builds a PDF document with the EU column first and no patient data',()=>{
  const doc=genotypeAnswerDocument(decodeGenotypeAnswer(payload),null);
  expect(doc.title).toBe('G542X / M470V');
  const table=doc.blocks.find(b=>b.type==='table');
  expect(table&&table.type==='table'?table.columns.map(c=>c.label):[]).toEqual(['Medicine','EU (EMA) — applies in Spain','US (FDA)']);
  expect(doc.meta.find(m=>m.label==='Patient data')?.value[0]?.text).toBe('None stored');
 });
 it('rule v4: a complex allele is shown once, with its published evidence per medicine and the phase note',()=>{
  const cx={components:[{name:'L467F'},{name:'F508del'}],containsF508del:true,nullComponent:false};
  const ev={regimenId:'eti',finding:'reduced',summary:'No benefit in two patients.',citation:'Sondo 2022',url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC8952007/',allele:1,alleleName:'L467F;F508del'};
  const v4={...payload,rule:'genotype-answer-v4',phaseNote:'Assumed in trans.',
   alleles:[allele(540,'L467F;F508del',{cftrClass:'II',complex:cx}),allele(2,'G542X')],
   regimens:payload.regimens.map((r,i)=>({...r,complexEvidence:i===0?[ev,{...ev,url:'https://evil.example/x'}]:[]}))};
  const g=decodeGenotypeAnswer(v4);
  expect(g.phaseNote).toBe('Assumed in trans.');
  expect(complexText(g.alleles[0])).toBe('Complex allele: L467F + F508del in cis');
  expect(complexText(g.alleles[1])).toBe('Single variant');
  // Only evidence from a recognised literature host is kept.
  expect(g.regimens[0]!.complexEvidence.map(e=>e.finding)).toEqual(['reduced']);
  const doc=JSON.stringify(genotypeAnswerDocument(g,null));
  expect(doc).toContain('Published evidence for the complex allele');
  expect(doc).toContain('Reduced or no response reported');
  expect(doc).toContain('Complex allele: L467F + F508del in cis');
  expect(doc).toContain('Assumed in trans.');
  // Older payloads without the v4 fields still decode.
  expect(decodeGenotypeAnswer(payload).regimens[0]!.complexEvidence).toEqual([]);
 });
});


describe('Swiss column (live payload, 2026-12-06)',()=>{
 it('keeps answers whose official source is Swissmedic AIPS',()=>{
  const ch={flag:null,basis:'Neither allele is F508del or listed in the Swiss product information (Table 7, valid from 1 Jul 2026).',minAge:2,source:'https://www.swissmedicinfo-pro.ch/SearchPage?authnr=67773',status:'not_eligible',product:'Trikafta'};
  const eu={flag:null,basis:'Allele 1 is class II in the catalogue (not class I).',minAge:2,source:'https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio',status:'eligible',product:'Kaftrio + Kalydeco'};
  const us={flag:null,basis:'x',minAge:2,source:'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/212273.pdf',status:'eligible',product:'Trikafta'};
  const g=decodeGenotypeAnswer({alleles:[{id:637,legacyName:'I1005R'},{id:19,legacyName:'G542X'}],regimens:[{id:'eti',name:'Elexacaftor / tezacaftor / ivacaftor',eu,us,ch,complexEvidence:[]},{id:'alyftrek',name:'Vanzacaftor / tezacaftor / deutivacaftor',eu,us,ch,complexEvidence:[]}],jurisdictionNote:'n',notice:'n',phaseNote:null});
  expect(g.regimens[0]!.ch?.status).toBe('not_eligible');
  expect(g.regimens[0]!.ch?.source).toContain('swissmedicinfo-pro.ch');
 });
 it('still refuses a source outside the official hosts',()=>{
  const bad={flag:null,basis:'b',minAge:2,source:'https://example.org/label',status:'eligible',product:'X'};
  const eu={flag:null,basis:'b',minAge:2,source:'https://www.ema.europa.eu/a',status:'eligible',product:'K'};
  const g=decodeGenotypeAnswer({alleles:[{id:1,legacyName:'A'},{id:2,legacyName:'B'}],regimens:[{id:'eti',name:'n',eu,us:eu,ch:bad,complexEvidence:[]},{id:'alyftrek',name:'n',eu,us:eu,ch:bad,complexEvidence:[]}],jurisdictionNote:'n',notice:'n',phaseNote:null});
  expect(g.regimens[0]!.ch).toBeNull();
 });
});

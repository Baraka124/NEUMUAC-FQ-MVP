import {describe,expect,it} from 'vitest';
import {decodeGenotypeAnswer} from './genotypeAnswer';
import {alleleCausality,decodeRoute,routeReason} from './rareRoute';

const lab=(p:string,st:string,src:string)=>({product:p,status:st,basis:'B.',flag:null,minAge:2,source:src});
const g=(eti:string,aly:string,ev:unknown[]=[])=>decodeGenotypeAnswer({rule:'genotype-answer-v4',computedAt:'',jurisdictionNote:'',notice:'',
 alleles:[{id:1,legacyName:'G542X',sources:{cftr2:{value:'CF-causing',listed:true}}},{id:2,legacyName:'M470V',sources:{cftr2:{value:'Non CF-causing',listed:true}}}],
 regimens:[{id:'eti',name:'ETI',eu:lab('Kaftrio + Kalydeco',eti,'https://www.ema.europa.eu/a'),us:lab('Trikafta','not_eligible','https://www.accessdata.fda.gov/a'),complexEvidence:ev},
  {id:'alyftrek',name:'Aly',eu:lab('Alyftrek',aly,'https://www.ema.europa.eu/b'),us:lab('Alyftrek','check','https://www.accessdata.fda.gov/b')}]});

describe('outside the label: next steps',()=>{
 it('is shown when nothing is within the EU label, and says when part cannot be decided',()=>{
  expect(routeReason(g('not_eligible','not_eligible'))).toBe('No modulator is within the EU label for this genotype.');
  expect(routeReason(g('undetermined','undetermined'))).toContain('cannot be decided');
 });
 it('is not shown when a modulator is within the label without contrary evidence',()=>{
  expect(routeReason(g('eligible','eligible'))).toBeNull();
 });
 it('is shown for an eligible genotype whose complex allele has evidence of reduced response',()=>{
  const ev=[{allele:1,alleleName:'L467F;F508del',finding:'reduced',summary:'S.',citation:'C.',url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC8952007/',regimenId:'eti'}];
  expect(routeReason(g('eligible','eligible',ev))).toBe('Within the EU label, but published evidence suggests reduced or no response: ETI (L467F;F508del).');
 });
 it('states what CFTR2 says of each allele',()=>{
  const a=g('not_eligible','not_eligible').alleles;
  expect(alleleCausality(a[0])).toBe('G542X: CF-causing in CFTR2.');
  expect(alleleCausality(a[1])).toBe('M470V: "Non CF-causing" in CFTR2; it may not explain CF on its own.');
 });
 it('keeps only known steps from recognised sources',()=>{
  const s=decodeRoute([{key:'spain',title:'T',body:'B',sourceLabel:'RD 1015/2009',sourceUrl:'https://www.boe.es/buscar/act.php?id=BOE-A-2009-12002'},
   {key:'confirm',title:'T',body:'B',sourceLabel:'ECFS',sourceUrl:'https://eprints.soton.ac.uk/487818/',extraLabel:'CFTR-France',extraUrl:'https://cftr.iurc.montp.inserm.fr/cgi-bin/about_HowToUseIt.cgi'},
   {key:'other',title:'T',body:'B',sourceLabel:'X',sourceUrl:'https://www.boe.es/x'},{key:'care',title:'T',body:'B',sourceLabel:'X',sourceUrl:'https://evil.example/'}]);
  expect(s.map(x=>x.key)).toEqual(['spain','confirm']);
  expect(s[1]!.extra?.label).toBe('CFTR-France');
 });
});

import {describe,expect,it} from 'vitest';
import {classIText,decodePassport,euLabelText,labText,observedCategoryText,observedText} from './allelePassport';

const raw=(extra:Record<string,unknown>={})=>({allele:{id:42,legacyName:'N1303K'},
 euLabels:{kalydecoMonotherapy:null,symkeviSecondAllele:null,alyftrekTable4:[{name:'N1303K',clinical:false,frtOther:false,nonCanonicalSplice:false,complex:false,hbe:true}]},
 usLabels:{trikaftaTable6:{name:'N1303K'},kalydecoTable3:null},
 classI:{listed:false},laboratory:{bihler2026:[{name:'N1303K',response:'non_responsive',spliceFlag:false,cftr2Alleles:3551}]},...extra});

describe('evidence passport',()=>{
 it('keeps the sources apart and words them plainly',()=>{
  const p=decodePassport(raw(),42);
  expect(euLabelText(p)).toBe('Alyftrek Table 4 · ETI clinical + HBE data');
  expect(labText(p)).toBe('Non-responsive in vitro');
  expect(classIText(p)).toBe('Not on the list');
 });
 it('names the EU monotherapy and the class I group when present',()=>{
  const p=decodePassport(raw({euLabels:{kalydecoMonotherapy:'G551D',alyftrekTable4:[{name:'G551D',clinical:true}]},classI:{listed:false},laboratory:{}}),42);
  expect(euLabelText(p)).toBe('Kalydeco monotherapy; Alyftrek Table 4 · clinical data');
  expect(labText(p)).toBe('Not tested in the study');
  const c=decodePassport(raw({classI:{listed:true,group:'E',meaning:'Exceptional class I, no ETI data'}}),42);
  expect(classIText(c)).toBe('Exceptional class I, no ETI data');
 });
 it('refuses a passport for another variant',()=>{
  expect(()=>decodePassport(raw(),43)).toThrow();
 });
 it('shows observed response only for well-formed approved records',()=>{
  const ok={regimen:'eti',category:'probably_responsive',n:2,printedName:'N1303K',complex:false,citation:'Lancet Respir Med 2024;12(11):888-900',locator:'Table 4',url:'https://doi.org/10.1016/S2213-2600(24)00208-X'};
  const p=decodePassport(raw({observedResponse:[ok,{...ok,url:'https://example.org/x'},{...ok,category:'responsive'},{...ok,category:'maybe'}]}),42);
  expect(p.observed).toHaveLength(1);
  expect(observedText(p)).toBe('ETI · probably responsive (2 people responded)');
  expect(observedText(p,'es')).toBe('ETI · probablemente con respuesta (2 personas respondieron)');
  expect(observedText(decodePassport(raw(),42))).toBeNull();
  expect(observedCategoryText({category:'non_responsive',n:null})).toBe('non-responsive (3 or more people did not respond)');
 });
});

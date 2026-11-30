import {describe,expect,it} from 'vitest';
import {decodeQuality,pct,validationReport} from './quality';

const snapshot={takenAt:'2026-11-30T16:50:13Z',metrics:{
 sources:{variants:2172,comparable:1374,agree:1374,disagree:0,catalogueOnlyCausing:67,inCftr2:2092,inClinvar:1498,
  byStatus:{all_agree:1374,official_uncertain:349,no_interpretation:256,official_only:126,catalogue_only:67}},
 consistency:[{check:'fda_listed_not_eligible',label:'On FDA Trikafta Table 6, but the catalogue predicts non-response or says "not eligible"',count:1,examples:[{id:15,name:'N1303K'}]},
  {check:'causing_without_class',label:'CF-causing in CFTR2 but no CFTR class',count:161,examples:[{id:408,name:'A1006E'}]}],
 benchmark:{total:295,passed:295,accuracy:100,ambiguousAccepted:5,byOrigin:{cftr2_top100:{total:280,passed:280},hand_checked:{total:15,passed:15}},failures:[]},
 evidence:{total:154,byReview:{pending:154},byVerification:{variant_in_abstract:35},byGrade:{low:48}},
 curation:{total:0,byStatus:{},medianHoursToDecision:null},drafts:{open:122},literature:{open:46,background:35},
 dataVersions:{at:'2026-11-30T16:50:13Z',catalogue:{version:1,since:'2026-11-30T16:34:08Z'},cftr2:{release:'2026-01-30',label:'CFTR2 30 Jan 2026'},clinvar:{snapshot:'2026-11-30',label:''},fdaTable6:'03/2026',rules:{}}},
 history:[{takenAt:'2026-11-30T16:50:13Z',agree:1374,comparable:1374,disagree:0,catalogueOnlyCausing:67,benchmark:100}]};

describe('quality',()=>{
 it('decodes the snapshot and computes agreement',()=>{
  const q=decodeQuality(snapshot);
  expect(pct(q.sources.agree,q.sources.comparable)).toBe(100);
  expect(q.consistency[0]!.examples[0]!.name).toBe('N1303K');
  expect(q.benchmark.byOrigin.hand_checked).toEqual({total:15,passed:15});
 });
 it('fails closed without metrics',()=>{expect(()=>decodeQuality({takenAt:'x'})).toThrow();});
 it('writes a validation report that states what the benchmark is and is not',()=>{
  const doc=validationReport(decodeQuality(snapshot));
  const text=JSON.stringify(doc.blocks);
  expect(text).toContain('295 of 295 names resolve as expected (100%)');
  expect(text).toContain('not an independent accuracy study');
  expect(doc.meta[0]!.value[0]!.text).toContain('Catalogue v1');
 });
});

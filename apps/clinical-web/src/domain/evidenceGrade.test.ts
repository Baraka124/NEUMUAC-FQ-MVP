import {describe,expect,it} from 'vitest';
import fixture from '../../../../tools/validation/evidence-grade/vectors.json';
import {classifyEvidence,decodeStoredClassification,designFromPublicationTypes,EVIDENCE_RULE_VERSION} from './evidenceGrade';

describe('evidence-design-v1 parity with public.nfq_evidence_classify',()=>{
 it('pins the rule version',()=>{expect(fixture.ruleVersion).toBe(EVIDENCE_RULE_VERSION);});
 it('reproduces every database-computed vector',()=>{
  expect(fixture.vectors.length).toBeGreaterThanOrEqual(180);
  const mismatches=fixture.vectors.filter(v=>{
   const got=classifyEvidence({studyType:v.studyType,publicationTypes:v.publicationTypes,category:v.category,type:v.type,title:v.title});
   return JSON.stringify({...got})!==JSON.stringify(v.expected);
  });
  expect(mismatches).toEqual([]);
 });
});

describe('evidence-design-v1 rules',()=>{
 it('ignores journal impact and stored quality scores entirely',()=>{
  const a=classifyEvidence({type:'pubmed',title:'Cystic fibrosis lung microbiome'});
  expect(a).toMatchObject({design:'unclassified',grade:'ungraded',basis:'none'});
 });
 it('treats unknown design as ungraded, never as very low',()=>{
  expect(classifyEvidence({type:'pubmed',title:'PubMed article 41654435'}).grade).toBe('ungraded');
 });
 it('lets NCBI publication types outrank curator category',()=>{
  expect(classifyEvidence({publicationTypes:['Journal Article','Case Reports'],category:'clinical_trial',type:'pubmed',title:'x'}))
   .toMatchObject({design:'case_report',basis:'pubmed_pubtype'});
 });
 it('ranks the strongest publication type first',()=>{
  expect(designFromPublicationTypes(['Multicenter Study','Randomized Controlled Trial'])).toBe('randomized_trial');
  expect(designFromPublicationTypes(['Journal Article'])).toBeNull();
 });
 it('does not grade registry records or search links as studies',()=>{
  expect(classifyEvidence({type:'clinvar',title:'F508del - ClinVar Record'}).grade).toBe('not_graded');
  expect(classifyEvidence({type:'google_scholar',title:'Search results for R170C on Google Scholar'}).grade).toBe('not_graded');
 });
 it('decodes stored classifications and rejects unknown values',()=>{
  expect(decodeStoredClassification({id:1})).toBeNull();
  expect(decodeStoredClassification({study_design:'laboratory',evidence_grade:'low',grade_basis:'category',grade_rule_version:'evidence-design-v1'}))
   .toEqual({design:'laboratory',grade:'low',basis:'category',ruleVersion:'evidence-design-v1'});
  expect(decodeStoredClassification({study_design:'laboratory',evidence_grade:'excellent',grade_basis:'category',grade_rule_version:'v'})).toBeNull();
 });
});

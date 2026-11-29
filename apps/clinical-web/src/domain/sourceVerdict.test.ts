import {describe,expect,it} from 'vitest';
import {cftr2Tone,clinvarTone,shortDate,sourceConcordance,stars} from './sourceVerdict';
describe('source verdict',()=>{
 it('matches the database concordance categories',()=>{
  expect(sourceConcordance('CF-causing','Pathogenic')).toBe('agree');
  expect(sourceConcordance('CF-causing','Pathogenic/Likely pathogenic')).toBe('agree');
  expect(sourceConcordance('Non CF-causing','Benign')).toBe('agree');
  expect(sourceConcordance('CF-causing',null)).toBe('no_clinvar');
  expect(sourceConcordance('CF-causing','not provided')).toBe('clinvar_not_provided');
  expect(sourceConcordance('No interpretation available','Pathogenic')).toBe('cftr2_uninterpreted');
  expect(sourceConcordance('Varying clinical consequence','Pathogenic')).toBe('cftr2_varying');
  expect(sourceConcordance('CF-causing','Conflicting classifications of pathogenicity')).toBe('clinvar_conflicting');
  expect(sourceConcordance('CF-causing','Uncertain significance')).toBe('clinvar_uncertain');
  expect(sourceConcordance('CF-causing','drug response')).toBe('clinvar_other');
  expect(sourceConcordance('CF-causing','Benign')).toBe('disagree');
 });
 it('maps tones and renders stars and dates',()=>{
  expect(cftr2Tone('CF-causing')).toBe('causing');expect(cftr2Tone('No interpretation available')).toBe('none');
  expect(clinvarTone('Likely benign')).toBe('benign');expect(clinvarTone('Conflicting classifications of pathogenicity')).toBe('uncertain');
  expect(stars(4)).toBe('★★★★');expect(stars(1)).toBe('★☆☆☆');expect(stars(null)).toBe('');
  expect(shortDate('2026-01-30')).toBe('30 Jan 2026');expect(shortDate('bad')).toBe('');
 });
});

import {decodeScientificDossier} from '../services/scientificDossier';
describe('dossier decodes CFTR2 and ClinVar provenance',()=>{
 it('reads release, classification, stars and provenance; rejects malformed values',()=>{
  const d=decodeScientificDossier({id:18,final_determination:'CF-causing',cftr2_release:'2026-01-30',clinvar_id:'VCV000007105',
   clinvar_significance:'Pathogenic',clinvar_stars:4,clinvar_provenance:{variation_id:7105,review_status:'practice guideline',last_evaluated:'2004-03-03'}});
  expect(d).toMatchObject({recordedDetermination:'CF-causing',cftr2Release:'2026-01-30',clinvarSignificance:'Pathogenic',clinvarStars:4,
   clinvarVariationId:7105,clinvarReviewStatus:'practice guideline',clinvarLastEvaluated:'2004-03-03'});
  const bad=decodeScientificDossier({id:18,cftr2_release:'soon',clinvar_stars:9,clinvar_provenance:['x']});
  expect(bad).toMatchObject({cftr2Release:null,clinvarStars:null,clinvarVariationId:null});
 });
});

describe('CFTR2 provenance',()=>{
 it('decodes the official-list check',()=>{
  expect(decodeScientificDossier({id:18,cftr2_provenance:{status:'matches_official',verified_at:'2026-11-29T22:00:00Z'}}))
   .toMatchObject({cftr2Status:'matches_official',cftr2VerifiedAt:'2026-11-29T22:00:00Z'});
  expect(decodeScientificDossier({id:2449,cftr2_provenance:{status:'not_in_cftr2'}}).cftr2Status).toBe('not_in_cftr2');
  expect(decodeScientificDossier({id:1,cftr2_provenance:{status:'trusted'}}).cftr2Status).toBeNull();
 });
});

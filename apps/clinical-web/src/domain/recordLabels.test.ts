import {describe,expect,it} from 'vitest';
import {confidenceLabel,dataStatusLabel,sourceSummaryLabel} from './recordLabels';
describe('record labels',()=>{
 it('maps catalogue codes to readable text',()=>{
  expect(dataStatusLabel('partial_clinical')).toBe('Partial clinical record');
  expect(confidenceLabel('NEEDS_REVIEW')).toBe('Needs review');
  expect(sourceSummaryLabel('CFTR2_2026 / EMA_ALYFTREK_2025')).toBe('CFTR2 (2026 release) · EMA Alyftrek product information (2025)');
  expect(sourceSummaryLabel('CFTR2_2026_Bulk_Import')).toBe('CFTR2 (2026 release)');
 });
 it('keeps unknown codes readable and nulls null',()=>{
  expect(dataStatusLabel('needs_more_data')).toBe('Needs more data');
  expect(sourceSummaryLabel('Some free text')).toBe('Some free text');
  expect(sourceSummaryLabel(null)).toBeNull();
 });
});

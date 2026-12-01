// Readable labels for catalogue codes shown in the variant dossier. The stored code stays
// available (as a tooltip) so the display never hides what the database actually records.
const DATA_STATUS:Readonly<Record<string,string>>={
 complete_clinical:'Complete clinical record',partial_clinical:'Partial clinical record',minimal:'Minimal record'};
const CONFIDENCE:Readonly<Record<string,string>>={
 high:'High',medium:'Medium',moderate:'Moderate',low:'Low',confirmed:'Confirmed',needs_review:'Needs review'};
const SOURCE_TOKENS:Readonly<Record<string,string>>={
 cftr2_2026_bulk_import:'CFTR2 (2026 release)',cftr2_2026:'CFTR2 (2026 release)',
 ema_alyftrek_2025:'EMA Alyftrek product information (2025)',manual_json_import:'Manual catalogue entry'};

function fallback(code:string):string{
 const words=code.replace(/[_]+/g,' ').replace(/\s+/g,' ').trim();
 return words?words.charAt(0).toUpperCase()+words.slice(1).toLowerCase():code;
}
export function dataStatusLabel(code:string|null):string|null{
 if(!code)return null;return DATA_STATUS[code.trim().toLowerCase()]??fallback(code);
}
export function confidenceLabel(code:string|null):string|null{
 if(!code)return null;return CONFIDENCE[code.trim().toLowerCase()]??fallback(code);
}
/** "CFTR2_2026 / EMA_ALYFTREK_2025" → "CFTR2 (2026 release) · EMA Alyftrek product information (2025)". */
export function sourceSummaryLabel(code:string|null):string|null{
 if(!code)return null;
 const parts=code.split('/').map(p=>p.trim()).filter(Boolean)
  .map(p=>SOURCE_TOKENS[p.toLowerCase()]??(/[_]/.test(p)?fallback(p):p));
 return [...new Set(parts)].join(' · ')||null;
}

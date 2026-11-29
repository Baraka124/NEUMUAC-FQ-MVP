/**
 * Variant verdict across official sources: CFTR2 disease liability and ClinVar germline
 * classification. Concordance mirrors nfq_reference.variant_source_concordance in the
 * database so the dossier and curator worklists say the same thing.
 */
export type Tone='causing'|'varying'|'benign'|'uncertain'|'none';
export type Concordance='agree'|'no_clinvar'|'clinvar_not_provided'|'cftr2_uninterpreted'|'cftr2_varying'|
 'clinvar_conflicting'|'clinvar_uncertain'|'clinvar_other'|'disagree';

export function cftr2Tone(d:string|null|undefined):Tone{
 switch(d){
  case 'CF-causing':return 'causing';
  case 'Varying clinical consequence':return 'varying';
  case 'Non CF-causing':return 'benign';
  default:return 'none';
 }
}
export function clinvarTone(s:string|null|undefined):Tone{
 if(!s)return 'none';
 if(/conflicting|uncertain/i.test(s))return 'uncertain';
 if(/^(pathogenic|likely pathogenic)/i.test(s))return 'causing';
 if(/^(benign|likely benign)/i.test(s))return 'benign';
 return 'none';
}
export function sourceConcordance(cftr2:string|null|undefined,clinvar:string|null|undefined):Concordance{
 if(!clinvar)return 'no_clinvar';
 if(/^not provided/i.test(clinvar))return 'clinvar_not_provided';
 if(!cftr2||cftr2==='No interpretation available')return 'cftr2_uninterpreted';
 if(cftr2==='CF-causing'&&/^(pathogenic|likely pathogenic|pathogenic\/likely pathogenic)/i.test(clinvar))return 'agree';
 if(cftr2==='Non CF-causing'&&/^(benign|likely benign|benign\/likely benign)/i.test(clinvar))return 'agree';
 if(cftr2==='Varying clinical consequence')return 'cftr2_varying';
 if(/conflicting/i.test(clinvar))return 'clinvar_conflicting';
 if(/uncertain/i.test(clinvar))return 'clinvar_uncertain';
 if(!/(pathogenic|benign)/i.test(clinvar))return 'clinvar_other';
 return 'disagree';
}
export const CONCORDANCE_TEXT:Readonly<Record<Concordance,{tone:'ok'|'attention'|'neutral';text:string}>>=Object.freeze({
 agree:{tone:'ok',text:'CFTR2 and ClinVar agree.'},
 no_clinvar:{tone:'neutral',text:'No matching ClinVar record.'},
 clinvar_not_provided:{tone:'neutral',text:'ClinVar has no classification for this record.'},
 cftr2_uninterpreted:{tone:'neutral',text:'CFTR2 has not interpreted this variant; ClinVar is the only classification.'},
 cftr2_varying:{tone:'attention',text:'CFTR2 reports a varying clinical consequence; interpret with the second allele and clinical findings.'},
 clinvar_conflicting:{tone:'attention',text:'ClinVar submitters conflict; CFTR2 determination shown for reference.'},
 clinvar_uncertain:{tone:'attention',text:'ClinVar lists uncertain significance while CFTR2 has a determination.'},
 clinvar_other:{tone:'neutral',text:'ClinVar classification is not a disease-liability term.'},
 disagree:{tone:'attention',text:'CFTR2 and ClinVar disagree. Curator review required.'}
});
export const stars=(n:number|null|undefined)=>n===null||n===undefined?'':'★'.repeat(n)+'☆'.repeat(4-n);
export function shortDate(iso:string|null|undefined,locale='en-GB'):string{
 if(!iso||!/^\d{4}-\d{2}-\d{2}/.test(iso))return '';
 const d=new Date(iso.slice(0,10)+'T00:00:00Z');
 return Number.isNaN(d.getTime())?'':d.toLocaleDateString(locale,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
}

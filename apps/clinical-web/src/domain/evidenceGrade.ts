/**
 * NFQ-010 — evidence grading, rubric evidence-design-v1.
 *
 * The authoritative grade is computed in the database (public.nfq_evidence_classify,
 * trigger trg_evidence_grade) and read back with each reference. This module is a
 * line-for-line port used to (a) decode/present the stored grade and (b) preview the
 * grade that NCBI publication types would produce before a member records them.
 * Parity is pinned by tools/validation/evidence-grade/vectors.json.
 *
 * The grade is the starting level of the study DESIGN in the evidence hierarchy
 * (GRADE starting point). It is not an appraisal of bias, precision, directness or
 * of the paper's conclusions, and journal impact factor does not influence it.
 */
export const EVIDENCE_RULE_VERSION='evidence-design-v1';

export type StudyDesign='randomized_trial'|'systematic_review'|'clinical_trial'|'observational'|'case_report'|
 'laboratory'|'narrative_review'|'expert_opinion'|'database_record'|'search_link'|'unclassified';
export type EvidenceGrade='high'|'moderate'|'low'|'very_low'|'not_graded'|'ungraded';
export type GradeBasis='curated'|'pubmed_pubtype'|'category'|'title_pattern'|'source_type'|'none';

export interface EvidenceClassification{
 readonly design:StudyDesign;readonly grade:EvidenceGrade;readonly basis:GradeBasis;readonly ruleVersion:string;
}

const DESIGNS:readonly StudyDesign[]=['randomized_trial','systematic_review','clinical_trial','observational','case_report',
 'laboratory','narrative_review','expert_opinion','database_record','search_link','unclassified'];
const GRADES:readonly EvidenceGrade[]=['high','moderate','low','very_low','not_graded','ungraded'];
const BASES:readonly GradeBasis[]=['curated','pubmed_pubtype','category','title_pattern','source_type','none'];

// Postgres \m / \M word boundaries are written as \b here; the patterns are otherwise identical.
const TEXT_RULES:readonly (readonly [RegExp,StudyDesign])[]=[
 [/(randomi[sz]ed|\brct\b|placebo.controlled|double.blind|phase (iii|iv|3|4)\b)/i,'randomized_trial'],
 [/(meta.analys|systematic review)/i,'systematic_review'],
 [/(clinical trial|phase (i|ii|1|2)\b|open.label)/i,'clinical_trial'],
 [/(cohort|observational|registry|population.based|real.world|multicent|retrospective|prospective)/i,'observational'],
 [/(case report|case series|case stud)/i,'case_report'],
 [/(\bfrt\b|fischer rat|organoid|in vitro|ussing|patch.clamp|forskolin|nasal epithel|bronchial epithel|functional (study|assay)|cell line|hbe cells)/i,'laboratory'],
 [/(\breview\b)/i,'narrative_review'],
 [/(editorial|comment|letter|expert opinion|consensus|guideline)/i,'expert_opinion'],
];
export function designFromText(text:string|null|undefined):StudyDesign|null{
 if(!text||!text.trim())return null;
 for(const [pattern,design] of TEXT_RULES)if(pattern.test(text))return design;
 return null;
}

const PUBTYPE_RULES:readonly (readonly [readonly string[],StudyDesign])[]=[
 [['randomized controlled trial','clinical trial, phase iii','clinical trial, phase iv','pragmatic clinical trial','equivalence trial'],'randomized_trial'],
 [['meta-analysis','systematic review','network meta-analysis'],'systematic_review'],
 [['clinical trial','clinical trial, phase i','clinical trial, phase ii','controlled clinical trial','clinical study','adaptive clinical trial'],'clinical_trial'],
 [['observational study','multicenter study','comparative study','validation study','twin study'],'observational'],
 [['case reports'],'case_report'],
 [['review','scoping review'],'narrative_review'],
 [['editorial','comment','letter','guideline','practice guideline','consensus development conference'],'expert_opinion'],
];
export function designFromPublicationTypes(types:readonly string[]|null|undefined):StudyDesign|null{
 if(!types||!types.length)return null;
 const lower=new Set(types.map(t=>t.toLowerCase()));
 for(const [names,design] of PUBTYPE_RULES)if(names.some(n=>lower.has(n)))return design;
 return null;
}

const GRADE_FOR:Readonly<Record<StudyDesign,EvidenceGrade>>=Object.freeze({
 randomized_trial:'high',systematic_review:'moderate',clinical_trial:'moderate',observational:'moderate',
 case_report:'low',laboratory:'low',narrative_review:'low',expert_opinion:'very_low',
 database_record:'not_graded',search_link:'not_graded',unclassified:'ungraded'
});
const CATEGORY:Readonly<Record<string,StudyDesign>>=Object.freeze({
 clinical_trial:'clinical_trial',case_report:'case_report',functional_study:'laboratory',review:'narrative_review'
});
const PLACEHOLDER=/^(pubmed article [0-9]+|search results for )/i;

export interface ClassifyInput{
 readonly studyType?:string|null;readonly publicationTypes?:readonly string[]|null;
 readonly category?:string|null;readonly type?:string|null;readonly title?:string|null;
}
export function classifyEvidence(input:ClassifyInput):EvidenceClassification{
 let design:StudyDesign|null=designFromText(input.studyType);let basis:GradeBasis='none';
 if(design)basis='curated';
 if(!design){design=designFromPublicationTypes(input.publicationTypes);if(design)basis='pubmed_pubtype';}
 if(!design){design=CATEGORY[(input.category??'').toLowerCase()]??null;if(design)basis='category';}
 if(!design&&!PLACEHOLDER.test(input.title??'')){design=designFromText(input.title);if(design)basis='title_pattern';}
 if(!design){
  const type=(input.type??'').toLowerCase();
  if(type==='clinvar'||type==='cftr2'){design='database_record';basis='source_type';}
  else if(type==='google_scholar'||/^search results for /i.test(input.title??'')){design='search_link';basis='source_type';}
 }
 const d=design??'unclassified';
 return Object.freeze({design:d,grade:GRADE_FOR[d],basis,ruleVersion:EVIDENCE_RULE_VERSION});
}

/** Decodes the stored server classification; null when the row predates grading. */
export function decodeStoredClassification(row:Record<string,unknown>):EvidenceClassification|null{
 const {study_design:d,evidence_grade:g,grade_basis:b,grade_rule_version:v}=row;
 if(d===undefined&&g===undefined)return null;
 if(typeof d!=='string'||!DESIGNS.includes(d as StudyDesign)||typeof g!=='string'||!GRADES.includes(g as EvidenceGrade)||
    typeof b!=='string'||!BASES.includes(b as GradeBasis)||typeof v!=='string'||v.length>40)return null;
 return Object.freeze({design:d as StudyDesign,grade:g as EvidenceGrade,basis:b as GradeBasis,ruleVersion:v});
}

export const GRADE_ORDER:readonly EvidenceGrade[]=['high','moderate','low','very_low','not_graded','ungraded'];

export const GRADE_LABEL:Readonly<Record<EvidenceGrade,string>>=Object.freeze({
 high:'High',moderate:'Moderate',low:'Low',very_low:'Very low',not_graded:'Not a study',ungraded:'Design not established'
});
export const DESIGN_LABEL:Readonly<Record<StudyDesign,string>>=Object.freeze({
 randomized_trial:'Randomised controlled trial',systematic_review:'Systematic review / meta-analysis',
 clinical_trial:'Clinical trial (non-randomised or early phase)',observational:'Observational / registry study',
 case_report:'Case report / series',laboratory:'Laboratory functional study',narrative_review:'Narrative review',
 expert_opinion:'Editorial, letter or guideline',database_record:'Database record (ClinVar / CFTR2)',
 search_link:'Literature search link',unclassified:'Design not recorded'
});
export const BASIS_LABEL:Readonly<Record<GradeBasis,string>>=Object.freeze({
 curated:'curator-recorded study type',pubmed_pubtype:'NCBI PubMed publication types',category:'curator category',
 title_pattern:'title wording',source_type:'source type',none:'no usable design information'
});

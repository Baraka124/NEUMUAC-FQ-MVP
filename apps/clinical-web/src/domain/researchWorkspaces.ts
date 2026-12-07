/** One authoritative description of reachable modern research workspaces.
 * Planned/legacy-only functions must not masquerade as working shortcuts.
 */
export type WorkspaceGroup='clinical'|'evidence'|'governance';
export interface ResearchWorkspace {
  readonly id:string;
  readonly name:string;
  readonly path:string;
  readonly description:string;
  readonly keywords:readonly string[];
  /** Clinical: the answer. Evidence: the proof behind it. Governance: who controls it. */
  readonly group:WorkspaceGroup;
}
export const WORKSPACE_GROUPS:readonly WorkspaceGroup[]=Object.freeze(['clinical','evidence','governance']);
export const researchWorkspaces:readonly ResearchWorkspace[]=Object.freeze([
  {id:'overview',name:'Home',path:'/workspace',description:'Research entry and available tools',keywords:['home','start','overview'],group:'clinical'},
  {id:'genotype',name:'Modulator answer',path:'/genotype',description:'One or two alleles: what each regulator allows, with the official text behind every line',keywords:['genotype','pair','compare','compound','modulator','eligibility','trikafta','alyftrek','kaftrio'],group:'clinical'},
  {id:'cohort',name:'Clinic view',path:'/cohort',description:'A unit\'s genotype list answered for every medicine in the EU, the US and Switzerland',keywords:['clinic','unit','cohort','list','pharmacy','batch','planning'],group:'clinical'},
  {id:'variants',name:'Variants',path:'/variants',description:'Live CFTR nomenclature, classification and evidence',keywords:['search','hgvs','class','f508del'],group:'clinical'},
  {id:'dossier',name:'Evidence requests',path:'/evidence-requests',description:'Send variants, receive a dated evidence dossier: status, labels, papers, records and trials',keywords:['dossier','request','literature','papers','trials','batch','abstracts','evidence pack'],group:'evidence'},
  {id:'quality',name:'Quality & validation',path:'/quality',description:'Measured every night against CFTR2, ClinVar and the official labels',keywords:['quality','validation','accuracy','agreement','benchmark'],group:'evidence'},
  {id:'evidence',name:'Sources & evidence',path:'/evidence',description:'Recorded source links and scientific provenance',keywords:['literature','references','pubmed','sources','curation','evidence'],group:'evidence'},
  {id:'helios',name:'Helios',path:'/helios',description:'Scientific review queue for detected inconsistencies',keywords:['review','curation','audit','helios'],group:'evidence'},
  {id:'changes',name:"What's changed",path:'/changes',description:'Change passports: significant changes in the answer, to review and share',keywords:['changes','passport','updates','what changed','new evidence'],group:'evidence'},
  {id:'reports',name:'Reports & Audit',path:'/reports',description:'Recorded variant validation and conflict chronology, with source-bound export',keywords:['report','validation','audit','events','history','conflict','timeline'],group:'evidence'},
  {id:'intelligence',name:'Coverage',path:'/intelligence',description:'Live recorded-link coverage and research documentation gaps',keywords:['coverage','gaps','analytics','research coverage'],group:'governance'},
  {id:'geography',name:'Geographic atlas',path:'/geography',description:'Public Spain-first geographic reference and protected regional research activity',keywords:['map','spain','geography','galicia','regions','regional'],group:'governance'},
  {id:'governance',name:'Governance',path:'/governance',description:'Verified research membership, protected review eligibility and source oversight',keywords:['governance','membership','roles','permissions','reviewers','authorization','oversight'],group:'governance'}
]);
export interface ResearchShortcut {
  readonly id:string;
  readonly name:string;
  readonly path:string;
  readonly description:string;
  readonly keywords:readonly string[];
}
export const researchShortcuts:readonly ResearchShortcut[]=Object.freeze([
  {id:'class-i',name:'Class I worklist',path:'/variants?class=I',description:'Filter the live variant index by recorded functional class I',keywords:['class one','research','class 1']},
  {id:'staff',name:'Research administration',path:'/admin',description:'Staff identity and permission-readiness workspace',keywords:['staff','sign in','access']}
]);

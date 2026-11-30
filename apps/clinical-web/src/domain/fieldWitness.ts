/**
 * Field-level witness checks for curation and review. For one field, the catalogue
 * value is compared with what CFTR2 (latest release) and ClinVar record, and every
 * verdict says why. The bot suggests; a human proposes and another human decides.
 *
 * Verdicts:
 *  same        identical text
 *  equivalent  same variant, different notation (case, transcript prefix,
 *              deleted/duplicated bases spelled out, 1- vs 3-letter amino acids)
 *  one_of      the source lists several values and the catalogue has one of them
 *  different   a different value
 *  absent      the source has no value for this field
 */
export type CurationField='legacy_name'|'protein_name'|'cdna_name'|'alt_names';
export type Verdict='same'|'equivalent'|'one_of'|'different'|'absent';
export type WitnessSource='cftr2'|'clinvar';
export interface Witness{readonly source:WitnessSource;readonly value:string|null;readonly values:readonly string[];readonly verdict:Verdict;readonly note:string;readonly reference:string|null;readonly url:string|null}
export interface FieldCheck{
 readonly field:CurationField;readonly catalogue:string|null;readonly witnesses:readonly Witness[];
 readonly summary:'agree'|'notation'|'partial'|'differs'|'no_witness';
 readonly suggestion:{readonly value:string;readonly source:WitnessSource;readonly reference:string;readonly reason:string}|null;
}
export interface FieldWitnessData{
 readonly variantId:number;
 readonly catalogue:Readonly<Record<CurationField,string|null>>;
 readonly cftr2:{readonly listed:boolean;readonly release:string|null;readonly lastListedRelease:string|null;readonly values:Readonly<Partial<Record<CurationField,string|null>>>};
 readonly clinvar:{readonly listed:boolean;readonly accession:string|null;readonly variationId:number|null;readonly title:string|null;readonly cdna:string|null;readonly proteinChange:string|null};
}

/* ---------- notation normalisers ---------- */
const AA:Record<string,string>={Ala:'A',Arg:'R',Asn:'N',Asp:'D',Cys:'C',Gln:'Q',Glu:'E',Gly:'G',His:'H',Ile:'I',Leu:'L',Lys:'K',Met:'M',Phe:'F',Pro:'P',Ser:'S',Thr:'T',Trp:'W',Tyr:'Y',Val:'V',Ter:'*',Sec:'U',Pyl:'O'};
/** c. notation: drop transcript prefix, ignore case, drop bases spelled after del/dup. */
export function cdnaKey(v:string):string{
 return v.trim().replace(/^.*?:(?=c\.)/i,'').replace(/\s+/g,'').toLowerCase()
  .replace(/(del|dup)[acgtn]+(?=$|[^a-z])/g,'$1').replace(/^c\.?/,'c.');
}
/** p. notation: drop p., parentheses and transcript; 3-letter → 1-letter; Ter/X → *. */
export function proteinKey(v:string):string{
 let s=v.trim().replace(/^.*?:(?=p\.)/i,'').replace(/^p\./i,'').replace(/[()]/g,'');
 s=s.replace(/(Ala|Arg|Asn|Asp|Cys|Gln|Glu|Gly|His|Ile|Leu|Lys|Met|Phe|Pro|Ser|Thr|Trp|Tyr|Val|Ter|Sec|Pyl)/g,m=>AA[m]!);
 return s.replace(/X/g,'*').toUpperCase();
}
const legacyKey=(v:string)=>v.trim().replace(/\s+/g,'').replace(/->/g,'>').toUpperCase();
export function aliasSet(v:string|null|undefined):string[]{
 if(!v)return [];
 return [...new Set(v.split(/[,;|]/).map(x=>x.trim()).filter(Boolean))];
}
/** HGVS forms from a ClinVar title such as "NM_000492.4(CFTR):c.1645A>C (p.Ser549Arg)". */
export function clinvarTitleForms(title:string|null):{cdna:string|null;protein:string|null}{
 if(!title)return {cdna:null,protein:null};
 const c=/:(c\.[^\s(]+)/.exec(title);const p=/\((p\.[^)]+)\)/.exec(title);
 return {cdna:c?c[1]!:null,protein:p?p[1]!:null};
}

const KEY:Record<CurationField,(v:string)=>string>={cdna_name:cdnaKey,protein_name:proteinKey,legacy_name:legacyKey,alt_names:v=>v.trim()};
function compare(field:CurationField,catalogue:string|null,values:readonly string[]):{verdict:Verdict;note:string}{
 if(!values.length)return {verdict:'absent',note:'No value recorded by this source.'};
 if(!catalogue)return {verdict:'different',note:'The catalogue has no value; the source does.'};
 if(field==='alt_names'){
  const a=new Set(aliasSet(catalogue)),b=aliasSet(values.join(','));
  const missing=b.filter(x=>!a.has(x)),extra=[...a].filter(x=>!b.includes(x));
  if(!missing.length&&!extra.length)return {verdict:'same',note:'Same aliases.'};
  return {verdict:'different',note:[missing.length?'Source adds: '+missing.join(', '):'',extra.length?'Only in catalogue: '+extra.join(', '):''].filter(Boolean).join(' · ')};
 }
 if(values.length===1&&values[0]===catalogue)return {verdict:'same',note:'Identical.'};
 const k=KEY[field](catalogue);const ks=values.map(KEY[field]);
 if(values.length>1){
  const i=ks.indexOf(k);
  if(i>=0)return {verdict:'one_of',note:`The source lists ${values.length} values; the catalogue records ${values[i]===catalogue?'one of them':'one of them in other notation'}.`};
  return {verdict:'different',note:`None of the ${values.length} values listed by the source.`};
 }
 if(ks[0]===k){
  if(field==='cdna_name'){
   const spelled=/(del|dup)[ACGTN]+(?=$|[^A-Za-z])/i.exec(catalogue.replace(/^.*?:(?=c\.)/i,''));
   const sourceSpells=/(del|dup)[ACGTN]+(?=$|[^A-Za-z])/i.test(values[0]!);
   if(spelled&&!sourceSpells)return {verdict:'equivalent',note:`Same position and change type; the source omits the ${spelled[1]!.toLowerCase()==='del'?'deleted':'duplicated'} bases (current HGVS form), so "${spelled[0]!.slice(3)}" is not checked against the reference here.`};
   return {verdict:'equivalent',note:'Same change; only letter case or transcript prefix differs.'};
  }
  return {verdict:'equivalent',note:field==='protein_name'?'Same change, written differently.':'Same name, written differently.'};
 }
 return {verdict:'different',note:'Different value.'};
}

const SUMMARY_ORDER:Verdict[]=['different','one_of','equivalent','same'];
export function checkField(d:FieldWitnessData,field:CurationField):FieldCheck{
 const catalogue=d.catalogue[field]??null;
 const witnesses:Witness[]=[];
 const c2url=d.cftr2.values.legacy_name?'https://cftr2.org/mutation/general/'+encodeURIComponent(d.cftr2.values.legacy_name)+'/':null;
 if(d.cftr2.listed){
  const raw=d.cftr2.values[field]??null;
  const values=raw?(field==='cdna_name'?raw.split('|').map(x=>x.trim()).filter(Boolean):field==='alt_names'?aliasSet(raw):[raw.trim()]):[];
  witnesses.push({source:'cftr2',value:raw,values,...compare(field,catalogue,values),reference:'CFTR2 release '+(d.cftr2.release??''),url:c2url});
 }
 if(d.clinvar.listed&&(field==='cdna_name'||field==='protein_name')){
  const forms=clinvarTitleForms(d.clinvar.title);
  const raw=field==='cdna_name'?(forms.cdna??d.clinvar.cdna):(forms.protein??d.clinvar.proteinChange);
  const values=raw?[raw]:[];
  witnesses.push({source:'clinvar',value:raw,values,...compare(field,catalogue,values),reference:'ClinVar '+(d.clinvar.accession??''),
   url:d.clinvar.variationId?'https://www.ncbi.nlm.nih.gov/clinvar/variation/'+d.clinvar.variationId+'/':null});
 }
 const present=witnesses.filter(w=>w.verdict!=='absent');
 const worst=SUMMARY_ORDER.find(v=>present.some(w=>w.verdict===v));
 const summary=!present.length?'no_witness':worst==='different'?'differs':worst==='one_of'?'partial':worst==='equivalent'?'notation':'agree';
 // Suggest the clearest official value: ClinVar's title form for HGVS fields, CFTR2 for names and aliases.
 let suggestion:FieldCheck['suggestion']=null;
 const pick=(field==='cdna_name'||field==='protein_name')?(present.find(w=>w.source==='clinvar'&&w.values.length===1)??present.find(w=>w.values.length===1)):present.find(w=>w.source==='cftr2');
 if(pick&&(pick.verdict==='different'||pick.verdict==='equivalent')&&pick.value){
  const value=field==='alt_names'?pick.values.join(', '):pick.values[0]!;
  if(value!==catalogue)suggestion={value,source:pick.source,reference:pick.reference??'',
   reason:pick.verdict==='equivalent'?`Aligns the catalogue with the notation used by ${pick.source==='clinvar'?'ClinVar':'CFTR2'} (${pick.reference}). Same variant.`
    :`${pick.source==='clinvar'?'ClinVar':'CFTR2'} (${pick.reference}) records ${value}; the catalogue records ${catalogue??'no value'}.`};
 }
 return {field,catalogue,witnesses,summary,suggestion};
}
/** For reviewers: how a proposed value compares with each official source. */
export function checkProposal(d:FieldWitnessData,field:CurationField,proposed:string):FieldCheck{
 return checkField({...d,catalogue:{...d.catalogue,[field]:proposed}},field);
}
export const SUMMARY_TEXT:Readonly<Record<FieldCheck['summary'],string>>=Object.freeze({
 agree:'Official sources agree',notation:'Same variant, different notation',partial:'Official source lists more than one value',
 differs:'Official sources differ',no_witness:'No official source records this field'
});

/* ---------- decoding + client ---------- */
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=400)=>typeof v==='string'&&v.length<=max?v:null;
export function decodeFieldWitnesses(p:unknown):FieldWitnessData{
 if(!isObj(p)||typeof p.variantId!=='number'||!isObj(p.catalogue)||!isObj(p.cftr2)||!isObj(p.clinvar))throw new Error('Field witnesses could not be verified.');
 const c=p.catalogue,c2=p.cftr2,cv=p.clinvar;
 const fields=(o:Record<string,unknown>)=>({legacy_name:str(o.legacy_name),protein_name:str(o.protein_name),cdna_name:str(o.cdna_name),alt_names:str(o.alt_names,2000)});
 return Object.freeze({variantId:p.variantId,catalogue:Object.freeze(fields(c)),
  cftr2:Object.freeze({listed:c2.listed===true,release:str(c2.release,20),lastListedRelease:str(c2.lastListedRelease,20),values:Object.freeze(c2.listed===true?fields(c2):{})}),
  clinvar:Object.freeze({listed:cv.listed===true,accession:str(cv.accession,20),variationId:typeof cv.variationId==='number'?cv.variationId:null,
   title:str(cv.title),cdna:str(cv.cdna),proteinChange:str(cv.proteinChange)})});
}
export async function fetchFieldWitnesses(config:{endpoint:string;publishableKey:string},variantId:number,signal?:AbortSignal,transport:typeof fetch=fetch):Promise<FieldWitnessData>{
 const url=new URL('/rest/v1/rpc/nfq_variant_field_witnesses',config.endpoint);url.searchParams.set('p_variant_id',String(variantId));
 const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:signal??null,
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,Accept:'application/json'}});
 if(!r.ok)throw new Error('Field witnesses are unavailable.');
 return decodeFieldWitnesses(await r.json());
}

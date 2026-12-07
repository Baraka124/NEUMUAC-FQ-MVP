/**
 * Spanish rendering of the genotype answer.
 *
 * Strategy: the clinical terms come from official Spanish texts (GLOSSARY, with its source), and
 * every sentence the rules can produce has an approved Spanish template (SENTENCES). A sentence
 * without a template is shown in English, marked, and never machine-translated: a clinician
 * reads either the approved Spanish or the original text.
 */
import type {LabelStatus} from './genotypeAnswer';

export interface GlossaryTerm{readonly en:string;readonly es:string;readonly source:string}
/** Terms and where their Spanish wording comes from. */
export const GLOSSARY:readonly GlossaryTerm[]=Object.freeze([
 {en:'Within the label',es:'Dentro de las condiciones autorizadas',source:'Real Decreto 1015/2009 (medicamentos en condiciones diferentes a las autorizadas)'},
 {en:'Outside the label',es:'Fuera de las condiciones autorizadas',source:'Real Decreto 1015/2009'},
 {en:'non-class I mutation',es:'mutación que no sea de Clase I',source:'Kaftrio, ficha técnica (EMA, español), sección 4.1'},
 {en:'CFTR gene',es:'gen regulador de la conductancia transmembrana de la fibrosis quística (CFTR)',source:'Kaftrio, ficha técnica (EMA, español), sección 4.1'},
 {en:'cystic fibrosis (CF)',es:'fibrosis quística (FQ)',source:'Kaftrio, ficha técnica (EMA, español), sección 4.1'},
 {en:'minimal function mutation',es:'mutación de función mínima',source:'Kaftrio, ficha técnica (EMA, español)'},
 {en:'homozygous / heterozygous',es:'homocigóticos / heterocigóticos',source:'Kaftrio, ficha técnica (EMA, español)'},
 {en:'EU product information',es:'ficha técnica (UE)',source:'EMA: «Ficha técnica o resumen de las características del producto»'},
 {en:'Pharmacodynamic properties (5.1)',es:'Propiedades farmacodinámicas (5.1)',source:'Kaftrio, ficha técnica (EMA, español)'},
 {en:'SNS financing',es:'financiación en el SNS',source:'Comisión Interministerial de Precios de los Medicamentos (CIPM)'},
]);

export const STATUS_ES:Readonly<Record<LabelStatus,string>>=Object.freeze({
 eligible:'Dentro de las condiciones autorizadas',not_eligible:'Fuera de las condiciones autorizadas',undetermined:'No se puede determinar',check:'Consultar la ficha técnica'});

const MONTHS:Record<string,string>={Jan:'ene',Feb:'feb',Mar:'mar',Apr:'abr',May:'may',Jun:'jun',Jul:'jul',Aug:'ago',Sep:'sept',Oct:'oct',Nov:'nov',Dec:'dic'};
const date=(d:string)=>d.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/,m=>MONTHS[m]??m);

/** How the rules describe a predicted class (the change itself). */
const PREDICTED:readonly [RegExp,(m:RegExpMatchArray)=>string][]=[
 [/^canonical splice site (.+)$/i,m=>'sitio de splicing canónico '+m[1]],
 [/^complex allele: more than one change$/i,()=>'alelo complejo: más de un cambio'],
 [/^frameshift (.+)$/i,m=>'desplazamiento del marco de lectura '+m[1]],
 [/^in-frame change (.+): a protein is made, shorter or longer$/i,m=>'cambio en fase '+m[1]+': se produce proteína, más corta o más larga'],
 [/^missense change (.+)$/i,m=>'cambio de sentido '+m[1]],
 [/^nonsense change (.+)$/i,m=>'cambio sin sentido '+m[1]],
 [/^not a nonsense, frameshift, canonical splice, missense or in-frame change$/i,()=>'no es un cambio sin sentido, de desplazamiento del marco, de splicing canónico, de sentido ni en fase'],
 [/^truncation at codon (\d+), late in the protein: may escape nonsense-mediated decay and still produce protein(.*)$/i,
  m=>'truncamiento en el codón '+m[1]+', al final de la proteína: puede escapar a la degradación mediada por mutaciones sin sentido y producir proteína'+m[2]],
];
const predicted=(t:string)=>{for(const [re,f] of PREDICTED){const m=t.match(re);if(m)return f(m);}return null;};

/** One sentence of a basis, with its Spanish template. */
const SENTENCES:readonly [RegExp,(m:RegExpMatchArray)=>string|null][]=[
 // Fixed notes of the answer (jurisdiction, phase, notice).
 [/^In Spain the EU \(EMA\) marketing authorisation applies\.$/,()=>'En España se aplica la autorización de comercialización de la UE (EMA).'],
 [/^The FDA \(US\) and Swissmedic \(Switzerland\) texts are shown for comparison; each column follows its own authority\.$/,()=>'Los textos de la FDA (EE.UU.) y de Swissmedic (Suiza) se muestran como comparación; cada columna sigue a su propia autoridad.'],
 [/^The FDA \(US\) text is shown for comparison; each column follows its own authority\.$/,()=>'El texto de la FDA (EE.UU.) se muestra como comparación; cada columna sigue a su propia autoridad.'],
 [/^The two alleles are assumed to be on different chromosomes \(in trans\)\.$/,()=>'Se asume que los dos alelos están en cromosomas distintos (en trans).'],
 [/^If phase is not confirmed, or a targeted panel was used, a variant in cis \(for example (\S+) with (\S+)\) may be missed and change the answer\.$/,m=>`Si la fase no está confirmada, o se usó un panel dirigido, puede pasar inadvertida una variante en cis (por ejemplo, ${m[1]} con ${m[2]}) que cambie la respuesta.`],
 [/^Label rules applied to the catalogue record for clinician and MDT review\.$/,()=>'Reglas de la ficha técnica aplicadas al registro del catálogo, para revisión clínica y del comité multidisciplinar.'],
 [/^Not a prescription; age, phase \(assumed in trans\) and the full product information must be checked\.$/,()=>'No es una prescripción: deben comprobarse la edad, la fase (se asume en trans) y la ficha técnica completa.'],
 [/^Allele ([12]) is F508del\.$/,m=>`El alelo ${m[1]} es F508del.`],
 [/^Both alleles are F508del\.$/,()=>'Ambos alelos son F508del.'],
 [/^Both alleles are F508del, which is not listed in label Table 3 \(revision (\S+)\)\.$/,m=>`Ambos alelos son F508del, que no figura en la tabla 3 de la ficha técnica de la FDA (revisión ${m[1]}).`],
 [/^Allele ([12]) is (.+), listed in label Table 3 \(revision (\S+)\)\.$/,m=>`El alelo ${m[1]} es ${m[2]}, incluida en la tabla 3 de la ficha técnica de la FDA (revisión ${m[3]}).`],
 [/^From 1 month\.$/,()=>'Desde 1 mes.'],
 [/^Allele ([12]) is (.+), listed among the responsive (variants|mutations) in the label \(label of (.+)\)\.$/,
  m=>`El alelo ${m[1]} es ${m[2]}, incluida entre las ${m[3]==='variants'?'variantes':'mutaciones'} con respuesta de la ficha técnica de la FDA (ficha del ${date(m[4]!)}).`],
 [/^Allele ([12]) is listed in label Table 6 as (.+) \((clinical|in vitro) data, revision (\S+)\)\.$/,
  m=>`El alelo ${m[1]} figura en la tabla 6 de la ficha técnica de la FDA como ${m[2]} (datos ${m[3]==='clinical'?'clínicos':'in vitro'}, revisión ${m[4]}).`],
 [/^Neither allele is F508del or listed in label Table 6 \(revision (\S+)\)\.$/,m=>`Ningún alelo es F508del ni figura en la tabla 6 de la ficha técnica de la FDA (revisión ${m[1]}).`],
 [/^Neither allele is among the 97 ivacaftor-responsive mutations listed in the label \(label of (.+)\)\.$/,
  m=>`Ningún alelo está entre las 97 mutaciones con respuesta a ivacaftor de la ficha técnica de la FDA (ficha del ${date(m[1]!)}).`],
 [/^Neither allele is F508del or listed among the responsive variants in the label \(label of (.+)\)\.$/,
  m=>`Ningún alelo es F508del ni figura entre las variantes con respuesta de la ficha técnica de la FDA (ficha del ${date(m[1]!)}).`],
 [/^The label notes that its list is not exhaustive\.$/,()=>'La ficha técnica indica que su lista no es exhaustiva.'],
 [/^Not F508del homozygous, and neither allele is listed among the responsive mutations in the label \(label of (.+)\)\.$/,
  m=>`No es homocigótico para F508del y ningún alelo figura entre las mutaciones con respuesta de la ficha técnica de la FDA (ficha del ${date(m[1]!)}).`],
 [/^Only F508del homozygous genotypes are indicated\.$/,()=>'Solo está indicado en genotipos homocigóticos para F508del.'],
 [/^The indication is F508del homozygous\.$/,()=>'La indicación es para homocigóticos F508del.'],
 [/^The EU indication requires at least one F508del allele; neither allele is F508del\.$/,()=>'La indicación de la UE exige al menos un alelo F508del; ningún alelo es F508del.'],
 [/^Allele ([12]) is F508del and allele ([12]) is (.+), one of the fourteen named in the EU indication\.$/,
  m=>`El alelo ${m[1]} es F508del y el alelo ${m[2]} es ${m[3]}, una de las catorce mutaciones nombradas en la indicación de la UE.`],
 [/^Allele ([12]) is F508del, but allele ([12]) is not one of the fourteen mutations named in the EU indication\.$/,
  m=>`El alelo ${m[1]} es F508del, pero el alelo ${m[2]} no es una de las catorce mutaciones nombradas en la indicación de la UE.`],
 [/^Neither allele is R117H or one of the nine gating mutations named in the EU monotherapy indication\.$/,
  ()=>'Ningún alelo es R117H ni una de las nueve mutaciones de apertura del canal (gating) nombradas en la indicación de la UE en monoterapia.'],
 [/^Allele ([12]) is (.+), named in the EU monotherapy indication \(R117H or a gating mutation\)\.$/,
  m=>`El alelo ${m[1]} es ${m[2]}, nombrada en la indicación de la UE en monoterapia (R117H o una mutación de apertura del canal).`],
 [/^Granules from 1 month \(3 kg to under 25 kg\); tablets from 6 years \(25 kg or more\)\.$/,()=>'Granulado desde 1 mes (de 3 kg a menos de 25 kg); comprimidos desde 6 años (25 kg o más).'],
 [/^For R117H the EU text asks for the poly-T phase to be determined following local clinical recommendations\.$/,
  ()=>'Para R117H, la ficha técnica de la UE indica determinar la fase poli-T según las recomendaciones clínicas locales.'],
 [/^Allele ([12]) \((.+)\) is named in the Alyftrek EU product information \(section 5\.1, Table 4\) as responsive( \(non-canonical splice variant\))?: a CFTR protein is made, so it is not class I\.$/,
  m=>`El alelo ${m[1]} (${m[2]}) figura en la ficha técnica de Alyftrek (UE, sección 5.1, tabla 4) como variante con respuesta${m[3]?' (variante de splicing no canónica)':''}: se produce proteína CFTR, por lo que no es de Clase I.`],
 [/^Allele ([12]) is class (\S+) in the catalogue \(not class I\)\.$/,m=>`El alelo ${m[1]} es de Clase ${m[2]} en el catálogo (no es de Clase I).`],
 [/^Both alleles are class I in the catalogue \(no CFTR protein produced\)\.$/,()=>'Ambos alelos son de Clase I en el catálogo (no se produce proteína CFTR).'],
 [/^Allele ([12]) has no recorded class but is predicted not class I: (.+)\.$/,m=>{const p=predicted(m[2]!);return p?`El alelo ${m[1]} no tiene clase registrada, pero se predice que no es de Clase I: ${p}.`:null;}],
 [/^The EU texts define class I as mutations producing no CFTR protein\.$/,()=>'Los textos de la UE definen la Clase I como las mutaciones que no producen proteína CFTR.'],
 [/^Allele ([12]) is the complex allele (.+), which includes F508del \(class II\) and no change that stops protein production: not class I\.$/,
  m=>`El alelo ${m[1]} es el alelo complejo ${m[2]}, que incluye F508del (Clase II) y ningún cambio que detenga la producción de proteína: no es de Clase I.`],
 [/^Allele ([12]) is the complex allele (.+), which includes F508del\.$/,m=>`El alelo ${m[1]} es el alelo complejo ${m[2]}, que incluye F508del.`],
 [/^The labels list some complex alleles separately \(for example (.+)\); this one is not listed, so whether it meets the F508del criterion is a clinical judgement\.$/,
  m=>`Las fichas técnicas recogen algunos alelos complejos por separado (por ejemplo ${m[1]}); este no figura, por lo que si cumple el criterio F508del es una decisión clínica.`],
 [/^The CFTR class of (?:both alleles is|allele ([12]) is) not recorded and cannot be predicted from the change, so the non-class I rule cannot be applied\.$/,
  m=>`La clase CFTR ${m[1]?'del alelo '+m[1]:'de ambos alelos'} no está registrada y no puede predecirse a partir del cambio, por lo que no puede aplicarse la regla de mutación que no sea de Clase I.`],
 [/^Neither allele qualifies: (.+)\.$/,m=>{
  const parts=m[1]!.split('; ').map(p=>{const x=p.match(/^allele ([12]) is (class I|a complex allele with a change that stops protein production)$/);
   return x?`el alelo ${x[1]} ${x[2]==='class I'?'es de Clase I':'es un alelo complejo con un cambio que detiene la producción de proteína'}`:null;});
  return parts.every(Boolean)?`Ningún alelo cumple: ${parts.join('; ')}.`:null;}],
 [/^Both alleles are class I \(no CFTR protein produced\): (.+)\.$/,m=>{
  const parts=m[1]!.split('; ').map(p=>{const x=p.match(/^allele ([12]) (?:recorded as class I|predicted from the change, (.+))$/);
   if(!x)return null;if(!x[2])return `alelo ${x[1]} registrado como Clase I`;const pr=predicted(x[2]);return pr?`alelo ${x[1]} predicho a partir del cambio, ${pr}`:null;});
  return parts.every(Boolean)?`Ambos alelos son de Clase I (no se produce proteína CFTR): ${parts.join('; ')}.`:null;}],
 [/^Allele ([12]) \((.+)\) produces CFTR protein: (.+)\.$/,m=>{
  const r=m[3]!;let es:string|null=null;
  if(r==='it is named as responsive in the Alyftrek EU product information (Table 4), so a protein is made')es='figura como variante con respuesta en la ficha técnica de Alyftrek de la UE (tabla 4), por lo que se produce proteína';
  else if(r==='it is a complex allele that includes F508del and no change that stops protein production')es='es un alelo complejo que incluye F508del y ningún cambio que detenga la producción de proteína';
  else{const c=r.match(/^it is class (\S+) in the catalogue \(not class I\)$/);if(c)es=`es de Clase ${c[1]} en el catálogo (no es de Clase I)`;
   else{const q=r.match(/^no class is recorded, and it is predicted not class I: (.+)$/);const pr=q?predicted(q[1]!):null;if(pr)es=`no tiene clase registrada y se predice que no es de Clase I: ${pr}`;}}
  return es?`El alelo ${m[1]} (${m[2]}) produce proteína CFTR: ${es}.`:null;}],
 [/^The label indication includes a variant that results in production of CFTR protein \(label revised (\S+)\)\.$/,
  m=>`La indicación de la ficha técnica de la FDA incluye las variantes que dan lugar a la producción de proteína CFTR (ficha revisada ${m[1]}).`],
 [/^No allele is F508del or listed, and the CFTR class of (?:both alleles is|allele ([12]) is) not recorded and cannot be predicted from the change, so whether a CFTR protein is produced cannot be decided\.$/,
  m=>`Ningún alelo es F508del ni figura en la lista, y la clase CFTR ${m[1]?'del alelo '+m[1]:'de ambos alelos'} no está registrada ni puede predecirse a partir del cambio, por lo que no puede decidirse si se produce proteína CFTR.`],
 [/^Neither allele is F508del or listed in label Table 6 \(revision (\S+)\), and neither allele produces CFTR protein \(both class I\)\.$/,
  m=>`Ningún alelo es F508del ni figura en la tabla 6 de la ficha técnica de la FDA (revisión ${m[1]}), y ninguno produce proteína CFTR (ambos de Clase I).`],
 [/^Neither allele is F508del or listed among the responsive variants in the label \(Table 5\), and neither allele produces CFTR protein \(both class I\)\.$/,
  ()=>'Ningún alelo es F508del ni figura entre las variantes con respuesta de la ficha técnica de la FDA (tabla 5), y ninguno produce proteína CFTR (ambos de Clase I).'],
 [/^Burgel et al\. 2025 \(eClinicalMedicine, Table 3\) list this allele among the true class I variants \(no CFTR protein\), while the catalogue records it as producing protein: confirm with the CF team\.$/,
  ()=>'Burgel et al. 2025 (eClinicalMedicine, tabla 3) incluyen este alelo entre las variantes de Clase I verdaderas (sin proteína CFTR), mientras que el catálogo lo registra como productor de proteína: confírmelo con la unidad de FQ.'],
 [/^Allele ([12]) is (.+), listed in the Swiss product information \(Table (\d+), valid from (.+)\)\.$/,
  m=>`El alelo ${m[1]} es ${m[2]}, incluida en la información profesional suiza (tabla ${m[3]}, vigente desde el ${date(m[4]!)}).`],
 [/^Neither allele is F508del or listed in the Swiss product information \(Table (\d+), valid from (.+)\)\.$/,
  m=>`Ningún alelo es F508del ni figura en la información profesional suiza (tabla ${m[1]}, vigente desde el ${date(m[2]!)}).`],
 [/^Allele ([12]) is (.+), named in the Swiss indication \(R117H or a gating mutation\)\.$/,
  m=>`El alelo ${m[1]} es ${m[2]}, nombrada en la indicación suiza (R117H o una mutación de apertura del canal).`],
 [/^Neither allele is R117H or one of the nine gating mutations named in the Swiss indication\.$/,
  ()=>'Ningún alelo es R117H ni una de las nueve mutaciones de apertura del canal (gating) nombradas en la indicación suiza.'],
 [/^Allele ([12]) is F508del and allele ([12]) is (.+), one of the fourteen named in the Swiss indication\.$/,
  m=>`El alelo ${m[1]} es F508del y el alelo ${m[2]} es ${m[3]}, una de las catorce mutaciones nombradas en la indicación suiza.`],
 [/^Allele ([12]) is F508del, but allele ([12]) is not one of the fourteen mutations named in the Swiss indication\.$/,
  m=>`El alelo ${m[1]} es F508del, pero el alelo ${m[2]} no es una de las catorce mutaciones nombradas en la indicación suiza.`],
 [/^The Swiss indication requires at least one F508del allele; neither allele is F508del\.$/,()=>'La indicación suiza exige al menos un alelo F508del; ningún alelo es F508del.'],
 [/^The qualifying allele is listed in CFTR2 as "(.+)"\.$/,m=>`El alelo que cumple figura en CFTR2 como «${m[1]}».`],
 [/^The qualifying allele is not listed in CFTR2\.$/,()=>'El alelo que cumple no figura en CFTR2.'],
 [/^Confirm with the CF team that it explains the disease\.$/,()=>'Confirme con la unidad de FQ que explica la enfermedad.'],
 [/^Allele ([12]) \((.+)\) is a complex allele: several variants in cis\.$/,m=>`El alelo ${m[1]} (${m[2]}) es un alelo complejo: varias variantes en cis.`],
 [/^Response to modulators can differ from that of its parts\.$/,()=>'La respuesta a los moduladores puede diferir de la de sus componentes.'],
];

/** Sentences end at ". " before a capital letter (not inside names such as p.Leu145His or c.1521). */
export function sentences(text:string):string[]{return text.trim().split(/(?<=[.)])\s+(?=[A-Z"«])/).filter(Boolean);}

export interface Rendered{readonly text:string;readonly complete:boolean}
/** The approved Spanish of a basis or note; untranslated sentences stay in English. */
export function basisEs(text:string|null|undefined):Rendered{
 if(!text)return {text:'',complete:true};
 let complete=true;
 const out=sentences(text).map(s=>{for(const [re,f] of SENTENCES){const m=s.match(re);if(m){const r=f(m);if(r)return r;}}complete=false;return s;});
 return Object.freeze({text:out.join(' '),complete});
}

/** Authorised age as written in each label, in Spanish. Unknown forms are returned unchanged. */
export function ageTextEs(t:string):string{
 let m=t.match(/^age (\d+)\+$/);if(m)return `desde ${m[1]} ${m[1]==='1'?'año':'años'}`;
 m=t.match(/^from (\d+) (month|months|year|years)$/);if(m)return `desde ${m[1]} ${m[2].startsWith('month')?(m[1]==='1'?'mes':'meses'):(m[1]==='1'?'año':'años')}`;
 m=t.match(/^tablets from (\d+) years( \(.+\))?$/);if(m)return `comprimidos desde ${m[1]} años${m[2]??''}`;
 m=t.match(/^granules from (\d+) (months|years)( \(.+\))?$/);if(m)return `granulado desde ${m[1]} ${m[2]==='months'?'meses':'años'}${m[3]??''}`;
 return t;
}
/** Evidence-passport wording in Spanish (labels and fixed values). */
export const PASSPORT_ES=Object.freeze({allele:'Alelo',structure:'Estructura',cls:'Clase',fdaList:'Lista ETI de la FDA',euTexts:'Textos de la UE',classIList:'Lista de clase I',lab:'Laboratorio · vanzacaftor',observed:'Respuesta observada · programa francés',
 notListed:'No figura',notInClinvar:'No figura en ClinVar',notNamedEu:'No figura en los textos de la UE disponibles',notOnList:'No figura en la lista',notTested:'No estudiada',
 sources:'UE: ficha técnica de la EMA (Kalydeco y Symkevi, sección 4.1; Alyftrek, sección 5.1, tabla 4), consultada el 3 dic 2026. Clase I: Burgel PR et al., eClinicalMedicine 2025;88:103476. Laboratorio: Bihler H et al., J Cyst Fibros 2026, doi:10.1016/j.jcf.2026.08.010 (células FRT, vanzacaftor/tezacaftor/ivacaftor).'});
export const CLASS_I_MEANING_ES:Readonly<Record<string,string>>=Object.freeze({'True class I (no CFTR protein)':'Clase I verdadera (sin proteína CFTR)','Exceptional class I, probably ETI-responsive':'Clase I excepcional, probablemente con respuesta a ETI'});
export const LAB_ES:Readonly<Record<string,string>>=Object.freeze({responsive:'Con respuesta',borderline:'Respuesta límite',non_responsive:'Sin respuesta'});

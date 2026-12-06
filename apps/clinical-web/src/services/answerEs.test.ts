import {describe,expect,it} from 'vitest';
import {ageTextEs,basisEs,GLOSSARY,sentences,STATUS_ES} from './answerEs';

// Every sentence pattern the answer rules produced over a sample of 723 reference genotypes
// (4-5 Dec 2026), with real variant names, plus the notes on complex alleles.
const PRODUCED=[
 'Allele 1 is F508del.','Both alleles are F508del.',
 'Both alleles are F508del, which is not listed in label Table 3 (revision 03/2026).',
 'Allele 2 is S945L, listed in label Table 3 (revision 03/2026). From 1 month.',
 'Allele 2 is N1303K, listed among the responsive variants in the label (label of 26 Aug 2026).',
 'Allele 1 is R117H, listed among the responsive mutations in the label (label of 21 Aug 2026).',
 'Allele 2 is listed in label Table 6 as G85E (clinical data, revision 06/2026).',
 'Allele 2 is listed in label Table 6 as L102R;F1016S (in vitro data, revision 06/2026).',
 'Neither allele is F508del or listed in label Table 6 (revision 06/2026).',
 'Neither allele is among the 97 ivacaftor-responsive mutations listed in the label (label of 23 Mar 2026).',
 'Neither allele is F508del or listed among the responsive variants in the label (label of 26 Aug 2026). The label notes that its list is not exhaustive.',
 'Not F508del homozygous, and neither allele is listed among the responsive mutations in the label (label of 21 Aug 2026).',
 'Only F508del homozygous genotypes are indicated.',
 'The EU indication requires at least one F508del allele; neither allele is F508del.',
 'Allele 1 is F508del and allele 2 is A455E, one of the fourteen named in the EU indication.',
 'Allele 2 is F508del, but allele 1 is not one of the fourteen mutations named in the EU indication.',
 'Neither allele is R117H or one of the nine gating mutations named in the EU monotherapy indication.',
 'Allele 2 is G551D, named in the EU monotherapy indication (R117H or a gating mutation). Granules from 1 month (3 kg to under 25 kg); tablets from 6 years (25 kg or more).',
 'For R117H the EU text asks for the poly-T phase to be determined following local clinical recommendations.',
 'Allele 1 (711+3A->G) is named in the Alyftrek EU product information (section 5.1, Table 4) as responsive (non-canonical splice variant): a CFTR protein is made, so it is not class I.',
 'Allele 2 (W1282G) is named in the Alyftrek EU product information (section 5.1, Table 4) as responsive: a CFTR protein is made, so it is not class I.',
 'Allele 2 is class II in the catalogue (not class I).','Allele 2 is class VI in the catalogue (not class I).',
 'Both alleles are class I in the catalogue (no CFTR protein produced).',
 'Allele 2 has no recorded class but is predicted not class I: missense change (p.Leu145His). The EU texts define class I as mutations producing no CFTR protein.',
 'Allele 1 has no recorded class but is predicted not class I: in-frame change (p.Ile507del): a protein is made, shorter or longer. The EU texts define class I as mutations producing no CFTR protein.',
 'The CFTR class of allele 2 is not recorded and cannot be predicted from the change, so the non-class I rule cannot be applied.',
 'The CFTR class of both alleles is not recorded and cannot be predicted from the change, so the non-class I rule cannot be applied.',
 'Neither allele qualifies: allele 1 is class I; allele 2 is a complex allele with a change that stops protein production.',
 'Both alleles are class I (no CFTR protein produced): allele 1 predicted from the change, nonsense change (p.Gly542Ter); allele 2 recorded as class I.',
 'The qualifying allele is listed in CFTR2 as "Varying clinical consequence". Confirm with the CF team that it explains the disease.',
 'The qualifying allele is not listed in CFTR2. Confirm with the CF team that it explains the disease.',
 'Allele 1 is the complex allele F508del;I1027T, which includes F508del (class II) and no change that stops protein production: not class I.',
 'Allele 1 is the complex allele F508del;L467F, which includes F508del. The labels list some complex alleles separately (for example F508del;R1438W); this one is not listed, so whether it meets the F508del criterion is a clinical judgement. The indication is F508del homozygous.',
 'Allele 1 (F508del;L467F) is a complex allele: several variants in cis. Response to modulators can differ from that of its parts.',
];

describe('Spanish answer',()=>{
 it('has an approved Spanish rendering for every sentence the rules produce',()=>{
  const missing=PRODUCED.filter(t=>!basisEs(t).complete);
  expect(missing).toEqual([]);
 });
 it('keeps variant names and official wording',()=>{
  expect(basisEs('Allele 2 is N1303K, listed among the responsive variants in the label (label of 26 Aug 2026).').text)
   .toBe('El alelo 2 es N1303K, incluida entre las variantes con respuesta de la ficha técnica de la FDA (ficha del 26 ago 2026).');
  expect(basisEs('Allele 2 has no recorded class but is predicted not class I: missense change (p.Leu145His). The EU texts define class I as mutations producing no CFTR protein.').text)
   .toBe('El alelo 2 no tiene clase registrada, pero se predice que no es de Clase I: cambio de sentido (p.Leu145His). Los textos de la UE definen la Clase I como las mutaciones que no producen proteína CFTR.');
  expect(STATUS_ES.eligible).toBe('Dentro de las condiciones autorizadas');
 });
 it('translates the US protein-production reasons of rule v7',()=>{
  const r=basisEs('Allele 1 (N1303K) produces CFTR protein: it is class II in the catalogue (not class I). The label indication includes a variant that results in production of CFTR protein (label revised 03/2026).');
  expect(r.complete).toBe(true);
  expect(r.text).toBe('El alelo 1 (N1303K) produce proteína CFTR: es de Clase II en el catálogo (no es de Clase I). La indicación de la ficha técnica de la FDA incluye las variantes que dan lugar a la producción de proteína CFTR (ficha revisada 03/2026).');
  expect(basisEs('Allele 2 (X) produces CFTR protein: no class is recorded, and it is predicted not class I: missense change (p.Leu145His). The label indication includes a variant that results in production of CFTR protein (label revised 03/2026).').complete).toBe(true);
  expect(basisEs('Allele 1 (Y) produces CFTR protein: it is named as responsive in the Alyftrek EU product information (Table 4), so a protein is made. The label indication includes a variant that results in production of CFTR protein (label revised 03/2026).').complete).toBe(true);
  expect(basisEs('Neither allele is F508del or listed in label Table 6 (revision 06/2026), and neither allele produces CFTR protein (both class I).').complete).toBe(true);
  expect(basisEs('Neither allele is F508del or listed among the responsive variants in the label (Table 5), and neither allele produces CFTR protein (both class I).').complete).toBe(true);
  expect(basisEs('The qualifying allele is listed in CFTR2 as "CF-causing". Burgel et al. 2025 (eClinicalMedicine, Table 3) list this allele among the true class I variants (no CFTR protein), while the catalogue records it as producing protein: confirm with the CF team.').complete).toBe(true);
  expect(basisEs('No allele is F508del or listed, and the CFTR class of allele 2 is not recorded and cannot be predicted from the change, so whether a CFTR protein is produced cannot be decided.').text)
   .toBe('Ningún alelo es F508del ni figura en la lista, y la clase CFTR del alelo 2 no está registrada ni puede predecirse a partir del cambio, por lo que no puede decidirse si se produce proteína CFTR.');
 });
 it('translates the Swiss reasons of rule v8',()=>{
  const r=basisEs('Allele 1 is N1303K, listed in the Swiss product information (Table 4, valid from 1 Sep 2026).');
  expect(r.complete).toBe(true);
  expect(r.text).toBe('El alelo 1 es N1303K, incluida en la información profesional suiza (tabla 4, vigente desde el 1 sept 2026).');
  for(const t of ['Neither allele is F508del or listed in the Swiss product information (Table 7, valid from 1 Jul 2026).',
   'Allele 2 is G551D, named in the Swiss indication (R117H or a gating mutation).','Neither allele is R117H or one of the nine gating mutations named in the Swiss indication.',
   'Allele 1 is F508del and allele 2 is A455E, one of the fourteen named in the Swiss indication.','Allele 1 is F508del, but allele 2 is not one of the fourteen mutations named in the Swiss indication.',
   'The Swiss indication requires at least one F508del allele; neither allele is F508del.'])expect(basisEs(t).complete).toBe(true);
 });
 it('leaves a sentence without a template in English and says so',()=>{
  const r=basisEs('Allele 1 is F508del. A sentence the rules do not produce yet.');
  expect(r.complete).toBe(false);
  expect(r.text).toBe('El alelo 1 es F508del. A sentence the rules do not produce yet.');
 });
 it('does not split inside variant names',()=>{
  expect(sentences('Change (p.Leu145His) here. Next c.1521_1523delCTT one.')).toEqual(['Change (p.Leu145His) here.','Next c.1521_1523delCTT one.']);
 });
 it('cites a source for every glossary term',()=>{expect(GLOSSARY.every(g=>g.source.length>10)).toBe(true);});
});

describe('fixed answer notes and ages in Spanish',()=>{
 it('renders the live jurisdiction, phase and notice sentences completely',()=>{
  for(const t of ['In Spain the EU (EMA) marketing authorisation applies. The FDA (US) and Swissmedic (Switzerland) texts are shown for comparison; each column follows its own authority.',
   'The two alleles are assumed to be on different chromosomes (in trans). If phase is not confirmed, or a targeted panel was used, a variant in cis (for example L467F with F508del) may be missed and change the answer.',
   'Label rules applied to the catalogue record for clinician and MDT review. Not a prescription; age, phase (assumed in trans) and the full product information must be checked.'])
   expect(basisEs(t).complete).toBe(true);
  expect(basisEs('The two alleles are assumed to be on different chromosomes (in trans).').text).toBe('Se asume que los dos alelos están en cromosomas distintos (en trans).');
 });
 it('translates the age forms used by the labels',()=>{
  expect(ageTextEs('age 2+')).toBe('desde 2 años');expect(ageTextEs('age 1+')).toBe('desde 1 año');expect(ageTextEs('from 1 month')).toBe('desde 1 mes');
  expect(ageTextEs('tablets from 6 years (25 kg)')).toBe('comprimidos desde 6 años (25 kg)');expect(ageTextEs('something new')).toBe('something new');
 });
});

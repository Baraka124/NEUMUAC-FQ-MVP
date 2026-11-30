import {describe,expect,it} from 'vitest';
import {aliasSet,cdnaKey,checkField,checkProposal,clinvarTitleForms,decodeFieldWitnesses,proteinKey} from './fieldWitness';

// Real witness payloads from the database (30 Nov 2026).
const S549R=decodeFieldWitnesses({variantId:70,
 catalogue:{legacy_name:'S549R',protein_name:'p.Ser549Arg',cdna_name:'c.1645A>C',alt_names:'S549R(A->C), S549R(T->G), 1777A>C, 1779T>G, 1779T>A'},
 cftr2:{listed:true,release:'2026-01-30',legacy_name:'S549R',protein_name:'p.Ser549Arg',cdna_name:'c.1645A>C|c.1647T>A|c.1647T>G',alt_names:'S549R(A->C), S549R(T->G), 1777A>C, 1779T>G, 1779T>A'},
 clinvar:{listed:true,accession:'VCV000038733',variationId:38733,title:'NM_000492.4(CFTR):c.1645A>C (p.Ser549Arg)',cdna:'c.1645a>c',proteinChange:'S549R'}});
const F508=decodeFieldWitnesses({variantId:18,
 catalogue:{legacy_name:'F508del',protein_name:'p.Phe508del',cdna_name:'c.1521_1523delCTT',alt_names:'c.1521_1523del, 1653delCTT,deltaF508,delta508,ΔF508'},
 cftr2:{listed:true,release:'2026-01-30',legacy_name:'F508del',protein_name:'p.Phe508del',cdna_name:'c.1521_1523del',alt_names:'c.1521_1523del, 1653delCTT'},
 clinvar:{listed:true,accession:'VCV000007105',variationId:7105,title:'NM_000492.3(CFTR):c.1521_1523del (p.Phe508del)',cdna:'c.1521_1523del',proteinChange:null}});
const UNLISTED=decodeFieldWitnesses({variantId:2449,catalogue:{legacy_name:'c.884delT',protein_name:'p.Leu295Argfs*7',cdna_name:'c.884delT',alt_names:null},
 cftr2:{listed:false,release:'2026-01-30',lastListedRelease:null},clinvar:{listed:false}});

describe('notation rules',()=>{
 it('normalises cDNA: transcript, case, spelled-out deleted bases',()=>{
  expect(cdnaKey('NM_000492.4(CFTR):c.1645A>C')).toBe(cdnaKey('c.1645a>c'));
  expect(cdnaKey('c.1521_1523delCTT')).toBe(cdnaKey('c.1521_1523del'));
  expect(cdnaKey('c.3717+12191C>T')).not.toBe(cdnaKey('c.3717+12191C>A'));
 });
 it('normalises protein: 1- vs 3-letter, Ter/X/*, parentheses',()=>{
  expect(proteinKey('p.Ser549Arg')).toBe(proteinKey('S549R'));
  expect(proteinKey('p.(Gly542Ter)')).toBe(proteinKey('G542X'));
  expect(proteinKey('p.Leu295Argfs*7')).toBe('L295RFS*7');
 });
 it('reads HGVS forms from ClinVar titles and splits alias lists',()=>{
  expect(clinvarTitleForms('NM_000492.4(CFTR):c.1645A>C (p.Ser549Arg)')).toEqual({cdna:'c.1645A>C',protein:'p.Ser549Arg'});
  expect(aliasSet('a, b;b | c')).toEqual(['a','b','c']);
 });
});

describe('field checks on real variants',()=>{
 it('S549R cDNA: CFTR2 lists three changes, catalogue has one; ClinVar agrees exactly',()=>{
  const c=checkField(S549R,'cdna_name');
  expect(c.witnesses.map(w=>[w.source,w.verdict])).toEqual([['cftr2','one_of'],['clinvar','same']]);
  expect(c.summary).toBe('partial');
  expect(c.suggestion).toBeNull();
 });
 it('S549R protein agrees in both sources',()=>{
  expect(checkField(S549R,'protein_name').summary).toBe('agree');
 });
 it('F508del cDNA: same variant in current HGVS form, with an alignment suggestion',()=>{
  const c=checkField(F508,'cdna_name');
  expect(c.summary).toBe('notation');
  expect(c.suggestion).toMatchObject({value:'c.1521_1523del',source:'clinvar',reference:'ClinVar VCV000007105'});
  expect(c.witnesses[0]!.note).toContain('"CTT" is not checked against the reference');
 });
 it('F508del aliases: names what the catalogue adds beyond CFTR2',()=>{
  const c=checkField(F508,'alt_names');
  expect(c.witnesses[0]!.note).toContain('Only in catalogue: deltaF508, delta508, ΔF508');
 });
 it('unlisted variants have no witness and no suggestion',()=>{
  const c=checkField(UNLISTED,'cdna_name');
  expect(c.summary).toBe('no_witness');expect(c.witnesses).toEqual([]);expect(c.suggestion).toBeNull();
 });
 it('checks a proposal against the sources for the reviewer',()=>{
  expect(checkProposal(S549R,'cdna_name','c.1647T>G').witnesses.map(w=>w.verdict)).toEqual(['one_of','different']);
  expect(checkProposal(F508,'protein_name','p.Phe509del').summary).toBe('differs');
  expect(checkProposal(F508,'cdna_name','c.1520_1522del').summary).toBe('differs');
  // Wrongly spelled bases cannot be confirmed: still flagged as unchecked, never as identical.
  const typo=checkProposal(F508,'cdna_name','c.1521_1523delCTA');
  expect(typo.witnesses.every(w=>w.verdict==='equivalent'&&w.note.includes('"CTA" is not checked'))).toBe(true);
 });
});

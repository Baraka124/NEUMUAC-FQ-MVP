import {describe,expect,it} from 'vitest';
import {decodeResolutions,matchReason,pgArrayLiteral,resolveVariants} from './variantResolve';
import {RESOLVE_SAMPLE} from '../../e2e/fixtures/variant-resolve';

describe('advanced search resolver client',()=>{
 it('decodes all four outcome types from real resolver output',()=>{
  const r=decodeResolutions(RESOLVE_SAMPLE);
  expect(r.map(x=>x.status)).toEqual(['catalogue','official_only','not_found','catalogue']);
  expect(r[1]!.official[0]).toMatchObject({clinvarAccession:'VCV000066105',variationId:66105});
  expect(r[2]!.suggestions[0]!.reading).toContain('legacy number written with a c. prefix');
  expect(r[3]!.aliasNotes[0]!.legacyName).toBe('I507del');
  expect(()=>decodeResolutions({})).toThrow();
 });
 it('explains a match by its strongest evidence',()=>{
  const r=decodeResolutions(RESOLVE_SAMPLE);
  expect(matchReason(r[0]!.matches[0]!)).toBe('CFTR2 lists cDNA c.1647T>G for this variant');
  expect(matchReason(r[3]!.matches[0]!)).toBe('recorded cDNA c.1521_1523delCTT');
 });
 it('explains equivalent writings (other intron anchor, CNV notation, cis order) and offers both exon numberings',()=>{
  // Real resolver output for the Google AI test names (2026-12-06).
  const r=decodeResolutions([
   {term:'c.1584+18672A>G',status:'catalogue',official:[],suggestions:[],aliasNotes:[],matches:[{variantId:448,legacyName:'1716+18672A->G',proteinName:'p.?',cdnaName:'c.1585-9412A>G',
    reading:'the same intronic base counted from the neighbouring exon (HGVS counts from the nearer exon)',via:[{origin:'catalogue',kind:'cdna',raw:'c.1585-9412A>G'}]}]},
   {term:'c.3469-?_3717+?dup',status:'catalogue',official:[],suggestions:[],aliasNotes:[],matches:[{variantId:778,legacyName:'CFTRdup19',proteinName:'p.?',cdnaName:'c.(3468+1_3469-1)_(3717+1_3718-1)dup',
    reading:'the same duplication of exon 22 (legacy 19), written with another breakpoint notation',via:[{origin:'catalogue',kind:'cdna',raw:'c.(3468+1_3469-1)_(3717+1_3718-1)dup'}]}]},
   {term:'exon 22 duplication',status:'not_found',official:[],matches:[],aliasNotes:[],suggestions:[
    {raw:'CFTRdup19',variantId:778,legacyName:'CFTRdup19',origin:'catalogue',similarity:1,reading:'Read in current exon numbering: exon 22 (legacy 19)'},
    {raw:'CFTRdup22',variantId:680,legacyName:'CFTRdup22',origin:'catalogue',similarity:1,reading:'Read in legacy exon numbering: exon 25 (legacy 22)'}]},
  ]);
  expect(matchReason(r[0]!.matches[0]!)).toContain('neighbouring exon');
  expect(matchReason(r[1]!.matches[0]!)).toContain('exon 22 (legacy 19)');
  expect(r[2]!.status).toBe('not_found');
  expect(r[2]!.suggestions.map(g=>g.legacyName)).toEqual(['CFTRdup19','CFTRdup22']);
  // Without a reading the strongest recorded evidence still explains the match.
  expect(matchReason(decodeResolutions(RESOLVE_SAMPLE)[3]!.matches[0]!)).toBe('recorded cDNA c.1521_1523delCTT');
 });
 it('posts unique trimmed terms (max 100) with the public key only',async()=>{
  let url='';let init:RequestInit={};
  const f=(async(u:string,i:RequestInit)=>{url=u;init=i;return new Response('[]',{status:200});}) as unknown as typeof fetch;
  await resolveVariants({endpoint:'https://x.supabase.co',publishableKey:'pk',enabled:true},[' W401X ','W401X','',...Array.from({length:150},(_,i)=>'t'+i)],undefined,f);
  const lit=new URL(url).searchParams.get('p_terms')!;
  expect(init.method).toBe('GET');
  expect(lit.startsWith('{"W401X","t0"')).toBe(true);
  expect(lit.split('","')).toHaveLength(100);
  expect((init.headers as Record<string,string>).Authorization).toBe('Bearer pk');
 });
 it('quotes and escapes array elements (commas, quotes, backslashes)',()=>{
  expect(pgArrayLiteral(['CFTRdele2,3','a"b','c\\d'])).toBe('{"CFTRdele2,3","a\\"b","c\\\\d"}');
 });
});

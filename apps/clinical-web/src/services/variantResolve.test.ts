import {describe,expect,it} from 'vitest';
import {decodeResolutions,matchReason,resolveVariants} from './variantResolve';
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
 it('posts unique trimmed terms (max 100) with the public key only',async()=>{
  let body:unknown=null;let auth='';
  const f=(async(_u:string,i:RequestInit)=>{body=JSON.parse(String(i.body));auth=(i.headers as Record<string,string>).Authorization!;return new Response('[]',{status:200});}) as unknown as typeof fetch;
  await resolveVariants({endpoint:'https://x.supabase.co',publishableKey:'pk',enabled:true},[' W401X ','W401X','',...Array.from({length:150},(_,i)=>'t'+i)],undefined,f);
  expect((body as {p_terms:string[]}).p_terms[0]).toBe('W401X');
  expect((body as {p_terms:string[]}).p_terms).toHaveLength(100);
  expect(auth).toBe('Bearer pk');
 });
});

import {describe,expect,it,vi} from 'vitest';
import {CODE,decodeAsOf,decodeVersions,documentContent,issueDocument,verifyDocument,versionsLine} from './dataVersions';

const v={at:'2026-11-30T17:00:00Z',catalogue:{version:3,since:'2026-11-30T16:34:08Z'},cftr2:{release:'2026-01-30',label:'CFTR2 30 Jan 2026'},
 clinvar:{snapshot:'2026-11-30',label:'ClinVar 30 Nov 2026'},fdaTable6:'03/2026',literature:{run:2,to:'2026-11-30'},rules:{evidenceGrade:'evidence-design-v1'}};
const config={endpoint:'https://db.example.supabase.co',publishableKey:'pk'} as never;

describe('data versions',()=>{
 it('prints one footer line with every source version',()=>{
  expect(versionsLine(decodeVersions(v))).toBe('Catalogue v3 · CFTR2 30 Jan 2026 · ClinVar 30 Nov 2026 · FDA Table 6 rev. 03/2026 · Literature to 30 Nov 2026');
 });
 it('keeps the issued content without the data file or stamp',()=>{
  const doc={kind:'K',title:'T',generatedAt:'x',meta:[],blocks:[],filename:'f',dataFile:{filename:'a.csv',mime:'text/csv',content:'a',label:'CSV'},stamp:{versions:'v'}};
  expect(Object.keys(documentContent(doc as never)).sort()).toEqual(['blocks','filename','generatedAt','kind','meta','title']);
 });
 it('codes use an unambiguous alphabet in three groups',()=>{
  expect(CODE.test('FVUR-MW6J-C9GN')).toBe(true);expect(CODE.test('FVUR-MW6J-C9G0')).toBe(false);expect(CODE.test('FVURMW6JC9GN')).toBe(false);
 });
 it('does not issue a code without a session',async()=>{
  const t=vi.fn();expect(await issueDocument(config,{getAccessToken:async()=>null},{kind:'K',title:'T'} as never,t as never)).toBeNull();expect(t).not.toHaveBeenCalled();
 });
 it('verifies with GET and returns null for an unknown code',async()=>{
  const t=vi.fn(async(..._a:unknown[])=>new Response('null',{status:200}));
  expect(await verifyDocument(config,'fvur-mw6j-c9gn',t as never)).toBeNull();
  const [url,init]=t.mock.calls[0] as [string,RequestInit];expect(init.method).toBe('GET');expect(url).toContain('p_code=FVUR-MW6J-C9GN');
  expect(await verifyDocument(config,'nonsense',t as never)).toBeNull();expect(t).toHaveBeenCalledTimes(1);
 });
 it('explains when the catalogue was not yet versioned at that moment',()=>{
  const r=decodeAsOf({at:'2026-06-01T00:00:00Z',dataVersions:{at:'2026-06-01T00:00:00Z'},catalogue:{recorded:false,note:'The catalogue is versioned from 30 Nov 2026; earlier content was not kept.'},cftr2:{listed:false},clinvar:{listed:false}});
  expect(r.catalogue.recorded).toBe(false);expect(versionsLine(r.versions)).toBe('');
 });
});

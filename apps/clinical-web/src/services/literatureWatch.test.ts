import {describe,expect,it,vi} from 'vitest';
import {createLiteratureClient,decodeHit,decodeHitPage,decodeRuns,LiteratureError} from './literatureWatch';

const hit={id:7,variantId:12,legacyName:'N1303K',proteinName:'p.Asn1303Lys',pmid:'41234567',url:'https://pubmed.ncbi.nlm.nih.gov/41234567/',
 matchedName:'N1303K',inTitle:true,status:'open',createdAt:'2026-11-30T16:10:00Z',title:'ETI and N1303K',journal:'J Cyst Fibros',year:2026,
 abstractExcerpt:'Abstract.',grade:{design:'observational',grade:'moderate',basis:'pubmed_pubtype'},decisionNote:null,linkId:null};

describe('literature watch decoding',()=>{
 it('keeps a well-formed hit with its design grade',()=>{
  const h=decodeHit(hit)!;
  expect(h.legacyName).toBe('N1303K');expect(h.grade).toBe('moderate');expect(h.design).toBe('observational');expect(h.inTitle).toBe(true);
 });
 it('rejects links that are not PubMed records and unknown statuses',()=>{
  expect(decodeHit({...hit,url:'https://evil.example/41234567/'})).toBeNull();
  expect(decodeHit({...hit,pmid:'0123'})).toBeNull();
  expect(decodeHit({...hit,status:'published'})).toBeNull();
 });
 it('reads counts and drops malformed items',()=>{
  const p=decodeHitPage({total:2,counts:{open:1,background:35,bogus:3},items:[hit,{id:'x'}]});
  expect(p.items).toHaveLength(1);expect(p.counts).toEqual({open:1,background:35});
 });
 it('fails closed on an unexpected payload',()=>{expect(()=>decodeHitPage(null)).toThrow(LiteratureError);});
 it('keeps runs that link to a PubMed search only',()=>{
  const runs=decodeRuns([{id:2,from:'2026-09-01',to:'2026-11-30',status:'completed',papersRead:534,hits:82,drafts:47,background:35,searchUrl:'https://pubmed.ncbi.nlm.nih.gov/?term=x'},
   {id:3,from:'2026-09-01',to:'2026-11-30',status:'completed',searchUrl:'https://elsewhere.example/'}]);
  expect(runs.map(r=>r.id)).toEqual([2]);
 });
});

describe('literature watch client',()=>{
 const config={endpoint:'https://db.example.supabase.co',publishableKey:'pk'} as never;
 const session={getAccessToken:async()=>'tok'};
 it('lists with GET and sends "any" for every status',async()=>{
  const t=vi.fn(async(..._a:unknown[])=>new Response(JSON.stringify({total:0,counts:{},items:[]}),{status:200}));
  await createLiteratureClient(config,session,t as never).list(null,12,8,0);
  const [url,init]=t.mock.calls[0] as [string,RequestInit];
  expect(init.method).toBe('GET');expect(url).toContain('p_variant_id=12');expect(url).toContain('p_status=any');
 });
 it('maps database errors to plain messages',async()=>{
  const t=vi.fn(async()=>new Response(JSON.stringify({code:'P0002'}),{status:400}));
  await expect(createLiteratureClient(config,session,t as never).adopt(1)).rejects.toMatchObject({kind:'not-open'});
 });
});

import {describe,expect,it,vi} from 'vitest';
import {createCurationClient,decodeWorklist} from './curationWorklist';

const config={endpoint:'https://example.supabase.co',publishableKey:'sb_publishable_test',enabled:true};
const session={getAccessToken:async()=>'jwt-reviewer'};
// Shape of nfq_curation_worklist verified against the database (rolled-back test, 29 Nov 2026).
const WORKLIST={misses:[{id:89,query:'deltaf508',missCount:6,uniqueSessions:3,firstSeenAt:'2026-04-01T10:00:00Z',lastSeenAt:'2026-05-30T10:00:00Z',status:'pending'}],
 variants:[{id:120,legacyName:'1001+25A>G',searchHits:3,lastSearchedAt:null,gapScore:80,gapLevel:'HIGH',missing:['class']}],unclassifiedTotal:856,openMissTotal:17};

describe('curation worklist',()=>{
 it('decodes the server worklist',()=>{
  const w=decodeWorklist(WORKLIST);
  expect(w.misses[0]).toMatchObject({id:'89',query:'deltaf508',missCount:6});
  expect(w.variants[0]).toMatchObject({id:'120',gapScore:80,gapLevel:'HIGH'});
  expect(w.unclassifiedTotal).toBe(856);
 });
 it('rejects malformed answers',()=>{expect(()=>decodeWorklist({misses:[{id:'x'}],variants:[]})).toThrow();});
 it('sends a mapping decision with the reviewer token',async()=>{
  const t=vi.fn(async()=>new Response(JSON.stringify({id:89,outcome:'mapped'}),{status:200}));
  await createCurationClient(config,session,t as unknown as typeof fetch).decide('89','mapped','18','Common alias of F508del');
  const [url,init]=t.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://example.supabase.co/rest/v1/rpc/nfq_search_miss_decide');
  expect(JSON.parse(String(init.body))).toEqual({p_id:89,p_decision:'mapped',p_variant_id:18,p_note:'Common alias of F508del'});
 });
 it('requires a note and a variant before sending',async()=>{
  const t=vi.fn();const c=createCurationClient(config,session,t as unknown as typeof fetch);
  await expect(c.decide('89','dismissed',null,'short')).rejects.toMatchObject({kind:'invalid'});
  await expect(c.decide('89','mapped',null,'A long enough note')).rejects.toMatchObject({kind:'invalid'});
  expect(t).not.toHaveBeenCalled();
 });
 it('maps a contributor refusal',async()=>{
  const t=vi.fn(async()=>new Response(JSON.stringify({code:'42501',message:'Reviewer access is required'}),{status:403}));
  await expect(createCurationClient(config,session,t as unknown as typeof fetch).decide('89','dismissed',null,'Not a CFTR variant at all')).rejects.toMatchObject({kind:'forbidden'});
 });
});

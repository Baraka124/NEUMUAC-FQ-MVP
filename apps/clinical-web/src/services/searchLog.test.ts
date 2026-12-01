import {describe,expect,it,vi} from 'vitest';
import {createSearchLogger,loggableQuery,searchSessionId} from './searchLog';

const config={endpoint:'https://example.supabase.co',publishableKey:'sb_publishable_test',enabled:true};

describe('search log privacy rules',()=>{
 it('keeps CFTR identifiers and drops text without digits',()=>{
  expect(loggableQuery('  F508del ')).toBe('F508del');
  expect(loggableQuery('c.1521_1523delCTT')).toBe('c.1521_1523delCTT');
  expect(loggableQuery('c.3909C>G')).toBe('c.3909C>G');
  expect(loggableQuery('Juan Pérez')).toBeNull();
  expect(loggableQuery('deltaF')).toBeNull();
  expect(loggableQuery('a@b.es 1')).toBeNull();
  expect(loggableQuery('x'.repeat(81)+'1')).toBeNull();
 });
 it('creates one random 128-bit visit id and reuses it',()=>{
  const store=new Map<string,string>();
  const s={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);}};
  const a=searchSessionId(s),b=searchSessionId(s);
  expect(a).toMatch(/^[a-f0-9]{32}$/);expect(b).toBe(a);
 });
});

describe('search logger',()=>{
 it('sends query, matched id and visit id only, once per query',async()=>{
  const t=vi.fn(async()=>new Response(null,{status:204}));
  const log=createSearchLogger(config,()=>'0123456789abcdef0123456789abcdef',t as unknown as typeof fetch);
  log.record('F508del','18');log.record('F508del','18');log.record('c.9999zz>Q',null);log.record('Juan Pérez',null);
  await new Promise(r=>setTimeout(r,0));
  expect(t).toHaveBeenCalledTimes(2);
  const [url,init]=t.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://example.supabase.co/rest/v1/rpc/nfq_log_search');
  expect(JSON.parse(String(init.body))).toEqual({p_query:'F508del',p_matched_variant_id:18,p_matched_field:null,p_session:'0123456789abcdef0123456789abcdef'});
  expect(String(init.body)).not.toMatch(/ip|lat|hospital|clinician/i);
 });
 it('signed out sends the publishable key; signed in sends the member token so tests and own history are attributed',async()=>{
  const t=vi.fn(async()=>new Response(null,{status:204}));
  createSearchLogger(config,()=>'0123456789abcdef0123456789abcdef',t as unknown as typeof fetch).record('F508del','18');
  const jwt='eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2ln';
  createSearchLogger(config,()=>'0123456789abcdef0123456789abcdef',t as unknown as typeof fetch,async()=>jwt).record('G542X','19');
  createSearchLogger(config,()=>'0123456789abcdef0123456789abcdef',t as unknown as typeof fetch,async()=>'not-a-jwt').record('W1282X','20');
  await new Promise(r=>setTimeout(r,0));
  const auth=t.mock.calls.map(c=>((c as unknown as [string,RequestInit])[1].headers as Record<string,string>).Authorization);
  expect(auth).toEqual(['Bearer sb_publishable_test','Bearer '+jwt,'Bearer sb_publishable_test']);
 });
 it('never throws when the network fails',()=>{
  const t=vi.fn(async()=>{throw new Error('offline');});
  expect(()=>createSearchLogger(config,()=>'0123456789abcdef0123456789abcdef',t as unknown as typeof fetch).record('G542X','19')).not.toThrow();
 });
});

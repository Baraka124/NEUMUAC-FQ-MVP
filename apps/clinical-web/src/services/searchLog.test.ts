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
  expect(t).toHaveBeenCalledTimes(2);
  const [url,init]=t.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://example.supabase.co/rest/v1/rpc/nfq_log_search');
  expect(JSON.parse(String(init.body))).toEqual({p_query:'F508del',p_matched_variant_id:18,p_matched_field:null,p_session:'0123456789abcdef0123456789abcdef'});
  expect(String(init.body)).not.toMatch(/ip|lat|hospital|clinician/i);
 });
 it('never throws when the network fails',()=>{
  const t=vi.fn(async()=>{throw new Error('offline');});
  expect(()=>createSearchLogger(config,()=>'0123456789abcdef0123456789abcdef',t as unknown as typeof fetch).record('G542X','19')).not.toThrow();
 });
});

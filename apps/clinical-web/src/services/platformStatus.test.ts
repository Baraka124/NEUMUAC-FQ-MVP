import {describe,expect,it} from 'vitest';
import {decodePlatformStatus,fetchPlatformStatus,ruleShort} from './platformStatus';

// Real output of public.nfq_platform_status() on 2026-12-06.
const LIVE={rule:'genotype-answer-v8',recheck:{rule:'genotype-answer-v8',total:6513,checked:6513,finishedAt:'2026-12-06T02:40:44.614145+00:00'},
 jurisdictions:['EU','US','CH'],sourcesCheckedAt:'2026-12-06T07:05:04.518085+00:00'};

describe('platform status line',()=>{
 it('decodes the live status',()=>{
  const s=decodePlatformStatus(LIVE);
  expect(s.jurisdictions).toEqual(['EU','US','CH']);
  expect(ruleShort(s.rule)).toBe('v8');
  expect(s.recheck).toMatchObject({checked:6513,total:6513});
  expect(s.sourcesCheckedAt).toBe(LIVE.sourcesCheckedAt);
 });
 it('drops anything it cannot verify instead of showing it',()=>{
  const s=decodePlatformStatus({rule:'<b>x</b>',jurisdictions:['EU','XX','EU'],sourcesCheckedAt:'yesterday',recheck:{finishedAt:LIVE.recheck.finishedAt,checked:7,total:3}});
  expect(s.rule).toBeNull();expect(s.jurisdictions).toEqual(['EU']);expect(s.sourcesCheckedAt).toBeNull();expect(s.recheck).toBeNull();
  expect(()=>decodePlatformStatus([])).toThrow();
 });
 it('reads with the public key only, as a GET',async()=>{
  let url='';let init:RequestInit={};
  const f=(async(u:string,i:RequestInit)=>{url=u;init=i;return new Response(JSON.stringify(LIVE),{status:200});}) as unknown as typeof fetch;
  await fetchPlatformStatus({endpoint:'https://x.supabase.co',publishableKey:'pk',enabled:true},undefined,f);
  expect(url).toBe('https://x.supabase.co/rest/v1/rpc/nfq_platform_status');
  expect(init.method).toBe('GET');expect(init.credentials).toBe('omit');
 });
});

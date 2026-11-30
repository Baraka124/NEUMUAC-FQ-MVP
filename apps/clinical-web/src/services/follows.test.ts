import {describe,expect,it} from 'vitest';
import {changeText,createFollowClient,decodeFollows} from './follows';

const item={variantId:381,legacyName:'L558S',proteinName:'p.Leu558Ser',status:'all_agree',newCount:1,lastSeenAt:'2026-11-30T10:00:00Z',
 pendingProposals:0,openDrafts:1,changes:[{source:'cftr2',kind:'reclassified',from:'Unknown significance',to:'CF-causing',toSnapshot:'2018-08-31',isNew:true}]};
describe('watchlists',()=>{
 it('decodes followed variants and describes changes plainly',()=>{
  const [f]=decodeFollows([item,{variantId:'x'}]);
  expect(f).toMatchObject({legacyName:'L558S',newCount:1,openDrafts:1});
  expect(changeText(f!.changes[0]!)).toBe('CFTR2 reclassified: Unknown significance → CF-causing');
  expect(changeText({source:'clinvar',kind:'removed',from:'Pathogenic',to:null,toSnapshot:'2026-11-30',isNew:false})).toBe('ClinVar removed it (was Pathogenic)');
  expect(()=>decodeFollows({})).toThrow();
 });
 it('reads status with GET and changes it with POST under the member token',async()=>{
  const seen:string[]=[];
  const f=(async(u:string,i:RequestInit)=>{seen.push(i.method+' '+new URL(u).pathname+(i.body?' '+String(i.body):''));
   return new Response(new URL(u).pathname.endsWith('status')?'{"following":true}':'{"following":false}',{status:200});}) as unknown as typeof fetch;
  const c=createFollowClient({endpoint:'https://x.supabase.co',publishableKey:'pk',enabled:true},{getAccessToken:async()=>'t'},f);
  expect(await c.status(381)).toBe(true);
  expect(await c.set(381,false)).toBe(false);
  expect(seen).toEqual(['GET /rest/v1/rpc/nfq_follow_status','POST /rest/v1/rpc/nfq_follow_set {"p_variant_id":381,"p_follow":false}']);
  const anon=createFollowClient({endpoint:'https://x.supabase.co',publishableKey:'pk',enabled:true},{getAccessToken:async()=>null},f);
  expect(await anon.status(381)).toBe(false);
 });
});

import {describe,expect,it} from 'vitest';
import {createVariantSourcesClient,decodeVariantSources} from './variantSources';
// Real response shape from public.nfq_variant_sources for 1342-1delG (2026-11-30).
const removed={variantId:2582,status:'catalogue_only',catalogue:{value:'CF-causing',tone:'causing',origin:'submitted'},
 cftr2:{listed:false,release:'2026-01-30'},clinvar:{listed:false},
 changes:[{source:'cftr2',kind:'removed',from:'CF-causing',to:null,fromSnapshot:'2024-09-25',toSnapshot:'2026-01-30',reviewed:false},
  {source:'cftr2',kind:'added',from:null,to:'CF-causing',fromSnapshot:'2023-04-07',toSnapshot:'2024-09-25',reviewed:false}]};
const r117h={variantId:5,status:'all_agree',catalogue:{value:'Varying clinical consequence',tone:'varying',origin:'matches_cftr2'},
 cftr2:{listed:true,value:'Varying clinical consequence',tone:'varying',release:'2026-01-30',previousValue:'Varying clinical consequence',previousRelease:'2024-09-25',newInRelease:false,alleles:3044},
 clinvar:{listed:true,value:'Pathogenic',tone:'causing',stars:4,reviewStatus:'practice guideline',lastEvaluated:'2004-03-03',accession:'VCV000007109',variationId:7109},changes:[]};
describe('variant sources',()=>{
 it('decodes a catalogue-only variant with its CFTR2 history',()=>{
  const d=decodeVariantSources(removed);
  expect(d.status).toBe('catalogue_only');expect(d.catalogue.origin).toBe('submitted');expect(d.cftr2.listed).toBe(false);
  expect(d.changes.map(c=>c.kind)).toEqual(['removed','added']);expect(d.changes[0]!.fromSnapshot).toBe('2024-09-25');
 });
 it('decodes agreement across witnesses',()=>{
  const d=decodeVariantSources(r117h);
  expect(d).toMatchObject({status:'all_agree',cftr2:{value:'Varying clinical consequence',alleles:3044},clinvar:{stars:4,variationId:7109}});
 });
 it('fails closed on unknown status or origin and drops malformed changes',()=>{
  expect(()=>decodeVariantSources({...r117h,status:'trusted'})).toThrow();
  expect(()=>decodeVariantSources({...r117h,catalogue:{...r117h.catalogue,origin:'master'}})).toThrow();
  expect(decodeVariantSources({...removed,changes:[{source:'x',kind:'added',toSnapshot:'2026-01-30'}]}).changes).toEqual([]);
 });
 it('calls the anonymous RPC',async()=>{
  let sent:unknown=null;
  const t=(async(url:string,init:RequestInit)=>{sent=[url,JSON.parse(String(init.body))];return new Response(JSON.stringify(r117h),{status:200});}) as unknown as typeof fetch;
  const d=await createVariantSourcesClient({endpoint:'https://x.supabase.co',publishableKey:'k',enabled:true},t).get(5);
  expect(sent).toEqual(['https://x.supabase.co/rest/v1/rpc/nfq_variant_sources',{p_variant_id:5}]);expect(d?.status).toBe('all_agree');
 });
});

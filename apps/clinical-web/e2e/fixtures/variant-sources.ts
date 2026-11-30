// public.nfq_variant_sources responses (shapes taken from the live database, 2026-11-30).
import type {Page} from '@playwright/test';
export const SOURCES:Record<number,unknown>={
 18:{variantId:18,status:'all_agree',catalogue:{value:'CF-causing',tone:'causing',origin:'matches_cftr2'},
  cftr2:{listed:true,value:'CF-causing',tone:'causing',release:'2026-01-30',previousValue:'CF-causing',previousRelease:'2024-09-25',newInRelease:false,alleles:137363},
  clinvar:{listed:true,value:'Pathogenic',tone:'causing',stars:4,reviewStatus:'practice guideline',lastEvaluated:'2004-03-03',accession:'VCV000007105',variationId:7105},changes:[]},
 9:{variantId:9,status:'catalogue_only',catalogue:{value:'CF-causing',tone:'causing',origin:'submitted'},
  cftr2:{listed:false,release:'2026-01-30'},clinvar:{listed:false},
  changes:[{source:'cftr2',kind:'removed',from:'CF-causing',to:null,fromSnapshot:'2024-09-25',toSnapshot:'2026-01-30',reviewed:false},
   {source:'cftr2',kind:'added',from:null,to:'CF-causing',fromSnapshot:'2023-04-07',toSnapshot:'2024-09-25',reviewed:false}]}
};
export async function routeVariantSources(page:Page){
 await page.route(/\/rest\/v1\/rpc\/nfq_variant_sources/,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});return;}
  const id=Number((route.request().postDataJSON() as {p_variant_id?:number})?.p_variant_id);
  await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(SOURCES[id]??null)});
 });
}

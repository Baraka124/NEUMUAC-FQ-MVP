// Real nfq_variant_resolve output (30 Nov 2026) for four terms from a user batch.
import type {Page} from '@playwright/test';
export const RESOLVE_SAMPLE=[
 {term:'c.1647T>G',status:'catalogue',matches:[{via:[{raw:'c.1647T>G',kind:'cdna',origin:'cftr2',variantId:70}],cdnaName:'c.1645A>C',variantId:70,legacyName:'S549R',proteinName:'p.Ser549Arg'}],
  official:[{raw:'c.1647T>G',name:'NM_000492.4(CFTR):c.1647T>G (p.Ser549Arg)',origin:'clinvar',variationId:40190,clinvarStars:3,clinvarAccession:'VCV000040190',cftr2Determination:null,clinvarClassification:'Pathogenic; drug response'}],aliasNotes:[],suggestions:[]},
 {term:'c.54-5940_273+10250del21kb',status:'official_only',matches:[],official:[{raw:'c.54-5940_273+10250del',name:'NM_000492.3(CFTR):c.54-5940_273+10250del',origin:'clinvar',variationId:66105,clinvarStars:3,clinvarAccession:'VCV000066105',cftr2Determination:null,clinvarClassification:'Pathogenic'}],aliasNotes:[],suggestions:[]},
 {term:'c.711+3A>G',status:'not_found',matches:[],official:[],aliasNotes:[],suggestions:[
  {raw:'711+3A->G',origin:'catalogue',reading:'Read as legacy 711+3A->G (a legacy number written with a c. prefix)',variantId:86,legacyName:'711+3A->G',similarity:1},
  {raw:'c.743+3A>G',origin:'clinvar',variantId:null,legacyName:null,similarity:0.57},
  {raw:'711+3A->T',origin:'catalogue',variantId:1372,legacyName:'711+3A->T',similarity:0.54}]},
 {term:'c.1521_1523del',status:'catalogue',matches:[{via:[{raw:'c.1521_1523del',kind:'cdna',origin:'cftr2',variantId:18},{raw:'c.1521_1523delCTT',kind:'cdna',origin:'catalogue',variantId:18}],cdnaName:'c.1521_1523delCTT',variantId:18,legacyName:'F508del',proteinName:'p.Phe508del'}],
  official:[],aliasNotes:[{origins:['catalogue','cftr2'],variantId:14,legacyName:'I507del'}],suggestions:[]}
];
// Synthetic: a name unknown to every snapshot (to exercise the live ClinVar fallback).
export const UNKNOWN_SAMPLE={term:'c.9999A>G',status:'not_found',matches:[],official:[],aliasNotes:[],suggestions:[]};
export async function routeLiveClinVar(page:Page){
 const urls:string[]=[];
 await page.route('https://eutils.ncbi.nlm.nih.gov/**',async route=>{
  const u=new URL(route.request().url());urls.push(u.toString());
  const body=u.pathname.endsWith('esearch.fcgi')?{esearchresult:{count:'1',idlist:['1234567']}}
   :{result:{uids:['1234567'],'1234567':{uid:'1234567',accession:'VCV001234567',title:'NM_000492.4(CFTR):c.9999A>G (p.Lys3333Arg)',
     germline_classification:{description:'Uncertain significance',review_status:'criteria provided, single submitter'}}}};
  await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(body)});
 });
 return urls;
}
export async function routeResolve(page:Page){
 const calls:unknown[]=[];
 await page.route(/\/rest\/v1\/rpc\/nfq_variant_resolve(\?|$)/,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,OPTIONS'}});return;}
  // GET with a Postgres array literal: {"a","b"}
  const lit=new URL(route.request().url()).searchParams.get('p_terms')??'{}';
  const p_terms=[...lit.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m=>m[1]!.replace(/\\(.)/g,'$1'));
  const body={method:route.request().method(),p_terms};calls.push(body);
  await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify([...RESOLVE_SAMPLE,UNKNOWN_SAMPLE].filter(r=>body.p_terms.includes(r.term)))});
 });
 return calls;
}

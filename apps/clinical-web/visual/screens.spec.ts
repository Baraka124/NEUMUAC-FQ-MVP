import {test,expect,type Route} from '@playwright/test';
import snapshot from '../src/data/cftr-public-snapshot.json' with {type:'json'};
import genotype1819 from './fixtures/genotype-18-19.json' with {type:'json'};
import {routeNcbi} from '../e2e/fixtures/ncbi-source-check';
import {routeVariantSources} from '../e2e/fixtures/variant-sources';

type Row=Record<string,unknown>;
const rows:Row[]=(snapshot.records as unknown[][]).map(r=>({id:r[0],legacy_name:r[1],protein_name:r[2],cdna_name:r[3],alt_names:r[4],
 cftr_class:null,class_subtype:null,eti_prediction:null,alyftrek_prediction:null,final_determination:null,validation_count:0}));
// F508del carries the values the live database holds (CFTR2 Jan 2026 release, ClinVar VCV000007105).
Object.assign(rows.find(r=>r.id===18)??{},{cftr_class:'II',eti_prediction:'responsive',alyftrek_prediction:'responsive',
 final_determination:'CF-causing',cftr2_release:'2026-01-30',clinvar_id:'VCV000007105',clinvar_significance:'Pathogenic',clinvar_stars:4,
 clinvar_provenance:{variation_id:7105,review_status:'practice guideline',last_evaluated:'2004-03-03',source:'NCBI ClinVar E-utilities'},
 cftr2_provenance:{status:'matches_official',release:'2026-01-30'}});
Object.assign(rows.find(r=>r.id===9)??{},{final_determination:'CF-causing',cftr2_provenance:{status:'not_in_cftr2'}});

/** Deterministic stand-in for PostgREST: the variants table is served from the snapshot, everything else is empty. */
async function api(route:Route){
 const url=new URL(route.request().url());
 if(route.request().method()==='POST'&&url.pathname.endsWith('/rpc/nfq_genotype_interpret'))
  return route.fulfill({status:200,json:genotype1819});
 if(route.request().method()!=='GET'||!/\/rest\/v1\/(variants|nfq_public_variant_catalog)$/.test(url.pathname))
  return route.fulfill({status:200,json:[],headers:{'Content-Range':'*/0'}});
 let data=rows;const q=url.searchParams;
 const id=q.get('id');if(id?.startsWith('eq.'))data=data.filter(r=>String(r.id)===id.slice(3));
 const or=q.get('or');const term=or?.match(/ilike\.\*?([^,*)]+)/)?.[1]?.toLowerCase();
 if(term)data=data.filter(r=>['legacy_name','protein_name','cdna_name','alt_names'].some(k=>String(r[k]??'').toLowerCase().includes(term)));
 const order=q.get('order')??'id.asc';
 if(order.startsWith('legacy_name'))data=[...data].sort((a,b)=>String(a.legacy_name).localeCompare(String(b.legacy_name))*(order.startsWith('legacy_name.desc')?-1:1));
 const offset=Number(q.get('offset')??0),limit=Number(q.get('limit')??40);
 const page=data.slice(offset,offset+limit);
 return route.fulfill({status:200,json:page,headers:{'Content-Range':`${offset}-${offset+page.length-1}/${data.length}`}});
}

const screens:[string,string][]=[
 ['entry','/'],['overview','/workspace'],['variants','/variants'],['dossier','/variants/9'],['dossier-f508del','/variants/18'],['genotype','/genotype'],['genotype-pair','/genotype?a=18&b=19'],['genotype-report','/genotype/report?a=18&b=19'],
 ['helios','/helios'],['evidence','/evidence'],['coverage','/intelligence'],['reports','/reports'],
 ['governance','/governance'],['geography','/geography'],['sign-in','/sign-in']
];

test.beforeEach(async({page})=>{
 // Playwright tries the most recently registered route first: block the outside world, then serve the mock.
 await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
 await page.route('https://visual-mock.supabase.co/**',api);
 await routeVariantSources(page);
});

for(const [name,path] of screens){
 test(name,async({page})=>{
  await page.goto('/#'+path);
  await page.waitForLoadState('networkidle');
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(400);
  await expect(page).toHaveScreenshot(name+'.png',{fullPage:true});
 });
}

test('dossier-verify',async({page})=>{
 await routeNcbi(page);
 await page.goto('/#/variants/18');
 await page.getByTestId('verify-sources').click();
 const panel=page.locator('#nfq-sc-panel');
 await expect(panel.getByTestId('sc-identity')).toContainText('Confirmed');
 const clinical=panel.getByTestId('sc-clinical').locator('li');
 await expect(clinical).toHaveCount(4);
 await expect(clinical.first()).toContainText('Vanzacaftor');          // newest RCT first
 await expect(clinical.last()).toContainText('worldwide analysis');    // review last
 await expect(panel.getByTestId('sc-functional').locator('li').first()).toContainText('Theratyping');
 await expect(panel).toHaveScreenshot('dossier-verify.png');
});

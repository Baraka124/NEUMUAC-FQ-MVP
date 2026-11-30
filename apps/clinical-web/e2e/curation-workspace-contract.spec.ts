import {test,expect} from '@playwright/test';
const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'apikey,authorization,content-type,accept,prefer'};
const ID='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222';
const F508={id:18,legacy_name:'F508del',protein_name:'p.Phe508del',cdna_name:'c.1521_1523delCTT',alt_names:'c.1521_1523del, 1653delCTT,deltaF508,delta508,ΔF508',cftr_class:'II',class_subtype:'standard',eti_prediction:'responsive',alyftrek_prediction:'responsive',validation_count:4};
const W={variantId:18,catalogue:{legacy_name:'F508del',protein_name:'p.Phe508del',cdna_name:'c.1521_1523delCTT',alt_names:'c.1521_1523del, 1653delCTT,deltaF508,delta508,ΔF508'},
 cftr2:{listed:true,release:'2026-01-30',legacy_name:'F508del',protein_name:'p.Phe508del',cdna_name:'c.1521_1523del',alt_names:'c.1521_1523del, 1653delCTT'},
 clinvar:{listed:true,accession:'VCV000007105',variationId:7105,title:'NM_000492.3(CFTR):c.1521_1523del (p.Phe508del)',cdna:'c.1521_1523del',proteinChange:null}};
async function open(page:import('@playwright/test').Page,role='reviewer'){
 const user={id:ID,email:'rev@example.org',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
 await page.addInitScript(({u})=>{window.localStorage.setItem('sb-cftr-contract-auth-token',JSON.stringify({access_token:'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.test',refresh_token:'r',expires_in:3600,expires_at:1893456000,token_type:'bearer',user:u}));},{u:user});
 const methods:string[]=[];
 await page.route('https://cftr-contract.invalid/**',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
  methods.push(req.method()+' '+u.pathname);
  const json=(v:unknown)=>route.fulfill({status:200,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(v)});
  if(u.pathname.endsWith('/auth/v1/user'))return json(user);
  if(u.pathname.endsWith('/nfq_research_memberships'))return json([{user_id:ID,role,revoked_at:null}]);
  if(u.pathname.endsWith('/rpc/nfq_variant_field_witnesses'))return json(W);
  if(u.pathname.endsWith('/nfq_variant_curation_proposals'))return json([{id:7,variant_id:18,status:'submitted',field_name:'cdna_name',recorded_value:'c.1521_1523delCTT',proposed_value:'c.1521_1523del',rationale:'Align with the current HGVS form used by ClinVar and CFTR2.',source_reference:'ClinVar VCV000007105',submitted_by:OTHER,submitted_at:'2026-11-30T09:40:00Z'}]);
  if(u.pathname.endsWith('/variants'))return json([F508]);
  return json([]);
 });
 await page.goto('/#/variants/18');
 await page.getByRole('button',{name:/Curate variant/}).click();
 return methods;
}

test('curation shows the variant, each official source per field, and a bot suggestion the curator controls',async({page})=>{
 const methods=await open(page,'contributor');
 await expect(page.getByTestId('curation-context')).toContainText('F508del');
 await page.getByTestId('curation-field-cdna_name').click();
 const w=page.getByTestId('curation-witnesses');
 await expect(w).toContainText('Same variant, different notation');
 await expect(w.getByRole('row')).toHaveCount(3);
 await page.getByTestId('curation-use-suggestion').click();
 await expect(page.locator('#nfq-curation-value')).toHaveValue('c.1521_1523del');
 await expect(page.locator('#nfq-curation-source')).toHaveValue('ClinVar VCV000007105');
 await expect(page.locator('#nfq-curation-reason')).not.toHaveValue('');
 await page.locator('#nfq-curation-value').fill('c.1520_1522del');
 await expect(page.locator('.nfq-cw-live')).toContainText('CFTR2: different');
 // The bot only reads: witnesses are fetched with GET and nothing is submitted.
 expect(methods.filter(m=>m.includes('nfq_variant_field_witnesses')).every(m=>m.startsWith('GET '))).toBe(true);
 expect(methods.some(m=>m.startsWith('POST ')&&m.includes('curation'))).toBe(false);
});

test('reviewers see the bot check of each pending proposal against official sources',async({page})=>{
 await open(page,'reviewer');
 const item=page.locator('.nfq-curation-items li').first();
 await expect(item).toContainText('c.1521_1523delCTT');
 await expect(item.locator('.nfq-cw-pcheck')).toContainText('CFTR2: same. ClinVar: same.');
 await expect(item.getByRole('button',{name:'Approve & publish'})).toBeDisabled();
});

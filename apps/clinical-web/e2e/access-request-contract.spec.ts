import {expect,test,type Page} from '@playwright/test';

const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET, POST, OPTIONS',
 'access-control-allow-headers':'apikey,authorization,content-type,accept'};
async function setup(page:Page,usageEnabled=false){
 const calls:{path:string;method:string;body:unknown}[]=[];
 await page.route('https://cftr-contract.invalid/**',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  let body:unknown=null;try{body=req.postDataJSON();}catch{/* GET */}
  calls.push({path:url.pathname,method:req.method(),body});
  const json=(v:unknown)=>route.fulfill({status:200,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(v)});
  if(url.pathname.endsWith('/rpc/nfq_usage_config'))return json({enabled:usageEnabled});
  if(url.pathname.endsWith('/rpc/nfq_usage_record'))return json({enabled:usageEnabled,accepted:0});
  if(url.pathname.endsWith('/rpc/nfq_access_request_submit'))return json({received:true});
  return json([]);
 });
 return calls;
}

test('outside researcher requests access: validated, sent anonymously, nothing granted',async({page})=>{
 const calls=await setup(page);
 await page.goto('/#/sign-in');
 await page.getByTestId('signin-request-access').click();
 await expect(page).toHaveURL(/#\/request-access$/);
 const form=page.getByTestId('request-access');
 await page.getByTestId('request-access-send').click();
 await expect(form.locator('[aria-invalid="true"]')).toHaveCount(4);
 await expect(calls.filter(c=>c.path.endsWith('nfq_access_request_submit'))).toHaveLength(0);
 await form.getByLabel(/^Full name/).fill('Ana Ruiz');
 await form.getByLabel(/^Institutional email/).fill('Ana.Ruiz@Uni.EDU');
 await form.getByLabel(/^Institution$/).fill('Universidad de Santiago');
 await form.getByLabel(/^ORCID iD/).fill('0000-0002-1825-0097');
 await form.getByText('Propose corrections').click();
 await form.getByLabel(/^Research purpose/).fill('Comparing modulator response of class II CFTR variants in our regional cohort.');
 await page.getByTestId('request-access-send').click();
 await expect(page.getByTestId('request-access-done')).toBeVisible();
 const sent=calls.filter(c=>c.path.endsWith('nfq_access_request_submit'));
 expect(sent).toHaveLength(1);
 expect(sent[0]!.body).toMatchObject({p_email:'ana.ruiz@uni.edu',p_capability:'contribute',p_orcid:'0000-0002-1825-0097',p_website:''});
});

test('usage measurement off: a visitor browser makes one config check and records nothing',async({page})=>{
 const calls=await setup(page,false);
 await page.goto('/#/request-access');
 await page.goto('/#/sign-in');
 await page.waitForTimeout(400);
 expect(calls.filter(c=>c.path.endsWith('nfq_usage_config')).length).toBeGreaterThan(0);
 expect(calls.filter(c=>c.path.endsWith('nfq_usage_record'))).toHaveLength(0);
});

test('a failed submit moves focus to the first field that needs attention',async({page})=>{
 await setup(page);
 await page.goto('/#/request-access');
 await page.getByTestId('request-access-send').click();
 await expect(page.getByTestId('request-access').getByLabel(/^Full name/)).toBeFocused();
});

test('document verification: a code opens the exact issued content and the data versions behind it',async({page})=>{
 const calls:string[]=[];
 await page.route('https://cftr-contract.invalid/**',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  calls.push(req.method()+' '+url.pathname.split('/').pop()+url.search);
  const json=(v:unknown)=>route.fulfill({status:200,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(v)});
  if(url.pathname.endsWith('/rpc/nfq_document_verify'))return json(url.searchParams.get('p_code')==='FVUR-MW6J-C9GN'?{code:'FVUR-MW6J-C9GN',kind:'Genotype answer',
   title:'G542X / N1303K',issuedAt:'2026-11-30T17:05:00Z',sha256:'ab'.repeat(32),
   dataVersions:{at:'2026-11-30T17:05:00Z',catalogue:{version:1,since:'2026-11-30T16:34:08Z'},cftr2:{release:'2026-01-30',label:'CFTR2 30 Jan 2026'},clinvar:{snapshot:'2026-11-30',label:'ClinVar 30 Nov 2026'},fdaTable6:'03/2026',rules:{}},
   content:{kind:'Genotype answer',title:'G542X / N1303K',generatedAt:'2026-11-30T17:05:00Z',meta:[],filename:'g',
    blocks:[{type:'paragraph',text:[{text:'Kaftrio + Kalydeco: within the EU authorisation.'}]}]}}:null);
  return json(null);
 });
 await page.goto('/#/verify/FVUR-MW6J-C9GN');
 const card=page.getByTestId('verify-found');
 await expect(card).toContainText('G542X / N1303K');
 await expect(card).toContainText('Catalogue v1 · CFTR2 30 Jan 2026 · ClinVar 30 Nov 2026 · FDA Table 6 rev. 03/2026');
 await card.getByTestId('verify-view').click();
 const preview=page.getByTestId('doc-preview');
 await expect(preview).toContainText('Kaftrio + Kalydeco: within the EU authorisation.');
 await expect(preview.getByTestId('doc-preview-stamp')).toContainText('Verification code FVUR-MW6J-C9GN');
 await page.getByTestId('doc-preview-close').click();
 await page.getByLabel('Verification code').fill('ABCD-EFGH-JKLM');
 await page.getByRole('button',{name:'Verify'}).click();
 await expect(page.getByTestId('verify-missing')).toBeVisible();
 expect(calls.filter(c=>c.includes('nfq_document_verify')).every(c=>c.startsWith('GET '))).toBe(true);
});

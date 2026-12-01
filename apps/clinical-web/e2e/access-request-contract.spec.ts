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
 // Name, email and institution are required; the research purpose is optional (Dec 2026).
 await expect(form.locator('[aria-invalid="true"]')).toHaveCount(3);
 await expect(form.getByLabel(/^Research purpose/)).not.toHaveAttribute('aria-invalid','true');
 await expect(calls.filter(c=>c.path.endsWith('nfq_access_request_submit'))).toHaveLength(0);
 await form.getByLabel(/^Full name/).fill('Ana Ruiz');
 await form.getByLabel(/^Institutional email/).fill('Ana.Ruiz@Uni.EDU');
 await form.getByLabel(/^Institution$/).fill('Universidad de Santiago');
 await form.getByLabel(/^ORCID iD/).fill('0000-0002-1825-0097');
 await form.getByText('Propose corrections').click();
 await page.getByTestId('request-access-send').click();
 await expect(page.getByTestId('request-access-done')).toBeVisible();
 const sent=calls.filter(c=>c.path.endsWith('nfq_access_request_submit'));
 expect(sent).toHaveLength(1);
 expect(sent[0]!.body).toMatchObject({p_email:'ana.ruiz@uni.edu',p_capability:'contribute',p_orcid:'0000-0002-1825-0097',p_website:'',p_purpose:null});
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

test('quality page: nightly measurements in the open, linked to the records behind each finding',async({page})=>{
 const methods:string[]=[];
 await page.route('https://cftr-contract.invalid/**',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  methods.push(req.method()+' '+url.pathname.split('/').pop());
  const json=(v:unknown)=>route.fulfill({status:200,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(v)});
  if(url.pathname.endsWith('/rpc/nfq_quality_latest'))return json({takenAt:'2026-11-30T16:50:13Z',metrics:{
   sources:{variants:2172,comparable:1374,agree:1374,disagree:0,catalogueOnlyCausing:67,byStatus:{all_agree:1374,official_uncertain:349,catalogue_only:67}},
   consistency:[{check:'fda_listed_not_eligible',label:'On FDA Trikafta Table 6, but the catalogue predicts non-response or says "not eligible"',count:1,examples:[{id:15,name:'N1303K'}]}],
   benchmark:{total:295,passed:295,accuracy:100,ambiguousAccepted:5,byOrigin:{cftr2_top100:{total:280,passed:280}},failures:[]},
   evidence:{total:154,byReview:{pending:154},byVerification:{variant_in_abstract:35},byGrade:{}},curation:{total:0,byStatus:{}},drafts:{},literature:{}},history:[]});
  return json(null);
 });
 await page.goto('/#/quality');
 const pageEl=page.getByTestId('quality-page');
 await expect(pageEl.getByTestId('quality-kpi-agreement')).toContainText('100%');
 await expect(pageEl.getByTestId('quality-kpi-benchmark')).toContainText('295 of 295 names');
 await expect(pageEl.getByTestId('quality-consistency').getByRole('link',{name:'N1303K'})).toHaveAttribute('href','#/variants/15');
 await pageEl.getByTestId('quality-report').click();
 await expect(page.getByTestId('doc-preview')).toContainText('295 of 295 names resolve as expected');
 expect(methods.filter(m=>m.includes('nfq_quality')).every(m=>m.startsWith('GET'))).toBe(true);
});

test('neumDESK return: the confirmation is checked against this tab, then sent once; no account means an access request, not a new account',async({page})=>{
 const posts:unknown[]=[];
 await page.route('https://cftr-contract.invalid/**',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  if(url.pathname.endsWith('/functions/v1/nfq-desk-signin')){posts.push(req.postDataJSON());
   return route.fulfill({status:200,headers:{...cors,'content-type':'application/json'},body:JSON.stringify({outcome:'no_account',deskEmail:'ana.ruiz@sergas.es'})});}
  return route.fulfill({status:200,headers:{...cors,'content-type':'application/json'},body:'null'});
 });
 await page.addInitScript(()=>{if(!sessionStorage.getItem('nfq.test.once')){sessionStorage.setItem('nfq.test.once','1');
  sessionStorage.setItem('nfq.desk.nonce',JSON.stringify({n:'N'.repeat(32),mode:'signin',at:Date.now()}));}});
 await page.goto('/#/desk-callback?assertion=a.b.c&nonce='+'N'.repeat(32));
 await expect(page.getByTestId('desk-callback-outcome')).toContainText('There is no neumuacFQ account for this neumDESK user yet');
 await expect(page).toHaveURL(/#\/desk-callback$/);
 expect(posts).toEqual([{assertion:'a.b.c',nonce:'N'.repeat(32)}]);
 await page.getByRole('link',{name:'Request research access'}).click();
 await expect(page.getByTestId('request-access').getByLabel(/^Institutional email/)).toHaveValue('ana.ruiz@sergas.es');
 await page.goto('/#/desk-callback?assertion=a.b.c&nonce=OTHER');
 await expect(page.getByTestId('desk-callback-outcome')).toContainText('not started from this browser tab');
 expect(posts).toHaveLength(1);
});

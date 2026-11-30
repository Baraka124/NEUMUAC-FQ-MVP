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

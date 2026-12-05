import {test,expect} from '@playwright/test';

/**
 * Opt-in acceptance against the DEPLOYED, public, read-only research catalog.
 * Not part of routine fixture-free CI. Never intercepts or fabricates records.
 * Run with:
 *   NFQ_LIVE_ACCEPTANCE=1 NFQ_LIVE_BASE_URL=https://fq.neumact.org npm run test:e2e:live
 * Tests must not authenticate or issue mutations.
 */
test.skip(process.env.NFQ_LIVE_ACCEPTANCE!=='1','Requires explicit opt-in for live public records');
const liveUrl=process.env.NFQ_LIVE_BASE_URL || 'https://fq.neumact.org';
test.use({baseURL:liveUrl,trace:'retain-on-failure',screenshot:'only-on-failure'});
test('record 1001+11C/T opens from exact search and stays traceable across workspaces',async({page},testInfo)=>{
 test.setTimeout(90000);
 const responses:{path:string;status:number}[]=[];
 page.on('response',response=>{
  const u=new URL(response.url());
  if(u.pathname.startsWith('/rest/v1/'))responses.push({path:u.pathname,status:response.status()});
 });
 await page.goto('/#/variants');
 const search=page.getByRole('searchbox',{name:'Variant name, HGVS or recorded alias'});
 await expect(search).toBeVisible();
 await search.fill('1001+11C/T');
 const match=page.getByRole('button',{name:/1001\+11C\/T/i}).first();
 await expect(match).toBeVisible({timeout:20000});
 await expect(page.locator('.record-list .record-selected')).toBeVisible({timeout:20000});
 await expect(page.locator('#selected-title')).toHaveText('1001+11C/T',{timeout:20000});
 await expect(page.getByText('Record unavailable',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Retry full record'})).toHaveCount(0);
 await expect(page.locator('.dossier-science')).toBeVisible();
 const variantId=new URL(page.url()).hash.match(/\/variants\/(\d+)/)?.[1];
 expect(variantId,'An exact match must lead to a recorded dossier ID').toBeTruthy();
 await testInfo.attach('read-only-request-statuses',{body:JSON.stringify(responses,null,2),contentType:'application/json'});
 await page.screenshot({path:testInfo.outputPath('live-variant-dossier.png'),fullPage:true});
 await page.getByRole('button',{name:/Show additional details/i}).click();
 await expect(page.getByRole('region',{name:'Scientific references'})).toBeVisible();
 await page.getByRole('link',{name:/Browse the evidence register/i}).click();
 await expect(page).toHaveURL(new RegExp('variant='+variantId));
 await expect(page.getByRole('heading',{name:'Evidence & provenance'})).toBeVisible();
 await expect(page.getByRole('alert')).toHaveCount(0);
 const evidencePages=page.getByRole('navigation',{name:'Evidence pages'});
 const previous=evidencePages.getByRole('button',{name:'Previous'});
 const next=evidencePages.getByRole('button',{name:'Next'});
 await expect(evidencePages).toBeVisible();
 await expect(previous).toBeDisabled();
 await expect(evidencePages).toContainText('Page 1');
 // Only advance when actual recorded evidence supplies a second page.
 if(await next.isEnabled()){
  await next.click();
  await expect(evidencePages).toContainText('Page 2');
  await expect(previous).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await previous.click();
  await expect(evidencePages).toContainText('Page 1');
 }
 await expect(page.getByRole('link',{name:'Return to variant dossier'})).toBeVisible();
 await page.screenshot({path:testInfo.outputPath('live-scoped-evidence.png'),fullPage:true});
 await page.getByRole('link',{name:'Return to variant dossier'}).click();
 await expect(page.locator('#selected-title')).toHaveText('1001+11C/T');
 await page.getByRole('button',{name:/Show additional details/i}).click();
 await page.getByRole('link',{name:/Inspect documentation coverage/i}).click();
 await expect(page).toHaveURL(new RegExp('variant='+variantId));
 await expect(page.getByRole('heading',{name:'Research coverage'})).toBeVisible();
 await expect(page.getByRole('alert')).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Return to variant dossier'})).toBeVisible();
 await page.screenshot({path:testInfo.outputPath('live-scoped-coverage.png'),fullPage:true});
 await page.getByRole('link',{name:'Return to variant dossier'}).click();
 await expect(page.locator('#selected-title')).toHaveText('1001+11C/T');
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('live scientific multi-term discovery preserves recorded identity and explains visible matches',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/#/variants');
 const search=page.getByRole('searchbox',{name:'Variant name, HGVS or recorded alias'});
 await search.fill('1001+11C/T, R117H');
 await expect(page.getByRole('alert')).toHaveCount(0);
 const rows=page.locator('.record-list button');
 await expect(rows.first()).toBeVisible({timeout:20000});
 // The backend is paginated: do not claim an absent term has no global match.
 const labels=await page.locator('.record-list .record-match-reason').allTextContents();
 expect(labels.length).toBeGreaterThan(0);
 for(const label of labels){
  expect(label).toMatch(/1001\+11C\/T|R117H/i);
  expect(label).toMatch(/Recorded name|Protein notation|cDNA notation|Recorded alias/);
 }
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('deployed original ETI response classifications remain attributed and inspectable',async({page})=>{
 // Live acceptance is opt-in. Never fabricate a response from fixture data.
 await page.goto('/#/variants/18');
 await page.getByTestId('five-therapy-workspace').getByRole('button',{name:'Details',exact:true}).first().click();
 await expect(page.locator('#selected-title')).not.toContainText('Record unavailable',{timeout:25000});
 const region=page.getByRole('region',{name:'ETI evidence details'});
 await expect(region).toBeVisible();
 const historical=page.getByTestId('eti-recorded-category');
 await expect(historical).toBeVisible({timeout:25000});
 await expect(historical).toHaveText(/^(Responsive|Non-responsive|Unknown|Not recorded)$/);
 await expect(region).not.toContainText('MODULATOR EVIDENCE');
 await expect(region).not.toContainText('Recorded ETI category');
 await region.getByText('Technical fields').click();
 await expect(region.getByText('Therapy response flag')).toBeVisible();
 await expect(region.getByText('Technical fields')).toBeVisible();
 await expect(page.getByTestId('five-therapy-workspace').getByRole('link',{name:/Evidence & curation/})).toBeVisible();
 await page.getByTestId('five-therapy-workspace').getByRole('button',{name:'Sources & validation'}).click();
 await expect(page.getByRole('heading',{name:'Sources and validation'})).toBeVisible();
});

/**
 * Opt-in source/response acceptance, based on the read-only 2026-10-29 source
 * inventory. These known recorded IDs are not fictitious browser fixtures.
 * Any future data drift should fail acceptance and be examined, not silently
 * accepted as a change in evidence or clinical classification.
 */
test('live original ETI category and source-specific response disagreement remains visible',async({page})=>{
 await page.goto('/#/variants/14');
 await page.getByTestId('five-therapy-workspace').getByRole('button',{name:'Details',exact:true}).first().click();
 await expect(page.getByRole('region',{name:'ETI evidence details'})).toBeVisible({timeout:25000});
 await expect(page.getByTestId('eti-recorded-category')).toHaveText('Responsive',{timeout:25000});
 await expect(page.getByRole('region',{name:'Source evidence'}).getByText('Non-responsive',{exact:true})).toBeVisible({timeout:25000});
 await expect(page.getByTestId('eti-parity-status')).toContainText('Review needed');
 await expect(page.getByRole('link',{name:'Review evidence'})).toHaveAttribute('href',/#\/evidence\?variant=14/);
 await expect(page.getByText('Document link not recorded')).toBeVisible();
});
test('live recorded nonresponsive category is distinct from no source and from unknown',async({page})=>{
 await page.goto('/#/variants/7');
 await page.getByTestId('five-therapy-workspace').getByRole('button',{name:'Details',exact:true}).first().click();
 await expect(page.getByTestId('eti-recorded-category')).toHaveText('Non-responsive',{timeout:25000});
 await expect(page.getByRole('region',{name:'Source evidence'}).getByText('Non-responsive',{exact:true})).toBeVisible({timeout:25000});
 await expect(page.getByTestId('eti-parity-status')).toHaveCount(0);
 await page.goto('/#/variants/44');
 await page.getByTestId('five-therapy-workspace').getByRole('button',{name:'Details',exact:true}).first().click();
 await expect(page.getByTestId('eti-recorded-category')).toHaveText('Unknown',{timeout:25000});
 await expect(page.getByText('No linked source findings.')).toBeVisible({timeout:25000});
 await expect(page.getByTestId('eti-parity-status')).toHaveCount(0);
});

test('recorded ETI section remains readable on desktop and phone widths',async({page})=>{
 for(const viewport of [{width:1366,height:900},{width:390,height:844}]){
  await page.setViewportSize(viewport);
  await page.goto('/#/variants/44');
 await page.getByTestId('five-therapy-workspace').getByRole('button',{name:'Details',exact:true}).first().click();
  const section=page.getByRole('region',{name:'ETI evidence details'});
  await expect(section).toBeVisible({timeout:25000});
  await expect(page.getByTestId('eti-recorded-category')).toHaveText('Unknown',{timeout:25000});
  await expect(section).not.toContainText('Recorded ETI category');
  await expect(section).not.toContainText('Recorded in the original research register.');
  await expect(section.getByRole('heading',{name:'Source evidence'})).toBeVisible();
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
});

test('live five-regimen workspace keeps Class I exceptions and separated ETI/Alyftrek responses',async({page})=>{
 await page.goto('/#/variants/35');
 await page.getByTestId('five-therapy-workspace').getByRole('button',{name:'Details',exact:true}).first().click();
 const workspace=page.getByTestId('five-therapy-workspace');
 await expect(workspace).toBeVisible({timeout:25000});
 await expect(workspace.getByText('Alyftrek',{exact:true})).toBeVisible({timeout:25000});
 await expect(workspace.getByText('Orkambi',{exact:true})).toBeVisible();
 await expect(workspace.getByText('Symkevi / Symdeko',{exact:true})).toBeVisible();
 await expect(workspace.getByText('Kalydeco',{exact:true})).toBeVisible();
 await expect(workspace.getByTestId('eti-recorded-category')).toHaveText('Non-responsive',{timeout:25000});
 await expect(workspace.getByText('Responsive',{exact:true})).toBeVisible();
 await workspace.getByRole('button',{name:'Review details'}).click();
 await expect(workspace.getByRole('region',{name:'Response review details'})).toContainText('ETI and Vanza/teza/deu have different');
 await expect(workspace.getByRole('link',{name:'Inspect evidence'})).toHaveAttribute('href',/#\/evidence\?variant=35/);
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});
test('live five-regimen exceptional Class I remains ETI-responsive without class-wide rewrite',async({page})=>{
 await page.goto('/#/variants/1');
 await page.getByTestId('five-therapy-workspace').getByRole('button',{name:'Details',exact:true}).first().click();
 const workspace=page.getByTestId('five-therapy-workspace');
 await expect(workspace).toBeVisible({timeout:25000});
 await expect(workspace).toContainText('exceptional',{timeout:25000});
 await expect(workspace.getByTestId('eti-recorded-category')).toHaveText('Responsive',{timeout:25000});
 await expect(workspace.getByText('Alyftrek',{exact:true})).toBeVisible();
 await expect(workspace.getByText('Unknown',{exact:true})).toBeVisible();
});

test('live five-regimen pair rule comparison opens in the same research workspace',async({page})=>{
 await page.goto('/#/genotype?a=1&b=35');
 const panel=page.getByTestId('pair-five-regimen-research');
 await expect(panel).toBeVisible({timeout:30000});
 await expect(panel.locator('.pair-drugs-row')).toHaveCount(5,{timeout:30000});
 await expect(panel).toContainText('ETI');
 await expect(panel).toContainText('Alyftrek');
 await expect(panel).toContainText('Orkambi');
 await expect(panel.getByRole('button',{name:'Details'}).first()).toBeVisible();
 await panel.getByRole('button',{name:'Details'}).first().click();
 await expect(panel.getByRole('button',{name:'Close'})).toBeVisible();
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});
test('live drug reference panel reveals an actionable read without claiming current approval',async({page})=>{
 await page.goto('/#/genotype?a=1&b=35');
 const panel=page.getByRole('region',{name:'Drug references'});
 await expect(panel).toBeVisible({timeout:30000});
 await panel.getByRole('button',{name:'Explore references'}).click();
 await expect(panel.getByText('Original EU rule register and safety references')).toBeVisible();
 await expect(panel.getByRole('button',{name:'Close'})).toBeVisible();
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('live genotype navigation reveals results, preserves keyboard focus and offers return to variant selection',async({page})=>{
 await page.goto('/#/genotype?a=1&b=35');
 const ready=page.getByTestId('pair-results-navigation');
 await expect(ready).toBeVisible({timeout:30000});
 await expect(ready).toContainText('Both variants selected');
 await ready.getByRole('button',{name:'View therapy comparison'}).click();
 const target=page.getByRole('heading',{name:'Five-modulator research rules'});
 await expect(target).toBeFocused();
 await page.getByRole('button',{name:'Edit variants'}).click();
 await expect(page.getByRole('searchbox',{name:'Search variant 1'})).toBeFocused();
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('live Class I exception acceptance retains ETI and Alyftrek as independent response fields',async({page})=>{
 const cases=[
  {id:'1',subtype:'exceptional',eti:'Responsive',aly:'Unknown'},
  {id:'19',subtype:'exceptional',eti:'Non-responsive',aly:'Unknown'},
  {id:'35',subtype:'true',eti:'Non-responsive',aly:'Responsive'},
  {id:'86',subtype:'true',eti:'Non-responsive',aly:'Responsive'},
  {id:'351',subtype:'true',eti:'Non-responsive',aly:'Responsive'}
 ] as const;
 for(const item of cases){
  await page.goto('/#/variants/'+item.id);
  const panel=page.getByTestId('five-therapy-workspace');
  await expect(panel).toBeVisible({timeout:30000});
  await expect(panel.locator('.nfq-therapy-row')).toHaveCount(5,{timeout:30000});
  await expect(panel.locator('.nfq-therapy-context')).toContainText(item.subtype);
  await expect(panel.locator('.nfq-therapy-row').nth(0).locator('.nfq-therapy-result')).toHaveText(item.eti);
  await expect(panel.locator('.nfq-therapy-row').nth(1).locator('.nfq-therapy-result')).toHaveText(item.aly);
  await expect(panel.locator('.nfq-therapy-row').nth(4)).toContainText('Genotype rules');
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
});

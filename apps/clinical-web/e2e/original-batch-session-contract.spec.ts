import {expect,test,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {routeLiveClinVar,routeResolve} from './fixtures/variant-resolve';

const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET, POST, OPTIONS',
 'access-control-allow-headers':'apikey,authorization,content-type,accept'};
const USER='11111111-1111-4111-8111-111111111111';
const variant=(id:number,name:string,protein:string,cftrClass:string)=>({
 id,legacy_name:name,protein_name:protein,cdna_name:null,alt_names:[],
 cftr_class:cftrClass,class_subtype:'standard',eti_prediction:'unknown',
 alyftrek_prediction:'unknown',validation_count:2
});
const ONE=variant(1,'E831X','p.Glu831Ter','I');
const A=variant(18,'R117H','p.Arg117His','IV');
const B=variant(19,'G551D','p.Gly551Asp','III');
async function setup(page:Page,signedIn=false){
 const methods:string[]=[];
 if(signedIn){
  const user={id:USER,email:'researcher@example.org',aud:'authenticated',role:'authenticated',
   app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
  const session={access_token:'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0IiwiZXhwIjoxODkzNDU2MDAwfQ.test',
   refresh_token:'research-test-refresh',token_type:'bearer',expires_in:3600,expires_at:1893456000,user};
  await page.addInitScript(({key,session})=>{window.localStorage.setItem(key,JSON.stringify(session));},
   {key:'sb-cftr-contract-auth-token',session});
 }
 await page.route('https://cftr-contract.invalid/**',async route=>{
  const request=route.request(),url=new URL(request.url()),method=request.method();
  if(method==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  const table=url.pathname.split('/').pop();
  if(url.pathname.endsWith('/auth/v1/logout')){
   await route.fulfill({status:204,headers:cors});return;
  }
  if(url.pathname.endsWith('/auth/v1/user')){
   const user={id:USER,email:'researcher@example.org',aud:'authenticated',role:'authenticated',
    app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
   await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(user)});return;
  }
  if(url.pathname.startsWith('/rest/v1/'))methods.push(method);
  if(method!=='GET'){
   await route.fulfill({status:405,headers:cors});return;
  }
  let rows:unknown[]=[];
  if(table==='variants'){
   const id=url.searchParams.get('id')?.replace(/^eq\./,'');
   const or=url.searchParams.get('or')||'';
   if(id==='1')rows=[ONE];
   else if(id==='18')rows=[A];
   else if(id==='19')rows=[B];
   else if(or.includes('R117H'))rows=[A];
   else if(or.includes('G551D'))rows=[B];
   else if(or.includes('Ambiguous')&&!or.includes('ilike.*Ambiguous*'))rows=[];
   else if(or.includes('Ambiguous'))rows=[A,B];
   else if(!or&&!id)rows=[A,B];
  }
  await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(rows)});
 });
 return methods;
}

test('14H157 globe opens source-specific, no-data geography context without leaving dossier',async({page})=>{
 const methods=await setup(page);
 for(const width of [320,390,1366]){
  await page.setViewportSize({width,height:844});
  await page.goto('/#/variants/18');
  await expect(page.getByRole('heading',{name:'R117H'})).toBeVisible();
  const globe=page.getByTestId('variant-geography-trigger');
  await expect(globe).toBeVisible();
  await expect(globe).toHaveAttribute('aria-label','Geographic context for R117H');
  await globe.click();
  const context=page.getByTestId('variant-geography-popover');
  await expect(context).toBeVisible();
  await expect(context.getByTestId('variant-geography-identity')).toHaveText('R117H');
  await expect(context.getByTestId('variant-geography-empty')).toContainText('No patient distribution is published');
  await expect(context).toContainText('historical aggregated search activity');
  await expect(page).toHaveURL(/#\/variants\/18/);
  const geometry=await context.evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width}));
  expect(geometry.left).toBeGreaterThanOrEqual(0);
  expect(geometry.right).toBeLessThanOrEqual(width);
  await globe.press('Escape');
  await expect(context).toHaveCount(0);
  await expect(globe).toBeFocused();
  await globe.click();
  const atlas=context.getByTestId('variant-geography-open-atlas');
  await expect(atlas).toHaveAttribute('href',/#\/geography\?variant=18$/);
  await atlas.click();
  await expect(page).toHaveURL(/#\/geography\?variant=18$/);
  await expect(page.getByRole('heading',{name:'Geographic atlas'})).toBeVisible();
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
 expect(methods.length).toBeGreaterThan(0);
 expect(methods.every(method=>method==='GET')).toBe(true);
});

test('14H158 atlas resolves only independently verified variant label, keeps geographic absence explicit',async({page})=>{
 const methods=await setup(page);
 for(const width of [390,1366]){
  await page.setViewportSize({width,height:844});
  await page.goto('/#/geography?variant=18');
  const context=page.getByTestId('geo-variant-context');
  await expect(context).toBeVisible();
  await expect(context.getByTestId('geo-variant-name')).toHaveText('R117H');
  await expect(context.getByTestId('geo-variant-empty')).toHaveText('No patient distribution is published. Verified researchers may see historical, privacy-thresholded search activity.');
  await expect(page.getByRole('heading',{name:'Geographic atlas'})).toBeVisible();
  const atlas=page.locator('.geo-observatory');
  await expect(atlas.locator('path.geo-region')).toHaveCount(19);
  await expect(atlas.getByLabel('Choose a region')).toHaveValue('');
  const distance=await page.evaluate(()=>{
   const header=document.querySelector('.public-geography-page .geo-page-title')!.getBoundingClientRect();
   const map=document.querySelector('.geo-map-surface')!.getBoundingClientRect();
   return {gap:map.top-header.bottom,top:map.top};
  });
  expect(distance.gap).toBeLessThanOrEqual(14);
  expect(distance.gap).toBeGreaterThanOrEqual(0);
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
  await context.getByTestId('geo-variant-return').click();
  await expect(page).toHaveURL(/#\/variants\/18$/);
  await expect(page.getByRole('heading',{name:'R117H'})).toBeVisible();
 }
 expect(methods.length).toBeGreaterThan(0);
 expect(methods.every(method=>method==='GET')).toBe(true);
});

test('14H158 invalid, unrelated atlas query cannot create a variant attribution',async({page})=>{
 const methods=await setup(page);
 for(const bad of ['01','0','F508del','1234567890123456789']){
  await page.goto('/#/geography?variant='+encodeURIComponent(bad));
  await expect(page.getByTestId('geo-variant-context')).toHaveCount(0);
  await expect(page.locator('path.geo-region')).toHaveCount(19);
 }
 await page.goto('/#/geography');
 await expect(page.getByTestId('geo-variant-context')).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Geographic atlas'})).toBeVisible();
 expect(methods.every(method=>method==='GET')).toBe(true);
});

test('14H152 saved worklist independently exports current source metadata and preserves link export',async({page})=>{
 const methods=await setup(page);
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>window.localStorage.setItem('nfq-research-theme-v1','midnight'));
 await page.goto('/#/variants/18');
 await expect(page.getByRole('heading',{name:'R117H'})).toBeVisible();
 const save=page.getByTestId('save-current-variant');
 await expect(save).toBeVisible();
 await save.click();
 await expect(save).toHaveAttribute('aria-pressed','true');
 await page.goto('/#/variants/19');
 await expect(page.getByRole('heading',{name:'G551D'})).toBeVisible();
 await page.getByTestId('save-current-variant').click();
 await page.reload();
 await page.getByTestId('saved-variants-toggle').click();
 const saved=page.getByTestId('saved-variants-panel');
 await expect(saved.getByRole('button',{name:/Open saved variant/})).toHaveCount(2);
 const button=saved.getByTestId('saved-snapshot-export');
 await expect(button).toBeEnabled();
 const pending=page.waitForEvent('download');
 await button.click();
 await expect(page.getByTestId('doc-preview')).toBeVisible();
 await page.getByTestId('doc-preview-data').click();
 await page.getByTestId('doc-preview-close').click();
 const download=await pending;
 expect(download.suggestedFilename()).toBe('neumuacFQ-saved-records-current.csv');
 const csv=await readFile(await download.path(),'utf8');
 expect(csv).toContain('"18"');
 expect(csv).toContain('"19"');
 expect(csv).toContain('"R117H"');
 expect(csv).toContain('"G551D"');
 expect(csv).toContain('recorded_subtype');
 expect(csv).toContain('recorded_alyftrek');
 expect(csv).toContain('http://127.0.0.1:4175/#/variants/18');
 expect(csv).not.toContain('patient');
 await expect(saved.getByTestId('saved-snapshot-status')).toContainText('2 current catalog records exported');
 await expect(saved.getByRole('button',{name:'Export links · CSV'})).toBeVisible();
 expect(methods.length).toBeGreaterThan(0);
 expect(methods.every(x=>x==='GET')).toBe(true);
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('14H152 refuses an inaccessible saved record without exporting partial current metadata',async({page})=>{
 await setup(page);
 await page.addInitScript(()=>window.localStorage.setItem(
  'neumuacfq_saved_variant_ids_v1',JSON.stringify(['18','999'])));
 await page.goto('/#/variants');
 await page.getByTestId('saved-variants-toggle').click();
 const panel=page.getByTestId('saved-variants-panel');
 await expect(panel.getByRole('button',{name:/Open saved variant/})).toHaveCount(2);
 await panel.getByTestId('saved-snapshot-export').click();
 await expect(panel.getByTestId('saved-snapshot-status')).toContainText('No partial scientific export was created');
 await expect(panel.getByRole('button',{name:'Export links · CSV'})).toBeEnabled();
});
test('14H151 canonical one-digit IDs and all-result CSV survive quiet progressive disclosure',async({page})=>{
 const methods=await setup(page);
 await page.setViewportSize({width:390,height:844});
 await page.goto('/#/variants');
 await page.getByTestId('nfq-batch-toggle').click();
 await page.getByTestId('nfq-batch-input').fill(Array.from({length:13},(_,i)=>String(i+1)).join('\n'));
 await page.getByTestId('nfq-batch-run').click();
 await expect(page.getByTestId('nfq-batch-summary')).toContainText('1 exact');
 const rows=page.getByTestId('nfq-batch-row');
 await expect(rows).toHaveCount(12);
 await expect(rows.first()).toContainText('E831X');
 await expect(page.getByTestId('nfq-batch-visible-count')).toHaveText('Showing 12 of 13 recorded lookup outcomes');
 const list=page.locator('.nfq-batch-results');
 expect(await list.evaluate(el=>getComputedStyle(el).overflowY)).not.toMatch(/auto|scroll/);
 // Full 13-record export must work while the final result is still hidden.
 const pending=page.waitForEvent('download');
 await page.getByTestId('nfq-batch-export').click();
 await expect(page.getByTestId('doc-preview')).toBeVisible();
 await page.getByTestId('doc-preview-data').click();
 await page.getByTestId('doc-preview-close').click();
 const csv=await readFile(await (await pending).path(),'utf8');
 expect(csv).toContain('"1","exact"');
 expect(csv).toContain('"13","not-found"');
 expect(csv).not.toContain('"01"');
 await expect(rows).toHaveCount(12);
 await page.getByTestId('nfq-batch-more').click();
 await expect(rows).toHaveCount(13);
 await expect(page.getByTestId('nfq-batch-more')).toHaveCount(0);
 await expect(page.getByTestId('nfq-batch-visible-count')).toHaveText('Showing 13 of 13 recorded lookup outcomes');
 expect(methods.every(x=>x==='GET')).toBe(true);
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 await rows.first().getByRole('button',{name:'Open confirmed variant 1'}).click();
 await expect(page).toHaveURL(/#\/variants\/1/);
 await expect(page.getByRole('heading',{name:'E831X'})).toBeVisible();
});

test('14H149 batch resolves many variants together and never claims an ambiguous result is exact',async({page})=>{
 const methods=await setup(page);
 await page.goto('/#/variants');
 await expect(page.getByTestId('nfq-batch-toggle')).toBeVisible();
 await expect(page.getByTestId('nfq-session-toggle')).toHaveCount(0);
 await page.getByTestId('nfq-batch-toggle').click();
 await expect(page.getByTestId('nfq-batch-panel')).toBeVisible();
 await page.getByTestId('nfq-batch-input').fill('R117H\nG551D\nAmbiguous\nR117H\nbad[]');
 await page.getByTestId('nfq-batch-run').click();
 await expect(page.getByTestId('nfq-batch-summary')).toContainText('2 exact');
 await expect(page.getByTestId('nfq-batch-summary')).toContainText('1 need review');
 const rows=page.getByTestId('nfq-batch-row');
 await expect(rows).toHaveCount(5);
 await expect(rows.nth(2)).toContainText('Candidate records');
 await expect(rows.nth(2).getByRole('button',{name:/Inspect candidate variant/})).toHaveCount(2);
 await expect(rows.nth(3)).toContainText('Repeated input');
 await expect(rows.nth(4)).toContainText('Unclear input');
 // Exports open a typeset preview first; the designed PDF is the primary download.
 await page.getByTestId('nfq-batch-export').click();
 const preview=page.getByTestId('doc-preview');
 await expect(preview).toBeVisible();
 await expect(preview.getByRole('heading',{level:1})).toHaveText('Batch variant lookup');
 await expect(preview.locator('table tbody tr')).toHaveCount(5);
 const pdfEvent=page.waitForEvent('download');
 await page.getByTestId('doc-preview-pdf').click();
 const pdf=await pdfEvent;
 expect(pdf.suggestedFilename()).toBe('neumuacFQ-batch-lookup.pdf');
 const bytes=await readFile(await pdf.path());
 expect(bytes.subarray(0,5).toString('latin1')).toBe('%PDF-');
 expect(bytes.length).toBeGreaterThan(8000);
 await page.keyboard.press('Escape');
 await expect(preview).toBeHidden();
 await expect(page.getByTestId('nfq-batch-export')).toBeFocused();
 const event=page.waitForEvent('download');
 await page.getByTestId('nfq-batch-export').click();
 await expect(page.getByTestId('doc-preview')).toBeVisible();
 await page.getByTestId('doc-preview-data').click();
 await page.getByTestId('doc-preview-close').click();
 const file=await event;
 expect(file.suggestedFilename()).toBe('neumuacFQ-batch-lookup.csv');
 const csv=await readFile(await file.path(),'utf8');
 expect(csv).toContain('Unverified search suggestions');
 expect(csv).toContain('"exact"');
 expect(csv).toContain('"candidates"');
 expect(methods.length).toBeGreaterThanOrEqual(4);
 expect(methods.every(x=>x==='GET')).toBe(true);
 await rows.first().getByRole('button',{name:'Open confirmed variant 18'}).click();
 await expect(page).toHaveURL(/#\/variants\/18/);
 await expect(page.getByRole('heading',{name:'R117H'})).toBeVisible();
 await expect(page.getByTestId('nfq-batch-panel')).toHaveCount(0);
});

test('14H149 signed-in clinician explicitly starts and exports only confirmed dossier visits',async({page})=>{
 const methods=await setup(page,true);
 await page.goto('/#/variants');
 await expect(page.getByTestId('nfq-session-toggle')).toBeVisible();
 await page.getByTestId('nfq-session-toggle').click();
 const panel=page.getByTestId('nfq-visit-session');
 await expect(panel).toBeVisible();
 await expect(panel.getByTestId('nfq-session-status')).toContainText('No working session');
 await expect(panel.getByTestId('nfq-session-export')).toBeDisabled();
 await panel.getByTestId('nfq-session-start').click();
 await expect(panel.getByTestId('nfq-session-status')).toContainText('Recording verified dossier opens');
 await expect(panel.getByTestId('nfq-session-entry')).toHaveCount(0);
 const row=page.locator('.record-list button').filter({hasText:'R117H'}).first();
 await expect(row).toBeVisible();
 await row.click();
 await expect(page.getByRole('heading',{name:'R117H'})).toBeVisible();
 await expect(panel.getByTestId('nfq-session-entry')).toHaveCount(1);
 await expect(panel.getByTestId('nfq-session-entry')).toContainText('Class IV');
 await expect(panel.getByTestId('nfq-session-status')).toContainText('1 confirmed opens');
 await panel.getByTestId('nfq-session-pause').click();
 await expect(panel.getByTestId('nfq-session-status')).toContainText('Paused manually');
 await panel.getByTestId('nfq-session-resume').click();
 await expect(panel.getByTestId('nfq-session-status')).toContainText('Recording');
 await panel.getByTestId('nfq-session-end').click();
 await expect(panel.getByTestId('nfq-session-status')).toContainText('Session ended');
 const pending=page.waitForEvent('download');
 await panel.getByTestId('nfq-session-export').click();
 await expect(page.getByTestId('doc-preview')).toBeVisible();
 await page.getByTestId('doc-preview-data').click();
 await page.getByTestId('doc-preview-close').click();
 const csv=await readFile(await (await pending).path(),'utf8');
 expect(csv).toContain('/#/variants/18');
 expect(csv).toContain('R117H');
 expect(csv).toContain('Private local working session');
 expect(csv).not.toContain(USER);
 expect(methods.every(x=>x==='GET')).toBe(true);
 await panel.getByTestId('nfq-session-clear').click();
 await expect(panel.getByTestId('nfq-session-entry')).toHaveCount(0);
 await expect(panel.getByTestId('nfq-session-export')).toBeDisabled();
});

test('14H149 batch and signed-in session controls are calm, usable and contained in Midnight and mobile',async({page})=>{
 await setup(page,true);
 await page.addInitScript(()=>window.localStorage.setItem('nfq-research-theme-v1','midnight'));
 for(const width of [320,390,760,1366]){
  await page.setViewportSize({width,height:844});
  await page.goto('/#/variants');
  await page.getByTestId('nfq-batch-toggle').click();
  await expect(page.getByTestId('nfq-batch-panel')).toBeVisible();
  expect(await page.getByTestId('nfq-batch-panel').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(15, 29, 48)');
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
  await page.getByRole('button',{name:'Close batch variant lookup'}).click();
  await page.getByTestId('nfq-session-toggle').click();
  await expect(page.getByTestId('nfq-visit-session')).toBeVisible();
  expect(await page.getByTestId('nfq-visit-session').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(15, 29, 48)');
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
});

test('batch checks unmatched entries against other notations, CFTR2 and ClinVar and explains each answer',async({page})=>{
 const methods=await setup(page);
 const calls=await routeResolve(page);
 await page.goto('/#/variants');
 await page.getByTestId('nfq-batch-toggle').click();
 await page.getByTestId('nfq-batch-input').fill('R117H\nc.1647T>G\nc.711+3A>G\nc.1521_1523del');
 await page.getByTestId('nfq-batch-run').click();
 await expect(page.getByTestId('nfq-batch-summary')).toContainText('1 exact');
 const box=page.getByTestId('nfq-batch-official');
 await expect(box).toContainText('3 entries were not resolved exactly by name');
 const results=box.getByTestId('official-source-result');
 await expect(results).toHaveCount(3);
 expect(calls).toEqual([{method:'GET',p_terms:['c.1647T>G','c.711+3A>G','c.1521_1523del']}]);
 await expect(results.nth(0)).toContainText('In your catalogue');
 await expect(results.nth(0).getByRole('link',{name:'S549R'})).toHaveAttribute('href','#/variants/70');
 await expect(results.nth(0)).toContainText('CFTR2 lists cDNA c.1647T>G for this variant');
 await expect(results.nth(1)).toContainText('Did you mean');
 await expect(results.nth(1)).toContainText('Read as legacy 711+3A->G');
 await expect(results.nth(2).getByRole('link',{name:'F508del'})).toBeVisible();
 await expect(results.nth(2)).toContainText('Also listed as an alias of I507del');
 expect(methods.every(m=>m==='GET')).toBe(true);
});

test('a search that misses by name opens the record found through another notation and says why',async({page})=>{
 await setup(page);
 const calls=await routeResolve(page);
 await page.goto('/#/variants');
 await page.locator('#search').fill('c.1647T>G');
 await expect(page.getByTestId('search-notation-match')).toContainText('Found as S549R, matched because CFTR2 lists cDNA c.1647T>G for this variant.');
 await expect(page).toHaveURL(/#\/variants\/70\?/);
 expect(calls.every(c=>(c as {method:string}).method==='GET')).toBe(true);
});

test('a name known only to ClinVar is reported as such, not as an empty search',async({page})=>{
 await setup(page);
 await routeResolve(page);
 await page.goto('/#/variants');
 await page.locator('#search').fill('c.54-5940_273+10250del21kb');
 await expect(page.locator('#selected-title')).toHaveText('Not in your catalogue');
 await expect(page.getByTestId('search-official-only')).toContainText('Known to ClinVar');
 await expect(page.getByTestId('official-source-result')).toContainText('VCV000066105');
});

test('a name unknown to every snapshot is looked up in ClinVar live and labelled as such',async({page})=>{
 await setup(page);
 await routeResolve(page);
 const ncbi=await routeLiveClinVar(page);
 await page.goto('/#/variants');
 await page.locator('#search').fill('c.9999A>G');
 const live=page.getByTestId('official-source-live');
 await expect(live).toContainText('ClinVar VCV001234567');
 await expect(live).toContainText('newer than this month\'s snapshot, not in your catalogue');
 expect(ncbi.every(u=>new URL(u).searchParams.get('term')==='CFTR[gene] AND "c.9999A>G"'||new URL(u).pathname.endsWith('esummary.fcgi'))).toBe(true);
});

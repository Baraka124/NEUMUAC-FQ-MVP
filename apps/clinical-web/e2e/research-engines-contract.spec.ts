import {routeNcbi} from './fixtures/ncbi-source-check';
import {expect,test,type Page} from '@playwright/test';

const ID='11111111-1111-4111-8111-111111111111';
const cors={'access-control-allow-origin':'*',
 'access-control-allow-methods':'GET,POST,OPTIONS',
 'access-control-allow-headers':'authorization,apikey,content-type,accept'};
const variant={id:18,legacy_name:'R117H',protein_name:'p.Arg117His',
 cdna_name:'c.350G>A',alt_names:[],cftr_class:'IV',class_subtype:'standard',
 validation_count:2,eti_prediction:'responsive',alyftrek_prediction:'unknown',
 eti_evidence_level:null,alyftrek_evidence_level:null,
 eti_evidence_tier:null,alyftrek_evidence_tier:null,
 eti_authority_source:null,alyftrek_authority_source:null,therapy_responsive_drugs:null};
const snapshot={variant_id:'18',kind:'historical-records-only',
 reviewed_source_claims:'not-provided',
 archival:[{id:4,variant_id:'18',source_id:2,eti_response:'non_responsive',
  alyftrek_response:null,confidence:'medium',created_at:'2026-02-09T12:00:00Z'}],
 conflicts:[{id:8,variant_id:'18',field:'eti_prediction',severity:'high',
  resolved:true,detected_at:'2026-02-01T00:00:00Z',resolved_at:'2026-02-03T00:00:00Z'}],
 validations:[]};
const bib=[{id:71,variant_id:18,title:'Documented research source',
 url:'https://pubmed.ncbi.nlm.nih.gov/12345678/',source:'PubMed',
 type:null,category:null,journal:null,year:2024,pmid:'12345678',
 doi:null,quality_score:9,source_weight:1,citation_count:10}];

async function setup(page:Page,role:'verified'|'unassigned'|'public'='verified',
 invalidSnapshot=false,claimRecords:readonly unknown[]=[]){
 let rpc=0;const methods:string[]=[];
 let worklistCalls=0;let datasetCalls=0;
 let triage={
  id:71,variantId:'18',title:'PubMed article 12345678',
  url:'https://pubmed.ncbi.nlm.nih.gov/12345678/',
  source:'PubMed',year:2024,pmid:null,doi:null,
  state:'untriaged',note:null,version:0,updatedAt:null,updatedByMe:false,
  auditCount:0,claimPending:0,claimApproved:0,numericApproved:0
 };
 if(role!=='public'){
  const user={id:ID,email:'reviewer@example.org',aud:'authenticated',role:'authenticated',
   app_metadata:{provider:'email',providers:['email']},
   user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
  const session={access_token:['eyJhbGciOiJIUzI1NiJ9','eyJzdWIiOiJ0ZXN0In0','test'].join('.'),
   refresh_token:'synthetic-refresh-token',expires_in:3600,expires_at:1893456000,
   token_type:'bearer',user};
  await page.addInitScript(({key,value})=>window.localStorage.setItem(key,JSON.stringify(value)),
   {key:'sb-cftr-contract-auth-token',value:session});
 }
 await page.route('https://cftr-contract.invalid/**',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method();
  if(method==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  methods.push(method+' '+u.pathname);
  if(u.pathname.endsWith('/auth/v1/user')){
   await route.fulfill({status:200,headers:cors,contentType:'application/json',
    body:JSON.stringify({id:ID,email:'reviewer@example.org',
     aud:'authenticated',role:'authenticated',
     app_metadata:{provider:'email',providers:['email']},
     user_metadata:{},created_at:'2026-01-01T00:00:00Z'})});return;
  }
  if(u.pathname.endsWith('/nfq_research_memberships')){
   await route.fulfill({status:200,headers:cors,contentType:'application/json',
    body:JSON.stringify(role==='verified'?[{user_id:ID,role:'reviewer',revoked_at:null}]:[])});
   return;
  }
  if(u.pathname.endsWith('/rpc/nfq_study_adjudications')){
   if(role!=='verified'){
    await route.fulfill({status:403,headers:cors,contentType:'application/json',
     body:JSON.stringify({message:'Current research membership required'})});
    return;
   }
   await route.fulfill({status:200,headers:cors,contentType:'application/json',
    body:JSON.stringify({source:'nfq-study-adjudication-v1',total:0,records:[]})});
   return;
  }
  if(u.pathname.endsWith('/rpc/nfq_approved_research_dataset')){
   datasetCalls++;
   if(role!=='verified'){
    await route.fulfill({status:403,headers:cors,contentType:'application/json',
     body:JSON.stringify({message:'Active membership required'})});
    return;
   }
   await route.fulfill({status:200,headers:cors,contentType:'application/json',
    body:JSON.stringify({
     source:'nfq-approved-research-dataset-v1',schemaVersion:1,
     snapshotSha256:'a'.repeat(64),
     generatedAt:'2026-11-17T10:00:00Z',total:0,records:[],
     limitations:[
      'Research-only source-level metadata',
      'No patient genotypes, individual outcomes or source sample size verified',
      'No automatic effect estimation, cross-study pooling or response prediction'
     ]
    })});
   return;
  }
  if(u.pathname.endsWith('/rpc/nfq_source_acquisition_worklist')){
   worklistCalls++;
   const data=JSON.parse(req.postData()||'{}');
   if(role!=='verified'){
    await route.fulfill({status:403,headers:cors,contentType:'application/json',
     body:JSON.stringify({message:'Active research membership required'})});
    return;
   }
   if(data.p_action==='triage'){
    if(data.p_reference_id!==71||data.p_expected_version!==triage.version){
     await route.fulfill({status:409,headers:cors,contentType:'application/json',
      body:JSON.stringify({message:'Stale source version'})});return;
    }
    triage={...triage,state:data.p_state,note:data.p_note,version:triage.version+1,
     updatedAt:'2026-11-16T23:00:00Z',updatedByMe:true,auditCount:triage.auditCount+1};
    await route.fulfill({status:200,headers:cors,contentType:'application/json',
     body:JSON.stringify({source:'nfq-acquisition-worklist-v1',
      referenceId:71,variantId:'18',state:triage.state,version:triage.version})});
    return;
   }
   await route.fulfill({status:200,headers:cors,contentType:'application/json',
    body:JSON.stringify({source:'nfq-acquisition-worklist-v1',total:1,records:[triage]})});
   return;
  }
  if(u.pathname.endsWith('/rpc/nfq_reviewed_source_claims')){
   const request=JSON.parse(req.postData()||'{}');
   if(role!=='verified'){
    await route.fulfill({status:403,headers:cors,contentType:'application/json',
     body:JSON.stringify({message:'Research role required'})});
   }else{
    await route.fulfill({status:200,headers:cors,contentType:'application/json',
     body:JSON.stringify({variantId:'18',source:'nfq-double-independent-review-v1',claims:claimRecords})});
   }
   return;
  }
  if(u.pathname.endsWith('/rpc/nfq_research_therapy_source_snapshot')){
   rpc++;
   await route.fulfill({status:role==='verified'?200:403,headers:cors,
    contentType:'application/json',body:JSON.stringify(invalidSnapshot?
     {...snapshot,variant_id:'19'}:snapshot)});
   return;
  }
  let rows:unknown[]=[];
  if(u.pathname.endsWith('/variants'))rows=[variant];
  if(u.pathname.endsWith('/evidence_links'))rows=bib;
  await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(rows)});
 });
 return {methods,get rpc(){return rpc;},get worklistCalls(){return worklistCalls;},get datasetCalls(){return datasetCalls;}};
}

test('14H165 verified researcher sees 5 real-source-bound categories and review mismatch',async({page})=>{
 const record=await setup(page);
 await page.goto('/#/variants/18');
 await expect(page.locator('#selected-title')).toHaveText('R117H');
 const root=page.getByTestId('nfq-research-engines');
 const toggle=root.getByTestId('nfq-research-engines-toggle');
 await expect(toggle).toHaveAttribute('aria-expanded','false');
 expect(record.rpc).toBe(0);
 await toggle.click();
 const rows=root.getByTestId('nfq-research-engines-therapies');
 await expect(rows.getByRole('listitem')).toHaveCount(5);
 await expect(root.getByTestId('nfq-research-engines-scope')).toContainText('R117H');
 await expect(root).toContainText('1 linked references');
 await expect(root).toContainText('0 independently reviewed study families');
 // Select the exact ETI row instead of treating a typed archival flag as a reviewed study.
 const etiRow=rows.locator('[data-therapy="ETI"]');
 await expect(etiRow).toContainText('Responsive · database');
 await expect(etiRow).toContainText('Recorded history only');
 await etiRow.getByRole('button').click();
 await expect(etiRow).toContainText('Historical response labels differ');
 await expect(etiRow).toContainText('Historical recorded categories exist');
 expect(record.rpc).toBe(1);
 expect(record.methods.some(m=>m.includes('/search_logs'))).toBe(false);
});

for(const persona of ['unassigned','public'] as const){
 test('14H165 '+persona+' account cannot retrieve protected research source snapshots',async({page})=>{
  const record=await setup(page,persona);
  await page.goto('/#/variants/18');
  await expect(page.locator('#selected-title')).toHaveText('R117H');
  const root=page.getByTestId('nfq-research-engines');
  const toggle=root.getByTestId('nfq-research-engines-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  await expect(root).toContainText('Active research membership required');
  await expect(root.getByTestId('nfq-research-engines-therapies')).toHaveCount(0);
  expect(record.rpc).toBe(0);
 });
}

test('14H165 mismatched source response fails closed, not as an empty verified study result',async({page})=>{
 const record=await setup(page,'verified',true);
 await page.goto('/#/variants/18');
 await expect(page.locator('#selected-title')).toHaveText('R117H');
 await page.getByTestId('nfq-research-engines-toggle').click();
 await expect(page.getByTestId('nfq-research-engines-content')).toContainText(
  'complete research-source snapshot could not be verified'
 );
 await expect(page.getByTestId('nfq-research-engines-therapies')).toHaveCount(0);
 expect(record.rpc).toBe(1);
});

test('14H166 verified double-review source enters actual five-therapy conflict assessment',async({page})=>{
 const claims=[{
  id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  seriesId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  revision:1,parentClaimId:null,variantId:'18',referenceId:71,therapy:'ETI',
  scope:'single-variant',genotypePair:null,method:'in-vitro-study',
  finding:'reported-no-response',studyFamilyId:'PMID-12345678',
  locator:'Results · Table 2',rationale:'The recorded in-vitro study endpoint is explicitly documented.',
  endpoint:{code:'sweat-chloride',statistic:'change-from-baseline',unit:'mmol/L',value:-22.4,
   model:'clinical',comparator:'baseline',timepoint:'Day 28'},
  status:'approved',submittedAt:'2026-09-01T10:00:00Z',submittedByMe:false,
  reviewCount:2,canReview:false,reviewedAt:'2026-09-03T10:00:00Z',
  studyStats:{analysisUnit:'not-reported',design:'not-reported',interventionN:null,comparatorN:null,
 uncertaintyType:'not-reported',uncertaintyValue:null,ciLower:null,ciUpper:null,
 uncertaintyTarget:'not-reported',sourceLocator:'not-reported'},
  studyIdentity:{registryType:'not-reported',registryId:null,
 publicationRole:'not-reported',populationModel:'not-reported',diseaseGroup:'not-reported',
 ageGroup:'not-reported',cohortLabel:null,populationDescription:null,sourceLocator:'not-reported'},
  reviewSeals:[
   'attestation:cccccccc-cccc-4ccc-8ccc-cccccccccccc',
   'attestation:dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  ],audit:[{action:'approved',at:'2026-09-03T10:00:00Z'}]
 }];
 const record=await setup(page,'verified',false,claims);
 await page.goto('/#/variants/18');
 await expect(page.locator('#selected-title')).toHaveText('R117H');
 await page.getByTestId('nfq-research-engines-toggle').click();
 const root=page.getByTestId('nfq-research-engines');
 await expect(root).toContainText('1 independently reviewed study families');
 await expect(root.getByTestId('nfq-claim-endpoint')).toContainText('Sweat chloride');
 await expect(root.locator('[data-therapy="ETI"]')).toContainText('Source disagreement');
 await expect(root.getByTestId('nfq-reviewed-claims')).toContainText('1 active approved');
 await root.locator('[data-therapy="ETI"]').getByRole('button').click();
 await expect(root).toContainText('sweat-chloride');
 await expect(root).toContainText('-22.4');
 await expect(root.locator('[data-therapy="ETI"]')).toContainText('Recorded legacy response category and independently reviewed reports differ');
 expect(record.rpc).toBe(1);
});

test('14H166 source submission UI requires exact bibliographic citation and rationale',async({page})=>{
 const record=await setup(page);
 await page.goto('/#/variants/18');
 await expect(page.locator('#selected-title')).toHaveText('R117H');
 await page.getByTestId('nfq-research-engines-toggle').click();
 const root=page.getByTestId('nfq-reviewed-claims');
 await expect(root).toContainText('No source claims have been submitted');
 await root.getByTestId('nfq-source-claim-new').click();
 const form=root.getByTestId('nfq-source-claim-form');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeDisabled();
 await form.getByTestId('nfq-source-claim-reference').selectOption('71');
 await form.getByPlaceholder('PMID-12345678 or trial accession').fill('PMID-12345678');
 await form.getByPlaceholder('Original paper · Table 2 · outcome').fill('Results · Table 2');
 await form.getByPlaceholder('State the measured endpoint, experimental conditions, and why this finding is applicable.')
  .fill('Experimental endpoint measured under the documented conditions; separate independent reviewers must verify the claim.');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeEnabled();
 await form.getByTestId('nfq-endpoint-intake').getByText('Experimental endpoint').click();
 await form.getByTestId('nfq-endpoint-code').selectOption('sweat-chloride');
 await form.getByTestId('nfq-endpoint-value').fill('-22.4');
 await form.getByTestId('nfq-endpoint-unit').selectOption('mmol/L');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeDisabled();
 await form.getByLabel('Reporting statistic').selectOption('change-from-baseline');
 await form.getByLabel('Biological or clinical model').selectOption('clinical');
 await form.getByLabel('Source comparator').selectOption('baseline');
 await form.getByTestId('nfq-endpoint-timepoint').fill('Day 28');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeEnabled();
 expect(record.methods.filter(x=>x.includes('/rpc/nfq_reviewed_source_claims')).length).toBe(1);
});

test('14H168 verified source acquisition worklist loads real records only after explicit opening',async({page})=>{
 const record=await setup(page);
 await page.goto('/#/evidence');
 const worklist=page.getByTestId('nfq-source-acquisition');
 await expect(worklist.getByTestId('nfq-acquisition-toggle')).toHaveAttribute('aria-expanded','false');
 expect(record.worklistCalls).toBe(0);
 await worklist.getByTestId('nfq-acquisition-toggle').click();
 await expect(worklist.getByTestId('nfq-acquisition-list').getByRole('listitem')).toHaveCount(1);
 await expect(worklist).toContainText('PubMed article 12345678');
 expect(record.worklistCalls).toBe(1);
 await worklist.getByTestId('nfq-acquisition-list').getByRole('button').first().click();
 await expect(worklist).toContainText('PMID missing from catalogue');
 await expect(worklist.getByTestId('nfq-acquisition-save')).toBeDisabled();
 await worklist.getByTestId('nfq-acquisition-state').selectOption('metadata-needs-check');
 await worklist.getByTestId('nfq-acquisition-note').fill(
  'The original PubMed reference URL contains an identifier missing from the local catalogue.'
 );
 await expect(worklist.getByTestId('nfq-acquisition-save')).toBeEnabled();
 await worklist.getByTestId('nfq-acquisition-save').click();
 await expect(worklist).toContainText('Metadata needs checking');
 expect(record.worklistCalls).toBeGreaterThanOrEqual(3);
});

for(const persona of ['unassigned','public'] as const){
 test('14H168 '+persona+' cannot request protected acquisition worklist',async({page})=>{
  const record=await setup(page,persona);
  await page.goto('/#/evidence');
  const worklist=page.getByTestId('nfq-source-acquisition');
  await worklist.getByTestId('nfq-acquisition-toggle').click();
  await expect(worklist).toContainText('Active research membership is required');
  expect(record.worklistCalls).toBe(0);
  await expect(worklist.getByTestId('nfq-acquisition-list')).toHaveCount(0);
 });
}

test('14H168 official PubMed metadata is inspected on demand without rewriting source records',async({page})=>{
 const record=await setup(page);
 let pubmedRequests=0;
 await page.route('https://eutils.ncbi.nlm.nih.gov/**',async route=>{
  pubmedRequests++;
  const url=new URL(route.request().url());
  expect(url.searchParams.get('id')).toBe('12345678');
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
   result:{uids:['12345678'],'12345678':{
    uid:'12345678',title:'Officially indexed publication title',
    pubtype:['Clinical Trial']
   }}
  })});
 });
 await page.goto('/#/evidence');
 const root=page.getByTestId('nfq-source-acquisition');
 await root.getByTestId('nfq-acquisition-toggle').click();
 await expect(root.getByTestId('nfq-acquisition-list').getByRole('listitem')).toHaveCount(1);
 expect(pubmedRequests).toBe(0);
 await root.getByTestId('nfq-acquisition-list').getByRole('button').first().click();
 await root.getByTestId('nfq-acquisition-pubmed').click();
 await expect(root.getByTestId('nfq-acquisition-pubmed-result')).toContainText('Officially indexed publication title');
 await expect(root).toContainText('Indexed title differs');
 expect(pubmedRequests).toBe(1);
 expect(record.worklistCalls).toBe(1);
});

test('14H169 approved-source dataset loads only after explicit researcher action and reports empty real state',async({page})=>{
 const record=await setup(page,'verified');
 await page.goto('/#/evidence');
 const root=page.getByTestId('nfq-approved-dataset');
 const toggle=root.getByTestId('nfq-dataset-toggle');
 await expect(toggle).toHaveAttribute('aria-expanded','false');
 expect(record.datasetCalls).toBe(0);
 await toggle.click();
 await expect(root.getByTestId('nfq-dataset-empty')).toContainText('No independently approved source observations yet');
 await expect(root.getByTestId('nfq-dataset-hash')).toHaveText('a'.repeat(64));
 await expect(root).toContainText('0 approved observations');
 await expect(root.getByTestId('nfq-dataset-export-json')).toBeEnabled();
 expect(record.datasetCalls).toBe(1);
});

for(const persona of ['unassigned','public'] as const){
 test('14H169 '+persona+' cannot request protected approved-source dataset',async({page})=>{
  const record=await setup(page,persona);
  await page.goto('/#/evidence');
  const root=page.getByTestId('nfq-approved-dataset');
  await root.getByTestId('nfq-dataset-toggle').click();
  await expect(root).toContainText('An active research membership is required');
  expect(record.datasetCalls).toBe(0);
  await expect(root.getByTestId('nfq-dataset-export-json')).toHaveCount(0);
 });
}

test('14H170 empty approved-data analysis protocol cannot invent a cohort or model accuracy',async({page})=>{
 const record=await setup(page,'verified');
 await page.goto('/#/evidence');
 const data=page.getByTestId('nfq-approved-dataset');
 await data.getByTestId('nfq-dataset-toggle').click();
 await expect(data.getByTestId('nfq-dataset-empty')).toBeVisible();
 const protocol=data.getByTestId('nfq-analysis-protocol');
 await expect(protocol.getByTestId('nfq-analysis-toggle')).toHaveAttribute('aria-expanded','false');
 await protocol.getByTestId('nfq-analysis-toggle').click();
 await expect(protocol.getByTestId('nfq-analysis-gate')).toContainText('No approved observations');
 await expect(protocol).toContainText('0 context-eligible values');
 await expect(protocol).toContainText('0 exact-context cohorts');
 await expect(protocol.getByTestId('nfq-analysis-export')).toBeEnabled();
 await protocol.getByTestId('nfq-analysis-therapy').selectOption('ETI');
 await protocol.getByTestId('nfq-analysis-endpoint').selectOption('sweat-chloride');
 await expect(protocol.getByTestId('nfq-analysis-gate')).toContainText('No approved observations');
 await expect(protocol.getByTestId('nfq-analysis-cohorts')).toHaveCount(0);
 expect(record.datasetCalls).toBe(1); // Filters are local; no new network access.
});

test('14H171 reviewed-source form enforces explicit sampling provenance, arm counts and SD',async({page})=>{
 const record=await setup(page);
 await page.goto('/#/variants/18');
 await expect(page.locator('#selected-title')).toHaveText('R117H');
 await page.getByTestId('nfq-research-engines-toggle').click();
 const root=page.getByTestId('nfq-reviewed-claims');
 await root.getByTestId('nfq-source-claim-new').click();
 const form=root.getByTestId('nfq-source-claim-form');
 await form.getByTestId('nfq-source-claim-reference').selectOption('71');
 await form.getByPlaceholder('PMID-12345678 or trial accession').fill('PMID-12345678');
 await form.getByPlaceholder('Original paper · Table 2 · outcome').fill('Results · Table 2');
 await form.getByPlaceholder('State the measured endpoint, experimental conditions, and why this finding is applicable.')
  .fill('The experimental endpoint and sample definition are verified in the primary source.');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeEnabled();
 await form.getByTestId('nfq-endpoint-intake').getByText('Experimental endpoint').click();
 await form.getByTestId('nfq-endpoint-code').selectOption('sweat-chloride');
 await form.getByTestId('nfq-endpoint-value').fill('-22.4');
 await form.getByTestId('nfq-endpoint-unit').selectOption('mmol/L');
 await form.getByLabel('Reporting statistic').selectOption('change-from-baseline');
 await form.getByLabel('Biological or clinical model').selectOption('clinical');
 await form.getByLabel('Source comparator').selectOption('baseline');
 await form.getByTestId('nfq-endpoint-timepoint').fill('Day 28');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeEnabled();
 await form.getByTestId('nfq-statistics-intake').getByText('Sampling & uncertainty').click();
 await form.getByTestId('nfq-stats-unit').selectOption('participants');
 await form.getByTestId('nfq-stats-design').selectOption('parallel');
 await form.getByTestId('nfq-stats-n').fill('42');
 await form.getByTestId('nfq-stats-comparator-n').fill('41');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeDisabled();
 await form.getByTestId('nfq-stats-locator').fill('Supplementary Table S2');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeEnabled();
 await form.getByTestId('nfq-stats-error-type').selectOption('sd');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeDisabled();
 await form.getByTestId('nfq-stats-error-target').selectOption('reported-outcome');
 await form.getByTestId('nfq-stats-error-value').fill('7.2');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeEnabled();
 await form.getByTestId('nfq-stats-n').fill('0');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeDisabled();
 await form.getByTestId('nfq-stats-n').fill('42');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeEnabled();
 expect(record.methods.filter(m=>m.includes('/rpc/nfq_reviewed_source_claims')).length).toBe(1);
});

test('14H172 evidence intake distinguishes source paper from registered underlying study without changing classifications',async({page})=>{
 const record=await setup(page);
 await page.goto('/#/variants/18');
 await expect(page.locator('#selected-title')).toHaveText('R117H');
 await page.getByTestId('nfq-research-engines-toggle').click();
 const root=page.getByTestId('nfq-reviewed-claims');
 await root.getByTestId('nfq-source-claim-new').click();
 const form=root.getByTestId('nfq-source-claim-form');
 await form.getByTestId('nfq-source-claim-reference').selectOption('71');
 await form.getByPlaceholder('PMID-12345678 or trial accession').fill('PMID-12345678');
 await form.getByPlaceholder('Original paper · Table 2 · outcome').fill('Methods · Clinical study');
 await form.getByPlaceholder('State the measured endpoint, experimental conditions, and why this finding is applicable.')
  .fill('The study identity and population metadata are traceable to the source publication.');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeEnabled();
 await form.getByTestId('nfq-study-identity-intake').getByText('Study identity & population').click();
 await form.getByTestId('nfq-identity-registry-type').selectOption('nct');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeDisabled();
 await form.getByTestId('nfq-identity-registry-id').fill('NCT123');
 await form.getByTestId('nfq-identity-locator').fill('Methods · Study registration');
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeDisabled();
 await form.getByTestId('nfq-identity-registry-id').fill('NCT12345678');
 await form.getByTestId('nfq-identity-publication-role').selectOption('secondary-analysis');
 await form.getByTestId('nfq-identity-population-model').selectOption('clinical-participants');
 await form.getByTestId('nfq-identity-cohort').fill('Reported trial subgroup');
 await form.getByTestId('nfq-identity-description').fill(
  'Aggregate study population reported in the original Methods section.'
 );
 await expect(form.getByTestId('nfq-source-claim-submit')).toBeEnabled();
 expect(record.methods.filter(m=>m.includes('/rpc/nfq_reviewed_source_claims')).length).toBe(1);
});

test('14H173 evidence research dataset loads source-pair adjudications only after authenticated expansion',async({page})=>{
 const record=await setup(page,'verified');
 await page.goto('/#/evidence');
 const root=page.getByTestId('nfq-approved-dataset');
 await expect(root.getByTestId('nfq-dataset-toggle')).toHaveAttribute('aria-expanded','false');
 expect(record.methods.some(x=>x.includes('/rpc/nfq_study_adjudications'))).toBe(false);
 await root.getByTestId('nfq-dataset-toggle').click();
 const adj=root.getByTestId('nfq-study-adjudication');
 await adj.getByTestId('nfq-adj-toggle').click();
 await expect(adj.getByTestId('nfq-adj-empty')).toContainText('No source-pair overlap candidates');
 await expect(root.getByTestId('nfq-dataset-empty')).toBeVisible();
 expect(record.methods.filter(x=>x.includes('/rpc/nfq_study_adjudications'))).toHaveLength(1);
 await root.getByTestId('nfq-dataset-toggle').click();
 await expect(adj).toHaveCount(0);
});

for(const persona of ['unassigned','public'] as const){
 test('14H173 '+persona+' may not retrieve private scientific pair adjudications',async({page})=>{
  const record=await setup(page,persona);
  await page.goto('/#/evidence');
  const dataset=page.getByTestId('nfq-approved-dataset');
  await dataset.getByTestId('nfq-dataset-toggle').click();
  await expect(dataset).toContainText('An active research membership is required');
  expect(record.methods.some(x=>x.includes('/rpc/nfq_study_adjudications'))).toBe(false);
 });
}

test('14H174 reviewed variant passport separates recorded therapy responses from approved clinical evidence',async({page})=>{
 const record=await setup(page);
 await page.route('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi**',async route=>{
  const u=new URL(route.request().url());
  expect(u.searchParams.get('db')).toBe('pubmed');
  expect(u.searchParams.get('id')).toBe('12345678');
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
   result:{uids:['12345678'],12345678:{
    uid:'12345678',title:'Documented research source',pubtype:['Journal Article']
   }}
  })});
 });
 await page.goto('/#/variants/18');
 await expect(page.locator('#selected-title')).toHaveText('R117H');
 const root=page.getByTestId('nfq-research-engines');
 await expect(root.getByTestId('nfq-variant-evidence-passport')).toHaveCount(0);
 await root.getByTestId('nfq-research-engines-toggle').click();
 const passport=root.getByTestId('nfq-variant-evidence-passport');
 await expect(passport.getByTestId('nfq-passport-toggle')).toHaveAttribute('aria-expanded','false');
 await passport.getByTestId('nfq-passport-toggle').click();
 const therapies=passport.getByTestId('nfq-passport-therapy-list');
 await expect(therapies.getByRole('listitem')).toHaveCount(5);
 await expect(therapies.locator('[data-therapy="ETI"]')).toContainText('Responsive · database');
 await expect(therapies.locator('[data-therapy="ETI"]')).toContainText('Recorded history only');
 await expect(passport).toContainText('ClinVar');
 await expect(passport).toContainText('No linked variation identifier');
 await expect(passport.getByTestId('nfq-passport-sources')).toContainText('Catalogued PMID matches publication URL');
 await passport.getByTestId('nfq-passport-pubmed-check').click();
 const indexed=passport.getByTestId('nfq-passport-pubmed-result');
 await expect(indexed).toContainText('Official PMID 12345678');
 await expect(indexed).toContainText('Catalogued title matches PubMed indexing');
 await expect(indexed).toContainText('does not validate a variant-specific response claim');
 expect(record.methods.filter(m=>m.includes('/rpc/nfq_reviewed_source_claims'))).toHaveLength(1);
});

test('14H174 unavailable external PubMed lookup cannot be presented as evidence of drug non-response',async({page})=>{
 await setup(page);
 await page.route('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi**',async route=>{
  await route.fulfill({status:503,contentType:'application/json',
   body:JSON.stringify({error:'External indexing unavailable'})});
 });
 await page.goto('/#/variants/18');
 const root=page.getByTestId('nfq-research-engines');
 await root.getByTestId('nfq-research-engines-toggle').click();
 const passport=root.getByTestId('nfq-variant-evidence-passport');
 await passport.getByTestId('nfq-passport-toggle').click();
 await passport.getByTestId('nfq-passport-pubmed-check').click();
 await expect(passport.getByTestId('nfq-passport-pubmed-result')).toContainText(
  'PubMed indexing unavailable'
 );
 await expect(passport.getByTestId('nfq-passport-pubmed-result')).toContainText(
  'No conclusion about study coverage'
 );
});

for(const persona of ['public','unassigned'] as const){
 test('14H174 '+persona+' role cannot access private source-claim verification passport',async({page})=>{
  const r=await setup(page,persona);
  await page.goto('/#/variants/18');
  const root=page.getByTestId('nfq-research-engines');
  await root.getByTestId('nfq-research-engines-toggle').click();
  await expect(root).toContainText('Active research membership required');
  await expect(root.getByTestId('nfq-variant-evidence-passport')).toHaveCount(0);
  expect(r.methods.some(x=>x.includes('/rpc/nfq_reviewed_source_claims'))).toBe(false);
 });
}

test('NFQ-010 stored study-design grade, NCBI preview and member recording',async({page})=>{
 await setup(page,'verified');
 const graded=bib.map(r=>({...r,study_design:'unclassified',evidence_grade:'ungraded',grade_basis:'none',grade_rule_version:'evidence-design-v1',pub_types:null,
  verification_status:'not_in_abstract',review_status:'pending',matched_name:null,indexed_title:'Documented research source',indexed_year:2024,indexed_journal:'Test Journal'}));
 let recordBody:unknown=null;
 await page.route(/\/rest\/v1\/(evidence_links|rpc\/nfq_evidence_record_pubtypes)/,async route=>{
  const u=new URL(route.request().url());
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  if(u.pathname.endsWith('/rpc/nfq_evidence_record_pubtypes')){
   recordBody=route.request().postDataJSON();
   await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(
    {id:71,design:'clinical_trial',grade:'moderate',basis:'pubmed_pubtype',rule_version:'evidence-design-v1'})});
   return;
  }
  expect(u.searchParams.get('select')).toContain('evidence_grade');
  await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(graded)});
 });
 await page.route('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi**',async route=>{
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
   result:{uids:['12345678'],12345678:{uid:'12345678',title:'Documented research source',pubtype:['Journal Article','Clinical Trial']}}})});
 });
 await page.goto('/#/evidence');
 const chip=page.getByTestId('evidence-grade-chip').first();
 await expect(chip).toHaveText('Design not established');
 await expect(chip).toHaveAttribute('data-grade','ungraded');
 await expect(page.getByTestId('evidence-review-chip').first()).toHaveText('Awaiting review');
 await page.locator('.evidence-row-disclosure').first().click();
 const panel=page.getByTestId('evidence-grade-panel');
 await expect(panel).toContainText('From no usable design information · evidence-design-v1');
 await expect(page.getByTestId('evidence-verification')).toContainText('Variant not named in PubMed title or abstract');
 await expect(page.getByTestId('evidence-verification')).toContainText('does not count as evidence until a reviewer accepts it');
 await page.getByRole('button',{name:'Check PubMed publication types'}).click();
 await expect(panel).toContainText('NCBI types indicate Clinical trial (non-randomised or early phase)');
 await expect(panel.locator('.nfq-evidence-grade-preview .nfq-evidence-grade')).toHaveText('Moderate');
 expect(recordBody).toBeNull();
 await panel.getByTestId('evidence-grade-record').click();
 await expect(panel).toContainText('Recorded. The stored grade now uses NCBI publication types.');
 await expect(panel.locator('.nfq-evidence-grade-line')).toContainText('From NCBI PubMed publication types');
 expect(recordBody).toEqual({p_link_id:71,p_pub_types:['Journal Article','Clinical Trial']});
});

test('Evidence review gate: reviewer sees PubMed verification facts and accepts a reference',async({page})=>{
 await setup(page,'verified');
 const queue=[
  {id:31,variant_id:14,legacy_name:'I507del',title:'PubMed article 39979195',indexed_title:'Response of rare CFTR variants in organoid monolayers',indexed_year:2025,
   indexed_journal:'Journal of cystic fibrosis',pmid:'39979195',url:'https://pubmed.ncbi.nlm.nih.gov/39979195/',type:'pubmed',added_by:'HelixBot',
   verification_status:'variant_in_abstract',matched_name:'I507del',study_design:'unclassified',evidence_grade:'ungraded',duplicate_of:null,variants_sharing_pmid:1,priority:1},
  {id:52,variant_id:618,legacy_name:'3143del9',title:'Liposomes for M. abscessus',indexed_title:'Liposomes for M. abscessus',indexed_year:2026,
   indexed_journal:'Front Immunol',pmid:'41685327',url:'https://pubmed.ncbi.nlm.nih.gov/41685327/',type:'pubmed',added_by:'HelixBot',
   verification_status:'not_in_abstract',matched_name:null,study_design:'unclassified',evidence_grade:'ungraded',duplicate_of:null,variants_sharing_pmid:4,priority:3}];
 let decision:unknown=null;
 await page.route(/\/rest\/v1\/rpc\/nfq_evidence_review_(worklist|decide)/,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  if(route.request().url().endsWith('decide')){decision=route.request().postDataJSON();
   await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({id:31,decision:'accepted'})});return;}
  await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(queue)});
 });
 await page.goto('/#/helios');
 const q=page.getByTestId('evidence-review-queue');
 await expect(q).toContainText('including those added by bots');
 await expect(q.getByRole('listitem')).toHaveCount(2);
 await expect(q.locator('[data-verification="not_in_abstract"]').first()).toContainText('This PMID is attached to 4 variants');
 await q.getByRole('button',{name:'Not named'}).click();
 await expect(q.getByRole('listitem')).toHaveCount(1);
 await q.getByRole('button',{name:'All pending'}).click();
 await q.getByRole('listitem').first().getByRole('button',{name:'Decide'}).click();
 await expect(q.locator('textarea')).toHaveValue('Paper names I507del in its title or abstract.');
 await q.getByTestId('evidence-review-accept').click();
 await expect(q).toContainText('Accepted: reference 31.');
 await expect(q.getByRole('listitem')).toHaveCount(1);
 expect(decision).toEqual({p_link_id:31,p_decision:'accepted',p_note:'Paper names I507del in its title or abstract.'});
});


test('Verify with official sources opens a live panel, ranks studies and stores nothing',async({page})=>{
 const record=await setup(page,'public');
 await routeNcbi(page);
 await page.goto('/#/variants/18');
 await expect(page.locator('#selected-title')).toHaveText('R117H');
 const trigger=page.getByTestId('verify-sources');
 await expect(trigger).toHaveAttribute('aria-expanded','false');
 await trigger.click();
 await expect(trigger).toHaveAttribute('aria-expanded','true');
 const panel=page.locator('#nfq-sc-panel');
 await expect(panel).toContainText('Nothing is stored');
 await expect(panel.getByTestId('sc-identity')).toContainText('VCV000007105');
 const clinical=panel.getByTestId('sc-clinical');
 await expect(clinical).toContainText('543 naming R117H');
 await expect(clinical.locator('li').first()).toContainText('Vanzacaftor');
 await expect(clinical.locator('li').first()).toContainText('Randomised controlled trial');
 await expect(panel.getByTestId('sc-functional').locator('li').first()).toContainText('Theratyping');
 await expect(panel.getByTestId('sc-cftr2').getByRole('link',{name:'Open in CFTR2'})).toHaveAttribute('href','https://cftr2.org/mutation/general/R117H/');
 const trials=panel.getByTestId('sc-trials');
 await expect(trials).toContainText('8 naming R117H');
 await expect(trials).not.toContainText(' open');
 await expect(trials.locator('li').first()).toContainText('GOAL-e2');
 await expect(trials.locator('li').first()).toContainText('Completed');
 await expect(trials.getByRole('link',{name:'See all in ClinicalTrials.gov'})).toHaveAttribute('href',/clinicaltrials\.gov\/search/);
 expect(record.methods.filter(m=>!m.startsWith('GET')&&!m.startsWith('OPTIONS'))).toEqual([]);
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('Official source changes: reviewer sees a CFTR2 removal against the catalogue and acknowledges it',async({page})=>{
 await setup(page,'verified');
 let ack:unknown=null;
 await page.route(/\/rest\/v1\/rpc\/nfq_source_(changes_worklist|change_acknowledge)/,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  if(route.request().url().endsWith('acknowledge')){ack=route.request().postDataJSON();
   await route.fulfill({status:200,headers:cors,contentType:'application/json',body:'{"id":12}'});return;}
  await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify([
   {id:12,source:'cftr2',source_key:'1342-1delG',variant_id:2582,legacy_name:'1342-1delG',catalogue_value:'CF-causing',
    change_kind:'removed',old_value:'CF-causing',new_value:null,from_snapshot:'2024-09-25',to_snapshot:'2026-01-30'}])});
 });
 await page.goto('/#/helios');
 const q=page.getByTestId('source-changes-queue');
 await expect(q).toContainText('CFTR2 removed from the list on 30 Jan 2026 (was CF-causing)');
 await expect(q).toContainText('Your catalogue: CF-causing');
 await q.getByRole('button',{name:'Acknowledge'}).click();
 await expect(q).toContainText('Acknowledged: 1342-1delG.');
 expect(ack).toEqual({p_id:12});
});

test('bot-drafted corrections: a curator adopts a draft as their own proposal; nothing is published',async({page})=>{
 await setup(page,'verified');
 const calls:{fn:string;body:unknown}[]=[];
 await page.route(/\/rest\/v1\/rpc\/nfq_curation_draft(s_list|_adopt|_dismiss)$/,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  const fn=new URL(route.request().url()).pathname.split('/').pop()!;calls.push({fn,body:route.request().postDataJSON()});
  const json=(v:unknown)=>route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(v)});
  if(fn==='nfq_curation_drafts_list')return json({counts:{cdna_partial:1,alias_additions:2},drafts:[{id:5,variantId:70,legacyName:'S549R',field:'cdna_name',category:'cdna_partial',
   currentValue:'c.1645A>C',proposedValue:'c.1645A>C|c.1647T>A|c.1647T>G',sourceReference:'CFTR2 release 30 Jan 2026',
   rationale:'CFTR2 (CFTR2 release 30 Jan 2026) lists 3 cDNA changes for S549R (c.1645A>C, c.1647T>A, c.1647T>G); the catalogue records only c.1645A>C.'}]});
  return json({draftId:5,proposalId:41});
 });
 await page.goto('/#/helios');
 const box=page.getByTestId('curation-drafts');
 await expect(box).toContainText('3 open');
 const d=box.getByTestId('curation-draft').first();
 await expect(d).toContainText('c.1645A>C|c.1647T>A|c.1647T>G');
 await d.getByTestId('curation-draft-adopt').click();
 await expect(box).toContainText('S549R: submitted as your proposal #41. Another reviewer must approve it.');
 expect(calls.map(c=>c.fn)).toEqual(['nfq_curation_drafts_list','nfq_curation_draft_adopt']);
 expect(calls[1]!.body).toEqual({p_id:5});
});

test('bot-drafted therapy text: an FDA Table 6 variant called "not CF-causing" gets a label-based draft',async({page})=>{
 await setup(page,'verified');
 await page.route(/\/rest\/v1\/rpc\/nfq_curation_drafts_list$/,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({counts:{therapy_text:251},drafts:[{id:9,variantId:440,legacyName:'L467F',
   field:'eti_recommendation',category:'therapy_text',currentValue:'Not applicable - variant not CF-causing',
   proposedValue:'Elexacaftor/Tezacaftor/Ivacaftor - on the FDA label (Table 6, in vitro data, rev. 03/2026); EU authorisation: CFTR class not recorded',
   sourceReference:'FDA Trikafta label Table 6, revision 03/2026',rationale:'Listed on the Trikafta label Table 6 as L467F (in vitro data, revision 03/2026). The current text says "not CF-causing", but CFTR2 records "No interpretation available".'}]})});
 });
 await page.goto('/#/helios');
 const box=page.getByTestId('curation-drafts');
 await expect(box.getByTestId('curation-drafts-tab-therapy_text')).toContainText('251');
 const d=box.getByTestId('curation-draft').first();
 await expect(d).toContainText('ETI recommendation');
 await expect(d).toContainText('on the FDA label (Table 6, in vitro data, rev. 03/2026)');
});

test('literature watch: a contributor adds a new paper as pending evidence; background mentions stay a count',async({page})=>{
 await setup(page,'verified');
 const calls:{fn:string;method:string;url:string;body:unknown}[]=[];
 await page.route(/\/rest\/v1\/rpc\/nfq_literature_(hits_list|watch_runs|hit_adopt|hit_dismiss)(\?|$)/,async route=>{
  const req=route.request();if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  const fn=new URL(req.url()).pathname.split('/').pop()!;calls.push({fn,method:req.method(),url:req.url(),body:req.method()==='POST'?req.postDataJSON():null});
  const json=(v:unknown)=>route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(v)});
  if(fn==='nfq_literature_watch_runs')return json([{id:2,from:'2026-09-01',to:'2026-11-30',status:'completed',papersFound:542,papersRead:534,hits:82,drafts:47,background:35,
   searchUrl:'https://pubmed.ncbi.nlm.nih.gov/?term=cystic+fibrosis'}]);
  if(fn==='nfq_literature_hits_list')return json({total:1,counts:{open:1,background:35},items:[{id:9,variantId:31,legacyName:'N1303K',proteinName:'p.Asn1303Lys',
   pmid:'41234567',url:'https://pubmed.ncbi.nlm.nih.gov/41234567/',matchedName:'N1303K',inTitle:true,status:'open',createdAt:'2026-11-30T16:10:00Z',
   title:'Elexacaftor/Tezacaftor/Ivacaftor in Cystic Fibrosis and N1303K Variant',journal:'Pediatric Pulmonology',year:2026,abstractExcerpt:'We report…',
   grade:{design:'observational',grade:'moderate',basis:'pubmed_pubtype'},decisionNote:null,linkId:null}]});
  return json({hitId:9,linkId:301});
 });
 await page.goto('/#/helios');
 const box=page.getByTestId('literature-watch');
 await expect(box).toContainText('1 to review');
 await expect(box.getByTestId('literature-watch-run')).toContainText('534 papers read, 82 variant mentions, 47 to review, 35 background');
 await expect(box.getByTestId('literature-tab-background')).toContainText('35');
 const h=box.getByTestId('literature-hit').first();
 await expect(h).toContainText('In title as N1303K');
 await expect(h).toContainText('Observational · Moderate');
 await h.getByTestId('literature-hit-adopt').click();
 await expect(box).toContainText('N1303K: PMID 41234567 added as pending reference #301. A reviewer accepts or rejects it');
 const reads=calls.filter(c=>c.fn!=='nfq_literature_hit_adopt');
 expect(reads.every(c=>c.method==='GET')).toBe(true);
 expect(calls.find(c=>c.fn==='nfq_literature_hit_adopt')!.body).toEqual({p_id:9});
});

test('watchlists: a member follows a variant and sees official-source changes on the overview',async({page})=>{
 await setup(page,'verified');
 let following=false;const posts:unknown[]=[];
 await page.route(/\/rest\/v1\/rpc\/nfq_follow(_status|_set|s_list|s_mark_seen)(\?|$)/,async route=>{
  const req=route.request();if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  const fn=new URL(req.url()).pathname.split('/').pop()!;
  const json=(v:unknown)=>route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(v)});
  if(fn==='nfq_follow_status')return json({following});
  if(fn==='nfq_follow_set'){const b=req.postDataJSON() as {p_follow:boolean};posts.push(b);following=b.p_follow;return json({following});}
  return json(following?[{variantId:18,legacyName:'R117H',proteinName:'p.Arg117His',status:'all_agree',newCount:1,lastSeenAt:'2026-11-30T10:00:00Z',
   pendingProposals:0,openDrafts:0,changes:[{source:'clinvar',kind:'review_changed',from:'criteria provided, single submitter',to:'reviewed by expert panel',toSnapshot:'2026-11-30',isNew:true}]}]:[]);
 });
 await page.goto('/#/variants/18');
 const btn=page.getByTestId('follow-variant');
 await expect(btn).toHaveText(/Follow/);
 await expect(btn).toHaveAttribute('aria-pressed','false');
 await btn.click();
 await expect(btn).toHaveAttribute('aria-pressed','true');
 expect(posts).toEqual([{p_variant_id:18,p_follow:true}]);
 await page.goto('/#/workspace');
 const card=page.getByTestId('following-card');
 await expect(card).toContainText('1 new');
 await expect(card.getByTestId('following-item')).toContainText('ClinVar changed review status: criteria provided, single submitter → reviewed by expert panel');
});

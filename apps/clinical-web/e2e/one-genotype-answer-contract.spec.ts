import {test,expect,type Page,type Route} from '@playwright/test';

// One genotype answer everywhere: the Genotype page, a saved case and the MDT report show the same
// answer, from the same component. The retired original rules are never asked.
const HOST='https://cftr-contract.invalid';
const UID='0dde93f1-cf9e-4143-8727-88e97ddd5f8d';
const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'*'};
const src={cftr2:{value:'CF-causing',tone:'causing',listed:true,release:'2026-01-30'},clinvar:{value:'Pathogenic',tone:'causing',stars:2,listed:true},status:'all_agree'};
const lab=(status:string,basis:string,product:string,minAge:number)=>({product,status,basis,flag:null,minAge,source:'https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio'});
function answer(eti:'eligible'|'not_eligible',rule='genotype-answer-v4'){
 return {rule,computedAt:'2026-12-04T17:00:00Z',phaseAssumed:'trans',
  alleles:[{id:724,legacyName:'W1282G',cftrClass:null,f508del:false,fdaTable6:null,sources:src},{id:19,legacyName:'G542X',cftrClass:'I',f508del:false,fdaTable6:null,sources:src}],
  regimens:[
   {id:'eti',name:'Elexacaftor / tezacaftor / ivacaftor',us:lab('eligible','W1282G is listed in label Table 6.','Trikafta',2),
    eu:lab(eti,eti==='eligible'?'Allele 1 is predicted not class I (missense change).':'Both alleles are class I in the catalogue (no CFTR protein produced).','Kaftrio + Kalydeco',2)},
   {id:'alyftrek',name:'Vanzacaftor / tezacaftor / deutivacaftor',us:lab('check','Check the label.','Alyftrek',6),
    eu:lab(eti,'Same rule as ETI.','Alyftrek',6)}],
  jurisdictionNote:'In Spain the EU (EMA) marketing authorisation applies. The FDA label is shown for comparison.',notice:'Label rules applied to the catalogue record; not a prescription.'};
}
const VARIANTS=[{id:724,legacy_name:'W1282G',protein_name:'p.Trp1282Gly',cdna_name:'c.3844T>G',alt_names:null,cftr_class:null,validation_count:0},
 {id:19,legacy_name:'G542X',protein_name:'p.Gly542Ter',cdna_name:'c.1624G>T',alt_names:null,cftr_class:'I',validation_count:0}];
const SAVED=answer('not_eligible');const TODAY=answer('eligible');

async function signedIn(page:Page,rpc:(name:string,route:Route)=>Promise<boolean>,asked:string[]){
 const user={id:UID,email:'admin@example.org',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
 await page.addInitScript(v=>{window.localStorage.setItem('sb-cftr-contract-auth-token',JSON.stringify(v));},
  {access_token:'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0IiwiZXhwIjoxODkzNDU2MDAwfQ.test',refresh_token:'r',token_type:'bearer',expires_in:3600,expires_at:1893456000,user});
 await page.route(HOST+'/**',async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  const path=new URL(route.request().url()).pathname;
  if(path.includes('/rpc/'))asked.push(path.split('/rpc/')[1]!);
  if(await rpc(path,route))return;
  let data:unknown=[];
  if(path.endsWith('/nfq_research_memberships'))data=[{user_id:UID,role:'administrator',revoked_at:null}];
  if(/\/(variants|nfq_public_variant_catalog)$/.test(path)){
   const id=new URL(route.request().url()).searchParams.get('id')?.replace(/^eq\./,'');
   data=VARIANTS.filter(v=>!id||String(v.id)===id);
  }
  if(path.endsWith('/auth/v1/user'))data=user;
  await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(data)});
 });
}
const json=(route:Route,body:unknown)=>route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(body)});

test('the Genotype page shows one answer and never asks the retired rules',async({page})=>{
 const asked:string[]=[];
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_genotype_answer')){await json(route,TODAY);return true;}
  if(path.endsWith('/rpc/nfq_genotype_case_list')){await json(route,[{id:7,caseCode:'MDT-7',note:null,savedAt:'2026-12-04T16:00:00Z',allele1Id:724,allele2Id:19,
   allele1Name:'W1282G',allele2Name:'G542X',ruleVersion:'genotype-answer-v4',retiredRule:false,eu:{eti:'not_eligible',alyftrek:'not_eligible'}},
   {id:2,caseCode:'MDT-0001',note:null,savedAt:'2026-11-29T11:18:23Z',allele1Id:18,allele2Id:20,allele1Name:'F508del',allele2Name:'G551D',ruleVersion:'original-ef2d371',retiredRule:true,eu:null}]);return true;}
  return false;
 },asked);
 await page.goto('/#/genotype?a=724&b=19');
 await expect(page.getByTestId('genotype-answer')).toHaveCount(1);
 await expect(page.getByTestId('genotype-answer').getByTestId('genotype-regimen-eti').getByRole('cell').nth(1)).toContainText('predicted not class I');
 await expect(page.getByTestId('genotype-interpretation')).toHaveCount(0);
 // Saved cases list the EU answer frozen with each case.
 await expect(page.getByTestId('case-eu-7')).toHaveText('EU ETI ✗ · Vanza/teza/deu ✗');
 await expect(page.getByTestId('case-eu-2')).toHaveText('saved under the retired original rules');
 expect(asked.filter(a=>a.includes('interpret'))).toEqual([]);
});

test('a saved case shows the answer it was saved with, and today\'s answer when the rules changed',async({page})=>{
 const asked:string[]=[];
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_genotype_case_get')){await json(route,{id:7,caseCode:'MDT-7',note:'Discussed at MDT',savedAt:'2026-12-04T16:00:00Z',author:'Test Admin',
   ruleVersion:'genotype-answer-v4',answer:SAVED,retired:null,current:TODAY,changed:true});return true;}
  return false;
 },asked);
 await page.goto('/#/genotype/report?case=7');
 await expect(page.getByTestId('mdt-report')).toContainText('MDT-7');
 await expect(page.getByTestId('mdt-rule')).toHaveText('genotype-answer-v4');
 await expect(page.getByTestId('mdt-changed')).toBeVisible();
 const [asSaved,today]=[page.getByTestId('genotype-answer').nth(0),page.getByTestId('genotype-answer').nth(1)];
 await expect(asSaved).toContainText('Answer as saved');
 await expect(asSaved.getByTestId('genotype-regimen-eti').getByRole('cell').nth(1)).toContainText('Both alleles are class I');
 await expect(today).toContainText('Answer under today\'s rules');
 await expect(today.getByTestId('genotype-regimen-eti').getByRole('cell').nth(1)).toContainText('predicted not class I');
 // The report PDF is the answer's own document, with the case and the saved answer.
 await asSaved.getByTestId('genotype-answer-pdf').click();
 const dialog=page.getByRole('dialog');
 await expect(dialog).toContainText('MDT case report');
 await expect(dialog).toContainText('Discussed at MDT');
 await expect(dialog).toContainText('differs from the one saved with this case');
 await expect(dialog).toContainText('Both alleles are class I');
 // The frozen answer is shown as saved: the page does not recompute it.
 expect(asked.filter(a=>a==='nfq_genotype_answer'||a.includes('interpret'))).toEqual([]);
});

test('a case saved under the retired original rules is labelled, with today\'s answer',async({page})=>{
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_genotype_case_get')){await json(route,{id:2,caseCode:'MDT-0001',note:null,savedAt:'2026-11-29T11:18:23Z',author:'Test Admin',
   ruleVersion:'original-ef2d371',answer:null,retired:{rule:'original-ef2d371',label:'✓ Trikafta candidate',eligible:['Trikafta (ETI)'],summary:'The original rules.'},
   current:TODAY,changed:true});return true;}
  return false;
 },[]);
 await page.goto('/#/genotype/report?case=2');
 await expect(page.getByTestId('mdt-retired')).toContainText('original-ef2d371');
 await expect(page.getByTestId('mdt-retired')).toContainText('✓ Trikafta candidate');
 await expect(page.getByTestId('genotype-answer')).toHaveCount(1);
 await expect(page.getByTestId('genotype-answer')).toContainText('Answer under today\'s rules');
});

const CASE7={id:7,caseCode:'MDT-7',note:'Discussed at MDT',savedAt:'2026-12-04T16:00:00Z',author:'Test Admin',
 ruleVersion:'genotype-answer-v4',answer:SAVED,retired:null,current:TODAY,changed:true};

test('the MDT report PDF downloads in the browser',async({page})=>{
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_genotype_case_get')){await json(route,CASE7);return true;}
  if(path.endsWith('/rpc/nfq_document_issue')){await route.fulfill({status:500,headers:cors,body:'{}'});return true;}
  return false;
 },[]);
 await page.goto('/#/genotype/report?case=7');
 await page.getByTestId('genotype-answer').nth(0).getByTestId('genotype-answer-pdf').click();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByTestId('doc-preview-pdf').click()]);
 expect(download.suggestedFilename()).toBe('neumuacFQ-case-MDT-7-W1282G-G542X.pdf');
 const head=(await (await import('node:fs/promises')).readFile(await download.path())).subarray(0,5).toString();
 expect(head).toBe('%PDF-');
});

test('a page older than the published version is told to reload, not given a generic failure',async({page})=>{
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_genotype_case_get')){await json(route,CASE7);return true;}
  return false;
 },[]);
 await page.goto('/#/genotype/report?case=7');
 await page.route(/\/(documents\/pdf\.ts|assets\/pdf-[^/]*\.js)(\?.*)?$/,route=>route.fulfill({status:404,body:''}));
 await page.getByTestId('genotype-answer').nth(0).getByTestId('genotype-answer-pdf').click();
 await page.getByTestId('doc-preview-pdf').click();
 await expect(page.getByRole('dialog')).toContainText('A newer version of NeumuacFQ is live. Reload the page, then download again.');
 await expect(page.getByTestId('doc-preview-reload')).toBeVisible();
});

test('the FHIR export of a saved case carries the answer it was saved with',async({page})=>{
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_genotype_case_get')){await json(route,CASE7);return true;}
  return false;
 },[]);
 await page.goto('/#/genotype/report?case=7');
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByTestId('genotype-answer').nth(0).getByTestId('genotype-answer-fhir').click()]);
 expect(download.suggestedFilename()).toBe('neumuacFQ-case-MDT-7-W1282G-G542X.fhir.json');
 const bundle=JSON.parse(await (await import('node:fs/promises')).readFile(await download.path(),'utf8'));
 expect(bundle.resourceType).toBe('Bundle');
 const report=bundle.entry[0].resource;
 expect(report.meta.profile).toEqual(['http://hl7.org/fhir/uv/genomics-reporting/StructureDefinition/genomic-report']);
 expect(report.identifier[0].value).toBe('MDT-7');
 const eti=bundle.entry.map((e:{resource:Record<string,any>})=>e.resource).find((r:Record<string,any>)=>
  r.component?.some((c:Record<string,any>)=>c.valueCodeableConcept?.text?.startsWith('Kaftrio')));
 expect(eti.component.find((c:Record<string,any>)=>c.code.coding[0].code==='therapeutic-implication').valueCodeableConcept.coding[0].code).toBe('not_eligible');
});

const PACK={generatedAt:'2026-12-04T18:17:27Z',identity:[{key:'name',label:'Device',value:'NeumuacFQ: CFTR genotype answer for modulator decisions'}],
 dataVersions:{rules:{genotypeAnswer:'genotype-answer-v4'}},
 conditions:[{code:'d',source:'MDR Art. 5(5)(d)',status:'met',requirement:'Information on request.',platformEvidence:'This pack.',institutionAction:null},
  {code:'es9',source:'RD 192/2023 art. 9',status:'institution',requirement:'Communicate to AEMPS before starting.',platformEvidence:'Documentation held.',institutionAction:'Send it.'}],
 releases:[{rule:'genotype-answer-v4',family:'genotypeAnswer',summary:'Complex alleles.',migration:'m',retiredAt:null,releasedAt:'2026-12-04T13:18:32Z'}],
 correctiveActions:[{id:12,kind:'rule',title:'Saved cases and the MDT report used the original rules',action:'One answer everywhere.',effect:null,source:null,foundOn:'2026-12-04',
  problem:'Two rule sets.',trigger:'internal_review',affected:{savedCases:1,issuedDocuments:0,validationCases:0},closedAt:'2026-12-04T16:49:52Z',variants:0,migration:'m',supersededRule:'original-ef2d371'}],
 helios:{approved:3},validation:{cases:[],total:0},benchmark:{total:295,passed:295,accuracy:100},qualityTakenAt:'2026-12-04T03:13:00Z',
 references:[{name:'SmPC checks before starting',checkedOn:'2026-12-04'}],
 marketScan:[{maker:'Saphetor SA',product:'VarSome Clinical',checkedOn:'2026-12-04',sourceUrl:'https://www.businesswire.com/news/home/20240724536462/en',whatItDoes:'Classifies variants.',regulatoryStatus:'CE-marked under IVDR',whyNotEquivalent:'No EU eligibility answer.'}],
 access:{members:{administrator:1},neumdeskLinked:1}};

test('the regulatory pack shows for an administrator and downloads as a PDF',async({page})=>{
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_regulatory_pack')){await json(route,PACK);return true;}
  if(path.endsWith('/rpc/nfq_document_issue')){await route.fulfill({status:500,headers:cors,body:'{}'});return true;}
  return false;
 },[]);
 await page.goto('/#/reports');
 const pack=page.getByTestId('regulatory-pack');
 await expect(pack).toContainText('Health-institution exemption · MDR Art. 5(5)');
 await expect(page.getByTestId('regulatory-pack-totals')).toContainText('1 met by the platform');
 await expect(page.getByTestId('rp-condition-es9')).toContainText('For the institution');
 await pack.getByText('Corrective actions (1)').click();
 await expect(page.getByTestId('rp-action-12').getByTestId('rp-affected')).toContainText('1 saved case recorded before the fix');
 await page.getByTestId('regulatory-pack-pdf').click();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByTestId('doc-preview-pdf').click()]);
 expect(download.suggestedFilename()).toBe('neumuacFQ-regulatory-pack-2026-12-04.pdf');
});

test('an age typed on the Genotype page gives a direct line per medicine, and is sent nowhere else',async({page})=>{
 const asked:string[]=[];
 const ages:string[]=[];const bodies:string[]=[];
 page.on('request',r=>{if(!r.url().includes('nfq_age_check')&&r.postData())bodies.push(r.postData()!);});
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_genotype_answer')){await json(route,TODAY);return true;}
  if(path.endsWith('/rpc/nfq_age_check')){ages.push(new URL(route.request().url()).search);
   await json(route,[{regimenId:'eti',euFromMonths:24,euAge:'below',snsAge:'below',snsFromMonths:24,snsToMonths:null,formulation:null},
    {regimenId:'alyftrek',euFromMonths:72,euAge:'below',snsAge:'below',snsFromMonths:72,snsToMonths:null,formulation:null}]);return true;}
  return false;
 },asked);
 await page.goto('/#/genotype?a=724&b=19');
 await page.getByTestId('genotype-age-years').fill('1');
 await page.getByTestId('genotype-age-months').fill('6');
 await expect(page.getByTestId('age-eti')).toHaveText('At 1 year 6 months: below the authorised age (from 2 years).');
 await expect(page.getByTestId('age-alyftrek')).toContainText('below the authorised age (from 6 years)');
 expect(ages.at(-1)).toBe('?p_age_months=18');
 await page.getByTestId('genotype-age').scrollIntoViewIfNeeded();
 await page.getByTestId('genotype-answer').screenshot({path:test.info().outputPath('age.png')});
 // The age reaches the age check only: no other request carries it.
 expect(bodies.filter(b=>/age|"18"|:18\b/i.test(b))).toEqual([]);
 expect(asked).not.toContain('nfq_genotype_case_save');
});

test('past MDT decisions are checked row by row before anything is recorded',async({page})=>{
 const calls:{dry:boolean;rows:number}[]=[];
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_validation_summary')){await json(route,{cases:[],total:0,perMedicine:[]});return true;}
  if(path.endsWith('/rpc/nfq_validation_import')){const b=JSON.parse(route.request().postData()??'{}');calls.push({dry:b.p_dry_run,rows:b.p_rows.length});
   await json(route,b.p_dry_run?{dryRun:true,recorded:0,refused:1,ready:1,rows:[
     {row:1,caseCode:'MDT-2024-001',status:'ready',message:null,allele1:'F508del',allele2:'G542X'},
     {row:2,caseCode:'MDT-2024-002',status:'refused',message:'Allele 1 "F580del" not found in the catalogue.',allele1:null,allele2:'F508del'}]}
    :{dryRun:false,recorded:1,refused:0,ready:0,rows:[{row:1,caseCode:'MDT-2024-001',status:'recorded',message:null,allele1:'F508del',allele2:'G542X'}]});return true;}
  return false;
 },[]);
 await page.goto('/#/reports');
 const imp=page.getByTestId('validation-import');
 await imp.locator('summary').click();
 await page.getByTestId('validation-import-file').setInputFiles({name:'mdt.csv',mimeType:'text/csv',
  buffer:Buffer.from('study_code,allele1,allele2,eti\nMDT-2024-001,F508del,G542X,eligible\nMDT-2024-002,F580del,F508del,eligible\n')});
 await expect(page.getByTestId('validation-import-summary')).toHaveText('1 ready · 1 refused');
 await expect(page.getByTestId('validation-import-rows')).toContainText('Allele 1 "F580del" not found in the catalogue.');
 expect(calls).toEqual([{dry:true,rows:2}]);
 await page.getByTestId('validation-import-record').click();
 await expect(page.getByTestId('validation-notice')).toHaveText('1 case recorded from mdt.csv.');
 expect(calls).toEqual([{dry:true,rows:2},{dry:false,rows:1}]);
});

test('each decision shows where it comes from, how old that information is, and when it was last checked',async({page})=>{
 const src=(o:Record<string,unknown>)=>({title:'t',kind:'regulatory',url:'https://www.ema.europa.eu/k',issuedOn:null,checkedOn:'2026-12-04',recheckDays:30,overdue:false,...o});
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_genotype_answer')){await json(route,TODAY);return true;}
  if(path.endsWith('/rpc/nfq_source_freshness')){await json(route,[
   src({key:'ema_kaftrio',issuer:'EMA',revision:'VR/0000333715',issuedOn:'2026-03-18',issuedYear:2026,issuedText:'revised 18 Mar 2026',regimenId:'eti',role:'eu'}),
   src({key:'fda_trikafta',issuer:'FDA',revision:'03/2026',issuedYear:2026,issuedText:'revised 03/2026',regimenId:'eti',role:'us',checkedOn:'2026-10-01',overdue:true}),
   src({key:'ema_alyftrek',issuer:'EMA',revision:'VR/0000332466',issuedYear:2026,issuedText:'revised 23 Jul 2026',regimenId:'alyftrek',role:'eu',pending:{value:'VR/0000400000',issuedOn:'2026-12-02'}})]);return true;}
  return false;
 },[]);
 await page.goto('/#/genotype?a=724&b=19');
 await expect(page.getByTestId('fresh-eu-eti')).toHaveText('EMA · revised 18 Mar 2026 (VR/0000333715) · checked 4 Dec 2026');
 await expect(page.getByTestId('fresh-us-eti')).toHaveText('FDA · revised 03/2026 · checked 1 Oct 2026 · recheck overdue');
 await expect(page.getByTestId('fresh-us-eti')).toHaveAttribute('data-overdue','true');
 await expect(page.getByTestId('fresh-eu-alyftrek')).toHaveText('EMA · revised 23 Jul 2026 (VR/0000332466) · checked 4 Dec 2026 · newer revision found (2 Dec 2026), under review');
 await expect(page.getByTestId('fresh-eu-ivacaftor')).toHaveCount(0);
});

const PASSPORT={schema:'nfq-change-passport-1',passportId:2,effectiveOn:'2026-12-04',significance:'answer',
 headline:'22 variants named in the EU Alyftrek product information are now within the EU label for ETI and Alyftrek',
 summary:'Table 4 of the EU Alyftrek product information (section 5.1) names variants as responsive.',
 before:'For these 22 variants the EU answer was "Cannot be decided" for 21.',after:'All 22 are now "Within the label" of the EU authorisation.',
 concerns:[{label:'Variants named in EU Alyftrek Table 4 (22)',variants:'711+3A->G, E831X'}],
 impact:[{regimenId:'eti',role:'eu',before:'Cannot be decided (21) · Outside the label (E831X)',after:'Within the label (22)'}],
 action:'Review decisions made before 4 December 2026 for people carrying one of these 22 variants.',ruleFrom:'genotype-answer-v4',ruleTo:'genotype-answer-v5',supersedes:null,
 sources:[{key:'ema_alyftrek',title:'Alyftrek product information (EU)',issuer:'EMA',url:'https://www.ema.europa.eu/en/medicines/human/EPAR/alyftrek',
  revision:'VR/0000332466',issuedOn:'2026-07-23',issuedYear:2026,issuedText:'revised 23 Jul 2026',checkedOn:'2026-12-04'}]};

test('a change passport needs a second reviewer, is approved with two clicks and shared as a PDF without case counts',async({page})=>{
 let decided:Record<string,unknown>|null=null;let alertClosed:Record<string,unknown>|null=null;
 const row=()=>({...PASSPORT,createdAt:'2026-12-04T21:00:00Z',correctiveActionId:14,affected:{savedCases:2,validationCases:0,issuedDocuments:0},
  ...(decided?{status:'approved',decidedAt:'2026-12-04T21:30:00Z',decidedBy:'Test Admin',decisionNote:null,documentCode:'ABCD-EFGH-JKLM'}
   :{status:'draft',decidedAt:null,decidedBy:null,decisionNote:null,documentCode:null,firstApproval:{by:'Dr Second',at:'2026-12-04T21:10:00Z',mine:false,note:null}})});
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_change_passports')){await json(route,{open:decided?0:1,passports:[row()]});return true;}
  if(path.endsWith('/rpc/nfq_source_alerts')){await json(route,{open:alertClosed?0:1,lastRun:{ranAt:'2026-12-04T21:07:35Z',confirmed:6,alerts:1,errors:[]},alerts:[{id:3,foundAt:'2026-12-04T21:07:35Z',sourceKey:'ema_kalydeco',sourceTitle:'Kalydeco product information (EU)',kind:'revised',title:'Kalydeco product information (EU) has a new revision',was:'WS2551',now:'PSUR/0000344411',issuedOn:'2026-12-02',url:'https://www.ema.europa.eu/en/medicines/human/EPAR/kalydeco',detail:'EMA lists a new procedure.',status:alertClosed?'closed':'open',closedAt:alertClosed?'2026-12-04T22:00:00Z':null,closeNote:alertClosed?'Section 4.2 unchanged.':null,closedBy:null,registryUpdated:!!alertClosed}]});return true;}
  if(path.endsWith('/rpc/nfq_source_alert_close')){alertClosed=JSON.parse(route.request().postData()??'{}');await json(route,{id:3,status:'closed',registryUpdated:true});return true;}
  if(path.endsWith('/rpc/nfq_reference_check')){await json(route,{genotypes:6513,runs:[{id:1,startedAt:'2026-12-04T20:31:00Z',finishedAt:'2026-12-04T20:43:00Z',reason:'baseline',total:6513,checked:6513,added:6513,changed:0,passportId:null,rule:'genotype-answer-v5'}]});return true;}
  if(path.endsWith('/rpc/nfq_reference_check_request')){await json(route,{run:2});return true;}
  if(path.endsWith('/rpc/nfq_change_passport_decide')){decided=JSON.parse(route.request().postData()??'{}');await json(route,{id:2,status:'approved',documentCode:'ABCD-EFGH-JKLM'});return true;}
  return false;
 },[]);
 await page.goto('/#/changes');
 await expect(page.getByTestId('cp-open')).toHaveText('1 awaiting review · 1 in total');
 await expect(page.getByTestId('cp-run-1')).toHaveText('4 Dec 2026 · Reference recorded: 6513 genotypes under genotype-answer-v5.');
 await expect(page.getByTestId('sa-change-3')).toHaveText('WS2551 → PSUR/0000344411, 2 Dec 2026');
 await expect(page.getByTestId('nav-changes-badge')).toHaveText('2');
 await page.getByTestId('sa-note-3').fill('Section 4.2 unchanged.');
 await page.getByTestId('sa-accept-3').click();
 expect(alertClosed).toBeNull();
 await page.getByTestId('sa-accept-3').click();
 await expect(page.getByTestId('sa-notice')).toHaveText('Alert 3 closed; the source now shows the new revision.');
 expect(alertClosed).toEqual({p_id:3,p_note:'Section 4.2 unchanged.',p_accept:true});
 await page.getByTestId('cp-run-check').click();
 await expect(page.getByTestId('cp-check-notice')).toContainText('Check 2 started.');
 await expect(page.getByTestId('cp-impact-2')).toContainText('Within the label (22)');
 await expect(page.getByTestId('cp-sources-2')).toContainText('EMA · revised 23 Jul 2026 (VR/0000332466) · checked 4 Dec 2026');
 await expect(page.getByTestId('cp-affected-2')).toContainText('2 saved cases recorded before the change');
 await expect(page.getByTestId('cp-first-2')).toContainText('Approved 1 of 2 by Dr Second');
 await expect(page.getByTestId('cp-approve-2')).toHaveText('Give the second approval');
 await page.getByTestId('cp-approve-2').click();
 expect(decided).toBeNull();
 await expect(page.getByTestId('cp-approve-2')).toHaveText('Confirm: second approval, freeze and share');
 await page.getByTestId('cp-approve-2').click();
 await expect(page.getByTestId('cp-notice')).toHaveText('Passport 2 approved by two reviewers. Verification code ABCD-EFGH-JKLM.');
 expect(decided).toEqual({p_id:2,p_decision:'approved',p_note:null});
 await page.getByTestId('cp-share-2').click();
 await expect(page.getByTestId('doc-preview-stamp')).toContainText('ABCD-EFGH-JKLM');
 const preview=page.locator('[data-testid="doc-preview"]');
 await expect(preview).toContainText('Within the label (22)');
 await expect(preview).not.toContainText('saved case');
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByTestId('doc-preview-pdf').click()]);
 expect(download.suggestedFilename()).toBe('neumuacFQ-change-passport-2-2026-12-04.pdf');
});

test('the verification code of a shared passport opens the frozen passport',async({page})=>{
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_document_verify')){await json(route,{code:'ABCD-EFGH-JKLM',kind:'Change passport',title:PASSPORT.headline,issuedAt:'2026-12-04T21:30:00Z',sha256:'a'.repeat(64),dataVersions:{at:'2026-12-04T21:30:00Z',rules:{genotypeAnswer:'genotype-answer-v5'}},content:PASSPORT});return true;}
  return false;
 },[]);
 await page.goto('/#/verify/ABCD-EFGH-JKLM');
 await page.getByTestId('verify-view').click();
 await expect(page.locator('[data-testid="doc-preview"]')).toContainText('What to do');
});

test('the answer lists registered trials that have posted results for these variants',async({page})=>{
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_genotype_answer')){await json(route,TODAY);return true;}
  if(path.endsWith('/rpc/nfq_trials_for')){await json(route,[{nctId:'NCT03506061',title:'Study of N1303K',status:'COMPLETED',resultsPosted:'2025-09-11',names:['N1303K']},{nctId:'NCT05668741',title:'Open study',status:'RECRUITING',resultsPosted:null,names:['G542X']}]);return true;}
  return false;
 },[]);
 await page.goto('/#/genotype?a=724&b=19');
 await expect(page.getByTestId('trials-reported')).toContainText('Results posted 11 Sep 2025: NCT03506061 Study of N1303K names N1303K');
 await expect(page.getByTestId('trials-reported').locator('li')).toHaveCount(1);
});

test('in Spanish, the decisions use the approved wording and say where a sentence has none yet',async({page})=>{
 await page.addInitScript(()=>{window.localStorage.setItem('nfq-locale-v1','es');});
 const es={...TODAY,regimens:[{...TODAY.regimens[0]!,eu:{...TODAY.regimens[0]!.eu,status:'eligible',basis:'Allele 2 (W1282G) is named in the Alyftrek EU product information (section 5.1, Table 4) as responsive: a CFTR protein is made, so it is not class I.'},
  us:{...TODAY.regimens[0]!.us,basis:'A sentence the rules do not produce.'}},TODAY.regimens[1]!]};
 await signedIn(page,async(path,route)=>{
  if(path.endsWith('/rpc/nfq_genotype_answer')){await json(route,es);return true;}
  return false;
 },[]);
 await page.goto('/#/genotype?a=724&b=19');
 await expect(page.getByTestId('status-eu-eti')).toHaveText('Dentro de las condiciones autorizadas');
 await expect(page.getByTestId('basis-eu-eti')).toHaveText('El alelo 2 (W1282G) figura en la ficha técnica de Alyftrek (UE, sección 5.1, tabla 4) como variante con respuesta: se produce proteína CFTR, por lo que no es de Clase I.');
 await expect(page.getByTestId('basis-us-eti')).toHaveText('A sentence the rules do not produce. (texto original en inglés)');
});

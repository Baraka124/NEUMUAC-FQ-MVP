import {test,expect,type Page,type Locator} from '@playwright/test';

/** LOCAL TEST-ONLY fixtures. Never bundled into clinical src or connected to
 * production. These records exercise the immutable scientific state contract.
 */
const variants:Record<string,Record<string,unknown>>={
 '1':{id:1,legacy_name:'E831X',cftr_class:'I',class_subtype:'exceptional',eti_prediction:'responsive',alyftrek_prediction:'unknown'},
 '19':{id:19,legacy_name:'G542X',cftr_class:'I',class_subtype:'exceptional',eti_prediction:'non_responsive',alyftrek_prediction:'unknown',therapy_responsive_drugs:{eti:true}},
 '35':{id:35,legacy_name:'3120+1G->A',cftr_class:'I',class_subtype:'true',eti_prediction:'non_responsive',alyftrek_prediction:'responsive',alyftrek_evidence_tier:'clinical_trial',therapy_responsive_drugs:{eti:false,alyftrek:true}}
};
async function expectFiveRows(panel:Locator):Promise<void>{
 try{await expect(panel.locator('.nfq-therapy-row')).toHaveCount(5,{timeout:10000});}
 catch(e){console.error('Contract dossier state:',(await panel.innerText()).slice(0,1500));throw e;}
}
const classFields={
 protein_name:null,cdna_name:null,alt_names:[],validation_count:0,
 eti_evidence_level:null,alyftrek_evidence_level:null,
 eti_evidence_tier:null,alyftrek_evidence_tier:null,
 eti_authority_source:null,alyftrek_authority_source:null,
 therapy_responsive:false,cftr2_eti_response:null,last_evidence_update:null,
 data_status:'research'
};
const eu=['Kaftrio (ETI)','Alyftrek (VTD)','Kalydeco (IVA)','Symkevi (TEZ/IVA)']
 .map((drug_name,i)=>({id:i+1,drug_name,eligible_rule:'Recorded EU rule',jurisdiction:'EU',regulator:'EMA',approval_date:null,is_active:true}));
async function setup(page:Page,opts:{failTherapy?:boolean;r117h?:boolean;mobileList?:boolean}={}):Promise<void>{
 page.on('requestfailed',r=>{if(r.url().includes('cftr-contract.invalid'))console.error('Contract API request failed:',r.url(),r.failure()?.errorText);});
 const methods:string[]=[];
 const catalog:Record<string,Record<string,unknown>>=opts.r117h?{
  ...variants,'117':{id:117,legacy_name:'R117H',cftr_class:'IV',class_subtype:null,
   eti_prediction:'unknown',alyftrek_prediction:'unknown'}
 }:opts.mobileList?{
  ...variants,
  '47':{id:47,legacy_name:'G551D',cftr_class:'III',class_subtype:null,eti_prediction:'unknown',alyftrek_prediction:'unknown'},
  '48':{id:48,legacy_name:'F508del',cftr_class:'II',class_subtype:null,eti_prediction:'unknown',alyftrek_prediction:'unknown'},
  '49':{id:49,legacy_name:'N1303K',cftr_class:'II',class_subtype:null,eti_prediction:'unknown',alyftrek_prediction:'unknown'}
 }:variants;
 return page.route('https://cftr-contract.invalid/rest/v1/**',async route=>{
  const request=route.request(),url=new URL(request.url()),table=url.pathname.split('/').pop();
  if(request.method()==='OPTIONS'){
   await route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'apikey,authorization,content-type,accept'}});return;
  }
  methods.push(request.method());
  if(request.method()!=='GET'){await route.fulfill({status:405,body:'No writes supported'});return;}
  const id=url.searchParams.get('id')?.replace(/^eq\./,'');
  if(table==='variants'&&opts.failTherapy&&
     (url.searchParams.get('select')||'').includes('alyftrek_evidence_level')){
   await route.fulfill({status:503,headers:{'access-control-allow-origin':'*'},body:'Service unavailable'});return;
  }
  let response:unknown[]=[];
  if(table==='variants'){
   const ids=id?[id]:Object.keys(catalog);
   response=ids.filter(x=>Boolean(catalog[x])).map(x=>({...classFields,...catalog[x]}));
  }else if(table==='drug_jurisdiction_rules')response=eu;
  // Other tables deliberately return an empty recorded source list.
  await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'apikey,authorization,content-type,accept'},body:JSON.stringify(response)});
 });
}

test('Class I exceptional record keeps its ETI and Alyftrek values in the five-row dossier',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/1');
 const panel=page.getByTestId('five-therapy-workspace');
 await expectFiveRows(panel);
 if(page.viewportSize()!.width > 760){
  await expect(panel.locator('.nfq-therapy-column-head')).toBeVisible();
 }else{
  await expect(panel.locator('.nfq-therapy-column-head')).toBeHidden();
 }
 await expect(panel.locator('.nfq-therapy-column-head')).toContainText('Recorded result / rule coverage');
 await expect(panel.locator('.nfq-therapy-context')).toContainText('exceptional');
 await expect(panel.locator('.nfq-therapy-row').nth(0).locator('.nfq-therapy-result')).toHaveText('Responsive');
 await expect(panel.locator('.nfq-therapy-row').nth(1).locator('.nfq-therapy-result')).toHaveText('Unknown');
 await expect(panel.locator('.nfq-therapy-row').nth(4).locator('.nfq-therapy-result')).toHaveText('No variant response');
 await panel.locator('.nfq-therapy-row').nth(4).getByRole('button',{name:'Assessment context'}).click();
 await expect(panel.locator('.nfq-therapy-row').nth(4).getByRole('link',{name:'Open genotype workspace'})).toHaveAttribute('href',/#\/genotype/);
 await panel.getByRole('button',{name:'Source evidence',exact:true}).first().click();
 await expect(panel.getByTestId('eti-recorded-category')).toHaveText('Responsive');
 await expect(panel.getByTestId('eti-recorded-category')).toHaveCount(1);
 await expect(panel.getByRole('region',{name:'ETI evidence details'})).toBeVisible();
 await expect(panel.locator('.nfq-therapy-detail')).toBeFocused();
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('Class I divergence opens an evidence workflow, not an auto-reclassification',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/35');
 const panel=page.getByTestId('five-therapy-workspace');
 await expectFiveRows(panel);
 await expect(panel.locator('.nfq-therapy-row').nth(0).locator('.nfq-therapy-result')).toHaveText('Non-responsive');
 await expect(panel.locator('.nfq-therapy-row').nth(1).locator('.nfq-therapy-result')).toHaveText('Responsive');
 await panel.getByRole('button',{name:'Review details'}).click();
 await expect(panel.getByRole('region',{name:'Response review details'})).toContainText('ETI and Vanza/teza/deu have different');
 await expect(panel.getByRole('link',{name:'Inspect evidence'})).toHaveAttribute('href',/#\/evidence\?variant=35/);
 await expect(panel.getByRole('button',{name:/approve|reclassify/i})).toHaveCount(0);
});

test('variant therapy errors offer genuine retry and never replace a failed value',async({page})=>{
 const outage={failTherapy:true};
 await setup(page,outage);
 await page.goto('/#/variants/1');
 const panel=page.getByTestId('five-therapy-workspace');
 await expect(panel.getByRole('alert')).toContainText('Could not load therapy responses.');
 await expect(panel.locator('.nfq-therapy-row')).toHaveCount(0);
 outage.failTherapy=false;
 await panel.getByRole('button',{name:'Retry'}).click();
 await expectFiveRows(panel);
 await expect(panel.locator('.nfq-therapy-row').first().locator('.nfq-therapy-result')).toHaveText('Responsive');
});

test('genotype selection reveals five rule outcomes and four EU references, keeping Orkambi gap',async({page})=>{
 await setup(page);
 await page.goto('/#/genotype?a=1&b=35');
 const navigate=page.getByTestId('pair-results-navigation');
 await expect(navigate).toBeVisible();
 await navigate.getByRole('button',{name:'View therapy comparison'}).click();
 await expect(page.getByRole('heading',{name:'Five-modulator research rules'})).toBeFocused();
 const pair=page.getByTestId('pair-five-regimen-research');
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
 await expect(navigate.getByTestId('pair-data-readiness')).toContainText('Five-regimen comparison ready');
 await expect(pair.locator('.pair-drugs-row').nth(1).locator('.pair-drugs-result')).toHaveText('Rule matched');
 await page.getByRole('button',{name:'Edit variants'}).click();
 await expect(page.getByRole('searchbox',{name:'Search variant 1'})).toBeFocused();
 const refs=page.getByRole('region',{name:'Drug references'});
 await refs.getByRole('button',{name:'Explore references'}).click();
 await expect(refs.locator('.drug-register-entry')).toHaveCount(5);
 await refs.locator('.drug-register-entry').last().getByRole('button',{name:'Details'}).click();
 await expect(refs).toContainText('No EU rule in this register');
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('genotype answer: EU and FDA labels side by side, trials for the rarer allele, nothing written',async({page})=>{
 await setup(page);
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'apikey,authorization,content-type,accept'};
 const asked:string[]=[];
 await page.route(/\/rest\/v1\/rpc\/nfq_genotype_answer\?/,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  asked.push(route.request().method()+' '+new URL(route.request().url()).search);
  const src={cftr2:{value:'CF-causing',tone:'causing',listed:true,release:'2026-01-30'},clinvar:{value:'Pathogenic',tone:'causing',stars:2,listed:true,accession:'VCV000007108'},status:'all_agree'};
  await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({rule:'genotype-answer-v1',computedAt:'2026-11-30T17:00:00Z',phaseAssumed:'trans',
   alleles:[{id:1,legacyName:'E831X',cftrClass:'I',f508del:false,fdaTable6:null,sources:src},{id:35,legacyName:'3120+1G->A',cftrClass:'I',f508del:false,fdaTable6:null,sources:src}],
   regimens:[
    {id:'eti',name:'Elexacaftor / tezacaftor / ivacaftor',us:{product:'Trikafta',status:'not_eligible',basis:'Neither allele is F508del or listed in label Table 6 (revision 03/2026).',flag:null,minAge:2,source:'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/x.pdf'},
     eu:{product:'Kaftrio + Kalydeco',status:'not_eligible',basis:'Both alleles are class I in the catalogue (no CFTR protein produced).',flag:null,minAge:2,source:'https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio'}},
    {id:'alyftrek',name:'Vanzacaftor / tezacaftor / deutivacaftor',us:{product:'Alyftrek',status:'check',basis:'No F508del. Check the label.',flag:null,minAge:6,source:'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/218730s003lbl.pdf'},
     eu:{product:'Alyftrek',status:'not_eligible',basis:'Both alleles are class I in the catalogue (no CFTR protein produced).',flag:null,minAge:6,source:'https://www.ema.europa.eu/en/medicines/human/EPAR/alyftrek'}}],
   jurisdictionNote:'In Spain the EU (EMA) marketing authorisation applies. The FDA label is shown for comparison.',notice:'Label rules applied to the catalogue record; not a prescription.'})});
 });
 await page.route('https://clinicaltrials.gov/api/v2/studies?**',route=>route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',
  body:JSON.stringify({totalCount:1,studies:[{protocolSection:{identificationModule:{nctId:'NCT05000001',briefTitle:'Readthrough in nonsense CFTR variants'},statusModule:{overallStatus:'RECRUITING'},designModule:{phases:['PHASE2']}}}]})}));
 await page.route(/\/rest\/v1\/rpc\/nfq_allele_evidence\?/,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  asked.push(route.request().method()+' '+new URL(route.request().url()).search);
  const id=Number(new URL(route.request().url()).searchParams.get('p_variant'));
  await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(id===1
   ?{allele:{id:1,legacyName:'E831X'},euLabels:{alyftrekTable4:[{name:'E831X',clinical:false,nonCanonicalSplice:true}]},usLabels:{},classI:{listed:false},laboratory:{bihler2026:null}}
   :{allele:{id:35,legacyName:'3120+1G->A'},euLabels:{alyftrekTable4:null},usLabels:{},classI:{listed:true,group:'T',meaning:'True class I (no CFTR protein)'},laboratory:{bihler2026:null}})});
 });
 await page.route(/\/rest\/v1\/rpc\/nfq_es_financing/,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  asked.push(route.request().method()+' sns');
  await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify([
   {regimenId:'eti',product:'Kaftrio + Kalydeco',scope:'At least one non-Class I CFTR mutation.',ages:'from 2 years',outside:null,conditions:'Hospital dispensing.',decision:'CIPM session 269, 28 Apr 2026.',sourceLabel:'Acuerdos CIPM 269',sourceUrl:'https://vsf-iwsold-pro-portal.sanidad.gob.es/a.pdf',checkedOn:'2026-12-04'}])});
 });
 await page.goto('/#/genotype?a=1&b=35');
 const box=page.getByTestId('genotype-answer');
 await expect(box.getByRole('heading',{level:2})).toHaveText('E831X / 3120+1G->A');
 await expect(box).toContainText('In Spain the EU (EMA) marketing authorisation applies.');
 const eti=box.getByTestId('genotype-regimen-eti');
 await expect(eti.getByRole('cell').nth(1)).toContainText('Outside the label');
 await expect(eti.getByRole('cell').nth(1)).toContainText('Both alleles are class I');
 await expect(box.getByTestId('genotype-regimen-alyftrek').getByRole('cell').nth(2)).toContainText('Check the label');
 // Spain (SNS) financing sits under the EU decision and follows it.
 await expect(eti.getByTestId('sns-eti')).toContainText('Not financed for this genotype');
 await expect(eti.getByTestId('sns-eti').getByRole('link',{name:'Acuerdos CIPM 269'})).toHaveAttribute('href','https://vsf-iwsold-pro-portal.sanidad.gob.es/a.pdf');
 await expect(box.getByTestId('sns-alyftrek')).toHaveCount(0);
 await expect(box).toContainText('NCT05000001');
 // Evidence passport: each allele carries the further official sources, and the PDF says the same.
 await expect(box.getByTestId('genotype-allele-1').getByTestId('passport-eu')).toHaveText('Alyftrek Table 4 · extrapolated (splice)');
 await expect(box.getByTestId('genotype-allele-2').getByTestId('passport-class-i')).toHaveText('True class I (no CFTR protein)');
 await expect(box.getByTestId('genotype-allele-2').getByTestId('passport-lab')).toHaveText('Not tested in the study');
 await expect(box.getByTestId('passport-sources')).toContainText('Bihler H et al.');
 await box.getByTestId('genotype-answer-pdf').click();
 await expect(page.getByRole('dialog')).toContainText('E831X / 3120+1G->A');
 await expect(page.getByRole('dialog')).toContainText('Evidence passport');
 await expect(page.getByRole('dialog')).toContainText('Spain · SNS:');
 expect(asked.sort()).toEqual(['GET ?p_allele1=1&p_allele2=35','GET ?p_variant=1','GET ?p_variant=35','GET sns']);
});

test('pair status remains failed until the actual therapy evidence retry succeeds',async({page})=>{
 const outage={failTherapy:true};
 await setup(page,outage);
 await page.goto('/#/genotype?a=1&b=35');
 const navigation=page.getByTestId('pair-results-navigation');
 await expect(navigation).toBeVisible();
 await expect(navigation.getByTestId('pair-data-readiness')).toContainText('Therapy comparison failed');
 const pair=page.getByTestId('pair-five-regimen-research');
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(0);
 outage.failTherapy=false;
 await pair.getByRole('button',{name:'Retry'}).click();
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
 await expect(navigation.getByTestId('pair-data-readiness')).toContainText('Five-regimen comparison ready');
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('Alyftrek owns its source inspection even for Class I variant with no linked Alyftrek paper',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/35');
 const workspace=page.getByTestId('five-therapy-workspace');
 await expectFiveRows(workspace);
 await expect(workspace.locator('.nfq-therapy-row').nth(0).locator('.nfq-therapy-result')).toHaveText('Non-responsive');
 await expect(workspace.locator('.nfq-therapy-row').nth(1).locator('.nfq-therapy-result')).toHaveText('Responsive');
 await workspace.locator('.nfq-therapy-row').nth(1).getByRole('button',{name:'Source evidence',exact:true}).click();
 const sources=workspace.getByRole('region',{name:'Vanza/teza/deu source evidence'});
 await expect(sources).toBeVisible();
 await expect(sources).toContainText('No linked Vanza/teza/deu response findings in this register.');
 await expect(workspace.locator('.nfq-therapy-row').nth(0).locator('.nfq-therapy-detail')).toHaveCount(0);
 await expect(workspace.locator('.nfq-therapy-row').nth(1).locator('.nfq-therapy-detail')).toBeFocused();
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('G542X keeps ETI non-responsive while its historical boolean discrepancy remains inspectable',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/19');
 const workspace=page.getByTestId('five-therapy-workspace');
 await expectFiveRows(workspace);
 await expect(workspace.locator('.nfq-therapy-row').first().locator('.nfq-therapy-result')).toHaveText('Non-responsive');
 await workspace.locator('.nfq-therapy-row').first().getByRole('button',{name:'Source evidence',exact:true}).click();
 await expect(workspace.getByTestId('therapy-historical-flag-disagreement')).toContainText('historical flag differs');
 await expect(workspace.locator('.nfq-therapy-row').first()).toContainText('Historical drug flag: Yes');
 await expect(workspace.getByTestId('eti-recorded-category')).toHaveText('Non-responsive');
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});
test('Alyftrek Class I response retains its independent true historical flag without ETI reclassification',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/35');
 const workspace=page.getByTestId('five-therapy-workspace');
 await expectFiveRows(workspace);
 await workspace.locator('.nfq-therapy-row').nth(1).getByRole('button',{name:'Source evidence',exact:true}).click();
 await expect(workspace.locator('.nfq-therapy-row').nth(1)).toContainText('Historical drug flag: Yes');
 await expect(workspace.getByTestId('therapy-historical-flag-disagreement')).toHaveCount(0);
 await expect(workspace.locator('.nfq-therapy-row').first().locator('.nfq-therapy-result')).toHaveText('Non-responsive');
});

test('compact phone keeps scientific therapy findings navigable without horizontal overflow',async({page})=>{
 await page.setViewportSize({width:320,height:690});
 await setup(page);
 await page.goto('/#/variants/35');
 const workspace=page.getByTestId('five-therapy-workspace');
 await expectFiveRows(workspace);
 await expect(workspace.getByRole('navigation',{name:'Therapy research navigation'})).toBeVisible();
 await workspace.getByRole('link',{name:/Genotype rules/}).click();
 await expect(workspace.locator('.nfq-therapy-row').nth(2).getByRole('button',{name:'Assessment context'})).toBeFocused();
 await workspace.locator('.nfq-therapy-row').nth(2).getByRole('button',{name:'Assessment context'}).click();
 await expect(workspace.locator('.nfq-therapy-row').nth(2).getByRole('region',{name:/Ivacaftor research details/})).toBeVisible();
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 await expect(workspace.locator('.nfq-therapy-row').first().locator('.nfq-therapy-result')).toHaveText('Non-responsive');
 await expect(workspace.locator('.nfq-therapy-row').nth(1).locator('.nfq-therapy-result')).toHaveText('Responsive');
});


test('Dossier section navigation preserves the selected variant route and focuses its target',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/1');
 const panel=page.getByTestId('five-therapy-workspace');
 await expectFiveRows(panel);
 const dossier=page.getByRole('navigation',{name:'Selected variant sections'});
 await dossier.getByRole('link',{name:'Therapies'}).click();
 await expect(page).toHaveURL(/#\/variants\/1(?:\?|$)/);
 await expect(page.locator('#nfq-variant-therapy')).toBeFocused();
 await dossier.getByRole('link',{name:'Identity'}).click();
 await expect(page).toHaveURL(/#\/variants\/1(?:\?|$)/);
 await expect(page.locator('#nfq-variant-identity')).toBeFocused();
});


test('Dossier hierarchy presents identity, modulator evidence and expanded provenance in order',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/1');
 const panel=page.getByTestId('five-therapy-workspace');
 await expectFiveRows(panel);
 await expect(page.locator('#nfq-variant-identity #selected-title')).toBeVisible();
 await expect(panel.getByRole('heading',{name:'Modulator research'})).toBeVisible();
 await expect(page.locator('#nfq-variant-science .nfq-details-trigger')).toContainText('Evidence & provenance');
 await expect(page.locator('.nfq-dossier-overline,.nfq-dossier-identity-heading,.nfq-dossier-science-intro')).toHaveCount(0);
 const navigation=page.getByRole('navigation',{name:'Selected variant sections'});
 await navigation.getByRole('link',{name:'Scientific detail'}).click();
 await expect(page.locator('#nfq-variant-science')).toBeFocused();
 await expect(page.locator('#nfq-secondary-science')).toBeVisible();
 await expect(page).toHaveURL(/#\/variants\/1(?:\?|$)/);
});


test('Therapy coverage groups present two recorded responses and three genotype rules without inferred values',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/35');
 const panel=page.getByTestId('five-therapy-workspace');
 await expectFiveRows(panel);
 const recorded=panel.getByRole('region',{name:'Recorded variant responses'});
 const rules=panel.getByRole('region',{name:'Genotype research rules'});
 await expect(recorded.locator('.nfq-therapy-row')).toHaveCount(2);
 await expect(rules.locator('.nfq-therapy-row')).toHaveCount(3);
 await expect(recorded.locator('.nfq-therapy-row').nth(0).locator('.nfq-therapy-result')).toHaveText('Non-responsive');
 await expect(recorded.locator('.nfq-therapy-row').nth(1).locator('.nfq-therapy-result')).toHaveText('Responsive');
 for(const row of await rules.locator('.nfq-therapy-row').all()){
  await expect(row.locator('.nfq-therapy-result')).toHaveText('No variant response');
 }
 await panel.getByRole('navigation',{name:'Therapy research navigation'}).getByRole('link',{name:/Genotype rules/}).click();
 await expect(rules.getByRole('button',{name:'Assessment context'}).first()).toBeFocused();
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});


test('Evidence register separates source identity, recorded values and link consistency without inventing scientific verification',async({page})=>{
 await setup(page);
 const fixture={
  id:901,variant_id:35,title:'Fixture CFTR publication with recorded metadata',
  url:'https://doi.org/10.1000/fixture-901',source:'Fixture catalog',type:'Journal article',
  category:'CFTR research',journal:'Fixture Research Journal',year:2024,pmid:null,
  doi:'10.1000/different-identifier',quality_score:2,source_weight:0.3,citation_count:4
 };
 await page.route('https://cftr-contract.invalid/rest/v1/evidence_links*',async route=>{
  await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify([fixture])});
 });
 await page.goto('/#/evidence?variant=35');
 await expect(page.getByRole('heading',{name:'Evidence & provenance'})).toBeVisible();
 await page.locator('.nfq-evidence-heading-actions summary').click();
 await expect(page.getByRole('note',{name:'Research evidence register'})).toContainText('not independent scientific verification');
 await page.keyboard.press('Escape');
 const register=page.getByRole('region',{name:'Recorded citations'});
 const record=register.locator('.evidence-row');
 await expect(record).toHaveCount(1);
 await expect(record.getByRole('heading',{name:fixture.title})).toBeVisible();
 await expect(record.getByRole('region',{name:'Recorded citation metadata'})).toHaveCount(0);
 await record.getByRole('button',{name:fixture.title}).click();
 await expect(record.getByRole('region',{name:'Recorded citation metadata'})).toContainText('Fixture Research Journal');
 await expect(record.getByRole('region',{name:'Recorded research metadata'})).toContainText('Recorded quality score');
 await expect(record.locator('[data-link-consistency="mismatch"]')).toContainText('Recorded DOI differs from linked DOI');
 await expect(page.locator('.nfq-evidence-deck,.nfq-evidence-overline,.nfq-evidence-ref-index')).toHaveCount(0);
 const metadata=record.getByRole('region',{name:'Recorded research metadata'});
 await expect(metadata.getByRole('note',{name:'Recorded research values'})).toHaveCount(0);
 await metadata.locator(':scope > .nfq-evidence-section-heading summary').click();
 await expect(metadata.getByRole('note',{name:'Recorded research values'})).toContainText('not an independent appraisal');
 await page.keyboard.press('Escape');
 await expect(metadata.getByRole('note',{name:'Recorded research values'})).toHaveCount(0);
 const identifier=record.locator('[data-link-consistency="mismatch"]');
 await identifier.locator('summary').click();
 await expect(identifier.getByRole('note',{name:'Identifier and source-link check'})).toContainText('Agreement does not validate');
 await page.keyboard.press('Escape');
 const publication=record.getByRole('region',{name:'Publication indexing'});
 await publication.locator('summary').click();
 await expect(publication.getByRole('note',{name:'Scope of NCBI indexing'})).toContainText('Indexing terms');
 await page.keyboard.press('Escape');
 const visualLines=await record.evaluate(element=>{
  const fact=element.querySelector<HTMLElement>('.nfq-evidence-facts>div')!;
  const links=element.querySelector<HTMLElement>('.nfq-evidence-source-actions')!;
  return {factBorder:getComputedStyle(fact).borderBottomWidth,linkBorder:getComputedStyle(links).borderTopWidth};
 });
 expect(visualLines.factBorder).toBe('0px');
 expect(visualLines.linkBorder).toBe('0px');
 await expect(record.getByRole('link',{name:/Open original source/})).toHaveAttribute('href',fixture.url);
 await expect(record.getByRole('link',{name:/Open variant record #35/})).toHaveAttribute('href',/#\/variants\/35/);
 await expect(record.getByRole('region',{name:'Publication indexing'})).toContainText('No supported recorded PMID');
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 await record.getByRole('button',{name:fixture.title}).click();
 await expect(record.getByRole('region',{name:'Recorded citation metadata'})).toHaveCount(0);
});


test('Variant evidence round trip restores the exact record, search terms and class filters',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/35?q=3120&class=I&sort=name-desc');
 const panel=page.getByTestId('five-therapy-workspace');
 await expectFiveRows(panel);
 await panel.locator('.nfq-therapy-row').first().getByRole('button',{name:'Source evidence'}).click();
 await panel.getByRole('link',{name:'Evidence & curation'}).first().click();
 await expect(page.getByTestId('evidence-context-return')).toContainText('Return to variant dossier');
 await expect(page).toHaveURL(/#\/evidence\?/);
 await page.getByTestId('evidence-context-return').click();
 await expect(page).toHaveURL(/#\/variants\/35\?/);
 await expect(page.getByRole('searchbox',{name:'Variant name, HGVS or recorded alias'})).toHaveValue('3120');
 const routeQuery=await page.evaluate(()=>Object.fromEntries(new URLSearchParams(location.hash.split('?')[1])));
 expect(routeQuery.class).toBe('I');
 expect(routeQuery.sort).toBe('name-desc');
 await expect(page.getByTestId('five-therapy-workspace')).toBeVisible();
 await page.getByTestId('variant-context-return').click();
 await expect(page).toHaveURL(/#\/variants\?/);
 await expect(page.getByRole('searchbox',{name:'Variant name, HGVS or recorded alias'})).toHaveValue('3120');
 const worklistQuery=await page.evaluate(()=>Object.fromEntries(new URLSearchParams(location.hash.split('?')[1])));
 expect(worklistQuery.class).toBe('I');
 expect(worklistQuery.sort).toBe('name-desc');
});

test('Variant, comparison and evidence preserve a bounded navigation trail through both return hops',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/35?q=3120&class=I');
 const panel=page.getByTestId('five-therapy-workspace');
 await expectFiveRows(panel);
 await panel.locator('.nfq-therapy-row').nth(2).getByRole('button',{name:'Assessment context'}).click();
 await panel.getByRole('link',{name:'Open genotype workspace'}).click();
 await expect(page).toHaveURL(/#\/genotype\?/);
 await expect(page.getByTestId('comparison-context-return')).toContainText('Return to variant dossier');
 await expect(page.locator('#genotype-search-0')).toHaveValue(/3120/);
 await page.getByRole('region',{name:'Variant 1'}).getByRole('link',{name:/Browse recorded evidence/}).click();
 await expect(page.getByTestId('evidence-context-return')).toContainText('Return to variant comparison');
 await page.getByTestId('evidence-context-return').click();
 await expect(page).toHaveURL(/#\/genotype\?/);
 await expect(page.locator('#genotype-search-0')).toHaveValue(/3120/);
 await page.getByTestId('comparison-context-return').click();
 await expect(page).toHaveURL(/#\/variants\/35\?/);
 await expect(page.getByRole('searchbox',{name:'Variant name, HGVS or recorded alias'})).toHaveValue('3120');
});

test('Comparison edits retain only validated variant origin; untrusted return URLs never render',async({page})=>{
 await setup(page);
 const origin='/variants/35?q=3120&class=I';
 await page.goto('/#/genotype?a=35&b=19&from='+encodeURIComponent(origin));
 await expect(page.getByTestId('comparison-context-return')).toBeVisible();
 await expect(page.getByRole('region',{name:'Variant 2'}).getByRole('button',{name:'Clear'})).toBeVisible();
 await page.getByRole('region',{name:'Variant 2'}).getByRole('button',{name:'Clear'}).click();
 const from=await page.evaluate(()=>new URLSearchParams(location.hash.slice(location.hash.indexOf('?')+1)).get('from'));
 expect(from).toBe(origin);
 await page.goto('/#/genotype?a=35&from='+encodeURIComponent('//untrusted.example/path'));
 await expect(page.getByTestId('comparison-context-return')).toHaveCount(0);
 await page.goto('/#/evidence?variant=35&from='+encodeURIComponent('https://untrusted.example'));
 await expect(page.getByTestId('evidence-context-return')).toHaveCount(0);
});


async function openGlobalWorkspace(page:Page,name:string):Promise<void>{
 if(page.viewportSize()!.width<=760){
  await page.getByRole('button',{name:'Workspaces',exact:true}).click();
  await page.getByRole('navigation',{name:'Mobile workspaces'}).getByRole('link',{name,exact:true}).click();
 }else{
  await page.getByRole('navigation',{name:'Workspaces',exact:true}).getByRole('link',{name,exact:true}).click();
 }
}

test('Main navigation stays connected to the active CFTR variant through evidence, comparison and coverage',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/35?q=3120&class=I');
 await expectFiveRows(page.getByTestId('five-therapy-workspace'));
 await openGlobalWorkspace(page,'Evidence & Curation');
 await expect(page).toHaveURL(/#\/evidence\?variant=35/);
 await expect(page.getByTestId('evidence-context-return')).toContainText('Return to variant dossier');
 await page.getByTestId('evidence-context-return').click();
 await expect(page.getByRole('searchbox',{name:'Variant name, HGVS or recorded alias'})).toHaveValue('3120');
 await openGlobalWorkspace(page,'Genotype');
 await expect(page).toHaveURL(/#\/genotype\?a=35/);
 await expect(page.locator('#genotype-search-0')).toHaveValue(/3120/);
 await openGlobalWorkspace(page,'Evidence & Curation');
 await expect(page.getByTestId('evidence-context-return')).toContainText('Return to variant comparison');
 await page.getByTestId('evidence-context-return').click();
 await expect(page.locator('#genotype-search-0')).toHaveValue(/3120/);
 await page.getByTestId('comparison-context-return').click();
 await expect(page.getByRole('searchbox',{name:'Variant name, HGVS or recorded alias'})).toHaveValue('3120');
 await openGlobalWorkspace(page,'Research coverage');
 await expect(page.getByTestId('coverage-context-return')).toContainText('Return to variant dossier');
 await page.getByTestId('coverage-context-return').click();
 await expect(page.getByRole('searchbox',{name:'Variant name, HGVS or recorded alias'})).toHaveValue('3120');
 await openGlobalWorkspace(page,'Variants');
 await expect(page).toHaveURL(/#\/variants\?/);
 await expect(page.getByRole('searchbox',{name:'Variant name, HGVS or recorded alias'})).toHaveValue('3120');
 const filters=await page.evaluate(()=>Object.fromEntries(new URLSearchParams(location.hash.slice(location.hash.indexOf('?')+1))));
 expect(filters.class).toBe('I');
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('Workspace switcher opens variant-scoped evidence and allows return to the exact dossier',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/35?q=3120&class=I&sort=name-desc');
 await expectFiveRows(page.getByTestId('five-therapy-workspace'));
 await page.getByRole('button',{name:'Open workspace switcher'}).click();
 const launcher=page.getByRole('dialog',{name:'Research workspace switcher'});
 await launcher.getByRole('button',{name:/Evidence & Curation/}).click();
 await expect(page.getByTestId('evidence-context-return')).toBeVisible();
 await page.getByTestId('evidence-context-return').click();
 await expect(page.getByRole('searchbox',{name:'Variant name, HGVS or recorded alias'})).toHaveValue('3120');
 const filters=await page.evaluate(()=>Object.fromEntries(new URLSearchParams(location.hash.slice(location.hash.indexOf('?')+1))));
 expect(filters.class).toBe('I');
 expect(filters.sort).toBe('name-desc');
});


test('14H98 selected variant workbench uses first viewport instead of stacking empty top bands',async({page})=>{
 await setup(page);
 for(const width of [1366,1580]){
  await page.setViewportSize({width,height:900});
  await page.goto('/#/variants/35');
  const panel=page.getByTestId('five-therapy-workspace');
  await expectFiveRows(panel);
  const nav=page.locator('.nfq-dossier-navigation');
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('navigation',{name:'Research return path'})).toBeVisible();
  await expect(nav.getByRole('navigation',{name:'Selected variant sections'})).toBeVisible();
  const geometry=await page.evaluate(()=>{
   const rect=(selector:string)=>document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
   const header=rect('.institution-header'),rail=rect('.record-rail'),toolbar=rect('.nfq-dossier-navigation');
   const dossier=rect('.record-overview'),identity=rect('.nfq-identity-title h2');
   return {
    mainGap:rail.top-header.bottom,
    navLag:dossier.top-rail.top,
    betweenToolbarAndDossier:dossier.top-toolbar.bottom,
    titleBottom:identity.bottom
   };
  });
  expect(geometry.mainGap).toBeLessThan(112);
  expect(geometry.navLag).toBeLessThan(130);
  expect(geometry.betweenToolbarAndDossier).toBeLessThan(24);
  expect(geometry.titleBottom).toBeLessThan(560);
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
 await page.setViewportSize({width:390,height:850});
 await page.goto('/#/variants/35');
 await expectFiveRows(page.getByTestId('five-therapy-workspace'));
 const nav=page.locator('.nfq-dossier-navigation');
 await expect(nav.getByRole('link',{name:'Scientific detail'})).toBeVisible();
 await nav.getByRole('link',{name:'Therapies'}).click();
 await expect(page.locator('#nfq-variant-therapy')).toBeFocused();
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});


test('14H99 dossier shows scientific data without numbering, duplicate headings or explanatory paragraphs',async({page})=>{
 await setup(page);
 for(const width of [390,1366]){
  await page.setViewportSize({width,height:850});
  await page.goto('/#/variants/35');
  const panel=page.getByTestId('five-therapy-workspace');
  await expectFiveRows(panel);
  await expect(page.locator('#selected-title')).toBeVisible();
  await expect(panel.getByRole('heading',{name:'Modulator research'})).toHaveCount(1);
  await expect(page.locator('.nfq-therapy-kicker,.nfq-therapy-summary,.nfq-dossier-overline,.nfq-dossier-section-intro')).toHaveCount(0);
  await expect(page.locator('.nfq-dossier-identity-heading')).toHaveCount(0);
  await expect(page.locator('.nfq-dossier-identity>div')).toHaveCount(4);
  const borderStyles=await page.locator('.record-overview').evaluate(element=>{
   const identity=element.querySelector<HTMLElement>('.nfq-dossier-identity')!;
   const field=identity.querySelector<HTMLElement>('div')!;
   const group=element.querySelector<HTMLElement>('.nfq-dossier-therapy-anchor')!;
   const workspace=group.querySelector<HTMLElement>('.nfq-therapy')!;
   return {
    identityTop:getComputedStyle(identity).borderTopWidth,
    fieldBottom:getComputedStyle(field).borderBottomWidth,
    sectionTop:getComputedStyle(group).borderTopWidth,
    nestedCardTop:getComputedStyle(workspace).borderTopWidth
   };
  });
  expect(borderStyles.identityTop).toBe('0px');
  expect(borderStyles.fieldBottom).toBe('0px');
  expect(borderStyles.sectionTop).toBe('1px');
  expect(borderStyles.nestedCardTop).toBe('0px');
  const identityHelp=page.locator('.nfq-identity-title .nfq-context-help');
  await expect(identityHelp.locator('.nfq-context-help-panel')).toBeHidden();
  await identityHelp.locator('summary').click();
  await expect(identityHelp.locator('.nfq-context-help-panel')).toContainText('recorded');
  await expect(identityHelp.locator('.nfq-context-help-panel')).toBeVisible();
  await identityHelp.locator('summary').click();
  const modulatorHelp=panel.locator('.nfq-therapy-heading .nfq-context-help');
  await modulatorHelp.locator('summary').click();
  await expect(modulatorHelp.locator('.nfq-context-help-panel')).toContainText('not treatment recommendations');
  await modulatorHelp.locator('summary').click();
  const scientific=page.locator('#nfq-variant-science');
  const disclosure=scientific.locator('.nfq-details-trigger');
  await expect(disclosure).toContainText('Evidence & provenance');
  if(await disclosure.getAttribute('aria-expanded')==='false')await disclosure.click();
  await expect(disclosure).toHaveAttribute('aria-expanded','true');
  await expect(page.locator('#nfq-secondary-science')).toBeVisible();
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
});


test('14H102 verified variant can enter Research Administration and return with its filters',async({page})=>{
 await setup(page);
 for(const width of [390,1366]){
  await page.setViewportSize({width,height:850});
  await page.goto('/#/variants/35?q=3120&class=I&sort=name-desc');
  await expectFiveRows(page.getByTestId('five-therapy-workspace'));
  if(width<=760){
   await page.getByRole('button',{name:/workspaces/i}).click();
   await page.getByRole('navigation',{name:'Mobile workspaces'}).getByRole('link',{name:'Research access'}).click();
  }else{
   await page.locator('.staff-access-link').click();
  }
  await expect(page).toHaveURL(/#\/admin\?from=/);
  const saved=await page.evaluate(()=>new URLSearchParams(location.hash.slice(location.hash.indexOf('?')+1)).get('from'));
  expect(saved).toBe('/variants/35?q=3120&class=I&sort=name-desc');
  await page.getByTestId('admin-context-return').click();
  await expect(page).toHaveURL(/#\/variants\/35\?/);
  await expectFiveRows(page.getByTestId('five-therapy-workspace'));
  const query=await page.evaluate(()=>Object.fromEntries(new URLSearchParams(location.hash.slice(location.hash.indexOf('?')+1))));
  expect(query.q).toBe('3120');
  expect(query.class).toBe('I');
  expect(query.sort).toBe('name-desc');
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
 await page.goto('/#/admin?from='+encodeURIComponent('https://untrusted.example'));
 await expect(page.getByTestId('admin-context-return')).toHaveCount(0);
 await page.goto('/#/admin?from='+encodeURIComponent('//untrusted.example'));
 await expect(page.getByTestId('admin-context-return')).toHaveCount(0);
});


test('14H125 exceptional Class I remains independently tagged and response-coded for two therapies',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/1');
 await expect(page.getByTestId('variant-exceptional-tag')).toHaveText('Exceptional subtype');
 const facts=page.getByTestId('variant-response-summary');
 await expect(facts).toContainText('Subtype exceptional');
 await expect(facts).toContainText('ETI Responsive');
 await expect(facts).toContainText('Vanza/teza/deu Unknown');
 const therapy=page.getByTestId('five-therapy-workspace');
 await expectFiveRows(therapy);
 const references=therapy.getByRole('region',{name:'Drug references'});
 await references.getByRole('button',{name:'Explore references'}).click();
 await expect(references.locator('.drug-register-entry')).toHaveCount(5);
 await expect(references).toContainText('Kalydeco');
 await expect(references).toContainText('Symkevi');
 await expect(references).toContainText('Orkambi');
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});
test('14H125 G542X stays exceptional but recorded ETI nonresponsive',async({page})=>{
 await setup(page);
 await page.goto('/#/variants/19');
 await expect(page.getByTestId('variant-exceptional-tag')).toBeVisible();
 const facts=page.getByTestId('variant-response-summary');
 await expect(facts).toContainText('Subtype exceptional');
 await expect(facts).toContainText('ETI Non-responsive');
 await expect(facts).toContainText('Vanza/teza/deu Unknown');
 await expect(page.getByTestId('five-therapy-workspace').getByTestId('eti-recorded-category')).toHaveText('Non-responsive');
});
test('14H150 source-coded response labels stay readable and exact-match remains a subtle tag',async({page})=>{
 await setup(page);
 await page.addInitScript(()=>window.localStorage.setItem('nfq-research-theme-v1','midnight'));
 await page.goto('/#/variants/1');
 const facts=page.getByTestId('variant-response-summary');
 const responsive=facts.locator('.nfq-recorded-fact[data-response="responsive"]>strong');
 const unknown=facts.locator('.nfq-recorded-fact[data-response="unknown"]>strong');
 await expect(responsive).toHaveText('Responsive');
 await expect(unknown).toHaveText('Unknown');
 await expect(responsive).toHaveCSS('color','rgb(175, 240, 202)');
 await expect(unknown).toHaveCSS('color','rgb(193, 211, 235)');
 await expect(facts).toContainText('Subtype exceptional');
 await page.goto('/#/variants/19');
 const nonResponsive=page.getByTestId('variant-response-summary')
  .locator('.nfq-recorded-fact[data-response="non_responsive"]>strong');
 await expect(nonResponsive).toHaveText('Non-responsive');
 await expect(nonResponsive).toHaveCSS('color','rgb(241, 197, 189)');
 await page.goto('/#/variants');
 const exactSearch=page.getByRole('searchbox',{name:'Variant name, HGVS or recorded alias'});
 await exactSearch.fill('E831X');
 await exactSearch.press('Enter');
 const exact=page.locator('.variant-page .discovery-exact-chip');
 await expect(exact).toHaveText('Exact match',{timeout:12000});
 await expect(exact).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
 // Vue may replace the exact-match chip while the dossier resolves.
 // Retry the stylesheet assertion instead of reading detached computed style.
 await expect(exact).toHaveCSS('font-size','10px');
 const chip=await exact.evaluate(el=>{const r=el.getBoundingClientRect();return {height:r.height,width:r.width}});
 expect(chip.height).toBeLessThanOrEqual(23);
 expect(chip.width).toBeLessThan(100);
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('14H125 subtype and therapy-specific searches survive deep links and use server filters',async({page})=>{
 const queries:string[]=[];
 page.on('request',request=>{if(request.url().includes('/rest/v1/variants?')&&request.url().includes('class_subtype='))
  queries.push(request.url());});
 await setup(page);
 await page.goto('/#/variants?class=I&subtype=exceptional&response=eti-responsive');
 const filters=page.getByRole('button',{name:/Filters/});
 await expect(filters).toContainText('3 active');
 await filters.click();
 await expect(page.getByLabel('Class subtype')).toHaveValue('exceptional');
 await expect(page.getByLabel('Recorded variant response')).toHaveValue('eti-responsive');
 await expect.poll(()=>queries.some(url=>{
  const p=new URL(url).searchParams;
  return p.get('cftr_class')==='eq.I'&&p.get('class_subtype')==='eq.exceptional'&&p.get('eti_prediction')==='eq.responsive';
 })).toBe(true);
 await page.getByLabel('Recorded variant response').selectOption('alyftrek-responsive');
 await expect(page).toHaveURL(/response=alyftrek-responsive/);
 await expect.poll(()=>queries.some(url=>new URL(url).searchParams.get('alyftrek_prediction')==='eq.responsive')).toBe(true);
 await page.getByRole('button',{name:'Reset preferences'}).click();
 await expect(page.getByLabel('Class subtype')).toHaveValue('all');
 await expect(page.getByLabel('Recorded variant response')).toHaveValue('all');
});


test('14H132 original R117H poly-T/TG context is visible without changing five regimen outcomes',async({page})=>{
 await page.setViewportSize({width:390,height:800});
 await setup(page,{r117h:true});
 await page.goto('/#/genotype?a=117&b=35');
 const pair=page.getByTestId('pair-five-regimen-research');
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
 const note=pair.getByTestId('pair-haplotype-context');
 await expect(note).toContainText('R117H · poly-T/TG context not assessed');
 await expect(note.getByText(/not assessed/)).toBeVisible();
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 await page.goto('/#/genotype?a=35&b=19');
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
 await expect(pair.getByTestId('pair-haplotype-context')).toHaveCount(0);
});


test('14H133 original review signals and five-regimen provenance stay readable on phone',async({page})=>{
 await page.setViewportSize({width:390,height:800});
 await setup(page);
 await page.goto('/#/genotype?a=1&b=35');
 const pair=page.getByTestId('pair-five-regimen-research');
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
 const original=pair.getByTestId('pair-original-review-signals');
 await expect(original).toContainText('Original review signals');
 await original.locator('summary').click();
 await expect(original).toContainText('exceptional subtype');
 await expect(original).toContainText('different recorded ETI response categories');
 const eti=pair.locator('.pair-drugs-row').nth(0);
 const aly=pair.locator('.pair-drugs-row').nth(1);
 await eti.getByRole('button',{name:'Details'}).click();
 await expect(eti.getByRole('region',{name:'ETI research rule details'})).toContainText('Rule basis · Evidence not confirmed');
 await aly.getByRole('button',{name:'Details'}).click();
 await expect(aly.getByRole('region',{name:'Vanza/teza/deu research rule details'})).toContainText('Rule basis · Recorded variant evidence tier');
 await expect(aly).toContainText('multidisciplinary review');
 await expect(aly).toContainText('does not establish ETI ineligibility');
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});


test('14H134 ETI historical label list is inspectable, not treated as current eligibility',async({page})=>{
 await setup(page);
 await page.goto('/#/genotype?a=1&b=19');
 const pair=page.getByTestId('pair-five-regimen-research');
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
 await pair.locator('.pair-drugs-row').first().getByRole('button',{name:'Details'}).click();
 const audit=pair.getByTestId('pair-eti-historical-audit');
 await audit.locator('summary').click();
 await expect(audit).toContainText('No original name-list match');
 await expect(audit).toContainText('Present in original non-response-name list');
 await expect(audit).toContainText('not a current FDA/EMA indication');
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});


test('14H135 historical pair descriptors are inspectable without changing five outcomes on phone',async({page})=>{
 await page.setViewportSize({width:390,height:800});
 await setup(page);
 await page.goto('/#/genotype?a=1&b=35');
 const pair=page.getByTestId('pair-five-regimen-research');
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
 const context=pair.getByTestId('pair-original-verdict-context');
 await context.locator('summary').click();
 await expect(context).toContainText('Historical class-order record');
 await expect(context).toContainText('#1');
 await expect(context).toContainText('Recorded ETI-responsive allele');
 await expect(context).toContainText('Alyftrek-only research rule match');
 await expect(context).toContainText('selected variants do not prove allelic phase');
 await expect(pair.locator('.pair-drugs-row').nth(0).locator('.pair-drugs-result')).toHaveText('Evidence check needed');
 await expect(pair.locator('.pair-drugs-row').nth(1).locator('.pair-drugs-result')).toHaveText('Rule matched');
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 await page.goto('/#/genotype?a=19&b=35');
 await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
 await context.locator('summary').click();
 await expect(context).toContainText('Historical class-order record');
 await expect(context).toContainText('Recorded ETI-responsive allele');
 await expect(context).toContainText('Not recorded');
});


test('14H136 source curation worklist is page-scoped, read-only and connected to source inspection on phone',async({page})=>{
 await page.setViewportSize({width:390,height:780});
 await setup(page);
 const methods:string[]=[];
 await page.route('https://cftr-contract.invalid/rest/v1/evidence_links*',async route=>{
  methods.push(route.request().method());
  const params=new URL(route.request().url()).searchParams;
  const rows=params.get('variant_id')==='eq.35'? [{
   id:901,variant_id:35,title:'Recorded paper requiring source review',
   url:'https://doi.org/10.1000/linked',source:'Fixture journal',
   type:null,category:'CFTR research',journal:'Fixture Journal',year:null,
   pmid:null,doi:'10.1000/recorded',quality_score:2,source_weight:0.3,citation_count:4
  }]:[];
  await route.fulfill({status:200,contentType:'application/json',
   headers:{'access-control-allow-origin':'*'},body:JSON.stringify(rows)});
 });
 await page.goto('/#/evidence?variant=35');
 const worklist=page.getByTestId('evidence-curation-worklist');
 await expect(worklist).toBeVisible();
 await expect(worklist.locator('summary')).toContainText('3 observations across 1 reference');
 await worklist.locator('summary').click();
 await expect(worklist).toContainText('Current page only');
 await expect(worklist).toContainText('Identifier mismatch');
 await expect(worklist).toContainText('Publication year not recorded');
 await expect(worklist).toContainText('Publication type not recorded');
 await worklist.getByRole('button',{name:'Inspect reference #901'}).click();
 const reference=page.getByRole('region',{name:'Recorded citations'}).locator('.evidence-row');
 await expect(reference).toHaveCount(1);
 await expect(reference.getByRole('heading',{name:'Recorded paper requiring source review'})).toBeVisible();
 await expect(reference.getByRole('region',{name:'Recorded source curation observations'})).toContainText('Recorded DOI differs from linked DOI');
 await expect(reference.getByRole('button',{name:'Recorded paper requiring source review'})).toBeFocused();
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 await page.goto('/#/evidence?variant=19');
 await expect(page.getByTestId('evidence-curation-worklist')).toHaveCount(0);
 await expect(page.getByRole('region',{name:'Recorded citations'}).locator('.evidence-row')).toHaveCount(0);
 expect(methods.every(m=>m==='GET')).toBe(true);
});


test('14H136b historical classification snapshots show divergence without claiming independent validators',async({page})=>{
 await page.setViewportSize({width:390,height:780});
 await setup(page);
 const historyUrls:string[]=[];
 await page.route('https://cftr-contract.invalid/rest/v1/validation_history*',async route=>{
  const url=new URL(route.request().url());
  historyUrls.push(url.toString());
  const variantId=url.searchParams.get('variant_id')==='eq.35'?35:19;
  const classes=variantId===35?['I','II']:['I','I'];
  await route.fulfill({status:200,contentType:'application/json',
   headers:{'access-control-allow-origin':'*'},
   body:JSON.stringify(classes.map((cls,index)=>({
    id:500+index,variant_id:variantId,action:'VALIDATED',
    created_at:'2026-10-0'+(index+1)+'T10:00:00Z',
    confidence_level:'high',snapshot_cftr_class:cls
   })))});
 });
 await page.goto('/#/variants/35');
 await expectFiveRows(page.getByTestId('five-therapy-workspace'));
 await page.locator('.nfq-details-trigger').click();
 await page.getByTestId('variant-history-toggle').click();
 const history=page.getByTestId('variant-history-panel');
 await expect(history).toContainText('2 validation entries');
 const comparison=history.getByTestId('recorded-class-snapshot-review');
 await expect(comparison.locator('summary')).toContainText('Different recorded CFTR class snapshots · 2');
 await comparison.locator('summary').click();
 await expect(comparison).toContainText('I · II');
 await expect(comparison).toContainText('not proven inter-rater disagreement');
 await expect(comparison).toContainText('Validator independence cannot be established');
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 await page.goto('/#/variants/19');
 await expectFiveRows(page.getByTestId('five-therapy-workspace'));
 await page.locator('.nfq-details-trigger').click();
 await page.getByTestId('variant-history-toggle').click();
 await expect(page.getByTestId('variant-history-panel')).toContainText('2 validation entries');
 await expect(page.getByTestId('recorded-class-snapshot-review')).toHaveCount(0);
 expect(historyUrls.length).toBeGreaterThanOrEqual(2);
 expect(historyUrls.every(url=>{
  const u=new URL(url);
  const query=u.searchParams.get('select')||'';
  return !/clinician_name|clinician_role|notes|institution|session_id/i.test(query);
 })).toBe(true);
});


test('14H137C3 compact dossier controls preserve five therapy rows, Class I exception and connected navigation',async({page})=>{
 await setup(page);
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:820});
  await page.goto('/#/variants/1');
  const therapies=page.getByTestId('five-therapy-workspace');
  await expectFiveRows(therapies);
  await expect(page.getByTestId('variant-exceptional-tag')).toBeVisible();
  const dossier=page.getByRole('navigation',{name:'Selected variant sections'});
  await expect(dossier.getByRole('link',{name:'Therapies'})).toBeVisible();
  const save=page.getByTestId('save-current-variant');
  const copy=page.getByTestId('copy-variant-record-link');
  for(const button of [save,copy]){
   await expect(button).toBeVisible();
   const geometry=await button.evaluate(el=>({
    height:el.getBoundingClientRect().height,
    background:getComputedStyle(el).backgroundColor
   }));
   expect(geometry.height).toBeGreaterThanOrEqual(40);
   expect(geometry.height).toBeLessThanOrEqual(46);
   expect(geometry.background).toBe('rgba(0, 0, 0, 0)');
  }
  await dossier.getByRole('link',{name:'Therapies'}).click();
  await expect(page.locator('#nfq-variant-therapy')).toBeFocused();
  await expectFiveRows(therapies);
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
 await page.getByTestId('nfq-research-theme-switch').click();
 await expect(page.locator('.app-frame')).toHaveAttribute('data-nfq-theme','midnight');
 await expect(page.getByTestId('save-current-variant')).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
 await expect(page.getByTestId('variant-exceptional-tag')).toBeVisible();
 await expectFiveRows(page.getByTestId('five-therapy-workspace'));
});


test('14H137C4 expanded five-regimen source context keeps complete recorded detail on narrow screens',async({page})=>{
 test.setTimeout(60000);
 await setup(page);
 for(const width of [320,390,768,1366]){
  await page.setViewportSize({width,height:840});
  await page.goto('/#/genotype?a=1&b=35');
  const pair=page.getByTestId('pair-five-regimen-research');
  await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
  const edit=pair.getByRole('button',{name:'Edit variants'});
  await expect(edit).toBeVisible();
  const editHeight=await edit.evaluate(el=>el.getBoundingClientRect().height);
  expect(editHeight).toBeGreaterThanOrEqual(40);
  const context=pair.getByTestId('pair-original-verdict-context');
  await context.locator('summary').click();
  await expect(context).toContainText('Historical class-order record');
  await expect(context).toContainText('Alyftrek-only research rule match');
  await expect(context).toContainText('selected variants do not prove allelic phase');
  const first=pair.locator('.pair-drugs-row').first();
  const detailToggle=first.locator('.pair-drugs-main button');
  if(await detailToggle.getAttribute('aria-expanded')==='false')await detailToggle.click();
  await expect(detailToggle).toHaveAttribute('aria-expanded','true');
  await expect(first.getByRole('region',{name:/research rule details/i})).toBeVisible();
  const audit=pair.getByTestId('pair-eti-historical-audit');
  await audit.locator('summary').click();
  await expect(audit).toContainText('not a current FDA/EMA indication');
  const detailHeight=await detailToggle.evaluate(el=>el.getBoundingClientRect().height);
  expect(detailHeight).toBeGreaterThanOrEqual(40);
  await expect(pair.locator('.pair-drugs-row')).toHaveCount(5);
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
});

test('14H137C4 evidence reference links use intrinsic mobile widths and retain full provenance navigation',async({page})=>{
 test.setTimeout(60000);
 await setup(page);
 const fixture={
  id:991,variant_id:35,title:'Recorded CFTR evidence reference for responsive inspection',
  url:'https://doi.org/10.1000/source-991',source:'Fixture source',type:'Journal article',
  category:'CFTR research',journal:'Fixture journal',year:2024,pmid:null,
  doi:'10.1000/another-source',quality_score:2,source_weight:0.3,citation_count:4
 };
 await page.route('https://cftr-contract.invalid/rest/v1/evidence_links*',async route=>{
  await route.fulfill({status:200,contentType:'application/json',
   headers:{'access-control-allow-origin':'*'},body:JSON.stringify([fixture])});
 });
 for(const width of [320,390,768,1366]){
  await page.setViewportSize({width,height:820});
  await page.goto('/#/evidence?variant=35');
  const record=page.getByRole('region',{name:'Recorded citations'}).locator('.evidence-row');
  await expect(record).toHaveCount(1);
  const disclosure=record.locator('.evidence-row-disclosure');
  if(await disclosure.getAttribute('aria-expanded')==='false')await disclosure.click();
  await expect(disclosure).toHaveAttribute('aria-expanded','true');
  await expect(record.getByRole('region',{name:'Recorded citation metadata'})).toContainText('Fixture journal');
  await expect(record.locator('[data-link-consistency="mismatch"]')).toContainText('Recorded DOI differs from linked DOI');
  const sourceActions=record.locator('.nfq-evidence-source-actions');
  const original=sourceActions.getByRole('link',{name:/Open original source/});
  const variant=sourceActions.getByRole('link',{name:/Open variant record #35/});
  await expect(original).toHaveAttribute('href',fixture.url);
  await expect(variant).toHaveAttribute('href',/#\/variants\/35/);
  const sizes=await sourceActions.evaluate(el=>{
   const w=el.getBoundingClientRect().width;
   const links=[...el.querySelectorAll<HTMLAnchorElement>('a')];
   return {width:w,links:links.map(a=>({
    width:a.getBoundingClientRect().width,
    height:a.getBoundingClientRect().height
   }))};
  });
  expect(sizes.links).toHaveLength(2);
  expect(sizes.links.every(link=>link.height>=40),String(width)).toBe(true);
  expect(sizes.links.every(link=>link.width<=sizes.width+1),String(width)).toBe(true);
  if(width<=600){
   expect(sizes.links.every(link=>link.width<sizes.width-4),String(width)).toBe(true);
  }
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
 await page.setViewportSize({width:390,height:800});
 await page.goto('/#/evidence?variant=35');
 const record=page.getByRole('region',{name:'Recorded citations'}).locator('.evidence-row');
 const disclosure=record.locator('.evidence-row-disclosure');
 if(await disclosure.getAttribute('aria-expanded')==='false')await disclosure.click();
 await expect(disclosure).toHaveAttribute('aria-expanded','true');
 await record.getByRole('link',{name:/Open variant record #35/}).click();
 await expect(page).toHaveURL(/#\/variants\/35/);
 await expectFiveRows(page.getByTestId('five-therapy-workspace'));
});


test('14H140 linked references expose source differences and open the existing review path without writes',async({page})=>{
 await page.setViewportSize({width:390,height:780});
 await setup(page);
 const methods:string[]=[];
 await page.route('https://cftr-contract.invalid/rest/v1/evidence_links*',async route=>{
  methods.push(route.request().method());
  const url=new URL(route.request().url());
  const scoped=url.searchParams.get('variant_id');
  const offset=Number(url.searchParams.get('offset')||'0');
  const rows=scoped==='eq.35'&&offset===0?[
   {id:901,variant_id:35,title:'Recorded source A',url:'https://doi.org/10.1000/same',
    source:'Journal index',type:'Journal article',category:'CFTR research',
    journal:'Research Journal',year:2024,pmid:'101',doi:'10.1000/same',
    quality_score:null,source_weight:null,citation_count:null},
   {id:902,variant_id:35,title:'Recorded source B',url:'https://doi.org/10.1000/same',
    source:'Journal index',type:'Journal article',category:'CFTR research',
    journal:'Research Journal',year:2025,pmid:'202',doi:'https://doi.org/10.1000/SAME',
    quality_score:null,source_weight:null,citation_count:null}
  ]:[];
  await route.fulfill({status:200,contentType:'application/json',
   headers:{'access-control-allow-origin':'*'},body:JSON.stringify(rows)});
 });
 await page.goto('/#/evidence?variant=35');
 const worklist=page.getByTestId('evidence-reconciliation-worklist');
 await expect(worklist).toBeVisible();
 await expect(worklist.locator('summary')).toContainText('1 linked group');
 await worklist.locator('summary').click();
 await expect(worklist).toContainText('Current page only');
 await expect(worklist).toContainText('DOI 10.1000/same');
 await expect(worklist).toContainText('PMID · different recorded values');
 await expect(worklist).toContainText('Publication year · different recorded values');
 await expect(worklist).not.toContainText('DOI · different recorded values');
 await worklist.getByRole('button',{name:'Inspect reference #902'}).click();
 const row=page.getByRole('region',{name:'Recorded citations'}).locator('.evidence-row').filter({hasText:'Recorded source B'});
 await expect(row.getByRole('button',{name:'Recorded source B'})).toBeFocused();
 await expect(row.getByRole('region',{name:'Research contribution'})).toBeVisible();
 await expect(row.getByRole('button',{name:'Prepare source correction'})).toBeVisible();
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 await page.goto('/#/evidence?variant=19');
 await expect(page.getByTestId('evidence-reconciliation-worklist')).toHaveCount(0);
 await expect(page.getByRole('region',{name:'Recorded citations'}).locator('.evidence-row')).toHaveCount(0);
 expect(methods.length).toBeGreaterThan(0);
 expect(methods.every(method=>method==='GET')).toBe(true);
});

test('14H140 reconciliation follows the original Midnight surface without filled review actions',async({page})=>{
 await page.setViewportSize({width:390,height:780});
 await setup(page);
 await page.addInitScript(()=>window.localStorage.setItem('nfq-research-theme-v1','midnight'));
 await page.route('https://cftr-contract.invalid/rest/v1/evidence_links*',async route=>{
  const rows=[
   {id:911,variant_id:35,title:'Source A',url:'https://pubmed.ncbi.nlm.nih.gov/123/',
    source:'PubMed',type:'Journal article',category:'CFTR',journal:'Journal',year:2024,pmid:'123',doi:'10.1000/x'},
   {id:912,variant_id:35,title:'Source B',url:'https://pubmed.ncbi.nlm.nih.gov/123/',
    source:'PubMed',type:'Journal article',category:'CFTR',journal:'Journal',year:2024,pmid:'123',doi:null}
  ];
  await route.fulfill({status:200,contentType:'application/json',
   headers:{'access-control-allow-origin':'*'},body:JSON.stringify(rows)});
 });
 await page.goto('/#/evidence?variant=35');
 const worklist=page.getByTestId('evidence-reconciliation-worklist');
 await expect(worklist).toBeVisible();
 await expect.poll(()=>worklist.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(16, 39, 58)');
 await worklist.locator('summary').click();
 await expect(worklist).toContainText('DOI · not recorded in every entry');
 await expect.poll(()=>worklist.locator('.nfq-reconciliation-actions button').first()
  .evaluate(el=>getComputedStyle(el).backgroundColor)).toMatch(/^rgba\(/);
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});


test('14H142 phone list previews four records, expands all six without inner scroll and preserves dossier navigation',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await setup(page,{mobileList:true});
 await page.goto('/#/variants');
 const list=page.locator('.variant-page .record-rail > .record-list');
 await expect(list.locator('button')).toHaveCount(6);
 await expect(list.locator('button').nth(0)).toBeVisible();
 await expect(list.locator('button').nth(3)).toBeVisible();
 await expect(list.locator('button').nth(4)).toBeHidden();
 await expect(list.locator('button').nth(5)).toBeHidden();
 const fold=page.getByRole('button',{name:'Show all 6 results on this page'});
 await expect(fold).toBeVisible();
 await expect(fold).toHaveAttribute('aria-expanded','false');
 const scrolling=await list.evaluate(el=>({overflowY:getComputedStyle(el).overflowY,
  height:el.getBoundingClientRect().height,scrollHeight:el.scrollHeight}));
 expect(scrolling.overflowY).not.toBe('auto');
 expect(scrolling.overflowY).not.toBe('scroll');
 expect(scrolling.scrollHeight-scrolling.height).toBeLessThan(4);
 await fold.click();
 await expect(page.getByRole('button',{name:'Show fewer results'})).toHaveAttribute('aria-expanded','true');
 await expect(list.locator('button').nth(4)).toBeVisible();
 await expect(list.locator('button').nth(5)).toBeVisible();
 await list.locator('button').nth(4).click();
 await expect(page).toHaveURL(/#\/variants\/48/);
 await expect(page.getByTestId('five-therapy-workspace')).toBeVisible();
 await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});


test('14H143 original Midnight coverage groups and search preserve contrast and recorded results',async({page})=>{
 await setup(page);
 await page.addInitScript(()=>window.localStorage.setItem('nfq-research-theme-v1','midnight'));
 for(const width of [390,1366]){
  await page.setViewportSize({width,height:850});
  await page.goto('/#/intelligence');
  const query=page.getByRole('searchbox',{name:'Find a recorded variant'});
  await expect(query).toBeVisible();
  await expect(query).toHaveCSS('background-color','rgb(19, 43, 63)');
  const groups=page.getByRole('navigation',{name:'Documentation coverage groups'});
  await expect(groups.getByRole('button')).toHaveCount(5);
  const selected=groups.getByRole('button',{pressed:true});
  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveCSS('background-color','rgba(41, 121, 255, 0.17)');
  if(width<=760){
   await expect(query).toHaveCSS('font-size','16px');
  }else{
   expect(await page.locator('.intelligence-page .nfq-coverage-search')
    .evaluate(el=>el.getBoundingClientRect().width)).toBeLessThanOrEqual(561);
  }
  await query.fill('G542X');
  await expect(query).toHaveValue('G542X');
  await page.getByRole('button',{name:'Clear search'}).click();
  await expect(query).toHaveValue('');
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
});

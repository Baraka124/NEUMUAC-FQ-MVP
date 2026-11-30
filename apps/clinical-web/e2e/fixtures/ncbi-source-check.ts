// Real NCBI E-utilities records (retrieved 2026-11-29), trimmed to the fields the app reads.
import type {Page} from '@playwright/test';
const studies:Record<string,{title:string;journal:string;pubdate:string;pubtype:string[]}>={
 '31697873':{title:'Elexacaftor-Tezacaftor-Ivacaftor for Cystic Fibrosis with a Single Phe508del Allele.',journal:'The New England journal of medicine',pubdate:'2019 Nov 7',pubtype:['Clinical Trial, Phase III','Journal Article','Multicenter Study','Randomized Controlled Trial']},
 '31679946':{title:'Efficacy and safety of the elexacaftor plus tezacaftor plus ivacaftor combination regimen in people with cystic fibrosis homozygous for the F508del mutation: a double-blind, randomised, phase 3 trial.',journal:'Lancet (London, England)',pubdate:'2019 Nov 23',pubtype:['Clinical Trial, Phase III','Journal Article','Randomized Controlled Trial']},
 '39756424':{title:'Vanzacaftor-tezacaftor-deutivacaftor versus elexacaftor-tezacaftor-ivacaftor in individuals with cystic fibrosis aged 12 years and older (SKYLINE Trials VX20-121-102 and VX20-121-103): results from two randomised, active-controlled, phase 3 trials.',journal:'The Lancet. Respiratory medicine',pubdate:'2025 Mar',pubtype:['Journal Article','Randomized Controlled Trial','Clinical Trial, Phase III','Comparative Study','Multicenter Study']},
 '12007216':{title:'Cystic fibrosis: a worldwide analysis of CFTR mutations--correlation with incidence data and application to screening.',journal:'Human mutation',pubdate:'2002 Jun',pubtype:['Comparative Study','Journal Article','Review']},
 '23727931':{title:'A functional CFTR assay using primary cystic fibrosis intestinal organoids.',journal:'Nature medicine',pubdate:'2013 Jul',pubtype:['Journal Article']},
 '37696564':{title:'Theratyping cystic fibrosis patients to guide elexacaftor/tezacaftor/ivacaftor out-of-label prescription.',journal:'The European respiratory journal',pubdate:'2023 Oct',pubtype:['Journal Article']},
 '35210618':{title:'Deubiquitinase-targeting chimeras for targeted protein stabilization.',journal:'Nature chemical biology',pubdate:'2022 Apr',pubtype:['Journal Article']}
};
const clinical=['12007216','31697873','39756424','31679946'],functional=['35210618','23727931','37696564'];
export async function routeNcbi(page:Page){
 await routeClinicalTrials(page);
 await page.route('https://eutils.ncbi.nlm.nih.gov/**',async route=>{
  const u=new URL(route.request().url());const db=u.searchParams.get('db');const term=u.searchParams.get('term')??'';
  let body:unknown;
  if(u.pathname.endsWith('esummary.fcgi')&&db==='clinvar')body={result:{uids:['7105'],'7105':{uid:'7105',accession:'VCV000007105',
   title:'NM_000492.3(CFTR):c.1521_1523del (p.Phe508del)',germline_classification:{description:'Pathogenic',review_status:'practice guideline',last_evaluated:'2004/03/03 00:00'}}}};
  else if(u.pathname.endsWith('esearch.fcgi')&&db==='clinvar')body={esearchresult:{idlist:['7105']}};
  else if(u.pathname.endsWith('esearch.fcgi'))body=term.includes('organoid')?{esearchresult:{count:'573',idlist:functional}}:{esearchresult:{count:'543',idlist:clinical}};
  else{const ids=(u.searchParams.get('id')??'').split(',');
   body={result:{uids:ids,...Object.fromEntries(ids.filter(i=>studies[i]).map(i=>[i,{uid:i,title:studies[i]!.title,fulljournalname:studies[i]!.journal,pubdate:studies[i]!.pubdate,pubtype:studies[i]!.pubtype}]))}};}
  await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(body)});
 });
}

// Real ClinicalTrials.gov API v2 records for R117H (retrieved 2026-11-30): 8 studies, none open.
const r117hTrials={totalCount:8,studies:[
 {protocolSection:{identificationModule:{nctId:'NCT01161537',briefTitle:'Study of the Effect of VX-770 on Hyperpolarized Helium-3 Magnetic Resonance Imaging in Subjects With Cystic Fibrosis and the G551D Mutation'},statusModule:{overallStatus:'COMPLETED',startDateStruct:{date:'2010-10'}},sponsorCollaboratorsModule:{leadSponsor:{name:'Vertex Pharmaceuticals Incorporated'}},designModule:{phases:['PHASE2'],enrollmentInfo:{count:13}},armsInterventionsModule:{interventions:[{name:'VX-770'},{name:'Placebo'}]}}},
 {protocolSection:{identificationModule:{nctId:'NCT00457821',briefTitle:'Safety Study of Ivacaftor in Subjects With Cystic Fibrosis'},statusModule:{overallStatus:'COMPLETED',startDateStruct:{date:'2007-05'}},sponsorCollaboratorsModule:{leadSponsor:{name:'Vertex Pharmaceuticals Incorporated'}},designModule:{phases:['PHASE2'],enrollmentInfo:{count:39}},armsInterventionsModule:{interventions:[{name:'Ivacaftor 25 mg/75 mg'},{name:'Ivacaftor 75 mg/150 mg'},{name:'Ivacaftor 150 mg or 250 mg'},{name:'Placebo'}]}}},
 {protocolSection:{identificationModule:{nctId:'NCT01521338',briefTitle:'G551D Observational Study- Expanded to Additional Genotypes and Extended for Long Therm Follow up (GOAL-e2)'},statusModule:{overallStatus:'COMPLETED',startDateStruct:{date:'2014-01'}},sponsorCollaboratorsModule:{leadSponsor:{name:'Steven M Rowe'}},designModule:{enrollmentInfo:{count:120}}}}]};
export async function routeClinicalTrials(page:Page){
 await page.route('https://clinicaltrials.gov/api/v2/**',async route=>{
  const open=new URL(route.request().url()).searchParams.has('filter.overallStatus');
  await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(open?{totalCount:0,studies:[]}:r117hTrials)});
 });
}

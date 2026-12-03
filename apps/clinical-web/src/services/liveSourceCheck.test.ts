import {describe,expect,it} from 'vitest';
import {checkVariantSources,cdnaKey,decodeClinVarSummary,phrasesNotFound,reportNames,studyQueries} from './liveSourceCheck';

const i507={legacyName:'I507del',proteinName:'p.Ile507del',cdnaName:'c.1519_1521del',aliases:['I506del','c.1516_1518delATC','[delta]I507'],clinvarVariationId:null};
const clinvar={result:{uids:['7106','999'],
 '7106':{uid:'7106',accession:'VCV000007106',title:'NM_000492.4(CFTR):c.1519_1521del (p.Ile507del)',germline_classification:{description:'Pathogenic',review_status:'practice guideline',last_evaluated:'2004/03/03 00:00'}},
 '999':{uid:'999',accession:'VCV000000999',title:'NM_000492.4(CFTR):c.[1519_1521del;3080T>C]',germline_classification:{description:'Pathogenic'}}}};

describe('live source check',()=>{
 it('builds report names without complex or unknown notations',()=>{
  expect(reportNames(i507)).toEqual(['I507del','p.Ile507del','Ile507del','c.1519_1521del','I506del','c.1516_1518delATC']);
  expect(reportNames({...i507,legacyName:'R74W;D1270N',proteinName:'p.?',cdnaName:null,aliases:[]})).toEqual([]);
 });
 it('restricts studies to title/abstract mentions and excludes errata and retractions',()=>{
  const q=studyQueries(['S945L']);
  expect(q.clinical).toContain('"S945L"[tiab]');expect(q.clinical).toContain('"case reports"[pt]');
  expect(q.functional).toContain('organoid*[tiab]');
  for(const t of [q.clinical,q.functional]){expect(t).toContain('NOT ("published erratum"[pt] OR "retracted publication"[pt])');expect(t).toContain('NOT (animals[mh] NOT humans[mh])');}
 });
 it('confirms the single-variant ClinVar record and ignores complex alleles',()=>{
  expect(cdnaKey('NM_000492.4(CFTR):c.1521_1523delCTT')).toBe('c.1521_1523del');
  const c=decodeClinVarSummary(clinvar,'c.1519_1521del');
  expect(c).toMatchObject({variationId:7106,matchesCatalogue:true,classification:'Pathogenic',stars:4,lastEvaluated:'2004-03-03',
   url:'https://www.ncbi.nlm.nih.gov/clinvar/variation/7106/'});
 });
 it('runs the four NCBI calls in order and grades the studies',async()=>{
  const calls:string[]=[];
  const transport=(async(url:string)=>{
   const u=new URL(url);calls.push(u.searchParams.get('db')+':'+u.pathname.split('/').pop());
   const body=u.pathname.endsWith('esearch.fcgi')&&u.searchParams.get('db')==='clinvar'?{esearchresult:{idlist:['7106','999']}}
    :u.pathname.endsWith('esummary.fcgi')&&u.searchParams.get('db')==='clinvar'?clinvar
    :u.pathname.endsWith('esearch.fcgi')?{esearchresult:{count:u.searchParams.get('term')!.includes('organoid')?'2':'1',
      idlist:u.searchParams.get('term')!.includes('organoid')?['39979195','111']:['111']}}
    :{result:{uids:['111','39979195'],'111':{uid:'111',title:'ETI in people with I507del',fulljournalname:'J Cyst Fibros',pubdate:'2024 May',pubtype:['Journal Article','Observational Study']},
      '39979195':{uid:'39979195',title:'Organoid response of rare variants',fulljournalname:'J Cyst Fibros',pubdate:'2025',pubtype:['Journal Article']}}};
   return new Response(JSON.stringify(body),{status:200});
  }) as unknown as typeof fetch;
  const r=await checkVariantSources(i507,{transport,spacingMs:0,pool:20});
  expect(calls).toEqual(['clinvar:esearch.fcgi','clinvar:esummary.fcgi','pubmed:esearch.fcgi','pubmed:esearch.fcgi','pubmed:esummary.fcgi']);
  expect(r.clinvar?.matchesCatalogue).toBe(true);
  expect(r.clinical.items.map(s=>[s.pmid,s.grade.design])).toEqual([['111','observational']]);
  expect(r.functional.items.map(s=>s.pmid)).toEqual(['39979195']);   // de-duplicated against clinical
  expect(r.functional.total).toBe(2);
 });
 it('reports rate limiting as a clear message',async()=>{
  const t=(async()=>new Response('',{status:429})) as unknown as typeof fetch;
  await expect(checkVariantSources({...i507,clinvarVariationId:7106},{transport:t,spacingMs:0})).rejects.toThrow('rate-limiting');
 });
});

import {rankClinical,rankFunctional,type VerifiedStudy} from './liveSourceCheck';
import {classifyEvidence} from '../domain/evidenceGrade';
const st=(pmid:string,title:string,year:number,types:string[]):VerifiedStudy=>({pmid,title,journal:null,year,publicationTypes:types,url:'',grade:classifyEvidence({publicationTypes:types,type:'pubmed',title})});
describe('clinical usefulness ranking',()=>{
 it('puts the newest first and, within a year, randomised trials before cohorts and case reports',()=>{
  const r=rankClinical([st('1','Case',2024,['Case Reports']),st('2','Cohort',2024,['Observational Study']),st('3','RCT old',2019,['Randomized Controlled Trial']),st('4','RCT new',2025,['Randomized Controlled Trial']),st('5','RCT same year',2024,['Randomized Controlled Trial'])]);
  expect(r.map(x=>x.pmid)).toEqual(['4','5','2','1','3']);
 });
 it('puts patient-derived functional models first',()=>{
  const r=rankFunctional([st('1','Chemistry of chimeras',2025,['Journal Article']),st('2','Rectal organoid response',2023,['Journal Article']),st('3','Nasal epithelial theratyping',2025,['Journal Article']),st('4','FRT currents',2023,['Journal Article'])]);
  expect(r.map(x=>x.pmid)).toEqual(['3','1','2','4']);
 });
 it('drops names PubMed could not phrase-match from the See all link, not from the search',async()=>{
  expect(phrasesNotFound({warninglist:{quotedphrasesnotfound:['"c.3717+12191C>T"'],phrasesnotfound:[]}})).toEqual(['c.3717+12191C>T']);
  expect(phrasesNotFound({count:'1'})).toEqual([]);
  const v={legacyName:'3849+10kbC->T',proteinName:null,cdnaName:'c.3717+12191C>T',aliases:['3850-2477C->T'],clinvarVariationId:7166};
  const transport=(async(url:string)=>{
   const u=new URL(url);const db=u.searchParams.get('db');
   const body=db==='clinvar'?{result:{uids:[]}}
    :u.pathname.endsWith('esearch.fcgi')?{esearchresult:{count:'8',idlist:[],warninglist:{quotedphrasesnotfound:['"c.3717+12191C>T"','"3850-2477C->T"']}}}
    :{result:{uids:[]}};
   return new Response(JSON.stringify(body),{status:200});
  }) as unknown as typeof fetch;
  const r=await checkVariantSources(v,{transport,spacingMs:0});
  expect(r.clinical.total).toBe(8);
  expect(r.clinical.query).toContain('"3849+10kbC->T"[tiab]');
  expect(r.clinical.query).not.toContain('c.3717+12191C>T');
  expect(r.functional.query).not.toContain('3850-2477C->T');
 });
});

import {recentSince,withinWindow} from './liveSourceCheck';
describe('recent window',()=>{
 it('reads the last five years and keeps an all-years link',async()=>{
  expect(recentSince(new Date('2026-12-01T10:00:00Z'))).toBe('2021/12/01');
  expect(withinWindow('"F508del"[tiab]','2021/12/01')).toBe('"F508del"[tiab] AND ("2021/12/01"[dp] : "3000"[dp])');
  const terms:string[]=[];
  const transport=(async(url:string)=>{
   const u=new URL(url);const db=u.searchParams.get('db');
   if(u.pathname.endsWith('esearch.fcgi')&&db==='pubmed'){terms.push(u.searchParams.get('term')!);expect(u.searchParams.get('sort')).toBe('pub_date');}
   const recent=(u.searchParams.get('term')??'').includes('[dp]');
   const body=db==='clinvar'?{result:{uids:[]}}
    :u.pathname.endsWith('esearch.fcgi')?{esearchresult:{count:recent?'0':'3',idlist:recent?[]:['5']}}
    :{result:{uids:['5'],'5':{uid:'5',title:'Old case of S945L',fulljournalname:'J',pubdate:'2012',pubtype:['Case Reports']}}};
   return new Response(JSON.stringify(body),{status:200});
  }) as unknown as typeof fetch;
  const r=await checkVariantSources({legacyName:'S945L',proteinName:null,cdnaName:null,aliases:[],clinvarVariationId:7000},{transport,spacingMs:0,now:new Date('2026-12-01T10:00:00Z')});
  // Nothing recent: each set falls back to the newest older papers, and says so.
  expect(terms.filter(t=>t.includes('[dp]'))).toHaveLength(2);
  expect(r.clinical.since).toBeNull();expect(r.clinical.items.map(x=>x.pmid)).toEqual(['5']);
  expect(r.clinical.query).not.toContain('[dp]');expect(r.clinical.allQuery).toBe(r.clinical.query);
 });
});

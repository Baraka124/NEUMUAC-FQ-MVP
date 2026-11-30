import {describe,expect,it} from 'vitest';
import {decodeTrials,phaseLabel,searchTrials,trialTerm} from './liveTrials';

const study=(nctId:string,status:string,start:string)=>({protocolSection:{identificationModule:{nctId,briefTitle:': Title '+nctId},
 statusModule:{overallStatus:status,startDateStruct:{date:start}},designModule:{phases:['PHASE1','PHASE2'],enrollmentInfo:{count:40}},
 sponsorCollaboratorsModule:{leadSponsor:{name:'Sponsor'}},armsInterventionsModule:{interventions:[{name:'ETI'},{name:'ETI'},{name:'Placebo'}]}}});

describe('live clinical trials',()=>{
 it('builds a phrase OR expression from the variant names',()=>{
  expect(trialTerm(['F508del','p.Phe508del'])).toBe('"F508del" OR "p.Phe508del"');
 });
 it('decodes studies, drops malformed ones and marks open trials',()=>{
  const d=decodeTrials({totalCount:5,studies:[study('NCT00000001','RECRUITING','2025-01'),{protocolSection:{identificationModule:{nctId:'bad'}}}]});
  expect(d.total).toBe(5);expect(d.trials).toHaveLength(1);
  expect(d.trials[0]).toMatchObject({nctId:'NCT00000001',title:'Title NCT00000001',open:true,interventions:['ETI','Placebo'],url:'https://clinicaltrials.gov/study/NCT00000001'});
  expect(phaseLabel(['PHASE1','PHASE2'])).toBe('Phase 1/Phase 2');
  expect(()=>decodeTrials({})).toThrow();
 });
 it('queries open trials and all trials, lists open first then newest, and stores nothing',async()=>{
  const urls:string[]=[];
  const f=(async(u:string)=>{urls.push(u);const open=new URL(u).searchParams.has('filter.overallStatus');
   return new Response(JSON.stringify(open?{totalCount:1,studies:[study('NCT00000003','RECRUITING','2024-02')]}
    :{totalCount:9,studies:[study('NCT00000001','COMPLETED','2010-01'),study('NCT00000003','RECRUITING','2024-02'),study('NCT00000002','TERMINATED','2019-06')]}),{status:200});}) as unknown as typeof fetch;
  const r=await searchTrials({legacyName:'F508del',proteinName:'p.Phe508del',cdnaName:null,aliases:[],clinvarVariationId:null},{transport:f});
  expect(r).toMatchObject({total:9,openTotal:1});
  expect(r.trials.map(t=>t.nctId)).toEqual(['NCT00000003','NCT00000002','NCT00000001']);
  expect(urls).toHaveLength(2);
  expect(new URL(urls[0]!).searchParams.get('query.cond')).toBe('cystic fibrosis');
  expect(urls.every(u=>u.startsWith('https://clinicaltrials.gov/api/v2/studies?'))).toBe(true);
 });
});

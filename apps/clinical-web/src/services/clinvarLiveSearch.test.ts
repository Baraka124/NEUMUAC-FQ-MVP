import {describe,expect,it} from 'vitest';
import {clinvarTerm,decodeLiveClinVar,lookupClinVarLive} from './clinvarLiveSearch';

const summary={result:{uids:['1234567','99'],
 '1234567':{uid:'1234567',accession:'VCV001234567',title:'NM_000492.4(CFTR):c.9999A>G (p.Lys3333Arg)',germline_classification:{description:'Uncertain significance',review_status:'criteria provided, single submitter'}},
 '99':{uid:'99',accession:'VCV000000099',title:'NM_000123.1(OTHER):c.1A>G',germline_classification:{}}}};

describe('live ClinVar fallback',()=>{
 it('never sends text that does not look like variant notation',async()=>{
  const urls:string[]=[];
  const f=(async(u:string)=>{urls.push(u);return new Response('{}',{status:200});}) as unknown as typeof fetch;
  const out=await lookupClinVarLive(['Maria Lopez','garcia'],{transport:f,spacingMs:0});
  expect(urls).toEqual([]);
  expect(out.every(o=>!o.sent)).toBe(true);
 });
 it('looks notation up in ClinVar, keeps only CFTR records, and stores nothing',async()=>{
  const urls:string[]=[];
  const f=(async(u:string)=>{urls.push(u);const p=new URL(u).pathname;
   return new Response(JSON.stringify(p.endsWith('esearch.fcgi')?{esearchresult:{count:'1',idlist:['1234567','99']}}:summary),{status:200});}) as unknown as typeof fetch;
  const [r]=await lookupClinVarLive(['c.9999A>G'],{transport:f,spacingMs:0});
  expect(r).toMatchObject({sent:true,total:1});
  expect(r!.records).toEqual([{variationId:1234567,accession:'VCV001234567',title:'NM_000492.4(CFTR):c.9999A>G (p.Lys3333Arg)',
   classification:'Uncertain significance',stars:1,url:'https://www.ncbi.nlm.nih.gov/clinvar/variation/1234567/'}]);
  expect(new URL(urls[0]!).searchParams.get('term')).toBe(clinvarTerm('c.9999A>G'));
  expect(urls.every(u=>u.startsWith('https://eutils.ncbi.nlm.nih.gov/'))).toBe(true);
  expect(decodeLiveClinVar({})).toEqual([]);
 });
});

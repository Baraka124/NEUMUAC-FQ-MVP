import {describe,expect,it,vi} from 'vitest';
import {decodeRegister,fetchRegister,withResults} from './trialRegister';
const T=[{nctId:'NCT03506061',title:'N1303K study',status:'COMPLETED',resultsPosted:'2025-09-11',names:['N1303K']},
 {nctId:'NCT05668741',title:'Nonsense study',status:'RECRUITING',resultsPosted:null,names:['G542X','W1282X']},{nctId:'bad',title:'x'}];
describe('trial register',()=>{
 it('keeps valid studies and lists those with results, newest first',()=>{
  const r=decodeRegister(T);
  expect(r.map(t=>t.nctId)).toEqual(['NCT03506061','NCT05668741']);
  expect(withResults(r).map(t=>t.nctId)).toEqual(['NCT03506061']);
  expect(r[0]!.url).toBe('https://clinicaltrials.gov/study/NCT03506061');
 });
 it('asks for the two alleles only, without credentials',async()=>{
  const t=vi.fn(async()=>new Response(JSON.stringify(T),{status:200}));
  await fetchRegister({endpoint:'https://x.supabase.co',publishableKey:'pk'} as never,12,19,undefined,t as never);
  const [url,init]=t.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://x.supabase.co/rest/v1/rpc/nfq_trials_for');
  expect(JSON.parse(init.body as string)).toEqual({p_allele1:12,p_allele2:19});
  expect(init.credentials).toBe('omit');
 });
});

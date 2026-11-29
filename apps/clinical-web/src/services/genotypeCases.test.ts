import {describe,expect,it,vi} from 'vitest';
import {caseInputProblem,createGenotypeCaseClient,decodeCaseSummaries} from './genotypeCases';

const config={endpoint:'https://example.supabase.co',publishableKey:'sb_publishable_test',enabled:true};
const session={getAccessToken:async()=>'jwt-member'};
const reply=(body:unknown,status=200)=>vi.fn(async()=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}));

// Recorded shape of nfq_genotype_case_list for a member (29 Nov 2026 rollback test).
const LIST=[{id:2,note:'Test case',label:'✓ Trikafta candidate',savedAt:'2026-11-29T11:18:23.309416+00:00',caseCode:'MDT-0001',category:'eti_candidate',allele1Id:18,allele2Id:19,allele1Name:'F508del',allele2Name:'G542X',ruleVersion:'original-ef2d371'}];

describe('case input rules',()=>{
 it('accepts short non-identifying codes and refuses identifier-like text',()=>{
  expect(caseInputProblem('MDT-2026-014','')).toBeNull();
  expect(caseInputProblem('','')).toBeNull();
  expect(caseInputProblem('Juan Pérez','')).toMatch(/Never a name/);
  expect(caseInputProblem('12345678Z 99','')).toMatch(/Never a name/);
  expect(caseInputProblem('A'.repeat(25),'')).toMatch(/1–24/);
  expect(caseInputProblem('ok','x'.repeat(501))).toMatch(/500/);
 });
});

describe('genotype case client',()=>{
 it('decodes the recorded list',()=>{
  const [c]=decodeCaseSummaries(LIST);
  expect(c).toMatchObject({id:'2',caseCode:'MDT-0001',allele1Id:'18',allele2Id:'19',label:'✓ Trikafta candidate'});
 });
 it('saves with the member token and trimmed values',async()=>{
  const t=reply({id:3,savedAt:'2026-11-29T12:00:00Z'});
  const r=await createGenotypeCaseClient(config,session,t as unknown as typeof fetch).save('18','19',' MDT-1 ','  note ');
  expect(r).toEqual({id:'3',savedAt:'2026-11-29T12:00:00Z'});
  const [url,init]=t.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://example.supabase.co/rest/v1/rpc/nfq_genotype_case_save');
  expect(JSON.parse(String(init.body))).toEqual({p_allele1:18,p_allele2:19,p_case_code:'MDT-1',p_note:'note'});
  expect((init.headers as Record<string,string>).Authorization).toBe('Bearer jwt-member');
 });
 it('refuses identifier-like codes before any request',async()=>{
  const t=reply({});
  await expect(createGenotypeCaseClient(config,session,t as unknown as typeof fetch).save('18','19','Juan Pérez','')).rejects.toMatchObject({kind:'invalid'});
  expect(t).not.toHaveBeenCalled();
 });
 it('needs a signed-in session',async()=>{
  const t=reply([]);
  await expect(createGenotypeCaseClient(config,{getAccessToken:async()=>null},t as unknown as typeof fetch).list()).rejects.toMatchObject({kind:'forbidden'});
  expect(t).not.toHaveBeenCalled();
 });
 it('maps server refusals',async()=>{
  await expect(createGenotypeCaseClient(config,session,reply({code:'42501',message:'A research account is required'},403) as unknown as typeof fetch).list()).rejects.toMatchObject({kind:'forbidden'});
  await expect(createGenotypeCaseClient(config,session,reply({code:'P0002',message:'Case not found'},404) as unknown as typeof fetch).get('9')).rejects.toMatchObject({kind:'not-found'});
 });
 it('archives with an empty 204 answer',async()=>{
  const t=vi.fn(async()=>new Response(null,{status:204}));
  await expect(createGenotypeCaseClient(config,session,t as unknown as typeof fetch).archive('2')).resolves.toBeUndefined();
 });
});

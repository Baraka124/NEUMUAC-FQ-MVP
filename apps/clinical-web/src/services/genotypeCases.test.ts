import {describe,expect,it,vi} from 'vitest';
import {caseInputProblem,createGenotypeCaseClient,decodeCaseSummaries,decodeSavedCase} from './genotypeCases';

const config={endpoint:'https://example.supabase.co',publishableKey:'sb_publishable_test',enabled:true};
const session={getAccessToken:async()=>'jwt-member'};
const reply=(body:unknown,status=200)=>vi.fn(async()=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}));

// Recorded shape of nfq_genotype_case_list for a member (4 Dec 2026 rollback test): a case saved under
// rule v4 carries its frozen EU answer; a case saved under the retired original rules carries none.
const LIST=[{id:4,note:'test',savedAt:'2026-12-04T16:49:59.545898+00:00',caseCode:'TEST-ONE',allele1Id:540,allele2Id:18,allele1Name:'L467F;F508del',allele2Name:'F508del',
  ruleVersion:'genotype-answer-v4',retiredRule:false,eu:{eti:'eligible',alyftrek:'eligible',ivacaftor:'not_eligible',lumacaftor_ivacaftor:'check',tezacaftor_ivacaftor:'check'}},
 {id:2,note:'Test case',savedAt:'2026-11-29T11:18:23.309416+00:00',caseCode:'MDT-0001',allele1Id:18,allele2Id:19,allele1Name:'F508del',allele2Name:'G542X',ruleVersion:'original-ef2d371',retiredRule:true,eu:null}];
const lab=(status:string)=>({product:'P',status,basis:'b',flag:null,minAge:2,source:'https://www.ema.europa.eu/x'});
const ANSWER=(eti:string,rule='genotype-answer-v4')=>({rule,computedAt:'2026-12-04T16:50:00Z',alleles:[{id:540,legacyName:'L467F;F508del',sources:{}},{id:18,legacyName:'F508del',f508del:true,sources:{}}],
 regimens:[{id:'eti',name:'ETI',us:lab('eligible'),eu:lab(eti)},{id:'alyftrek',name:'Alyftrek',us:lab('eligible'),eu:lab('eligible')}],jurisdictionNote:'EU applies.',notice:'n'});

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
  const [c,old]=decodeCaseSummaries(LIST);
  expect(c).toMatchObject({id:'4',caseCode:'TEST-ONE',allele1Id:'540',ruleVersion:'genotype-answer-v4',eu:{eti:'eligible',lumacaftor_ivacaftor:'check'}});
  expect(old).toMatchObject({id:'2',ruleVersion:'original-ef2d371',eu:null});
 });
 it('opens a case with the answer frozen at saving and today\'s answer beside it',()=>{
  const c=decodeSavedCase({id:4,caseCode:'TEST-ONE',note:null,savedAt:'2026-12-04T16:49:59Z',author:'A',ruleVersion:'genotype-answer-v4',
   answer:ANSWER('not_eligible'),retired:null,current:ANSWER('eligible'),changed:true});
  expect(c.answer?.regimens[0]?.eu.status).toBe('not_eligible');
  expect(c.current.regimens[0]?.eu.status).toBe('eligible');
  expect(c.changed).toBe(true);
 });
 it('refuses a frozen answer whose rule is not the one recorded with the case',()=>{
  expect(()=>decodeSavedCase({id:4,caseCode:null,note:null,savedAt:'x',author:'A',ruleVersion:'genotype-answer-v4',
   answer:ANSWER('eligible','genotype-answer-v3'),retired:null,current:ANSWER('eligible'),changed:false})).toThrow();
 });
 it('labels a case saved under the retired original rules',()=>{
  const c=decodeSavedCase({id:2,caseCode:'MDT-0001',note:null,savedAt:'2026-11-29T11:18:23Z',author:'A',ruleVersion:'original-ef2d371',answer:null,
   retired:{rule:'original-ef2d371',label:'✓ Trikafta candidate',eligible:['Trikafta (ETI)'],summary:'Original rules.'},current:ANSWER('eligible'),changed:true});
  expect(c.answer).toBeNull();
  expect(c.retired).toMatchObject({rule:'original-ef2d371',label:'✓ Trikafta candidate',eligible:['Trikafta (ETI)']});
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

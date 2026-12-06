import {describe,expect,it,vi} from 'vitest';
import {caseInputProblem,createGenotypeCaseClient,decodeCaseNotices,decodeCaseSummaries,decodeSavedCase} from './genotypeCases';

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

describe('case watch notices',()=>{
 // Real notice from the first case-watch run (7 Dec 2026): a case saved under rule v4, re-answered under v8.
 const LIVE=[{id:1,caseId:2,caseCode:null,alleles:['F508del','G551D'],detectedAt:'2026-12-07T00:10:00+00:00',since:'saved',ruleFrom:'genotype-answer-v4',ruleTo:'genotype-answer-v8',seen:false,
  changes:[{regimen:'tezacaftor_ivacaftor',role:'us',from:'check',to:'eligible',product:'Symdeko',basis:'Allele 2 is G551D, listed among the responsive mutations in the label (label of 21 Aug 2026).',source:'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=210491'}]}];
 it('decodes the live notice',()=>{
  const [n]=decodeCaseNotices(LIVE);
  expect(n).toMatchObject({id:'1',caseId:'2',since:'saved',ruleFrom:'genotype-answer-v4',ruleTo:'genotype-answer-v8'});
  expect(n!.changes[0]).toMatchObject({regimen:'tezacaftor_ivacaftor',role:'us',from:'check',to:'eligible'});
  expect(n!.changes[0]!.source).toContain('accessdata.fda.gov');
 });
 it('drops unofficial links and malformed changes, and refuses non-lists',()=>{
  const [n]=decodeCaseNotices([{...LIVE[0],changes:[{...LIVE[0]!.changes[0],source:'https://example.org/x'},{regimen:'eti',role:'xx',from:'a',to:'b'}]}]);
  expect(n!.changes).toHaveLength(1);expect(n!.changes[0]!.source).toBeNull();
  expect(decodeCaseNotices([{...LIVE[0],changes:[]}])).toEqual([]);
  expect(()=>decodeCaseNotices({})).toThrow();
 });
 it('lists and marks notices through the member endpoints',async()=>{
  const calls:{url:string;body:unknown}[]=[];
  const t=(async(u:string,i:RequestInit)=>{calls.push({url:u,body:JSON.parse(String(i.body))});return new Response(JSON.stringify(u.endsWith('nfq_case_notices')?LIVE:1),{status:200});}) as unknown as typeof fetch;
  const c=createGenotypeCaseClient({endpoint:'https://x.supabase.co',publishableKey:'pk',enabled:true},{getAccessToken:async()=>'tok'},t);
  expect((await c.notices())).toHaveLength(1);
  expect(await c.markSeen(['1','bad'])).toBe(1);
  expect(calls.map(x=>x.url.split('/').pop())).toEqual(['nfq_case_notices','nfq_case_notice_seen']);
  expect(calls[1]!.body).toEqual({p_ids:[1]});
 });
});

import {describe,expect,it,vi} from 'vitest';
import {cleanProps,createUsageTracker,notationOnly,routePattern} from './usage';
import {createAccessRequestAdminClient,decodeAccessRequests,submitAccessRequest,validateAccessRequest,type AccessRequestInput} from './accessRequests';
import {decodeUsageSettings} from './usageAdmin';

const cfg={endpoint:'https://x.supabase.co',publishableKey:'pk',enabled:true};
type Call={url:string;init:RequestInit};
function fakeFetch(answers:Record<string,unknown>){
 const calls:Call[]=[];
 const f=(async(u:string,init:RequestInit)=>{calls.push({url:u,init});const fn=new URL(u).pathname.split('/').pop()!;
  return new Response(JSON.stringify(answers[fn]??null),{status:200});}) as unknown as typeof fetch;
 return {f,calls};
}

describe('usage tracker',()=>{
 it('stays inert when the administrator has not switched it on: one config check, nothing else',async()=>{
  const {f,calls}=fakeFetch({nfq_usage_config:{enabled:false}});
  const t=createUsageTracker({endpoint:cfg.endpoint,publishableKey:'pk',getToken:async()=>null,transport:f});
  t.track('session_start');
  await t.start();
  t.track('page_view',{route:'/variants'});await t.flush();
  expect(t.phase()).toBe('off');
  expect(calls.map(c=>new URL(c.url).pathname)).toEqual(['/rest/v1/rpc/nfq_usage_config']);
 });
 it('never contacts the server when the browser sends Global Privacy Control',async()=>{
  const {f,calls}=fakeFetch({nfq_usage_config:{enabled:true}});
  const t=createUsageTracker({endpoint:cfg.endpoint,publishableKey:'pk',getToken:async()=>null,transport:f,privacySignal:true});
  await t.start();t.track('page_view');await t.flush();
  expect(calls).toHaveLength(0);
 });
 it('when on, sends clean batched events with the session token and stops if switched off meanwhile',async()=>{
  vi.useFakeTimers();
  const {f,calls}=fakeFetch({nfq_usage_config:{enabled:true},nfq_usage_record:{enabled:false,accepted:0}});
  const t=createUsageTracker({endpoint:cfg.endpoint,publishableKey:'pk',getToken:async()=>'tok',transport:f,sessionKey:'11111111-1111-4111-8111-111111111111'});
  t.track('session_start');
  await t.start();
  t.track('page_view',{route:'/reports/source-divergence/:id(\\d+)',variantId:'abc',props:{kind:'Batch',nested:{x:1},n:3}});
  await t.flush();
  const post=calls.filter(c=>c.url.endsWith('nfq_usage_record'));
  expect(post.length).toBeGreaterThan(0);
  const body=JSON.parse(String(post.at(-1)!.init.body));
  expect(body.p_session).toBe('11111111-1111-4111-8111-111111111111');
  expect(JSON.stringify(body.p_events)).toContain('"route":"/reports/source-divergence/:id"');
  expect(JSON.stringify(body.p_events)).not.toContain('nested');
  expect((post.at(-1)!.init.headers as Record<string,string>).Authorization).toBe('Bearer tok');
  expect(t.phase()).toBe('off');
  vi.useRealTimers();
 });
 it('keeps only router patterns, small props and notation-like search text',()=>{
  expect(routePattern('/variants/:id')).toBe('/variants/:id');
  expect(routePattern('/variants/18?q=x')).toBeUndefined();
  expect(cleanProps({a:'x',b:1,c:true,d:{},e:'y'.repeat(81)})).toEqual({a:'x',b:1,c:true});
  expect(notationOnly('c.1521_1523delCTT')).toBe('c.1521_1523delCTT');
  expect(notationOnly('F508del')).toBe('F508del');
  expect(notationOnly('Maria Lopez')).toBeNull();
  expect(notationOnly('garcia')).toBeNull();
 });
});

describe('access requests',()=>{
 const ok:AccessRequestInput={email:'Ana@Uni.EDU',fullName:'Ana Ruiz',institution:'Universidad X',purpose:'Comparing CFTR class II variant responses in cohort data.',capability:'read',language:'es'};
 it('validates like the database does',()=>{
  expect(validateAccessRequest(ok)).toEqual({});
  const bad=validateAccessRequest({...ok,email:'nope',purpose:'x'.repeat(1201),orcid:'1234'});
  expect(Object.keys(bad).sort()).toEqual(['email','orcid','purpose']);
 });
 it('treats the research purpose as optional: empty is sent as null',async()=>{
  expect(validateAccessRequest({...ok,purpose:''})).toEqual({});
  expect(validateAccessRequest({...ok,purpose:'short'})).toEqual({});
  const {f,calls}=fakeFetch({nfq_access_request_submit:{received:true}});
  await submitAccessRequest(cfg,{...ok,purpose:'   '},f);
  expect(JSON.parse(String(calls[0]!.init.body)).p_purpose).toBeNull();
 });
 it('submits normalised fields anonymously and maps rate limits',async()=>{
  const {f,calls}=fakeFetch({nfq_access_request_submit:{received:true}});
  await submitAccessRequest(cfg,{...ok,orcid:'0000-0002-1825-009x'},f);
  const body=JSON.parse(String(calls[0]!.init.body));
  expect(body).toMatchObject({p_email:'ana@uni.edu',p_orcid:'0000-0002-1825-009X',p_language:'es',p_capability:'read'});
  expect((calls[0]!.init.headers as Record<string,string>).Authorization).toBe('Bearer pk');
  const busy=(async()=>new Response('{"code":"53400"}',{status:400})) as unknown as typeof fetch;
  await expect(submitAccessRequest(cfg,ok,busy)).rejects.toMatchObject({kind:'busy'});
 });
 it('decodes the admin list, drops malformed rows, and sends decisions with the admin token',async()=>{
  const row={id:4,email:'ana@uni.edu',fullName:'Ana Ruiz',institution:'Uni',purpose:'p'.repeat(30),capability:'contribute',status:'pending',createdAt:'2026-11-30T10:00:00Z',orcid:'bad',hasAccount:false};
  const list=decodeAccessRequests([row,{...row,capability:'admin'}]);
  expect(list).toHaveLength(1);expect(list[0]!.orcid).toBeNull();
  // A request without a research purpose (optional since Dec 2026) is kept, with purpose null.
  const noPurpose=decodeAccessRequests([{...row,purpose:null}]);
  expect(noPurpose).toHaveLength(1);expect(noPurpose[0]!.purpose).toBeNull();
  const {f,calls}=fakeFetch({nfq_access_request_decide:{id:4}});
  await createAccessRequestAdminClient(cfg,{getAccessToken:async()=>'adm'},f).decide(4,'declined','Out of scope');
  expect(JSON.parse(String(calls[0]!.init.body))).toEqual({p_id:4,p_decision:'declined',p_note:'Out of scope'});
  await expect(createAccessRequestAdminClient(cfg,{getAccessToken:async()=>null},f).list('pending')).rejects.toMatchObject({kind:'forbidden'});
 });
 it('decodes usage settings',()=>{
  expect(decodeUsageSettings({enabled:false,retentionDays:395,events:0,history:[{at:'2026-11-30T10:00:00Z',enabled:true},{bad:1}]}))
   .toMatchObject({enabled:false,retentionDays:395,history:[{enabled:true}]});
  expect(()=>decodeUsageSettings({})).toThrow();
 });
});

import {describe,expect,it} from 'vitest';
import {createEvidencePubTypeClient,EvidenceGradeError} from './evidencePubTypes';
const cfg={endpoint:'https://grade.supabase.co',publishableKey:'sb_publishable_x',enabled:true};
const session=(t:string|null)=>({getAccessToken:async()=>t});
const reply=(status:number,body:unknown)=>async()=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});

describe('evidence publication-type recording',()=>{
 it('posts trimmed types to the member RPC and decodes the regrade',async()=>{
  let sent:{url:string;body:unknown;auth:string|null}|null=null;
  const transport=(async(url:string,init:RequestInit)=>{
   sent={url,body:JSON.parse(String(init.body)),auth:new Headers(init.headers).get('Authorization')};
   return new Response(JSON.stringify({id:7,design:'randomized_trial',grade:'high',basis:'pubmed_pubtype',rule_version:'evidence-design-v1'}),{status:200});
  }) as unknown as typeof fetch;
  const c=await createEvidencePubTypeClient(cfg,session('tok'),transport).record(7,[' Randomized Controlled Trial ','Journal Article']);
  expect(c).toEqual({design:'randomized_trial',grade:'high',basis:'pubmed_pubtype',ruleVersion:'evidence-design-v1'});
  expect(sent).toEqual({url:'https://grade.supabase.co/rest/v1/rpc/nfq_evidence_record_pubtypes',
   body:{p_link_id:7,p_pub_types:['Randomized Controlled Trial','Journal Article']},auth:'Bearer tok'});
 });
 it('requires a session and usable types before calling the network',async()=>{
  const never=(async()=>{throw new Error('called');}) as unknown as typeof fetch;
  await expect(createEvidencePubTypeClient(cfg,session(null),never).record(7,['Review'])).rejects.toMatchObject({kind:'forbidden'});
  await expect(createEvidencePubTypeClient(cfg,session('t'),never).record(7,['  '])).rejects.toMatchObject({kind:'invalid'});
 });
 it('maps database errors and rejects unverifiable responses',async()=>{
  const c=(s:number,b:unknown)=>createEvidencePubTypeClient(cfg,session('t'),reply(s,b) as unknown as typeof fetch);
  await expect(c(403,{code:'42501'}).record(7,['Review'])).rejects.toMatchObject({kind:'forbidden'});
  await expect(c(404,{code:'P0002'}).record(7,['Review'])).rejects.toMatchObject({kind:'not-found'});
  await expect(c(200,{id:8,design:'case_report',grade:'low',basis:'pubmed_pubtype',rule_version:'evidence-design-v1'}).record(7,['Case Reports']))
   .rejects.toBeInstanceOf(EvidenceGradeError);
 });
});

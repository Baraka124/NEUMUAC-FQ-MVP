import {describe,expect,it,vi} from 'vitest';
import {approvable,counts,createResponseEvidenceClient,decisionProblem,decodeQueue} from './responseEvidence';

const item=(o:Record<string,unknown>={})=>({id:1,source:'burgel_2024',locator:'Table 4',regimen:'eti',printedName:'G85E',group:'fda_approved',category:'responsive',n:null,complex:false,
 match:'catalogue',variant:{id:31,legacyName:'G85E',cdnaName:'c.254G>A'},suggested:null,status:'awaiting_review',note:null,reviewedAt:null,reviewedBy:null,...o});
const queue=(items:unknown[])=>({sources:[{key:'burgel_2024',title:'Burgel 2024',citation:'Lancet Respir Med 2024;12(11):888-900',url:'https://doi.org/10.1016/S2213-2600(24)00208-X'}],items});

describe('response evidence review',()=>{
 it('decodes the queue and rejects anything it cannot verify',()=>{
  const q=decodeQueue(queue([item(),item({id:2,printedName:'CFTRdele2-3',match:'suggested',variant:null,suggested:{id:29,legacyName:'CFTRdele2,3',cdnaName:null}})]));
  expect(q.items).toHaveLength(2);
  expect(q.items[1]!.suggested?.legacyName).toBe('CFTRdele2,3');
  expect(()=>decodeQueue(queue([item({category:'maybe'})]))).toThrow();
  expect(()=>decodeQueue(queue([item({status:'approved',variant:null})]))).toThrow();
  expect(decodeQueue({...queue([]),sources:[{key:'x',title:'x',citation:'x',url:'https://example.org'}]}).sources).toHaveLength(0);
 });
 it('only lets matched records be approved and asks for a note otherwise',()=>{
  const items=decodeQueue(queue([item(),item({id:2,match:'unmatched',variant:null})])).items;
  expect(approvable(items[0]!)).toBe(true);
  expect(approvable(items[1]!)).toBe(false);
  expect(decisionProblem('approved',[1],'',items)).toBeNull();
  expect(decisionProblem('approved',[1,2],'',items)).toMatch(/catalogue match/);
  expect(decisionProblem('approved',[2],'',items,29)).toBeNull();
  expect(decisionProblem('approved',[1,2],'',items,29)).toMatch(/one record/);
  expect(decisionProblem('rejected',[1],'',items)).toMatch(/note/);
  expect(decisionProblem('needs_change',[1],'wrong row',items)).toBeNull();
  expect(counts(items)).toEqual({awaiting_review:2,approved:0,rejected:0,needs_change:0});
 });
 it('sends decisions with the session token and checks the server count',async()=>{
  const transport=vi.fn(async(_u:string,init?:RequestInit)=>new Response(JSON.stringify({updated:JSON.parse(String(init?.body)).p_ids.length,decision:'approved'}),{status:200}));
  const c=createResponseEvidenceClient({endpoint:'https://x.supabase.co',publishableKey:'pk'} as never,{getAccessToken:async()=>'tok'},transport as unknown as typeof fetch);
  await expect(c.decide([1,2],'approved',null)).resolves.toBe(2);
  const [url,init]=transport.mock.calls[0]!;
  expect(url).toBe('https://x.supabase.co/rest/v1/rpc/nfq_response_evidence_decide');
  expect((init!.headers as Record<string,string>).Authorization).toBe('Bearer tok');
  expect(JSON.parse(String(init!.body))).toEqual({p_ids:[1,2],p_decision:'approved',p_note:null,p_variant:null});
  const short=createResponseEvidenceClient({endpoint:'https://x.supabase.co',publishableKey:'pk'} as never,{getAccessToken:async()=>'tok'},
   (async()=>new Response(JSON.stringify({updated:1}),{status:200})) as unknown as typeof fetch);
  await expect(short.decide([1,2],'approved',null)).rejects.toThrow(/every record/);
 });
});

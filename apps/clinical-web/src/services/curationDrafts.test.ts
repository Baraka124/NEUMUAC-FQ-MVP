import {describe,expect,it} from 'vitest';
import {createDraftClient,decodeDrafts} from './curationDrafts';

const draft={id:5,variantId:70,legacyName:'S549R',field:'cdna_name',category:'cdna_partial',currentValue:'c.1645A>C',
 proposedValue:'c.1645A>C|c.1647T>A|c.1647T>G',sourceReference:'CFTR2 release 30 Jan 2026',
 rationale:'CFTR2 (CFTR2 release 30 Jan 2026) lists 3 cDNA changes for S549R (c.1645A>C, c.1647T>A, c.1647T>G); the catalogue records only c.1645A>C.'};
const cfg={endpoint:'https://x.supabase.co',publishableKey:'pk',enabled:true};

describe('bot-drafted corrections',()=>{
 it('decodes drafts and counts, dropping malformed ones',()=>{
  const r=decodeDrafts({counts:{cdna_partial:22,alias_additions:53,bogus:1},drafts:[draft,{...draft,category:'publish_now'}]});
  expect(r.counts).toEqual({cdna_partial:22,alias_additions:53});
  expect(r.drafts).toHaveLength(1);
  expect(()=>decodeDrafts({})).toThrow();
 });
 it('adopts through the server (curator name comes from the session) and maps errors',async()=>{
  let body:unknown=null;
  const ok=(async(_u:string,i:RequestInit)=>{body=JSON.parse(String(i.body));return new Response('{"draftId":5,"proposalId":41}',{status:200});}) as unknown as typeof fetch;
  expect(await createDraftClient(cfg,{getAccessToken:async()=>'t'},ok).adopt(5)).toBe(41);
  expect(body).toEqual({p_id:5});
  const handled=(async()=>new Response('{"code":"P0002"}',{status:400})) as unknown as typeof fetch;
  await expect(createDraftClient(cfg,{getAccessToken:async()=>'t'},handled).adopt(5)).rejects.toMatchObject({kind:'not-open'});
  await expect(createDraftClient(cfg,{getAccessToken:async()=>null},ok).list(null,15,0)).rejects.toMatchObject({kind:'forbidden'});
 });
});

import {describe,it,expect,vi} from 'vitest';
import {
 canReadHeliosFindings,canReviewHeliosFindings,decodeFinding,decodeFindingsPage,decodeEvidence,decodeTrail,
 decodeCalibration,decisionProblem,createHeliosFindingsClient,HeliosFindingsError,type HeliosFinding
} from './heliosFindings';

const uuid='8ac7177e-4a91-4e69-a327-3709cb782117';
const config={endpoint:'https://example.supabase.co/',publishableKey:'sb_publishable_testkey',enabled:true};
const today='2026-11-25';
const row={
 id:301,itemType:'INTERNAL_LOGIC',priority:'URGENT',variantId:88,variantName:'711+3A->G',
 summary:"711+3A->G: FDA-approved for Trikafta — database says 'non_responsive'",reasoning:'Label lists the variant.',
 confidence:95,proposedField:'eti_prediction',proposedValue:'responsive',currentValue:'non_responsive',liveValue:'non_responsive',
 actionKind:'apply_change',evidence:[{pmid:'31147302',title:'A study',year:2019,journal:'JCF'}],scanSource:'SCHEDULED',
 status:'pending',deferredUntil:null,deferCount:0,createdAt:'2026-05-31T10:00:00+00:00',updatedAt:'2026-05-31T10:00:00.123456+00:00',
 claimedBy:null,claimedByMe:false,claimExpiresAt:null,reviewedBy:null,reviewedAt:null,reviewerNote:null
};
function session(user=uuid){
 return {state:{phase:'signed-in',userId:user},getAccessToken:vi.fn(async()=>'research-token')} as any;
}
function reply(status:number,body:unknown){
 return vi.fn(async()=>new Response(body===undefined?null:JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}));
}

describe('NFQ-022 HELIOS findings permissions',()=>{
 it('reads for any verified member, decides only as reviewer or administrator',()=>{
  const c={phase:'verified' as const,role:'contributor' as const};
  expect(canReadHeliosFindings(true,'signed-in',c)).toBe(true);
  expect(canReviewHeliosFindings(true,'signed-in',c)).toBe(false);
  expect(canReviewHeliosFindings(true,'signed-in',{phase:'verified',role:'reviewer'})).toBe(true);
  expect(canReadHeliosFindings(false,'signed-in',c)).toBe(false);
  expect(canReadHeliosFindings(true,'signed-out',c)).toBe(false);
  expect(canReadHeliosFindings(true,'signed-in',{phase:'unassigned',role:null})).toBe(false);
 });
});

describe('NFQ-022 HELIOS decoding',()=>{
 it('decodes a finding and normalises numeric identifiers',()=>{
  const f=decodeFinding(row);
  expect(f.id).toBe('301');expect(f.variantId).toBe('88');
  expect(f.evidence[0]).toMatchObject({pmid:'31147302',year:2019});
 });
 it('rejects unknown action kinds, statuses and bad identifiers',()=>{
  expect(()=>decodeFinding({...row,actionKind:'apply_anything'})).toThrow(HeliosFindingsError);
  expect(()=>decodeFinding({...row,status:'done'})).toThrow();
  expect(()=>decodeFinding({...row,id:'01'})).toThrow();
  expect(()=>decodeFinding({...row,confidence:140})).toThrow();
 });
 it('keeps evidence safe: references, objects summarised, free text bounded',()=>{
  expect(decodeEvidence([{location:'CHUAC',hitRate:100,missQueries:[]}]).note).toContain('hitRate: 100');
  expect(decodeEvidence(['plain note']).note).toBe('plain note');
  expect(decodeEvidence({pmid:'x',title:'T'}).refs[0].pmid).toBeNull();
  expect(decodeEvidence(null).refs).toHaveLength(0);
 });
 it('validates pages, duplicates and counts',()=>{
  const page=decodeFindingsPage({offset:0,total:1,counts:{INTERNAL_LOGIC:1},items:[row]},0);
  expect(page.total).toBe(1);expect(page.counts.INTERNAL_LOGIC).toBe(1);
  expect(()=>decodeFindingsPage({offset:25,total:1,counts:{},items:[row]},0)).toThrow();
  expect(()=>decodeFindingsPage({offset:0,total:2,counts:{},items:[row,row]},0)).toThrow();
  expect(()=>decodeFindingsPage({offset:0,total:-1,counts:{},items:[]},0)).toThrow();
 });
 it('decodes trail and calibration',()=>{
  expect(decodeTrail([{id:1,reviewId:301,action:'approved',by:'Dr A',role:'reviewer',variantName:'X',itemType:'INTERNAL_LOGIC',
   note:'Checked label',field:'eti_prediction',oldValue:'non_responsive',newValue:'responsive',at:'2026-11-25T20:00:00Z'}])).toHaveLength(1);
  expect(()=>decodeTrail([{id:1,action:'DROP TABLE',at:'2026-11-25T20:00:00Z'}])).toThrow();
  expect(decodeCalibration([{scanSource:'SCHEDULED',itemType:'INTERNAL_LOGIC',approved:3,rejected:1,deferred:0,superseded:2,pending:40,precision:0.75}])[0].precision).toBe(0.75);
  expect(()=>decodeCalibration([{scanSource:'S',itemType:'INTERNAL_LOGIC',approved:1,rejected:0,deferred:0,superseded:0,pending:0,precision:2}])).toThrow();
 });
});

describe('NFQ-023 HELIOS decision rules',()=>{
 const f=decodeFinding(row) as HeliosFinding;
 const note='Verified against the current Trikafta label.';
 it('requires authority source and tier to change a clinical field',()=>{
  expect(decisionProblem(f,{decision:'approved',note},today)).toMatch(/authority source/);
  expect(decisionProblem(f,{decision:'approved',note,authoritySource:'FDA Trikafta label 2024'},today)).toMatch(/evidence tier/);
  expect(decisionProblem(f,{decision:'approved',note,authoritySource:'FDA Trikafta label 2024',evidenceTier:'fda_approved'},today)).toBeNull();
  expect(decisionProblem(f,{decision:'approved',note,authoritySource:'FDA Trikafta label 2024',evidenceTier:'frt_assay'},today)).toMatch(/evidence tier/);
 });
 it('blocks approval when the record changed after the finding',()=>{
  const stale=decodeFinding({...row,liveValue:'unknown'});
  expect(decisionProblem(stale,{decision:'approved',note,authoritySource:'FDA Trikafta label 2024',evidenceTier:'fda_approved'},today)).toMatch(/Revalidate/);
  expect(decisionProblem(stale,{decision:'rejected',note},today)).toBeNull();
 });
 it('needs a real note and a future defer date',()=>{
  expect(decisionProblem(f,{decision:'rejected',note:'short'},today)).toMatch(/15–900/);
  expect(decisionProblem(f,{decision:'deferred',note,deferUntil:today},today)).toMatch(/future date/);
  expect(decisionProblem(f,{decision:'deferred',note,deferUntil:'2026-12-31'},today)).toBeNull();
  expect(decisionProblem(decodeFinding({...row,status:'approved'}),{decision:'rejected',note},today)).toMatch(/already/);
 });
 it('informational findings never require a source',()=>{
  const info=decodeFinding({...row,itemType:'NEW_EVIDENCE',actionKind:'acknowledge',proposedField:null,proposedValue:null,currentValue:null,liveValue:null});
  expect(decisionProblem(info,{decision:'approved',note},today)).toBeNull();
 });
});

describe('NFQ-022/023 HELIOS client',()=>{
 it('sends the queue request with the session token and decodes the page',async()=>{
  const t=reply(200,{offset:0,total:1,counts:{INTERNAL_LOGIC:1},items:[row]});
  const client=createHeliosFindingsClient(config,session(),t as any);
  const page=await client.list({status:'pending',itemType:null,priority:null,offset:0});
  expect(page.items[0].id).toBe('301');
  const [url,init]=(t.mock.calls[0] as any);
  expect(url).toBe('https://example.supabase.co/rest/v1/rpc/nfq_helios_queue');
  expect(init.headers.Authorization).toBe('Bearer research-token');
  expect(JSON.parse(init.body)).toMatchObject({p_status:'pending',p_limit:25,p_offset:0});
 });
 it('never sends a reviewer name and passes the optimistic version',async()=>{
  const t=reply(200,{id:301,status:'approved',applied:true});
  const client=createHeliosFindingsClient(config,session(),t as any);
  const out=await client.decide(decodeFinding(row),{decision:'approved',note:'Verified against the current Trikafta label.',
   authoritySource:'FDA Trikafta label 2024',evidenceTier:'fda_approved'},today);
  expect(out.applied).toBe(true);
  const body=JSON.parse((t.mock.calls[0] as any)[1].body);
  expect(body).toMatchObject({p_item_id:'301',p_expected_updated_at:row.updatedAt,p_evidence_tier:'fda_approved'});
  expect(JSON.stringify(body)).not.toMatch(/clinician|reviewer_name/);
 });
 it('closes the contradicted findings in one call and refuses an unconfirmed answer',async()=>{
  const t=reply(200,{closed:254,skipped:0});
  const client=createHeliosFindingsClient(config,session(),t as any);
  await expect(client.closeContradicted()).resolves.toEqual({closed:254,skipped:0});
  expect((t.mock.calls[0] as any)[0]).toBe('https://example.supabase.co/rest/v1/rpc/nfq_helios_close_contradicted');
  expect(JSON.stringify(JSON.parse((t.mock.calls[0] as any)[1].body))).not.toMatch(/reviewer|clinician/);
  await expect(createHeliosFindingsClient(config,session(),reply(200,{closed:'all'}) as any).closeContradicted()).rejects.toMatchObject({kind:'uncertain'});
 });
 it('maps server codes to actionable errors',async()=>{
  for(const [code,kind] of [['40001','changed'],['55P03','claimed'],['42501','not-authorized'],['22023','invalid']] as const){
   const client=createHeliosFindingsClient(config,session(),reply(400,{code,message:'x'}) as any);
   await expect(client.claim(decodeFinding(row))).rejects.toMatchObject({kind});
  }
 });
 it('refuses to act without a signed-in subject and detects account switches',async()=>{
  const signedOut={state:{phase:'signed-out',userId:null},getAccessToken:vi.fn()} as any;
  await expect(createHeliosFindingsClient(config,signedOut,reply(200,{}) as any).revalidate()).rejects.toMatchObject({kind:'not-authorized'});
  const s=session();
  const t=vi.fn(async()=>{s.state.userId='d71e38b6-3be3-426a-97a2-81b4cf4606b2';return new Response('3',{status:200});});
  await expect(createHeliosFindingsClient(config,s,t as any).revalidate()).rejects.toMatchObject({kind:'uncertain'});
 });
 it('treats an unconfirmed decision as uncertain',async()=>{
  const client=createHeliosFindingsClient(config,session(),reply(200,{id:999,status:'approved',applied:false}) as any);
  await expect(client.decide(decodeFinding(row),{decision:'rejected',note:'Label does not include this variant.'},today))
   .rejects.toMatchObject({kind:'uncertain'});
 });
});

import {decodeVerification} from './heliosFindings';
describe('HELIOS helper verification',()=>{
 it('reads the verdict and the per-source checks, dropping malformed checks',()=>{
  const v=decodeVerification({findingId:116,verdict:'contradicted',reason:'Contradicted by Burgel 2025 (class I).',computedAt:'2026-12-03T13:00:00Z',
   checks:[{source:'FDA Trikafta Table 6',date:'rev. 03/2026',says:'Not listed.',stance:'silent'},
    {source:'Burgel 2025 (class I)',date:'2025',says:'Exceptional class I, no ETI data.',stance:'contradicts'},
    {source:'x',says:'bad',stance:'maybe'}]},'116');
  expect(v.verdict).toBe('contradicted');
  expect(v.checks.map(c=>c.stance)).toEqual(['silent','contradicts']);
 });
 it('refuses a verification for another finding or an unknown verdict',()=>{
  expect(()=>decodeVerification({findingId:117,verdict:'supported',reason:'r',checks:[]},'116')).toThrow();
  expect(()=>decodeVerification({findingId:116,verdict:'probably',reason:'r',checks:[]},'116')).toThrow();
 });
});

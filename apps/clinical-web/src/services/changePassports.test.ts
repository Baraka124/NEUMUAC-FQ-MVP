import {describe,expect,it,vi} from 'vitest';
import {decodeReferenceCheck,runLine,affectedLine,changePassportDocument,ChangePassportError,decideChangePassport,decodePassportList,decodeShared,fetchChangePassports,isSharedPassport,sourceLine} from './changePassports';

const SHARED={schema:'nfq-change-passport-1',passportId:2,effectiveOn:'2026-12-04',significance:'answer',
 headline:'22 variants named in the EU Alyftrek product information are now within the EU label for ETI and Alyftrek',
 summary:'Table 4 of the EU Alyftrek product information names variants as responsive.',
 before:'For these 22 variants the EU answer was "Cannot be decided" for 21.',after:'All 22 are now "Within the label".',
 concerns:[{label:'Variants named in EU Alyftrek Table 4 (22)',variants:'711+3A->G, E831X'}],
 impact:[{regimenId:'eti',role:'eu',before:'Cannot be decided (21) · Outside the label (E831X)',after:'Within the label (22)'},
  {regimenId:'alyftrek',role:'sns',before:'Not financed for this genotype',after:'Follows the EU answer'},{regimenId:'unknown',role:'eu',before:'x',after:'y'}],
 action:'Review decisions made before 4 December 2026.',ruleFrom:'genotype-answer-v4',ruleTo:'genotype-answer-v5',supersedes:null,
 sources:[{key:'ema_alyftrek',title:'Alyftrek product information (EU)',issuer:'EMA',url:'https://www.ema.europa.eu/en/medicines/human/EPAR/alyftrek',
  revision:'VR/0000332466',issuedOn:'2026-07-23',issuedYear:2026,issuedText:'revised 23 Jul 2026',checkedOn:'2026-12-04'}]};
const ROW={...SHARED,status:'draft',createdAt:'2026-12-04T21:00:00Z',decidedAt:null,decidedBy:null,decisionNote:null,documentCode:null,
 correctiveActionId:14,affected:{savedCases:2,validationCases:0,issuedDocuments:1}};

describe('change passports',()=>{
 it('decodes the shared copy and drops unknown medicines',()=>{
  const p=decodeShared(SHARED);
  expect(p.impact.map(i=>i.regimenId)).toEqual(['eti','alyftrek']);
  expect(p.sources[0]!.issuedText).toBe('revised 23 Jul 2026');
  expect(isSharedPassport(SHARED)).toBe(true);expect(isSharedPassport({blocks:[]})).toBe(false);
 });
 it('refuses a passport without sources or with a non-https source',()=>{
  expect(()=>decodeShared({...SHARED,sources:[]})).toThrow(ChangePassportError);
  expect(()=>decodeShared({...SHARED,sources:[{...SHARED.sources[0],url:'http://x'}]})).toThrow();
 });
 it('keeps case counts on the review page only',()=>{
  const l=decodePassportList({open:1,passports:[ROW]});
  expect(l.open).toBe(1);
  expect(affectedLine(l.passports[0]!.affected!)).toBe('2 saved cases, 1 issued document recorded before the change');
  const doc=JSON.stringify(changePassportDocument(l.passports[0]!));
  expect(doc).not.toContain('saved case');
  expect(doc).toContain('EMA · revised 23 Jul 2026 (VR/0000332466) · checked 4 Dec 2026');
  expect(doc).toContain('Within the label (22)');
  expect(doc).toContain('Spain · SNS');
 });
 it('shows the date of the information before the date it was checked',()=>{
  expect(sourceLine({...decodeShared(SHARED).sources[0]!,issuedText:'label of 2024 (supplement 018)',revision:'S-018'})).toBe('EMA · label of 2024 (supplement 018) · checked 4 Dec 2026');
 });
 it('asks for a reason before dismissing, and records the decision under the session',async()=>{
  const session={getAccessToken:async()=>'tok'};const cfg={endpoint:'https://x.supabase.co',publishableKey:'pk'} as never;
  const t=vi.fn(async()=>new Response(JSON.stringify({id:2,status:'approved',documentCode:'ABCD-EFGH-JKLM'}),{status:200}));
  await expect(decideChangePassport(cfg,session,2,'dismissed','  ',t as never)).rejects.toThrow('Say why');
  expect(t).not.toHaveBeenCalled();
  expect(await decideChangePassport(cfg,session,2,'approved','',t as never)).toEqual({status:'approved',documentCode:'ABCD-EFGH-JKLM',firstSignoff:false});
  const [url,init]=t.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://x.supabase.co/rest/v1/rpc/nfq_change_passport_decide');
  expect(JSON.parse(init.body as string)).toEqual({p_id:2,p_decision:'approved',p_note:null});
  expect((init.headers as Record<string,string>).Authorization).toBe('Bearer tok');
 });
 it('records a first approval as 1 of 2 and keeps the passport a draft',async()=>{
  const session={getAccessToken:async()=>'tok'};const cfg={endpoint:'https://x.supabase.co',publishableKey:'pk'} as never;
  const t=vi.fn(async()=>new Response(JSON.stringify({id:2,status:'draft',signoff:'first'}),{status:200}));
  expect(await decideChangePassport(cfg,session,2,'approved','',t as never)).toEqual({status:'draft',documentCode:null,firstSignoff:true});
  const l=decodePassportList({open:1,passports:[{...ROW,status:'draft',decidedAt:null,decidedBy:null,documentCode:null,firstApproval:{by:'Dr A',at:'2026-12-05T10:00:00Z',mine:true,note:null}}]});
  expect(l.passports[0]!.firstApproval).toEqual({by:'Dr A',at:'2026-12-05T10:00:00Z',mine:true,note:null});
  expect(decodePassportList({open:0,passports:[ROW]}).passports[0]!.firstApproval).toBeNull();
 });
 it('reports a forbidden role plainly',async()=>{
  const t=vi.fn(async()=>new Response(JSON.stringify({code:'42501',message:'x'}),{status:403}));
  await expect(fetchChangePassports({endpoint:'https://x.supabase.co',publishableKey:'pk'} as never,{getAccessToken:async()=>'tok'},t as never)).rejects.toThrow('reviewers and administrators');
 });
 it('describes each run of the before-and-after check in plain words',()=>{
  const c=decodeReferenceCheck({genotypes:6513,runs:[
   {id:3,startedAt:'2026-12-05T02:23:00Z',finishedAt:'2026-12-05T02:35:00Z',reason:'nightly',total:6513,checked:6513,added:2,changed:14,passportId:4,rule:'genotype-answer-v6'},
   {id:2,startedAt:'2026-12-04T22:00:00Z',finishedAt:null,reason:'request',total:6513,checked:1800,added:0,changed:0,passportId:null,rule:'genotype-answer-v5'},
   {id:1,startedAt:'2026-12-04T20:31:00Z',finishedAt:'2026-12-04T20:43:00Z',reason:'baseline',total:6513,checked:6513,added:6513,changed:0,passportId:null,rule:'genotype-answer-v5'},
   {id:9,reason:'other'}]});
  expect(c.runs).toHaveLength(3);
  expect(runLine(c.runs[0]!)).toBe('Nightly check: 6513 genotypes, 14 with a different answer (passport 4), 2 new.');
  expect(runLine(c.runs[1]!)).toBe('Check on request: 1800 of 6513 genotypes so far.');
  expect(runLine(c.runs[2]!)).toBe('Reference recorded: 6513 genotypes under genotype-answer-v5.');
 });
});

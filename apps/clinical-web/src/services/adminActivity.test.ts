import {describe,expect,it,vi} from 'vitest';
import {createAdminActivityClient,decodeAdminActivity} from './adminActivity';

const PAYLOAD={since:'2026-11-05T00:00:00Z',
 documents:[{code:'QQK7-FJZ6-ZXQE',kind:'Genotype answer',title:'F508del / G551D',issuedAt:'2026-12-03T09:26:40Z',issuedBy:'Baraka Laiza'},{code:'',kind:'x',title:'y',issuedAt:'z'}],
 events:[{at:'2026-12-05T15:55:43+00:00',kind:'database',title:'Database change applied: nfq_admin_activity',detail:null,by:null},
  {at:'2026-12-05T12:25:00+00:00',kind:'reference',title:'Reference check 7 finished (request)',detail:'6513 of 6513 genotypes checked',by:null},
  {at:'2026-12-05T12:00:00+00:00',kind:'unknown',title:'dropped'}]};

describe('admin activity',()=>{
 it('keeps complete documents and known event kinds only',()=>{
  const a=decodeAdminActivity(PAYLOAD);
  expect(a.documents).toEqual([{code:'QQK7-FJZ6-ZXQE',kind:'Genotype answer',title:'F508del / G551D',issuedAt:'2026-12-03T09:26:40Z',issuedBy:'Baraka Laiza'}]);
  expect(a.events.map(e=>e.kind)).toEqual(['database','reference']);
  expect(a.events[1]!.detail).toBe('6513 of 6513 genotypes checked');
 });
 it('refuses a payload it cannot verify',()=>{
  expect(()=>decodeAdminActivity({documents:'no'})).toThrow('could not be verified');
 });
 it('asks the server for the chosen period and reports a missing role plainly',async()=>{
  const cfg={endpoint:'https://x.supabase.co',publishableKey:'pk'} as never;const session={getAccessToken:async()=>'tok'};
  const ok=vi.fn(async(_u:string,init:RequestInit)=>{expect(JSON.parse(String(init.body))).toEqual({p_days:30});return new Response(JSON.stringify(PAYLOAD),{status:200});});
  expect((await createAdminActivityClient(cfg,session,ok as never).load(30)).documents.length).toBe(1);
  const no=vi.fn(async()=>new Response(JSON.stringify({code:'42501'}),{status:403}));
  await expect(createAdminActivityClient(cfg,session,no as never).load(30)).rejects.toThrow('Administrator access is required.');
 });
});

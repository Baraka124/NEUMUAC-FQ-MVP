import {describe,expect,it,vi} from 'vitest';
import {dayText,decodeFreshness,fetchFreshness,freshnessText} from './sourceFreshness';

const kaftrio={key:'ema_kaftrio',title:'Kaftrio product information (EU)',issuer:'EMA',kind:'regulatory',url:'https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio',
 revision:'VR/0000333715',issuedOn:'2026-03-18',issuedYear:2026,issuedText:'revised 18 Mar 2026',checkedOn:'2026-12-04',recheckDays:30,overdue:false,regimenId:'eti',role:'eu'};
const orkambiUs={...kaftrio,key:'fda_orkambi',issuer:'FDA',revision:'S-018',issuedOn:null,issuedYear:2024,issuedText:'label of 2024 (supplement 018)',regimenId:'lumacaftor_ivacaftor',role:'us',overdue:true,checkedOn:'2026-10-01'};
const burgel={...kaftrio,key:'burgel_2025',kind:'publication',issuer:'eClinicalMedicine 2025;88:103476',revision:null,issuedOn:null,issuedYear:2025,issuedText:'published 2025',regimenId:null,role:null};

describe('source freshness',()=>{
 it('decodes and finds the source of each decision',()=>{
  const f=decodeFreshness([kaftrio,orkambiUs,burgel]);
  expect(f.all).toHaveLength(3);
  expect(f.get('eti','eu')?.key).toBe('ema_kaftrio');
  expect(f.get('lumacaftor_ivacaftor','us')?.issuedYear).toBe(2024);
  expect(f.get('eti','us')).toBeUndefined();
  expect(f.byKey.get('burgel_2025')?.regimenId).toBeNull();
 });
 it('drops rows that cannot be trusted',()=>{
  expect(()=>decodeFreshness([{...kaftrio,url:'http://x'},{...kaftrio,issuedYear:1800},{...kaftrio,checkedOn:'4 Dec'},{...kaftrio,kind:'blog'}])).toThrow();
  expect(()=>decodeFreshness({})).toThrow();
  expect(decodeFreshness([{...kaftrio,regimenId:'unknown'}]).all[0]!.regimenId).toBeNull();
 });
 it('puts the date of the information first, then the check',()=>{
  const f=decodeFreshness([kaftrio,orkambiUs,burgel]);
  expect(freshnessText(f.byKey.get('ema_kaftrio')!)).toBe('EMA · revised 18 Mar 2026 (VR/0000333715) · checked 4 Dec 2026');
  expect(freshnessText(f.byKey.get('fda_orkambi')!)).toBe('FDA · label of 2024 (supplement 018) · checked 1 Oct 2026 · recheck overdue');
  expect(freshnessText(f.byKey.get('burgel_2025')!)).toBe('eClinicalMedicine 2025;88:103476 · published 2025 · checked 4 Dec 2026');
  expect(dayText('2009-06-19')).toBe('19 Jun 2009');
 });
 it('says when a newer revision was found and is under review',()=>{
  const f=decodeFreshness([{...kaftrio,key:'ema_kalydeco',revision:'WS2551',issuedText:'revised 4 Apr 2025',pending:{value:'PSUR/0000344411',issuedOn:'2026-12-02'}}]);
  expect(freshnessText(f.all[0]!)).toBe('EMA · revised 4 Apr 2025 (WS2551) · checked 4 Dec 2026 · newer revision found (2 Dec 2026), under review');
  expect(decodeFreshness([{...kaftrio,pending:{value:''}}]).all[0]!.pending).toBeNull();
 });
 it('reads the public function without credentials',async()=>{
  const t=vi.fn(async()=>new Response(JSON.stringify([kaftrio]),{status:200}));
  const f=await fetchFreshness({endpoint:'https://x.supabase.co',publishableKey:'pk'} as never,undefined,t as never);
  expect(f.all).toHaveLength(1);
  const [url,init]=t.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://x.supabase.co/rest/v1/rpc/nfq_source_freshness');
  expect(init.credentials).toBe('omit');
 });
});

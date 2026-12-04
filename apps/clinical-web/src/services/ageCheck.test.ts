import {describe,expect,it,vi} from 'vitest';
import {ageLabel,ageLine,decodeAgeCheck,fetchAgeCheck,toMonths} from './ageCheck';

// Live answers of public.nfq_age_check, 4 Dec 2026.
const row=(regimenId:string,euFromMonths:number,euAge:string,snsAge:string,snsFromMonths:number,snsToMonths:number|null,text:string|null)=>({regimenId,euFromMonths,euAge,snsAge,snsFromMonths,snsToMonths,
 formulation:text?{text,source:'EMA product information',url:'https://www.ema.europa.eu/en/medicines/human/EPAR/kalydeco'}:null});
const AT_3_MONTHS=[row('eti',24,'below','below',24,null,null),row('ivacaftor',1,'within','below',4,null,'Kalydeco granules, 3 kg to under 25 kg; dose by age and weight (SmPC 4.2).')];
const AT_150_MONTHS=[row('lumacaftor_ivacaftor',12,'within','above',12,144,'Orkambi tablets every 12 hours; dose by age (SmPC 4.2).')];

describe('age check',()=>{
 it('reads the age as years and months, and refuses what is not an age',()=>{
  expect(toMonths('2','6')).toBe(30);expect(toMonths('','3')).toBe(3);expect(toMonths('12','')).toBe(144);
  expect(toMonths('','')).toBeNull();expect(toMonths('2','12')).toBeNull();expect(toMonths('-1','0')).toBeNull();expect(toMonths('2.5','0')).toBeNull();
  expect(ageLabel(3)).toBe('3 months');expect(ageLabel(30)).toBe('2 years 6 months');expect(ageLabel(12)).toBe('1 year');
 });
 it('an infant within the EU age but before the Spanish financing is told both',()=>{
  const m=decodeAgeCheck(AT_3_MONTHS);
  expect(ageLine(m.get('ivacaftor')!,'eligible',3)).toEqual({tone:'maybe',
   text:'At 3 months: within the authorised age. Kalydeco granules, 3 kg to under 25 kg; dose by age and weight (SmPC 4.2). Not yet in the SNS financing (from 4 months).'});
  expect(ageLine(m.get('eti')!,'eligible',3)).toEqual({tone:'no',text:'At 3 months: below the authorised age (from 2 years).'});
 });
 it('Orkambi past the Spanish financing window at 12 years 6 months',()=>{
  const m=decodeAgeCheck(AT_150_MONTHS);
  expect(ageLine(m.get('lumacaftor_ivacaftor')!,'eligible',150).text).toBe('At 12 years 6 months: within the authorised age. Orkambi tablets every 12 hours; dose by age (SmPC 4.2). Past the SNS financing window (up to 11 years 11 months).');
 });
 it('does not call a genotype that is outside the label eligible because of the age',()=>{
  expect(ageLine(decodeAgeCheck(AT_150_MONTHS).get('lumacaftor_ivacaftor')!,'not_eligible',150).tone).toBe('maybe');
 });
 it('sends only the age in months, never anything else',async()=>{
  const t=vi.fn(async()=>new Response(JSON.stringify(AT_3_MONTHS),{status:200}));
  await fetchAgeCheck({endpoint:'https://p.supabase.co',publishableKey:'k'} as never,3,undefined,t as unknown as typeof fetch);
  const url=new URL((t.mock.calls[0] as unknown as [string])[0]);
  expect([...url.searchParams.keys()]).toEqual(['p_age_months']);expect(url.searchParams.get('p_age_months')).toBe('3');
  await expect(fetchAgeCheck({endpoint:'https://p.supabase.co',publishableKey:'k'} as never,2000,undefined,t as unknown as typeof fetch)).rejects.toThrow();
 });
});

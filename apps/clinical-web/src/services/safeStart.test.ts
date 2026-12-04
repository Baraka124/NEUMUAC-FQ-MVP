import {describe,expect,it} from 'vitest';
import {decodeSafeStart,fetchSafeStart,grouped} from './safeStart';

const K='https://www.ema.europa.eu/en/documents/product-information/kaftrio-epar-product-information_en.pdf';
const row=(regimenId:string,topic:string,extra:Record<string,unknown>={})=>({regimenId,topic,recommendation:'Text for '+topic+'.',section:'4.4',sourceLabel:'Kaftrio SmPC',sourceUrl:K,checkedOn:'2026-12-04',...extra});

describe('before starting: product information checks',()=>{
 it('groups per regimen in display order and keeps the ECFS lines apart',()=>{
  const s=decodeSafeStart([row('eti','grapefruit'),row('eti','cyp3a_strong'),row('eti','liver_interrupt'),row('eti','liver_monitoring'),
   row('all','drug_history',{sourceLabel:'ECFS',sourceUrl:'https://eprints.soton.ac.uk/487818/'}),row('eti','not_a_topic'),row('other','eyes'),
   row('eti','eyes',{sourceUrl:'https://example.com/x.pdf'})]);
  expect(s.general.map(i=>i.topic)).toEqual(['drug_history']);
  expect(grouped(s.byRegimen.get('eti')!).map(g=>[g.title,g.items.map(i=>i.topic)])).toEqual([
   ['Interactions',['cyp3a_strong','grapefruit']],['Liver',['liver_monitoring','liver_interrupt']]]);
  expect(s.checkedOn).toBe('2026-12-04');
 });
 it('rejects a payload that is not a list',()=>{expect(()=>decodeSafeStart({})).toThrow();});
 it('reads anonymously with the publishable key',async()=>{
  let init:RequestInit|undefined;const t=(async(_u:string,i:RequestInit)=>{init=i;return new Response(JSON.stringify([row('alyftrek','dosing')]),{status:200});}) as unknown as typeof fetch;
  const s=await fetchSafeStart({endpoint:'https://p.supabase.co',publishableKey:'k'} as never,undefined,t);
  expect(init?.credentials).toBe('omit');expect(s.byRegimen.get('alyftrek')?.length).toBe(1);
 });
 it('the PDF lists the checks only for medicines within or close to the EU label',async()=>{
  const {decodeGenotypeAnswer,safeStartBlocks}=await import('./genotypeAnswer');
  const lab=(p:string,st:string,src:string)=>({product:p,status:st,basis:'B.',flag:null,minAge:2,source:src});
  const g=decodeGenotypeAnswer({rule:'genotype-answer-v4',computedAt:'',jurisdictionNote:'',notice:'',
   alleles:[{id:1,legacyName:'F508del'},{id:2,legacyName:'G542X'}],
   regimens:[{id:'eti',name:'ETI',eu:lab('Kaftrio + Kalydeco','eligible','https://www.ema.europa.eu/a'),us:lab('Trikafta','eligible','https://www.accessdata.fda.gov/a')},
    {id:'alyftrek',name:'Aly',eu:lab('Alyftrek','eligible','https://www.ema.europa.eu/b'),us:lab('Alyftrek','eligible','https://www.accessdata.fda.gov/b')},
    {id:'lumacaftor_ivacaftor',name:'Lum',eu:lab('Orkambi','not_eligible','https://www.ema.europa.eu/c'),us:lab('Orkambi','not_eligible','https://www.accessdata.fda.gov/c')}]});
  const s=decodeSafeStart([row('eti','liver_interrupt'),row('lumacaftor_ivacaftor','blood_pressure'),row('all','follow_up',{sourceUrl:'https://eprints.soton.ac.uk/487818/'})]);
  const text=JSON.stringify(safeStartBlocks(g,s));
  expect(text).toContain('Before starting: EU product information');
  expect(text).toContain('ETI · Kaftrio + Kalydeco');
  expect(text).toContain('When to interrupt');
  expect(text).not.toContain('Orkambi');
  expect(text).toContain('Follow-up');
  expect(safeStartBlocks(g,null)).toEqual([]);
 });
});


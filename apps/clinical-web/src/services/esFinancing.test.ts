import {describe,expect,it} from 'vitest';
import {decodeEsFinancing,fetchEsFinancing,snsLine} from './esFinancing';

const row={regimenId:'lumacaftor_ivacaftor',product:'Orkambi',scope:'F508del homozygous.',ages:'from 1 to 11 years',
 outside:'From 12 years Orkambi is not financed.',conditions:'Hospital dispensing.',decision:'CIPM 269.',
 sourceLabel:'Acuerdos CIPM 269',sourceUrl:'https://www.sanidad.gob.es/x.pdf',checkedOn:'2026-12-04'};

describe('Spanish SNS financing',()=>{
 it('decodes known regimens and drops unknown or unsafe rows',()=>{
  const m=decodeEsFinancing([row,{...row,regimenId:'other'},{...row,regimenId:'eti',sourceUrl:'http://x'}]);
  expect([...m.keys()]).toEqual(['lumacaftor_ivacaftor']);
  expect(m.get('lumacaftor_ivacaftor')?.outside).toContain('12 years');
 });
 it('rejects a payload that is not a list',()=>{expect(()=>decodeEsFinancing({})).toThrow();});
 it('follows the EU decision and never contradicts it',()=>{
  const f=decodeEsFinancing([row]).get('lumacaftor_ivacaftor')!;
  expect(snsLine(f,'eligible')).toEqual({tone:'yes',text:'Financed by the SNS, from 1 to 11 years. From 12 years Orkambi is not financed. Hospital dispensing.'});
  expect(snsLine(f,'not_eligible').tone).toBe('no');
  expect(snsLine(f,'check').tone).toBe('maybe');
  expect(snsLine(f,'undetermined').text).toContain('only where the EU authorisation applies');
 });
 it('fetches with the publishable key and no credentials',async()=>{
  let seen:RequestInit|undefined;let u='';
  const t=(async(url:string,init:RequestInit)=>{u=url;seen=init;return new Response(JSON.stringify([row]),{status:200});}) as unknown as typeof fetch;
  const m=await fetchEsFinancing({endpoint:'https://p.supabase.co',publishableKey:'k'} as never,undefined,t);
  expect(u).toBe('https://p.supabase.co/rest/v1/rpc/nfq_es_financing');
  expect(seen?.credentials).toBe('omit');
  expect(m.size).toBe(1);
 });
});

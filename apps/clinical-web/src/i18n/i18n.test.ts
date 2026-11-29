import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {messages} from './messages';

describe('interface dictionaries',()=>{
 const en=Object.keys(messages.en).sort(),es=Object.keys(messages.es).sort();
 it('define exactly the same keys in English and Spanish',()=>{expect(es).toEqual(en);});
 it('have no empty text',()=>{
  for(const l of ['en','es'] as const)for(const [k,v] of Object.entries(messages[l]))expect(v.trim(),l+':'+k).not.toBe('');
 });
 it('use the same {placeholders} in both languages',()=>{
  const ph=(s:string)=>[...s.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort();
  for(const k of en)expect(ph(messages.es[k as keyof typeof messages.es]),k).toEqual(ph(messages.en[k as keyof typeof messages.en]));
 });
 it('keep the server verdict notice word-for-word in English',()=>{
  expect(messages.en['gi.notice']).toBe('Rule matching from the original NeumuacFQ rules for clinician and MDT review; not a prescription.');
 });
});

describe('language choice',()=>{
 const store=new Map<string,string>();
 const doc={documentElement:{lang:''},createElement:()=>({}),createElementNS:()=>({})};
 beforeEach(()=>{
  store.clear();doc.documentElement.lang='';
  vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);},clear:()=>store.clear()});
  vi.stubGlobal('document',doc);
 });
 afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
 it('follows a Spanish browser when nothing is stored',async()=>{
  vi.stubGlobal('navigator',{language:'es-ES',languages:['es-ES','es']});
  const {locale}=await import('./index');
  expect(locale.value).toBe('es');
  expect(doc.documentElement.lang).toBe('es');
 });
 it('uses English for other browsers and a stored choice wins',async()=>{
  vi.stubGlobal('navigator',{language:'en-US',languages:['en-US']});
  let mod=await import('./index');
  expect(mod.locale.value).toBe('en');
  mod.setLocale('es');
  vi.resetModules();
  mod=await import('./index');
  expect(mod.locale.value).toBe('es');
  expect(mod.t('gi.allele',{n:2})).toBe('Alelo 2');
 });
});

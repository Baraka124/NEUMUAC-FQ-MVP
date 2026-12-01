import {describe,expect,it} from 'vitest';
import {createSearchActivityClient,decodeMonitorPage,decodeOwnSearches,decodeSearchSettings,groupVisits,searchHistoryDocument,SearchActivityError,SPAIN_REGIONS} from './searchActivity';

const cfg={endpoint:'https://x.supabase.co',publishableKey:'pk',enabled:true} as const;
function fake(map:Record<string,unknown>,status=200){
 const calls:{fn:string;body:Record<string,unknown>;auth:string}[]=[];
 const f=(async(url:string,init:RequestInit)=>{
  const fn=url.split('/rpc/')[1]!;calls.push({fn,body:JSON.parse(String(init.body)),auth:(init.headers as Record<string,string>).Authorization!});
  return new Response(JSON.stringify(map[fn]??null),{status});
 }) as unknown as typeof fetch;
 return {f,calls};
}
const own=(id:number,session:string,at:string,variantId=18,name='F508del')=>({id,query:name,searchedAt:at,sessionId:session,variantId,variantName:name,proteinName:'p.Phe508del',cdnaName:'c.1521_1523del',cftrClass:'II'});

describe('search activity (beta)',()=>{
 it('knows the 19 Spanish regions by INE code',()=>{
  expect(Object.keys(SPAIN_REGIONS)).toHaveLength(19);
  expect(SPAIN_REGIONS['12']).toBe('Galicia');
 });
 it('decodes settings and drops malformed members',()=>{
  const s=decodeSearchSettings({geographyEnabled:false,members:[
   {userId:'0b6d7a3e-1111-2222-3333-444455556666',role:'administrator',name:'B',searchesAreTests:true,regionCode:'12'},
   {userId:'nope',role:'reviewer'},{userId:'0b6d7a3e-1111-2222-3333-444455556667',role:'reviewer',name:'R',searchesAreTests:false,regionCode:'99'}]});
  expect(s.geographyEnabled).toBe(false);
  expect(s.members).toHaveLength(2);
  expect(s.members[0]).toMatchObject({searchesAreTests:true,regionCode:'12'});
  expect(s.members[1]!.regionCode).toBeNull();
  expect(()=>decodeSearchSettings({members:[]})).toThrow(SearchActivityError);
 });
 it('decodes the monitor page: public visitors have no member and tests are flagged',()=>{
  const p=decodeMonitorPage({total:2,counts:{all:5,tests:1,sessions:2},items:[
   {id:7,query:'F508del',isHit:true,variantId:18,variantName:'F508del',searchedAt:'2026-12-01T10:00:00Z',sessionId:'abcdef0123456789',member:null,isTest:false,regionCode:null},
   {id:8,query:'zz9',isHit:false,variantId:null,searchedAt:'2026-12-01T10:01:00Z',sessionId:'abcdef0123456789',member:'B',isTest:true,regionCode:null},
   {id:-1,query:'bad'}]});
  expect(p.items).toHaveLength(2);
  expect(p.items[0]).toMatchObject({member:null,isTest:false,session:'abcdef01'});
  expect(p.items[1]).toMatchObject({isHit:false,isTest:true,variantId:null});
  expect(p.counts).toEqual({all:5,tests:1,sessions:2});
 });
 it('groups own searches into visits, newest visit first, oldest search first inside a visit',()=>{
  const v=groupVisits(decodeOwnSearches([own(1,'s1','2026-11-30T09:00:00Z'),own(3,'s2','2026-12-01T10:05:00Z',19,'G542X'),own(2,'s2','2026-12-01T10:00:00Z'),own(4,'s2','2026-12-01T10:09:00Z')]));
  expect(v.map(x=>x.sessionId)).toEqual(['s2','s1']);
  expect(v[0]!.searches.map(s=>s.id)).toEqual([2,3,4]);
  expect(v[0]!.variants).toBe(2);
 });
 it('sends the member token and the exact request bodies; refuses unknown regions before sending',async()=>{
  const {f,calls}=fake({nfq_search_remove:{removed:3},nfq_search_mark_test:{updated:2},nfq_search_activity_set_geography:{geographyEnabled:true}});
  const c=createSearchActivityClient(cfg,{getAccessToken:async()=>'jwt'},f);
  expect(await c.remove({sessionId:'abcdef0123456789'})).toBe(3);
  expect(await c.remove({ids:[1,2]})).toBe(3);
  expect(await c.markTest([1,2],true)).toBe(2);
  await c.setGeography(true);
  await expect(c.setMember('0b6d7a3e-1111-2222-3333-444455556666',true,'20')).rejects.toMatchObject({kind:'invalid'});
  expect(calls.map(x=>[x.fn,x.body])).toEqual([
   ['nfq_search_remove',{p_session:'abcdef0123456789'}],['nfq_search_remove',{p_ids:[1,2]}],
   ['nfq_search_mark_test',{p_ids:[1,2],p_is_test:true}],['nfq_search_activity_set_geography',{p_enabled:true}]]);
  expect(calls.every(x=>x.auth==='Bearer jwt')).toBe(true);
 });
 it('maps a non-administrator answer to forbidden and needs a signed-in token',async()=>{
  const {f}=fake({},400);
  const forbidden=(async()=>new Response('{"code":"42501"}',{status:403})) as unknown as typeof fetch;
  await expect(createSearchActivityClient(cfg,{getAccessToken:async()=>'jwt'},forbidden).settings()).rejects.toMatchObject({kind:'forbidden'});
  await expect(createSearchActivityClient(cfg,{getAccessToken:async()=>null},f).mySearches()).rejects.toMatchObject({kind:'forbidden'});
 });
 it('builds a visit PDF and a history PDF with links to the current records',()=>{
  const visits=groupVisits(decodeOwnSearches([own(1,'s1','2026-11-30T09:00:00Z'),own(2,'s2','2026-12-01T10:00:00Z',19,'G542X')]));
  const one=searchHistoryDocument([visits[0]!],'visit','B');
  expect(one.kind).toBe('Research visit');
  expect(one.blocks.filter(b=>b.type==='heading')).toHaveLength(0);
  const all=searchHistoryDocument(visits,'history',null);
  expect(all.kind).toBe('Search history');
  expect(all.blocks.filter(b=>b.type==='heading')).toHaveLength(2);
  const table=all.blocks.find(b=>b.type==='table');
  expect(table&&table.type==='table'&&table.rows[0]![2]![0]!.href).toBe('https://fq.neumact.org/#/variants/19');
  expect(all.meta.find(m=>m.label==='Visits')?.value[0]!.text).toBe('2');
 });
});

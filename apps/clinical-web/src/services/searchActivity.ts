/**
 * Search activity in the beta (database: nfq_search_* and nfq_my_searches, migration 20261201120000).
 * - Administrators: one geography switch, per-member "searches are tests" and region, a monitor of every
 *   search, and removal / test marking (the database recomputes counters from what remains).
 * - Members: their own variant searches, for the profile and its PDF.
 * The location of a search is the region an administrator sets on the member, never GPS or IP.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import {inline,nowIso,safeFilename,type Block,type ExportDocument} from '../documents/model';

/** Spanish autonomous communities and cities, by INE code (the atlas regions). */
export const SPAIN_REGIONS:Readonly<Record<string,string>>=Object.freeze({
 '01':'Andalucía','02':'Aragón','03':'Asturias','04':'Illes Balears','05':'Canarias','06':'Cantabria','07':'Castilla y León',
 '08':'Castilla-La Mancha','09':'Cataluña','10':'Comunitat Valenciana','11':'Extremadura','12':'Galicia','13':'Madrid',
 '14':'Región de Murcia','15':'Navarra','16':'País Vasco','17':'La Rioja','18':'Ceuta','19':'Melilla',
});
const REGION=/^(0[1-9]|1[0-9])$/;
export type MonitorFilter='all'|'real'|'tests'|'members'|'public'|'misses';
export interface SearchMember{readonly userId:string;readonly role:string;readonly name:string;readonly searchesAreTests:boolean;readonly regionCode:string|null}
export interface SearchSettings{readonly geographyEnabled:boolean;readonly members:readonly SearchMember[]}
export interface MonitoredSearch{
 readonly id:number;readonly query:string;readonly isHit:boolean;readonly variantId:number|null;readonly variantName:string|null;
 readonly searchedAt:string;readonly session:string;readonly sessionId:string;readonly member:string|null;readonly isTest:boolean;readonly regionCode:string|null;
}
export interface MonitorPage{readonly total:number;readonly counts:{readonly all:number;readonly tests:number;readonly sessions:number};readonly items:readonly MonitoredSearch[]}
export interface OwnSearch{
 readonly id:number;readonly query:string;readonly searchedAt:string;readonly sessionId:string;readonly variantId:number;
 readonly variantName:string;readonly proteinName:string|null;readonly cdnaName:string|null;readonly cftrClass:string|null;
}
export class SearchActivityError extends Error{
 constructor(readonly kind:'forbidden'|'invalid'|'unavailable',message:string){super(message);this.name='SearchActivityError';}
}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=300)=>typeof v==='string'&&v.length<=max?v:null;
const int=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0?v:null;
const region=(v:unknown)=>typeof v==='string'&&REGION.test(v)?v:null;

export function decodeSearchSettings(p:unknown):SearchSettings{
 if(!isObj(p)||typeof p.geographyEnabled!=='boolean'||!Array.isArray(p.members))throw new SearchActivityError('unavailable','Search settings could not be verified.');
 return Object.freeze({geographyEnabled:p.geographyEnabled,members:Object.freeze(p.members.filter(isObj).flatMap(m=>{
  const userId=str(m.userId,64);if(!userId||!/^[0-9a-f-]{36}$/.test(userId))return [];
  return [Object.freeze({userId,role:str(m.role,40)??'member',name:str(m.name,160)??'Member',searchesAreTests:m.searchesAreTests===true,regionCode:region(m.regionCode)})];
 }))});
}
export function decodeMonitorPage(p:unknown):MonitorPage{
 if(!isObj(p)||!Array.isArray(p.items)||!isObj(p.counts))throw new SearchActivityError('unavailable','Search activity could not be verified.');
 const c=p.counts,n=(v:unknown)=>typeof v==='number'&&v>=0?v:0;
 return Object.freeze({total:n(p.total),counts:Object.freeze({all:n(c.all),tests:n(c.tests),sessions:n(c.sessions)}),
  items:Object.freeze(p.items.filter(isObj).flatMap(r=>{
   const id=int(r.id),query=str(r.query,80),at=str(r.searchedAt,40),sid=str(r.sessionId,64);
   if(!id||!query||!at||!sid)return [];
   return [Object.freeze({id,query,isHit:r.isHit===true,variantId:int(r.variantId),variantName:str(r.variantName,200),searchedAt:at,
    session:sid.slice(0,8),sessionId:sid,member:str(r.member,160),isTest:r.isTest===true,regionCode:region(r.regionCode)})];
  }))});
}
export function decodeOwnSearches(p:unknown):readonly OwnSearch[]{
 if(!Array.isArray(p))throw new SearchActivityError('unavailable','Your searches could not be verified.');
 return Object.freeze(p.filter(isObj).flatMap(r=>{
  const id=int(r.id),variantId=int(r.variantId),query=str(r.query,80),at=str(r.searchedAt,40),sid=str(r.sessionId,64),name=str(r.variantName,200);
  if(!id||!variantId||!query||!at||!sid||!name)return [];
  return [Object.freeze({id,query,searchedAt:at,sessionId:sid,variantId,variantName:name,proteinName:str(r.proteinName,200),
   cdnaName:str(r.cdnaName,200),cftrClass:str(r.cftrClass,20)})];
 }));
}

/** Own searches grouped into visits (a visit = one random session id), newest first. */
export interface SearchVisit{readonly sessionId:string;readonly start:string;readonly end:string;readonly searches:readonly OwnSearch[];readonly variants:number}
export function groupVisits(items:readonly OwnSearch[]):readonly SearchVisit[]{
 const by=new Map<string,OwnSearch[]>();
 for(const s of items){const a=by.get(s.sessionId)??[];a.push(s);by.set(s.sessionId,a);}
 return [...by.entries()].map(([sessionId,list])=>{
  const sorted=[...list].sort((a,b)=>a.searchedAt.localeCompare(b.searchedAt));
  return Object.freeze({sessionId,start:sorted[0]!.searchedAt,end:sorted[sorted.length-1]!.searchedAt,searches:Object.freeze(sorted),
   variants:new Set(sorted.map(s=>s.variantId)).size});
 }).sort((a,b)=>b.end.localeCompare(a.end));
}

async function rpc(config:ReadOnlyConfig,fn:string,body:Record<string,unknown>,token:string,transport:typeof fetch):Promise<unknown>{
 let r:Response;
 try{r=await transport(new URL('/rest/v1/rpc/'+fn,config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});}
 catch{throw new SearchActivityError('unavailable','The search activity service could not be reached.');}
 const payload:unknown=await r.json().catch(()=>null);
 if(!r.ok){
  const code=isObj(payload)?payload.code:null;
  if(code==='42501')throw new SearchActivityError('forbidden','Administrator access is required.');
  if(code==='22023'||code==='P0002')throw new SearchActivityError('invalid','That change could not be accepted.');
  throw new SearchActivityError('unavailable','The search activity service did not answer.');
 }
 return payload;
}

export interface SearchActivityClient{
 settings():Promise<SearchSettings>;
 setGeography(enabled:boolean):Promise<void>;
 setMember(userId:string,searchesAreTests:boolean,regionCode:string|null):Promise<void>;
 monitor(filter:MonitorFilter,offset?:number,limit?:number):Promise<MonitorPage>;
 remove(target:{ids:readonly number[]}|{sessionId:string}):Promise<number>;
 markTest(ids:readonly number[],isTest:boolean):Promise<number>;
 mySearches(limit?:number):Promise<readonly OwnSearch[]>;
}
export function createSearchActivityClient(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):SearchActivityClient{
 const token=async()=>{const t=await session.getAccessToken();if(!t)throw new SearchActivityError('forbidden','Sign in with a research account.');return t;};
 const call=async(fn:string,body:Record<string,unknown>={})=>rpc(config,fn,body,await token(),transport);
 return {
  async settings(){return decodeSearchSettings(await call('nfq_search_activity_settings'));},
  async setGeography(enabled){await call('nfq_search_activity_set_geography',{p_enabled:enabled});},
  async setMember(userId,searchesAreTests,regionCode){
   if(regionCode!==null&&!REGION.test(regionCode))throw new SearchActivityError('invalid','Unknown region.');
   await call('nfq_search_member_set',{p_user:userId,p_searches_are_tests:searchesAreTests,p_region_code:regionCode});
  },
  async monitor(filter,offset=0,limit=50){return decodeMonitorPage(await call('nfq_search_monitor',{p_filter:filter,p_limit:limit,p_offset:offset}));},
  async remove(target){
   const body='ids' in target?{p_ids:[...target.ids]}:{p_session:target.sessionId};
   const r=await call('nfq_search_remove',body);return isObj(r)&&typeof r.removed==='number'?r.removed:0;
  },
  async markTest(ids,isTest){const r=await call('nfq_search_mark_test',{p_ids:[...ids],p_is_test:isTest});return isObj(r)&&typeof r.updated==='number'?r.updated:0;},
  async mySearches(limit=500){return decodeOwnSearches(await call('nfq_my_searches',{p_limit:limit}));},
 };
}
export function configuredSearchActivityClient(session:Pick<AuthController,'getAccessToken'>|null):SearchActivityClient|null{
 const c=readConfigFromEnvironment();return c&&session?createSearchActivityClient(c,session):null;
}

// ── PDF of a member's own variant searches (one visit, or the whole history) ─────────────────────
const tFmt=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Madrid'});
const dFmt=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Madrid'});
export const visitLabel=(v:SearchVisit)=>dFmt.format(new Date(v.start))+', '+tFmt.format(new Date(v.start))+(v.start===v.end?'':'–'+tFmt.format(new Date(v.end)));
const recordUrl=(id:number)=>'https://fq.neumact.org/#/variants/'+id;
export function searchHistoryDocument(visits:readonly SearchVisit[],scope:'visit'|'history',memberName:string|null):ExportDocument{
 const searches=visits.flatMap(v=>v.searches);
 const variants=new Set(searches.map(s=>s.variantId)).size;
 const blocks:Block[]=[];
 for(const v of visits){
  if(scope==='history')blocks.push({type:'heading',level:2,text:'Visit · '+visitLabel(v)});
  blocks.push({type:'table',columns:[{label:'Time'},{label:'Searched as'},{label:'Variant'},{label:'Protein'},{label:'cDNA'},{label:'Class'}],
   rows:v.searches.map(s=>[inline(tFmt.format(new Date(s.searchedAt))),inline(s.query),[{text:s.variantName,href:recordUrl(s.variantId),strong:true}],
    inline(s.proteinName??'—'),inline(s.cdnaName??'—'),inline(s.cftrClass??'—')])});
 }
 blocks.push({type:'note',tone:'info',text:inline('Only searches that matched a catalogue variant are listed. Each variant name links to its current record; '
  +'the record may have changed since the search.')});
 const first=visits.length?visits[visits.length-1]!.start:null,last=visits.length?visits[0]!.end:null;
 const title=scope==='visit'&&visits[0]?'Research visit · '+visitLabel(visits[0]):'Variant search history';
 return {kind:scope==='visit'?'Research visit':'Search history',title,
  subtitle:memberName?'Searches by '+memberName:'Your variant searches',generatedAt:nowIso(),
  meta:[{label:'Searches',value:inline(searches.length)},{label:'Variants',value:inline(variants)},
   ...(scope==='history'?[{label:'Visits',value:inline(visits.length)}]:[]),
   ...(first&&last?[{label:'Period',value:inline(dFmt.format(new Date(first))+(first.slice(0,10)===last.slice(0,10)?'':' – '+dFmt.format(new Date(last))))}]:[])],
  blocks,filename:safeFilename('neumuacFQ-'+(scope==='visit'?'visit-':'search-history-')+(last??nowIso()).slice(0,10)),orientation:'landscape'};
}

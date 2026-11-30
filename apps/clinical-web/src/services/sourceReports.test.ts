import {describe,expect,it} from 'vitest';
import {createSourceReportClient,decodeReport,decodeReportList} from './sourceReports';

const config={endpoint:'https://x.supabase.co',publishableKey:'k',enabled:true};
const session={getAccessToken:async()=>'t'};
const summary={variants:2172,sections:{catalogue_only:1,source_changes:0,sources_disagree:0,catalogue_missing:0,official_uncertain:0}};
const item={variantId:2448,legacyName:'c.2476_2477dupAACG',proteinName:'p.Glu827Argfs*10',cdnaName:'c.2476_2477dupAACG',addedAt:'2026-02-12',
 links:{cftr2:'https://cftr2.org/mutation/general/c.2476_2477dupAACG/',clinvar:'javascript:alert(1)'},
 papers:[{pmid:'32848127',title:'A paper',journal:'Nat Commun',year:2020,url:'https://pubmed.ncbi.nlm.nih.gov/32848127/',pubTypes:['Journal Article'],review:'accepted'},
  {pmid:'1',title:'Elsewhere',url:'https://example.org/1'}],
 pendingChanges:[{source:'cftr2',kind:'removed',from:'CF-causing',to:null,toSnapshot:'2026-01-30'},{source:'lovd',kind:'added',toSnapshot:'2026-01-30'}],
 sources:{variantId:2448,status:'catalogue_only',catalogue:{value:'CF-causing',tone:'causing',origin:'submitted'},
  cftr2:{listed:false,release:'2026-01-30'},clinvar:{listed:false},changes:[]}};
const report={id:3,generatedAt:'2026-11-30T09:00:15Z',trigger:'scheduled',cftr2Release:'2026-01-30',clinvarSnapshot:'2026-11-30',
 literatureAt:'2026-11-30T09:02:00Z',summary,sections:{catalogue_only:[item,{variantId:'x'}]},
 literature:{'2448':{total:5,searchUrl:'https://pubmed.ncbi.nlm.nih.gov/?term=x',papers:[{pmid:'7542223',title:'Study',journal:'Hum Hered',year:1995,url:'https://pubmed.ncbi.nlm.nih.gov/7542223/',pubTypes:['Journal Article']}]},
  'bad':{total:1,papers:[]}}};

describe('source divergence reports',()=>{
 it('decodes a report, keeping only safe links and well-formed rows',()=>{
  const r=decodeReport(report);
  expect(r).toMatchObject({id:3,variants:2172,cftr2Release:'2026-01-30',clinvarSnapshot:'2026-11-30'});
  expect(r.items.catalogue_only).toHaveLength(1);
  expect(r.items.sources_disagree).toEqual([]);
  const i=r.items.catalogue_only[0]!;
  expect(i.links).toEqual({cftr2:'https://cftr2.org/mutation/general/c.2476_2477dupAACG/',clinvar:null});
  expect(i.catalogPapers.map(p=>p.pmid)).toEqual(['32848127']);
  expect(i.pendingChanges).toEqual([{source:'cftr2',kind:'removed',from:'CF-causing',to:null,toSnapshot:'2026-01-30'}]);
  expect(Object.keys(r.literature)).toEqual(['2448']);
  expect(r.literature['2448']!.papers[0]!.year).toBe(1995);
 });
 it('decodes the list and rejects malformed payloads',()=>{
  const {sections:_s,literature:_l,...row}=report;
  expect(decodeReportList([row])[0]).toMatchObject({id:3,sections:{catalogue_only:1,official_uncertain:0}});
  expect(()=>decodeReportList({})).toThrow();
  expect(()=>decodeReport({id:3})).toThrow();
 });
 it('calls the member RPCs and maps database errors',async()=>{
  const calls:Array<[string,unknown]>=[];
  const ok=(async(u:string,i:RequestInit)=>{calls.push([new URL(u).pathname,JSON.parse(String(i.body))]);return new Response(u.includes('_get')?JSON.stringify(report):'null',{status:200});}) as unknown as typeof fetch;
  const c=createSourceReportClient(config,session,ok);
  expect((await c.get(3)).id).toBe(3);
  await c.requestRun('report');
  expect(calls).toEqual([['/rest/v1/rpc/nfq_source_report_get',{p_id:3}],['/rest/v1/rpc/nfq_source_refresh_request',{p_mode:'report'}]]);
  await expect(c.get(0)).rejects.toMatchObject({kind:'not-found'});
  const busy=(async()=>new Response('{"code":"55P03"}',{status:400})) as unknown as typeof fetch;
  await expect(createSourceReportClient(config,session,busy).requestRun('report')).rejects.toMatchObject({kind:'busy'});
  const denied=(async()=>new Response('{"code":"42501"}',{status:403})) as unknown as typeof fetch;
  await expect(createSourceReportClient(config,session,denied).list()).rejects.toMatchObject({kind:'forbidden'});
  await expect(createSourceReportClient(config,{getAccessToken:async()=>null},ok).list()).rejects.toMatchObject({kind:'forbidden'});
 });
});

import {describe,expect,it,vi} from 'vitest';
import {crc32,createEvidenceClient,decodeDossier,decodeRequests,dossierCsv,dossierDocument,dossierRis,parseTerms,progressShare,zip} from './evidenceRequests';

const evidence={allele:{id:15,legacyName:'N1303K',proteinName:'p.Asn1303Lys',cdnaName:'c.3909C>G',cftrClass:'II',
  sources:{cftr2:{listed:true,value:'CF-causing',release:'2026-01-30'},clinvar:{listed:true,value:'Pathogenic',stars:4}},
  fdaTable6:{name:'N1303K',sublist:'in_vitro'},euTable4:{name:'N1303K'}},
 euLabels:{kalydecoMonotherapy:null,symkeviSecondAllele:null,alyftrekTable4:[{name:'N1303K',clinical:false,nonCanonicalSplice:false,complex:false,hbe:true}]},
 usLabels:{kalydecoTable3:null},classI:{listed:false},laboratory:{bihler2026:[{name:'N1303K',response:'non_responsive',spliceFlag:false}]},observedResponse:[]};
const dossier=(o:Record<string,unknown>={})=>({id:7,title:null,modules:['official','labels','papers','records','trials'],keepWatching:false,status:'ready',total:2,resolved:1,
 createdAt:'2026-12-07T01:00:00Z',finishedAt:'2026-12-07T01:05:00Z',error:null,requestedBy:'B',progress:null,items:[
  {position:1,term:'N1303K',variantId:15,resolve:'found',legacyName:'N1303K',snapshot:{evidence,modules:{
   papers:{checkedAt:'2026-12-07T01:02:00Z',error:null,payload:{total:247,notConfirmed:2,searchUrl:'https://pubmed.ncbi.nlm.nih.gov/?term=x',items:[
    {pmid:'42898061',title:'Non-eligibility for ETI: What about Portugal?',journal:'Pulmonology',year:2026,authors:'Fragoso E, Azevedo P et al.',doi:'10.1/x',pmcid:'PMC123',kind:'article',inTitle:false,matchedName:'N1303K',url:'https://pubmed.ncbi.nlm.nih.gov/42898061/'},
    {pmid:'0',title:'bad',url:'https://x',matchedName:'N1303K'}]}},
   records:{checkedAt:'2026-12-07T01:02:00Z',error:null,payload:{total:48,notConfirmed:38,items:[{id:'PPR1',title:'A preprint, with comma',url:'https://doi.org/10.1101/x',matchedName:'N1303K',kind:'preprint',year:2025,openAccess:false}]}},
   trials:{checkedAt:'2026-12-07T01:02:00Z',error:null,payload:{total:1,items:[{nctId:'NCT01234567',title:'Trikafta in CF',status:'RECRUITING',open:true,phases:['PHASE2'],sponsor:'X',interventions:[],url:'https://clinicaltrials.gov/study/NCT01234567',matchedName:'N1303K'},
    {nctId:'bad',title:'x',url:'https://x',matchedName:'x'}]}}}}},
  {position:2,term:'Q2X',variantId:null,resolve:'not_found',legacyName:null,snapshot:null}],...o});

describe('evidence requests',()=>{
 it('reads one name per line and keeps commas inside names',()=>{
  const p=parseTerms('N1303K\n\nCFTRdele2,3\nN1303K\t c.3909C>G \n'+'x'.repeat(130));
  expect(p.terms).toEqual(['N1303K','CFTRdele2,3','c.3909C>G']);
  expect(p.duplicates).toBe(1);
  expect(p.tooLong).toHaveLength(1);
 });
 it('decodes the frozen dossier and drops anything it cannot verify',()=>{
  const d=decodeDossier(dossier());
  expect(d.variants).toHaveLength(2);
  const v=d.variants[0]!;
  expect(v.official?.cftr2).toBe('CF-causing');
  expect(v.papers?.items).toHaveLength(1);
  expect(v.papers?.items[0]?.openAccessUrl).toBe('https://pmc.ncbi.nlm.nih.gov/articles/PMC123/');
  expect(v.trials?.items).toHaveLength(1);
  expect(v.passport?.lab?.response).toBe('non_responsive');
  expect(d.variants[1]?.resolve).toBe('not_found');
  expect(()=>decodeDossier({...dossier(),status:'done'})).toThrow();
 });
 it('lists requests with progress',()=>{
  const r=decodeRequests([{id:1,modules:['papers'],status:'running',total:3,resolved:3,createdAt:'2026-12-07',progress:{needed:9,waiting:3}},{id:'x'}]);
  expect(r).toHaveLength(1);
  expect(progressShare(r[0]!)).toBeCloseTo(2/3);
 });
 it('exports the same findings to the document, CSV and RIS',()=>{
  const d=decodeDossier(dossier());
  const doc=dossierDocument(d);
  expect(doc.kind).toBe('Evidence dossier');
  expect(JSON.stringify(doc.blocks)).toContain('Not found in the catalogue or ambiguous, so not researched: Q2X');
  expect(JSON.stringify(doc.blocks)).toContain('NCT01234567');
  const csv=dossierCsv(d);
  expect(csv.startsWith('﻿variant,entered_as,module')).toBe(true);
  expect(csv).toContain('"A preprint, with comma"');
  expect(csv).toContain('Q2X,Q2X,catalogue,not found');
  const ris=dossierRis(d);
  expect(ris).toContain('TY  - UNPB');
  expect(ris).toContain('AN  - PMID:42898061');
  expect(ris.match(/ER {2}- /g)).toHaveLength(2);
 });
 it('writes a valid zip',()=>{
  expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  const z=zip([{name:'a/b.txt',data:new TextEncoder().encode('hello')}],new Date(2026,11,7,1,2,3));
  const dv=new DataView(z.buffer);
  expect(dv.getUint32(0,true)).toBe(0x04034b50);
  expect(dv.getUint32(z.length-22,true)).toBe(0x06054b50);
  expect(dv.getUint16(z.length-22+10,true)).toBe(1);
 });
 it('submits with the session token and reports names not found',async()=>{
  const transport=vi.fn(async()=>new Response(JSON.stringify({id:9,total:2,resolved:1,unresolved:[{term:'Q2X',status:'not_found'}]}),{status:200}));
  const c=createEvidenceClient({endpoint:'https://x.supabase.co',publishableKey:'pk'} as never,{getAccessToken:async()=>'tok'},transport as unknown as typeof fetch);
  const r=await c.submit(['N1303K','Q2X'],['papers'],false,null);
  expect(r).toEqual({id:9,resolved:1,unresolved:[{term:'Q2X',status:'not_found'}]});
  const [url,init]=transport.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://x.supabase.co/rest/v1/rpc/nfq_evidence_submit');
  expect(JSON.parse(String(init.body))).toEqual({p_terms:['N1303K','Q2X'],p_modules:['papers'],p_keep_watching:false,p_title:null});
  await expect(c.submit([],['papers'],false,null)).rejects.toThrow();
 });
});

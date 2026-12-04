import {describe,expect,it,vi} from 'vitest';
import {createValidationClient,decodeSummary,disagreements,pct,ValidationError} from './validationStudy';

const summary={total:2,
 perMedicine:[{regimenId:'eti',assessed:3,decided:3,undecided:0,agree:3,platformYesMdtNo:0,platformNoMdtYes:0,agreement:1,kappa:null},
  {regimenId:'ivacaftor',assessed:2,decided:2,undecided:0,agree:1,platformYesMdtNo:0,platformNoMdtYes:1,agreement:0.5,kappa:0},
  {regimenId:'made_up',assessed:1,decided:1,agree:1}],
 cases:[{caseCode:'VAL-003',allele1:'F508del',allele2:'F508del',rule:'genotype-answer-v3',platform:{eti:'eligible',ivacaftor:'not_eligible'},mdt:{eti:'eligible',ivacaftor:'eligible'},enteredAt:'2026-12-04T10:00:00Z'},
  {caseCode:'12.345.678',allele1:'x',allele2:'y',platform:{},mdt:{}}]};

describe('validation study',()=>{
 it('decodes agreement per medicine and drops unknown medicines and malformed codes',()=>{
  const s=decodeSummary(summary);
  expect(s.perMedicine.map(m=>m.regimenId)).toEqual(['eti','ivacaftor']);
  expect(s.cases.map(c=>c.caseCode)).toEqual(['VAL-003']);
  expect(pct(s.perMedicine[1]!.agreement)).toBe('50%');
  expect(pct(null)).toBe('—');
 });
 it('lists disagreements only where the platform decided',()=>{
  const c=decodeSummary(summary).cases[0]!;
  expect(disagreements(c)).toEqual(['ivacaftor']);
  expect(disagreements({...c,platform:{eti:'check'},mdt:{eti:'eligible'}})).toEqual([]);
 });
 const session={getAccessToken:async()=>'tok'};
 const cfg={endpoint:'https://p.supabase.co',publishableKey:'k'} as never;
 it('refuses a code that could be a record number before calling the server',async()=>{
  let called=false;const t=(async()=>{called=true;return new Response('{}');}) as unknown as typeof fetch;
  await expect(createValidationClient(cfg,session,t).record('12/34',1,2,{eti:'eligible'})).rejects.toBeInstanceOf(ValidationError);
  await expect(createValidationClient(cfg,session,t).record('VAL-1',1,2,{})).rejects.toThrow('at least one medicine');
  expect(called).toBe(false);
 });
 it('records with a normalised code and returns the frozen platform answer',async()=>{
  let body='';const t=(async(_u:string,i:RequestInit)=>{body=String(i.body);return new Response(JSON.stringify({id:1,caseCode:'VAL-001',platform:{eti:'eligible'}}),{status:200});}) as unknown as typeof fetch;
  const p=await createValidationClient(cfg,session,t).record(' val-001 ',18,20,{eti:'eligible'});
  expect(JSON.parse(body)).toEqual({p_code:'VAL-001',p_allele1:18,p_allele2:20,p_mdt:{eti:'eligible'}});
  expect(p).toEqual({eti:'eligible'});
 });
 it('maps a duplicate code to a clear message',async()=>{
  const t=(async()=>new Response(JSON.stringify({code:'23505'}),{status:409})) as unknown as typeof fetch;
  await expect(createValidationClient(cfg,session,t).record('VAL-001',1,2,{eti:'eligible'})).rejects.toThrow('already recorded');
 });
});

describe('import of past MDT decisions',()=>{
 it('reads the template, comma or semicolon, and Spanish yes/no',async()=>{
  const {parseMdtCsv,CSV_TEMPLATE}=await import('./validationStudy');
  const t=parseMdtCsv(CSV_TEMPLATE);
  expect(t.problems).toEqual([]);
  expect(t.rows[1]).toEqual({caseCode:'MDT-2024-002',allele1:'F508del',allele2:'F508del',mdt:{eti:'eligible',tezacaftor_ivacaftor:'eligible',lumacaftor_ivacaftor:'not_eligible'}});
  const es=parseMdtCsv('﻿study_code;allele1;allele2;eti\r\nchuac-7;"F508del";G542X;sí\r\nchuac-8;F508del;G542X;no elegible\r\n');
  expect(es.rows.map(r=>[r.caseCode,r.mdt.eti])).toEqual([['CHUAC-7','eligible'],['CHUAC-8','not_eligible']]);
 });
 it('refuses a file without the required columns or with an unreadable decision',async()=>{
  const {parseMdtCsv}=await import('./validationStudy');
  expect(parseMdtCsv('code,a,b\nX,Y,Z').problems[0]).toMatch(/Missing columns: study_code, allele1, allele2/);
  expect(parseMdtCsv('study_code,allele1,allele2,eti\nM-1,F508del,G542X,maybe').problems).toEqual(['Row 1: "maybe" for ETI is not eligible / not_eligible.']);
 });
 it('checks first, and sends the rows with the decisions flat as the server expects',async()=>{
  const {createValidationClient}=await import('./validationStudy');
  // Shape of the live dry run (4 Dec 2026), trimmed.
  const t=vi.fn(async()=>new Response(JSON.stringify({dryRun:true,recorded:0,refused:1,ready:1,rows:[
   {row:1,caseCode:'TEST-001',status:'ready',message:null,allele1:'F508del',allele2:'G542X'},
   {row:2,caseCode:'TEST-003',status:'refused',message:'Allele 1 "NOT-A-VARIANT" not found in the catalogue.',allele1:null,allele2:'F508del'}]}),{status:200}));
  const c=createValidationClient({endpoint:'https://p.supabase.co',publishableKey:'k'} as never,{getAccessToken:async()=>'jwt'},t as unknown as typeof fetch);
  const r=await c.importCases([{caseCode:'TEST-001',allele1:'F508del',allele2:'G542X',mdt:{eti:'eligible'}}],true);
  expect(r).toMatchObject({dryRun:true,ready:1,refused:1});
  expect(r.rows[1]).toMatchObject({status:'refused',message:'Allele 1 "NOT-A-VARIANT" not found in the catalogue.'});
  expect(JSON.parse(String((t.mock.calls[0] as unknown as [string,RequestInit])[1].body))).toEqual({p_rows:[{caseCode:'TEST-001',allele1:'F508del',allele2:'G542X',eti:'eligible'}],p_dry_run:true});
 });
});

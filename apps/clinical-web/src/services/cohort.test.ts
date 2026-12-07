import {describe,expect,it} from 'vitest';
import {cohortCsv,createCohortClient,decodeCohort,parseCohort,summarize} from './cohort';

// Real output of nfq_cohort_answer (7 Dec 2026, rule v8) for a mixed list.
const C=(eti:string[],aly:string[],iva:string[],luma:string[],teza:string[])=>({eti,alyftrek:aly,ivacaftor:iva,lumacaftor_ivacaftor:luma,tezacaftor_ivacaftor:teza});
const N=['not_eligible','not_eligible','not_eligible'],Y=['eligible','eligible','eligible'];
const LIVE={rule:'genotype-answer-v8',pending:0,done:true,rows:[
 {row:1,ref:'P1',a:{term:'I1005R',status:'catalogue',id:637,name:'I1005R'},b:{term:'G542X',status:'catalogue',id:19,name:'G542X'},cells:C(['eligible','eligible','not_eligible'],['eligible','eligible','not_eligible'],N,N,N)},
 {row:2,ref:'P2',a:{term:'F508del',status:'catalogue',id:18,name:'F508del'},b:{term:'F508del',status:'catalogue',id:18,name:'F508del'},cells:C(Y,Y,N,Y,Y)},
 {row:3,ref:null,a:{term:'c.1584+18672A>G',status:'catalogue',id:448,name:'1716+18672A->G'},b:{term:'F508del',status:'catalogue',id:18,name:'F508del'},cells:C(Y,Y,N,N,N)},
 {row:4,ref:null,a:{term:'XYZ123',status:'not_found'},b:{term:'F508del',status:'catalogue',id:18,name:'F508del'},cells:null},
 {row:5,ref:null,a:{term:'1717-1G->A',status:'catalogue',id:30,name:'1717-1G->A'},b:{term:'G542X',status:'catalogue',id:19,name:'G542X'},cells:C(N,N,N,N,N)}]};

describe('clinic view',()=>{
 it('reads pasted lists: sheet columns, "A / B", "A; B", codes, headers and bracketed alleles',()=>{
  const {rows,issues}=parseCohort('Código\tAlelo 1\tAlelo 2\nP1\tI1005R\tG542X\nN1303K / G542X\nF508del; c.[1210-12T[5];1210-34TG[13]]\nJuan Pérez\tF508del\tG551D\nonly-one\n# comment');
  expect(rows.map(r=>[r.ref,r.a,r.b])).toEqual([['P1','I1005R','G542X'],[null,'N1303K','G542X'],[null,'F508del','c.[1210-12T[5];1210-34TG[13]]'],[null,'F508del','G551D']]);
  expect(issues).toEqual([{line:5,kind:'ref_dropped'},{line:6,kind:'unreadable'}]);
 });
 it('summarises per medicine and jurisdiction, and lists who has nothing within the label',()=>{
  const s=summarize(decodeCohort(LIVE).rows);
  expect(s.total).toBe(5);expect(s.answered).toBe(4);expect(s.unresolved.map(r=>r.a.term)).toEqual(['XYZ123']);
  expect(s.counts.eti.eu).toMatchObject({eligible:3,not_eligible:1});
  expect(s.counts.eti.ch).toMatchObject({eligible:2,not_eligible:2});
  expect(s.noneWithin.eu.map(r=>r.row)).toEqual([5]);
  expect(s.noneWithin.ch.map(r=>r.row)).toEqual([1,5]);
 });
 it('never trusts a reference that is not a code',()=>{
  const r=decodeCohort({...LIVE,rows:[{...LIVE.rows[0],ref:'Juan Pérez'}]});
  expect(r.rows[0]!.ref).toBeNull();
 });
 it('exports CSV in the chosen language, with the rule and the research notice',()=>{
  const csv=cohortCsv(decodeCohort(LIVE).rows,'genotype-answer-v8','es');
  const lines=csv.trim().split('\n');
  expect(lines[0]).toContain('regla genotype-answer-v8');
  expect(lines[1]).toContain('ETI UE');
  expect(lines[2]).toMatch(/^1,P1,I1005R,G542X,dentro,dentro,fuera,/);
  expect(lines[5]).toContain('XYZ123 (no encontrada)');
 });
 it('keeps calling until the list is complete',async()=>{
  let n=0;const progress:number[]=[];
  const t=(async()=>{n++;return new Response(JSON.stringify(n===1?{...LIVE,pending:2,done:false}:LIVE),{status:200});}) as unknown as typeof fetch;
  const c=createCohortClient({endpoint:'https://x.supabase.co',publishableKey:'pk',enabled:true},{getAccessToken:async()=>'tok'},t);
  const r=await c.analyse(parseCohort('I1005R / G542X\nF508del / F508del\nXYZ / F508del\nA / B\nC / D').rows,(d)=>progress.push(d));
  expect(n).toBe(2);expect(r.done).toBe(true);expect(progress).toEqual([3,5]);
 });
});

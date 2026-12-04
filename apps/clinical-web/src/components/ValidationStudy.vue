<script setup lang="ts">
// Validation study: record the MDT decision for a genotype and see how often the platform's EU
// answer agreed. The platform answer is frozen by the server at entry. Study codes only.
import {computed,ref,watch} from 'vue';
import {authController} from '../services/authSession';
import {researcherRole} from '../services/researchRole';
import {REGIMEN_SHORT,type RegimenId} from '../services/genotypeAnswer';
import {configuredValidationClient,CSV_TEMPLATE,disagreements,parseMdtCsv,pct,ValidationError,type ImportResult,type ImportRow,type MdtDecision,type ValidationSummary} from '../services/validationStudy';
import {saveBlob} from '../documents/save';

const props=withDefaults(defineProps<{firstId?:number|null;secondId?:number|null;full?:boolean}>(),{firstId:null,secondId:null,full:false});
const client=configuredValidationClient(authController);
const IDS=Object.keys(REGIMEN_SHORT) as RegimenId[];
const DECISION_TEXT:Record<string,string>={eligible:'Eligible',not_eligible:'Not eligible',undetermined:'Undecided',check:'Check'};
const role=computed(()=>researcherRole.phase==='verified'?researcherRole.role:null);
const canRecord=computed(()=>role.value==='reviewer'||role.value==='administrator');
const canRemove=computed(()=>role.value==='administrator');
const code=ref('');
const mdt=ref<Partial<Record<RegimenId,MdtDecision|''>>>({});
const notice=ref('');
const busy=ref(false);
const summary=ref<ValidationSummary|null>(null);
const state=ref<'idle'|'loading'|'ready'|'error'>('idle');
const confirming=ref<string|null>(null);
const mismatched=computed(()=>summary.value?.cases.filter(c=>disagreements(c).length>0)??[]);

async function load(){
 if(!client||!role.value)return;
 state.value='loading';
 try{summary.value=await client.summary();state.value='ready';}catch{state.value='error';}
}
watch(role,()=>void load(),{immediate:true});

async function record(){
 if(!client||props.firstId===null||props.secondId===null)return;
 const chosen=Object.fromEntries(Object.entries(mdt.value).filter(([,v])=>v)) as Partial<Record<RegimenId,MdtDecision>>;
 busy.value=true;notice.value='';
 try{
  const plat=await client.record(code.value,props.firstId,props.secondId,chosen);
  const diff=(Object.keys(chosen) as RegimenId[]).filter(k=>(plat[k]==='eligible'||plat[k]==='not_eligible')&&plat[k]!==chosen[k]);
  notice.value=`${code.value.trim().toUpperCase()} recorded. `+(diff.length?`Platform and MDT differ for ${diff.map(k=>REGIMEN_SHORT[k]).join(', ')}.`:'Platform and MDT agree on every medicine assessed.');
  code.value='';mdt.value={};await load();
 }catch(e){notice.value=e instanceof ValidationError?e.message:'The case could not be recorded.';}
 finally{busy.value=false;}
}
// Import past MDT decisions from a CSV: check every row first (nothing is recorded), then record the ready rows.
const importRows=ref<ImportRow[]>([]);
const importCheck=ref<ImportResult|null>(null);
const importProblems=ref<string[]>([]);
const importFile=ref('');
function template(){saveBlob(new Blob([CSV_TEMPLATE],{type:'text/csv'}),'neumuacFQ-mdt-decisions-template.csv');}
async function chooseFile(e:Event){
 const f=(e.target as HTMLInputElement).files?.[0];importCheck.value=null;importProblems.value=[];importRows.value=[];
 if(!f||!client)return;
 if(f.size>1_000_000){importProblems.value=['The file is larger than 1 MB.'];return;}
 importFile.value=f.name;
 const parsed=parseMdtCsv(await f.text());importProblems.value=parsed.problems;
 if(parsed.problems.length||!parsed.rows.length)return;
 importRows.value=parsed.rows;busy.value=true;
 try{importCheck.value=await client.importCases(parsed.rows,true);}
 catch(err){importProblems.value=[err instanceof ValidationError?err.message:'The file could not be checked.'];}
 finally{busy.value=false;}
}
async function recordImport(){
 if(!client||!importCheck.value?.ready)return;
 busy.value=true;
 try{
  const ready=new Set(importCheck.value.rows.filter(r=>r.status==='ready').map(r=>r.row));
  const res=await client.importCases(importRows.value.filter((_,i)=>ready.has(i+1)),false);
  notice.value=`${res.recorded} ${res.recorded===1?'case':'cases'} recorded from ${importFile.value}`+(res.refused?`; ${res.refused} refused on recording.`:'.');
  importCheck.value=null;importRows.value=[];await load();
 }catch(err){notice.value=err instanceof ValidationError?err.message:'The cases could not be recorded.';}
 finally{busy.value=false;}
}
async function remove(c:string){
 if(!client)return;
 if(confirming.value!==c){confirming.value=c;return;}
 busy.value=true;
 try{await client.remove(c);notice.value=`${c} removed from the study.`;confirming.value=null;await load();}
 catch(e){notice.value=e instanceof ValidationError?e.message:'The case could not be removed.';}
 finally{busy.value=false;}
}
</script>

<template>
 <section v-if="client&&role" class="nfq-val" aria-labelledby="nfq-val-title" data-testid="validation-study">
  <header>
   <p class="nfq-val-kicker">Validation study</p>
   <h3 id="nfq-val-title">Platform answer against the MDT decision</h3>
   <p class="nfq-val-muted">The platform's EU answer is frozen when the case is recorded. Use a study code only — never a clinical record number, name or date of birth.</p>
  </header>

  <form v-if="canRecord&&firstId!==null&&secondId!==null" class="nfq-val-form" data-testid="validation-record" @submit.prevent="record">
   <label class="nfq-val-code">Study code<input v-model="code" maxlength="24" autocomplete="off" spellcheck="false" placeholder="e.g. CHUAC-FQ-012" pattern="[A-Za-z0-9][A-Za-z0-9-]{2,23}" required data-testid="validation-code"></label>
   <fieldset>
    <legend>MDT decision (leave blank if not assessed)</legend>
    <label v-for="id in IDS" :key="id">{{REGIMEN_SHORT[id]}}
     <select v-model="mdt[id]" :data-testid="'validation-mdt-'+id">
      <option value="">Not assessed</option><option value="eligible">Eligible</option><option value="not_eligible">Not eligible</option>
     </select>
    </label>
   </fieldset>
   <button type="submit" :disabled="busy">Record case</button>
  </form>
  <details v-if="full&&canRecord" class="nfq-val-import" data-testid="validation-import">
   <summary>Import past MDT decisions (CSV)</summary>
   <p class="nfq-val-muted">One row per case: study code, the two alleles as written in the report, and the MDT decision per medicine (eligible or not_eligible; leave blank if not assessed). Every row is checked first; nothing is recorded until you confirm. <button type="button" class="nfq-val-link" @click="template">Download the template</button></p>
   <input type="file" accept=".csv,text/csv" :disabled="busy" data-testid="validation-import-file" @change="chooseFile">
   <ul v-if="importProblems.length" class="nfq-val-problems" role="alert"><li v-for="p in importProblems" :key="p">{{p}}</li></ul>
   <template v-if="importCheck">
    <p class="nfq-val-muted" data-testid="validation-import-summary"><strong>{{importCheck.ready}}</strong> ready · <strong>{{importCheck.refused}}</strong> refused</p>
    <table class="nfq-val-table" data-testid="validation-import-rows">
     <thead><tr><th scope="col">Row</th><th scope="col">Study code</th><th scope="col">Alleles found</th><th scope="col">Check</th></tr></thead>
     <tbody><tr v-for="r in importCheck.rows" :key="r.row" :data-status="r.status">
      <td>{{r.row}}</td><td>{{r.caseCode}}</td><td>{{r.allele1??'—'}} / {{r.allele2??'—'}}</td><td>{{r.status==='ready'?'Ready':r.message}}</td>
     </tr></tbody>
    </table>
    <button type="button" class="nfq-val-primary" :disabled="busy||!importCheck.ready" data-testid="validation-import-record" @click="recordImport">Record {{importCheck.ready}} ready {{importCheck.ready===1?'case':'cases'}}</button>
   </template>
  </details>
  <p v-if="notice" role="status" class="nfq-val-notice" data-testid="validation-notice">{{notice}}</p>

  <p v-if="state==='loading'" role="status" class="nfq-loading">Loading the study…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-val-muted">The study summary could not be loaded. <button type="button" class="nfq-val-link" @click="load">Retry</button></p>
  <template v-else-if="summary">
   <p class="nfq-val-muted" data-testid="validation-total">{{summary.total}} {{summary.total===1?'case':'cases'}} recorded.</p>
   <table v-if="summary.perMedicine.length" class="nfq-val-table" data-testid="validation-agreement">
    <thead><tr><th scope="col">Medicine</th><th scope="col">Assessed</th><th scope="col">Agreement</th><th scope="col">Cohen's κ</th><th scope="col">Platform yes · MDT no</th><th scope="col">Platform no · MDT yes</th><th scope="col">Platform undecided</th></tr></thead>
    <tbody><tr v-for="m in summary.perMedicine" :key="m.regimenId" :data-testid="'validation-row-'+m.regimenId">
     <th scope="row">{{REGIMEN_SHORT[m.regimenId]}}</th><td>{{m.assessed}}</td><td>{{pct(m.agreement)}} <small>({{m.agree}}/{{m.decided}})</small></td>
     <td>{{m.kappa===null?'—':m.kappa.toFixed(2)}}</td><td>{{m.platformYesMdtNo}}</td><td>{{m.platformNoMdtYes}}</td><td>{{m.undecided}}</td>
    </tr></tbody>
   </table>
   <template v-if="full||mismatched.length">
    <h4 class="nfq-val-h4">{{full?'Cases':'Disagreements to review'}}</h4>
    <ul class="nfq-val-cases">
     <li v-for="c in (full?summary.cases:mismatched)" :key="c.caseCode" :data-testid="'validation-case-'+c.caseCode">
      <strong>{{c.caseCode}}</strong> · {{c.allele1}} / {{c.allele2}}
      <span v-for="k in (Object.keys(c.mdt) as RegimenId[])" :key="k" class="nfq-val-chip" :data-differs="disagreements(c).includes(k)||undefined">
       {{REGIMEN_SHORT[k]}}: platform {{DECISION_TEXT[c.platform[k]??'']??'—'}}, MDT {{DECISION_TEXT[c.mdt[k]??'']}}
      </span>
      <button v-if="canRemove" type="button" class="nfq-val-link" :disabled="busy" @click="remove(c.caseCode)">{{confirming===c.caseCode?'Confirm removal':'Remove'}}</button>
     </li>
    </ul>
   </template>
  </template>
 </section>
</template>

<style scoped>
.nfq-val{border:1px solid var(--nfq-line-strong);border-radius:14px;background:var(--nfq-paper);padding:18px 22px;margin:18px 0;color:var(--nfq-ink)}
.nfq-val-kicker{margin:0;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--nfq-accent-text)}
.nfq-val h3{margin:2px 0 0;font-size:18px}
.nfq-val-muted{margin:4px 0 0;font-size:13px;color:var(--nfq-ink-3);line-height:1.45}
.nfq-val-form{display:grid;gap:10px;margin-top:12px}
.nfq-val-form label{display:grid;gap:4px;font-size:12.5px;color:var(--nfq-ink-2)}
.nfq-val-code input{font:inherit;font-size:14px;min-height:40px;padding:6px 10px;border:1px solid var(--nfq-line-strong);border-radius:8px;max-width:260px;text-transform:uppercase;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-val-form fieldset{border:1px solid var(--nfq-line);border-radius:10px;padding:10px 12px;display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
.nfq-val-form legend{font-size:12px;color:var(--nfq-ink-3);padding:0 4px}
.nfq-val-form select{font:inherit;font-size:13px;min-height:40px;border:1px solid var(--nfq-line-strong);border-radius:8px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-val-form button{justify-self:start;font:inherit;font-size:13px;font-weight:600;min-height:40px;padding:6px 16px;border-radius:8px;border:1px solid var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent);cursor:pointer}
.nfq-val-notice{margin:10px 0 0;font-size:13px;background:var(--nfq-sunken);border-radius:8px;padding:8px 12px}
.nfq-val-table{width:100%;margin-top:10px;border-collapse:collapse;font-size:13px}
.nfq-val-table th,.nfq-val-table td{text-align:left;padding:8px 10px;border-top:1px solid var(--nfq-line)}
.nfq-val-table thead th{border-top:0;background:var(--nfq-sunken);font-size:12px;color:var(--nfq-ink-2);font-weight:650}
.nfq-val-table small{color:var(--nfq-ink-3)}
.nfq-val-h4{margin:16px 0 6px;font-size:14px}
.nfq-val-cases{margin:0;padding-left:18px;font-size:13px;line-height:1.7}
.nfq-val-chip{display:inline-block;margin-left:8px;font-size:12px;color:var(--nfq-ink-3)}
.nfq-val-chip[data-differs]{color:var(--nfq-ink);font-weight:650}
.nfq-val-import{margin-top:14px;border-top:1px solid var(--nfq-line);padding-top:10px;font-size:13px}
.nfq-val-import summary{cursor:pointer;font-weight:650;min-height:32px;display:flex;align-items:center}
.nfq-val-import input[type=file]{margin-top:8px;font:inherit;font-size:13px}
.nfq-val-problems{color:var(--nfq-danger);font-size:12.5px;margin:8px 0 0;padding-left:18px}
.nfq-val-table tr[data-status="refused"] td{color:var(--nfq-danger)}
.nfq-val-primary{margin-top:10px;font:inherit;font-size:13px;font-weight:600;min-height:40px;padding:6px 16px;border-radius:8px;border:1px solid var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent);cursor:pointer}
.nfq-val-primary:disabled{opacity:.55;cursor:not-allowed}
.nfq-val-link{font:inherit;font-size:12.5px;background:none;border:0;padding:0 6px;color:var(--nfq-accent-text);text-decoration:underline;cursor:pointer;min-height:32px}
@media (max-width:720px){.nfq-val-table{display:block;overflow-x:auto}}
</style>

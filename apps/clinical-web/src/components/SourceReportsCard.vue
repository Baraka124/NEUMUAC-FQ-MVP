<script setup lang="ts">
// Source divergence reports from the background bot: newest first, each opens as a printable document.
import {computed,onMounted,ref} from 'vue';
import {RouterLink} from 'vue-router';
import {authController} from '../services/authSession';
import {configuredSourceReportClient,REPORT_SECTIONS,SECTION_TITLE,SourceReportError,type ReportSummary} from '../services/sourceReports';
import {shortDate} from '../domain/sourceVerdict';

const props=defineProps<{canRequest:boolean}>();
const client=configuredSourceReportClient(authController);
const reports=ref<readonly ReportSummary[]>([]);
const state=ref<'loading'|'ready'|'error'>('loading');
const notice=ref('');
const requesting=ref(false);
const latest=computed(()=>reports.value[0]??null);
const older=computed(()=>reports.value.slice(1,6));

async function load(){
 if(!client){state.value='error';return;}
 state.value='loading';
 try{reports.value=await client.list();state.value='ready';}catch{state.value='error';}
}
onMounted(load);
async function request(){
 if(!client)return;requesting.value=true;notice.value='';
 try{await client.requestRun('report');notice.value='Report run requested. It appears here in about two minutes.';}
 catch(e){notice.value=e instanceof SourceReportError?e.message:'The run could not be requested.';}
 finally{requesting.value=false;}
}
const when=(r:ReportSummary)=>shortDate(r.generatedAt.slice(0,10));
</script>

<template>
 <section class="nfq-src" aria-labelledby="nfq-src-title" data-testid="source-reports-card">
  <div class="nfq-src-head">
   <div>
    <h2 id="nfq-src-title">Source divergence reports</h2>
    <p class="nfq-src-muted">Written by the background check each month: every catalogue variant whose CFTR2 or ClinVar record differs, changed, or does not exist, with source links and PubMed papers.</p>
   </div>
   <button v-if="props.canRequest" type="button" :disabled="requesting" data-testid="source-report-request" @click="request">Run a new report</button>
  </div>
  <p v-if="notice" role="status" class="nfq-src-muted">{{notice}}</p>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-src-muted">Loading reports…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-src-muted">Reports could not be loaded. <button type="button" class="nfq-src-link" @click="load">Retry</button></p>
  <p v-else-if="!latest" class="nfq-src-muted">No report has been produced yet.</p>
  <template v-else>
   <RouterLink class="nfq-src-latest" :to="'/reports/source-divergence/'+latest.id" data-testid="source-report-latest">
    <span class="nfq-src-title">Report #{{latest.id}} · {{when(latest)}}</span>
    <span class="nfq-src-counts">
     <span v-for="k in REPORT_SECTIONS" :key="k" :title="SECTION_TITLE[k]"><strong>{{latest.sections[k]}}</strong> {{SECTION_TITLE[k].toLowerCase()}}</span>
    </span>
    <span class="nfq-src-open">Open report</span>
   </RouterLink>
   <ul v-if="older.length" class="nfq-src-older">
    <li v-for="r in older" :key="r.id"><RouterLink :to="'/reports/source-divergence/'+r.id">Report #{{r.id}} · {{when(r)}}</RouterLink></li>
   </ul>
  </template>
 </section>
</template>

<style scoped>
.nfq-src{border:1px solid var(--nfq-line);border-radius:10px;background:var(--nfq-paper);padding:18px 20px;margin:16px 0;color:var(--nfq-ink)}
.nfq-src-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
.nfq-src h2{margin:0;font-size:18px}
.nfq-src-muted{color:var(--nfq-ink-3);font-size:13.5px;margin:4px 0 0}
.nfq-src-head button{flex:none;font:inherit;font-size:13px;min-height:40px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink);border-radius:6px;padding:5px 12px;cursor:pointer}
.nfq-src-link{font:inherit;background:none;border:0;padding:0;color:var(--nfq-accent-text);text-decoration:underline;cursor:pointer;min-height:40px}
.nfq-src-latest{display:grid;gap:6px;margin-top:12px;padding:12px 14px;border:1px solid var(--nfq-line);border-radius:8px;color:var(--nfq-ink);text-decoration:none}
.nfq-src-latest:hover,.nfq-src-latest:focus-visible{border-color:var(--nfq-brand)}
.nfq-src-title{font-weight:650}
.nfq-src-counts{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:12.5px;color:var(--nfq-ink-2)}
.nfq-src-counts strong{font-variant-numeric:tabular-nums}
.nfq-src-open{font-size:13px;color:var(--nfq-accent-text);font-weight:600}
.nfq-src-older{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13px}
.nfq-src-older a{color:var(--nfq-accent-text);display:inline-block;min-height:40px;line-height:40px}
@media (max-width:640px){.nfq-src-head{flex-direction:column}}
</style>

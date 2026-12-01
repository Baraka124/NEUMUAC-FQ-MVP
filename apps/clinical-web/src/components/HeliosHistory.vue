<script setup lang="ts">
/** NFQ-023 — HELIOS decision trail and calibration (approval precision per source and finding type). */
import {ref,onMounted,watch} from 'vue';
import {HeliosFindingsError,type HeliosFindingsClient,type HeliosTrailEntry,type HeliosCalibrationRow} from '../services/heliosFindings';

const props=defineProps<{client:HeliosFindingsClient;refreshKey:number}>();
const trail=ref<readonly HeliosTrailEntry[]>([]);
const calibration=ref<readonly HeliosCalibrationRow[]>([]);
const offset=ref(0);
const phase=ref<'loading'|'ready'|'error'>('loading');
const message=ref<string|null>(null);

async function load(next=0){
 phase.value='loading';
 try{
  const [t,c]=await Promise.all([props.client.trail(next),props.client.calibration()]);
  trail.value=t;calibration.value=c;offset.value=next;phase.value='ready';
 }catch(error){
  phase.value='error';message.value=error instanceof HeliosFindingsError?error.message:'HELIOS history unavailable.';
 }
}
onMounted(()=>void load(0));
watch(()=>props.refreshKey,()=>void load(0));
const pct=(v:number|null)=>v===null?'—':Math.round(v*100)+'%';
const words=(v:string|null)=>v?v.replace(/_/g,' ').toLowerCase():'—';
</script>

<template>
 <div class="hh" data-testid="helios-history">
  <p v-if="phase==='loading'" role="status" class="nfq-loading">Loading history…</p>
  <p v-else-if="phase==='error'" role="alert">{{message}}</p>
  <template v-else>
   <section aria-label="Calibration">
    <h3>Calibration</h3>
    <p class="hh-muted">Precision = approved ÷ (approved + rejected). Low precision means a scan produces more noise than signal.</p>
    <table class="hh-table">
     <thead><tr><th>Source</th><th>Finding type</th><th>Open</th><th>Approved</th><th>Rejected</th><th>Deferred</th><th>Superseded</th><th>Precision</th></tr></thead>
     <tbody><tr v-for="c in calibration" :key="c.scanSource+c.itemType">
      <td>{{words(c.scanSource)}}</td><td>{{words(c.itemType)}}</td><td>{{c.pending}}</td><td>{{c.approved}}</td>
      <td>{{c.rejected}}</td><td>{{c.deferred}}</td><td>{{c.superseded}}</td><td>{{pct(c.precision)}}</td></tr></tbody>
    </table>
   </section>
   <section aria-label="Decision trail">
    <h3>Decision trail</h3>
    <p v-if="!trail.length" class="hh-muted">No decisions recorded yet.</p>
    <ol class="hh-trail">
     <li v-for="e in trail" :key="e.id">
      <span class="hh-muted">{{e.at.slice(0,16).replace('T',' ')}}</span>
      <strong>{{words(e.action)}}</strong> · {{e.variantName ?? words(e.itemType)}} · {{e.by ?? 'unknown'}}<span v-if="e.role" class="hh-muted"> ({{e.role}})</span>
      <div v-if="e.field" class="hh-change">{{words(e.field)}}: {{e.oldValue ?? '—'}} → {{e.newValue ?? '—'}}</div>
      <div v-if="e.note" class="hh-muted">{{e.note}}</div>
     </li>
    </ol>
    <div class="helios-queue-pages" role="group" aria-label="Trail pagination">
     <button type="button" :disabled="offset===0" @click="load(offset-25)">Newer</button>
     <button type="button" :disabled="trail.length<25" @click="load(offset+25)">Older</button>
    </div>
   </section>
  </template>
 </div>
</template>

<style scoped>
.hh{display:grid;gap:1.25rem}
.hh h3{margin:0 0 .3rem}
.hh-muted{color:var(--muted,var(--nfq-ink-3));font-size:.85rem}
.hh-table{border-collapse:collapse;width:100%;font-size:.85rem}
.hh-table th,.hh-table td{text-align:left;padding:.3rem .5rem;border-bottom:1px solid var(--line,var(--nfq-line-strong))}
.hh-trail{list-style:none;margin:0;padding:0;display:grid;gap:.6rem;font-size:.9rem}
.hh-change{font-family:ui-monospace,monospace;font-size:.8rem}
</style>

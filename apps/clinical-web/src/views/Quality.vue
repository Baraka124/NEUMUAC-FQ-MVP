<script setup lang="ts">
// Quality and validation: what the platform measures about itself every night, in the open.
import {computed,onMounted,ref} from 'vue';
import {RouterLink} from 'vue-router';
import {configuredQuality,pct,STATUS_LABEL,validationReport,type QualitySnapshot} from '../services/quality';
import {versionsLine} from '../services/dataVersions';
import {openPreview} from '../documents/preview';

const load=configuredQuality();
const q=ref<QualitySnapshot|null>(null);
const state=ref<'loading'|'ready'|'error'>('loading');
onMounted(async()=>{if(!load){state.value='error';return;}try{q.value=await load();state.value='ready';}catch{state.value='error';}});
const measured=computed(()=>q.value?new Date(q.value.takenAt).toLocaleString('en-GB',{dateStyle:'long',timeStyle:'short'}):'');
const statusRows=computed(()=>q.value?Object.entries(q.value.sources.byStatus).sort((a,b)=>b[1]-a[1]):[]);
const maxStatus=computed(()=>Math.max(1,...statusRows.value.map(r=>r[1])));
const reviewed=computed(()=>q.value?(q.value.evidence.byReview.accepted??0)+(q.value.evidence.byReview.rejected??0):0);
const named=computed(()=>q.value?(q.value.evidence.byVerification.variant_in_abstract??0):0);
function report(){if(q.value)openPreview(validationReport(q.value));}
</script>

<template>
 <div class="page nfq-quality" data-testid="quality-page">
  <header class="nfq-q-head">
   <div>
    <p class="nfq-q-kicker">Quality and validation</p>
    <h1>How good is the catalogue, measured</h1>
    <p>Every night the database measures itself against CFTR2, ClinVar and the FDA label, runs the name-resolution benchmark and keeps the result. Nothing on this page is entered by hand.</p>
    <p v-if="q" class="nfq-q-when">Measured {{measured}}<template v-if="q.versions"> · {{versionsLine(q.versions)}}</template></p>
   </div>
   <button v-if="q" type="button" class="nfq-q-btn" data-testid="quality-report" @click="report">Validation report · PDF</button>
  </header>
  <p v-if="state==='loading'" role="status" class="nfq-loading">Loading the latest measurement…</p>
  <p v-else-if="state==='error'" role="alert">Quality metrics could not be loaded.</p>
  <template v-else-if="q">
   <section class="nfq-q-kpis" aria-label="Headline measures">
    <article data-testid="quality-kpi-agreement"><span>Agreement with official sources</span><strong>{{pct(q.sources.agree,q.sources.comparable)}}%</strong>
     <small>{{q.sources.agree.toLocaleString('en-GB')}} of {{q.sources.comparable.toLocaleString('en-GB')}} comparable variants · {{q.sources.disagree}} contradictions</small></article>
    <article data-testid="quality-kpi-benchmark"><span>Name resolution benchmark</span><strong>{{q.benchmark.accuracy??0}}%</strong>
     <small>{{q.benchmark.passed}} of {{q.benchmark.total}} names, checked after every deployment</small></article>
    <article><span>Catalogue only, CF-causing</span><strong>{{q.sources.catalogueOnlyCausing}}</strong>
     <small>Interpretations with no CFTR2 or ClinVar support</small></article>
    <article><span>References reviewed</span><strong>{{reviewed}} / {{q.evidence.total}}</strong>
     <small>{{named}} name the variant in the indexed abstract</small></article>
   </section>

   <section class="nfq-q-card">
    <h2>Catalogue against CFTR2 and ClinVar</h2>
    <ul class="nfq-q-bars">
     <li v-for="[k,v] in statusRows" :key="k"><span>{{STATUS_LABEL[k]??k}}</span><i :style="{width:(100*v/maxStatus)+'%'}" :data-k="k"></i><b>{{v.toLocaleString('en-GB')}}</b></li>
    </ul>
   </section>

   <section class="nfq-q-card" data-testid="quality-consistency">
    <h2>Internal consistency</h2>
    <p class="nfq-q-muted">The catalogue checked against the FDA label table and CFTR2. Each finding is a record to review, not an automatic correction.</p>
    <ul class="nfq-q-checks">
     <li v-for="c in q.consistency" :key="c.check">
      <strong>{{c.count}}</strong>
      <div><span>{{c.label}}</span>
       <small><template v-for="(e,i) in c.examples" :key="e.id"><RouterLink :to="'/variants/'+e.id">{{e.name}}</RouterLink><template v-if="i<c.examples.length-1">, </template></template><template v-if="c.count>c.examples.length">, …</template></small></div>
     </li>
    </ul>
   </section>

   <section class="nfq-q-card">
    <h2>Name resolution benchmark</h2>
    <p class="nfq-q-muted">Every name CFTR2 publishes for its 100 most frequent variants, plus hand-checked spellings from real requests (Δ, *, Ter, arrows, kb forms). {{q.benchmark.ambiguousAccepted}} CFTR2 protein names belong to two cDNA changes; reporting both is the correct answer. A regression guard, not an independent accuracy study.</p>
    <p v-if="!q.benchmark.failures.length" class="nfq-q-ok">All names resolve as expected.</p>
    <ul v-else><li v-for="f in q.benchmark.failures" :key="f.term"><code>{{f.term}}</code> expected {{f.expected}}, got {{f.status}}{{f.got?': '+f.got:''}}</li></ul>
   </section>

   <section v-if="q.history.length>1" class="nfq-q-card">
    <h2>Over time</h2>
    <table class="nfq-q-table"><thead><tr><th>Date</th><th>Agreement</th><th>Contradictions</th><th>Catalogue-only CF-causing</th><th>Benchmark</th></tr></thead>
     <tbody><tr v-for="h in q.history" :key="h.takenAt"><td>{{h.takenAt.slice(0,10)}}</td><td>{{pct(h.agree,h.comparable)}}%</td><td>{{h.disagree}}</td><td>{{h.catalogueOnlyCausing}}</td><td>{{h.benchmark??'—'}}%</td></tr></tbody></table>
   </section>
  </template>
 </div>
</template>

<style scoped>
.nfq-quality{max-width:1100px}
.nfq-q-head{display:flex;justify-content:space-between;gap:20px;align-items:flex-start}
.nfq-q-kicker{margin:0;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--nfq-accent-text)}
.nfq-q-head h1{margin:4px 0 6px}
.nfq-q-head p{margin:0 0 4px;color:var(--nfq-ink-2);max-width:70ch}
.nfq-q-when{font-size:13px;color:var(--nfq-ink-3)!important}
.nfq-q-btn{flex:none;font:inherit;font-size:13px;font-weight:600;min-height:40px;padding:6px 14px;border-radius:8px;border:1px solid var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent);cursor:pointer}
.nfq-q-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:20px 0}
.nfq-q-kpis article{border:1px solid var(--nfq-line);border-radius:12px;background:var(--nfq-paper);padding:14px 16px;display:grid;gap:4px}
.nfq-q-kpis span{font-size:12px;font-weight:650;color:var(--nfq-ink-3)}
.nfq-q-kpis strong{font-size:30px;line-height:1.1;font-variant-numeric:tabular-nums}
.nfq-q-kpis small{font-size:12px;color:var(--nfq-ink-3)}
.nfq-q-card{border:1px solid var(--nfq-line);border-radius:12px;background:var(--nfq-paper);padding:16px 20px;margin:14px 0}
.nfq-q-card h2{margin:0 0 8px;font-size:17px}
.nfq-q-muted{margin:0 0 10px;font-size:13px;color:var(--nfq-ink-3);line-height:1.45}
.nfq-q-ok{margin:0;font-weight:600;color:var(--nfq-accent-text)}
.nfq-q-bars{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.nfq-q-bars li{display:grid;grid-template-columns:minmax(200px,280px) 1fr 70px;align-items:center;gap:10px;font-size:13px}
.nfq-q-bars i{display:block;height:12px;border-radius:6px;background:var(--nfq-line-strong);min-width:2px}
.nfq-q-bars i[data-k="all_agree"]{background:var(--nfq-brand)}
.nfq-q-bars i[data-k="sources_disagree"]{background:var(--nfq-accent-text)}
.nfq-q-bars b{text-align:right;font-variant-numeric:tabular-nums}
.nfq-q-checks{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.nfq-q-checks li{display:grid;grid-template-columns:64px 1fr;gap:12px;align-items:baseline;border-top:1px solid var(--nfq-line);padding-top:10px}
.nfq-q-checks strong{font-size:22px;text-align:right;font-variant-numeric:tabular-nums}
.nfq-q-checks span{display:block;font-size:14px}
.nfq-q-checks small{font-size:12.5px;color:var(--nfq-ink-3)}
.nfq-q-checks a{color:var(--nfq-accent-text)}
.nfq-q-table{width:100%;border-collapse:collapse;font-size:13px}
.nfq-q-table th,.nfq-q-table td{text-align:left;padding:6px 8px;border-top:1px solid var(--nfq-line)}
@media (max-width:640px){.nfq-q-head{flex-direction:column}.nfq-q-bars li{grid-template-columns:1fr 60px}.nfq-q-bars i{grid-column:1/-1;grid-row:2}}
</style>

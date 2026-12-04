<script setup lang="ts">
// Regulatory pack (MDR Art. 5(5) health-institution exemption), assembled live from the platform's
// records. Reviewers and administrators only. The PDF uses the same words as the panel.
import {computed,ref,watch} from 'vue';
import {authController} from '../services/authSession';
import {researcherRole} from '../services/researchRole';
import {openPreview} from '../documents/preview';
import {affectedText,configuredRegulatoryPack,KIND_TEXT,regulatoryPackDocument,RegulatoryPackError,STATUS_TEXT,summary,TRIGGER_TEXT,type RegulatoryPack} from '../services/regulatoryPack';

const load=configuredRegulatoryPack(authController);
const role=computed(()=>researcherRole.phase==='verified'?researcherRole.role:null);
const allowed=computed(()=>role.value==='reviewer'||role.value==='administrator');
const pack=ref<RegulatoryPack|null>(null);
const state=ref<'idle'|'loading'|'ready'|'error'>('idle');
const message=ref('');
async function fetchPack(){
 if(!load||!allowed.value)return;
 state.value='loading';
 try{pack.value=await load();state.value='ready';}
 catch(e){message.value=e instanceof RegulatoryPackError?e.message:'The regulatory pack could not be loaded.';state.value='error';}
}
watch(allowed,()=>void fetchPack(),{immediate:true});
const totals=computed(()=>pack.value?summary(pack.value):null);
const utc=(iso:string|null)=>iso?iso.slice(0,16).replace('T',' ')+' UTC':'Open';
function pdf(){if(pack.value)openPreview(regulatoryPackDocument(pack.value));}
</script>

<template>
 <section v-if="load&&allowed" class="nfq-rp" aria-labelledby="nfq-rp-title" data-testid="regulatory-pack">
  <header class="nfq-rp-head">
   <div>
    <p class="nfq-rp-kicker">Regulatory pack</p>
    <h3 id="nfq-rp-title">Health-institution exemption · MDR Art. 5(5)</h3>
    <p class="nfq-rp-muted">Assembled live from the platform's own records. What only the institution can do is listed as such.</p>
   </div>
   <button v-if="pack" type="button" class="nfq-rp-pdf" data-testid="regulatory-pack-pdf" @click="pdf">Regulatory pack · PDF</button>
  </header>
  <p v-if="state==='loading'" role="status" class="nfq-loading">Assembling the pack…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-rp-muted">{{message}} <button type="button" class="nfq-rp-link" @click="fetchPack">Retry</button></p>
  <template v-else-if="pack&&totals">
   <ul class="nfq-rp-totals" data-testid="regulatory-pack-totals">
    <li data-status="met"><strong>{{totals.met}}</strong> met by the platform</li>
    <li data-status="partial"><strong>{{totals.partial}}</strong> platform part done</li>
    <li data-status="institution"><strong>{{totals.institution}}</strong> for the institution</li>
    <li data-status="open"><strong>{{totals.open}}</strong> open question</li>
    <li><strong>{{totals.actions}}</strong> corrective {{totals.actions===1?'action':'actions'}}</li>
   </ul>

   <details open>
    <summary>Conditions of the exemption</summary>
    <ol class="nfq-rp-conditions">
     <li v-for="c in pack.conditions" :key="c.code" :data-testid="'rp-condition-'+c.code">
      <div class="nfq-rp-row"><strong>{{c.source}}</strong><span class="nfq-rp-chip" :data-status="c.status">{{STATUS_TEXT[c.status]}}</span></div>
      <p>{{c.requirement}}</p>
      <p class="nfq-rp-small"><span>Platform:</span> {{c.platformEvidence}}</p>
      <p v-if="c.institutionAction" class="nfq-rp-small"><span>Institution:</span> {{c.institutionAction}}</p>
     </li>
    </ol>
   </details>

   <details>
    <summary>Corrective actions ({{pack.correctiveActions.length}})</summary>
    <ol class="nfq-rp-actions">
     <li v-for="a in pack.correctiveActions" :key="a.id" :data-testid="'rp-action-'+a.id">
      <div class="nfq-rp-row"><strong>{{a.title}}</strong><span class="nfq-rp-small">{{a.foundOn}} · {{KIND_TEXT[a.kind]??a.kind}} · {{TRIGGER_TEXT[a.trigger]??a.trigger}}</span></div>
      <p class="nfq-rp-small"><span>Problem:</span> {{a.problem}}</p>
      <p class="nfq-rp-small"><span>Action:</span> {{a.action}}<template v-if="a.source"> Source: {{a.source}}.</template></p>
      <p class="nfq-rp-small" data-testid="rp-affected"><span>Touched:</span> <template v-if="a.effect">{{a.effect}} </template>{{affectedText(a.affected)}}. Closed {{utc(a.closedAt)}}.</p>
     </li>
    </ol>
   </details>

   <details>
    <summary>Rule releases ({{pack.releases.length}})</summary>
    <table class="nfq-rp-table">
     <thead><tr><th scope="col">Rule</th><th scope="col">Live from</th><th scope="col">What it does</th></tr></thead>
     <tbody><tr v-for="r in pack.releases" :key="r.rule" :data-retired="r.retiredAt?'':undefined">
      <th scope="row">{{r.rule}}<small v-if="r.retiredAt"> · retired</small></th><td>{{utc(r.releasedAt)}}</td><td>{{r.summary}}</td>
     </tr></tbody>
    </table>
   </details>

   <details>
    <summary>Device, performance and reference data</summary>
    <dl class="nfq-rp-dl">
     <div v-for="i in pack.identity" :key="i.key"><dt>{{i.label}}</dt><dd>{{i.value}}</dd></div>
     <div><dt>Quality benchmark</dt><dd>{{pack.benchmark?`${pack.benchmark.passed} of ${pack.benchmark.total} reference genotypes as expected (${pack.benchmark.accuracy}%)`:'Not available'}}</dd></div>
     <div><dt>Validation study</dt><dd>{{pack.validationCases}} {{pack.validationCases===1?'case':'cases'}} against MDT decisions</dd></div>
     <div v-for="r in pack.references" :key="r.name"><dt>{{r.name}}</dt><dd>{{r.checkedOn??'—'}}</dd></div>
    </dl>
   </details>

   <details>
    <summary>Market scan ({{pack.marketScan.length}})</summary>
    <ul class="nfq-rp-actions">
     <li v-for="m in pack.marketScan" :key="m.product">
      <div class="nfq-rp-row"><strong>{{m.product}}</strong><span class="nfq-rp-small">{{m.maker}} · {{m.regulatoryStatus}}</span></div>
      <p class="nfq-rp-small">{{m.whyNotEquivalent}} <a :href="m.sourceUrl" target="_blank" rel="noopener noreferrer">Source ↗</a></p>
     </li>
    </ul>
   </details>
  </template>
 </section>
</template>

<style scoped>
.nfq-rp{border:1px solid var(--nfq-line-strong);border-radius:14px;background:var(--nfq-paper);padding:18px 22px;margin:18px 0;color:var(--nfq-ink)}
.nfq-rp-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;flex-wrap:wrap}
.nfq-rp-kicker{margin:0;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--nfq-accent-text)}
.nfq-rp h3{margin:2px 0 0;font-size:18px}
.nfq-rp-muted{margin:4px 0 0;font-size:13px;color:var(--nfq-ink-3);line-height:1.45}
.nfq-rp-pdf{font:inherit;font-size:13px;font-weight:600;min-height:40px;padding:6px 16px;border-radius:8px;border:1px solid var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent);cursor:pointer}
.nfq-rp-link{font:inherit;font-size:12.5px;background:none;border:0;color:var(--nfq-accent-text);text-decoration:underline;cursor:pointer}
.nfq-rp-totals{list-style:none;margin:14px 0 4px;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.nfq-rp-totals li{font-size:12.5px;padding:6px 10px;border-radius:999px;background:var(--nfq-sunken);color:var(--nfq-ink-2)}
.nfq-rp-totals li strong{color:var(--nfq-ink);margin-right:2px}
.nfq-rp details{border-top:1px solid var(--nfq-line);margin-top:12px;padding-top:10px}
.nfq-rp summary{cursor:pointer;font-weight:650;font-size:14px;min-height:32px;display:flex;align-items:center}
.nfq-rp-conditions,.nfq-rp-actions{margin:6px 0 0;padding:0;list-style:none;display:grid;gap:10px}
.nfq-rp-conditions li,.nfq-rp-actions li{border:1px solid var(--nfq-line);border-radius:10px;padding:10px 12px}
.nfq-rp-conditions p,.nfq-rp-actions p{margin:4px 0 0;font-size:13px;line-height:1.5}
.nfq-rp-row{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:baseline;font-size:13.5px}
.nfq-rp-small{font-size:12.5px;color:var(--nfq-ink-2)}
.nfq-rp-small span{font-weight:650;color:var(--nfq-ink)}
.nfq-rp-chip{font-size:11.5px;font-weight:650;padding:2px 9px;border-radius:999px;white-space:nowrap}
.nfq-rp-chip[data-status="met"]{background:var(--nfq-success-soft);color:var(--nfq-success)}
.nfq-rp-chip[data-status="partial"]{background:var(--nfq-accent-soft);color:var(--nfq-accent-text)}
.nfq-rp-chip[data-status="institution"]{background:var(--nfq-warning-soft);color:var(--nfq-warning)}
.nfq-rp-chip[data-status="open"]{background:var(--nfq-danger-soft);color:var(--nfq-danger)}
.nfq-rp-table{width:100%;border-collapse:collapse;font-size:13px;margin-top:6px}
.nfq-rp-table th,.nfq-rp-table td{text-align:left;vertical-align:top;padding:7px 9px;border-top:1px solid var(--nfq-line)}
.nfq-rp-table thead th{border-top:0;background:var(--nfq-sunken);font-size:12px;color:var(--nfq-ink-2)}
.nfq-rp-table tbody th{white-space:nowrap;font-weight:650}
.nfq-rp-table tr[data-retired] th,.nfq-rp-table tr[data-retired] td{color:var(--nfq-ink-3)}
.nfq-rp-dl{margin:6px 0 0;display:grid;gap:6px;font-size:13px}
.nfq-rp-dl div{display:grid;grid-template-columns:minmax(150px,240px) 1fr;gap:12px}
.nfq-rp-dl dt{color:var(--nfq-ink-3)}.nfq-rp-dl dd{margin:0}
.nfq-rp a{color:var(--nfq-accent-text)}
@media (max-width:720px){.nfq-rp-table{display:block;overflow-x:auto}.nfq-rp-dl div{grid-template-columns:1fr;gap:0}}
</style>

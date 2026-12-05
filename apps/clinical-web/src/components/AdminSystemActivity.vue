<script setup lang="ts">
// Administrators see every document the platform issued and everything the system did:
// database changes, rule releases, corrections, change passports, nightly checks, alerts,
// literature and Helios runs, settings and roles. Read only.
import {computed,onMounted,ref} from 'vue';
import {ACTIVITY_KINDS,ACTIVITY_LABEL,type ActivityKind,type AdminActivity,type AdminActivityClient} from '../services/adminActivity';

const props=defineProps<{client:AdminActivityClient|null}>();
const data=ref<AdminActivity|null>(null);
const state=ref<'loading'|'ready'|'error'>('loading');
const days=ref(30);
const only=ref<ActivityKind|'all'>('all');
const shown=ref(60);
async function load(){
 if(!props.client){state.value='error';return;}
 state.value='loading';
 try{data.value=await props.client.load(days.value);state.value='ready';shown.value=60;}catch{state.value='error';}
}
onMounted(load);
const counts=computed(()=>{const c=new Map<ActivityKind,number>();for(const e of data.value?.events??[])c.set(e.kind,(c.get(e.kind)??0)+1);return c;});
const events=computed(()=>(data.value?.events??[]).filter(e=>only.value==='all'||e.kind===only.value));
const when=(iso:string)=>new Date(iso).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'});
</script>

<template>
 <section class="nfq-act" aria-labelledby="nfq-act-title" data-testid="admin-activity">
  <header>
   <div>
    <h3 id="nfq-act-title">Documents and system activity</h3>
    <p>Every document the platform issued, and everything that changed what it answers or that it did by itself. Only administrators see this.</p>
   </div>
   <label class="nfq-act-range">Last
    <select v-model.number="days" aria-label="Period" data-testid="admin-activity-days" @change="load">
     <option :value="7">7 days</option><option :value="30">30 days</option><option :value="90">90 days</option><option :value="365">year</option>
    </select>
   </label>
  </header>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-act-muted">Reading the record…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-act-muted">The activity record could not be read. <button type="button" class="nfq-act-link" @click="load">Retry</button></p>
  <template v-else-if="data">
   <h4>Documents issued <small>({{data.documents.length}}, all time)</small></h4>
   <p v-if="!data.documents.length" class="nfq-act-muted">No document has been issued yet.</p>
   <table v-else class="nfq-act-docs" data-testid="admin-documents">
    <thead><tr><th>Issued</th><th>Document</th><th>Title</th><th>By</th><th>Code</th></tr></thead>
    <tbody>
     <tr v-for="d in data.documents" :key="d.code">
      <td>{{when(d.issuedAt)}}</td><td>{{d.kind}}</td><td>{{d.title}}</td><td>{{d.issuedBy??'—'}}</td>
      <td><RouterLink :to="'/verify/'+d.code" class="nfq-act-code">{{d.code}}</RouterLink></td>
     </tr>
    </tbody>
   </table>
   <h4>System activity <small>({{data.events.length}} events)</small></h4>
   <div class="nfq-act-filter" role="group" aria-label="Show">
    <button type="button" :aria-pressed="only==='all'" @click="only='all';shown=60">All</button>
    <button v-for="k in ACTIVITY_KINDS.filter(k=>counts.get(k))" :key="k" type="button" :aria-pressed="only===k" :data-testid="'admin-activity-kind-'+k" @click="only=k;shown=60">{{ACTIVITY_LABEL[k]}} {{counts.get(k)}}</button>
   </div>
   <ol class="nfq-act-list" data-testid="admin-activity-events">
    <li v-for="(e,i) in events.slice(0,shown)" :key="i" :data-kind="e.kind">
     <time :datetime="e.at">{{when(e.at)}}</time>
     <div><b>{{e.title}}</b><span v-if="e.detail" class="nfq-act-detail">{{e.detail}}</span><small v-if="e.by">by {{e.by}}</small></div>
    </li>
   </ol>
   <button v-if="events.length>shown" type="button" class="nfq-act-link" @click="shown+=100">Show more ({{events.length-shown}})</button>
  </template>
 </section>
</template>

<style scoped>
.nfq-act{border:1px solid var(--nfq-line);border-radius:10px;padding:16px 18px;margin:16px 0;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-act header{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
.nfq-act h3{margin:0;font-size:16px}
.nfq-act h4{margin:18px 0 8px;font-size:14px}
.nfq-act h4 small{font-weight:400;color:var(--nfq-ink-3)}
.nfq-act header p,.nfq-act-muted{margin:4px 0 0;font-size:13px;color:var(--nfq-ink-3)}
.nfq-act-range{font-size:13px;color:var(--nfq-ink-2);display:flex;gap:6px;align-items:center;flex:none}
.nfq-act-range select{font:inherit;font-size:13px;min-height:36px;border:1px solid var(--nfq-line-strong);border-radius:6px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-act-docs{width:100%;border-collapse:collapse;font-size:13px}
.nfq-act-docs th{text-align:left;font-size:11px;font-weight:650;letter-spacing:.05em;text-transform:uppercase;color:var(--nfq-ink-3);padding:6px 8px;border-bottom:1px solid var(--nfq-line)}
.nfq-act-docs td{padding:7px 8px;border-bottom:1px solid var(--nfq-line);vertical-align:top}
.nfq-act-code{font-family:ui-monospace,monospace;color:var(--nfq-accent-text)}
.nfq-act-filter{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
.nfq-act-filter button{font:inherit;font-size:12px;min-height:32px;padding:3px 10px;border-radius:999px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink-2);cursor:pointer}
.nfq-act-filter button[aria-pressed="true"]{border-color:var(--nfq-brand);color:var(--nfq-accent-text);font-weight:600}
.nfq-act-list{list-style:none;margin:0;padding:0;max-height:520px;overflow:auto;border-top:1px solid var(--nfq-line)}
.nfq-act-list li{display:grid;grid-template-columns:150px 1fr;gap:12px;padding:8px 4px;border-bottom:1px solid var(--nfq-line);font-size:13px}
.nfq-act-list time{color:var(--nfq-ink-3);font-size:12px}
.nfq-act-list b{font-weight:600;display:block}
.nfq-act-detail{display:block;color:var(--nfq-ink-2);margin-top:2px;overflow-wrap:anywhere}
.nfq-act-list small{display:block;color:var(--nfq-ink-3);margin-top:2px}
.nfq-act-link{font:inherit;font-size:13px;background:none;border:0;color:var(--nfq-accent-text);text-decoration:underline;cursor:pointer;padding:6px 0}
@media(max-width:620px){.nfq-act-list li{grid-template-columns:1fr;gap:2px}.nfq-act-docs th:nth-child(4),.nfq-act-docs td:nth-child(4){display:none}}
</style>

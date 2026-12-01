<script setup lang="ts">
// A member's own variant searches, grouped into visits, with a PDF of one visit or of the whole history.
// Only the member can read these (database: nfq_my_searches). Searches that matched no variant are not shown.
import {computed,onMounted,ref} from 'vue';
import {groupVisits,searchHistoryDocument,visitLabel,type OwnSearch,type SearchActivityClient} from '../services/searchActivity';
import {openPreview} from '../documents/preview';

const props=defineProps<{client:SearchActivityClient|null;memberName?:string|null}>();
const items=ref<readonly OwnSearch[]>([]);
const state=ref<'loading'|'ready'|'error'>('loading');
const open=ref<string|null>(null);
const visits=computed(()=>groupVisits(items.value));
const shown=ref(6);
const tFmt=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Madrid'});

async function load(){
 if(!props.client){state.value='error';return;}
 state.value='loading';
 try{items.value=await props.client.mySearches(1000);state.value='ready';open.value=visits.value[0]?.sessionId??null;}catch{state.value='error';}
}
onMounted(load);
const pdfVisit=(i:number)=>openPreview(searchHistoryDocument([visits.value[i]!],'visit',props.memberName??null));
const pdfHistory=()=>openPreview(searchHistoryDocument(visits.value,'history',props.memberName??null));
</script>

<template>
 <section class="nfq-ms" aria-labelledby="nfq-ms-title" data-testid="my-searches">
  <header class="nfq-ms-head">
   <div>
    <h2 id="nfq-ms-title">My searches</h2>
    <p>Variants you looked up, grouped by visit. Only you can see this list.</p>
   </div>
   <button v-if="visits.length" type="button" class="nfq-ms-pdf" data-testid="my-searches-history-pdf" @click="pdfHistory">
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 18v-6m-3 3 3 3 3-3"/></svg>
    Full history PDF
   </button>
  </header>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-ms-muted">Loading your searches…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-ms-muted">Your searches could not be loaded. <button type="button" class="nfq-ms-link" @click="load">Retry</button></p>
  <p v-else-if="!visits.length" class="nfq-ms-muted">No variant searches yet. Searches you make while signed in appear here.</p>
  <ol v-else class="nfq-ms-visits">
   <li v-for="(v,i) in visits.slice(0,shown)" :key="v.sessionId" :data-open="open===v.sessionId">
    <button type="button" class="nfq-ms-visit" :aria-expanded="open===v.sessionId" @click="open=open===v.sessionId?null:v.sessionId">
     <span class="nfq-ms-when">{{visitLabel(v)}}</span>
     <span class="nfq-ms-count">{{v.searches.length}} search{{v.searches.length===1?'':'es'}} · {{v.variants}} variant{{v.variants===1?'':'s'}}</span>
     <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>
    </button>
    <div v-if="open===v.sessionId" class="nfq-ms-body">
     <ul>
      <li v-for="s in v.searches" :key="s.id">
       <span class="nfq-ms-time">{{tFmt.format(new Date(s.searchedAt))}}</span>
       <RouterLink :to="'/variants/'+s.variantId">{{s.variantName}}</RouterLink>
       <span class="nfq-ms-names">{{[s.proteinName,s.cdnaName].filter(Boolean).join(' · ')}}</span>
       <span v-if="s.query.toLowerCase()!==s.variantName.toLowerCase()" class="nfq-ms-as">searched as <code>{{s.query}}</code></span>
      </li>
     </ul>
     <button type="button" class="nfq-ms-link" data-testid="my-searches-visit-pdf" @click="pdfVisit(i)">PDF of this visit</button>
    </div>
   </li>
  </ol>
  <button v-if="visits.length>shown" type="button" class="nfq-ms-more" @click="shown+=10">Show earlier visits</button>
 </section>
</template>

<style scoped>
.nfq-ms{border:1px solid var(--nfq-line);border-radius:12px;padding:18px 20px;margin:0 0 16px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-ms-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
.nfq-ms-head h2{margin:0;font-size:17px;letter-spacing:-.02em}
.nfq-ms-head p,.nfq-ms-muted{margin:4px 0 0;font-size:13px;color:var(--nfq-ink-3)}
.nfq-ms-pdf{display:inline-flex;align-items:center;gap:8px;min-height:38px;padding:0 14px;border-radius:10px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.nfq-ms-pdf:hover{border-color:var(--nfq-brand)}
.nfq-ms-visits{list-style:none;margin:12px 0 0;padding:0}
.nfq-ms-visits>li{border-top:1px solid var(--nfq-line)}
.nfq-ms-visit{display:flex;align-items:center;gap:12px;width:100%;min-height:46px;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.nfq-ms-when{font-weight:600;font-size:14px}
.nfq-ms-count{flex:1;font-size:12.5px;color:var(--nfq-ink-3)}
.nfq-ms-visit svg{color:var(--nfq-ink-3);transition:transform .15s}
li[data-open="true"]>.nfq-ms-visit svg{transform:rotate(180deg)}
.nfq-ms-body{padding:0 0 14px}
.nfq-ms-body ul{list-style:none;margin:0 0 8px;padding:0;display:grid;gap:6px}
.nfq-ms-body li{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;font-size:13.5px}
.nfq-ms-time{width:44px;flex:none;color:var(--nfq-ink-3);font-variant-numeric:tabular-nums;font-size:12.5px}
.nfq-ms-body a{color:var(--nfq-accent-text);font-weight:650;text-decoration:none}
.nfq-ms-body a:hover{text-decoration:underline}
.nfq-ms-names,.nfq-ms-as{font-size:12.5px;color:var(--nfq-ink-3)}
.nfq-ms-link{font:inherit;font-size:13px;background:none;border:0;padding:0;min-height:36px;color:var(--nfq-accent-text);font-weight:600;text-decoration:underline;cursor:pointer}
.nfq-ms-more{margin-top:8px;font:inherit;font-size:13px;min-height:36px;padding:0 12px;border-radius:8px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink);cursor:pointer}
</style>

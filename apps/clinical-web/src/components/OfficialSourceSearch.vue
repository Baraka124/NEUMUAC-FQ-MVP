<script setup lang="ts">
// Advanced search: looks terms up in the catalogue, CFTR2 and ClinVar together and
// explains each answer. Suggestions are offered, never applied.
import {ref,watch,onBeforeUnmount} from 'vue';
import {RouterLink} from 'vue-router';
import {configuredResolver,matchReason,type Resolution} from '../services/variantResolve';
import {track} from '../services/usage';
import {lookupClinVarLive,type LiveClinVarResult} from '../services/clinvarLiveSearch';

const props=withDefaults(defineProps<{terms:readonly string[];label?:string;compact?:boolean;auto?:boolean;preloaded?:readonly Resolution[]|null}>(),{label:'Search official sources',compact:false,auto:false,preloaded:null});
const resolve=configuredResolver();
const state=ref<'idle'|'loading'|'ready'|'error'>('idle');
const results=ref<readonly Resolution[]>([]);
let abort:AbortController|null=null;
async function run(){
 if(!resolve||!props.terms.length)return;
 abort?.abort();abort=new AbortController();state.value='loading';
 try{results.value=await resolve(props.terms,abort.signal);state.value='ready';
  track('search',{props:{advanced:true,terms:props.terms.length,found:results.value.filter(r=>r.status==='catalogue').length,official:results.value.filter(r=>r.status==='official_only').length}});}
 catch{if(!abort.signal.aborted)state.value='error';}
}
watch(()=>props.terms.join('\n'),()=>{abort?.abort();state.value='idle';results.value=[];
 if(props.preloaded&&props.preloaded.length){results.value=props.preloaded;state.value='ready';}
 else if(props.auto)void run();},{immediate:true});
watch(()=>props.preloaded,p=>{if(p&&p.length){abort?.abort();results.value=p;state.value='ready';}});
onBeforeUnmount(()=>abort?.abort());
/* Names unknown to every snapshot: ask ClinVar live (notation-like text only). */
const live=ref<Record<string,LiveClinVarResult>>({});
const livePhase=ref<'idle'|'loading'|'done'|'error'>('idle');
let liveAbort:AbortController|null=null;
watch(results,async rs=>{
 liveAbort?.abort();live.value={};livePhase.value='idle';
 const unknown=rs.filter(r=>r.status==='not_found'&&!r.suggestions.some(g=>g.reading)).map(r=>r.term);
 if(!unknown.length)return;
 const abort=new AbortController();liveAbort=abort;livePhase.value='loading';
 try{const out=await lookupClinVarLive(unknown,{signal:abort.signal});if(!abort.signal.aborted){live.value=Object.fromEntries(out.map(o=>[o.term,o]));livePhase.value='done';}}
 catch{if(!abort.signal.aborted)livePhase.value='error';}
},{immediate:true}); // results may already be present (preloaded) when this watcher starts
onBeforeUnmount(()=>liveAbort?.abort());
const STATUS={catalogue:'In your catalogue',ambiguous:'Several catalogue records',official_only:'Known to official sources · not linked to your catalogue',not_found:'Not found'} as const;
const stars=(n:number|null)=>n===null?'':' '+'★'.repeat(n)+'☆'.repeat(4-n);
</script>

<template>
 <div v-if="resolve" class="nfq-oss" :class="{compact}" data-testid="official-source-search">
  <button v-if="state!=='ready'" type="button" class="nfq-oss-run" :disabled="state==='loading'||!terms.length" data-testid="official-source-search-run" @click="run">
   <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
   {{state==='loading'?'Searching CFTR2 and ClinVar…':label}}
  </button>
  <p v-if="state==='idle'&&!compact" class="nfq-oss-note">Looks the name up in your catalogue, the CFTR2 list and ClinVar together, accepting legacy, HGVS cDNA and protein notation.</p>
  <p v-if="state==='error'" role="alert" class="nfq-oss-note">Official sources could not be searched. <button type="button" class="nfq-oss-link" @click="run">Retry</button></p>
  <ol v-if="state==='ready'" class="nfq-oss-list" aria-live="polite">
   <li v-for="r in results" :key="r.term" :data-status="r.status" data-testid="official-source-result">
    <div class="nfq-oss-head"><code>{{r.term}}</code><span class="nfq-oss-status">{{STATUS[r.status]}}</span></div>
    <template v-if="r.status==='catalogue'||r.status==='ambiguous'">
     <p v-for="m in r.matches" :key="m.variantId" class="nfq-oss-match">
      <RouterLink :to="'/variants/'+m.variantId">{{m.legacyName}}</RouterLink>
      <small>{{[m.proteinName,m.cdnaName].filter(Boolean).join(' · ')}}</small>
      <small class="nfq-oss-why">Matched because {{matchReason(m)}}.</small>
     </p>
     <p v-for="a in r.aliasNotes" :key="'a'+a.variantId" class="nfq-oss-note">Also listed as an alias of <RouterLink :to="'/variants/'+a.variantId">{{a.legacyName}}</RouterLink> (a source quirk; the match above is by the variant's own name).</p>
    </template>
    <template v-else-if="r.status==='official_only'">
     <p v-for="o in r.official" :key="o.origin+o.name" class="nfq-oss-match">
      <a v-if="o.origin==='clinvar'&&o.variationId" :href="'https://www.ncbi.nlm.nih.gov/clinvar/variation/'+o.variationId+'/'" target="_blank" rel="noopener noreferrer">ClinVar {{o.clinvarAccession}}</a>
      <a v-else :href="'https://cftr2.org/mutation/general/'+encodeURIComponent(o.name)+'/'" target="_blank" rel="noopener noreferrer">CFTR2 {{o.name}}</a>
      <small>{{o.origin==='clinvar'?o.name:o.raw}}</small>
      <small class="nfq-oss-why">{{o.origin==='clinvar'?(o.clinvarClassification??'No classification')+stars(o.clinvarStars):(o.cftr2Determination??'No CFTR2 determination')}}</small>
     </p>
     <p class="nfq-oss-note">No catalogue record is linked to this name. It may be new to your catalogue, or recorded there under another name; a curator can link or add it with this source.</p>
    </template>
    <template v-else>
     <p v-if="!r.suggestions.length" class="nfq-oss-note">No catalogue, CFTR2 or ClinVar snapshot record uses this name. Check the notation, or the variant may not be described yet.</p>
     <div v-else class="nfq-oss-sugg">
      <span class="nfq-oss-label">Did you mean</span>
      <p v-for="g in r.suggestions" :key="g.raw+(g.variantId??'')">
       <RouterLink v-if="g.variantId" :to="'/variants/'+g.variantId">{{g.legacyName??g.raw}}</RouterLink><code v-else>{{g.raw}}</code>
       <small>{{g.reading??('similar name'+(g.legacyName&&g.legacyName!==g.raw?' ('+g.raw+')':'')+(g.origin==='clinvar'&&!g.variantId?' · ClinVar only':''))}}</small>
      </p>
     </div>
     <div v-if="r.status==='not_found'&&!r.suggestions.some(g=>g.reading)" class="nfq-oss-live" data-testid="official-source-live">
      <span class="nfq-oss-label">Live ClinVar</span>
      <p v-if="livePhase==='loading'" class="nfq-oss-note">Asking ClinVar directly…</p>
      <p v-else-if="livePhase==='error'" class="nfq-oss-note">ClinVar could not be reached right now.</p>
      <template v-else-if="live[r.term]">
       <p v-if="!live[r.term]!.sent" class="nfq-oss-note">Not sent: only text that looks like variant notation is looked up outside the platform.</p>
       <p v-else-if="!live[r.term]!.records.length" class="nfq-oss-note">ClinVar has no CFTR record under this name today.</p>
       <template v-else>
        <p v-for="c in live[r.term]!.records" :key="c.variationId" class="nfq-oss-match">
         <a :href="c.url" target="_blank" rel="noopener noreferrer">ClinVar {{c.accession}}</a><small>{{c.title}}</small>
         <small class="nfq-oss-why">{{c.classification??'No classification'}}{{stars(c.stars)}} · newer than this month's snapshot, not in your catalogue</small>
        </p>
        <a v-if="live[r.term]!.total>live[r.term]!.records.length&&live[r.term]!.searchUrl" class="nfq-oss-note" :href="live[r.term]!.searchUrl!" target="_blank" rel="noopener noreferrer">All {{live[r.term]!.total}} in ClinVar</a>
       </template>
      </template>
     </div>
    </template>
   </li>
  </ol>
 </div>
</template>

<style scoped>
.nfq-oss{display:grid;gap:8px;margin-top:10px;text-align:left}
.nfq-oss-run{justify-self:start;display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:6px 14px;border-radius:8px;border:1px solid var(--nfq-brand);background:transparent;color:var(--nfq-accent-text);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.nfq-oss-run:hover{background:var(--nfq-sunken)}
.nfq-oss-run:disabled{opacity:.7;cursor:progress}
.nfq-oss-run:focus-visible{outline:2px solid var(--nfq-brand);outline-offset:2px}
.nfq-oss-note{margin:0;font-size:12.5px;color:var(--nfq-ink-3);line-height:1.45}
.nfq-oss-note a{color:var(--nfq-accent-text)}
.nfq-oss-link{font:inherit;background:none;border:0;padding:0 4px;color:var(--nfq-accent-text);text-decoration:underline;cursor:pointer}
.nfq-oss-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.nfq-oss-list>li{border:1px solid var(--nfq-line);border-radius:10px;padding:10px 12px;background:var(--nfq-paper);display:grid;gap:5px}
.nfq-oss-list>li[data-status="catalogue"]{box-shadow:inset 3px 0 0 var(--nfq-success,var(--nfq-class-iii))}
.nfq-oss-list>li[data-status="official_only"]{box-shadow:inset 3px 0 0 var(--nfq-brand)}
.nfq-oss-list>li[data-status="not_found"],.nfq-oss-list>li[data-status="ambiguous"]{box-shadow:inset 3px 0 0 var(--nfq-warning)}
.nfq-oss-head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;align-items:center}
.nfq-oss-head code,.nfq-oss-sugg code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;background:var(--nfq-sunken);border-radius:5px;padding:1px 6px;color:var(--nfq-ink)}
.nfq-oss-status{font-size:11.5px;font-weight:650;color:var(--nfq-ink-2)}
.nfq-oss-match,.nfq-oss-sugg p{margin:0;display:flex;flex-wrap:wrap;gap:2px 10px;align-items:baseline;font-size:13.5px}
.nfq-oss-match a,.nfq-oss-sugg a{color:var(--nfq-accent-text);font-weight:650}
.nfq-oss-match small,.nfq-oss-sugg small{font-size:12px;color:var(--nfq-ink-3)}
.nfq-oss-why{flex-basis:100%;color:var(--nfq-ink-2)!important}
.nfq-oss-label{font-size:10.5px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--nfq-ink-3)}
.nfq-oss-sugg{display:grid;gap:4px}
.nfq-oss-live{display:grid;gap:3px;padding-top:6px;border-top:1px dashed var(--nfq-line)}
.compact .nfq-oss-run{min-height:36px;font-size:12.5px}
</style>

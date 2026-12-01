<script setup lang="ts">
// NFQ-006 / NFQ-029 — what to curate next: searches that found nothing, and the most-searched
// unclassified variants. Reviewers map a missed search to a recorded variant or dismiss it.
import {onMounted,reactive,ref} from 'vue';
import {RouterLink} from 'vue-router';
import {authController,authSessionProvider} from '../services/authSession';
import {createReadOnlyRepository,readConfigFromEnvironment} from '../services/liveVariants';
import {configuredCurationClient,CurationError,type CurationWorklist,type SearchMiss} from '../services/curationWorklist';

const props=defineProps<{canDecide:boolean}>();
const client=configuredCurationClient(authController);
const cfg=readConfigFromEnvironment();
const variants=cfg?createReadOnlyRepository(cfg,fetch,authSessionProvider):null;
const data=ref<CurationWorklist|null>(null);
const state=ref<'loading'|'ready'|'error'>('loading');
const open=ref<string|null>(null);
const form=reactive({target:'',note:'',busy:false,error:'',done:''});

async function load(){
 if(!client){state.value='error';return;}
 state.value='loading';
 try{data.value=await client.worklist(10);state.value='ready';}catch{state.value='error';}
}
onMounted(load);

function start(m:SearchMiss){open.value=m.id;form.target='';form.note='';form.error='';form.done='';}
async function decide(m:SearchMiss,decision:'mapped'|'dismissed'){
 if(!client)return;
 form.busy=true;form.error='';
 try{
  let variantId:string|null=null;
  if(decision==='mapped'){
   const hit=variants&&form.target.trim()?await variants.resolveExact(form.target.trim()):null;
   if(!hit)throw new CurationError('invalid','No recorded variant has exactly that name. Use its legacy, protein or cDNA name.');
   variantId=hit.id;
  }
  await client.decide(m.id,decision,variantId,form.note);
  form.done=decision==='mapped'?'Mapped.':'Dismissed.';open.value=null;await load();
 }catch(e){form.error=e instanceof CurationError?e.message:'The decision could not be saved.';}
 finally{form.busy=false;}
}
const when=(d:string)=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
</script>

<template>
 <section class="nfq-cw" aria-labelledby="nfq-cw-title" data-testid="curation-worklist">
  <h2 id="nfq-cw-title">Curation worklist</h2>
  <p class="nfq-cw-lead">What to curate next: searches that found no recorded variant, and the unclassified variants people look up most.</p>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-cw-muted">Loading worklist…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-cw-muted">The worklist could not be loaded. <button type="button" @click="load">Retry</button></p>
  <template v-else-if="data">
   <p v-if="form.done" role="status" class="nfq-cw-ok">{{form.done}}</p>
   <h3>Searches with no result <span>{{data.openMissTotal}} open</span></h3>
   <p v-if="!data.misses.length" class="nfq-cw-muted">No open missed searches.</p>
   <ol v-else class="nfq-cw-list">
    <li v-for="m in data.misses" :key="m.id">
     <div class="nfq-cw-row">
      <div><code>{{m.query}}</code><br><small>{{m.missCount}} searches · {{m.uniqueSessions}} visits · last {{when(m.lastSeenAt)}}</small></div>
      <button v-if="props.canDecide&&open!==m.id" type="button" @click="start(m)">Decide</button>
     </div>
     <form v-if="open===m.id" class="nfq-cw-form" @submit.prevent>
      <label>Recorded variant this search should find <input v-model="form.target" placeholder="e.g. F508del" autocomplete="off"></label>
      <label>Note (10–500 characters) <textarea v-model="form.note" rows="2" maxlength="500" placeholder="e.g. Common alias of F508del; alias added to the record"></textarea></label>
      <div class="nfq-cw-actions">
       <button type="button" :disabled="form.busy" @click="decide(m,'mapped')">Map to variant</button>
       <button type="button" :disabled="form.busy" class="nfq-cw-secondary" @click="decide(m,'dismissed')">Dismiss (not a CFTR variant)</button>
       <button type="button" class="nfq-cw-link" @click="open=null">Cancel</button>
      </div>
      <p v-if="form.error" role="alert" class="nfq-cw-error">{{form.error}}</p>
     </form>
    </li>
   </ol>
   <h3>Most-searched unclassified variants <span>{{data.unclassifiedTotal}} unclassified</span></h3>
   <ol class="nfq-cw-list">
    <li v-for="v in data.variants" :key="v.id"><div class="nfq-cw-row">
     <div><RouterLink :to="'/variants/'+v.id">{{v.legacyName}}</RouterLink><br><small>{{v.searchHits}} searches<template v-if="v.gapScore!==null"> · documentation gap {{v.gapScore}}<template v-if="v.gapLevel"> ({{v.gapLevel.toLowerCase()}})</template></template></small></div>
    </div></li>
   </ol>
  </template>
 </section>
</template>

<style scoped>
.nfq-cw{border:1px solid var(--nfq-line);border-radius:10px;background:var(--nfq-paper);padding:18px 20px;margin:16px 0;color:var(--nfq-ink)}
.nfq-cw h2{margin:0;font-size:18px}.nfq-cw h3{font-size:14px;margin:16px 0 6px}.nfq-cw h3 span{font-weight:400;color:var(--nfq-ink-3);font-size:12.5px;margin-left:6px}
.nfq-cw-lead,.nfq-cw-muted{color:var(--nfq-ink-3);font-size:13.5px}
.nfq-cw-ok{color:var(--nfq-success);font-size:13px}.nfq-cw-error{color:var(--nfq-danger);font-size:13px}
.nfq-cw-list{list-style:none;margin:0;padding:0}
.nfq-cw-list li{border-top:1px solid var(--nfq-line);padding:8px 0}
.nfq-cw-row{display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:14px}
.nfq-cw-row small{color:var(--nfq-ink-3)}.nfq-cw-row a{color:var(--nfq-accent-text);font-weight:600}
.nfq-cw button{font:inherit;font-size:13px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink);border-radius:6px;padding:5px 10px;cursor:pointer}
.nfq-cw-form{display:grid;gap:8px;margin-top:8px;padding:10px;background:var(--nfq-sunken);border-radius:8px}
.nfq-cw-form label{display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600}
.nfq-cw-form input,.nfq-cw-form textarea{font:inherit;font-size:14px;color:var(--nfq-ink);background:var(--nfq-paper);border:1px solid var(--nfq-line-strong);border-radius:6px;padding:6px 8px}
.nfq-cw-actions{display:flex;flex-wrap:wrap;gap:8px}
.nfq-cw-actions button:first-child{background:var(--nfq-brand);color:var(--nfq-on-accent);border-color:var(--nfq-brand)}
.nfq-cw-link{border:0!important;background:none!important;color:var(--nfq-accent-text)!important}
</style>

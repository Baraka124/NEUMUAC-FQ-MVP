<script setup lang="ts">
// Bot-drafted corrections: high-confidence differences from official sources, ready for a
// curator to adopt (submitted under their own name) and a second person to review.
import {computed,onMounted,ref} from 'vue';
import {RouterLink} from 'vue-router';
import {authController} from '../services/authSession';
import {CATEGORY_LABEL,CATEGORY_NOTE,configuredDraftClient,DRAFT_CATEGORIES,DraftError,fieldLabel,type CurationDraft,type DraftCategory} from '../services/curationDrafts';

const props=defineProps<{canAdopt:boolean;canDismiss:boolean}>();
const client=configuredDraftClient(authController);
const PAGE=15;
const category=ref<DraftCategory>('cdna_partial');
const counts=ref<Partial<Record<DraftCategory,number>>>({});
const drafts=ref<CurationDraft[]>([]);
const state=ref<'loading'|'ready'|'error'>('loading');
const busy=ref<number|null>(null);
const dismissing=ref<number|null>(null);
const note=ref('');
const notice=ref('');
const total=computed(()=>Object.values(counts.value).reduce((a,b)=>a+(b??0),0));
const more=computed(()=>(counts.value[category.value]??0)>drafts.value.length);

async function load(reset=true){
 if(!client){state.value='error';return;}
 if(reset){state.value='loading';drafts.value=[];}
 try{const r=await client.list(category.value,PAGE,reset?0:drafts.value.length);counts.value=r.counts;drafts.value=reset?[...r.drafts]:[...drafts.value,...r.drafts];state.value='ready';
  if(reset&&!r.drafts.length){const next=DRAFT_CATEGORIES.find(c=>(r.counts[c]??0)>0);if(next&&next!==category.value){category.value=next;await load();}}}
 catch{state.value='error';}
}
onMounted(()=>void load());
function choose(c:DraftCategory){category.value=c;notice.value='';void load();}
function drop(d:CurationDraft){drafts.value=drafts.value.filter(x=>x.id!==d.id);const n=counts.value[d.category];if(n)counts.value={...counts.value,[d.category]:n-1};}
async function adopt(d:CurationDraft){
 if(!client)return;busy.value=d.id;notice.value='';
 try{const pid=await client.adopt(d.id);drop(d);notice.value=`${d.legacyName}: submitted as your proposal #${pid}. Another reviewer must approve it.`;}
 catch(e){notice.value=e instanceof DraftError?e.message:'The draft could not be adopted.';if(e instanceof DraftError&&e.kind==='not-open')drop(d);}
 finally{busy.value=null;}
}
async function dismiss(d:CurationDraft){
 if(!client)return;
 if(note.value.trim().length<5){notice.value='Give a short reason for dismissing (kept with the draft).';return;}
 busy.value=d.id;notice.value='';
 try{await client.dismiss(d.id,note.value.trim());drop(d);dismissing.value=null;note.value='';notice.value=`${d.legacyName}: draft dismissed.`;}
 catch(e){notice.value=e instanceof DraftError?e.message:'The draft could not be dismissed.';}
 finally{busy.value=null;}
}
</script>

<template>
 <section class="nfq-cd" aria-labelledby="nfq-cd-title" data-testid="curation-drafts">
  <header class="nfq-cd-head">
   <div>
    <h2 id="nfq-cd-title">Bot-drafted corrections <span v-if="state==='ready'">{{total}} open</span></h2>
    <p>Differences from CFTR2 the source bot is confident about, written up with source and reason. Adopting submits the draft as your own proposal; a second reviewer still decides.</p>
   </div>
  </header>
  <div v-if="state!=='error'" class="nfq-cd-tabs" role="tablist" aria-label="Draft type">
   <button v-for="c in DRAFT_CATEGORIES" v-show="(counts[c]??0)>0||c===category" :key="c" type="button" role="tab" :aria-selected="category===c" :data-testid="'curation-drafts-tab-'+c" @click="choose(c)">
    {{CATEGORY_LABEL[c]}} <span>{{counts[c]??0}}</span>
   </button>
  </div>
  <p v-if="state==='ready'" class="nfq-cd-muted">{{CATEGORY_NOTE[category]}}</p>
  <p v-if="notice" role="status" class="nfq-cd-notice">{{notice}}</p>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-cd-muted">Loading drafts…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-cd-muted">Drafts could not be loaded. <button type="button" class="nfq-cd-link" @click="load()">Retry</button></p>
  <p v-else-if="!drafts.length" class="nfq-cd-muted">No open drafts. The bot writes new ones after each monthly source refresh.</p>
  <ol v-else class="nfq-cd-list">
   <li v-for="d in drafts" :key="d.id" data-testid="curation-draft">
    <div class="nfq-cd-top">
     <RouterLink :to="'/variants/'+d.variantId" class="nfq-cd-variant">{{d.legacyName}}</RouterLink>
     <span class="nfq-cd-field">{{fieldLabel(d.field)}}</span>
     <small>{{d.sourceReference}}</small>
    </div>
    <div class="nfq-cd-diff">
     <code class="from">{{d.currentValue??'Not recorded'}}</code><span aria-hidden="true">→</span><code class="to">{{d.proposedValue}}</code>
    </div>
    <p class="nfq-cd-why">{{d.rationale}}</p>
    <div class="nfq-cd-actions">
     <template v-if="dismissing===d.id">
      <label class="nfq-sr-only" :for="'nfq-cd-note-'+d.id">Reason for dismissing</label>
      <input :id="'nfq-cd-note-'+d.id" v-model="note" maxlength="600" placeholder="Reason (kept with the draft)"/>
      <button type="button" :disabled="busy===d.id" @click="dismiss(d)">Confirm dismiss</button>
      <button type="button" class="nfq-cd-link" @click="dismissing=null;note=''">Cancel</button>
     </template>
     <template v-else>
      <button v-if="props.canAdopt" type="button" class="nfq-cd-primary" :disabled="busy===d.id" data-testid="curation-draft-adopt" @click="adopt(d)">{{busy===d.id?'Submitting…':'Adopt as my proposal'}}</button>
      <button v-if="props.canDismiss" type="button" :disabled="busy===d.id" @click="dismissing=d.id;note=''">Dismiss</button>
     </template>
    </div>
   </li>
  </ol>
  <button v-if="state==='ready'&&more" type="button" class="nfq-cd-more" @click="load(false)">Show more ({{(counts[category]??0)-drafts.length}} left)</button>
 </section>
</template>

<style scoped>
.nfq-cd{border:1px solid var(--nfq-line);border-radius:10px;background:var(--nfq-paper);padding:18px 20px;margin:16px 0;color:var(--nfq-ink)}
.nfq-cd h2{margin:0;font-size:18px}
.nfq-cd h2 span{font-size:13px;font-weight:500;color:var(--nfq-ink-3);margin-left:6px}
.nfq-cd-head p,.nfq-cd-muted{margin:4px 0 0;font-size:13px;color:var(--nfq-ink-3)}
.nfq-cd-notice{margin:8px 0 0;font-size:13px;color:var(--nfq-ink-2)}
.nfq-cd-tabs{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.nfq-cd-tabs button{display:inline-flex;gap:6px;align-items:center;min-height:40px;padding:5px 12px;border-radius:999px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink-2);font:inherit;font-size:13px;cursor:pointer}
.nfq-cd-tabs button[aria-selected="true"]{border-color:var(--nfq-brand);background:var(--nfq-sunken);color:var(--nfq-ink);font-weight:650}
.nfq-cd-tabs span{font-variant-numeric:tabular-nums;color:var(--nfq-ink-3)}
.nfq-cd-list{list-style:none;margin:10px 0 0;padding:0}
.nfq-cd-list>li{border-top:1px solid var(--nfq-line);padding:12px 0;display:grid;gap:6px}
.nfq-cd-top{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}
.nfq-cd-variant{font-weight:650;color:var(--nfq-accent-text)}
.nfq-cd-field{font-size:11px;font-weight:650;letter-spacing:.05em;text-transform:uppercase;color:var(--nfq-ink-3)}
.nfq-cd-top small{font-size:12px;color:var(--nfq-ink-3)}
.nfq-cd-diff{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.nfq-cd-diff code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;background:var(--nfq-sunken);border-radius:5px;padding:2px 7px;overflow-wrap:anywhere}
.nfq-cd-diff .from{color:var(--nfq-ink-3);text-decoration:line-through;text-decoration-color:var(--nfq-ink-3)}
.nfq-cd-why{margin:0;font-size:13px;color:var(--nfq-ink-2);line-height:1.45}
.nfq-cd-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.nfq-cd-actions input{flex:1 1 240px;font:inherit;font-size:13px;min-height:40px;padding:6px 10px;border:1px solid var(--nfq-line-strong);border-radius:8px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-cd-actions button,.nfq-cd-more{font:inherit;font-size:13px;min-height:40px;padding:5px 12px;border-radius:8px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink);cursor:pointer}
.nfq-cd-actions .nfq-cd-primary{border-color:var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent);font-weight:600}
.nfq-cd-actions button:disabled{opacity:.6;cursor:progress}
.nfq-cd-more{margin-top:8px}
.nfq-cd-link{font:inherit;background:none!important;border:0!important;padding:0 4px;color:var(--nfq-accent-text)!important;text-decoration:underline;cursor:pointer;min-height:40px}
</style>

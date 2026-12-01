<script setup lang="ts">
// Every reference — bot- or human-added — needs a reviewer's decision before it counts as
// evidence. The queue shows what the PubMed check found so the reviewer decides on facts.
import {computed,onMounted,reactive,ref} from 'vue';
import {RouterLink} from 'vue-router';
import {authController} from '../services/authSession';
import {configuredEvidenceReviewClient,EvidenceReviewError,type ReviewItem} from '../services/evidenceReview';
import {VERIFICATION_LABEL} from '../domain/evidenceReview';

const props=defineProps<{canDecide:boolean}>();
const client=configuredEvidenceReviewClient(authController);
const items=ref<readonly ReviewItem[]>([]);
const state=ref<'loading'|'ready'|'error'>('loading');
const open=ref<number|null>(null);
const form=reactive({note:'',busy:false,error:'',done:''});
const filter=ref<'all'|'named'|'not-named'|'other'>('all');

async function load(){
 if(!client){state.value='error';return;}
 state.value='loading';
 try{items.value=await client.queue(200);state.value='ready';}catch{state.value='error';}
}
onMounted(load);

const counts=computed(()=>({
 named:items.value.filter(i=>i.verification==='variant_in_abstract').length,
 notNamed:items.value.filter(i=>i.verification==='not_in_abstract'||i.verification==='component_in_abstract').length,
 other:items.value.filter(i=>!['variant_in_abstract','not_in_abstract','component_in_abstract'].includes(i.verification)).length
}));
const shown=computed(()=>items.value.filter(i=>
 filter.value==='all'||
 (filter.value==='named'&&i.verification==='variant_in_abstract')||
 (filter.value==='not-named'&&(i.verification==='not_in_abstract'||i.verification==='component_in_abstract'))||
 (filter.value==='other'&&!['variant_in_abstract','not_in_abstract','component_in_abstract'].includes(i.verification))));

function suggestion(i:ReviewItem){
 if(i.duplicateOf)return 'Duplicate of reference '+i.duplicateOf+' for the same variant and PMID.';
 if(i.verification==='variant_in_abstract')return 'Paper names '+(i.matchedName??'the variant')+' in its title or abstract.';
 if(i.verification==='not_in_abstract'&&i.variantsSharingPmid>=3)return 'Variant not named, and this PMID is attached to '+i.variantsSharingPmid+' different variants.';
 return '';
}
function start(i:ReviewItem){open.value=i.id;form.note=suggestion(i);form.error='';form.done='';}
async function decide(i:ReviewItem,decision:'accepted'|'rejected'){
 if(!client)return;
 form.busy=true;form.error='';
 try{
  await client.decide(i.id,decision,form.note);
  form.done=(decision==='accepted'?'Accepted':'Rejected')+': reference '+i.id+'.';
  open.value=null;items.value=items.value.filter(x=>x.id!==i.id);
 }catch(e){form.error=e instanceof EvidenceReviewError?e.message:'The decision could not be saved.';}
 finally{form.busy=false;}
}
const pubmed=(p:string)=>'https://pubmed.ncbi.nlm.nih.gov/'+p+'/';
</script>

<template>
 <section class="nfq-er" aria-labelledby="nfq-er-title" data-testid="evidence-review-queue">
  <h2 id="nfq-er-title">Evidence review</h2>
  <p class="nfq-er-lead">Every reference needs a reviewer's decision before it counts as evidence, including those added by bots. The PubMed check only reads titles and abstracts: a variant reported only in full-text tables shows as not named.</p>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-er-muted">Loading review queue…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-er-muted">The review queue could not be loaded. <button type="button" @click="load">Retry</button></p>
  <template v-else>
   <p v-if="form.done" role="status" class="nfq-er-ok">{{form.done}}</p>
   <div class="nfq-er-filters" role="group" aria-label="Filter review queue">
    <button type="button" :aria-pressed="filter==='all'" @click="filter='all'">All pending <span>{{items.length}}</span></button>
    <button type="button" :aria-pressed="filter==='named'" @click="filter='named'">Variant named <span>{{counts.named}}</span></button>
    <button type="button" :aria-pressed="filter==='not-named'" @click="filter='not-named'">Not named <span>{{counts.notNamed}}</span></button>
    <button type="button" :aria-pressed="filter==='other'" @click="filter='other'">Not PubMed <span>{{counts.other}}</span></button>
   </div>
   <p v-if="!shown.length" class="nfq-er-muted">Nothing pending here.</p>
   <ol v-else class="nfq-er-list">
    <li v-for="i in shown" :key="i.id" :data-verification="i.verification">
     <div class="nfq-er-row">
      <div class="nfq-er-main">
       <RouterLink :to="'/variants/'+i.variantId">{{i.variantName}}</RouterLink>
       <span class="nfq-er-title">{{i.indexedTitle??i.title??'Untitled reference'}}</span>
       <small>
        <template v-if="i.indexedJournal">{{i.indexedJournal}}<template v-if="i.indexedYear"> ({{i.indexedYear}})</template> · </template>
        <a v-if="i.pmid" :href="pubmed(i.pmid)" target="_blank" rel="noopener noreferrer">PMID {{i.pmid}}</a>
        <a v-else-if="i.url" :href="i.url" target="_blank" rel="noopener noreferrer">{{i.type??'link'}}</a>
        <template v-if="i.addedBy"> · added by {{i.addedBy}}</template>
       </small>
       <span class="nfq-er-check" :data-verification="i.verification">{{VERIFICATION_LABEL[i.verification]}}<template v-if="i.matchedName"> ({{i.matchedName}})</template></span>
       <small v-if="i.duplicateOf" class="nfq-er-warn">Duplicate of reference {{i.duplicateOf}}</small>
       <small v-else-if="i.variantsSharingPmid>=3" class="nfq-er-warn">This PMID is attached to {{i.variantsSharingPmid}} variants</small>
      </div>
      <button v-if="props.canDecide&&open!==i.id" type="button" @click="start(i)">Decide</button>
     </div>
     <form v-if="open===i.id" class="nfq-er-form" @submit.prevent>
      <label>Reason (10–500 characters) <textarea v-model="form.note" rows="2" maxlength="500"></textarea></label>
      <div class="nfq-er-actions">
       <button type="button" :disabled="form.busy" data-testid="evidence-review-accept" @click="decide(i,'accepted')">Accept as evidence</button>
       <button type="button" :disabled="form.busy" class="nfq-er-secondary" data-testid="evidence-review-reject" @click="decide(i,'rejected')">Reject</button>
       <button type="button" class="nfq-er-link" @click="open=null">Cancel</button>
      </div>
      <p v-if="form.error" role="alert" class="nfq-er-error">{{form.error}}</p>
     </form>
    </li>
   </ol>
  </template>
 </section>
</template>

<style scoped>
.nfq-er{border:1px solid var(--nfq-line);border-radius:10px;background:var(--nfq-paper);padding:18px 20px;margin:16px 0;color:var(--nfq-ink)}
.nfq-er h2{margin:0;font-size:18px}
.nfq-er-lead,.nfq-er-muted{color:var(--nfq-ink-3);font-size:13.5px}
.nfq-er-ok{color:var(--nfq-success);font-size:13px}.nfq-er-error{color:var(--nfq-danger);font-size:13px}
.nfq-er-filters{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}
.nfq-er-filters button[aria-pressed="true"]{background:var(--nfq-accent-soft);border-color:var(--nfq-accent-text);color:var(--nfq-accent-text)}
.nfq-er-filters span{color:var(--nfq-ink-3);margin-left:4px}
.nfq-er-list{list-style:none;margin:0;padding:0}
.nfq-er-list li{border-top:1px solid var(--nfq-line);padding:10px 0}
.nfq-er-row{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;font-size:14px}
.nfq-er-main{display:flex;flex-direction:column;gap:3px;min-width:0}
.nfq-er-main a{color:var(--nfq-accent-text);font-weight:600}
.nfq-er-title{overflow-wrap:anywhere}
.nfq-er-main small{color:var(--nfq-ink-3)}
.nfq-er-check{font-size:12.5px;color:var(--nfq-ink-2)}
.nfq-er-check[data-verification="variant_in_abstract"]{color:var(--nfq-success)}
.nfq-er-check[data-verification="not_in_abstract"],.nfq-er-check[data-verification="component_in_abstract"]{color:var(--nfq-warning)}
.nfq-er-main .nfq-er-warn{color:var(--nfq-warning)}
.nfq-er button{font:inherit;font-size:13px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink);border-radius:6px;padding:5px 10px;cursor:pointer}
.nfq-er-form{display:grid;gap:8px;margin-top:8px;padding:10px;background:var(--nfq-sunken);border-radius:8px}
.nfq-er-form label{display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600}
.nfq-er-form textarea{font:inherit;font-size:14px;color:var(--nfq-ink);background:var(--nfq-paper);border:1px solid var(--nfq-line-strong);border-radius:6px;padding:6px 8px}
.nfq-er-actions{display:flex;flex-wrap:wrap;gap:8px}
.nfq-er-actions button:first-child{background:var(--nfq-brand);color:var(--nfq-on-accent);border-color:var(--nfq-brand)}
.nfq-er-link{border:0!important;background:none!important;color:var(--nfq-accent-text)!important}
</style>

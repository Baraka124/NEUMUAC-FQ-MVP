<script setup lang="ts">
// Changes in official sources that touch catalogue variants. The catalogue is never
// overwritten: a reviewer reads the change, decides whether the catalogue needs editing,
// and acknowledges it so it leaves the queue.
import {onMounted,ref} from 'vue';
import {RouterLink} from 'vue-router';
import {authController} from '../services/authSession';
import {configuredSourceChangesClient,SourceChangesError,type SourceChangeItem} from '../services/sourceChanges';
import {shortDate} from '../domain/sourceVerdict';

const props=defineProps<{canDecide:boolean}>();
const client=configuredSourceChangesClient(authController);
const items=ref<readonly SourceChangeItem[]>([]);
const state=ref<'loading'|'ready'|'error'>('loading');
const busy=ref<number|null>(null);
const notice=ref('');

async function load(){
 if(!client){state.value='error';return;}
 state.value='loading';
 try{items.value=await client.list();state.value='ready';}catch{state.value='error';}
}
onMounted(load);
async function acknowledge(i:SourceChangeItem){
 if(!client)return;busy.value=i.id;notice.value='';
 try{await client.acknowledge(i.id);items.value=items.value.filter(x=>x.id!==i.id);notice.value='Acknowledged: '+i.variantName+'.';}
 catch(e){notice.value=e instanceof SourceChangesError?e.message:'Could not acknowledge.';}
 finally{busy.value=null;}
}
const label=(i:SourceChangeItem)=>i.kind==='removed'?'removed from the list':i.kind==='reclassified'?'reclassified':'review status changed';
const mismatch=(i:SourceChangeItem)=>!!i.catalogueValue&&!!i.newValue&&i.catalogueValue!==i.newValue&&i.kind==='reclassified';
</script>

<template>
 <section class="nfq-scq" aria-labelledby="nfq-scq-title" data-testid="source-changes-queue">
  <h2 id="nfq-scq-title">Official source changes</h2>
  <p class="nfq-scq-lead">CFTR2 releases and ClinVar updates are checked every month. Changes affecting catalogue variants appear here; the catalogue is never changed automatically.</p>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-scq-muted">Loading source changes…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-scq-muted">Source changes could not be loaded. <button type="button" @click="load">Retry</button></p>
  <template v-else>
   <p v-if="notice" role="status" class="nfq-scq-muted">{{notice}}</p>
   <p v-if="!items.length" class="nfq-scq-muted">No pending source changes.</p>
   <ol v-else class="nfq-scq-list">
    <li v-for="i in items" :key="i.id" :data-kind="i.kind">
     <div class="nfq-scq-main">
      <RouterLink :to="'/variants/'+i.variantId">{{i.variantName}}</RouterLink>
      <span>{{i.source==='cftr2'?'CFTR2':'ClinVar'}} {{label(i)}} on {{shortDate(i.toSnapshot)}}<template v-if="i.kind!=='removed'">: {{i.oldValue??'—'}} → {{i.newValue??'—'}}</template><template v-else> (was {{i.oldValue??'—'}})</template></span>
      <small>Your catalogue: {{i.catalogueValue??'not interpreted'}}<strong v-if="mismatch(i)"> · differs from the new value</strong></small>
     </div>
     <button v-if="props.canDecide" type="button" :disabled="busy===i.id" @click="acknowledge(i)">Acknowledge</button>
    </li>
   </ol>
  </template>
 </section>
</template>

<style scoped>
.nfq-scq{border:1px solid var(--nfq-line);border-radius:10px;background:var(--nfq-paper);padding:18px 20px;margin:16px 0;color:var(--nfq-ink)}
.nfq-scq h2{margin:0;font-size:18px}
.nfq-scq-lead,.nfq-scq-muted{color:var(--nfq-ink-3);font-size:13.5px}
.nfq-scq-list{list-style:none;margin:0;padding:0}
.nfq-scq-list li{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-top:1px solid var(--nfq-line);padding:10px 0;font-size:14px}
.nfq-scq-main{display:flex;flex-direction:column;gap:3px;min-width:0}
.nfq-scq-main a{color:var(--nfq-accent-text);font-weight:600}
.nfq-scq-main small{color:var(--nfq-ink-3)}
.nfq-scq-main strong{color:var(--nfq-warning)}
.nfq-scq button{font:inherit;font-size:13px;min-height:40px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink);border-radius:6px;padding:5px 10px;cursor:pointer}
</style>

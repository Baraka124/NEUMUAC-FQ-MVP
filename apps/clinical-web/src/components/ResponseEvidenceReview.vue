<script setup lang="ts">
// Clinical review of observed response evidence (Burgel 2024, Table 4). Nothing here is shown to
// users until a clinician administrator approves it; every decision is recorded under their account.
import {computed,onMounted,ref} from 'vue';
import {RouterLink} from 'vue-router';
import {authController} from '../services/authSession';
import {readConfigFromEnvironment} from '../services/liveVariants';
import {approvable,CATEGORY_LABEL,counts,createResponseEvidenceClient,decisionProblem,GROUP_LABEL,MATCH_LABEL,STATUS_LABEL,
 type Decision,type EvidenceQueue,type EvidenceRecord,type ReviewStatus} from '../services/responseEvidence';

const config=readConfigFromEnvironment();
const client=config&&authController?createResponseEvidenceClient(config,authController):null;
const queue=ref<EvidenceQueue|null>(null);
const phase=ref<'loading'|'ready'|'error'>('loading');
const message=ref('');
const status=ref<ReviewStatus>('awaiting_review');
const match=ref<'all'|'ready'|'confirm'>('all');
const selected=ref<Set<number>>(new Set());
const note=ref('');
const busy=ref(false);
const feedback=ref('');

const all=computed(()=>queue.value?.items??[]);
const tally=computed(()=>counts(all.value));
const shown=computed(()=>all.value.filter(r=>r.status===status.value&&
 (match.value==='all'||(match.value==='ready'?r.variant!==null:r.variant===null))));
const selectable=shown;
const allChecked=computed(()=>selectable.value.length>0&&selectable.value.every(r=>selected.value.has(r.id)));
const source=computed(()=>queue.value?.sources[0]??null);

async function load(){
 if(!client){phase.value='error';message.value='Sign in as an administrator to review evidence.';return;}
 phase.value='loading';
 try{queue.value=await client.queue();phase.value='ready';selected.value=new Set();}
 catch(e){phase.value='error';message.value=e instanceof Error?e.message:'The review queue could not be read.';}
}
onMounted(load);
function toggle(id:number){const s=new Set(selected.value);s.has(id)?s.delete(id):s.add(id);selected.value=s;}
function toggleAll(){selected.value=allChecked.value?new Set():new Set(selectable.value.map(r=>r.id));}
function setStatus(s:ReviewStatus){status.value=s;selected.value=new Set();feedback.value='';}

async function decide(d:Decision,ids:readonly number[],variant:number|null=null){
 if(!client)return;
 const problem=decisionProblem(d,ids,note.value,all.value,variant);
 if(problem){feedback.value=problem;return;}
 busy.value=true;feedback.value='';
 try{
  const n=await client.decide(ids,d,note.value.trim()||null,variant);
  feedback.value=`${n} ${n===1?'record':'records'} → ${STATUS_LABEL[d]}. Recorded under your account.`;
  note.value='';await load();
 }catch(e){feedback.value=e instanceof Error?e.message:'The decision could not be recorded.';}
 finally{busy.value=false;}
}
const selectedIds=computed(()=>[...selected.value]);
const selectedApprovable=computed(()=>selectedIds.value.length>0&&selectedIds.value.every(i=>{const r=all.value.find(x=>x.id===i);return r?approvable(r):false;}));
const nLine=(r:EvidenceRecord)=>r.n?` (${r.n} ${r.n===1?'person':'people'})`:'';
</script>

<template>
 <section class="nfq-rev" aria-labelledby="nfq-rev-title" data-testid="response-evidence-review">
  <div class="nfq-gov-section-heading">
   <div><span class="nfq-gov-label">CLINICAL REVIEW · BEFORE ANYONE SEES IT</span><h2 id="nfq-rev-title">Observed response evidence</h2></div>
   <button type="button" class="nfq-rev-ghost" :disabled="phase==='loading'||busy" @click="load">Refresh</button>
  </div>
  <p class="nfq-rev-intro">Each line is one cell of
   <a v-if="source" :href="source.url" target="_blank" rel="noopener noreferrer">{{source.citation}}</a><template v-else>the source table</template>,
   {{all[0]?.locator??'Table 4'}}: the response to ETI observed in people of the French compassionate programme. Check it against the paper, then approve it to add it to the evidence passport. Unmatched names cannot be approved until their catalogue match is confirmed.</p>

  <p v-if="phase==='loading'" role="status" class="nfq-rev-muted">Loading the review queue…</p>
  <p v-else-if="phase==='error'" role="alert" class="nfq-rev-error">{{message}}</p>
  <template v-else>
   <div class="nfq-rev-tabs" role="group" aria-label="Review status">
    <button v-for="s in (['awaiting_review','needs_change','approved','rejected'] as const)" :key="s" type="button" :aria-pressed="status===s" @click="setStatus(s)">{{STATUS_LABEL[s]}} · {{tally[s]}}</button>
   </div>
   <div class="nfq-rev-tabs" role="group" aria-label="Catalogue match">
    <button type="button" :aria-pressed="match==='all'" @click="match='all'">All</button>
    <button type="button" :aria-pressed="match==='ready'" @click="match='ready'">Matched</button>
    <button type="button" :aria-pressed="match==='confirm'" @click="match='confirm'">Match to confirm</button>
   </div>

   <div v-if="shown.length" class="nfq-rev-wrap">
    <table class="nfq-rev-table">
     <thead><tr>
      <th scope="col"><input type="checkbox" :checked="allChecked" aria-label="Select all shown" @change="toggleAll"></th>
      <th scope="col">As printed</th><th scope="col">Observed</th><th scope="col">Paper's prediction</th><th scope="col">Catalogue</th><th scope="col">Review</th>
     </tr></thead>
     <tbody>
      <tr v-for="r in shown" :key="r.id" :data-status="r.status">
       <td><input type="checkbox" :checked="selected.has(r.id)" :aria-label="'Select '+r.printedName" @change="toggle(r.id)"></td>
       <td class="mono">{{r.printedName}}<small v-if="r.complex">complex allele</small></td>
       <td :data-cat="r.category">{{CATEGORY_LABEL[r.category]}}{{nLine(r)}}</td>
       <td>{{GROUP_LABEL[r.group]}}</td>
       <td>
        <RouterLink v-if="r.variant" :to="'/variants/'+r.variant.id" class="mono">{{r.variant.legacyName}}</RouterLink>
        <template v-else-if="r.suggested">
         <span class="mono">{{r.suggested.legacyName}}?</span>
         <button type="button" class="nfq-rev-link" :disabled="busy" @click="decide('approved',[r.id],r.suggested.id)">Confirm match and approve</button>
        </template>
        <span v-else class="nfq-rev-muted">—</span>
        <small>{{MATCH_LABEL[r.match]}}<template v-if="r.variant?.cdnaName"> · {{r.variant.cdnaName}}</template></small>
       </td>
       <td><small v-if="r.reviewedBy">{{r.reviewedBy}} · {{r.reviewedAt?.slice(0,10)}}</small><small v-if="r.note">{{r.note}}</small></td>
      </tr>
     </tbody>
    </table>
   </div>
   <p v-else class="nfq-rev-muted" role="status">No records in this view.</p>

   <div class="nfq-rev-actions">
    <label>Note <small>(required to reject or send back)</small><textarea v-model="note" rows="2" maxlength="1000"></textarea></label>
    <div>
     <button type="button" class="nfq-rev-primary" :disabled="busy||!selectedApprovable" @click="decide('approved',selectedIds)">Approve {{selectedIds.length||''}}</button>
     <button type="button" class="nfq-rev-ghost" :disabled="busy||!selectedIds.length" @click="decide('needs_change',selectedIds)">Needs change</button>
     <button type="button" class="nfq-rev-ghost" :disabled="busy||!selectedIds.length" @click="decide('rejected',selectedIds)">Reject</button>
     <button v-if="status!=='awaiting_review'" type="button" class="nfq-rev-ghost" :disabled="busy||!selectedIds.length" @click="decide('awaiting_review',selectedIds)">Reopen</button>
    </div>
   </div>
   <p v-if="feedback" role="status" class="nfq-rev-feedback">{{feedback}}</p>
  </template>
 </section>
</template>

<style scoped>
.nfq-rev{margin-top:28px}
.nfq-rev-intro{max-width:860px}
.nfq-rev-muted{opacity:.7}
.nfq-rev-error{color:var(--nfq-danger)}
.nfq-rev-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}
.nfq-rev-tabs button{font-size:.82rem;border:1px solid var(--nfq-line-strong);background:none;border-radius:999px;padding:4px 12px;color:inherit;cursor:pointer}
.nfq-rev-tabs button[aria-pressed=true]{background:var(--nfq-accent);border-color:transparent;color:var(--nfq-on-accent)}
.nfq-rev-wrap{overflow:auto;max-height:560px;border:1px solid var(--nfq-line-strong);border-radius:14px}
.nfq-rev-table{border-collapse:collapse;width:100%;font-size:.88rem}
.nfq-rev-table th{position:sticky;top:0;background:var(--nfq-paper);text-align:left;font-weight:600;padding:10px 12px;border-bottom:1px solid var(--nfq-line-strong)}
.nfq-rev-table td{padding:9px 12px;border-top:1px solid var(--nfq-line);vertical-align:top}
.nfq-rev-table small{display:block;opacity:.7;font-size:.8rem}
.nfq-rev-table td[data-cat=responsive],.nfq-rev-table td[data-cat=probably_responsive]{color:var(--nfq-accent)}
.nfq-rev-table td[data-cat=non_responsive],.nfq-rev-table td[data-cat=probably_non_responsive]{color:var(--nfq-l3-maybe)}
.mono{font-family:'IBM Plex Mono',ui-monospace,monospace}
.nfq-rev-link{background:none;border:0;padding:0 0 0 6px;color:var(--nfq-accent);text-decoration:underline;cursor:pointer;font:inherit}
.nfq-rev-actions{display:flex;gap:16px;align-items:flex-end;flex-wrap:wrap;margin-top:12px}
.nfq-rev-actions label{flex:1 1 320px;display:flex;flex-direction:column;gap:4px;font-size:.85rem}
.nfq-rev-actions textarea{font:inherit;padding:8px 10px;border-radius:10px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-rev-actions div{display:flex;gap:8px;flex-wrap:wrap}
.nfq-rev-primary{background:var(--nfq-accent);color:var(--nfq-on-accent);border:0;border-radius:10px;padding:9px 16px;font-weight:600;cursor:pointer}
.nfq-rev-primary:disabled,.nfq-rev-ghost:disabled{opacity:.5;cursor:default}
.nfq-rev-ghost{background:none;border:1px solid var(--nfq-line-strong);border-radius:10px;padding:8px 14px;color:inherit;cursor:pointer}
.nfq-rev-feedback{margin-top:8px}
</style>

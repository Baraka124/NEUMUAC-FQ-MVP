<script setup lang="ts">
// NFQ-040 — save the current pair as a case and reopen saved cases (signed-in research members).
import {computed,onMounted,ref,watch} from 'vue';
import {authController} from '../services/authSession';
import {researcherRole} from '../services/researchRole';
import {caseInputProblem,configuredGenotypeCaseClient,GenotypeCaseError,type SavedCaseSummary} from '../services/genotypeCases';

const props=defineProps<{firstId:string|null;secondId:string|null}>();
const client=configuredGenotypeCaseClient(authController);
const member=computed(()=>!!client&&authController?.state.phase==='signed-in'&&researcherRole.phase==='verified'&&researcherRole.role!==null);
const code=ref('');const note=ref('');
const saving=ref(false);const status=ref('');const error=ref('');
const cases=ref<SavedCaseSummary[]>([]);const listState=ref<'idle'|'loading'|'ready'|'error'>('idle');
const problem=computed(()=>caseInputProblem(code.value,note.value));

async function load(){
 if(!client||!member.value)return;
 listState.value='loading';
 try{cases.value=await client.list();listState.value='ready';}catch{listState.value='error';}
}
onMounted(load);
watch(member,load);

async function save(){
 if(!client||!props.firstId||!props.secondId||problem.value)return;
 saving.value=true;error.value='';status.value='';
 try{
  await client.save(props.firstId,props.secondId,code.value,note.value);
  status.value='Case saved.';code.value='';note.value='';await load();
 }catch(e){error.value=e instanceof GenotypeCaseError?e.message:'The case could not be saved.';}
 finally{saving.value=false;}
}
async function archive(c:SavedCaseSummary){
 if(!client)return;
 if(!window.confirm('Archive case '+(c.caseCode||'#'+c.id)+'? It will no longer appear in your list.'))return;
 try{await client.archive(c.id);await load();}catch(e){error.value=e instanceof GenotypeCaseError?e.message:'The case could not be archived.';}
}
const fmt=(d:string)=>new Date(d).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'});
</script>

<template>
 <section v-if="member" class="nfq-gc" aria-labelledby="nfq-gc-title" data-testid="genotype-cases">
  <h2 id="nfq-gc-title">Saved cases</h2>
  <form v-if="firstId&&secondId" class="nfq-gc-form" @submit.prevent="save">
   <label>Case code <span>optional · never a name, NHC or ID number</span>
    <input v-model="code" maxlength="24" pattern="[A-Za-z0-9_-]{1,24}" placeholder="e.g. MDT-2026-014" autocomplete="off"></label>
   <label class="nfq-gc-note">Note <span>optional · {{note.length}}/500</span>
    <textarea v-model="note" maxlength="500" rows="2"></textarea></label>
   <button type="submit" :disabled="saving||!!problem">{{saving?'Saving…':'Save this pair as a case'}}</button>
   <p v-if="problem" class="nfq-gc-error" role="alert">{{problem}}</p>
  </form>
  <p v-if="status" role="status" class="nfq-gc-ok">{{status}}</p>
  <p v-if="error" role="alert" class="nfq-gc-error">{{error}}</p>
  <p v-if="listState==='loading'" class="nfq-gc-muted" role="status">Loading your cases…</p>
  <p v-else-if="listState==='error'" class="nfq-gc-muted" role="alert">Your saved cases could not be loaded. <button type="button" @click="load">Retry</button></p>
  <p v-else-if="listState==='ready'&&!cases.length" class="nfq-gc-muted">No saved cases yet.</p>
  <ul v-else-if="cases.length" class="nfq-gc-list">
   <li v-for="c in cases" :key="c.id">
    <div><strong>{{c.caseCode||'Case #'+c.id}}</strong> · {{c.allele1Name}} / {{c.allele2Name}}<br><small>{{c.label}} · saved {{fmt(c.savedAt)}}</small></div>
    <div class="nfq-gc-actions">
     <router-link :to="{path:'/genotype',query:{a:c.allele1Id,b:c.allele2Id}}">Open</router-link>
     <router-link :to="{path:'/genotype/report',query:{case:c.id}}">MDT report</router-link>
     <button type="button" @click="archive(c)">Archive</button>
    </div>
   </li>
  </ul>
 </section>
</template>

<style scoped>
.nfq-gc{border:1px solid var(--nfq-line);border-radius:10px;background:var(--nfq-paper);padding:16px 20px;margin:16px 0;color:var(--nfq-ink)}
.nfq-gc h2{margin:0 0 10px;font-size:17px}
.nfq-gc-form{display:grid;grid-template-columns:minmax(180px,260px) 1fr auto;gap:10px 14px;align-items:end}
.nfq-gc-form label{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600}
.nfq-gc-form label span{font-weight:400;font-size:11.5px;color:var(--nfq-ink-3)}
.nfq-gc-form input,.nfq-gc-form textarea{font:inherit;font-size:14px;color:var(--nfq-ink);background:var(--nfq-paper);border:1px solid var(--nfq-line-strong);border-radius:6px;padding:6px 8px;resize:vertical}
.nfq-gc-form button{font:inherit;font-size:14px;font-weight:600;color:var(--nfq-on-accent);background:var(--nfq-brand);border:0;border-radius:6px;padding:8px 14px;cursor:pointer}
.nfq-gc-form button:disabled{opacity:.55;cursor:not-allowed}
.nfq-gc-error{grid-column:1/-1;color:var(--nfq-danger);font-size:13px;margin:4px 0 0}
.nfq-gc-ok{color:var(--nfq-success);font-size:13px}
.nfq-gc-muted{color:var(--nfq-ink-3);font-size:13px}
.nfq-gc-list{list-style:none;margin:12px 0 0;padding:0}
.nfq-gc-list li{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:9px 0;border-top:1px solid var(--nfq-line);font-size:14px}
.nfq-gc-list small{color:var(--nfq-ink-3)}
.nfq-gc-actions{display:flex;gap:12px;align-items:center;font-size:13px;white-space:nowrap}
.nfq-gc-actions a{color:var(--nfq-accent-text)}
.nfq-gc-actions button{font:inherit;font-size:13px;background:none;border:0;color:var(--nfq-danger);cursor:pointer;padding:0}
@media(max-width:640px){.nfq-gc-form{grid-template-columns:1fr}.nfq-gc-list li{flex-direction:column;align-items:flex-start}}
</style>

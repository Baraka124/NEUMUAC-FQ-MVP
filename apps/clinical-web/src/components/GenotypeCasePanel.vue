<script setup lang="ts">
// NFQ-040 — save the current pair as a case and reopen saved cases (signed-in research members).
import {computed,onMounted,ref,watch} from 'vue';
import {dateTime,locale,t} from '../i18n';
import {authController} from '../services/authSession';
import {researcherRole} from '../services/researchRole';
import {caseInputProblem,configuredGenotypeCaseClient,GenotypeCaseError,type CaseNotice,type SavedCaseSummary} from '../services/genotypeCases';
import {STATUS_TEXT} from '../services/genotypeAnswer';
import {basisEs,STATUS_ES} from '../services/answerEs';
import {REGIMEN_SHORT,type RegimenId} from '../services/genotypeAnswer';

const props=defineProps<{firstId:string|null;secondId:string|null}>();
const client=configuredGenotypeCaseClient(authController);
const member=computed(()=>!!client&&authController?.state.phase==='signed-in'&&researcherRole.phase==='verified'&&researcherRole.role!==null);
const code=ref('');const note=ref('');
const saving=ref(false);const status=ref('');const error=ref('');
const cases=ref<SavedCaseSummary[]>([]);const listState=ref<'idle'|'loading'|'ready'|'error'>('idle');
const problem=computed(()=>{const p=caseInputProblem(code.value,note.value);if(!p)return null;return p.startsWith('Case code')?t('gc.codeProblem'):t('gc.noteProblem');});

// Case watch: answers of saved cases that changed after a nightly re-check.
const notices=ref<CaseNotice[]>([]);
async function loadNotices(){if(!client||!member.value)return;try{notices.value=await client.notices();}catch{notices.value=[];}}
async function markSeen(){if(!client||!notices.value.length)return;try{await client.markSeen(notices.value.map(n=>n.id));notices.value=[];}catch{error.value=t('gc.noticeSeenFailed');}}
const ROLE:Record<string,{en:string;es:string}>={eu:{en:'EU',es:'UE'},us:{en:'US',es:'EE.UU.'},ch:{en:'Switzerland',es:'Suiza'}};
const es=computed(()=>locale.value==='es');
const roleText=(r:string)=>es.value?ROLE[r]?.es??r:ROLE[r]?.en??r;
const statusText=(x:string)=>(es.value?STATUS_ES:STATUS_TEXT)[x as keyof typeof STATUS_TEXT]??x;
const basisText=(b:string|null)=>b?(es.value?basisEs(b).text:b):'';
const regimenText=(k:string)=>REGIMEN_SHORT[k as RegimenId]??k;
async function load(){
 if(!client||!member.value)return;
 listState.value='loading';void loadNotices();
 try{cases.value=await client.list();listState.value='ready';}catch{listState.value='error';}
}
onMounted(load);
watch(member,load);

async function save(){
 if(!client||!props.firstId||!props.secondId||problem.value)return;
 saving.value=true;error.value='';status.value='';
 try{
  await client.save(props.firstId,props.secondId,code.value,note.value);
  status.value=t('gc.saved');code.value='';note.value='';await load();
 }catch(e){error.value=e instanceof GenotypeCaseError&&locale.value==='en'?e.message:t('gc.saveFailed');}
 finally{saving.value=false;}
}
async function archive(c:SavedCaseSummary){
 if(!client)return;
 if(!window.confirm(t('gc.archiveConfirm',{name:c.caseCode||'#'+c.id})))return;
 try{await client.archive(c.id);await load();}catch(e){error.value=e instanceof GenotypeCaseError&&locale.value==='en'?e.message:t('gc.archiveFailed');}
}
const fmt=(d:string)=>dateTime(d);
// The EU answer frozen with the case, per medicine: ✓ eligible, ✗ not eligible, ? check or undetermined.
const MARK:Record<string,string>={eligible:'✓',not_eligible:'✗'};
function euLine(c:SavedCaseSummary):string{
 if(!c.eu)return t('gc.retiredRule');
 return (Object.keys(REGIMEN_SHORT) as RegimenId[]).filter(k=>c.eu![k]).map(k=>REGIMEN_SHORT[k]+' '+(MARK[c.eu![k]!]??'?')).join(' · ');
}
</script>

<template>
 <section v-if="member" class="nfq-gc" aria-labelledby="nfq-gc-title" data-testid="genotype-cases">
  <h2 id="nfq-gc-title">{{t('gc.title')}}</h2>
  <section v-if="notices.length" class="nfq-gc-notices" aria-labelledby="nfq-gc-notices-title" data-testid="case-notices">
   <header><h3 id="nfq-gc-notices-title">{{t('gc.noticesTitle',{n:notices.length})}}</h3><button type="button" data-testid="case-notices-seen" @click="markSeen">{{t('gc.noticesSeen')}}</button></header>
   <p class="nfq-gc-notices-intro">{{t('gc.noticesIntro')}}</p>
   <article v-for="n in notices" :key="n.id" class="nfq-gc-notice" :data-testid="'case-notice-'+n.id">
    <p class="nfq-gc-notice-head"><b>{{n.caseCode||t('gc.case',{id:n.caseId})}}</b> · {{n.alleles[0]}} / {{n.alleles[1]}} · <span>{{n.since==='saved'?t('gc.noticeSinceSaved'):t('gc.noticeSinceCheck')}} · {{fmt(n.detectedAt)}}</span></p>
    <ul>
     <li v-for="(c,i) in n.changes" :key="i" :data-to="c.to">
      <b>{{regimenText(c.regimen)}} · {{roleText(c.role)}}</b>: {{statusText(c.from)}} → <strong>{{statusText(c.to)}}</strong>
      <small v-if="c.basis"> {{basisText(c.basis)}}</small>
      <a v-if="c.source" :href="c.source" target="_blank" rel="noopener noreferrer">{{t('gc.noticeSource')}}</a>
     </li>
    </ul>
    <router-link :to="{path:'/genotype/report',query:{case:n.caseId}}">{{t('gc.report')}}</router-link>
   </article>
  </section>
  <form v-if="firstId&&secondId" class="nfq-gc-form" @submit.prevent="save">
   <label>{{t('gc.code')}} <span>{{t('gc.codeHint')}}</span>
    <input v-model="code" maxlength="24" pattern="[A-Za-z0-9_-]{1,24}" placeholder="e.g. MDT-2026-014" autocomplete="off"></label>
   <label class="nfq-gc-note">{{t('gc.note')}} <span>{{t('gc.noteHint',{n:note.length})}}</span>
    <textarea v-model="note" maxlength="500" rows="2"></textarea></label>
   <button type="submit" :disabled="saving||!!problem">{{saving?t('gc.saving'):t('gc.save')}}</button>
   <p v-if="problem" class="nfq-gc-error" role="alert">{{problem}}</p>
  </form>
  <p v-if="status" role="status" class="nfq-gc-ok">{{status}}</p>
  <p v-if="error" role="alert" class="nfq-gc-error">{{error}}</p>
  <p v-if="listState==='loading'" class="nfq-gc-muted" role="status">{{t('gc.loading')}}</p>
  <p v-else-if="listState==='error'" class="nfq-gc-muted" role="alert">{{t('gc.loadFailed')}} <button type="button" @click="load">{{t('gi.retry')}}</button></p>
  <p v-else-if="listState==='ready'&&!cases.length" class="nfq-gc-muted">{{t('gc.empty')}}</p>
  <ul v-else-if="cases.length" class="nfq-gc-list">
   <li v-for="c in cases" :key="c.id">
    <div><strong>{{c.caseCode||t('gc.case',{id:c.id})}}</strong> · {{c.allele1Name}} / {{c.allele2Name}}<br><small><span :data-testid="'case-eu-'+c.id">{{c.eu?t('gc.eu')+' ':''}}{{euLine(c)}}</span> · {{t('gc.savedOn',{when:fmt(c.savedAt)})}}</small></div>
    <div class="nfq-gc-actions">
     <router-link :to="{path:'/genotype',query:{a:c.allele1Id,b:c.allele2Id}}">{{t('gc.open')}}</router-link>
     <router-link :to="{path:'/genotype/report',query:{case:c.id}}">{{t('gc.report')}}</router-link>
     <button type="button" @click="archive(c)">{{t('gc.archive')}}</button>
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
.nfq-gc-notices{border:1px solid var(--nfq-accent,#2979ff);border-radius:12px;padding:14px 16px;margin:10px 0 16px;background:color-mix(in srgb,var(--nfq-accent,#2979ff) 7%,transparent)}
.nfq-gc-notices header{display:flex;justify-content:space-between;align-items:center;gap:12px}
.nfq-gc-notices h3{margin:0;font-size:1rem}
.nfq-gc-notices-intro{margin:6px 0 10px;font-size:.9rem;opacity:.85}
.nfq-gc-notice{padding:10px 0;border-top:1px solid var(--nfq-line,#e2e7ee)}
.nfq-gc-notice-head{margin:0 0 6px}
.nfq-gc-notice-head span{opacity:.75;font-size:.88rem}
.nfq-gc-notice ul{margin:0 0 6px;padding-left:18px}
.nfq-gc-notice li{margin:4px 0}
.nfq-gc-notice li small{display:block;opacity:.8}
</style>

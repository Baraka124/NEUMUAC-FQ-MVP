<script setup lang="ts">
/**
 * NFQ-022/023 — HELIOS findings inbox for verified research members.
 * Reviewers can claim, approve, reject or defer; contributors read only.
 */
import {computed,ref,watch,onMounted,onUnmounted} from 'vue';
import {
 FINDINGS_PAGE_SIZE,ETI_TIERS,ALYFTREK_TIERS,HeliosFindingsError,decisionProblem,
 type FindingVerification,type HeliosFinding,type HeliosFindingsClient,type HeliosFindingsPage,type FindingStatus,type FindingPriority,type FindingDecision
} from '../services/heliosFindings';

const props=defineProps<{client:HeliosFindingsClient;canReview:boolean}>();
const emit=defineEmits<{(e:'decided'):void}>();

const TYPE_LABELS:Record<string,string>={
 INTERNAL_LOGIC:'Therapy logic',CONTRADICTION:'Source conflict',INTERNAL_DUPLICATE:'Possible duplicate',
 INTERNAL_NAMING:'Nomenclature',INTERNAL_ORPHAN:'Unclassified, in demand',NEW_EVIDENCE:'New evidence',
 MISS_RESOLVED:'Search miss resolved',HUMAN_MISS_FLAG:'Clinician flag',REGIONAL_SIGNAL:'Regional signal',
 EXTERNAL_GUIDELINE:'Guideline',DRIFT_ALERT:'Drift',PATTERN_SIGNAL:'Pattern'
};
const FIELD_LABELS:Record<string,string>={eti_prediction:'ETI response',alyftrek_prediction:'Vanza/teza/deu response',
 cftr_class:'CFTR class',class_subtype:'Class subtype',legacy_name:'Legacy name'};
const TIER_LABELS:Record<string,string>={fda_approved:'FDA label: approved',fda_non_responsive:'FDA: non-responsive',
 literature:'Peer-reviewed literature',insufficient:'Insufficient evidence',clinical_trial:'Clinical trial',
 frt_assay:'FRT assay',extrapolation:'Extrapolation'};
const label=(t:string)=>TYPE_LABELS[t]??t.toLowerCase().replace(/_/g,' ');

const status=ref<FindingStatus>('pending');
const itemType=ref<string|null>(null);
const priority=ref<FindingPriority|null>(null);
const offset=ref(0);
const page=ref<HeliosFindingsPage|null>(null);
const phase=ref<'loading'|'ready'|'empty'|'error'>('loading');
const message=ref<string|null>(null);
const selectedId=ref<string|null>(null);
const selected=computed(()=>page.value?.items.find(f=>f.id===selectedId.value)??null);
const typeCounts=computed(()=>Object.entries(page.value?.counts??{}).sort((a,b)=>b[1]-a[1]));

let controller:AbortController|null=null;let version=0;
const verdicts=ref<Readonly<Record<string,string>>>({});
const verdictTotals=ref<Readonly<Record<string,number>>>({});
const BADGE:Record<string,string>={supported:'Supported',contradicted:'Contradicted',conflict:'Sources disagree'};
async function load(next=offset.value){
 controller?.abort();const run=++version;controller=new AbortController();
 phase.value='loading';message.value=null;
 try{
  const p=await props.client.list({status:status.value,itemType:itemType.value,priority:priority.value,offset:next},controller.signal);
  if(run!==version)return;
  page.value=p;offset.value=next;phase.value=p.items.length?'ready':'empty';
  // Nightly official-source verdicts: advice shown on each card; they never decide anything.
  void props.client.verdicts(p.items.map(f=>f.id),controller.signal).then(v=>{if(run===version){verdicts.value=v.byId;verdictTotals.value=v.totals;}}).catch(()=>{});
  if(selectedId.value&&!p.items.some(f=>f.id===selectedId.value))selectedId.value=null;
 }catch(error){
  if(run!==version||controller?.signal.aborted)return;
  phase.value='error';message.value=error instanceof HeliosFindingsError?error.message:'HELIOS queue unavailable.';
 }
}
watch([status,itemType,priority],()=>{selectedId.value=null;void load(0);});
onMounted(()=>void load(0));
onUnmounted(()=>{++version;controller?.abort();});

// ---- decision form
const decision=ref<FindingDecision>('approved');
const note=ref('');const deferUntil=ref('');const tier=ref('');const source=ref('');
const busy=ref(false);const actionMessage=ref<string|null>(null);
const today=new Date().toISOString().slice(0,10);
// HELIOS helper: check the selected finding against the official sources the platform holds.
const verification=ref<FindingVerification|null>(null);
const verifyState=ref<'idle'|'loading'|'error'>('idle');
let verifyCtl:AbortController|null=null;
async function verify(f:HeliosFinding){
 verifyCtl?.abort();verifyCtl=new AbortController();verifyState.value='loading';verification.value=null;
 try{verification.value=await props.client.verify(f,verifyCtl.signal);verifyState.value='idle';}
 catch(e){if(!verifyCtl.signal.aborted)verifyState.value='error';}
}
const VERDICT_TEXT:Record<string,string>={supported:'Supported.',contradicted:'Contradicted.',conflict:'Sources disagree.',undecided:'Not decided.'};
const STANCE_TEXT:Record<string,string>={supports:'Supports',contradicts:'Contradicts',silent:'Context'};
watch(selectedId,()=>{verifyCtl?.abort();verification.value=null;verifyState.value='idle';});
watch(selectedId,()=>{decision.value='approved';note.value='';deferUntil.value='';tier.value='';source.value='';actionMessage.value=null;});
const tiers=computed(()=>selected.value?.proposedField==='eti_prediction'?ETI_TIERS:
 selected.value?.proposedField==='alyftrek_prediction'?ALYFTREK_TIERS:[]);
const problem=computed(()=>selected.value?decisionProblem(selected.value,
 {decision:decision.value,note:note.value,deferUntil:deferUntil.value,evidenceTier:tier.value,authoritySource:source.value},today):null);
const approveLabel=computed(()=>{
 const f=selected.value;if(!f)return 'Approve';
 if(f.actionKind==='apply_change')return 'Approve and apply';
 if(f.actionKind==='confirm_duplicate')return 'Confirm duplicate';
 return 'Accept';
});
const claimedByOther=(f:HeliosFinding)=>!!f.claimedBy&&!f.claimedByMe;

async function act(fn:()=>Promise<string>){
 busy.value=true;actionMessage.value=null;
 try{actionMessage.value=await fn();}
 catch(error){actionMessage.value=error instanceof HeliosFindingsError?error.message:'HELIOS did not confirm the action.';}
 finally{busy.value=false;}
}
const claim=(f:HeliosFinding)=>act(async()=>{await props.client.claim(f);await load();return 'Claimed for 15 minutes.';});
const release=(f:HeliosFinding)=>act(async()=>{await props.client.release(f);await load();return 'Released.';});
const submit=(f:HeliosFinding)=>act(async()=>{
 const r=await props.client.decide(f,{decision:decision.value,note:note.value,deferUntil:deferUntil.value,
  evidenceTier:tier.value||null,authoritySource:source.value},today);
 selectedId.value=null;emit('decided');await load();
 return r.applied?'Decision recorded and the variant record updated.':'Decision recorded.';
});
const revalidate=()=>act(async()=>{const n=await props.client.revalidate();await load(0);
 return n?`${n} finding${n===1?'':'s'} no longer matched the live record and were marked superseded.`:'All open findings still match the live records.';});
// Close the findings the overnight check contradicts: one click, but each closure is the reviewer's
// own decision with its own trail entry and reason. A second click confirms.
const confirmClose=ref(false);
const closeContradicted=()=>{
 if(!confirmClose.value){confirmClose.value=true;return;}
 confirmClose.value=false;
 return act(async()=>{const r=await props.client.closeContradicted();emit('decided');await load(0);
  return `${r.closed} contradicted finding${r.closed===1?'':'s'} closed as your decision`+(r.skipped?`; ${r.skipped} skipped (claimed by another reviewer or changed).`:'.');});
};
const fmt=(v:string|null)=>v===null||v===''?'—':v.replace(/_/g,' ');
const pubmed=(pmid:string)=>'https://pubmed.ncbi.nlm.nih.gov/'+encodeURIComponent(pmid)+'/';
</script>

<template>
 <div class="hf" data-testid="helios-findings">
  <div class="hf-toolbar" role="group" aria-label="Filter findings">
   <label>Status
    <select v-model="status" data-testid="hf-status">
     <option value="pending">Open</option><option value="deferred">Deferred</option>
     <option value="approved">Approved</option><option value="rejected">Rejected</option><option value="superseded">Superseded</option>
    </select>
   </label>
   <label>Priority
    <select v-model="priority"><option :value="null">All</option><option value="URGENT">Urgent</option>
     <option value="ROUTINE">Routine</option><option value="LOW">Low</option></select>
   </label>
   <button v-if="canReview" type="button" :disabled="busy" data-testid="hf-revalidate" @click="revalidate">Revalidate against live records</button>
  </div>
  <div class="hf-types" role="group" aria-label="Finding types">
   <button type="button" :aria-pressed="itemType===null" @click="itemType=null">All · {{page?.total ?? '…'}}</button>
   <button v-for="[t,n] in typeCounts" :key="t" type="button" :aria-pressed="itemType===t" @click="itemType=t">{{label(t)}} · {{n}}</button>
  </div>
  <p v-if="Object.keys(verdictTotals).length" class="hf-muted hf-precheck" data-testid="hf-precheck">Checked overnight against official sources:
   {{verdictTotals.supported??0}} supported · {{verdictTotals.contradicted??0}} contradicted · {{verdictTotals.conflict??0}} disputed · {{verdictTotals.undecided??0}} not decided by them.
   <button v-if="canReview&&(verdictTotals.contradicted??0)>0&&status==='pending'" type="button" class="hf-close-contradicted" :disabled="busy" data-testid="hf-close-contradicted" @click="closeContradicted">
    {{confirmClose?`Confirm: close ${verdictTotals.contradicted} as your decision`:`Close the ${verdictTotals.contradicted} contradicted`}}</button></p>
  <p v-if="actionMessage" class="hf-message" role="status">{{actionMessage}}</p>
  <p v-if="phase==='loading'" role="status" class="nfq-loading">Loading findings…</p>
  <p v-else-if="phase==='empty'" role="status">No findings in this view.</p>
  <p v-else-if="phase==='error'" role="alert">{{message}}</p>

  <div v-if="page&&page.items.length" class="hf-grid">
   <ul class="hf-list" aria-label="Findings">
    <li v-for="f in page.items" :key="f.id">
     <button type="button" :aria-current="selectedId===f.id" :data-testid="'hf-item-'+f.id" @click="selectedId=f.id">
      <span class="hf-row1"><span :class="'hf-pri hf-pri-'+f.priority.toLowerCase()">{{f.priority}}</span>
       <span v-if="verdicts[f.id]&&BADGE[verdicts[f.id]!]" class="hf-badge" :data-verdict="verdicts[f.id]" :data-testid="'hf-badge-'+f.id">{{BADGE[verdicts[f.id]!]}}</span>
       <span>{{label(f.itemType)}}</span><span v-if="f.confidence!==null" class="hf-muted">{{f.confidence}}%</span>
       <span v-if="f.claimedBy" class="hf-muted">· {{f.claimedByMe?'claimed by you':'claimed by '+f.claimedBy}}</span></span>
      <strong>{{f.variantName ?? 'No variant'}}</strong>
      <span class="hf-summary">{{f.summary}}</span>
     </button>
    </li>
   </ul>

   <section v-if="selected" class="hf-detail" aria-label="Finding detail" data-testid="hf-detail">
    <h3>{{selected.variantName ?? label(selected.itemType)}}</h3>
    <p class="hf-muted">{{label(selected.itemType)}} · {{selected.scanSource ?? 'unknown source'}} · raised {{selected.createdAt.slice(0,10)}}</p>
    <p>{{selected.summary}}</p>
    <p v-if="selected.reasoning" class="hf-reasoning">{{selected.reasoning}}</p>

    <table v-if="selected.proposedField" class="hf-change">
     <tbody>
      <tr><th>Field</th><td>{{FIELD_LABELS[selected.proposedField] ?? selected.proposedField}}</td></tr>
      <tr><th>HELIOS saw</th><td>{{fmt(selected.currentValue)}}</td></tr>
      <tr><th>Recorded now</th><td :class="{'hf-warn':selected.liveValue!==selected.currentValue}">{{fmt(selected.liveValue)}}</td></tr>
      <tr><th>Proposed</th><td><strong>{{fmt(selected.proposedValue)}}</strong></td></tr>
     </tbody>
    </table>
    <section class="hf-verify" data-testid="hf-verify" aria-live="polite">
     <button type="button" class="hf-verify-btn" :disabled="verifyState==='loading'" @click="verify(selected)" data-testid="hf-verify-run">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 19 6v5c0 5-3.5 8.3-7 10-3.5-1.7-7-5-7-10V6l7-3Z"/><path d="m9.2 11.8 2 2 3.6-4"/></svg>
      {{verification?'Check again':'Verify with official sources'}}
     </button>
     <p v-if="verifyState==='loading'" role="status" class="nfq-loading hf-muted">Checking CFTR2, the FDA and EU tables, Burgel 2025 and Bihler 2026…</p>
     <p v-else-if="verifyState==='error'" class="hf-muted">The verification could not be completed. Try again.</p>
     <template v-else-if="verification">
      <p class="hf-verdict" :data-verdict="verification.verdict" data-testid="hf-verdict"><strong>{{VERDICT_TEXT[verification.verdict]}}</strong> {{verification.reason}}</p>
      <ul v-if="verification.checks.length" class="hf-checks">
       <li v-for="(c,i) in verification.checks" :key="i" :data-stance="c.stance">
        <span class="hf-stance">{{STANCE_TEXT[c.stance]}}</span>
        <span><strong>{{c.source}}</strong><span v-if="c.date" class="hf-muted"> · {{c.date}}</span><br>{{c.says}}</span>
       </li>
      </ul>
      <p class="hf-muted">Written rules over the sources the platform holds; the decision stays with the reviewer.</p>
     </template>
    </section>
    <p v-if="selected.actionKind==='confirm_duplicate'" class="hf-muted">Confirming records the duplicate for a supervised merge; it does not rename either record.</p>

    <div v-if="selected.evidence.length||selected.evidenceNote" class="hf-evidence">
     <h4>Evidence</h4>
     <ul><li v-for="(e,i) in selected.evidence" :key="i">
      <a v-if="e.pmid" :href="pubmed(e.pmid)" target="_blank" rel="noopener noreferrer">{{e.title}}</a><span v-else>{{e.title}}</span>
      <span class="hf-muted"> {{[e.journal,e.year].filter(Boolean).join(' · ')}}</span></li></ul>
     <p v-if="selected.evidenceNote" class="hf-muted">{{selected.evidenceNote}}</p>
    </div>

    <p v-if="selected.reviewedBy" class="hf-muted">{{fmt(selected.status)}} by {{selected.reviewedBy}} on {{selected.reviewedAt?.slice(0,10)}} — {{selected.reviewerNote}}</p>

    <form v-if="canReview&&(selected.status==='pending'||selected.status==='deferred')" class="hf-form" @submit.prevent="submit(selected)">
     <div class="hf-claim">
      <button v-if="!selected.claimedByMe" type="button" :disabled="busy||claimedByOther(selected)" @click="claim(selected)">Claim</button>
      <button v-else type="button" :disabled="busy" @click="release(selected)">Release</button>
     </div>
     <fieldset><legend>Decision</legend>
      <label><input v-model="decision" type="radio" value="approved"> {{approveLabel}}</label>
      <label><input v-model="decision" type="radio" value="rejected"> Reject</label>
      <label><input v-model="decision" type="radio" value="deferred"> Defer</label>
     </fieldset>
     <template v-if="decision==='approved'&&selected.actionKind==='apply_change'">
      <label v-if="tiers.length">Evidence tier
       <select v-model="tier" required><option value="" disabled>Choose…</option>
        <option v-for="t in tiers" :key="t" :value="t">{{TIER_LABELS[t]}}</option></select>
      </label>
      <label>Authority source<input v-model="source" type="text" maxlength="250" placeholder="e.g. FDA Trikafta label, Dec 2024"></label>
     </template>
     <label v-if="decision==='deferred'">Revisit on<input v-model="deferUntil" type="date" :min="today"></label>
     <label>Review note<textarea v-model="note" rows="3" maxlength="900" placeholder="What you checked and why (15–900 characters)"></textarea></label>
     <p v-if="problem" class="hf-muted">{{problem}}</p>
     <button type="submit" :disabled="busy||!!problem||claimedByOther(selected)" data-testid="hf-submit">Record decision</button>
    </form>
    <p v-else-if="!canReview" class="hf-muted">Reviewer or administrator role required to decide.</p>
   </section>
  </div>

  <div v-if="page&&page.total>FINDINGS_PAGE_SIZE" class="helios-queue-pages" role="group" aria-label="Findings pagination">
   <button type="button" :disabled="offset===0||phase==='loading'" @click="load(offset-FINDINGS_PAGE_SIZE)">Previous</button>
   <span>{{offset+1}}–{{Math.min(offset+FINDINGS_PAGE_SIZE,page.total)}} of {{page.total}}</span>
   <button type="button" :disabled="offset+FINDINGS_PAGE_SIZE>=page.total||phase==='loading'" @click="load(offset+FINDINGS_PAGE_SIZE)">Next</button>
  </div>
 </div>
</template>

<style scoped>
.hf-badge{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid currentColor}
.hf-close-contradicted{margin-left:.5rem;font:inherit;font-size:12.5px;font-weight:600;min-height:32px;padding:2px 10px;border-radius:6px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink);cursor:pointer}
.hf-badge[data-verdict="supported"]{color:var(--nfq-success)}
.hf-badge[data-verdict="contradicted"]{color:var(--nfq-danger)}
.hf-badge[data-verdict="conflict"]{color:var(--nfq-warning)}
.hf-precheck{margin:0}

.hf-verify{display:grid;gap:.5rem;margin:.6rem 0;padding:.75rem;border:1px solid var(--nfq-line);border-radius:8px;background:var(--nfq-sunken)}
.hf-verify-btn{justify-self:start;display:inline-flex;align-items:center;gap:.45rem;min-height:36px;padding:0 .85rem;border:1px solid var(--nfq-line-strong);border-radius:8px;background:var(--nfq-paper);color:var(--nfq-ink);font:inherit;font-weight:600;cursor:pointer}
.hf-verify-btn:hover{background:var(--nfq-hover)}
.hf-verify-btn:focus-visible{outline:2px solid var(--nfq-focus);outline-offset:2px}
.hf-verdict{margin:0;padding:.5rem .65rem;border-left:3px solid var(--nfq-line-strong);background:var(--nfq-paper);border-radius:4px}
.hf-verdict[data-verdict="supported"]{border-left-color:var(--nfq-success)}
.hf-verdict[data-verdict="contradicted"]{border-left-color:var(--nfq-danger)}
.hf-verdict[data-verdict="conflict"]{border-left-color:var(--nfq-warning)}
.hf-checks{list-style:none;margin:0;padding:0;display:grid;gap:.4rem}
.hf-checks li{display:grid;grid-template-columns:86px 1fr;gap:.6rem;align-items:start;font-size:.88rem}
.hf-stance{font-size:.72rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--nfq-ink-3)}
.hf-checks li[data-stance="supports"] .hf-stance{color:var(--nfq-success)}
.hf-checks li[data-stance="contradicts"] .hf-stance{color:var(--nfq-danger)}

.hf{display:grid;gap:.75rem}
.hf-toolbar,.hf-types{display:flex;flex-wrap:wrap;gap:.5rem;align-items:end}
.hf-toolbar label{display:grid;gap:.2rem;font-size:.85rem}
.hf-types button{border:1px solid var(--line,var(--nfq-line-strong));border-radius:999px;padding:.2rem .7rem;background:none;color:inherit;cursor:pointer}
.hf-types button[aria-pressed="true"]{border-color:currentColor;font-weight:600}
.hf-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:1rem;align-items:start}
@media (max-width:820px){.hf-grid{grid-template-columns:1fr}}
.hf-list{list-style:none;margin:0;padding:0;display:grid;gap:.4rem;max-height:70vh;overflow:auto}
.hf-list button{width:100%;text-align:left;display:grid;gap:.2rem;padding:.6rem .7rem;border:1px solid var(--line,var(--nfq-line-strong));border-radius:8px;background:none;color:inherit;cursor:pointer}
.hf-list button[aria-current="true"]{border-color:currentColor}
.hf-row1{display:flex;gap:.5rem;font-size:.8rem;align-items:center}
.hf-summary{font-size:.85rem;opacity:.85}
.hf-pri{font-size:.7rem;font-weight:700;letter-spacing:.04em;padding:.05rem .4rem;border-radius:4px;border:1px solid currentColor}
.hf-pri-urgent{color:var(--nfq-danger)}.hf-pri-routine{color:var(--nfq-accent-text)}.hf-pri-low{opacity:.7}
.hf-muted{color:var(--muted,var(--nfq-ink-3));font-size:.85rem}
.hf-detail{border:1px solid var(--line,var(--nfq-line-strong));border-radius:8px;padding:1rem;display:grid;gap:.6rem}
.hf-detail h3,.hf-detail h4{margin:0}
.hf-reasoning{white-space:pre-line;font-size:.9rem}
.hf-change{border-collapse:collapse;font-size:.9rem}
.hf-change th{text-align:left;padding:.2rem 1rem .2rem 0;font-weight:500;color:var(--muted,var(--nfq-ink-3))}
.hf-warn{color:var(--nfq-warning);font-weight:600}
.hf-evidence ul{margin:.3rem 0 0;padding-left:1.1rem;font-size:.85rem}
.hf-form{display:grid;gap:.6rem;border-top:1px solid var(--line,var(--nfq-line-strong));padding-top:.8rem}
.hf-form fieldset{border:0;padding:0;margin:0;display:flex;gap:1rem;flex-wrap:wrap}
.hf-form label{display:grid;gap:.25rem;font-size:.9rem}
.hf-form fieldset label{display:flex;gap:.35rem;align-items:center}
.hf-form input[type=text],.hf-form textarea,.hf-form select{font:inherit;padding:.4rem;border:1px solid var(--line,var(--nfq-line-strong));border-radius:6px;background:none;color:inherit}
.hf-claim{display:flex;gap:.5rem}
.hf-message{font-size:.9rem}
</style>

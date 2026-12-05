<script setup lang="ts">
import {computed,ref,watch,onUnmounted} from 'vue';
import {authController} from '../services/authSession';
import {researcherRole,refreshResearcherRole} from '../services/researchRole';
import {readConfigFromEnvironment,type RealVariant} from '../services/liveVariants';
import {checkField,checkProposal,fetchFieldWitnesses,SUMMARY_TEXT,type CurationField,type FieldCheck,type FieldWitnessData,type Verdict} from '../domain/fieldWitness';
import {shortDate} from '../domain/sourceVerdict';
import {
 canOfferVariantCuration,canReviewVariantCuration,createVariantCurationClient,
 type VariantCurationField,type VariantCurationProposal,type VariantCurationDecision
,NAME_FIELDS} from '../services/variantCuration';

const props=defineProps<{variant:RealVariant}>();
const emit=defineEmits<{(e:'published'):void}>();
// FQ 14H122 is installed. UI availability defaults on for verified members;
// the server independently authorizes every operation. Set the flag to 'false' to disable.
const enabled=import.meta.env.VITE_NFQ_VARIANT_CURATION_ENABLED!=='false';
const config=readConfigFromEnvironment();
const client=enabled&&config&&authController?createVariantCurationClient(config,authController):null;
const authPhase=computed(()=>authController?.state.phase??'signed-out');
const canSubmit=computed(()=>Boolean(client)&&canOfferVariantCuration(enabled,authPhase.value,researcherRole));
const canReview=computed(()=>Boolean(client)&&canReviewVariantCuration(enabled,authPhase.value,researcherRole));
const verifying=ref(false);
async function verifyResearchAccess():Promise<void>{
 if(verifying.value||authPhase.value!=='signed-in')return;
 verifying.value=true;
 try{await refreshResearcherRole();}
 finally{verifying.value=false;}
}
const expanded=ref(false);
const field=ref<VariantCurationField>('legacy_name');
const proposedValue=ref('');
const rationale=ref('');
const sourceReference=ref('');
const proposalStatus=ref('');
const queueNotice=ref('');
const queue=ref<readonly VariantCurationProposal[]>([]);
const busy=ref(false);
const loading=ref(false);
const reviewNotes=ref<Record<string,string>>({});
const confirmedProposal=ref<string|null>(null);
const currentValue=computed(()=>(({
 legacy_name:props.variant.legacyName,
 protein_name:props.variant.proteinName,
 cdna_name:props.variant.cdnaName,
 alt_names:props.variant.aliases.join(', ')
}) as Record<string,string|null>)[field.value]||'Not recorded');
const fields:readonly {value:VariantCurationField;label:string}[]=[
 {value:'legacy_name',label:'Legacy name'},
 {value:'protein_name',label:'Protein notation'},
 {value:'cdna_name',label:'cDNA notation'},
 {value:'alt_names',label:'Recorded aliases'}
];
let generation=0;
let operationEpoch=0;
let queueAbort:AbortController|null=null;
async function refreshQueue(){
 queueAbort?.abort();const epoch=++generation;
 queue.value=[];queueNotice.value='';loading.value=false;
 if(!client||!canSubmit.value||!expanded.value)return;
 const abort=new AbortController();queueAbort=abort;loading.value=true;
 try{
  const list=await client.pending(props.variant.id,abort.signal);
  if(epoch!==generation||abort.signal.aborted)return;
  queue.value=list;
 }catch{
  if(epoch===generation&&!abort.signal.aborted)queueNotice.value='Curation queue unavailable. No editing permissions were changed.';
 }finally{if(epoch===generation)loading.value=false;}
}
watch([()=>props.variant.id,()=>authController?.state.userId,canSubmit,expanded],()=>{
 ++operationEpoch;proposedValue.value='';rationale.value='';sourceReference.value='';
 ++generation;queueAbort?.abort();queue.value=[];proposalStatus.value='';busy.value=false;
 reviewNotes.value={};confirmedProposal.value=null;
 if(expanded.value&&canSubmit.value)void refreshQueue();
},{immediate:true});
watch(field,()=>{proposedValue.value='';proposalStatus.value='';});
onUnmounted(()=>{++operationEpoch;++generation;queueAbort?.abort();});
async function submit(){
 if(!client||!canSubmit.value||busy.value)return;
 busy.value=true;proposalStatus.value='';
 const epoch=++operationEpoch;
 try{
  const id=await client.submit({
   variantId:props.variant.id,field:field.value,proposedValue:proposedValue.value,
   rationale:rationale.value,sourceReference:sourceReference.value
  });
  if(epoch!==operationEpoch)return;
  proposalStatus.value='Correction #'+id+' submitted. The published variant is unchanged until independent review.';
  proposedValue.value='';rationale.value='';sourceReference.value='';
  await refreshQueue();
 }catch{
  if(epoch===operationEpoch)proposalStatus.value='Submission was not confirmed. Check the pending queue before attempting again.';
 }finally{if(epoch===operationEpoch)busy.value=false;}
}
async function decide(proposal:VariantCurationProposal,decision:VariantCurationDecision){
 if(!client||!canReview.value||busy.value||confirmedProposal.value!==proposal.id)return;
 busy.value=true;proposalStatus.value='';
 const epoch=++operationEpoch;
 try{
  await client.decide(proposal,decision,reviewNotes.value[proposal.id]??'');
  if(epoch!==operationEpoch)return;
  proposalStatus.value=decision==='approved'
   ?'Approved correction published with an audit entry. Reloading the current variant.'
   :'Correction rejected and review recorded. Published variant unchanged.';
  confirmedProposal.value=null;reviewNotes.value={};
  await refreshQueue();
  if(epoch===operationEpoch&&decision==='approved')emit('published');
 }catch{
  if(epoch===operationEpoch)proposalStatus.value='Review result not confirmed. Reload the queue and check for a conflicting update.';
 }finally{if(epoch===operationEpoch)busy.value=false;}
}

/* ---- field-level witnesses (bot assistance) ---- */
const witnesses=ref<FieldWitnessData|null>(null);
const witnessState=ref<'idle'|'loading'|'ready'|'error'>('idle');
let witnessAbort:AbortController|null=null;
async function loadWitnesses(){
 const id=Number(props.variant.id);
 if(!config||!Number.isSafeInteger(id)||id<=0){witnessState.value='error';return;}
 witnessAbort?.abort();const abort=new AbortController();witnessAbort=abort;witnessState.value='loading';
 try{const d=await fetchFieldWitnesses(config,id,abort.signal);if(!abort.signal.aborted){witnesses.value=d;witnessState.value='ready';}}
 catch{if(!abort.signal.aborted)witnessState.value='error';}
}
watch([expanded,()=>props.variant.id],([open])=>{if(open&&witnessState.value!=='ready')void loadWitnesses();},{immediate:true});
watch(()=>props.variant.id,()=>{witnesses.value=null;witnessState.value='idle';});
onUnmounted(()=>witnessAbort?.abort());
const checks=computed<Record<string,FieldCheck>|null>(()=>witnesses.value?Object.fromEntries(fields.map(f=>[f.value,checkField(witnesses.value!,f.value as CurationField)])):null);
const check=computed(()=>checks.value?.[field.value]??null);
const draftCheck=computed(()=>witnesses.value&&proposedValue.value.trim()?checkProposal(witnesses.value,field.value as CurationField,proposedValue.value.trim()):null);
function proposalCheck(item:VariantCurationProposal){return witnesses.value&&NAME_FIELDS.includes(item.field)?checkProposal(witnesses.value,item.field as CurationField,item.proposedValue):null;}
function useSuggestion(){
 const sg=check.value?.suggestion;if(!sg)return;
 proposedValue.value=sg.value;sourceReference.value=sg.reference;
 if(rationale.value.trim().length<20)rationale.value=sg.reason;
}
const VERDICT:Record<Verdict,string>={same:'Same',equivalent:'Same variant, other notation',one_of:'One of several listed',different:'Different',absent:'Not recorded'};
const TONE:Record<FieldCheck['summary'],string>={agree:'ok',notation:'info',partial:'info',differs:'attention',no_witness:'neutral'};
const SOURCE_LABEL={cftr2:'CFTR2',clinvar:'ClinVar'} as const;
const pendingCount=computed(()=>queue.value.length);
const identityLine=computed(()=>[props.variant.proteinName,props.variant.cdnaName].filter(Boolean).join(' · '));
</script>

<template>
 <section v-if="canSubmit" class="nfq-curation" :class="{open:expanded}" aria-label="Variant scientific curation" data-testid="variant-curation">
  <button type="button" class="nfq-curation-toggle" :aria-expanded="expanded" aria-controls="nfq-curation-body" @click="expanded=!expanded">
   <span class="nfq-cw-title">
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M3 12.5l.6-2.6L10.5 3l2.5 2.5-6.9 6.9z M9.3 4.2l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
    <span>Curate variant</span>
   </span>
   <span class="nfq-cw-hint">{{expanded?'Close':(pendingCount?pendingCount+' pending':'Propose a correction')}}</span>
  </button>
  <div v-if="expanded" id="nfq-curation-body" class="nfq-curation-body">
   <header class="nfq-cw-context" data-testid="curation-context">
    <div><span class="nfq-cw-label">Curating</span><strong>{{props.variant.legacyName||'Unnamed variant'}}</strong><small v-if="identityLine">{{identityLine}}</small></div>
    <p>Nomenclature only. Another authorised reviewer must approve before the published record changes; therapeutic conclusions are not editable here.</p>
   </header>

   <div class="nfq-cw-fields" role="tablist" aria-label="Field to curate">
    <button v-for="item in fields" :key="item.value" type="button" role="tab" :aria-selected="field===item.value" :disabled="busy"
     :data-tone="checks?TONE[checks[item.value]!.summary]:undefined" :data-testid="'curation-field-'+item.value" @click="field=item.value">
     <span class="nfq-cw-dot" aria-hidden="true"></span>{{item.label}}
    </button>
   </div>

   <section class="nfq-cw-witness" aria-live="polite" data-testid="curation-witnesses">
    <p v-if="witnessState==='loading'" class="nfq-curation-note">Checking official sources for this field…</p>
    <p v-else-if="witnessState==='error'" class="nfq-curation-note">Official source values could not be loaded. You can still propose a correction. <button type="button" class="nfq-cw-link" @click="loadWitnesses">Retry</button></p>
    <template v-else-if="check">
     <p class="nfq-cw-summary" :data-tone="TONE[check.summary]">{{SUMMARY_TEXT[check.summary]}}</p>
     <table>
      <tbody>
       <tr class="nfq-cw-catalogue"><th scope="row">Your catalogue</th><td><code>{{check.catalogue||'Not recorded'}}</code></td><td></td></tr>
       <tr v-for="w in check.witnesses" :key="w.source">
        <th scope="row"><a v-if="w.url" :href="w.url" target="_blank" rel="noopener noreferrer">{{SOURCE_LABEL[w.source]}}</a><template v-else>{{SOURCE_LABEL[w.source]}}</template>
         <small>{{w.source==='cftr2'?shortDate(witnesses?.cftr2.release):witnesses?.clinvar.accession}}</small></th>
        <td><code v-for="(v,i) in w.values" :key="i">{{v}}</code><span v-if="!w.values.length" class="nfq-curation-note">Not recorded</span></td>
        <td><span class="nfq-cw-verdict" :data-verdict="w.verdict">{{VERDICT[w.verdict]}}</span><small>{{w.note}}</small></td>
       </tr>
       <tr v-if="!check.witnesses.length"><td colspan="3" class="nfq-curation-note">Neither CFTR2 nor a matched ClinVar record lists this field{{witnesses&&!witnesses.cftr2.listed?' (variant not in the current CFTR2 release)':''}}. A correction needs a published source.</td></tr>
      </tbody>
     </table>
     <div v-if="check.suggestion" class="nfq-cw-suggest" data-testid="curation-suggestion">
      <div><span class="nfq-cw-label">Suggested from {{SOURCE_LABEL[check.suggestion.source]}}</span><code>{{check.suggestion.value}}</code><small>{{check.suggestion.reason}}</small></div>
      <button type="button" :disabled="busy" data-testid="curation-use-suggestion" @click="useSuggestion">Use in proposal</button>
     </div>
    </template>
   </section>

   <form class="nfq-curation-form" @submit.prevent="submit">
    <div class="nfq-cw-row">
     <div>
      <label for="nfq-curation-value">Proposed value</label>
      <input id="nfq-curation-value" v-model="proposedValue" :disabled="busy" maxlength="500" required autocomplete="off" placeholder="Source-supported correction" />
      <small v-if="draftCheck" class="nfq-cw-live" :data-tone="TONE[draftCheck.summary]">
       <template v-for="w in draftCheck.witnesses" :key="w.source">{{SOURCE_LABEL[w.source]}}: {{VERDICT[w.verdict].toLowerCase()}}. </template>
       <template v-if="!draftCheck.witnesses.length">No official source to compare with.</template>
      </small>
     </div>
     <div>
      <label for="nfq-curation-source">Supporting source</label>
      <input id="nfq-curation-source" v-model="sourceReference" :disabled="busy" maxlength="250" required autocomplete="off" placeholder="ClinVar VCV, CFTR2 release, PMID or DOI" />
     </div>
    </div>
    <label for="nfq-curation-reason">Reason for change</label>
    <textarea id="nfq-curation-reason" v-model="rationale" :disabled="busy" maxlength="900" minlength="20" rows="2" required placeholder="Why the recorded value needs correction (20+ characters)." />
    <div class="nfq-cw-submit">
     <span class="nfq-curation-note">Currently recorded: <code>{{currentValue}}</code></span>
     <button class="nfq-curation-action" type="submit" :disabled="busy||!proposedValue.trim()||!sourceReference.trim()||rationale.trim().length<20">{{busy?'Processing…':'Submit for scientific review'}}</button>
    </div>
   </form>
   <p v-if="proposalStatus" role="status" class="nfq-curation-note">{{proposalStatus}}</p>

   <div class="nfq-curation-review">
    <div class="nfq-curation-review-head">
     <strong>Pending corrections <span v-if="queue.length">({{queue.length}})</span></strong>
     <button type="button" :disabled="busy||loading" @click="refreshQueue">Refresh</button>
    </div>
    <p v-if="loading" role="status" class="nfq-loading nfq-curation-note">Loading the authorized queue…</p>
    <p v-if="queueNotice" role="alert" class="nfq-curation-note">{{queueNotice}}</p>
    <p v-else-if="!loading&&!queue.length" class="nfq-curation-note">No pending corrections for this variant.</p>
    <ul v-if="queue.length" class="nfq-curation-items">
     <li v-for="item in queue" :key="item.id">
      <div class="nfq-cw-item-head"><strong>{{fields.find(f=>f.value===item.field)?.label||({eti_recommendation:'ETI recommendation',alyftrek_recommendation:'Vanza/teza/deu recommendation'} as Record<string,string>)[item.field]||item.field}}</strong><small>#{{item.id}} · {{shortDate(item.submittedAt.slice(0,10))}}</small></div>
      <div class="nfq-cw-diff"><code class="from">{{item.recordedValue||'Not recorded'}}</code><span aria-hidden="true">→</span><code class="to">{{item.proposedValue}}</code></div>
      <p v-if="proposalCheck(item)" class="nfq-cw-pcheck" :data-tone="TONE[proposalCheck(item)!.summary]">
       <span class="nfq-cw-label">Bot check</span>
       <template v-for="w in proposalCheck(item)!.witnesses" :key="w.source">{{SOURCE_LABEL[w.source]}}: {{VERDICT[w.verdict].toLowerCase()}}. </template>
       <template v-if="!proposalCheck(item)!.witnesses.length">No official source records this field.</template>
      </p>
      <p><span class="nfq-cw-label">Source</span>{{item.sourceReference}}</p>
      <p><span class="nfq-cw-label">Reason</span>{{item.rationale}}</p>
      <p v-if="item.submittedBy===authController?.state.userId" class="nfq-curation-note">Your proposal. An independent reviewer must decide.</p>
      <template v-else-if="canReview">
       <label :for="'nfq-review-note-'+item.id">Independent review note</label>
       <textarea :id="'nfq-review-note-'+item.id" v-model="reviewNotes[item.id]" rows="2" maxlength="900" :disabled="busy" placeholder="Justify acceptance or rejection (15+ characters)" />
       <label class="nfq-curation-confirm">
        <input type="checkbox" :checked="confirmedProposal===item.id" :disabled="busy" @change="confirmedProposal=confirmedProposal===item.id?null:item.id" />
        Confirm review of this exact proposal
       </label>
       <div class="nfq-curation-buttons">
        <button type="button" :disabled="busy||confirmedProposal!==item.id||(reviewNotes[item.id]??'').trim().length<15" @click="decide(item,'approved')">Approve &amp; publish</button>
        <button type="button" :disabled="busy||confirmedProposal!==item.id||(reviewNotes[item.id]??'').trim().length<15" @click="decide(item,'rejected')">Reject</button>
       </div>
      </template>
     </li>
    </ul>
   </div>
  </div>
 </section>
 <section v-else-if="enabled&&config&&authController" class="nfq-curation-access" aria-label="Scientific curation access" data-testid="variant-curation-access">
  <template v-if="authPhase==='signed-out'">
   <span>Scientific curation requires a verified research account.</span>
   <RouterLink to="/sign-in">Sign in</RouterLink>
  </template>
  <template v-else-if="authPhase==='signed-in'">
   <span v-if="researcherRole.phase==='checking'||verifying">Verifying your research access…</span>
   <span v-else-if="researcherRole.phase==='unassigned'">This account has no assigned research-curation role.</span>
   <span v-else-if="researcherRole.phase==='unavailable'">Research membership could not be verified. Curation is temporarily unavailable.</span>
   <span v-else>Research curation is unavailable for this session.</span>
   <button type="button" :disabled="verifying||researcherRole.phase==='checking'" @click="verifyResearchAccess">Verify access</button>
  </template>
 </section>
</template>

<style scoped>
.nfq-curation{margin:.5rem 0 .8rem;border:1px solid var(--nfq-line);border-radius:12px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-curation-access{display:flex;align-items:center;justify-content:space-between;gap:.75rem;flex-wrap:wrap;padding:.55rem .75rem;margin:.4rem 0 .65rem;border:1px solid var(--nfq-line);border-radius:8px;color:var(--nfq-ink-3);font-size:.75rem;line-height:1.35}
.nfq-curation-access a,.nfq-curation-access button{font:inherit;color:inherit;text-decoration:underline;background:transparent;border:0;cursor:pointer;padding:.2rem}
.nfq-curation-access button:disabled{opacity:.6;cursor:default}
.nfq-curation-access :focus-visible{outline:2px solid currentColor;outline-offset:2px}
.nfq-curation-toggle{display:flex;justify-content:space-between;align-items:center;gap:12px;width:100%;min-height:44px;padding:8px 14px;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;border-radius:12px}
.nfq-curation-toggle:hover{background:var(--nfq-sunken)}
.nfq-cw-title{display:inline-flex;align-items:center;gap:8px;font-size:13.5px;font-weight:650}
.nfq-cw-title svg{color:var(--nfq-accent-text)}
.nfq-cw-hint{font-size:12.5px;color:var(--nfq-ink-3)}
.nfq-curation-body{padding:2px 16px 16px;display:grid;gap:14px}
.nfq-curation-note{font-size:12.5px;color:var(--nfq-ink-3);line-height:1.45;margin:0}
.nfq-cw-label{display:block;font-size:10.5px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--nfq-ink-3);margin-bottom:2px}
.nfq-cw-context{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 18px;padding:10px 12px;border-radius:10px;background:var(--nfq-sunken)}
.nfq-cw-context>div{display:flex;flex-direction:column}
.nfq-cw-context strong{font-size:17px}
.nfq-cw-context small{font-size:12.5px;color:var(--nfq-ink-2)}
.nfq-cw-context p{margin:0;max-width:420px;font-size:12px;color:var(--nfq-ink-3);align-self:center}
.nfq-cw-fields{display:flex;flex-wrap:wrap;gap:6px}
.nfq-cw-fields button{display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:5px 12px;border-radius:999px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink-2);font:inherit;font-size:13px;cursor:pointer}
.nfq-cw-fields button[aria-selected="true"]{border-color:var(--nfq-brand);color:var(--nfq-ink);background:var(--nfq-sunken);font-weight:650}
.nfq-cw-dot{width:7px;height:7px;border-radius:50%;background:var(--nfq-line-strong)}
[data-tone="ok"] .nfq-cw-dot{background:var(--nfq-success,var(--nfq-class-iii))}
[data-tone="info"] .nfq-cw-dot{background:var(--nfq-brand)}
[data-tone="attention"] .nfq-cw-dot{background:var(--nfq-warning)}
.nfq-cw-witness{border:1px solid var(--nfq-line);border-radius:10px;padding:10px 12px}
.nfq-cw-summary{margin:0 0 6px;font-size:13px;font-weight:650}
.nfq-cw-summary[data-tone="ok"]{color:var(--nfq-success,var(--nfq-class-iii))}
.nfq-cw-summary[data-tone="info"]{color:var(--nfq-accent-text)}
.nfq-cw-summary[data-tone="attention"]{color:var(--nfq-warning)}
.nfq-cw-witness table{width:100%;border-collapse:collapse;font-size:13px}
.nfq-cw-witness th,.nfq-cw-witness td{text-align:left;vertical-align:top;padding:7px 8px 7px 0;border-top:1px solid var(--nfq-line)}
.nfq-cw-witness th{width:120px;font-weight:600;color:var(--nfq-ink-2)}
.nfq-cw-witness th a{color:var(--nfq-accent-text)}
.nfq-cw-witness th small,.nfq-cw-witness td small{display:block;font-weight:400;font-size:11.5px;color:var(--nfq-ink-3);margin-top:2px}
.nfq-cw-witness td code{display:inline-block;margin:0 6px 3px 0;overflow-wrap:anywhere}
.nfq-cw-catalogue th,.nfq-cw-catalogue td{border-top:0}
.nfq-curation code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;background:var(--nfq-sunken);border-radius:5px;padding:1px 6px;color:var(--nfq-ink)}
.nfq-cw-verdict{display:inline-block;font-size:11.5px;font-weight:650;padding:1px 8px;border-radius:999px;border:1px solid var(--nfq-line-strong);color:var(--nfq-ink-2)}
.nfq-cw-verdict[data-verdict="same"]{border-color:var(--nfq-success,var(--nfq-class-iii));color:var(--nfq-success,var(--nfq-class-iii))}
.nfq-cw-verdict[data-verdict="equivalent"],.nfq-cw-verdict[data-verdict="one_of"]{border-color:var(--nfq-brand);color:var(--nfq-accent-text)}
.nfq-cw-verdict[data-verdict="different"]{border-color:var(--nfq-warning);color:var(--nfq-warning)}
.nfq-cw-suggest{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:8px;padding:10px 12px;border-radius:9px;border:1px dashed var(--nfq-brand);background:var(--nfq-sunken)}
.nfq-cw-suggest>div{display:flex;flex-direction:column;gap:3px;min-width:0}
.nfq-cw-suggest small{font-size:12px;color:var(--nfq-ink-2)}
.nfq-cw-suggest code{align-self:flex-start}
.nfq-cw-suggest button,.nfq-curation-action,.nfq-curation-buttons button,.nfq-curation-review-head button{flex:none;min-height:40px;padding:6px 12px;border:1px solid var(--nfq-line-strong);border-radius:8px;background:transparent;color:var(--nfq-ink);font:inherit;font-size:13px;cursor:pointer}
.nfq-cw-suggest button{border-color:var(--nfq-brand);color:var(--nfq-accent-text);font-weight:600}
.nfq-curation-form{display:grid;gap:6px}
.nfq-cw-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.nfq-cw-row>div{display:grid;gap:5px;align-content:start}
.nfq-curation-form label,.nfq-curation-review label{font-size:12.5px;font-weight:600;color:var(--nfq-ink-2)}
.nfq-curation input:not([type="checkbox"]),.nfq-curation textarea{width:100%;min-width:0;box-sizing:border-box;min-height:40px;padding:8px 10px;border:1px solid var(--nfq-line-strong);border-radius:8px;background:var(--nfq-paper);color:var(--nfq-ink);font:inherit;font-size:13.5px}
.nfq-cw-live{font-size:12px;color:var(--nfq-ink-3)}
.nfq-cw-live[data-tone="ok"]{color:var(--nfq-success,var(--nfq-class-iii))}
.nfq-cw-live[data-tone="attention"]{color:var(--nfq-warning)}
.nfq-cw-submit{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:4px}
.nfq-curation-action{border-color:var(--nfq-brand)!important;background:var(--nfq-brand)!important;color:var(--nfq-on-accent)!important;font-weight:600}
.nfq-curation button:focus-visible,.nfq-curation input:focus-visible,.nfq-curation textarea:focus-visible{outline:2px solid var(--nfq-brand);outline-offset:2px}
.nfq-curation button:disabled{opacity:.52;cursor:not-allowed}
.nfq-cw-link{font:inherit;background:none;border:0;padding:0 4px;color:var(--nfq-accent-text);text-decoration:underline;cursor:pointer}
.nfq-curation-review{display:grid;gap:8px;padding-top:12px;border-top:1px solid var(--nfq-line)}
.nfq-curation-review-head,.nfq-curation-buttons{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.nfq-curation-review-head strong{font-size:13.5px}
.nfq-curation-items{padding:0;margin:0;list-style:none;display:grid;gap:10px}
.nfq-curation-items li{display:grid;gap:6px;padding:12px;border:1px solid var(--nfq-line);border-radius:10px;overflow-wrap:anywhere}
.nfq-curation-items li>p{font-size:13px;margin:0}
.nfq-cw-item-head{display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.nfq-cw-item-head small{font-size:12px;color:var(--nfq-ink-3)}
.nfq-cw-diff{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.nfq-cw-diff .from{text-decoration:line-through;text-decoration-color:var(--nfq-ink-3);color:var(--nfq-ink-3)}
.nfq-cw-pcheck{padding:6px 10px;border-radius:8px;background:var(--nfq-sunken)}
.nfq-cw-pcheck[data-tone="attention"]{box-shadow:inset 3px 0 0 var(--nfq-warning)}
.nfq-cw-pcheck[data-tone="ok"]{box-shadow:inset 3px 0 0 var(--nfq-success,var(--nfq-class-iii))}
.nfq-cw-pcheck[data-tone="info"]{box-shadow:inset 3px 0 0 var(--nfq-brand)}
.nfq-curation-confirm{display:flex;gap:.5rem;align-items:center}
.nfq-curation-confirm input{flex:none}
@media (max-width:640px){
 .nfq-cw-row{grid-template-columns:1fr}
 .nfq-cw-witness table,.nfq-cw-witness tbody,.nfq-cw-witness tr,.nfq-cw-witness th,.nfq-cw-witness td{display:block;width:auto}
 .nfq-cw-witness tr{padding:6px 0;border-top:1px solid var(--nfq-line)}
 .nfq-cw-witness th,.nfq-cw-witness td{border:0;padding:2px 0}
 .nfq-cw-suggest{flex-direction:column;align-items:stretch}
}
</style>

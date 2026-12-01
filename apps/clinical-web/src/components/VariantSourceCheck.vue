<script setup lang="ts">
import {track} from '../services/usage';
// On-demand verification: confirms the variant in ClinVar and retrieves studies that name it
// in their PubMed title or abstract, live from NCBI. Nothing is stored.
import {computed,onBeforeUnmount,ref,watch} from 'vue';
import {checkVariantSources,pubmedSearchUrl,RECENT_YEARS,SourceCheckError,type SourceCheckInput,type SourceCheckResult,type StudySet} from '../services/liveSourceCheck';
import {GRADE_LABEL,DESIGN_LABEL} from '../domain/evidenceGrade';
import {stars,shortDate} from '../domain/sourceVerdict';
import {phaseLabel,searchTrials,STATUS_LABEL,TrialSearchError,type TrialSearch} from '../services/liveTrials';

const props=defineProps<{variant:SourceCheckInput;variantName:string;cftr2Determination:string|null;cftr2Release:string|null}>();
const open=ref(false);
const phase=ref<'idle'|'loading'|'ready'|'error'>('idle');
const result=ref<SourceCheckResult|null>(null);
const error=ref('');
let abort:AbortController|null=null;

async function run(){
 abort?.abort();abort=new AbortController();
 phase.value='loading';error.value='';
 void runTrials(abort.signal);
 try{result.value=await checkVariantSources(props.variant,{signal:abort.signal});phase.value='ready';}
 catch(e){if(abort.signal.aborted)return;error.value=e instanceof SourceCheckError?e.message:'Verification failed.';phase.value='error';}
}
const trials=ref<TrialSearch|null>(null);
const trialPhase=ref<'idle'|'loading'|'ready'|'error'>('idle');
const trialError=ref('');
async function runTrials(signal:AbortSignal){
 trialPhase.value='loading';trialError.value='';
 try{trials.value=await searchTrials(props.variant,{signal});trialPhase.value='ready';}
 catch(e){if(signal.aborted)return;trialError.value=e instanceof TrialSearchError?e.message:'Trials could not be retrieved.';trialPhase.value='error';}
}
function toggle(){open.value=!open.value;if(open.value){track('verify_open',{route:'/variants/:id',props:{variant:props.variant.legacyName??''}});if(phase.value==='idle')run();}}
watch(()=>props.variant.legacyName,()=>{abort?.abort();open.value=false;phase.value='idle';result.value=null;trials.value=null;trialPhase.value='idle';});
onBeforeUnmount(()=>abort?.abort());

const cftr2Url=computed(()=>props.variant.legacyName?'https://cftr2.org/mutation/general/'+encodeURIComponent(props.variant.legacyName)+'/':'https://cftr2.org/');
const time=computed(()=>result.value?new Date(result.value.retrievedAt).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):'');
const sets=computed(()=>result.value?[
 {key:'clinical',title:'Clinical studies',note:'Trials, cohorts, case reports and reviews of people with this variant',set:result.value.clinical},
 {key:'functional',title:'Functional & modulator studies',note:'Patient-derived organoids, nasal/bronchial cells, FRT and other CFTR function models',set:result.value.functional}
] as {key:string;title:string;note:string;set:StudySet}[]:[]);
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function sinceLabel(d:string){const [y,m]=d.split('/');return MONTHS[Number(m)-1]+' '+y;}
</script>

<template>
 <div class="nfq-sc" data-testid="variant-source-check">
  <button type="button" class="nfq-sc-trigger" :aria-expanded="open" aria-controls="nfq-sc-panel" data-testid="verify-sources" @click="toggle">
   <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M8 1.5l5 2v4c0 3.2-2.1 5.6-5 7-2.9-1.4-5-3.8-5-7v-4z M5.6 8.1l1.7 1.7 3.2-3.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
   {{open?'Hide verification':'Verify with sources'}}
  </button>
  <section v-if="open" id="nfq-sc-panel" class="nfq-sc-panel" :aria-label="'Live source verification for '+variantName" aria-live="polite">
   <header class="nfq-sc-head">
    <div>
     <h3>Source verification · {{variantName}}</h3>
     <p>Retrieved live from NCBI ClinVar and PubMed{{time?' at '+time:''}}. Nothing is stored.</p>
    </div>
    <button v-if="phase!=='loading'" type="button" class="nfq-sc-refresh" @click="run">Refresh</button>
   </header>

   <p v-if="phase==='loading'" role="status" class="nfq-loading nfq-sc-muted">Checking ClinVar and PubMed…</p>
   <p v-else-if="phase==='error'" role="alert" class="nfq-sc-error">{{error}} <button type="button" @click="run">Try again</button></p>

   <template v-else-if="result">
    <div class="nfq-sc-checks">
     <article class="nfq-sc-check" :data-ok="!!result.clinvar?.matchesCatalogue" data-testid="sc-identity">
      <h4>Variant identity · ClinVar</h4>
      <template v-if="result.clinvar">
       <p class="nfq-sc-verdict"><span class="nfq-sc-mark" aria-hidden="true">{{result.clinvar.matchesCatalogue?'✓':'!'}}</span>
        {{result.clinvar.matchesCatalogue?'Confirmed: ClinVar record matches the catalogue notation':'ClinVar record found; notation differs from the catalogue'}}</p>
       <p class="nfq-sc-detail"><code>{{result.clinvar.title}}</code></p>
       <p class="nfq-sc-detail"><strong>{{result.clinvar.classification??'No classification'}}</strong>
        <span class="nfq-sc-stars" :aria-label="result.clinvar.stars+' of 4 review stars'">{{stars(result.clinvar.stars)}}</span>
        <span v-if="result.clinvar.reviewStatus">{{result.clinvar.reviewStatus}}</span>
        <span v-if="result.clinvar.lastEvaluated">· evaluated {{shortDate(result.clinvar.lastEvaluated)}}</span></p>
       <a :href="result.clinvar.url" target="_blank" rel="noopener noreferrer">Open {{result.clinvar.accession}} in ClinVar</a>
      </template>
      <p v-else class="nfq-sc-verdict"><span class="nfq-sc-mark" aria-hidden="true">–</span> No ClinVar record for this notation.</p>
     </article>
     <article class="nfq-sc-check" data-testid="sc-cftr2">
      <h4>Disease liability · CFTR2</h4>
      <p class="nfq-sc-verdict">{{cftr2Determination&&cftr2Determination!=='No interpretation available'?cftr2Determination:cftr2Release?'Not interpreted by CFTR2':'Not listed in CFTR2'}}
       <span v-if="cftr2Release" class="nfq-sc-muted">· release {{shortDate(cftr2Release)}}</span></p>
      <p class="nfq-sc-detail">CFTR2 asks each visitor to accept its usage agreement, so its record opens on the CFTR2 site.</p>
      <a :href="cftr2Url" target="_blank" rel="noopener noreferrer">Open in CFTR2</a>
     </article>
    </div>

    <section v-for="s in sets" :key="s.key" class="nfq-sc-studies" :data-testid="'sc-'+s.key">
     <div class="nfq-sc-studies-head">
      <h4>{{s.title}} <span>{{s.set.total}} naming {{variantName}}{{s.set.since?' since '+sinceLabel(s.set.since):''}}</span></h4>
      <span class="nfq-sc-links">
       <a v-if="s.set.total" :href="pubmedSearchUrl(s.set.query)" target="_blank" rel="noopener noreferrer">See all in PubMed</a>
       <a v-if="s.set.since" :href="pubmedSearchUrl(s.set.allQuery)" target="_blank" rel="noopener noreferrer">All years</a>
      </span>
     </div>
     <p class="nfq-sc-muted">{{s.note}}. Only papers that name the variant in their title or abstract, newest first<template v-if="s.set.since">, from the last {{RECENT_YEARS}} years</template>.</p>
     <p v-if="!s.set.since&&s.set.items.length" class="nfq-sc-muted" data-testid="sc-older">No papers from the last {{RECENT_YEARS}} years; these are the newest older ones.</p>
     <p v-if="!s.set.items.length" class="nfq-sc-muted">None found.</p>
     <ol v-else>
      <li v-for="st in s.set.items" :key="st.pmid">
       <a :href="st.url" target="_blank" rel="noopener noreferrer" class="nfq-sc-title">{{st.title}}</a>
       <span class="nfq-sc-meta">
        <span class="nfq-sc-grade" :data-grade="st.grade.grade" :title="DESIGN_LABEL[st.grade.design]">{{st.grade.grade==='ungraded'?'Design not indexed':DESIGN_LABEL[st.grade.design]}}</span>
        <template v-if="st.grade.grade!=='ungraded'&&st.grade.grade!=='not_graded'"> · {{GRADE_LABEL[st.grade.grade]}} level</template>
        · {{st.journal}}<template v-if="st.year"> ({{st.year}})</template> · PMID {{st.pmid}}
       </span>
      </li>
     </ol>
    </section>
    <section class="nfq-sc-studies nfq-sc-trials" data-testid="sc-trials">
     <div class="nfq-sc-studies-head">
      <h4>Clinical trials <span v-if="trials">{{trials.total}} naming {{variantName}}<template v-if="trials.openTotal"> · {{trials.openTotal}} open</template></span></h4>
      <a v-if="trials&&trials.total" :href="trials.searchUrl" target="_blank" rel="noopener noreferrer">See all in ClinicalTrials.gov</a>
     </div>
     <p class="nfq-sc-muted">Registered cystic fibrosis studies that name the variant, live from ClinicalTrials.gov. Open trials first. Listing is not eligibility.</p>
     <p v-if="trialPhase==='loading'" class="nfq-sc-muted" role="status">Searching ClinicalTrials.gov…</p>
     <p v-else-if="trialPhase==='error'" class="nfq-sc-muted">{{trialError}}</p>
     <p v-else-if="trials&&!trials.trials.length" class="nfq-sc-muted">None found.</p>
     <ol v-else-if="trials">
      <li v-for="t in trials.trials" :key="t.nctId">
       <a :href="t.url" target="_blank" rel="noopener noreferrer" class="nfq-sc-title">{{t.title}}</a>
       <span class="nfq-sc-meta">
        <span class="nfq-sc-trial-status" :data-open="t.open">{{STATUS_LABEL[t.status]??t.status}}</span>
        <template v-if="t.phases.length"> · {{phaseLabel(t.phases)}}</template>
        <template v-if="t.interventions.length"> · {{t.interventions.join(', ')}}</template>
        <template v-if="t.sponsor"> · {{t.sponsor}}</template>
        <template v-if="t.start"> · started {{t.start}}</template>
        <template v-if="t.enrollment"> · n={{t.enrollment}}</template>
        · {{t.nctId}}
       </span>
      </li>
     </ol>
    </section>
    <p class="nfq-sc-foot">Searched as: {{result.names.join(', ')}}</p>
   </template>
  </section>
 </div>
</template>

<style scoped>
.nfq-sc{display:contents}
.nfq-sc-trigger{display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:6px 12px;border-radius:8px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-accent-text);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;transition:border-color .15s,background-color .15s}
.nfq-sc-trigger:hover{border-color:var(--nfq-brand);background:var(--nfq-sunken)}
.nfq-sc-trigger[aria-expanded="true"]{background:var(--nfq-sunken);border-color:var(--nfq-brand)}
.nfq-sc-trigger:focus-visible{outline:2px solid var(--nfq-brand);outline-offset:2px}
.nfq-sc-panel{flex-basis:100%;margin-top:10px;border:1px solid var(--nfq-line);border-radius:12px;background:var(--nfq-paper);padding:16px 18px;color:var(--nfq-ink)}
.nfq-sc-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding-bottom:12px;border-bottom:1px solid var(--nfq-line)}
.nfq-sc-head h3{margin:0;font-size:15px}
.nfq-sc-head p{margin:3px 0 0;font-size:12px;color:var(--nfq-ink-3)}
.nfq-sc-refresh,.nfq-sc-error button{font:inherit;font-size:12.5px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink);border-radius:6px;padding:5px 10px;cursor:pointer;min-height:32px}
.nfq-sc-muted{color:var(--nfq-ink-3);font-size:12.5px;margin:6px 0}
.nfq-sc-error{color:var(--nfq-danger);font-size:13px}
.nfq-sc-checks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}
.nfq-sc-check{border:1px solid var(--nfq-line);border-radius:10px;padding:12px 14px;min-width:0}
.nfq-sc-check h4,.nfq-sc-studies h4{margin:0 0 6px;font-size:10.5px;font-weight:650;letter-spacing:.07em;text-transform:uppercase;color:var(--nfq-ink-3)}
.nfq-sc-verdict{display:flex;align-items:flex-start;gap:7px;margin:0 0 6px;font-size:13.5px;font-weight:620}
.nfq-sc-mark{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;font-size:11px;background:var(--nfq-sunken);color:var(--nfq-ink-2);flex:none}
.nfq-sc-check[data-ok="true"] .nfq-sc-mark{background:var(--nfq-success-soft);color:var(--nfq-success)}
.nfq-sc-detail{margin:4px 0;font-size:12.5px;color:var(--nfq-ink-2);display:flex;flex-wrap:wrap;gap:4px 8px;overflow-wrap:anywhere}
.nfq-sc-detail code{font-size:12px}
.nfq-sc-stars{color:var(--nfq-warning);letter-spacing:1px}
.nfq-sc a{color:var(--nfq-accent-text);font-weight:600;font-size:12.5px}
.nfq-sc-studies{border-top:1px solid var(--nfq-line);padding-top:12px;margin-top:4px}
.nfq-sc-trial-status{font-weight:650;color:var(--nfq-ink-2)}
.nfq-sc-trial-status[data-open="true"]{color:var(--nfq-success,var(--nfq-class-iii))}
.nfq-sc-studies-head{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.nfq-sc-studies h4 span{margin-left:6px;font-weight:500;letter-spacing:0;text-transform:none}
.nfq-sc-studies ol{list-style:none;margin:6px 0 0;padding:0}
.nfq-sc-studies li{padding:8px 0;border-top:1px solid var(--nfq-line);display:flex;flex-direction:column;gap:3px}
.nfq-sc-studies li:first-child{border-top:0}
.nfq-sc-studies .nfq-sc-title{font-size:13.5px;font-weight:560;color:var(--nfq-ink);line-height:1.4}
.nfq-sc-studies .nfq-sc-title:hover{color:var(--nfq-accent-text)}
.nfq-sc-meta{font-size:12px;color:var(--nfq-ink-3)}
.nfq-sc-grade{font-weight:620;color:var(--nfq-ink-2)}
.nfq-sc-grade[data-grade="high"]{color:var(--nfq-success)}
.nfq-sc-grade[data-grade="moderate"]{color:var(--nfq-accent-text)}
.nfq-sc-foot{margin:12px 0 0;font-size:11.5px;color:var(--nfq-ink-3)}
@media (max-width:700px){.nfq-sc-checks{grid-template-columns:1fr}.nfq-sc-panel{padding:14px}}
.nfq-sc-links{display:inline-flex;gap:14px;flex-wrap:wrap}
</style>

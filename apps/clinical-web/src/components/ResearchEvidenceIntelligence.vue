<script setup lang="ts">
import {computed,ref,watch,onUnmounted} from 'vue';
import {RouterLink} from 'vue-router';
import {THERAPIES,type CoreModulatorId,type RecordedResponse} from '../domain/therapyRegistry';
import {buildMultiTherapyResearchReport,type MultiTherapyResearchReport,type ResearchAssessmentState} from '../domain/multiTherapyResearch';
import {researchEngineWorksheet} from '../domain/researchEngineExport';
import {createResearchSourceSnapshotReader} from '../services/researchSourceSnapshot';
import {createVariantTherapySource} from '../services/variantTherapySource';
import {createLiveEvidenceSource,type LiveEvidenceReference} from '../services/liveEvidence';
import {createCuratedSourceClaimService,reviewedSourceObservations,type CuratedSourceClaim} from '../services/curatedSourceClaims';
import ReviewedSourceClaims from './ReviewedSourceClaims.vue';
import VariantEvidencePassport from './VariantEvidencePassport.vue';
import CrossVariantEvidence from './CrossVariantEvidence.vue';
import MolecularEvidenceDiscovery from './MolecularEvidenceDiscovery.vue';
import MolecularEvidenceWorkbench from './MolecularEvidenceWorkbench.vue';
import type {PassportIdentity} from '../domain/variantEvidencePassport';
import type {ClinVarAuthoritySummary} from '../services/liveClinVar';
import {authController,authSessionProvider} from '../services/authSession';
import {researcherRole} from '../services/researchRole';
import {readConfigFromEnvironment} from '../services/liveVariants';

const props=defineProps<{
 variantId:string;variantName:string;
 legacyName?:string|null;proteinName?:string|null;cdnaName?:string|null;
 aliases?:readonly string[];functionalClass?:string|null;classSubtype?:string|null;
 clinVarId?:string|null;clinVarSummary?:ClinVarAuthoritySummary|null;
 clinVarLoading?:boolean;clinVarError?:string;
}>();
const emit=defineEmits<{checkClinvar:[]}>();
const recordedIdentity=computed<PassportIdentity>(()=>Object.freeze({
 legacyName:props.legacyName??null,proteinName:props.proteinName??null,
 cdnaName:props.cdnaName??null,aliases:Object.freeze([...(props.aliases??[])]),
 functionalClass:props.functionalClass??null,classSubtype:props.classSubtype??null,
 clinVarId:props.clinVarId??null
}));
const open=ref(false);
const report=ref<MultiTherapyResearchReport|null>(null);
const curatedClaims=ref<readonly CuratedSourceClaim[]>([]);
const linkedReferences=ref<readonly LiveEvidenceReference[]>([]);
const revision=ref(0);
const state=ref<'closed'|'checking'|'restricted'|'loading'|'ready'|'unavailable'>('closed');
const focusTherapy=ref<CoreModulatorId|null>(null);
const exportNotice=ref('');
const config=readConfigFromEnvironment();
const signedIn=computed(()=>authController?.state.phase==='signed-in');
const verified=computed(()=>signedIn.value&&researcherRole.phase==='verified'&&
 ['contributor','reviewer','administrator'].includes(researcherRole.role??''));
const loadingRole=computed(()=>authController?.state.phase==='checking'||
 researcherRole.phase==='checking');
const count=(n:number)=>n.toLocaleString('en-GB');
const therapyLabel=(id:CoreModulatorId)=>THERAPIES.find(x=>x.id===id)?.label??id;
const responseLabel=(r:RecordedResponse):string=>r===null?'Not recorded':r==='responsive'?
 'Responsive · database':r==='non_responsive'?'Non-responsive · database':'Unknown · database';
const stateLabel=(s:ResearchAssessmentState):string=>({
 'reviewed-response-report':'Reviewed reports: response',
 'reviewed-no-response-report':'Reviewed reports: no response',
 'review-conflict':'Source disagreement',
 'review-scope-uncertain':'Source context differs',
 'archived-records-only':'Recorded history only',
 'insufficient-evidence':'No verified evidence'
})[s];
function close():void{open.value=false;focusTherapy.value=null;}
function refreshReviewedEvidence():void{revision.value++;}
function exportResearchWorksheet():void{
 if(state.value!=='ready'||!report.value)return;
 try{
  const markdown=researchEngineWorksheet(report.value,props.variantName);
  const url=URL.createObjectURL(new Blob([markdown],{type:'text/markdown;charset=utf-8'}));
  try{
   const a=document.createElement('a');a.href=url;
   a.download='neumuacFQ-research-evidence-'+report.value.variantId+'.md';
   document.body.appendChild(a);a.click();a.remove();
   exportNotice.value='Research worksheet requested. Source observations remain unverified unless independently reviewed.';
  }finally{window.setTimeout(()=>URL.revokeObjectURL(url),5000);}
 }catch{exportNotice.value='The research worksheet could not be prepared.';}
}
let request:AbortController|null=null;
watch([
 open,()=>props.variantId,()=>authController?.state.phase,
 ()=>authController?.state.userId,()=>researcherRole.phase,revision
],()=>{
 request?.abort();request=null;report.value=null;focusTherapy.value=null;
 curatedClaims.value=[];linkedReferences.value=[];exportNotice.value='';
 if(!open.value){state.value='closed';return;}
 if(loadingRole.value){state.value='checking';return;}
 if(!verified.value){state.value='restricted';return;}
 if(!config||!authSessionProvider){state.value='unavailable';return;}
 state.value='loading';
 const id=props.variantId,controller=new AbortController();request=controller;
 const archiveReader=createResearchSourceSnapshotReader(config,authSessionProvider,fetch);
 const therapyReader=createVariantTherapySource(config,fetch,authSessionProvider);
 const bibliographyReader=createLiveEvidenceSource(config,fetch);
 const reviewedReader=createCuratedSourceClaimService(config,authSessionProvider,fetch);
 void Promise.all([
  archiveReader.get(id,controller.signal),
  therapyReader.get(id,controller.signal),
  bibliographyReader.forVariant(id,controller.signal),
  reviewedReader.list(id,controller.signal)
 ]).then(([archive,profile,references,approvedAndPending])=>{
  if(controller.signal.aborted||request!==controller||props.variantId!==id||!verified.value)return;
  if(!profile){state.value='unavailable';return;}
  const sourceObservations=reviewedSourceObservations(approvedAndPending,id,references.map(x=>x.id));
  curatedClaims.value=approvedAndPending;
  linkedReferences.value=references;
  report.value=buildMultiTherapyResearchReport({
   variantId:id,therapyProfile:profile,references,
   history:archive.history,archivedEvidence:archive.archivedEvidence,
   reviewedObservations:sourceObservations
  });
  state.value='ready';
 }).catch(()=>{
  if(!controller.signal.aborted&&request===controller)state.value='unavailable';
 }).finally(()=>{if(request===controller)request=null;});
},{immediate:true});
onUnmounted(()=>request?.abort());
</script>

<template>
 <section class="nfq-research-engines" aria-label="Multi-therapy response and evidence conflict research"
  data-testid="nfq-research-engines">
  <header class="nfq-research-engines-head">
   <div class="nfq-research-engines-title">
    <strong>Response &amp; evidence intelligence</strong>
    <span>Five therapies · recorded evidence and unresolved scientific questions</span>
   </div>
   <button class="nfq-research-engines-toggle" type="button" :aria-expanded="open"
    aria-controls="nfq-research-engines-content" data-testid="nfq-research-engines-toggle"
    @click="open?close():open=true">{{open?'Close':'Examine evidence'}}</button>
  </header>
  <div v-if="open" id="nfq-research-engines-content" class="nfq-research-engines-content"
   data-testid="nfq-research-engines-content">
   <p v-if="state==='checking'||state==='loading'" class="nfq-research-engines-status" role="status">
    {{state==='checking'?'Verifying research access…':'Loading the recorded research sources…'}}
   </p>
   <p v-else-if="state==='restricted'" class="nfq-research-engines-status" role="status">
    Active research membership required to examine source-level records.
    <RouterLink v-if="!signedIn" to="/sign-in">Sign in</RouterLink>
   </p>
   <p v-else-if="state==='unavailable'" class="nfq-research-engines-status" role="status">
    The complete research-source snapshot could not be verified. No assessment has been produced.
   </p>
   <template v-else-if="state==='ready'&&report">
    <p class="nfq-research-engines-scope" data-testid="nfq-research-engines-scope">
     {{variantName}} · database variant #{{report.variantId}} · research comparison only
    </p>
    <div class="nfq-research-engines-metrics" aria-label="Source inventory">
     <span><strong>5</strong> regimens</span>
     <span><strong>{{count(report.bibliographicLinks)}}</strong> linked references</span>
     <span><strong>{{count(report.independentlyReviewedClaims)}}</strong> independently reviewed study families</span>
     <span v-if="report.unresolvedStudyConflicts"><strong>{{report.unresolvedStudyConflicts}}</strong> source review flags</span>
    </div>
    <div class="nfq-research-engines-export"><button type="button" data-testid="nfq-research-export"
      @click="exportResearchWorksheet">Export research worksheet</button><span v-if="exportNotice" role="status">{{exportNotice}}</span></div>
    <p class="nfq-research-engines-guide">
     Recorded response is separate from a reviewed experimental finding. A linked reference alone is not a verified therapeutic claim.
    </p>
    <VariantEvidencePassport :variant-id="report.variantId" :variant-name="variantName"
     :identity="recordedIdentity" :report="report" :references="linkedReferences"
     :claims="curatedClaims" :clin-var-summary="clinVarSummary??null"
     :clin-var-loading="clinVarLoading??false" :clin-var-error="clinVarError??''"
     @check-clinvar="emit('checkClinvar')" />
    <MolecularEvidenceDiscovery :active="open&&state==='ready'&&verified"
      :current-variant-id="report.variantId" />
    <CrossVariantEvidence :first="report" :first-name="variantName"
       :first-class="recordedIdentity.functionalClass" :active="open&&state==='ready'&&verified"
      :first-claims="curatedClaims" :first-references="linkedReferences" />
    <div class="nfq-research-engines-table" role="list" data-testid="nfq-research-engines-therapies">
     <article v-for="item in report.assessedTherapies" :key="item.therapy" role="listitem"
      class="nfq-research-engines-line" :data-therapy="item.therapy">
      <button type="button" class="nfq-research-engines-row"
       :aria-expanded="focusTherapy===item.therapy"
       :aria-controls="'nfq-engine-'+item.therapy"
       @click="focusTherapy=focusTherapy===item.therapy?null:item.therapy">
       <span class="nfq-research-engines-name">{{therapyLabel(item.therapy)}}</span>
       <span class="nfq-research-engines-recorded">{{responseLabel(item.recordedResponse)}}</span>
       <span class="nfq-research-engines-state" :class="{'has-review':item.state==='review-conflict'||item.archiveDisagreesWithRecorded}">
        {{stateLabel(item.state)}}</span>
       <span class="nfq-research-engines-chevron" aria-hidden="true">{{focusTherapy===item.therapy?'−':'+'}}</span>
      </button>
      <div v-if="focusTherapy===item.therapy" :id="'nfq-engine-'+item.therapy"
       class="nfq-research-engines-detail">
       <p>{{item.evidenceNote}}</p>
       <dl>
        <div><dt>Independently reviewed source families</dt><dd>{{item.sourceAssessment.verifiedStudyFamilies}}</dd></div>
        <div><dt>Archival flags · responsive / non-responsive</dt>
         <dd>{{item.archivalResponsive}} / {{item.archivalNonresponsive}}</dd></div>
        <div><dt>Historic contradiction events</dt><dd>{{item.historicalContradictionEvents}} · metadata, not adjudicated findings</dd></div>
        <div><dt>Source observations needing review</dt><dd>{{item.sourceAssessment.pendingObservations}}</dd></div>
        <div><dt>Reported numeric endpoint observations</dt><dd>{{item.sourceAssessment.numericEndpointRows}}</dd></div>
        <div v-if="item.sourceAssessment.incomparableEndpointRows"><dt>Incomparable numeric records</dt>
         <dd>{{item.sourceAssessment.incomparableEndpointRows}} · retained separately</dd></div>
       </dl>
       <div v-if="item.sourceAssessment.endpointGroups.length" class="nfq-research-endpoint-groups"
         aria-label="Compatible source-reported endpoint contexts">
        <strong>Source-reported measurements · exact context only</strong>
        <p>No weighted average, study equivalence or patient treatment prediction is calculated.</p>
        <div v-for="group in item.sourceAssessment.endpointGroups" :key="group.contextKey"
          class="nfq-research-endpoint-group">
         <span>{{group.code}} · {{group.statistic}} · {{group.model}} · {{group.unit}}</span>
         <span>{{group.observationCount}} observation{{group.observationCount===1?'':'s'}}
          · {{group.independentStudyFamilies}} study famil{{group.independentStudyFamilies===1?'y':'ies'}}</span>
         <span>Reported values: {{group.values.join(' · ')}}</span>
        </div>
       </div>
       <p v-if="item.archiveDisagreesWithRecorded" class="nfq-research-engines-warning">
        Historical response labels differ. This is a reconciliation question, not proof of clinical disagreement.
       </p>
       <ul v-if="item.conflicts.length" class="nfq-research-engines-conflicts">
        <li v-for="conflict in item.conflicts" :key="conflict.id">
         {{conflict.message}} <span>· {{conflict.kind}}</span>
        </li>
       </ul>
       <RouterLink :to="{path:'/evidence',query:{variant:report.variantId,from:'/variants/'+report.variantId}}">
        Inspect linked sources</RouterLink>
      </div>
     </article>
    </div>
    <ReviewedSourceClaims :variant-id="report.variantId" :claims="curatedClaims"
      :references="linkedReferences" @updated="refreshReviewedEvidence"/>
    <MolecularEvidenceWorkbench :active="open&&state==='ready'&&verified"
     :variant-id="report.variantId" :variant-name="variantName"
     :claims="curatedClaims" :references="linkedReferences" />
    <details class="nfq-research-engines-limits">
     <summary>Source coverage and interpretation</summary>
     <ul><li v-for="line in report.dataLimitations" :key="line">{{line}}</li></ul>
    </details>
    <p class="nfq-research-engines-footer">No response probability, individual treatment recommendation or clinical eligibility is calculated.</p>
   </template>
  </div>
 </section>
</template>

<style scoped>
.nfq-research-engines{margin:14px 0 4px;padding:0;border-top:1px solid var(--border,var(--nfq-line));min-width:0;color:var(--text,var(--nfq-ink))}
.nfq-research-engines-head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 0 9px}
.nfq-research-engines-title{display:grid;gap:3px;min-width:0}
.nfq-research-engines-title strong{font-size:13px;letter-spacing:-.012em;line-height:1.3}
.nfq-research-engines-title span{font-size:11px;color:var(--text-muted,var(--nfq-ink-3));line-height:1.45}
.nfq-research-engines-toggle{flex:0 0 auto;min-height:34px;padding:5px 10px;border:1px solid var(--nfq-line-strong);border-radius:6px;background:transparent;color:var(--nfq-accent-text);cursor:pointer;font:inherit;font-weight:610;font-size:11px}
.nfq-research-engines-toggle:hover{background:rgba(47,119,215,.045);border-color:#8db3df}
.nfq-research-engines-toggle:focus-visible,.nfq-research-engines-row:focus-visible,.nfq-research-engines-detail a:focus-visible{outline:2px solid #2877dc;outline-offset:2px}
.nfq-research-engines-content{padding:5px 0 12px;min-width:0}
.nfq-research-engines-status{font-size:12px;color:var(--text-muted,var(--nfq-ink-3));line-height:1.55}
.nfq-research-engines-status a,.nfq-research-engines-detail a{color:var(--nfq-accent-text);text-decoration:underline;text-underline-offset:3px}
.nfq-research-engines-scope{font-size:11px;color:var(--text-muted,var(--nfq-ink-3));margin:0 0 9px}
.nfq-research-engines-metrics{display:flex;gap:6px 18px;flex-wrap:wrap;align-items:baseline;margin:7px 0 10px;font-size:11px;color:var(--text-muted,var(--nfq-ink-3))}
.nfq-research-engines-metrics strong{font-size:12px;color:var(--text,#17375b);font-weight:700}
.nfq-research-engines-guide,.nfq-research-engines-footer{font-size:11px;color:var(--text-muted,var(--nfq-ink-3));line-height:1.55;margin:5px 0 10px}
.nfq-research-engines-table{border-top:1px solid var(--border,var(--nfq-line))}
.nfq-research-engines-line{border-bottom:1px solid var(--border,var(--nfq-line));min-width:0}
.nfq-research-engines-row{display:grid;grid-template-columns:minmax(116px,1.1fr) minmax(150px,1.15fr) minmax(125px,1fr) 16px;gap:10px;align-items:center;width:100%;min-height:44px;padding:7px 0;border:0;background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer}
.nfq-research-engines-row:hover .nfq-research-engines-name{color:var(--nfq-accent-text)}
.nfq-research-engines-name{font-size:12px;font-weight:670}
.nfq-research-engines-recorded{font-size:11px;color:var(--text-muted,var(--nfq-ink-3))}
.nfq-research-engines-state{font-size:11px;color:var(--nfq-ink-2)}
.nfq-research-engines-state.has-review{color:var(--nfq-warning)}
.nfq-research-engines-chevron{font-size:15px;font-weight:400;color:var(--nfq-ink-3);text-align:right}
.nfq-research-engines-detail{padding:3px 0 14px;max-width:760px;font-size:11px;line-height:1.6;color:var(--text-muted,var(--nfq-ink-2))}
.nfq-research-engines-detail>p{margin:3px 0 7px}
.nfq-research-engines-detail dl{display:grid;gap:5px;max-width:650px;margin:7px 0 9px}
.nfq-research-engines-detail dl>div{display:flex;justify-content:space-between;align-items:baseline;gap:15px}
.nfq-research-engines-detail dt{min-width:0}
.nfq-research-engines-detail dd{margin:0;font-weight:620;text-align:right;color:var(--text,var(--nfq-ink-2))}
.nfq-research-engines-warning{color:var(--nfq-warning)}
.nfq-research-engines-conflicts{padding-left:18px;margin:7px 0}
.nfq-research-engines-limits{margin:11px 0 4px;color:var(--text-muted,var(--nfq-ink-3));font-size:11px}
.nfq-research-engines-limits summary{cursor:pointer;width:max-content;max-width:100%;font-weight:580}
.nfq-research-engines-limits ul{padding-left:19px;line-height:1.55}
.nfq-research-engines-footer{margin:9px 0 0}
.app-frame[data-nfq-theme="midnight"] .nfq-research-engines-toggle{border-color:#4c6990;color:var(--nfq-ink-2)}
.app-frame[data-nfq-theme="midnight"] .nfq-research-engines-title strong,
.app-frame[data-nfq-theme="midnight"] .nfq-research-engines-metrics strong,
.app-frame[data-nfq-theme="midnight"] .nfq-research-engines-detail dd{color:var(--nfq-ink)}
.app-frame[data-nfq-theme="midnight"] .nfq-research-engines-state{color:var(--nfq-accent-deep)}
.app-frame[data-nfq-theme="midnight"] .nfq-research-engines-state.has-review{color:var(--nfq-warning)}
.app-frame[data-nfq-theme="midnight"] .nfq-research-engines-detail a{color:var(--nfq-accent-deep)}
@media(max-width:680px){
 .nfq-research-engines-head{align-items:flex-start}
 .nfq-research-engines-toggle{font-size:10.5px;min-height:34px}
 .nfq-research-engines-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr) 16px;gap:3px 9px}
 .nfq-research-engines-name{grid-column:1}
 .nfq-research-engines-state{grid-column:2}
 .nfq-research-engines-chevron{grid-column:3;grid-row:1/3}
 .nfq-research-engines-recorded{grid-column:1/3;grid-row:2}
 .nfq-research-engines-detail dl>div{display:grid;gap:1px}
 .nfq-research-engines-detail dd{text-align:left}
}
.nfq-research-engines-export{display:flex;gap:6px 12px;flex-wrap:wrap;align-items:center;margin:2px 0 9px}
.nfq-research-engines-export button{border:0;border-bottom:1px solid currentColor;background:transparent;color:var(--nfq-accent-text);padding:2px 0;cursor:pointer;font:inherit;font-size:11px;font-weight:600}
.nfq-research-engines-export button:focus-visible{outline:2px solid #2877dc;outline-offset:2px}
.nfq-research-engines-export span{font-size:10.7px;color:var(--text-muted,var(--nfq-ink-3))}
.app-frame[data-nfq-theme="midnight"] .nfq-research-engines-export button{color:var(--nfq-accent-deep)}
.nfq-research-endpoint-groups{margin:11px 0 12px;border-top:1px solid var(--border,var(--nfq-line));padding-top:9px;
 font-size:11px;line-height:1.55}
.nfq-research-endpoint-groups>strong{font-size:11px;color:var(--text,var(--nfq-ink-2))}
.nfq-research-endpoint-groups>p{margin:3px 0 7px;color:var(--text-muted,var(--nfq-ink-3))}
.nfq-research-endpoint-group{display:grid;gap:2px;margin:4px 0;padding:5px 0;border-bottom:1px solid var(--border,var(--nfq-line))}
.nfq-research-endpoint-group>span:first-child{font-weight:620}
</style>

<script setup lang="ts">
import {computed,nextTick,ref,watch,onUnmounted} from 'vue';
import type {CuratedSourceClaim} from '../services/curatedSourceClaims';
import type {LiveEvidenceReference} from '../services/liveEvidence';
import {MECHANISM_CATEGORIES,prepareMechanismAnnotationDraft,portableMechanismDraft,
 type MechanismAnnotationDraft,type MechanismCategory,type MechanismInterpretation} from '../domain/mechanismAnnotationDraft';
import {buildCrossVariantGapMap} from '../domain/crossVariantGapMap';
import {PUBLISHED_CFTR_REFERENCE_CASES,inspectPublishedCase} from '../domain/publishedCftrReferenceCases';
import {THERAPIES,type CoreModulatorId} from '../domain/therapyRegistry';
import {createMolecularReviewService,type MolecularReviewRecord} from '../services/molecularReviewService';
import {authSessionProvider} from '../services/authSession';
import {readConfigFromEnvironment} from '../services/liveVariants';
import {reviewQueueItems,filterReviewQueue,molecularProvenancePath,
 type ReviewQueueScope} from '../domain/researchReviewQueue';
import {scientificAppraisalReviewNote,scientificAppraisalReadiness,EMPTY_SCIENTIFIC_APPRAISAL,
 type IndependentScientificAppraisal} from '../domain/independentScientificAppraisal';
import {researchReviewHandoff,makeVerifiedScientificExport,
 portableScientificExport} from '../domain/scientificReviewReadiness';

const props=defineProps<{
 firstId:string;secondId:string;
 firstClaims:readonly CuratedSourceClaim[];secondClaims:readonly CuratedSourceClaim[];
 firstReferences:readonly LiveEvidenceReference[];secondReferences:readonly LiveEvidenceReference[];
}>();
const expanded=ref(false);
const editor=ref(false);
const showPublishedCases=ref(false);
const publishedCaseId=ref<string>(PUBLISHED_CFTR_REFERENCE_CASES[0]!.id);
const inspectedVariantId=ref('');
const inspectedCase=computed(()=>PUBLISHED_CFTR_REFERENCE_CASES.find(c=>c.id===publishedCaseId.value)!);
const inspectedInventory=computed(()=>{
 const first=inspectedVariantId.value===props.firstId;
 return inspectPublishedCase({
  caseId:publishedCaseId.value,
  variantId:first?props.firstId:props.secondId,
  references:first?props.firstReferences:props.secondReferences,
  claims:first?props.firstClaims:props.secondClaims
 });
});
const draftVariant=ref('');
const draftClaim=ref('');
const categories=ref<MechanismCategory[]>([]);
const interpretation=ref<MechanismInterpretation>('reported-observation');
const statement=ref('');
const locator=ref('');
const experimentalContext=ref('');
const limitations=ref('');
const savedDrafts=ref<readonly MechanismAnnotationDraft[]>([]);
const notice=ref('');
const config=readConfigFromEnvironment();
const service=config&&authSessionProvider?createMolecularReviewService(config,authSessionProvider,fetch):null;
const molecularRecords=ref<readonly MolecularReviewRecord[]>([]);
const molecularState=ref<'closed'|'loading'|'ready'|'unavailable'>('closed');
const molecularBusy=ref(false);
const reviewSelection=ref<string|null>(null);
const molecularFilter=ref<ReviewQueueScope>('all');
const molecularQueue=computed(()=>[
 ...reviewQueueItems({variantId:props.firstId,claims:props.firstClaims,
  mechanisms:molecularRecords.value.filter(m=>m.variantId===props.firstId)}),
 ...reviewQueueItems({variantId:props.secondId,claims:props.secondClaims,
  mechanisms:molecularRecords.value.filter(m=>m.variantId===props.secondId)})
].filter(x=>x.kind==='molecular'));
const molecularShown=computed(()=>new Set(
 filterReviewQueue(molecularQueue.value,molecularFilter.value).map(x=>x.id)));
const visibleMolecular=computed(()=>molecularState.value==='ready'?
 molecularRecords.value.filter(m=>molecularShown.value.has(m.id)):[]);
function provenance(item:MolecularReviewRecord){
 const first=item.variantId===props.firstId;
 return molecularProvenancePath({
  mechanism:item,claims:first?props.firstClaims:props.secondClaims,
  references:first?props.firstReferences:props.secondReferences
 });
}
const reviewNotes=ref<Record<string,string>>({});
const reviewerAppraisals=ref<Record<string,IndependentScientificAppraisal>>({});
function appraisalFor(id:string):IndependentScientificAppraisal{
 return reviewerAppraisals.value[id]??EMPTY_SCIENTIFIC_APPRAISAL;
}
function updateAppraisal(id:string,patch:Partial<IndependentScientificAppraisal>):void{
 reviewerAppraisals.value={
  ...reviewerAppraisals.value,
  [id]:{...appraisalFor(id),...patch}
 };
}
function canAdjudicate(item:MolecularReviewRecord,decision:'approve'|'reject'):boolean{
 const assessment={...appraisalFor(item.id),rationale:(reviewNotes.value[item.id]??'').trim()};
 const readiness=scientificAppraisalReadiness(assessment);
 return item.status==='pending'&&item.canReview&&
  (decision==='reject'?readiness.complete:readiness.approvalEligible);
}
const reviseOf=ref<MolecularReviewRecord|null>(null);
const reviewed=(variantId:string)=>(
 variantId===props.firstId?props.firstClaims:props.secondClaims
).filter(c=>c.status==='approved');
const choices=computed(()=>reviewed(draftVariant.value).map(c=>({
 id:c.id,therapy:c.therapy,referenceId:c.referenceId,studyFamilyId:c.studyFamilyId
})));
const availableSources=computed(()=>draftVariant.value===props.firstId?
 props.firstReferences:props.secondReferences);
const selectedSource=computed(()=>availableSources.value.find(r=>r.id===
 choices.value.find(c=>c.id===draftClaim.value)?.referenceId));
const map=computed(()=>buildCrossVariantGapMap({
 firstId:props.firstId,secondId:props.secondId,
 firstClaims:props.firstClaims,secondClaims:props.secondClaims,
 firstReferences:props.firstReferences,secondReferences:props.secondReferences,
 drafts:savedDrafts.value,
 persisted:molecularState.value==='ready'?molecularRecords.value:[]
}));
const firstHandoff=computed(()=>researchReviewHandoff({
 variantId:props.firstId,sourceClaims:props.firstClaims,
 molecularClaims:molecularState.value==='ready'?molecularRecords.value.filter(m=>m.variantId===props.firstId):[]
}));
const secondHandoff=computed(()=>researchReviewHandoff({
 variantId:props.secondId,sourceClaims:props.secondClaims,
 molecularClaims:molecularState.value==='ready'?molecularRecords.value.filter(m=>m.variantId===props.secondId):[]
}));
const therapy=(id:CoreModulatorId)=>THERAPIES.find(t=>t.id===id)?.label??id;
const exportBusy=ref(false);
async function exportVerifiedSources(variantId:string):Promise<void>{
 if(molecularState.value!=='ready'||exportBusy.value)return;
 exportBusy.value=true;
 try{
  const first=variantId===props.firstId;
  const bundle=makeVerifiedScientificExport({
   variantId,claims:first?props.firstClaims:props.secondClaims,
   molecular:molecularRecords.value.filter(m=>m.variantId===variantId),
   references:first?props.firstReferences:props.secondReferences,
   generatedAt:new Date().toISOString()
  });
  const url=URL.createObjectURL(new Blob([portableScientificExport(bundle)],{
   type:'application/json;charset=utf-8'
  }));
  try{
   const anchor=document.createElement('a');
   anchor.href=url;anchor.download='neumuacfq-reviewed-evidence-'+variantId+'.json';
   document.body.appendChild(anchor);anchor.click();anchor.remove();
  }finally{window.setTimeout(()=>URL.revokeObjectURL(url),5000);}
  notice.value='Approved-source research export requested. Pending drafts and unreviewed molecular claims are excluded.';
 }catch{
  notice.value='A complete independently reviewed source inventory was not verified. No export was produced.';
 }finally{exportBusy.value=false;}
}
const gapLabel=(gap:string)=>({
 'no-reviewed-source-claim':'No approved claim in loaded register',
 'endpoint-not-extracted':'No extracted experimental endpoint',
 'study-context-not-extracted':'Population/model context not extracted',
 'mechanism-not-adjudicated':'Mechanism-specific independent review not recorded'
} as Record<string,string>)[gap]??gap;
function clearForm():void{
 draftVariant.value=props.firstId;draftClaim.value='';categories.value=[];
 interpretation.value='reported-observation';statement.value='';locator.value='';
 experimentalContext.value='';limitations.value='';notice.value='';
}
let molecularAbort:AbortController|null=null;
async function loadMolecularRecords():Promise<void>{
 molecularAbort?.abort();molecularAbort=new AbortController();
 const controller=molecularAbort;
 molecularRecords.value=[];
 if(!service){molecularState.value='unavailable';return;}
 molecularState.value='loading';
 try{
  const [first,second]=await Promise.all([
   service.list(props.firstId,controller.signal),service.list(props.secondId,controller.signal)
  ]);
  if(controller.signal.aborted||molecularAbort!==controller)return;
  molecularRecords.value=[...first,...second];molecularState.value='ready';
 }catch{
  if(!controller.signal.aborted&&molecularAbort===controller)molecularState.value='unavailable';
 }
}
function reset():void{
 molecularAbort?.abort();molecularAbort=null;
 molecularRecords.value=[];molecularState.value='closed';molecularBusy.value=false;
 reviewSelection.value=null;molecularFilter.value='all';reviewNotes.value={};
 reviewerAppraisals.value={};reviseOf.value=null;
 clearForm();savedDrafts.value=[];expanded.value=false;editor.value=false;
 showPublishedCases.value=false;publishedCaseId.value=PUBLISHED_CFTR_REFERENCE_CASES[0]!.id;
 inspectedVariantId.value=props.firstId;
}
function toggleExpanded():void{
 expanded.value=!expanded.value;
 if(expanded.value)void loadMolecularRecords();
 else {molecularAbort?.abort();molecularRecords.value=[];molecularState.value='closed';}
}
async function startRevision(item:MolecularReviewRecord):Promise<void>{
 if(!item.submittedByMe||!['approved','rejected'].includes(item.status))return;
 draftVariant.value=item.variantId;
 await nextTick();
 draftClaim.value=item.sourceClaimId;
 categories.value=[...item.categories];interpretation.value=item.interpretation;
 statement.value=item.statement;locator.value=item.exactLocator;
 experimentalContext.value=item.experimentalContext;limitations.value=item.limitations;
 reviseOf.value=item;editor.value=true;
 notice.value='Preparing an amended revision. Existing approved evidence remains active until two new independent approvals.';
}
async function persistDraft(draft:MechanismAnnotationDraft):Promise<void>{
 if(!service||molecularBusy.value)return;
 molecularBusy.value=true;notice.value='';
 try{
  if(reviseOf.value){
   if(reviseOf.value.variantId!==draft.variantId||reviseOf.value.sourceClaimId!==draft.claimId)
    throw new Error('Revision source mismatch');
   await service.revise(reviseOf.value,draft);
  }else await service.submit(draft);
  reviseOf.value=null;
  notice.value='Submitted to the independent molecular review queue. No mechanism is approved until two distinct scientific reviewers attest.';
  savedDrafts.value=savedDrafts.value.filter(item=>item!==draft);
  await loadMolecularRecords();
 }catch{
  notice.value='Server confirmation unavailable. No persisted mechanism approval is assumed; refresh the review queue before retrying.';
 }finally{molecularBusy.value=false;}
}
async function decide(item:MolecularReviewRecord,decision:'approve'|'reject'):Promise<void>{
 if(!service||molecularBusy.value||!item.canReview||reviewSelection.value!==item.id)return;
 if(!canAdjudicate(item,decision))return;
 molecularBusy.value=true;notice.value='';
 try{
  const note=scientificAppraisalReviewNote({
   record:item,decision,
   assessment:{...appraisalFor(item.id),rationale:(reviewNotes.value[item.id]??'').trim()},
   claims:item.variantId===props.firstId?props.firstClaims:props.secondClaims,
   references:item.variantId===props.firstId?props.firstReferences:props.secondReferences
  });
  const result=await service.review(item,decision,note);
  reviewSelection.value=null;reviewNotes.value={};reviewerAppraisals.value={};
  notice.value=result.status==='approved'?'Two independent mechanism reviews completed; the server approved this revision.':
   result.status==='rejected'?'Mechanism interpretation rejected with retained revision history.':
   'One independent approval recorded; the second scientific reviewer is still required.';
  await loadMolecularRecords();
 }catch{
  notice.value='Review was not confirmed. Refresh the research review queue before retrying.';
 }finally{molecularBusy.value=false;}
}
watch([()=>props.firstId,()=>props.secondId],reset,{immediate:true});
watch(draftVariant,()=>{draftClaim.value='';categories.value=[];notice.value='';});
onUnmounted(()=>molecularAbort?.abort());
function toggleCategory(value:MechanismCategory):void{
 categories.value=categories.value.includes(value)?
 categories.value.filter(c=>c!==value):categories.value.length<5?
 [...categories.value,value]:categories.value;
}
async function addDraft():Promise<void>{
 try{
  const draft=prepareMechanismAnnotationDraft({
   variantId:draftVariant.value,claimId:draftClaim.value,categories:categories.value,
   interpretation:interpretation.value,statement:statement.value.trim(),
   exactLocator:locator.value.trim(),experimentalContext:experimentalContext.value.trim(),
   limitations:limitations.value.trim()
  },draftVariant.value===props.firstId?props.firstClaims:props.secondClaims,
    availableSources.value);
  savedDrafts.value=[...savedDrafts.value,draft];
  clearForm();editor.value=false;
  notice.value='Added to this comparison only. Not saved to the clinical database or independently approved.';
 }catch{
  notice.value='The mechanism draft needs an approved linked source, selected mechanism, exact locator and complete interpretation/context/limitations.';
 }
}
async function copyDraft(draft:MechanismAnnotationDraft):Promise<void>{
 try{
  if(!navigator.clipboard?.writeText)throw new Error('Clipboard unavailable');
  await navigator.clipboard.writeText(portableMechanismDraft(draft));
  notice.value='Unreviewed, source-linked draft copied. No persistent record or review was created.';
 }catch{notice.value='Clipboard access failed. No record was saved.';}
}
function removeDraft(index:number):void{
 savedDrafts.value=savedDrafts.value.filter((_,i)=>i!==index);
 notice.value='Local draft removed from this comparison.';
}
</script>
<template>
 <section class="nfq-mechanism" data-testid="nfq-mechanism-gap-map">
  <header class="nfq-mechanism-head">
   <div><strong>Mechanism evidence &amp; research coverage</strong>
    <p>Source-linked annotation drafts · five-therapy evidence inventory</p></div>
   <button type="button" :aria-expanded="expanded" @click="toggleExpanded">
    {{expanded?'Hide gap map':'Examine evidence gaps'}}
   </button>
  </header>
  <div v-if="expanded">
   <p class="nfq-mechanism-note">{{map.interpretation}}</p>
   <section class="nfq-published-cases" data-testid="nfq-published-reference-benchmark">
    <header class="nfq-mechanism-head">
     <div><strong>Published CFTR reference cases</strong>
      <p>Primary publication anchors · independent expert validation not yet completed</p></div>
     <button type="button" :aria-expanded="showPublishedCases"
      @click="showPublishedCases=!showPublishedCases">
      {{showPublishedCases?'Close reference cases':'Inspect reference cases'}}
     </button>
    </header>
    <div v-if="showPublishedCases" class="nfq-published-inspection">
     <label>Published reference case
      <select v-model="publishedCaseId">
       <option v-for="entry in PUBLISHED_CFTR_REFERENCE_CASES"
        :key="entry.id" :value="entry.id">{{entry.variantLabel}} · {{entry.pmid}}</option>
      </select>
     </label>
     <label>Match to catalogue variant (manual identity verification required)
      <select v-model="inspectedVariantId">
       <option :value="firstId">Variant #{{firstId}}</option>
       <option :value="secondId">Variant #{{secondId}}</option>
      </select>
     </label>
     <p class="nfq-mechanism-note">{{inspectedCase.title}}</p>
     <a :href="inspectedCase.pubmedUrl" target="_blank" rel="noopener noreferrer">
      Original peer-reviewed paper · PMID {{inspectedCase.pmid}}</a>
     <p>{{inspectedCase.humanReviewQuestion}}</p>
     <p class="nfq-mechanism-note">Register readiness:
      {{inspectedInventory.stage.replaceAll('-',' ')}} ·
      {{inspectedInventory.linkedReferences.length}} matching references ·
      {{inspectedInventory.matchedScopeClaimIds.length}} independently reviewed scope-matching claims</p>
     <ul v-if="inspectedInventory.issues.length">
      <li v-for="issue in inspectedInventory.issues" :key="issue">{{issue}}</li>
     </ul>
     <details>
      <summary>Publication limitations · essential review context</summary>
      <ul><li v-for="constraint in inspectedCase.nonInference" :key="constraint">{{constraint}}</li></ul>
     </details>
     <p class="nfq-mechanism-note">Bibliography-linked is not scientifically validated.
      Clinical eligibility, mutation class and drug response cannot be inferred here.</p>
    </div>
   </section>
   <section class="nfq-molecular-persist" data-testid="nfq-molecular-review-records">
    <header class="nfq-mechanism-head">
     <div><strong>Independent molecular review register</strong>
      <p>Authenticated revisions · two independent scientific attestations</p></div>
     <button type="button" @click="loadMolecularRecords" :disabled="molecularBusy">Refresh reviews</button>
    </header>
    <p v-if="molecularState==='loading'" role="status" class="nfq-mechanism-note">
     Verifying molecular review records…</p>
    <p v-else-if="molecularState==='unavailable'" role="status" class="nfq-mechanism-note">
     The persistent review service cannot be verified. Drafting remains local; no saved or approved
     molecular record is implied. Database migration may not yet be deployed.</p>
    <p v-else-if="molecularState==='ready'&&!molecularRecords.length" class="nfq-mechanism-note">
     No persisted molecular interpretation revisions are recorded for these variants.</p>
    <div v-if="molecularState==='ready'" class="nfq-molecular-handoffs"
     data-testid="nfq-molecular-handoffs">
     <div v-for="entry in [{id:firstId,summary:firstHandoff},{id:secondId,summary:secondHandoff}]"
      :key="entry.id">
      <strong>Variant #{{entry.id}} · scientific review</strong>
      <span>{{entry.summary.approvedSourceClaims}} approved source claims</span>
      <span>{{entry.summary.sourceAwaitingFirst}} / {{entry.summary.sourceAwaitingSecond}} awaiting first / second source review</span>
      <span>{{entry.summary.molecularAwaitingFirst}} / {{entry.summary.molecularAwaitingSecond}} awaiting first / second molecular review</span>
      <span>{{entry.summary.approvedMolecularClaims}} approved molecular records</span>
      <span v-if="entry.summary.sourceLinkedEvidenceRequired">
       Approved source evidence required before molecular submission</span>
      <span v-if="entry.summary.blockedMolecularClaims">
       {{entry.summary.blockedMolecularClaims}} molecular approval(s) excluded: original claim no longer approved</span>
      <button type="button" :disabled="exportBusy" @click="exportVerifiedSources(entry.id)">
       Export verified research record</button>
     </div>
    </div>
    <div v-if="molecularState==='ready'&&molecularRecords.length" class="nfq-molecular-queue-controls"
     data-testid="nfq-molecular-queue-filters">
     <label>Independent molecular review queue
      <select v-model="molecularFilter" aria-label="Filter molecular review queue">
       <option value="all">All revisions</option>
       <option value="actionable">Ready for my independent review</option>
       <option value="pending">Awaiting reviewers</option>
       <option value="approved">Approved molecular interpretations</option>
       <option value="history">Rejected, withdrawn or superseded</option>
      </select>
     </label>
     <span>{{visibleMolecular.length}} matching molecular record{{visibleMolecular.length===1?'':'s'}}</span>
    </div>
    <p v-if="molecularState==='ready'&&molecularRecords.length&&!visibleMolecular.length"
     class="nfq-mechanism-note" role="status">No molecular records match this filter.</p>
    <article v-for="item in visibleMolecular" :key="item.id"
     class="nfq-molecular-record">
     <div class="nfq-mechanism-head">
      <strong>Variant #{{item.variantId}} · {{item.categories.join(' / ')}}</strong>
      <span>{{item.status}} · revision {{item.revision}} · {{item.reviewCount}}/2 approvals</span>
     </div>
     <p>{{item.statement}}</p>
     <p class="nfq-mechanism-note">{{item.interpretation}} · {{item.experimentalContext}}</p>
     <div class="nfq-provenance-path" data-testid="nfq-molecular-provenance">
      <strong>Source provenance</strong>
      <p>Variant #{{item.variantId}} · molecular revision {{item.revision}} ·
       source claim {{item.sourceClaimId}}</p>
      <p>Original source: {{provenance(item).originalTitle||'Unlinked in verified source inventory'}}
       <template v-if="provenance(item).referenceId">
        · reference #{{provenance(item).referenceId}}</template></p>
      <p v-if="provenance(item).studyFamilyId">
       Study {{provenance(item).studyFamilyId}} · source {{provenance(item).sourceLocator}}</p>
      <a v-if="provenance(item).originalUrl" :href="provenance(item).originalUrl!"
       target="_blank" rel="noopener noreferrer">Read original linked publication</a>
      <p>Underlying claim: {{provenance(item).sourceStatus}} · molecular review: {{item.status}}
       · {{provenance(item).mechanismApprovedAndLinked?'Both approval boundaries verified':
       'Not independently approved as a complete source-to-mechanism chain'}}</p>
      <ul v-if="provenance(item).limitations.length">
       <li v-for="limitation in provenance(item).limitations" :key="limitation">{{limitation}}</li>
      </ul>
      <p>Exact interpretation locator: {{item.exactLocator}}</p>
     </div>
     <p class="nfq-mechanism-note">Limitations: {{item.limitations}}</p>
     <details v-if="item.reviewAudit.length">
      <summary>Independent scientific rationales ({{item.reviewAudit.length}})</summary>
      <ul><li v-for="(review,i) in item.reviewAudit" :key="i">
       {{review.decision}} · {{review.at}} — {{review.note}}
      </li></ul>
     </details>
     <details v-if="item.events.length">
      <summary>Revision audit ({{item.events.length}})</summary>
      <ul><li v-for="(event,i) in item.events" :key="i">{{event.action}} · {{event.at}}</li></ul>
     </details>
     <button v-if="item.submittedByMe&&['approved','rejected'].includes(item.status)"
      type="button" @click="startRevision(item)">Propose corrected revision</button>
     <p v-if="item.status==='pending'&&!item.canReview" class="nfq-mechanism-note">
      {{item.submittedByMe?'Submitted by you · an independent reviewer must attest':
       'No independent review action is available to this signed-in account'}}</p>
     <div v-if="item.canReview">
      <button type="button" :aria-expanded="reviewSelection===item.id"
       @click="reviewSelection=reviewSelection===item.id?null:item.id">
       {{reviewSelection===item.id?'Close independent review':'Review source interpretation'}}
      </button>
      <div v-if="reviewSelection===item.id" class="nfq-molecular-review-form"
       data-testid="nfq-independent-scientific-appraisal">
       <p class="nfq-mechanism-note">Independent scientific appraisal · verify the original
        publication and exact genotype context. Your selections and rationale are retained
        in the authenticated review audit. These are not clinical eligibility judgments.</p>
       <label>Does the original source support this exact interpretation?
        <select :value="appraisalFor(item.id).sourceAlignment"
         @change="updateAppraisal(item.id,{sourceAlignment:($event.target as HTMLSelectElement).value as IndependentScientificAppraisal['sourceAlignment']})">
         <option value="unassessed">Not yet assessed</option>
         <option value="supported">Supported by cited passage</option>
         <option value="unsupported">Not supported by source</option>
         <option value="uncertain">Source support uncertain</option>
        </select>
       </label>
       <label>Assay and experimental model
        <select :value="appraisalFor(item.id).assayContext"
         @change="updateAppraisal(item.id,{assayContext:($event.target as HTMLSelectElement).value as IndependentScientificAppraisal['assayContext']})">
         <option value="unassessed">Not yet assessed</option>
         <option value="explicit">Explicitly described</option>
         <option value="insufficient">Insufficient methodological context</option>
        </select>
       </label>
       <label>Tested variant or genotype specificity
        <select :value="appraisalFor(item.id).genotypeScope"
         @change="updateAppraisal(item.id,{genotypeScope:($event.target as HTMLSelectElement).value as IndependentScientificAppraisal['genotypeScope']})">
         <option value="unassessed">Not yet assessed</option>
         <option value="explicit">Exact tested scope is explicit</option>
         <option value="ambiguous">Scope remains ambiguous</option>
        </select>
       </label>
       <label>Independent experimental replication
        <select :value="appraisalFor(item.id).replication"
         @change="updateAppraisal(item.id,{replication:($event.target as HTMLSelectElement).value as IndependentScientificAppraisal['replication']})">
         <option value="unassessed">Not yet assessed</option>
         <option value="independently-reported">Independent replication reported and checked</option>
         <option value="not-established">Not established by reviewed records</option>
        </select>
       </label>
       <label>Contradictory or competing findings
        <select :value="appraisalFor(item.id).contradictions"
         @change="updateAppraisal(item.id,{contradictions:($event.target as HTMLSelectElement).value as IndependentScientificAppraisal['contradictions']})">
         <option value="unassessed">Not yet assessed</option>
         <option value="discussed">Discussed with source context</option>
         <option value="unresolved">Unresolved contradiction</option>
         <option value="not-reported">No contradiction identified in reviewed source register</option>
        </select>
       </label>
       <label>Scientific limitations
        <select :value="appraisalFor(item.id).limitations"
         @change="updateAppraisal(item.id,{limitations:($event.target as HTMLSelectElement).value as IndependentScientificAppraisal['limitations']})">
         <option value="unassessed">Not yet assessed</option>
         <option value="explicit">Explicitly reviewed</option>
         <option value="insufficient">Insufficiently addressed</option>
        </select>
       </label>
       <label>Independent reviewer rationale · 20–400 characters
        <textarea :value="reviewNotes[item.id]??''" rows="3" maxlength="400"
         @input="reviewNotes={...reviewNotes,[item.id]:($event.target as HTMLTextAreaElement).value}" />
       </label>
       <p v-if="!scientificAppraisalReadiness({...appraisalFor(item.id),rationale:(reviewNotes[item.id]??'').trim()}).approvalEligible"
        class="nfq-mechanism-note">Approval blocked until source support, exact scope, assay and
        limitations are verified, and any contradictions are resolved.
        Rejection can still be recorded once all criteria are assessed.</p>
       <button type="button" :disabled="molecularBusy||!canAdjudicate(item,'approve')"
        @click="decide(item,'approve')">Record independent scientific approval</button>
       <button type="button" :disabled="molecularBusy||!canAdjudicate(item,'reject')"
        @click="decide(item,'reject')">Reject with structured rationale</button>
      </div>
     </div>
    </article>
   </section>
   <div class="nfq-mechanism-matrix" role="table" aria-label="Source coverage by variant and therapy">
    <div class="nfq-mechanism-matrix-head" role="row">
     <span role="columnheader">Therapy</span>
     <span role="columnheader">#{{firstId}}</span>
     <span role="columnheader">#{{secondId}}</span>
    </div>
    <div v-for="therapyRow in THERAPIES" :key="therapyRow.id"
     class="nfq-mechanism-matrix-row" role="row">
     <strong role="rowheader">{{therapyRow.label}}</strong>
     <div v-for="variantId in [firstId,secondId]" :key="variantId" role="cell">
      <template v-for="cell in map.cells.filter(c=>c.variantId===variantId&&c.therapy===therapyRow.id)" :key="cell.variantId">
       <span>{{cell.uniqueStudyFamilies}} reviewed stud{{cell.uniqueStudyFamilies===1?'y':'ies'}}</span>
       <span>{{cell.mechanismProposalCount}} local draft{{cell.mechanismProposalCount===1?'':'s'}}</span>
       <span v-if="molecularState==='ready'">{{cell.approvedMolecularAnnotations}} independently approved molecular revision{{cell.approvedMolecularAnnotations===1?'':'s'}}</span>
       <details class="nfq-evidence-dimensions" data-testid="nfq-orthogonal-evidence-dimensions">
        <summary>Evidence dimensions · research only</summary>
        <dl>
         <dt>Reviewed source coverage</dt>
         <dd>{{cell.evidenceDimensions.sourceCoverage==='reviewed-source-present'?
          'Reviewed sources recorded':'No reviewed source in register'}}</dd>
         <dt>Experimental extraction</dt>
         <dd>{{cell.evidenceDimensions.experimentalExtraction==='endpoint-and-model-reported'?
          'Endpoint and model/context extracted':
          cell.evidenceDimensions.experimentalExtraction==='endpoint-without-model'?
          'Endpoint extracted; model/context incomplete':'Experimental endpoint not extracted'}}</dd>
         <dt>Reviewed molecular interpretations</dt>
         <dd v-if="molecularState==='ready'">
          {{cell.evidenceDimensions.reviewedInterpretations.sourceReportedObservations}} source-reported observations ·
          {{cell.evidenceDimensions.reviewedInterpretations.mechanisticHypotheses}} hypotheses ·
          {{cell.evidenceDimensions.reviewedInterpretations.uncertainOrContradictory}} uncertain/contradictory
         </dd>
         <dd v-else>Independent molecular register unavailable or not loaded</dd>
         <dt>Molecular causal confidence</dt>
         <dd>Not assessed by this register — no causal proof inferred</dd>
        </dl>
       </details>
       <details class="nfq-evidence-dimensions" data-testid="nfq-experimental-appraisal">
        <summary>Experimental appraisal · extracted records</summary>
        <dl>
         <dt>Source references / study clusters</dt>
         <dd>{{cell.experimentalAppraisal.distinctSourceReferences}} / {{cell.experimentalAppraisal.studyClusters}}</dd>
         <dt>Study populations / models</dt>
         <dd>{{cell.experimentalAppraisal.populationModels.join(', ')||'Not recorded'}}</dd>
         <dt>Measured endpoints</dt>
         <dd>{{cell.experimentalAppraisal.numericEndpoints}} numeric ·
          {{cell.experimentalAppraisal.qualitativeEndpoints}} qualitative ·
          {{cell.experimentalAppraisal.unextractedEndpoints}} unextracted</dd>
         <dt>Comparators recorded</dt>
         <dd>{{cell.experimentalAppraisal.comparatorSpecified}} claims</dd>
         <dt>Source observation method</dt>
         <dd>{{cell.experimentalAppraisal.studyMethods.clinical}} clinical ·
          {{cell.experimentalAppraisal.studyMethods.inVitro}} laboratory ·
          {{cell.experimentalAppraisal.studyMethods.curatedLiterature}} literature</dd>
         <dt>Variant / genotype scope</dt>
         <dd>{{cell.experimentalAppraisal.variantScopes.singleVariant}} single variant ·
          {{cell.experimentalAppraisal.variantScopes.genotypeSpecific}} genotype-specific</dd>
         <dt>Direct mechanistic evidence</dt><dd>Requires source-specific appraisal</dd>
         <dt>Source-reported directions</dt>
         <dd>{{cell.experimentalAppraisal.reportedPositiveClusters}} response ·
          {{cell.experimentalAppraisal.reportedNegativeClusters}} nonresponse ·
          {{cell.experimentalAppraisal.mixedOrInconclusiveClusters}} mixed/inconclusive</dd>
         <dt>Replication</dt><dd>Not established by report counts</dd>
         <dt>Mechanistic causality</dt><dd>Not assessed</dd>
        </dl>
        <p v-if="cell.experimentalAppraisal.directionallyDiscordant" class="nfq-mechanism-note">
         Opposing reported study directions; independent reconciliation required.</p>
        <ul v-if="cell.experimentalAppraisal.limitations.length">
         <li v-for="limitation in cell.experimentalAppraisal.limitations" :key="limitation">{{limitation}}</li>
        </ul>
       </details>
       <details class="nfq-evidence-dimensions" data-testid="nfq-cross-study-synthesis">
        <summary>Cross-study synthesis · {{cell.crossStudySynthesis.studies.length}} study clusters · {{cell.crossStudySynthesis.issues.length}} review questions</summary>
        <p class="nfq-mechanism-note">Research source register only · no pooled effect,
         proven replication or automatic treatment conclusion.</p>
        <div v-for="study in cell.crossStudySynthesis.studies" :key="study.key" class="nfq-study-synthesis-row">
         <strong>{{study.sourceReferenceIds.length}} source reference{{study.sourceReferenceIds.length===1?'':'s'}} · {{study.claimIds.length}} reviewed observation{{study.claimIds.length===1?'':'s'}}</strong>
         <p class="nfq-mechanism-note">{{study.findings.join(' / ')}} ·
          {{study.populationModels.join(', ')}} · {{study.scopeKeys.join(', ')}}</p>
         <p class="nfq-mechanism-note">Study cluster {{study.key}} ·
          source claims {{study.claimIds.map(id=>id.slice(0,8)).join(', ')}}</p>
        </div>
        <div v-for="(issue,index) in cell.crossStudySynthesis.issues"
         :key="issue.kind+':'+index" class="nfq-study-synthesis-row">
         <strong>{{issue.kind.replaceAll('-',' ')}}</strong>
         <p>{{issue.question}}</p>
         <p class="nfq-mechanism-note">Original reference IDs:
          {{issue.referenceIds.join(', ')}} · reviewed claims:
          {{issue.claimIds.map(id=>id.slice(0,8)).join(', ')}}</p>
         <p class="nfq-mechanism-note">Independent scientific reconciliation required.</p>
        </div>
       </details>
       <details>
        <summary>{{cell.gaps.length}} register gap{{cell.gaps.length===1?'':'s'}}</summary>
        <ul><li v-for="gap in cell.gaps" :key="gap">{{gapLabel(gap)}}</li></ul>
       </details>
      </template>
     </div>
    </div>
   </div>
   <p class="nfq-mechanism-note">A gap represents only this verified source register.
    Absence of annotations is not evidence of absence of the underlying mechanism.
    <template v-if="molecularState!=='ready'"> Persistent molecular approval coverage is currently unverified.</template></p>
   <div class="nfq-mechanism-coverage">
    <strong>Mechanism categories · unreviewed draft coverage</strong>
    <div v-for="category in map.mechanismCoverage" :key="category.category"
     class="nfq-mechanism-category">
     <span>{{category.label}}</span>
     <span>{{category.firstDraftCount}} / {{category.secondDraftCount}} drafts
      <template v-if="molecularState==='ready'"> · {{category.verifiedMechanismCount}} approved molecular records</template></span>
    </div>
   </div>
   <header class="nfq-mechanism-head nfq-mechanism-editor-head">
    <div><strong>Record an explicit source observation</strong>
     <p>Research-only local draft. Persistent submission requires an approved source claim; two further independent molecular reviews are required.</p></div>
    <button type="button" :aria-expanded="editor" @click="editor=!editor">
     {{editor?'Close draft':'Prepare mechanism draft'}}
    </button>
   </header>
   <form v-if="editor" class="nfq-mechanism-form" @submit.prevent="addDraft"
    data-testid="nfq-mechanism-annotation-form">
    <label>Variant
     <select v-model="draftVariant">
      <option :value="firstId">Variant #{{firstId}}</option>
      <option :value="secondId">Variant #{{secondId}}</option>
     </select>
    </label>
    <label>Approved source claim
     <select v-model="draftClaim" required>
      <option value="" disabled>Choose an independently reviewed source claim</option>
      <option v-for="entry in choices" :key="entry.id" :value="entry.id">
       {{therapy(entry.therapy)}} · study {{entry.studyFamilyId}} · claim {{entry.id.slice(0,8)}}
      </option>
     </select>
    </label>
    <p v-if="selectedSource" class="nfq-mechanism-note">Source:
     <a :href="selectedSource.url" target="_blank" rel="noopener noreferrer">{{selectedSource.title}}</a></p>
    <fieldset>
     <legend>Mechanism(s) explicitly discussed by the original source · max 5</legend>
     <label v-for="category in MECHANISM_CATEGORIES" :key="category.id" class="nfq-mechanism-check">
      <input type="checkbox" :checked="categories.includes(category.id)"
       :disabled="!categories.includes(category.id)&&categories.length>=5"
       @change="toggleCategory(category.id)" /> {{category.label}}
     </label>
    </fieldset>
    <label>What does the publication actually establish?
     <select v-model="interpretation">
      <option value="reported-observation">Source-reported observation (not independently mechanism-adjudicated)</option>
      <option value="mechanistic-hypothesis">Author hypothesis · not demonstrated</option>
      <option value="contradictory-or-uncertain">Contradictory or uncertain interpretation</option>
     </select>
    </label>
    <label>Exact source-based statement
     <textarea v-model="statement" rows="3" maxlength="850"
      placeholder="Summarize precisely without claiming more than the original study reports" required/>
    </label>
    <label>Original page, figure or assay locator
     <input v-model="locator" maxlength="240" placeholder="Figure 2B · assay description" required/>
    </label>
    <label>Experimental model / genotype context
     <textarea v-model="experimentalContext" rows="2" maxlength="350"
      placeholder="Source-reported model and tested genotype; specify limitations of scope" required/>
    </label>
    <label>Limitations, uncertainty or conflicting observations
     <textarea v-model="limitations" rows="2" maxlength="500"
      placeholder="What remains untested or cannot be concluded?" required/>
    </label>
    <button type="submit">Add local research draft</button>
    <p v-if="reviseOf" class="nfq-mechanism-note">
     Revising stored record {{reviseOf.id}}. Add a local draft, then submit that draft
     as a new independent-review revision using the control below.</p>
   </form>
   <p v-if="notice" role="status" class="nfq-mechanism-note">{{notice}}</p>
   <div v-if="savedDrafts.length" class="nfq-mechanism-drafts">
    <article v-for="(draft,index) in savedDrafts" :key="draft.claimId+':'+index">
     <div class="nfq-mechanism-head">
      <strong>Variant #{{draft.variantId}} · {{draft.categories.join(' / ')}}</strong>
      <span>Unreviewed research draft</span>
     </div>
     <p>{{draft.statement}}</p>
     <p class="nfq-mechanism-note">{{draft.experimentalContext}} · {{draft.exactLocator}}</p>
     <p class="nfq-mechanism-note">Limitations: {{draft.limitations}}</p>
     <a :href="draft.sourceUrl" target="_blank" rel="noopener noreferrer">
      Original source · claim {{draft.claimId.slice(0,8)}}</a>
     <div class="nfq-mechanism-actions">
      <button type="button" @click="copyDraft(draft)">Copy source-linked draft</button>
      <button type="button" :disabled="molecularBusy||molecularState!=='ready'"
       @click="persistDraft(draft)">
       {{reviseOf?'Submit revised interpretation':'Submit for independent review'}}
      </button>
      <button type="button" @click="removeDraft(index)">Discard local draft</button>
     </div>
    </article>
   </div>
  </div>
 </section>
</template>
<style scoped>
.nfq-mechanism{margin:12px 0;padding:12px 0;border-top:1px solid var(--border,var(--nfq-line));font-size:11px}
.nfq-mechanism-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.nfq-mechanism-head strong{font-size:12px;font-weight:650}
.nfq-mechanism-head p,.nfq-mechanism-note{font-size:11px;line-height:1.55;color:var(--text-muted,var(--nfq-ink-3));margin:5px 0}
.nfq-mechanism button{background:transparent;color:inherit;border:1px solid var(--border,var(--nfq-line-strong));padding:5px 9px;border-radius:5px;font:inherit;font-size:11px;cursor:pointer}
.nfq-mechanism button:focus-visible,.nfq-mechanism a:focus-visible,.nfq-mechanism input:focus-visible,.nfq-mechanism select:focus-visible,.nfq-mechanism textarea:focus-visible{outline:2px solid var(--nfq-accent-text);outline-offset:2px}
.nfq-mechanism-matrix{margin:12px 0;overflow-wrap:anywhere}
.nfq-mechanism-matrix-head,.nfq-mechanism-matrix-row{display:grid;grid-template-columns:minmax(105px,.85fr) minmax(0,1fr) minmax(0,1fr);gap:8px;border-bottom:1px solid var(--border,var(--nfq-line));padding:8px 0}
.nfq-mechanism-matrix-head{color:var(--text-muted,var(--nfq-ink-3));font-size:10px}
.nfq-mechanism-matrix-row strong{font-size:11px}
.nfq-mechanism-matrix-row span{display:block;margin:2px 0}
.nfq-mechanism details{font-size:10px;margin-top:4px}
.nfq-mechanism summary{cursor:pointer}
.nfq-mechanism li{margin:5px 0}
.nfq-study-synthesis-row{padding:7px 0;border-top:1px solid var(--border,var(--nfq-line));overflow-wrap:anywhere}
.nfq-study-synthesis-row p{margin:4px 0}
.nfq-evidence-dimensions dl{display:grid;grid-template-columns:minmax(85px,1fr) minmax(0,1.4fr);gap:5px 8px;margin:7px 0;font-size:10px;line-height:1.45}
.nfq-evidence-dimensions dt{color:var(--text-muted,var(--nfq-ink-3))}
.nfq-evidence-dimensions dd{margin:0;overflow-wrap:anywhere}
.nfq-mechanism-coverage{padding:8px 0}
.nfq-mechanism-coverage>strong{display:block;margin-bottom:8px}
.nfq-mechanism-category{display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px solid var(--border,var(--nfq-line))}
.nfq-mechanism-category span:last-child{color:var(--text-muted,var(--nfq-ink-3))}
.nfq-mechanism-editor-head{margin-top:12px}
.nfq-mechanism-form{display:grid;gap:10px;max-width:690px;padding:12px 0}
.nfq-mechanism-form label{display:grid;gap:5px;font-size:11px}
.nfq-mechanism-form select,.nfq-mechanism-form textarea,.nfq-mechanism-form input:not([type=checkbox]){width:100%;min-width:0;box-sizing:border-box;background:transparent;color:inherit;border:1px solid var(--border,var(--nfq-line-strong));border-radius:4px;font:inherit;font-size:11px;padding:7px 9px}
.nfq-mechanism-form fieldset{border:1px solid var(--border,var(--nfq-line));padding:9px}
.nfq-mechanism-form legend{font-size:11px}
.nfq-mechanism-form .nfq-mechanism-check{display:flex;align-items:center;gap:7px;padding:3px 0}
.nfq-mechanism-form button{justify-self:start}
.nfq-published-cases{margin:12px 0;padding:10px 0;border-top:1px solid var(--border,var(--nfq-line))}
.nfq-published-inspection{display:grid;gap:7px;max-width:720px;padding:8px 0}
.nfq-published-inspection label{display:grid;gap:4px;font-size:11px}
.nfq-published-inspection select{font:inherit;font-size:11px;max-width:100%;padding:6px;background:transparent;color:inherit;border:1px solid var(--border,var(--nfq-line-strong))}
.nfq-published-inspection p{margin:4px 0;line-height:1.5}
.nfq-molecular-persist{margin:15px 0;padding:12px 0;border-top:1px solid var(--border,var(--nfq-line))}
.nfq-molecular-queue-controls{display:flex;gap:9px 16px;align-items:end;flex-wrap:wrap;margin:10px 0}
.nfq-molecular-queue-controls label{display:grid;gap:4px;font-size:11px}
.nfq-molecular-queue-controls select{font:inherit;font-size:11px;max-width:280px;min-width:0;padding:6px;border:1px solid var(--border,var(--nfq-line-strong));background:transparent;color:inherit}
.nfq-molecular-queue-controls span{font-size:11px;color:var(--text-muted,var(--nfq-ink-3))}
.nfq-provenance-path{padding:8px 0;margin:9px 0;border-top:1px solid var(--border,var(--nfq-line))}
.nfq-provenance-path strong,.nfq-provenance-path p,.nfq-provenance-path a,.nfq-provenance-path li{font-size:11px;line-height:1.5}
.nfq-provenance-path p{margin:5px 0;color:var(--text-muted,var(--nfq-ink-3))}
.nfq-provenance-path a{color:var(--link,var(--nfq-accent-text))}
.nfq-provenance-path ul{padding-left:18px}
.nfq-molecular-handoffs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 22px;padding:10px 0;margin:7px 0}
.nfq-molecular-handoffs>div{display:grid;justify-items:start;gap:4px}
.nfq-molecular-handoffs span{color:var(--text-muted,var(--nfq-ink-3));font-size:11px}
.nfq-molecular-handoffs button{margin-top:4px}
@media(max-width:520px){.nfq-molecular-handoffs{grid-template-columns:1fr}}
.nfq-molecular-record{padding:11px 0;border-top:1px solid var(--border,var(--nfq-line))}
.nfq-molecular-record p{line-height:1.5}
.nfq-molecular-review-form{display:grid;gap:7px;max-width:640px;margin:8px 0}
.nfq-molecular-review-form label{display:grid;gap:5px}
.nfq-molecular-review-form select{font:inherit;padding:7px;min-width:0;max-width:100%;background:transparent;color:inherit;border:1px solid var(--border,var(--nfq-line-strong))}
.nfq-molecular-review-form textarea{font:inherit;padding:8px;min-width:0;max-width:100%;background:transparent;color:inherit;border:1px solid var(--border,var(--nfq-line-strong))}
.nfq-mechanism-drafts article{padding:12px 0;border-top:1px solid var(--border,var(--nfq-line))}
.nfq-mechanism-drafts p{line-height:1.55}
.nfq-mechanism-actions{display:flex;gap:7px;margin-top:8px}
.nfq-mechanism a{color:var(--link,var(--nfq-accent-text));text-underline-offset:3px}
@media(max-width:460px){.nfq-mechanism-matrix-head,.nfq-mechanism-matrix-row{grid-template-columns:75px minmax(0,1fr) minmax(0,1fr);gap:6px}}
</style>

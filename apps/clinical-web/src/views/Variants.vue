<script setup lang="ts">
import {confidenceLabel,dataStatusLabel,sourceSummaryLabel} from '../domain/recordLabels';
import OfficialSourceSearch from '../components/OfficialSourceSearch.vue';
import FollowVariant from '../components/FollowVariant.vue';
import {notationOnly,track} from '../services/usage';
import {configuredResolver,matchReason,type Resolution} from '../services/variantResolve';
import {previewExport} from '../documents/preview';
import { computed, nextTick, ref, watch, onUnmounted, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import VariantFilterPanel from '../components/VariantFilterPanel.vue';
import BatchVariantLookup from '../components/BatchVariantLookup.vue';
import ResearchSessionPanel from '../components/ResearchSessionPanel.vue';
import SavedRecordSnapshotExport from '../components/SavedRecordSnapshotExport.vue';
import VariantGeographyShortcut from '../components/VariantGeographyShortcut.vue';
import {researchVisitSession} from '../domain/researchVisitSession';
import {configuredSearchLogger} from '../services/searchLog';
import {cftr2LinkedReferences} from '../domain/externalReferenceTypes';
import {referenceMetadata,dossierReferencePreview} from '../domain/referencePresentation';
import {safeResearchReturnPath,variantJourneyPath,variantWorklistJourneyPath} from '../domain/researchJourney';
import {authController,authSessionProvider} from '../services/authSession';
import {researcherRole} from '../services/researchRole';
import {explainMultiTermMatch,rankVisibleSearchPage} from '../domain/searchPresentation';
import {assessScientificDiscovery,parseDiscoveryTerms} from '../domain/compoundDiscovery';
import {historicalDiscoveryHint} from '../domain/legacyDiscoveryHints';
import {emptySearchReason} from '../domain/searchFeedback';
import {confirmedDossierRecord} from '../domain/confirmedDossier';

import {createLiveEvidenceSource,type LiveEvidenceReference} from '../services/liveEvidence';
import {createLegacyEtiSource,type LegacyEtiRecord} from '../services/legacyEtiResponse';
import TherapyWorkspace from '../components/TherapyWorkspace.vue';
import ResearchEvidenceIntelligence from '../components/ResearchEvidenceIntelligence.vue';
import VariantCuration from '../components/VariantCuration.vue';
import {createScientificDossierSource,type ScientificDossier} from '../services/scientificDossier';
import {clinVarVariationUrl} from '../domain/externalAuthority';
import {retrieveClinVarSummary,type ClinVarAuthoritySummary} from '../services/liveClinVar';
import {compareRecordedEvidence} from '../domain/evidenceComparison';
import {createVariantResearchBrief,createVariantResearchBriefMarkdown} from '../services/researchBrief';
import ContextHelp from '../components/ContextHelp.vue';
import {readSavedVariantIds,toggleSavedVariant} from '../domain/savedVariants';
import {portableSavedVariantsCsv,portableVariantLink} from '../domain/portableVariantReference';
import {scientificFieldInventory} from '../domain/scientificFieldInventory';
import {createLiveResearchHistorySource,type ResearchHistory} from '../services/liveResearchHistory';
import {recordedResearchChronology} from '../domain/recordedResearchChronology';
import {compareRecordedClassSnapshots} from '../domain/recordedClassSnapshotComparison';
import {recordedConflictFocus} from '../domain/recordedConflictFocus';
import VariantVerdict from '../components/VariantVerdict.vue';
import VariantSourceCheck from '../components/VariantSourceCheck.vue';
import LiteratureWatch from '../components/LiteratureWatch.vue';
import VariantAsOf from '../components/VariantAsOf.vue';
import VariantStart from '../components/VariantStart.vue';
import {prepareConflictReviewPacket} from '../domain/conflictReviewPacket';
import { createReadOnlyRepository, readConfigFromEnvironment, variantDisplayName, formatReadStatus, type RealVariant, type RealVariantSource } from '../services/liveVariants';
const route=useRoute(),router=useRouter();
const sourceWorkspace=computed(()=>safeResearchReturnPath(route.query.from,'workspace'));
const dossierReturn=computed(()=>variantJourneyPath(String(route.params.id||''),Object.fromEntries(Object.entries(route.query).filter(([key])=>key!=='from'))));
const worklistReturn=computed(()=>variantWorklistJourneyPath(Object.fromEntries(Object.entries(route.query).filter(([key])=>key!=='from')))||'/variants');
const contextReturnLabel=computed(()=>sourceWorkspace.value?.startsWith('/evidence')?'Return to evidence search':sourceWorkspace.value?.startsWith('/genotype')?'Return to variant comparison':sourceWorkspace.value?.startsWith('/intelligence')?'Return to research coverage':'Back to variant results');
const config=readConfigFromEnvironment();
let source:RealVariantSource|null=null;
const liveMode = Boolean(config);
const curatedAccess=computed(()=>Boolean(config)&&import.meta.env.VITE_NFQ_VARIANT_CURATION_ENABLED!=='false'&&
 authController?.state.phase==='signed-in'&&researcherRole.phase==='verified'&&
 ['contributor','reviewer','administrator'].includes(researcherRole.role??''));
const researchMember=computed(()=>Boolean(config)&&authController?.state.phase==='signed-in'&&researcherRole.phase==='verified'&&Boolean(researcherRole.role));
const variantAccessLabel=computed(()=>{
 if(!liveMode)return 'Data connection required';
 if(curatedAccess.value)return 'Research curation · Independent review';
 if(authController?.state.phase==='signed-in'){
  if(researcherRole.phase==='checking')return 'Checking research membership';
  return 'Research curation · Access not verified';
 }
 return 'Public access · Read only';
});
const evidenceSource=config?createLiveEvidenceSource(config):null;
const dossierSource=config?createScientificDossierSource(config):null;
const dossier=ref<ScientificDossier|null>(null);
const legacyEtiSource=config?createLegacyEtiSource(config,fetch,authSessionProvider):null;
const legacyEti=ref<LegacyEtiRecord|null>(null);
const legacyEtiError=ref('');
const legacyEtiLoading=ref(false);
let legacyEtiAbort:AbortController|null=null;
const fieldInventory=computed(()=>dossier.value?scientificFieldInventory(dossier.value):null);
const dossierError=ref('');
let dossierAbort:AbortController|null=null;
const clinVarSummary=ref<ClinVarAuthoritySummary|null>(null);
const evidenceComparison=computed(()=>dossier.value&&clinVarSummary.value&&evidenceReady.value&&!evidenceError.value?compareRecordedEvidence(dossier.value,clinVarSummary.value,linkedEvidence.value):null);
const clinVarLoading=ref(false);
const clinVarError=ref('');
let clinVarAbort:AbortController|null=null;

async function checkClinVar():Promise<void>{
 const recordId=selected.value?.id,authorityId=dossier.value?.clinvarId;
 if(!recordId||!authorityId||clinVarLoading.value||!clinVarVariationUrl(authorityId))return;
 clinVarAbort?.abort();
 const controller=new AbortController();clinVarAbort=controller;
 clinVarSummary.value=null;clinVarError.value='';clinVarLoading.value=true;
 try{
  const summary=await retrieveClinVarSummary(authorityId,fetch,controller.signal);
  if(!controller.signal.aborted&&selected.value?.id===recordId&&dossier.value?.clinvarId===authorityId)
   clinVarSummary.value=summary;
 }catch{
  if(!controller.signal.aborted&&selected.value?.id===recordId)
   clinVarError.value='Current ClinVar summary could not be verified. The recorded dossier remains unchanged.';
 }finally{if(!controller.signal.aborted)clinVarLoading.value=false;}
}

const linkedEvidence=ref<readonly LiveEvidenceReference[]>([]);
const evidenceReady=ref(false);
const previewEvidence=computed(()=>dossierReferencePreview(linkedEvidence.value));
const cftr2References=computed(()=>cftr2LinkedReferences(linkedEvidence.value));
const evidenceError=ref('');
let evidenceAbort:AbortController|null=null;


let configError='';
try { if(config) source=createReadOnlyRepository(config,fetch,authSessionProvider); } catch(e){configError=formatReadStatus(e);}
const rows=ref<readonly RealVariant[]>([]);
const batchOpen=ref(false);
const sessionPanelOpen=ref(false);
function revealParityPanel(selector:string):void{
 void nextTick(()=>{
  const el=document.querySelector<HTMLElement>(selector);
  if(!el)return;
  el.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  if(selector==='.nfq-batch')document.getElementById('nfq-batch-input')?.focus({preventScroll:true});
 });
}
function toggleBatch():void{
 batchOpen.value=!batchOpen.value;
 if(batchOpen.value){sessionPanelOpen.value=false;revealParityPanel('.nfq-batch');}
}
function toggleSessionPanel():void{
 sessionPanelOpen.value=!sessionPanelOpen.value;
 if(sessionPanelOpen.value){batchOpen.value=false;revealParityPanel('.nfq-visit-session');}
}

const selected=ref<RealVariant|null>(null);
const detailNotice=ref('');
const savedOpen=ref(false);
const savedNotice=ref('');
// Save/remove confirmations are transient: announced, then cleared so they never sit under an
// unrelated panel ("removed" next to an empty saved list). Failures stay until the next action.
let savedNoticeTimer:ReturnType<typeof setTimeout>|undefined;
function flashSavedNotice(text:string):void{
 savedNotice.value=text;clearTimeout(savedNoticeTimer);
 savedNoticeTimer=setTimeout(()=>{if(savedNotice.value===text)savedNotice.value='';},4000);
}
const shareNotice=ref('');
function bookmarkStorage():Storage|null{try{return typeof window==='undefined'?null:window.localStorage;}catch{return null;}}
const savedIds=ref<readonly string[]>(readSavedVariantIds(bookmarkStorage()));
const selectedIsSaved=computed(()=>Boolean(selected.value&&savedIds.value.includes(selected.value.id)));
function savedVariantLabel(id:string):string{
 const record=selected.value?.id===id?selected.value:rows.value.find(v=>v.id===id);
 return record?variantDisplayName(record):'Recorded variant #'+id;
}
function changeSavedVariant(id:string):void{
 const outcome=toggleSavedVariant(bookmarkStorage(),id);
 if(!outcome){savedNotice.value='This browser could not update the saved worklist. No change was recorded.';return;}
 savedIds.value=outcome.ids;
 flashSavedNotice(outcome.saved?'Variant saved on this browser.':'Variant removed from saved worklist.');
}
async function copyVariantLink():Promise<void>{
 const id=selected.value?.id;
 if(!id||selectedFromSearch.value)return;
 const link=portableVariantLink(id,window.location.href);
 if(!link||!navigator.clipboard?.writeText){
  shareNotice.value='A shareable record link is unavailable in this browser.';
  return;
 }
 try{
  await navigator.clipboard.writeText(link);
  if(selected.value?.id===id)shareNotice.value='Direct record link copied. The recipient must verify current evidence.';
 }catch{
  if(selected.value?.id===id)shareNotice.value='The record link could not be copied. Browser clipboard access may be restricted.';
 }
}
function downloadSavedWorklist():void{
 if(!savedIds.value.length)return;
 const csv=portableSavedVariantsCsv(savedIds.value,window.location.href);
 if(!csv){savedNotice.value='Portable record links could not be created. No export was produced.';return;}
 previewExport({content:csv,filename:'neumuacFQ-saved-variant-links.csv',format:'csv',kind:'Saved variant links'});
 savedNotice.value='Saved record links exported. Open each record for current scientific information.';
}

const selectedFromSearch=ref(false);
watch(selected,()=>{
 shareNotice.value='';
 clinVarAbort?.abort();
 clinVarSummary.value=null;clinVarError.value='';clinVarLoading.value=false;
});
const researchHistory=ref<ResearchHistory|null>(null);
const researchChronology=computed(()=>researchHistory.value&&selected.value?recordedResearchChronology(researchHistory.value,selected.value.id):null);
const classSnapshotReview=computed(()=>researchHistory.value?compareRecordedClassSnapshots(researchHistory.value):null);
const conflictFocus=computed(()=>researchHistory.value&&selected.value?recordedConflictFocus(researchHistory.value,selected.value.id):null);
const unresolvedOpen=ref(false);
const reviewPacketNotice=ref('');
const historyError=ref('');
const historyLoading=ref(false);
const historyOpen=ref(false);
let historyAbort:AbortController|null=null;
const historySource=config?createLiveResearchHistorySource(config):null;
watch(selected,()=>{historyAbort?.abort();researchHistory.value=null;historyError.value='';historyLoading.value=false;historyOpen.value=false;unresolvedOpen.value=false;reviewPacketNotice.value='';});
async function toggleResearchHistory():Promise<void>{
 historyOpen.value=!historyOpen.value;
 if(!historyOpen.value||researchHistory.value||historyLoading.value||!selected.value)return;
 if(!historySource){historyError.value='The historical register is not configured.';return;}
 const id=selected.value.id;const controller=new AbortController();historyAbort=controller;
 historyLoading.value=true;historyError.value='';
 try{
  const records=await historySource.get(id,controller.signal);
  if(!controller.signal.aborted&&selected.value?.id===id)researchHistory.value=records;
 }catch{
  if(!controller.signal.aborted&&selected.value?.id===id)historyError.value='Historical records could not be retrieved. No incomplete timeline is shown.';
 }finally{if(!controller.signal.aborted)historyLoading.value=false;}
}
function downloadConflictReviewPacket():void{
 if(!selected.value||!researchHistory.value||!evidenceReady.value||evidenceError.value){
  reviewPacketNotice.value='The complete source and conflict records must load before preparing a review packet.';
  return;
 }
 const packet=prepareConflictReviewPacket(selected.value.id,researchHistory.value,linkedEvidence.value,true);
 if(!packet){reviewPacketNotice.value='A consistent unresolved research packet could not be prepared.';return;}
 previewExport({content:packet,filename:'neumuacFQ-conflict-review-'+selected.value.id+'.md',format:'md',kind:'Conflict review packet',subtitle:selected.value.legacyName});
 reviewPacketNotice.value='Review packet opened. No records were changed.';
}

const briefBusy=ref(false);
const briefStatus=ref('');
let briefAbort:AbortController|null=null;
watch(selected,()=>{briefAbort?.abort();briefBusy.value=false;briefStatus.value='';});
async function exportResearchBrief(mode:'copy'|'preview'):Promise<void>{
 if(!selected.value||!config||briefBusy.value)return;
 const id=selected.value.id,controller=new AbortController();
 briefAbort?.abort();briefAbort=controller;
 briefBusy.value=true;briefStatus.value='';
 try{
  const contents=mode==='copy'
   ?await createVariantResearchBrief(config,id,fetch,controller.signal)
   :await createVariantResearchBriefMarkdown(config,id,fetch,controller.signal);
  if(controller.signal.aborted||selected.value?.id!==id)return;
  if(mode==='copy'){
   await navigator.clipboard.writeText(contents);
   if(!controller.signal.aborted&&selected.value?.id===id)briefStatus.value='Research brief copied with current recorded fields and references.';
  }else{
   previewExport({content:contents,filename:'neumuacFQ-variant-'+id+'-research-brief.md',format:'md',kind:'Variant research brief',subtitle:selected.value?.legacyName});
   briefStatus.value='Research brief opened for review.';
  }
 }catch{
  if(!controller.signal.aborted&&selected.value?.id===id)
   briefStatus.value='Research brief could not be prepared. No incomplete export was produced.';
 }finally{
  if(!controller.signal.aborted)briefBusy.value=false;
 }
}

watch(selected,async record=>{
 dossierAbort?.abort();dossier.value=null;dossierError.value='';
 if(!record||!dossierSource)return;
 const controller=new AbortController();dossierAbort=controller;
 try{const data=await dossierSource.get(record.id,controller.signal);if(!controller.signal.aborted){dossier.value=data;if(!data)dossierError.value='No scientific metadata returned for this record.';}}
 catch{if(!controller.signal.aborted)dossierError.value='Scientific fields could not be loaded.';}
});
async function loadEtiResponse(record:RealVariant|null):Promise<void>{
 legacyEtiAbort?.abort();
 legacyEti.value=null;legacyEtiError.value='';legacyEtiLoading.value=false;
 if(!record||!legacyEtiSource)return;
 const controller=new AbortController();legacyEtiAbort=controller;
 legacyEtiLoading.value=true;
 try{
  const result=await legacyEtiSource.get(record.id,controller.signal);
  if(!controller.signal.aborted&&selected.value?.id===record.id){
   legacyEti.value=result;
   if(!result)legacyEtiError.value='ETI response is not available for this variant.';
  }
 }catch{
  if(!controller.signal.aborted&&selected.value?.id===record.id)
   legacyEtiError.value='Could not load ETI response.';
 }finally{if(!controller.signal.aborted&&selected.value?.id===record.id)legacyEtiLoading.value=false;}
}
function retryEtiResponse():void{if(selected.value)void loadEtiResponse(selected.value);}
async function openVariantValidation():Promise<void>{
 if(!selected.value||selectedFromSearch.value)return;
 scientificDetailsOpen.value=true;
 await nextTick();
 const heading=document.getElementById('nfq-dossier-sources');
 heading?.scrollIntoView({block:'start',behavior:'auto'});
 heading?.focus({preventScroll:true});
}
watch(selected,record=>{void loadEtiResponse(record);});
watch(selected,async value=>{
 evidenceAbort?.abort(); linkedEvidence.value=[]; evidenceError.value='';evidenceReady.value=false;
 if(!value)return;
 if(!evidenceSource){evidenceError.value='Recorded reference access is not configured.';return;}
 const controller=new AbortController(); evidenceAbort=controller;
 try {const result=await evidenceSource.forVariant(value.id,controller.signal);
   if(!controller.signal.aborted){linkedEvidence.value=result;evidenceReady.value=true;}
 } catch {if(!controller.signal.aborted)evidenceError.value='Current source links could not be loaded.';}
});
const search=ref(typeof route.query.q==='string'?route.query.q:'');
const scientificInputAssessment=computed(()=>assessScientificDiscovery(search.value));
const legacyHint=computed(()=>scientificInputAssessment.value.blocked?null:historicalDiscoveryHint(search.value));
const inputActive=ref(false);
const exactMatchedId=ref<string|null>(null);
const showSearchInfo=ref(false);
const classFilter=ref(typeof route.query.class==='string'&&['I','II','III','IV','V','VI','unclassified'].includes(route.query.class)?route.query.class:'all');
const subtypeFilter=ref(typeof route.query.subtype==='string'&&['exceptional','true','presumed','atypical','standard','unclassified'].includes(route.query.subtype)?route.query.subtype:'all');
const responseFilter=ref(typeof route.query.response==='string'&&['eti-responsive','eti-non-responsive','alyftrek-responsive','alyftrek-non-responsive'].includes(route.query.response)?route.query.response:'all');
const sort=ref(typeof route.query.sort==='string'&&['name-desc','recent-record','fewest-validations','most-validations'].includes(route.query.sort)?route.query.sort:'name-asc');
const searchMode=ref(typeof route.query.mode==='string'&&route.query.mode==='exact-name'?'exact-name':'contains');
const searchLogger=configuredSearchLogger();
let missTimer:ReturnType<typeof setTimeout>|undefined;
const unfilteredSearch=()=>classFilter.value==='all'&&subtypeFilter.value==='all'&&responseFilter.value==='all'&&searchMode.value==='contains';
const showAdvanced=ref(false);
// The worklist becomes single-column at 1000px. Exactly one filter panel is
// mounted: beside the worklist on wide screens, in normal document flow on phones.
const filterSidecar=ref(false);
let filterBreakpoint:MediaQueryList|null=null;
function syncFilterPlacement():void{filterSidecar.value=Boolean(filterBreakpoint?.matches);}
onMounted(()=>{
 filterBreakpoint=window.matchMedia('(min-width: 1001px)');
 syncFilterPlacement();filterBreakpoint.addEventListener('change',syncFilterPlacement);
});
onUnmounted(()=>filterBreakpoint?.removeEventListener('change',syncFilterPlacement));
function toggleAdvanced():void{
 showAdvanced.value=!showAdvanced.value;
 if(showAdvanced.value)void nextTick(()=>document.getElementById('variant-filter-title')?.focus({preventScroll:true}));
}
const activeFilterCount=computed(()=>Number(classFilter.value!=='all')+Number(subtypeFilter.value!=='all')+Number(responseFilter.value!=='all')+Number(sort.value!=='name-asc')+Number(searchMode.value!=='contains'));
function resetAdvancedFilters():void{classFilter.value='all';subtypeFilter.value='all';responseFilter.value='all';sort.value='name-asc';searchMode.value='contains';}
watch(search,()=>{
 exactMatchedId.value=null;
 // A changed query is a new research context: never retain a previously opened dossier.
 if(route.params.id){
  detailRequest?.abort();
  ++detailSequence;
  detailBusy.value=false;
  selected.value=null;
  revealNextId=null;
 }
});
const scientificDetailsOpen=ref(false);
const showReferences=ref(false);
// A selected dossier takes visual priority over the long result list on phones.
// Desktop worklists remain fully visible, and users can expand results at any time.
const mobileResultsExpanded=ref(false);
// A phone initially shows four sample matches; the entire recorded page is
// always available on request and desktop keeps its full worklist.
const mobilePreviewExpanded=ref(false);
watch(()=>selected.value?.id,id=>{showReferences.value=false;scientificDetailsOpen.value=false;mobileResultsExpanded.value=false;mobilePreviewExpanded.value=false;if(id)showSearchInfo.value=false;});
const page=ref(typeof route.query.page==='string'&&/^\d{1,4}$/.test(route.query.page)?Number(route.query.page):0);
const displayedRows=computed(()=>scientificInputAssessment.value.blocked?[]:
 (sort.value==='name-asc'&&page.value===0?rankVisibleSearchPage(rows.value,search.value):rows.value));
const activeResultIndex=ref(-1);
let revealNextId:string|null=null;
async function revealSelectedRecord(id:string):Promise<void>{
 if(revealNextId!==id)return;
 await nextTick();
 if(route.params.id!==id)return;
 const target=document.querySelector<HTMLElement>('.record-overview');
 if(!target)return;
 revealNextId=null;
 const bounds=target.getBoundingClientRect();
 const headerOffset=window.matchMedia('(max-width: 760px)').matches?82:74;
 // Do not jump the page when the dossier is already within the reading area.
 if(bounds.top<headerOffset || bounds.top>window.innerHeight-140){
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({behavior:reduced?'instant':'smooth',block:'start'});
 }
}
watch(displayedRows,()=>{activeResultIndex.value=-1;});
function matchExplanation(record:RealVariant):string{
 const terms=parseDiscoveryTerms(search.value);
 return explainMultiTermMatch(record,terms)||'Recorded variant';
}
function focusResult(index:number):void{
 const items=[...document.querySelectorAll<HTMLButtonElement>('.record-list button')]
  .filter(item=>item.getClientRects().length>0);
 if(!items.length)return;
 const next=(index+items.length)%items.length;
 activeResultIndex.value=next;items[next]?.focus();
}
const hasMore=ref(false);
const busy=ref(false);
const detailBusy=ref(false);
const error=ref(configError);
const completed=ref(false);
const pending=ref(true);
const emptyReason=computed(()=>emptySearchReason({query:search.value,completed:completed.value,pending:pending.value,blocked:scientificInputAssessment.value.blocked,error:Boolean(error.value),visibleCount:displayedRows.value.length,restrictiveFilters:classFilter.value!=='all'||subtypeFilter.value!=='all'||responseFilter.value!=='all'||searchMode.value!=='contains',page:page.value}));
function retrySearch():void{pending.value=true;completed.value=false;void load();void resolveSearch();}
function broadenSearch():void{classFilter.value='all';subtypeFilter.value='all';responseFilter.value='all';searchMode.value='contains';page.value=0;}
let current:AbortController|null=null;
let detailRequest:AbortController|null=null;
let exactRequest:AbortController|null=null;
let exactSequence=0;
let timer:ReturnType<typeof setTimeout>|undefined;
let listSequence=0;
let detailSequence=0;
watch(scientificInputAssessment,assessment=>{
 if(!assessment.blocked)return;
 current?.abort();exactRequest?.abort();
 ++listSequence;++exactSequence;
 rows.value=[];hasMore.value=false;busy.value=false;exactMatchedId.value=null;completed.value=false;pending.value=false;
});
async function load():Promise<void>{
  current?.abort();const run=++listSequence;const abort=new AbortController();current=abort;
  hasMore.value=false;error.value='';completed.value=false;
  if(scientificInputAssessment.value.blocked){rows.value=[];busy.value=false;pending.value=false;return;}
  if(!source){rows.value=[];pending.value=false;error.value=configError||'The public variant catalog has not been connected yet.';return;}
  busy.value=true;
  try {const data=await source.list({query:search.value,page:page.value,classFilter:classFilter.value as 'all'|'I'|'II'|'III'|'IV'|'V'|'VI'|'unclassified',subtypeFilter:subtypeFilter.value as 'all'|'exceptional'|'true'|'presumed'|'atypical'|'standard'|'unclassified',responseFilter:responseFilter.value as 'all'|'eti-responsive'|'eti-non-responsive'|'alyftrek-responsive'|'alyftrek-non-responsive',sort:sort.value as 'name-asc'|'name-desc'|'recent-record'|'fewest-validations'|'most-validations',searchMode:searchMode.value as 'contains'|'exact-name',signal:abort.signal});if(run===listSequence){
    rows.value=data.records;hasMore.value=data.hasMore;completed.value=true;
    if(!data.records.length&&page.value===0&&unfilteredSearch()&&!scientificInputAssessment.value.blocked){
     // A miss is logged only once the query has settled, so partial typing never reaches the queue.
     const settled=search.value;clearTimeout(missTimer);
     missTimer=setTimeout(()=>{if(search.value===settled&&!rows.value.length&&unfilteredSearch()){searchLogger?.record(settled,null);const q=notationOnly(settled);track('search_no_result',{route:'/variants',props:q?{q}:{}});}},2500);
    }

  }}
  catch(e){if(!abort.signal.aborted&&run===listSequence){rows.value=[];error.value=formatReadStatus(e);}}
  finally {if(run===listSequence){busy.value=false;pending.value=false;}}
}
/* One search answer: when the catalogue search settles empty, resolve the same text through
   the catalogue's other notations, CFTR2 and ClinVar (local, read-only). A single catalogue
   record opens with an explanation; anything else is shown as the official-source answer. */
const resolver=configuredResolver();
const resolution=ref<Resolution|null>(null);
const resolutionState=ref<'idle'|'loading'|'ready'>('idle');
const notationMatch=ref<{id:string;term:string;reason:string;legacyName:string}|null>(null);
let resolveAbort:AbortController|null=null;let resolveTimer:ReturnType<typeof setTimeout>|undefined;
watch([emptyReason,()=>search.value.trim()],([reason,term])=>{
 clearTimeout(resolveTimer);
 if(notationMatch.value&&notationMatch.value.term!==term)notationMatch.value=null;
 if(reason!=='no-match'||!resolver||term.length<3||scientificInputAssessment.value.blocked){
  if(reason!=='no-match'){resolveAbort?.abort();resolution.value=null;resolutionState.value='idle';}
  return;
 }
 if(resolution.value?.term===term&&resolutionState.value==='ready')return;
 resolveAbort?.abort();resolutionState.value='loading';resolution.value=null;
 resolveTimer=setTimeout(async()=>{
  const abort=new AbortController();resolveAbort=abort;
  try{
   const [r]=await resolver([term],abort.signal);
   if(abort.signal.aborted||search.value.trim()!==term)return;
   resolution.value=r??null;resolutionState.value='ready';
   if(r?.status==='catalogue'&&r.matches.length===1){
    const m=r.matches[0]!;const id=String(m.variantId);
    notationMatch.value={id,term,reason:matchReason(m),legacyName:m.legacyName};
    track('search',{props:{notationMatch:true}});
    if(route.params.id!==id){revealNextId=id;void router.replace({path:'/variants/'+encodeURIComponent(id),query:{...route.query,q:term}});}
    else if(selected.value?.id!==id)void loadDetail(id);
   }
  }catch{if(!abort.signal.aborted){resolution.value=null;resolutionState.value='idle';}}
 },300);
});
onUnmounted(()=>{clearTimeout(resolveTimer);clearTimeout(savedNoticeTimer);resolveAbort?.abort();});
async function resolveSearch():Promise<void>{
 exactRequest?.abort();
 const run=++exactSequence;
 exactMatchedId.value=null;
 if(!source||scientificInputAssessment.value.blocked||searchMode.value!=='contains'||page.value!==0||search.value.trim().length<2)return;
 const abort=new AbortController();exactRequest=abort;
 const text=search.value.trim();
 try{
   const hit=await source.resolveExact(text,classFilter.value as 'all'|'I'|'II'|'III'|'IV'|'V'|'VI'|'unclassified',abort.signal,{subtypeFilter:subtypeFilter.value as 'all'|'exceptional'|'true'|'presumed'|'atypical'|'standard'|'unclassified',responseFilter:responseFilter.value as 'all'|'eti-responsive'|'eti-non-responsive'|'alyftrek-responsive'|'alyftrek-non-responsive'});
   if(run!==exactSequence||abort.signal.aborted||scientificInputAssessment.value.blocked||search.value.trim()!==text)return;
   if(hit&&unfilteredSearch())searchLogger?.record(text,hit.id);
   // Mark the exact identity whenever it is found. Pressing Enter after the automatic
   // lookup already opened the record must not drop the "Exact match" marker.
   if(hit)exactMatchedId.value=hit.id;
   if(hit && (route.params.id!==hit.id || selected.value?.id!==hit.id)){
     revealNextId=hit.id;
     if(route.params.id===hit.id)void loadDetail(hit.id);
     else void router.replace({path:'/variants/'+encodeURIComponent(hit.id),query:{...route.query,q:text}});
   }
 }catch{if(!abort.signal.aborted&&run===exactSequence)exactMatchedId.value=null;}
}
async function loadDetail(id:unknown):Promise<void>{
  detailRequest?.abort();const run=++detailSequence;
  selected.value=null;selectedFromSearch.value=false;detailNotice.value='';
  if(typeof id!=='string'||!source)return;
  const abort=new AbortController();detailRequest=abort;detailBusy.value=true;
  const requestSubject=authController?.state.phase==='signed-in'?authController.state.userId:null;
  try {const record=await source.get(id,abort.signal);if(run===detailSequence&&!abort.signal.aborted){
    // A list suggestion is not a verified dossier. Only the independently
    // retrieved, identity-matching record may enter the scientific canvas.
    selected.value=confirmedDossierRecord(id,record);
    if(!selected.value)detailNotice.value='This variant record could not be verified. No scientific dossier is shown.';
    else {
     if(requestSubject&&authController?.state.phase==='signed-in'&&authController.state.userId===requestSubject)
      researchVisitSession.visit(requestSubject,selected.value,!document.hidden);
     void revealSelectedRecord(id);
    }
  }}
  catch(e){if(!abort.signal.aborted&&run===detailSequence){
    selected.value=null;
    detailNotice.value=formatReadStatus(e);
  }}
  finally {if(run===detailSequence)detailBusy.value=false;}
}
watch(()=>authController?.state.phase,()=>{
 current?.abort();detailRequest?.abort();rows.value=[];selected.value=null;page.value=0;
 void load();
 const id=route.params.id;
 if(typeof id==='string'&&/^[1-9]\d{0,17}$/.test(id))void loadDetail(id);
});
watch([search,page,classFilter,subtypeFilter,responseFilter,sort,searchMode],()=>{mobilePreviewExpanded.value=false;clearTimeout(timer);current?.abort();exactRequest?.abort();++listSequence;++exactSequence;rows.value=[];hasMore.value=false;busy.value=false;completed.value=false;pending.value=!scientificInputAssessment.value.blocked;timer=setTimeout(()=>{void load();void resolveSearch();},search.value?250:0)},{immediate:true});
watch([search,classFilter,subtypeFilter,responseFilter,sort,searchMode],()=>{page.value=0;});
watch(()=>route.params.id,id=>{void loadDetail(id);},{immediate:true});
onUnmounted(()=>{clearTimeout(missTimer);current?.abort();detailRequest?.abort();exactRequest?.abort();evidenceAbort?.abort();dossierAbort?.abort();legacyEtiAbort?.abort();clinVarAbort?.abort();briefAbort?.abort();historyAbort?.abort();clearTimeout(timer);});
function updateWorklistRoute():void {
 const query:Record<string,string>={};
 if(search.value.trim())query.q=search.value.trim();
 if(classFilter.value!=='all')query.class=classFilter.value;
  if(subtypeFilter.value!=='all')query.subtype=subtypeFilter.value;
  if(responseFilter.value!=='all')query.response=responseFilter.value;
 if(sort.value!=='name-asc')query.sort=sort.value;
 if(searchMode.value!=='contains')query.mode=searchMode.value;
 if(page.value>0)query.page=String(page.value);
 if(sourceWorkspace.value)query.from=sourceWorkspace.value;
 // Retain deep-link identity even during asynchronous detail loading.
 void router.replace({path:selected.value?.id===route.params.id?route.path:'/variants',query});
}
watch([search,classFilter,subtypeFilter,responseFilter,sort,searchMode,page],updateWorklistRoute);
function onSearchKeydown(event:KeyboardEvent):void{
 if(event.key==='Escape'){search.value='';return;}
 if(event.key==='ArrowDown'&&!pending.value&&!busy.value){event.preventDefault();focusResult(0);}
 // Enter in the search field must not open the first substring result.
 // It may only resolve an independently verified unambiguous exact identity.
 if(event.key==='Enter'){event.preventDefault();if(!scientificInputAssessment.value.blocked)void resolveSearch();}
}
function onResultKeydown(event:KeyboardEvent,index:number):void{
 if(event.key==='ArrowDown'){event.preventDefault();focusResult(index+1);}
 else if(event.key==='ArrowUp'){event.preventDefault();if(index===0){document.getElementById('search')?.focus();activeResultIndex.value=-1;}else focusResult(index-1);}
 else if(event.key==='Home'){event.preventDefault();focusResult(0);}
 else if(event.key==='End'){event.preventDefault();focusResult(displayedRows.value.length-1);}
 else if(event.key==='Escape'){event.preventDefault();document.getElementById('search')?.focus();activeResultIndex.value=-1;}
}
async function navigateDossierSection(section:'identity'|'therapy'|'science'|'curation'):Promise<void> {
 if(section==='science'){scientificDetailsOpen.value=true;await nextTick();}
 const target=document.getElementById('nfq-variant-'+section);
 if(!target)return;
 target.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
 target.focus({preventScroll:true});
}
function select(id:string):void{
 exactMatchedId.value=null;
 revealNextId=id;
 if(route.params.id===id){void loadDetail(id);return;}
 void router.push({path:'/variants/'+encodeURIComponent(id),query:{...route.query}});
}
</script>
<template>
 <div class="page variant-page">
  <div class="variant-heading"><h1>Variants</h1><span class="nfq-access-note">{{variantAccessLabel}}</span></div>
  <BatchVariantLookup v-if="batchOpen" :source="source" @close="batchOpen=false" @open="(id)=>{batchOpen=false;select(id);}" />
  <ResearchSessionPanel v-if="sessionPanelOpen" @close="sessionPanelOpen=false" @open="(id)=>{sessionPanelOpen=false;select(id);}" />
  <div class="record-layout" :class="{'nfq-filters-sidecar-open':showAdvanced&&filterSidecar}">
   <section class="record-rail" aria-labelledby="record-list-title">
    <div class="rail-topline">
      <h2 id="record-list-title">Search variants</h2>
      <button type="button" class="discovery-info-button" aria-label="Search help and scientific data limitations" :aria-expanded="showSearchInfo" aria-controls="discovery-search-help" @click="showSearchInfo=!showSearchInfo">i</button>
    </div>
    <label for="search" class="discovery-accessible-label">Variant name, HGVS or recorded alias</label>
    <div class="discovery-input" :class="{'discovery-input-active':inputActive}">
      <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
      <input id="search" v-model="search" type="search" autocomplete="off" spellcheck="false" placeholder="Variant name or HGVS…" @focus="inputActive=true" @blur="inputActive=false" @keydown="onSearchKeydown"/>
      <button v-if="search" type="button" class="discovery-clear" aria-label="Clear variant search" @click="search=''">×</button>
    </div>
    <p v-if="scientificInputAssessment.message" class="discovery-notation-guidance" role="status">{{scientificInputAssessment.message}}</p>
    <p v-if="legacyHint" class="discovery-notation-guidance" role="status">Historical search lead: {{legacyHint.suggestedName}}. Not a verified synonym; search the recorded identifier independently.</p>
    <button v-if="scientificInputAssessment.blocked" type="button" class="nfq-guidance-link nfq-blocked-guidance" :aria-expanded="showSearchInfo" aria-controls="discovery-search-help" @click="showSearchInfo=!showSearchInfo">{{showSearchInfo?'Hide search guidance':'Search guidance'}}</button>
    <div class="discovery-utility-row">
      <div class="variant-filter-anchor">
       <button type="button" class="variant-filter-trigger" :aria-expanded="showAdvanced" aria-controls="variant-filter-panel" @click="toggleAdvanced">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16M7 12h10M10 17h4"/></svg>
        <span class="discovery-filter-label">Filters</span>
        <svg class="discovery-chevron" aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>
        <span v-if="activeFilterCount" class="discovery-active-count">{{activeFilterCount}} active</span>
       </button>
      </div>
      <button type="button" class="nfq-saved-trigger" data-testid="saved-variants-toggle" :aria-expanded="savedOpen" aria-controls="saved-variants-panel" @click="savedOpen=!savedOpen">Saved<span v-if="savedIds.length"> · {{savedIds.length}}</span></button>
      <button type="button" class="nfq-saved-trigger nfq-batch-toggle" data-testid="nfq-batch-toggle" :aria-expanded="batchOpen" @click="toggleBatch">Batch lookup</button>
      <button v-if="authController?.state.phase==='signed-in'" type="button" class="nfq-saved-trigger nfq-session-toggle" data-testid="nfq-session-toggle" :aria-expanded="sessionPanelOpen" @click="toggleSessionPanel">My session<span v-if="researchVisitSession.state.visits.length"> · {{researchVisitSession.state.visits.length}}</span></button>
       <span v-if="!busy&&!error&&displayedRows.length" class="record-total" aria-live="polite" aria-label="Visible results on this page">{{displayedRows.length}} on page</span>
    </div>
    <VariantFilterPanel v-if="showAdvanced&&!filterSidecar" placement="inline" v-model:class-filter="classFilter" v-model:subtype-filter="subtypeFilter" v-model:response-filter="responseFilter" v-model:sort="sort" v-model:search-mode="searchMode" @close="showAdvanced=false" @reset="resetAdvancedFilters"/>
    <section v-if="savedOpen" id="saved-variants-panel" class="nfq-saved-panel" aria-label="Saved variants" data-testid="saved-variants-panel">
      <div class="nfq-saved-panel-head"><strong>Saved variants</strong><button type="button" aria-label="Close saved variants" @click="savedOpen=false">Close</button></div>
      <p v-if="!savedIds.length" class="nfq-saved-muted">No saved variants on this browser.</p>
      <ul v-else class="nfq-saved-list">
       <li v-for="id in savedIds" :key="id">
        <button type="button" :aria-label="'Open saved variant '+id" @click="savedOpen=false;select(id)">{{savedVariantLabel(id)}}</button>
        <button type="button" :aria-label="'Remove saved variant '+id" @click="changeSavedVariant(id)">Remove</button>
       </li>
      </ul>
      <button v-if="savedIds.length" type="button" class="nfq-saved-export" @click="downloadSavedWorklist">Export links · CSV</button>
      <SavedRecordSnapshotExport v-if="savedIds.length" :ids="savedIds" :source="source" />
      <p class="nfq-saved-muted">Local to this browser. Saved links are not verified scientific dossiers or geographic activity.</p>
     </section>
     <p v-if="savedNotice" role="status" class="nfq-saved-feedback">{{savedNotice}}</p>
     <p v-if="exactMatchedId&&selected?.id===exactMatchedId" role="status" class="discovery-sr-only">Exact recorded identity opened automatically.</p>
    <p v-if="pending||busy" role="status" class="discovery-loading">{{busy?'Searching recorded variants…':'Preparing search…'}}</p>
    <div v-if="error" role="alert" class="empty-result nfq-search-feedback">
      <p>{{error}}</p>
      <RouterLink v-if="error.includes('Sign in')" to="/sign-in">Sign in</RouterLink>
      <button v-else-if="source" type="button" @click="retrySearch">Retry search</button>
    </div>
    <div v-else-if="emptyReason" role="status" class="empty-result nfq-search-feedback">
      <p v-if="emptyReason==='no-match'&&notationMatch&&notationMatch.term===search.trim()" data-testid="search-notation-match">Found as <strong>{{notationMatch.legacyName}}</strong>, matched because {{notationMatch.reason}}.</p>
      <p v-else-if="emptyReason==='no-match'&&resolutionState==='loading'">Not under this exact name. Checking other notations, CFTR2 and ClinVar…</p>
      <p v-else-if="emptyReason==='no-match'">No recorded variant matches this search. Check its spelling or try a separately recorded identifier.</p>
      <p v-else-if="emptyReason==='restricted'">No results under the current search preferences.</p>
      <p v-else-if="emptyReason==='empty-page'">There are no records on this page.</p>
      <p v-else>No variant records are available from this source.</p>
      <div class="nfq-search-actions">
        <button v-if="emptyReason==='restricted'" type="button" @click="broadenSearch">Clear restrictive filters</button>
        <button v-else-if="emptyReason==='empty-page'" type="button" @click="page=0">Return to first page</button>
        <button v-else-if="emptyReason==='no-match'" type="button" @click="search=''">Clear search</button>
        <button v-if="emptyReason==='no-match'||emptyReason==='restricted'" type="button" class="nfq-guidance-link" :aria-expanded="showSearchInfo" aria-controls="discovery-search-help" @click="showSearchInfo=!showSearchInfo">{{showSearchInfo?'Hide search guidance':'Search guidance'}}</button>
      </div>
      <OfficialSourceSearch v-if="emptyReason==='no-match'&&resolutionState==='ready'&&resolution&&resolution.term===search.trim()&&!(notationMatch&&notationMatch.term===search.trim())" :terms="[search.trim()]" :preloaded="[resolution]" compact />
    </div>
    <div v-if="showSearchInfo" id="discovery-search-help" class="discovery-help nfq-search-guide" role="note" aria-label="Search guidance">
      <strong>Search guidance</strong>
      <p>Search updates while typing. A single unambiguous recorded identity may open automatically.</p>
      <ul>
        <li>Use a name, protein or cDNA notation, or an alias already recorded in the catalog. Letter case is ignored; retain punctuation.</li>
        <li>For example, <code>1001+11C/T</code> and <code>c.869+11C&gt;T</code> are different written forms. This search does not translate or assume equivalence between them.</li>
        <li>Filters and exact-name mode narrow results. Separate up to four identifiers with commas or semicolons for an OR search, not a genotype interpretation.</li>
      </ul>
      <p class="nfq-search-guide-note">Unsupported or uncertain notation is not automatically corrected. No match means no accessible recorded result for this search, not proof that a variant does not exist or is novel. Search suggestions and typing are not geographic hit/miss events; regional activity recording is currently disabled.</p>
    </div>
    <button v-if="!pending&&!busy&&!error&&selected&&rows.length&&!scientificInputAssessment.blocked" type="button" class="nfq-mobile-results-toggle" :aria-expanded="mobileResultsExpanded" aria-controls="variant-results" @click="mobileResultsExpanded=!mobileResultsExpanded">
      <span>{{mobileResultsExpanded?'Hide other results':'View other results'}} <small>({{displayedRows.length}} on page)</small></span>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>
    <div v-if="!pending&&!busy&&!error&&rows.length&&!scientificInputAssessment.blocked" id="variant-results" class="record-list" :class="{'nfq-mobile-results-hidden':selected&&!mobileResultsExpanded,'nfq-mobile-results-preview':!selected&&displayedRows.length>4,'nfq-mobile-preview-expanded':mobilePreviewExpanded}" aria-label="Search results"><button v-for="(record,index) in displayedRows" :key="record.id" type="button" @keydown="onResultKeydown($event,index)" @focus="activeResultIndex=index" @mouseenter="activeResultIndex=index" :aria-current="selected?.id===record.id?'true':undefined" :class="{'record-selected':selected?.id===record.id}" @click="select(record.id)"><span class="record-first"><strong>{{ variantDisplayName(record) }}</strong></span><span v-if="record.proteinName && !/^p\.\?$/.test(record.proteinName.trim())" class="record-subline">{{record.proteinName}}</span><span v-else-if="record.cdnaName" class="record-subline">{{record.cdnaName}}</span><span class="nfq-record-meta"><span v-if="search.trim()" class="record-match-reason">{{matchExplanation(record)}}</span><span v-if="record.recordedClass" class="record-class">Class {{record.recordedClass}}</span><span v-if="record.classSubtype==='exceptional'" class="nfq-exceptional-tag" data-testid="variant-exceptional-list-tag">Exceptional</span><span v-if="selected?.id===record.id" class="record-current-label">Selected</span></span></button></div>
    <button v-if="!pending&&!busy&&!error&&!selected&&displayedRows.length>4" type="button"
      class="nfq-mobile-preview-control" :aria-expanded="mobilePreviewExpanded" aria-controls="variant-results"
      @click="mobilePreviewExpanded=!mobilePreviewExpanded">
      <span>{{mobilePreviewExpanded?'Show fewer results':'Show all '+displayedRows.length+' results on this page'}}</span>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>
    <nav v-if="!pending&&!busy&&!error&&(rows.length||page>0||hasMore)" class="pagination-controls discovery-pagination" :class="{'nfq-mobile-results-hidden':selected&&!mobileResultsExpanded}" aria-label="Variant result pages">
      <button type="button" :disabled="busy||page===0" aria-label="Previous variant page" @click="page--"><span aria-hidden="true">←</span> Previous</button>
      <span class="discovery-page-current" aria-current="page">Page {{page+1}}</span>
      <button type="button" :disabled="busy||!hasMore" aria-label="Next variant page" @click="page++">Next <span aria-hidden="true">→</span></button>
    </nav>
    <RouterLink class="regional-research-link" to="/geography" aria-label="Explore aggregated geographic research activity for Spain">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/></svg>
      <span>Regional research activity</span><span aria-hidden="true">↗</span>
    </RouterLink>
   </section>
   <VariantFilterPanel v-if="showAdvanced&&filterSidecar" placement="sidecar" v-model:class-filter="classFilter" v-model:subtype-filter="subtypeFilter" v-model:response-filter="responseFilter" v-model:sort="sort" v-model:search-mode="searchMode" @close="showAdvanced=false" @reset="resetAdvancedFilters"/>
   <div class="record-content">
    <div v-if="selected" class="nfq-dossier-navigation">
     <nav class="nfq-research-trail" aria-label="Research return path">
      <RouterLink :to="sourceWorkspace||worklistReturn" data-testid="variant-context-return">← {{contextReturnLabel}}</RouterLink>
     </nav>
     <nav class="nfq-dossier-jump" aria-label="Selected variant sections">
      <a href="#nfq-variant-identity" @click.prevent="navigateDossierSection('identity')">Identity</a>
      <a v-if="curatedAccess" href="#nfq-variant-curation" @click.prevent="navigateDossierSection('curation')">Curate</a>
      <a href="#nfq-variant-therapy" @click.prevent="navigateDossierSection('therapy')">Therapies</a>
      <a v-if="!selectedFromSearch" href="#nfq-variant-science" @click.prevent="navigateDossierSection('science')">Scientific detail</a>
     </nav>
    </div>
    <article id="nfq-variant-identity" tabindex="-1" class="record-overview" aria-labelledby="selected-title">
     <p v-if="detailBusy" role="status" class="nfq-loading">Loading record…</p>
     <template v-else-if="selected">
      <p v-if="detailNotice" role="status" class="nfq-detail-notice">{{detailNotice}} <button type="button" @click="loadDetail(selected.id)">Retry full record</button></p>
      <div class="nfq-dossier-primary">
       <div class="record-identity">
        <div>
         <div class="nfq-identity-title">
          <h2 id="selected-title">{{variantDisplayName(selected)}}</h2>
           <span v-if="selected.classSubtype==='exceptional'||dossier?.subtype==='exceptional'" class="nfq-exceptional-tag nfq-dossier-exceptional" data-testid="variant-exceptional-tag">Exceptional subtype</span>
          <ContextHelp label="About variant nomenclature" title="Recorded variant identity">
           <p>Names, aliases, notations and functional class are values stored in the research catalog. A recorded classification is not an independent clinical validation.</p>
           <p>A protein notation of p.? indicates that the protein consequence has not been specified in that record.</p>
          </ContextHelp>
         </div>
        </div>
        <span v-if="selected.id===exactMatchedId" class="discovery-exact-chip">Exact match</span>
        <span v-else-if="notationMatch&&selected.id===notationMatch.id" class="discovery-exact-chip" :title="'Matched because '+notationMatch.reason" data-testid="notation-match-chip">Found via {{notationMatch.term}}</span>
        <div class="nfq-record-actions" role="group" aria-label="Record actions">
         <VariantGeographyShortcut v-if="!selectedFromSearch" :variant-id="selected.id" :variant-name="variantDisplayName(selected)" />
         <FollowVariant v-if="!selectedFromSearch&&Number(selected.id)>0" :variant-id="Number(selected.id)" />
         <button v-if="!selectedFromSearch" type="button" class="nfq-save-record" data-testid="save-current-variant" :aria-pressed="selectedIsSaved" @click="changeSavedVariant(selected.id)">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4z"/></svg>
          {{selectedIsSaved?'Saved':'Save'}}
         </button>
         <button v-if="!selectedFromSearch" type="button" class="nfq-save-record" data-testid="copy-variant-record-link" @click="copyVariantLink">Copy link</button>
        </div>
       </div>
       <p v-if="shareNotice" role="status" class="nfq-saved-feedback">{{shareNotice}}</p>
       <VariantVerdict :variant-id="selectedFromSearch?null:(Number(selected.id)||null)" :dossier="dossier" :loading="!dossier&&!dossierError" :recorded-class="selected.recordedClass??null">
        <template #modulators>
       <div v-if="selected.classSubtype||selected.etiPrediction||selected.alyftrekPrediction" class="nfq-dossier-classification-strip" aria-label="Recorded class subtype and modulator results" data-testid="variant-response-summary">
           <span v-if="selected.classSubtype" class="nfq-recorded-fact"><span>Subtype</span> <strong>{{selected.classSubtype}}</strong></span>
           <span v-if="selected.etiPrediction" class="nfq-recorded-fact" :data-response="selected.etiPrediction"><span>ETI</span> <strong>{{selected.etiPrediction==='non_responsive'?'Non-responsive':selected.etiPrediction==='responsive'?'Responsive':'Unknown'}}</strong></span>
           <span v-if="selected.alyftrekPrediction" class="nfq-recorded-fact" :data-response="selected.alyftrekPrediction"><span>Vanza/teza/deu</span> <strong>{{selected.alyftrekPrediction==='non_responsive'?'Non-responsive':selected.alyftrekPrediction==='responsive'?'Responsive':'Unknown'}}</strong></span>
           <ContextHelp label="About recorded class and treatment response" title="Independent scientific fields">
            <p>Class subtype is recorded independently of ETI and Vanza/teza/deu predictions. Exceptional does not by itself prove responsiveness, efficacy or prescribing eligibility.</p>
            <p>Ivacaftor, Teza/iva and Luma/iva have separate genotype-level research rules but no individual variant-response category in the archived register. Inspect all five regimens and their source references below.</p>
           </ContextHelp>
          </div>
        </template>
        <template #actions>
         <VariantSourceCheck v-if="!selectedFromSearch" :key="'verify-'+selected.id" :variant-name="variantDisplayName(selected)"
          :variant="{legacyName:selected.legacyName??null,proteinName:selected.proteinName??null,cdnaName:selected.cdnaName??null,aliases:selected.aliases,clinvarVariationId:dossier?.clinvarVariationId??null}"
          :cftr2-determination="dossier?.cftr2Status==='not_in_cftr2'?null:dossier?.recordedDetermination??null" :cftr2-release="dossier?.cftr2Release??null"/>
        </template>
       </VariantVerdict>
        <div id="nfq-variant-curation" tabindex="-1">
        <VariantCuration v-if="!selectedFromSearch" :key="selected.id" :variant="selected" @published="loadDetail(selected.id)" />
       </div>
       <LiteratureWatch v-if="!selectedFromSearch&&researchMember&&Number(selected.id)>0" :key="'lit-'+selected.id" :variant-id="Number(selected.id)" :can-adopt="curatedAccess"/>
       <VariantAsOf v-if="!selectedFromSearch&&Number(selected.id)>0" :key="'asof-'+selected.id" :variant-id="selected.id"/>
       <dl class="identity-grid nfq-dossier-identity" aria-label="Variant nomenclature">
        <div><dt>Legacy name</dt><dd>{{selected.legacyName||'Not recorded'}}</dd></div>
        <div><dt>Protein notation</dt><dd>{{selected.proteinName||'Not recorded'}}</dd></div>
        <div><dt>cDNA notation</dt><dd>{{selected.cdnaName||'Not recorded'}}</dd></div>
        <div><dt>Aliases</dt><dd>{{selected.aliases.length?selected.aliases.join(', '):'Not recorded'}}</dd></div>
       </dl>
       <section id="nfq-variant-therapy" tabindex="-1" class="nfq-dossier-therapy-anchor" aria-label="Recorded therapeutic evidence and genotype research rules">
       <TherapyWorkspace
        :key="selected.id"
        :return-path="dossierReturn"
        :variant-id="selected.id"
        :legacy-eti="legacyEti"
        :legacy-loading="legacyEtiLoading"
        :legacy-error="legacyEtiError"
        @retry-legacy="retryEtiResponse"
        @open-validation="openVariantValidation"
       />
       </section>
       <ResearchEvidenceIntelligence v-if="!selectedFromSearch" :key="'research-'+selected.id"
        :variant-id="selected.id" :variant-name="variantDisplayName(selected)"
        :legacy-name="selected.legacyName" :protein-name="selected.proteinName"
        :cdna-name="selected.cdnaName" :aliases="selected.aliases"
        :functional-class="dossier?.functionalClass??selected.recordedClass??null"
        :class-subtype="dossier?.subtype??selected.classSubtype??null"
        :clin-var-id="dossier?.clinvarId??null" :clin-var-summary="clinVarSummary"
        :clin-var-loading="clinVarLoading" :clin-var-error="clinVarError"
        @check-clinvar="checkClinVar" />
      </div><section id="nfq-variant-science" tabindex="-1" v-if="!selectedFromSearch" class="dossier-science" aria-label="Additional scientific record details">
      <p v-if="dossierError" role="alert">{{dossierError}}</p>
      <div class="nfq-details-control">
       <button type="button" class="nfq-details-trigger" :aria-expanded="scientificDetailsOpen" aria-controls="nfq-secondary-science" @click="scientificDetailsOpen=!scientificDetailsOpen">
        <span class="nfq-details-trigger-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>
        <span class="nfq-details-trigger-copy">
         <span class="nfq-details-trigger-label">Evidence &amp; provenance</span>
        </span>
       </button>
       <ContextHelp label="About evidence and provenance" title="Scientific record contents">
        <p>Expand to inspect classification, recorded source information, linked references and review history. These are catalogued research records and are not independent verification of scientific claims.</p>
       </ContextHelp>
      </div>
      <div v-show="scientificDetailsOpen" id="nfq-secondary-science" class="nfq-dossier-expanded">
       <section aria-labelledby="nfq-dossier-classification">
        <h3 id="nfq-dossier-classification" class="nfq-dossier-group-title">Classification</h3>
        <p v-if="!dossier&&!dossierError" class="nfq-loading rail-caption" role="status">Loading classification fields…</p>
        <dl v-if="dossier" class="identity-grid nfq-supporting-fields">
         <div><dt>Subtype</dt><dd>{{dossier.subtype||'Not recorded'}}</dd></div>
         <div><dt>Determination · database</dt><dd>{{dossier.recordedDetermination||'Not recorded'}}</dd></div>
         <div><dt>Confidence · database</dt><dd :title="dossier.confidence||undefined">{{confidenceLabel(dossier.confidence)||'Not recorded'}}</dd></div>
         <div><dt>Data status</dt><dd :title="dossier.dataStatus||undefined">{{dataStatusLabel(dossier.dataStatus)||'Not recorded'}}</dd></div>
        </dl>
       </section>
       <section aria-labelledby="nfq-dossier-sources">
        <div class="nfq-provenance-header">
         <h3 id="nfq-dossier-sources" class="nfq-dossier-group-title" tabindex="-1">Sources and validation</h3>
         <ContextHelp label="About recorded provenance" title="Recorded metadata and provenance">
          <p>These fields are reproduced from the research database. A recorded source name, confidence label or validation entry does not mean that the scientific assertion was independently verified.</p>
          <p v-if="fieldInventory">Recorded fields ({{fieldInventory.recorded.length}} of 10 inspected): {{fieldInventory.recorded.join(', ')||'None'}}.</p>
          <p v-if="fieldInventory&&fieldInventory.absent.length">Not recorded in this profile: {{fieldInventory.absent.join(', ')}}.</p>
          <p>Field presence is not a completeness grade. Missing catalog entries do not establish absent scientific evidence.</p>
         </ContextHelp>
        </div>
        <dl v-if="dossier" class="identity-grid nfq-supporting-fields">
         <div><dt>Source summary</dt><dd :title="dossier.sourceSummary||undefined">{{sourceSummaryLabel(dossier.sourceSummary)||'Not recorded'}}</dd></div>
         <div><dt>ClinVar</dt><dd><a v-if="clinVarVariationUrl(dossier.clinvarId)" :href="clinVarVariationUrl(dossier.clinvarId)!" target="_blank" rel="noopener noreferrer">Open ClinVar record ↗</a><span v-else>{{dossier.clinvarId?'Identifier not recognized':'Not recorded'}}</span></dd></div>
         <div><dt>Validation entries</dt><dd>{{dossier.validationCount??'Not recorded'}}</dd></div>
         <div><dt>Latest validation</dt><dd>{{dossier.lastValidatedAt||'Not recorded'}}</dd></div>
         <div><dt>Last evidence update</dt><dd>{{dossier.lastEvidenceUpdate||'Not recorded'}}</dd></div>
        </dl>
       </section>
      <div v-if="dossier&&clinVarVariationUrl(dossier.clinvarId)" class="clinvar-verification" aria-label="On-demand external ClinVar verification">
       <div class="clinvar-verification-head"><div class="nfq-provenance-header"><strong>External authority · ClinVar</strong><ContextHelp label="About external ClinVar data" title="External source interpretation"><p>The NCBI ClinVar summary is retrieved only on request. It is separate from the local NeumuacFQ research catalog, may aggregate different clinical conditions and has not been clinically reconciled with local labels.</p></ContextHelp></div><button type="button" :disabled="clinVarLoading" @click="checkClinVar">{{clinVarLoading?'Checking NCBI…':clinVarSummary?'Refresh ClinVar summary':'Check current ClinVar summary'}}</button></div>
       <p v-if="clinVarLoading" role="status" class="rail-caption">Requesting the official ClinVar API…</p>
       <p v-if="clinVarError" role="alert" class="rail-caption">{{clinVarError}}</p>
       <section v-if="evidenceComparison" class="evidence-comparison" aria-label="Source-attributed scientific evidence comparison">
        <h4>Evidence comparison · source-attributed</h4>
        <ContextHelp label="About source comparison" title="Scope of source comparison"><p>Descriptions are shown side by side. They are not normalized, ranked or independently adjudicated; differences in clinical condition, scope and review status may explain apparent agreement or conflict.</p><p>{{evidenceComparison.interpretation}}</p></ContextHelp>
        <dl class="identity-grid">
         <div><dt>NeumuacFQ · recorded determination</dt><dd>{{evidenceComparison.localClaim||'Not recorded'}}</dd></div>
         <div><dt>Local source summary</dt><dd>{{sourceSummaryLabel(evidenceComparison.localSource)||'Not recorded'}}</dd></div>
         <div><dt>NCBI ClinVar · germline aggregate</dt><dd>{{evidenceComparison.externalClaim||'Not returned'}}</dd></div>
         <div><dt>External review status</dt><dd>{{evidenceComparison.externalReview||'Not returned'}}</dd></div>
         <div><dt>Linked local references</dt><dd>{{evidenceComparison.referencesCount}} recorded</dd></div>
         <div><dt>Recorded source names</dt><dd>{{evidenceComparison.sourceNames.join(', ')||'None returned'}}</dd></div>
        </dl>
        
       </section>
       <template v-if="clinVarSummary">
        <dl class="identity-grid">
         <div><dt>Verified external accession</dt><dd>{{clinVarSummary.accession}}</dd></div>
         <div><dt>Authority title</dt><dd>{{clinVarSummary.title}}</dd></div>
         <div><dt>Germline classification · ClinVar</dt><dd>{{clinVarSummary.germlineDescription||'Not returned'}}</dd></div>
         <div><dt>ClinVar review status</dt><dd>{{clinVarSummary.reviewStatus||'Not returned'}}</dd></div>
         <div><dt>Last external evaluation</dt><dd>{{clinVarSummary.lastEvaluated||'Not returned'}}</dd></div>
         <div><dt>Retrieved from NCBI</dt><dd>{{clinVarSummary.retrievedAt}}</dd></div>
        </dl>
        <p class="nfq-authority-link"><a :href="clinVarSummary.sourceUrl" target="_blank" rel="noopener noreferrer">Review authority record ↗</a></p>
       </template>
      </div>
      </div>
     </section>
     <section v-if="!selectedFromSearch&&scientificDetailsOpen" class="variant-evidence-links" aria-label="Scientific references">
      <div class="nfq-provenance-header">
       <h3 class="nfq-dossier-group-title">References</h3>
       <ContextHelp label="About recorded references" title="Recorded references and their limits">
        <p>Source titles, publication years and identifiers are taken from the accessible research catalogue, not independently verified evidence assessments.</p>
        <p>The dossier previews up to ten links, ordered by recorded publication year, with undated links last. This order does not measure study quality or clinical relevance. The evidence register offers additional pages.</p>
       </ContextHelp>
      </div>
      <div v-if="evidenceReady&&cftr2References.length" class="nfq-external-register" aria-label="CFTR2 source links">
       <span class="section-label">CFTR2 · LINKED REFERENCES</span>
       <ContextHelp label="About linked CFTR2 references" title="Linked CFTR2 records"><p>External CFTR2 links are recorded for this variant. The linked contents and conclusions have not been independently verified by NeumuacFQ.</p></ContextHelp>
       <ul><li v-for="item in cftr2References" :key="item.id"><a :href="item.url" rel="noopener noreferrer" target="_blank">{{item.title}} ↗</a></li></ul>
      </div>
      <button v-if="evidenceReady&&linkedEvidence.length" class="disclosure-button" type="button" :aria-expanded="showReferences" aria-controls="variant-reference-list" @click="showReferences=!showReferences"><span>{{showReferences?'Hide':'Show'}} references · {{previewEvidence.length}}{{linkedEvidence.length>previewEvidence.length?' of '+linkedEvidence.length:''}} recorded links</span><span aria-hidden="true">{{showReferences?'−':'+'}}</span></button>
      <p v-if="evidenceError" role="alert" class="rail-caption">{{evidenceError}}</p>
      <p v-else-if="!evidenceReady" role="status" class="nfq-loading rail-caption">Loading recorded references…</p>
      <p v-else-if="!linkedEvidence.length" class="rail-caption">No source links returned from this register; published evidence has not been assessed.</p>
      <div v-if="evidenceReady&&previewEvidence.length" id="variant-reference-list" v-show="showReferences">
       <ul class="variant-evidence-list">
        <li v-for="entry in previewEvidence" :key="entry.id"><a :href="entry.url" target="_blank" rel="noopener noreferrer">{{entry.title}} ↗</a><span class="nfq-reference-meta">{{referenceMetadata(entry).join(" · ")}}</span></li>
       </ul>
      </div>
      <RouterLink class="variant-evidence-browse" :to="{path:'/evidence',query:dossierReturn?{from:dossierReturn,variant:selected.id}:{}}">Browse the evidence register →</RouterLink>
       <RouterLink class="variant-evidence-browse nfq-journey-secondary" :to="{path:'/intelligence',query:dossierReturn?{from:dossierReturn,variant:selected.id}:{}}">Inspect documentation coverage →</RouterLink>
     </section>
     <section v-if="!selectedFromSearch&&scientificDetailsOpen" class="research-history-section" aria-label="Research history">
      <div class="nfq-provenance-header">
       <h3 class="nfq-dossier-group-title">Review history</h3>
       <ContextHelp label="About recorded review history" title="Limits of the review register">
        <p>Events come from database-recorded validation and conflict records. Dates are normalized to UTC; entries without dates are shown separately and cannot be placed in time.</p>
        <p>Resolution status is recorded metadata, not proof of a medically validated decision or an immutable audit trail. Personal identities and free-text notes are excluded.</p>
        <p>Multiple recorded validation events do not establish that two different clinicians independently validated the record. Historical classification snapshots may differ after legitimate changes.</p>
       </ContextHelp>
      </div>
      <RouterLink v-if="selected" class="variant-evidence-browse nfq-journey-secondary" :to="{path:'/reports',query:{variant:selected.id}}">Open recorded audit →</RouterLink>
      <button class="disclosure-button" type="button" :aria-expanded="historyOpen" aria-controls="variant-research-history" data-testid="variant-history-toggle" @click="toggleResearchHistory">
       <span>Recorded chronology</span><span aria-hidden="true">{{historyOpen?'−':'+'}}</span>
      </button>
      <div v-if="historyOpen" id="variant-research-history" data-testid="variant-history-panel">
       <p v-if="historyLoading" role="status" class="nfq-loading">Loading recorded history…</p>
       <p v-else-if="historyError" role="alert">{{historyError}}</p>
       <p v-else-if="researchHistory&&!researchChronology" role="alert">The recorded history is inconsistent and cannot be placed in a reliable chronology.</p>
       <template v-else-if="researchChronology">
        <p class="nfq-history-count" role="status">{{researchChronology.validationCount}} validation entries · {{researchChronology.conflictCount}} conflict records</p>
        <details v-if="classSnapshotReview?.status==='different-class-text-recorded'" class="nfq-class-snapshot-review" data-testid="recorded-class-snapshot-review">
         <summary>Different recorded CFTR class snapshots · {{classSnapshotReview.distinctRecordedClasses.length}}</summary>
         <p>Historical recorded values: {{classSnapshotReview.distinctRecordedClasses.join(' · ')}}. These snapshots may reflect legitimate record changes; this is not proven inter-rater disagreement or clinical reclassification.</p>
         <p>Validator independence cannot be established from these non-identifying records.</p>
        </details>
        <div v-if="conflictFocus?.unresolved.length" class="nfq-conflict-focus" data-testid="recorded-unresolved-focus">
         <button type="button" class="disclosure-button" :aria-expanded="unresolvedOpen" aria-controls="nfq-unresolved-conflicts" @click="unresolvedOpen=!unresolvedOpen">Unresolved records · {{conflictFocus.unresolved.length}} <span aria-hidden="true">{{unresolvedOpen?'−':'+'}}</span></button>
         <ul v-if="unresolvedOpen" id="nfq-unresolved-conflicts" class="research-history-list" aria-label="Recorded unresolved conflicts">
          <li v-for="item in conflictFocus.unresolved" :key="item.id"><strong>{{item.field}}</strong><small>Conflict record #{{item.id}} · Recorded severity: {{item.recordedSeverity||'Not recorded'}}</small></li>
         </ul>
         <p v-if="unresolvedOpen" class="rail-caption">Recorded unresolved status only. This is not a verified review assignment, approval decision or clinical priority.</p>
         <button v-if="unresolvedOpen" type="button" class="nfq-save-record" data-testid="export-conflict-review" :disabled="!evidenceReady||Boolean(evidenceError)" @click="downloadConflictReviewPacket">Download research review packet · .md</button>
         <p v-if="unresolvedOpen&&!evidenceReady" role="status" class="rail-caption">Complete linked reference records are required to prepare this packet.</p>
         <p v-if="unresolvedOpen&&reviewPacketNotice" role="status" class="rail-caption">{{reviewPacketNotice}}</p>
        </div>
        <p v-if="!researchChronology.dated.length&&!researchChronology.undated.length" class="rail-caption">No recorded validation or conflict events were returned for this variant.</p>
        <ol v-if="researchChronology.dated.length" class="research-history-list nfq-history-timeline" aria-label="Dated research events, newest first">
         <li v-for="event in researchChronology.dated" :key="event.key">
          <time class="nfq-history-time" :datetime="event.recordedAt||undefined">{{event.timestampLabel}}</time>
          <strong>{{event.heading}}</strong>
          <small>{{event.details}}</small>
         </li>
        </ol>
        <div v-if="researchChronology.undated.length" class="nfq-history-undated">
         <p class="nfq-history-undated-label">Without recorded date · {{researchChronology.undated.length}}</p>
         <ul class="research-history-list" aria-label="Undated research events, not chronologically ordered">
          <li v-for="event in researchChronology.undated" :key="event.key">
           <strong>{{event.heading}}</strong><small>{{event.details}}</small>
          </li>
         </ul>
        </div>
       </template>
      </div>
     </section>
     <div v-if="!selectedFromSearch&&scientificDetailsOpen" class="nfq-dossier-report">
      <div class="variant-export-actions" role="group" aria-label="Research brief actions">
       <button type="button" :disabled="briefBusy" @click="exportResearchBrief('copy')">{{briefBusy?'Preparing brief…':'Copy research brief'}}</button>
       <button type="button" :disabled="briefBusy" data-testid="research-brief-preview" @click="exportResearchBrief('preview')">Preview research brief · PDF</button>
       <ContextHelp label="About the research brief" title="Research brief and provenance">
        <p>The brief is generated on request from the current live variant record, recorded scientific metadata and complete accessible reference links.</p>
        <p>It includes recorded source identifiers, citation details and database labels. Neither the source labels nor the scientific interpretation have been independently verified.</p>
        <p>The preview can be saved as a designed PDF or as the Markdown file. It is not a clinical report, patient record or treatment recommendation. If any required read fails, no brief is produced.</p>
       </ContextHelp>
       <p role="status" v-if="briefStatus" class="nfq-brief-status">{{briefStatus}}</p>
      </div>
     </div>
     </template>
     <template v-else>
      <div class="nfq-no-selection" aria-live="polite">
       <span class="section-label">SCIENTIFIC RECORD</span>
       <h2 id="selected-title">{{route.params.id?'Record unavailable':search.trim()&&!busy&&!error&&!displayedRows.length?(resolution?.status==='official_only'?'Not in your catalogue':resolution?.status==='ambiguous'?'Several catalogue records':'No matching variant'):'Select a variant'}}</h2>
       <p v-if="detailNotice" role="alert">{{detailNotice}}</p>
       <p v-else-if="!route.params.id&&resolution&&resolution.term===search.trim()&&resolution.status==='official_only'" data-testid="search-official-only">Known to {{[...new Set(resolution.official.map(o=>o.origin==='clinvar'?'ClinVar':'CFTR2'))].join(' and ')}}, but no catalogue record is linked to this name. See the official-source answer beside the search.</p>
       <p v-else-if="!route.params.id&&resolution&&resolution.term===search.trim()&&resolution.status==='ambiguous'">This name belongs to more than one catalogue record. Choose one beside the search.</p>
       <p v-else-if="!route.params.id&&resolution&&resolution.term===search.trim()&&resolution.suggestions.length" data-testid="search-did-you-mean">Not found under any notation. Did you mean <RouterLink v-if="resolution.suggestions[0]!.variantId" :to="'/variants/'+resolution.suggestions[0]!.variantId">{{resolution.suggestions[0]!.legacyName??resolution.suggestions[0]!.raw}}</RouterLink><code v-else>{{resolution.suggestions[0]!.raw}}</code>?<template v-if="resolution.suggestions[0]!.reading"> {{resolution.suggestions[0]!.reading}}.</template></p>
       <p v-else>{{route.params.id?'No accessible record was returned for this identifier.':search.trim()&&!busy&&!error&&!displayedRows.length?'No recorded variant matches the current search. Check the notation or try a recorded alias.':'Choose a result to open its dossier. An unambiguous exact match opens automatically.'}}</p>
       <button v-if="route.params.id&&detailNotice" type="button" class="nfq-save-record" @click="loadDetail(route.params.id)">Retry record</button>
       <VariantStart v-if="!route.params.id&&(!search.trim()||(!busy&&!pending&&!error&&!displayedRows.length&&!(resolution&&resolution.term===search.trim()&&(resolution.suggestions.length||resolution.status!=='not_found'))))" @pick="search=$event" @batch="batchOpen||toggleBatch()"/>
      </div>
     </template>
    </article>
   </div>
  </div>
 </div>
</template>

<style scoped>
.nfq-exceptional-tag{display:inline-flex;align-items:center;min-height:20px;color:var(--nfq-warning);border:1px solid #e7d9bd;border-radius:5px;padding:2px 6px;font-size:10px;font-weight:680;line-height:1.2;background:transparent}
.nfq-dossier-exceptional{font-size:10.5px;min-height:24px;white-space:nowrap}
.nfq-dossier-classification-strip{display:flex;flex-wrap:wrap;align-items:center;gap:7px 16px;padding:7px 0 9px;margin:0;font-size:11.5px;color:var(--nfq-ink-3);line-height:1.4}
.nfq-recorded-fact{display:inline-flex;gap:5px;align-items:baseline}
.nfq-recorded-fact strong{font-size:11.5px;color:var(--nfq-ink-2);font-weight:690;overflow-wrap:anywhere}
.nfq-dossier-classification-strip :deep(.nfq-context-help summary){width:25px;height:25px}
.nfq-saved-trigger,.nfq-save-record{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;flex:none;border:1px solid var(--border,var(--nfq-line));border-radius:8px;background:transparent;color:inherit;padding:.4rem .65rem;font:inherit;font-size:.78rem;font-weight:550;cursor:pointer}
.nfq-saved-trigger[aria-expanded="true"],.nfq-save-record[aria-pressed="true"]{background:var(--surface-secondary,var(--nfq-canvas))}
.nfq-saved-trigger:focus-visible,.nfq-save-record:focus-visible,.nfq-saved-panel button:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.nfq-saved-panel{border:1px solid var(--border,var(--nfq-line));border-radius:10px;padding:.8rem;margin:.5rem 0 1rem;background:var(--surface,var(--nfq-paper))}
.nfq-saved-panel-head{display:flex;justify-content:space-between;align-items:center;gap:.75rem;font-size:.82rem}
.nfq-saved-panel-head button{background:transparent;border:0;color:var(--text-muted,var(--nfq-ink-3));font:inherit;font-size:.78rem;cursor:pointer}
.nfq-saved-list{padding:0;margin:.7rem 0;list-style:none}
.nfq-saved-list li{display:flex;justify-content:space-between;gap:.65rem;align-items:center;padding:.55rem 0;border-bottom:1px solid var(--border,var(--nfq-line))}
.nfq-saved-list button{font:inherit;color:inherit;font-size:.78rem;cursor:pointer;border:0;background:transparent;text-align:left}
.nfq-saved-list button:first-child{overflow-wrap:anywhere;min-width:0}
.nfq-saved-list button:last-child{color:var(--text-muted,var(--nfq-ink-3))}
.nfq-saved-muted,.nfq-saved-feedback{font-size:.73rem;line-height:1.45;color:var(--text-muted,var(--nfq-ink-3));margin:.6rem 0 0}
.nfq-saved-export{margin-top:.35rem;border:1px solid var(--border,var(--nfq-line));border-radius:7px;background:transparent;padding:.5rem .7rem;color:inherit;font:inherit;font-size:.78rem;cursor:pointer}
@media(max-width:640px){.nfq-save-record{padding:.45rem .6rem}.nfq-saved-panel{max-width:100%}}

/* 14H137C3 — original-scale CFTR discovery controls.
   Only presentation: preserve responsive search, filters, saved variants,
   source navigation, science and roles as originally implemented. */
.variant-page .record-rail .rail-topline{
 margin-bottom:7px;
}
.variant-page .rail-topline h2{
 font-size:16px;
 line-height:1.3;
}
.variant-page .discovery-accessible-label{
 display:block;
 font-size:11.5px;
 line-height:1.4;
 margin:5px 0 6px;
 color:var(--nfq-ink-2);
}
.variant-page .discovery-input{
 min-width:0;
 min-height:44px!important;
 height:44px;
 padding:0 9px;
 gap:8px;
 border:1px solid var(--nfq-line-strong)!important;
 border-radius:6px;
 background:var(--nfq-paper)!important;
 color:var(--nfq-accent-text);
 box-shadow:none!important;
}
.variant-page .discovery-input:focus-within{
 border-color:var(--nfq-brand)!important;
 box-shadow:0 0 0 2px rgba(41,121,255,.12)!important;
}
.variant-page .discovery-input>svg{
 flex:0 0 17px;
 width:17px;
 height:17px;
}
.variant-page .discovery-input input{
 width:100%;
 height:42px!important;
 min-height:42px!important;
 max-width:100%;
 min-width:0;
 padding:7px 1px!important;
 font-size:12.5px;
 color:var(--nfq-ink);
 caret-color:var(--nfq-accent-text);
}
.variant-page .discovery-input input::placeholder{
 color:var(--nfq-ink-3);
 opacity:1;
}
.variant-page .discovery-clear{
 width:40px;
 min-width:40px!important;
 height:40px;
 min-height:40px!important;
 padding:0;
 border:0;
 border-radius:5px;
 color:var(--nfq-accent-text);
 background:transparent!important;
 box-shadow:none!important;
}
.variant-page .discovery-clear:hover{
 background:rgba(41,121,255,.07)!important;
}
.variant-page .discovery-info-button{
 flex:0 0 40px;
 width:40px;
 height:40px;
 border:1px solid var(--nfq-line);
 border-radius:6px;
 background:transparent!important;
 color:var(--nfq-ink-3);
 box-shadow:none;
}
.variant-page .discovery-info-button:hover,
.variant-page .discovery-info-button[aria-expanded=true]{
 background:rgba(41,121,255,.06)!important;
 border-color:#9dbce7;
}
.variant-page .discovery-utility-row{
 display:flex;
 flex-wrap:wrap;
 align-items:center;
 justify-content:flex-start;
 min-height:40px;
 margin:8px 0 7px;
 gap:5px 8px;
}
.variant-page .variant-filter-trigger,
.variant-page .nfq-saved-trigger{
 display:inline-flex;
 align-items:center;
 justify-content:center;
 gap:6px;
 flex:0 0 auto;
 min-width:0;
 width:auto;
 height:40px;
 min-height:40px!important;
 padding:7px 10px!important;
 border:1px solid #c8d5e8!important;
 border-radius:6px!important;
 background:transparent!important;
 color:var(--nfq-accent-text)!important;
 box-shadow:none!important;
 font:inherit;
 font-size:12px!important;
 font-weight:590!important;
 line-height:1.25!important;
 white-space:nowrap;
}
.variant-page .variant-filter-trigger:hover,
.variant-page .nfq-saved-trigger:hover{
 background:rgba(41,121,255,.065)!important;
 border-color:#94b7e4!important;
}
.variant-page .variant-filter-trigger[aria-expanded=true],
.variant-page .nfq-saved-trigger[aria-expanded=true]{
 background:rgba(41,121,255,.07)!important;
 border-color:#94b7e4!important;
}
.variant-page .discovery-utility-row .record-total{
 margin:0 0 0 auto;
 align-self:center;
 font-size:10.5px;
 font-weight:520;
 color:var(--nfq-ink-3);
}
.variant-page .record-rail>.record-list{
 margin-top:8px;
 gap:5px;
}
.variant-page .record-list button{
 min-height:65px;
 padding:9px 11px;
 border-radius:6px;
}
.variant-page .nfq-dossier-navigation .nfq-dossier-jump a{
 min-height:40px!important;
 padding:7px 10px!important;
 border:1px solid var(--nfq-line-strong)!important;
 border-radius:6px!important;
 background:transparent!important;
 color:var(--nfq-accent-text)!important;
 box-shadow:none!important;
 font-size:11.5px!important;
 font-weight:590!important;
 text-decoration:none;
}
.variant-page .nfq-dossier-navigation .nfq-dossier-jump a:hover{
 border-color:#98b9e6!important;
 background:rgba(41,121,255,.055)!important;
}
.variant-page .nfq-save-record{
 display:inline-flex;
 align-items:center;
 justify-content:center;
 gap:6px;
 min-height:40px!important;
 height:auto;
 width:auto;
 padding:7px 10px!important;
 border:1px solid var(--nfq-line-strong)!important;
 border-radius:6px!important;
 background:transparent!important;
 color:var(--nfq-accent-text)!important;
 box-shadow:none!important;
 font-size:11.5px!important;
 font-weight:590!important;
 line-height:1.35;
}
.variant-page .nfq-record-actions{display:flex;align-items:center;gap:2px;margin-left:auto;flex:none}
.variant-page .nfq-record-actions .nfq-save-record{border-color:transparent!important;min-height:40px!important;padding:6px 10px!important;color:var(--nfq-ink-2)!important}
.variant-page .nfq-record-actions .nfq-save-record:hover{background:var(--nfq-sunken)!important;color:var(--nfq-ink)!important}
.variant-page .nfq-record-actions .nfq-save-record[aria-pressed="true"]{color:var(--nfq-accent-text)!important}
.variant-page .nfq-record-actions :deep(.nfq-geo-shortcut-trigger){width:40px;min-width:40px;height:40px;min-height:40px;border-color:transparent;color:var(--nfq-ink-2)}
.variant-page .nfq-record-actions :deep(.nfq-geo-shortcut-trigger:hover){background:var(--nfq-sunken);border-color:transparent}
@media(max-width:1150px){.variant-page .nfq-record-actions{margin:4px 0 0 -10px}}
.variant-page .nfq-save-record:hover{
 background:rgba(41,121,255,.055)!important;
 border-color:#98b9e6!important;
}
.variant-page :is(
 .discovery-info-button,.variant-filter-trigger,.nfq-saved-trigger,
 .discovery-clear,.nfq-save-record
):focus-visible,
.variant-page .nfq-dossier-navigation .nfq-dossier-jump a:focus-visible{
 outline:2px solid var(--nfq-brand)!important;
 outline-offset:2px!important;
}
@media(max-width:760px){
 .variant-page .record-rail .rail-topline{margin-bottom:6px}
 .variant-page .discovery-utility-row .record-total{
  flex:1 1 auto;
  text-align:right;
 }
 .variant-page .nfq-dossier-navigation .nfq-dossier-jump{
  gap:4px;
 }
 .variant-page .nfq-dossier-navigation .nfq-dossier-jump a{
  min-height:40px!important;
  padding:7px 5px!important;
  font-size:11px!important;
 }
}
@media(max-width:360px){
 .variant-page .discovery-utility-row .record-total{
  flex:1 1 100%;
  text-align:left;
 }
}

.nfq-print-preview{margin-top:12px;padding:14px;border:1px solid #aebdce;border-radius:4px}.nfq-print-preview pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;font-size:12px;line-height:1.6}.nfq-print-actions{display:flex;gap:8px;flex-wrap:wrap}
</style>

<style scoped>
.nfq-history-count{font-size:12px;color:var(--muted,var(--nfq-ink-2));margin:14px 0 6px}
.nfq-class-snapshot-review{color:var(--text-muted,var(--nfq-ink-3));font-size:11px;margin:6px 0 11px;line-height:1.55}
.nfq-class-snapshot-review summary{cursor:pointer;max-width:max-content;font-weight:650}
.nfq-class-snapshot-review summary:focus-visible{outline:2px solid currentColor;outline-offset:3px}
.nfq-class-snapshot-review p{margin:5px 0 0;max-width:72ch}
.nfq-history-timeline{margin:5px 0 0;padding:0}
.nfq-history-time{display:block;color:var(--nfq-ink-2);font-size:11px;font-variant-numeric:tabular-nums;font-weight:600;margin-bottom:3px}
.nfq-history-undated{margin-top:13px;border-top:1px solid var(--line,var(--nfq-line));padding-top:9px}
.nfq-history-undated-label{font-size:11px;color:var(--muted,var(--nfq-ink-2));font-weight:600;margin:0 0 4px}
.nfq-history-timeline li,.nfq-history-undated li{min-width:0;max-width:100%;overflow-wrap:anywhere}
@media(max-width:640px){.nfq-history-time{font-size:10.5px}}




/* 14H161: filters are a real right-column surface, NEVER a floating popup
   over the search input or first search result. The rail retains its scroll. */
@media(min-width:1001px){
 .variant-page .record-layout.nfq-filters-sidecar-open>.record-rail{
  grid-column:1;grid-row:1 / span 2;align-self:start;
 }
 .variant-page .record-layout.nfq-filters-sidecar-open>.record-content{
  grid-column:2;grid-row:2;min-width:0;
 }
 .variant-page .record-layout.nfq-filters-sidecar-open :deep(.variant-filter-panel.is-sidecar){
  grid-column:2;grid-row:1;min-width:0;
 }
}
/* Every action receives an actual grid cell. Batch lookup never floats over
   the first result or results count, including at 320px. */
.variant-page .record-rail .discovery-utility-row{
 display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr);
 grid-auto-flow:row;grid-auto-rows:minmax(40px,max-content);
 height:auto!important;max-height:none!important;min-height:85px!important;
 align-content:start;align-items:stretch;
 gap:5px 7px;margin:8px 0 10px;padding:0!important;overflow:visible!important;
}
.variant-page .record-rail .variant-filter-anchor,
.variant-page .record-rail .variant-filter-trigger,
.variant-page .record-rail .nfq-saved-trigger{
 width:100%;max-width:100%;min-width:0;
}
.variant-page .record-rail .discovery-utility-row .record-total{
 grid-column:1 / -1;justify-self:end;margin:0;
}
.variant-page .record-rail .discovery-utility-row :is(.variant-filter-anchor,.nfq-saved-trigger,.record-total){
 position:static!important;grid-row:auto;align-self:stretch;transform:none!important;margin-block:0!important;
}
.variant-page .record-rail .nfq-batch-toggle{white-space:normal;position:static!important;transform:none!important;align-self:stretch}
/* Batch lookup takes the full second row, so no button is left orphaned beside an empty cell.
   Signed in, My session is the fourth control: Batch lookup and My session share the second row (2×2). */
.variant-page .record-rail .discovery-utility-row .nfq-batch-toggle{grid-column:1 / -1}
.variant-page .record-rail .discovery-utility-row:has(.nfq-session-toggle) .nfq-batch-toggle{grid-column:auto}
@media(max-width:380px){
 .variant-page .record-rail .discovery-utility-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
 .variant-page .record-rail .discovery-utility-row .nfq-batch-toggle{font-size:11px!important}
}
</style>

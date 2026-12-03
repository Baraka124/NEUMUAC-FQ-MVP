<script setup lang="ts">
import {previewExport} from '../documents/preview';
import {computed,ref,watch,onUnmounted,nextTick} from 'vue';
import {t} from '../i18n';
import {useRoute,useRouter,RouterLink} from 'vue-router';
import {createReadOnlyRepository,readConfigFromEnvironment,variantDisplayName,type RealVariant} from '../services/liveVariants';
import {authController,authSessionProvider} from '../services/authSession';
import {pendingPairRestoration} from '../domain/pendingPairRestoration';
import {pairReadinessText,type PairReadiness} from '../domain/pairReadiness';
import {createLiveEvidenceSource,type LiveEvidenceReference} from '../services/liveEvidence';
import {pairRecordId,pairSelectionQuery} from '../domain/pairSelection';
import {safeResearchReturnPath,workspaceJourneyPath} from '../domain/researchJourney';
import ContextHelp from '../components/ContextHelp.vue';
import PairModulatorReview from '../components/PairModulatorReview.vue';
import GenotypeAnswer from '../components/GenotypeAnswer.vue';
import {resolveVariants} from '../services/variantResolve';
import GenotypeInterpretation from '../components/GenotypeInterpretation.vue';
import GenotypeCasePanel from '../components/GenotypeCasePanel.vue';
import ValidationStudy from '../components/ValidationStudy.vue';
import ResearchEvidenceIntelligence from '../components/ResearchEvidenceIntelligence.vue';
import DrugReferencePanel from '../components/DrugReferencePanel.vue';
import {portableComparisonLink} from '../domain/portableComparisonLink';
import {pairResearchMarkdown} from '../domain/pairResearchExport';

const route=useRoute(),router=useRouter();
const returnToVariant=computed(()=>safeResearchReturnPath(route.query.from,'variant'));
const comparisonReturn=computed(()=>workspaceJourneyPath('/genotype',{a:pairRecordId(route.query.a)||undefined,b:pairRecordId(route.query.b)||undefined,from:returnToVariant.value||undefined}));
const cfg=readConfigFromEnvironment();
const variants=cfg?createReadOnlyRepository(cfg,fetch,authSessionProvider):null;
const evidence=cfg?createLiveEvidenceSource(cfg):null;
type Slot=0|1;
type ReferenceState='idle'|'loading'|'loaded'|'error'|'unavailable';
const input=[ref(''),ref('')];
const chosen=[ref<RealVariant|null>(null),ref<RealVariant|null>(null)];
const results=[ref<readonly RealVariant[]>([]),ref<readonly RealVariant[]>([])];
// Names the catalogue search missed but the resolver found (CFTR2/ClinVar/legacy readings).
const foundVia=[ref<Readonly<Record<string,string>>>({}),ref<Readonly<Record<string,string>>>({})];
const citations=[ref<readonly LiveEvidenceReference[]>([]),ref<readonly LiveEvidenceReference[]>([])];
const pending=[ref(false),ref(false)];
const error=[ref(''),ref('')];
const referenceState=[ref<ReferenceState>('idle'),ref<ReferenceState>('idle')];
const showCitations=[ref(false),ref(false)];
const aborts:[AbortController|null,AbortController|null]=[null,null];
const restoreAborts:[AbortController|null,AbortController|null]=[null,null];
const citationAborts:[AbortController|null,AbortController|null]=[null,null];
const sequence=[0,0],restoreSequence=[0,0];
const debounce:[ReturnType<typeof setTimeout>|undefined,ReturnType<typeof setTimeout>|undefined]=[undefined,undefined];
const sameVariant=computed(()=>Boolean(chosen[0].value&&chosen[1].value&&chosen[0].value.id===chosen[1].value.id));
const hasPair=computed(()=>Boolean(chosen[0].value&&chosen[1].value));
const pairReadiness=ref<PairReadiness>('loading');
const shareNotice=ref('');
const canShare=computed(()=>Boolean(chosen[0].value&&chosen[1].value));
const canExport=computed(()=>canShare.value&&referenceState[0].value==='loaded'&&referenceState[1].value==='loaded');
const exportNotice=ref('');
function downloadResearchComparison():void{
 if(!canExport.value||!chosen[0].value||!chosen[1].value)return;
 const markdown=pairResearchMarkdown({
  first:chosen[0].value,second:chosen[1].value,
  firstReferences:citations[0].value,secondReferences:citations[1].value
 });
 if(markdown===null){exportNotice.value='The current reference records cannot be exported safely.';return;}
 previewExport({content:markdown,filename:'neumuacFQ-comparison-'+chosen[0].value.id+'-'+chosen[1].value.id+'.md',format:'md',kind:'Variant comparison'});
 exportNotice.value='Research record comparison exported. Sources have not been independently validated.';
}
async function copyComparisonLink():Promise<void>{
 const href=portableComparisonLink(chosen[0].value?.id,chosen[1].value?.id,window.location.href);
 if(!href||!navigator.clipboard?.writeText){shareNotice.value='A shareable comparison link is unavailable.';return;}
 try{
  await navigator.clipboard.writeText(href);
  shareNotice.value='Record comparison link copied. Opened records must be verified again.';
 }catch{shareNotice.value='The comparison link could not be copied. Clipboard access may be restricted.';}
}
watch([chosen[0],chosen[1]],()=>{shareNotice.value='';exportNotice.value='';pairReadiness.value='loading';});


function routeId(slot:Slot):string|null{return pairRecordId(route.query[slot===0?'a':'b']);}
function stopReads(slot:Slot){
 aborts[slot]?.abort();restoreAborts[slot]?.abort();citationAborts[slot]?.abort();
 clearTimeout(debounce[slot]);++sequence[slot];++restoreSequence[slot];
 pending[slot].value=false;
}
function resetReferences(slot:Slot){
 citations[slot].value=[];referenceState[slot].value='idle';showCitations[slot].value=false;
}
async function loadCitations(slot:Slot,id:string):Promise<void>{
 citationAborts[slot]?.abort();
 const controller=new AbortController();citationAborts[slot]=controller;
 citations[slot].value=[];
 if(!evidence){referenceState[slot].value='unavailable';return;}
 referenceState[slot].value='loading';
 try{
  const rows=await evidence.forVariant(id,controller.signal);
  if(!controller.signal.aborted&&chosen[slot].value?.id===id){
   citations[slot].value=rows;referenceState[slot].value='loaded';
  }
 }catch{
  if(!controller.signal.aborted&&chosen[slot].value?.id===id)referenceState[slot].value='error';
 }
}
async function restoreSlot(slot:Slot,id:string|null):Promise<void>{
 // Updating one pair member must not replace the other member or refetch its sources.
 if(id&&chosen[slot].value?.id===id)return;
 const wasSelected=Boolean(chosen[slot].value);
 stopReads(slot);resetReferences(slot);
 chosen[slot].value=null;results[slot].value=[];error[slot].value='';
 if(wasSelected)input[slot].value='';
 if(!id)return;
 if(!variants){error[slot].value='Live CFTR access is not configured.';return;}
 const controller=new AbortController();restoreAborts[slot]=controller;
 const run=++restoreSequence[slot];pending[slot].value=true;
 try{
  const record=await variants.get(id,controller.signal);
  if(controller.signal.aborted||run!==restoreSequence[slot])return;
  if(!record){error[slot].value=t('geno.notAccessible');return;}
  chosen[slot].value=record;input[slot].value=variantDisplayName(record);
  void loadCitations(slot,record.id);
 }catch{
  if(!controller.signal.aborted&&run===restoreSequence[slot])error[slot].value='Could not restore this variant.';
 }finally{
  if(run===restoreSequence[slot])pending[slot].value=false;
 }
}
async function lookup(slot:Slot):Promise<void>{
 aborts[slot]?.abort();const controller=new AbortController();aborts[slot]=controller;
 const run=++sequence[slot],q=input[slot].value.trim();
 results[slot].value=[];error[slot].value='';
 if(chosen[slot].value||!q){pending[slot].value=false;return;}
 if(!variants){error[slot].value='Live CFTR access is not configured.';return;}
 pending[slot].value=true;
 try{
  const page=await variants.list({query:q,page:0,signal:controller.signal});
  if(controller.signal.aborted||run!==sequence[slot]||q!==input[slot].value.trim())return;
  foundVia[slot].value={};
  if(page.records.length||!cfg||q.length<3){results[slot].value=page.records.slice(0,12);return;}
  // Nothing by name: resolve through the name index (legacy, HGVS, CFTR2 and ClinVar spellings).
  const [res]=await resolveVariants(cfg,[q],controller.signal).catch(()=>[]);
  const ids=(res?.matches??[]).slice(0,4);
  const recs=(await Promise.all(ids.map(m=>variants.get(String(m.variantId),controller.signal).catch(()=>null)))).filter((r):r is RealVariant=>Boolean(r));
  if(controller.signal.aborted||run!==sequence[slot])return;
  foundVia[slot].value=Object.fromEntries(ids.map(m=>[String(m.variantId),m.via[0]?`${({catalogue:'catalogue',cftr2:'CFTR2',clinvar:'ClinVar'} as Record<string,string>)[m.via[0].origin]} ${m.via[0].kind} name ${m.via[0].raw}`:'name index']));
  results[slot].value=recs;
 }catch{
  if(!controller.signal.aborted&&run===sequence[slot])error[slot].value='Variant search is unavailable.';
 }finally{if(run===sequence[slot])pending[slot].value=false;}
}
function retrySlot(slot:Slot):void{
 const id=routeId(slot);
 if(id)void restoreSlot(slot,id);
 else void lookup(slot);
}
function focusTherapyResults():void{
 const target=document.getElementById('pair-drugs-title');
 if(!target)return;
 const prefersReduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 target.scrollIntoView({behavior:prefersReduced?'auto':'smooth',block:'start'});
 target.focus({preventScroll:true});
}
function changed(slot:Slot){
 const hadRoute=routeId(slot)!==null;
 stopReads(slot);resetReferences(slot);
 chosen[slot].value=null;results[slot].value=[];error[slot].value='';
 if(hadRoute)void router.replace({path:'/genotype',query:pairSelectionQuery(route.query,slot,null)});
 debounce[slot]=setTimeout(()=>void lookup(slot),230);
}
async function select(slot:Slot,record:RealVariant):Promise<void>{
 stopReads(slot);resetReferences(slot);
 chosen[slot].value=record;input[slot].value=variantDisplayName(record);
 results[slot].value=[];error[slot].value='';
 void loadCitations(slot,record.id);
 await router.replace({path:'/genotype',query:pairSelectionQuery(route.query,slot,record.id)});
 if(chosen[0].value&&chosen[1].value){
  await nextTick();
  const target=document.getElementById('pair-drugs-title');
  if(target&&target.getBoundingClientRect().top>window.innerHeight-140)focusTherapyResults();
 }
}
async function clear(slot:Slot):Promise<void>{
 stopReads(slot);resetReferences(slot);
 chosen[slot].value=null;input[slot].value='';results[slot].value=[];error[slot].value='';
 await router.replace({path:'/genotype',query:pairSelectionQuery(route.query,slot,null)});
}
let initialRoute=true;
let previousIds:[string|null,string|null]=[null,null];
watch(()=>[routeId(0),routeId(1)] as const,([first,second])=>{
 // Do not interrupt the other input's in-flight search when its URL ID did not change.
 if(initialRoute||first!==previousIds[0])void restoreSlot(0,first);
 if(initialRoute||second!==previousIds[1])void restoreSlot(1,second);
 previousIds=[first,second];initialRoute=false;
},{immediate:true});
watch(()=>authController?.state.phase,phase=>{
 // A signed-in staff session may arrive after deep-link restoration attempted.
 // Retry only the missing members; never clear already restored research records.
 const ids=[routeId(0),routeId(1)] as const;
 const selected=[chosen[0].value?.id??null,chosen[1].value?.id??null] as const;
 for(const slot of pendingPairRestoration(ids,selected,phase,cfg?.accessMode)){
  const id=ids[slot];
  if(id)void restoreSlot(slot,id);
 }
});
onUnmounted(()=>{stopReads(0);stopReads(1);});
</script>

<template>
 <div class="page genotype-page nfq-science-ui">
  <header class="nfq-pair-heading">
   <h1>{{t('geno.title')}}</h1>
   <div class="nfq-pair-heading-actions"><button type="button" data-testid="comparison-copy-link" :disabled="!canShare" @click="copyComparisonLink">{{t('geno.copy')}}</button><button type="button" data-testid="comparison-download" :disabled="!canExport" @click="downloadResearchComparison">{{t('geno.download')}}</button>
   <ContextHelp :label="t('geno.about')" :title="t('geno.aboutTitle')">
    <p>{{t('geno.intro')}}</p>
    <p>{{t('geno.help')}}</p>
    <p>{{t('geno.refCounts')}}</p>
    <p>{{t('geno.mdExport')}}</p>
   </ContextHelp></div>
  </header>
  <nav v-if="returnToVariant" class="nfq-research-trail" :aria-label="t('geno.returnPath')"><RouterLink :to="returnToVariant" data-testid="comparison-context-return">{{t('geno.returnDossier')}}</RouterLink><span class="nfq-research-trail-current" aria-current="page">Variant comparison</span></nav>
  <p v-if="shareNotice" role="status" class="nfq-pair-copy-status">{{shareNotice}}</p>
  <p v-if="exportNotice" role="status" class="nfq-pair-copy-status">{{exportNotice}}</p>
  <div class="genotype-comparison">
   <section v-for="slot in [0,1] as const" :key="slot" class="genotype-locus" :aria-label="t('geno.slot',{n:slot+1})">
    <div class="genotype-topline">
     <span class="section-label">VARIANT {{slot+1}}</span>
     <button v-if="chosen[slot].value" type="button" @click="clear(slot)">{{t('geno.clear')}}</button>
    </div>
    <label :for="'genotype-search-'+slot">{{t('geno.search',{n:slot+1})}}</label>
    <input :id="'genotype-search-'+slot" v-model="input[slot].value" type="search" autocomplete="off" :placeholder="t('geno.searchPh')" @input="changed(slot)"/>
    <p v-if="pending[slot].value" role="status" class="nfq-pair-status">{{t('geno.retrieving')}}</p>
    <div v-if="error[slot].value" role="alert" class="nfq-pair-recovery"><span>{{error[slot].value}}</span><button type="button" @click="retrySlot(slot)">{{t('gi.retry')}}</button></div>
    <div v-if="results[slot].value.length&&!chosen[slot].value" class="genotype-suggestions">
     <button v-for="item in results[slot].value" :key="item.id" type="button" @click="select(slot,item)">
      <strong>{{variantDisplayName(item)}}</strong><span>{{item.proteinName||item.cdnaName||'Additional notation not recorded'}}</span>
      <small v-if="foundVia[slot].value[item.id]" class="nfq-pair-found-via" data-testid="genotype-found-via">Found via {{foundVia[slot].value[item.id]}}</small>
     </button>
    </div>
    <template v-if="chosen[slot].value">
     <h2>{{variantDisplayName(chosen[slot].value!)}}</h2>
     <dl class="genotype-fields">
      <div><dt>{{t('geno.protein')}}</dt><dd>{{chosen[slot].value!.proteinName||t('geno.notRecorded')}}</dd></div>
      <div><dt>cDNA</dt><dd>{{chosen[slot].value!.cdnaName||t('geno.notRecorded')}}</dd></div>
      <div><dt>{{t('geno.aliases')}}</dt><dd>{{chosen[slot].value!.aliases.join(', ')||t('geno.notRecorded')}}</dd></div>
     </dl>
     <RouterLink :to="{path:'/variants/'+chosen[slot].value!.id,query:comparisonReturn?{from:comparisonReturn}:{}}">{{t('geno.openRecord')}}</RouterLink>
     <section class="genotype-references">
      <button type="button" class="disclosure-button" :aria-expanded="showCitations[slot].value" @click="showCitations[slot].value=!showCitations[slot].value">
       <span>Recorded references{{referenceState[slot].value==='loaded'?' · '+citations[slot].value.length:''}}</span>
       <span aria-hidden="true">{{showCitations[slot].value?'−':'+'}}</span>
      </button>
      <div v-if="showCitations[slot].value">
       <p v-if="referenceState[slot].value==='loading'" role="status">{{t('geno.refLoading')}}</p>
       <p v-else-if="referenceState[slot].value==='error'" role="alert">{{t('geno.refError')}} <button type="button" class="nfq-pair-retry" @click="loadCitations(slot,chosen[slot].value!.id)">{{t('gi.retry')}}</button></p>
       <p v-else-if="referenceState[slot].value==='unavailable'" role="status">{{t('geno.refUnconfigured')}}</p>
       <p v-else-if="referenceState[slot].value==='loaded'&&!citations[slot].value.length">{{t('geno.refNone')}}</p>
       <ul v-else-if="referenceState[slot].value==='loaded'">
        <li v-for="item in citations[slot].value.slice(0,8)" :key="item.id"><a :href="item.url" target="_blank" rel="noopener noreferrer">{{item.title}} ↗</a></li>
       </ul>
       <RouterLink v-if="referenceState[slot].value==='loaded'&&citations[slot].value.length>8" :to="{path:'/evidence',query:{variant:chosen[slot].value!.id,...(comparisonReturn?{from:comparisonReturn}:{})}}">View all {{citations[slot].value.length}} recorded references →</RouterLink>
      </div>
     </section>
     <RouterLink class="nfq-pair-source-link" :to="{path:'/evidence',query:{variant:chosen[slot].value!.id,...(comparisonReturn?{from:comparisonReturn}:{})}}">{{t('geno.browse')}}</RouterLink>
    </template>
   </section>
  </div>
  <p v-if="sameVariant" role="status" class="nfq-pair-duplicate">{{t('geno.same')}}</p>
  <div v-if="hasPair" class="nfq-pair-ready" data-testid="pair-results-navigation">
   <span role="status" aria-live="polite" data-testid="pair-data-readiness">{{t('geno.both')}} <span class="nfq-pair-ready-sep" aria-hidden="true">·</span> {{pairReadinessText(pairReadiness)}}</span>
   <button type="button" aria-controls="pair-drugs-title" @click="focusTherapyResults">{{t('geno.viewTherapy')}}</button>
  </div>
  <GenotypeAnswer v-if="chosen[0].value&&chosen[1].value" :first="chosen[0].value.id" :second="chosen[1].value.id"/>
  <GenotypeInterpretation v-if="chosen[0].value&&chosen[1].value" :first-id="chosen[0].value.id" :second-id="chosen[1].value.id"/>
  <GenotypeCasePanel :first-id="chosen[0].value?.id??null" :second-id="chosen[1].value?.id??null"/>
  <ValidationStudy v-if="chosen[0].value&&chosen[1].value" :first-id="Number(chosen[0].value.id)" :second-id="Number(chosen[1].value.id)"/>
  <PairModulatorReview v-if="chosen[0].value&&chosen[1].value" :key="chosen[0].value.id+'-'+chosen[1].value.id" :first="chosen[0].value" :second="chosen[1].value" @phase-change="pairReadiness=$event"/>
  <details v-if="chosen[0].value&&chosen[1].value" class="nfq-pair-evidence-intelligence"
    data-testid="pair-research-evidence">
    <summary>{{t('geno.examine')}}</summary>
    <p>{{t('geno.noPhase')}}</p>
    <div class="nfq-pair-evidence-intelligence-content">
     <ResearchEvidenceIntelligence :key="'first-'+chosen[0].value.id"
      :variant-id="chosen[0].value.id" :variant-name="variantDisplayName(chosen[0].value)"/>
     <ResearchEvidenceIntelligence v-if="chosen[1].value.id!==chosen[0].value.id"
      :key="'second-'+chosen[1].value.id"
      :variant-id="chosen[1].value.id" :variant-name="variantDisplayName(chosen[1].value)"/>
    </div>
   </details>
  <DrugReferencePanel v-if="chosen[0].value&&chosen[1].value"/>
 </div>
</template>

<style scoped>
.nfq-pair-heading-actions{display:inline-flex;gap:10px;align-items:center;flex:0 0 auto}
.nfq-pair-heading-actions button{font:inherit;font-size:12px;font-weight:600;color:var(--nfq-success);background:transparent;border:1px solid var(--nfq-line-strong);border-radius:6px;min-height:40px;padding:7px 11px;cursor:pointer}
.nfq-pair-heading-actions button:disabled{opacity:.5;cursor:not-allowed}
.nfq-pair-heading-actions button:focus-visible{outline:2px solid var(--nfq-success);outline-offset:3px}
.nfq-pair-copy-status{color:var(--nfq-ink-3);font-size:12px;margin:0 0 12px}
.nfq-pair-ready{display:flex;flex-wrap:wrap;gap:.45rem 1rem;align-items:center;justify-content:space-between;padding:.65rem 0;margin:.5rem 0;border-top:1px solid var(--border,var(--nfq-line));border-bottom:1px solid var(--border,var(--nfq-line));font-size:.79rem}
.nfq-pair-ready-sep{margin:0 .15rem;color:var(--text-muted,var(--nfq-ink-3))}
.nfq-pair-ready button,.nfq-pair-recovery button{font:inherit;font-size:.74rem;border:1px solid var(--border,var(--nfq-line));border-radius:6px;background:transparent;color:inherit;padding:.35rem .65rem;cursor:pointer}
.nfq-pair-ready button:focus-visible,.nfq-pair-recovery button:focus-visible{outline:2px solid currentColor;outline-offset:3px}
.nfq-pair-recovery{display:flex;align-items:center;flex-wrap:wrap;gap:.4rem .75rem;font-size:.79rem;line-height:1.45;color:var(--text-muted,var(--nfq-ink-3));margin:.5rem 0}
@media(max-width:1020px){.genotype-page .nfq-pair-heading{flex-wrap:wrap;min-width:0}.genotype-page .nfq-pair-heading > *{min-width:0;max-width:100%}.genotype-page .nfq-pair-heading-actions{flex:1 1 100%;min-width:0;width:100%;max-width:100%;flex-wrap:wrap;justify-content:flex-start}.genotype-page .nfq-pair-heading-actions button{max-width:100%;white-space:normal;overflow-wrap:anywhere}}
@media(max-width:560px){.genotype-page .nfq-pair-heading{display:flex;flex-wrap:wrap;min-width:0}.nfq-pair-heading h1{min-width:0}.nfq-pair-heading-actions{flex:1 1 100%;width:100%;max-width:100%;min-width:0;margin-left:0;justify-content:flex-end;flex-wrap:wrap;box-sizing:border-box}.nfq-pair-heading-actions button{max-width:100%;font-size:11px;padding:7px 9px;white-space:normal;overflow-wrap:anywhere}}

/* 14H137C4: keep scientific comparison actions intrinsically sized.
   No full-width toolbar buttons or hidden actions on phones. */
.genotype-page .nfq-pair-heading{
 gap:8px 16px;
 min-width:0;
}
.genotype-page .nfq-pair-heading-actions{
 display:flex;
 align-items:center;
 justify-content:flex-end;
 flex:0 1 auto;
 flex-wrap:wrap;
 gap:6px;
 min-width:0;
 width:auto;
 max-width:100%;
 margin-left:auto;
}
.genotype-page .nfq-pair-heading-actions button{
 display:inline-flex;
 align-items:center;
 justify-content:center;
 flex:0 0 auto;
 width:auto;
 max-width:100%;
 min-height:40px;
 padding:7px 11px;
 border:1px solid var(--nfq-line-strong);
 border-radius:6px;
 background:transparent;
 color:var(--nfq-accent-text);
 box-shadow:none;
 font:inherit;
 font-size:11.5px;
 font-weight:590;
 line-height:1.35;
 white-space:normal;
 overflow-wrap:anywhere;
}
.genotype-page .nfq-pair-heading-actions button:hover:not(:disabled){
 background:rgba(41,121,255,.06);
 border-color:#96b8e4;
}
.genotype-page .nfq-pair-heading-actions button:focus-visible{
 outline:2px solid var(--nfq-brand);
 outline-offset:2px;
}
.genotype-page :is(.nfq-pair-ready button,.nfq-pair-recovery button){
 min-height:40px;
 padding:7px 10px;
 border-radius:6px;
 background:transparent;
 box-shadow:none;
}
@media(max-width:1020px){
 .genotype-page .nfq-pair-heading{
  flex-wrap:wrap;
  align-items:flex-start;
 }
 .genotype-page .nfq-pair-heading-actions{
  flex:0 1 auto;
  width:auto;
  max-width:100%;
  justify-content:flex-start;
  margin-left:0;
 }
}
@media(max-width:560px){
 .genotype-page .nfq-pair-heading-actions{
  flex:0 1 100%;
  width:auto;
  max-width:100%;
  justify-content:flex-start;
  gap:6px;
 }
 .genotype-page .nfq-pair-heading-actions button{
  padding:7px 9px;
  font-size:11px;
 }
}


.nfq-pair-evidence-intelligence{margin:12px 0 14px;font-size:12px;color:var(--text-muted,var(--nfq-ink-3))}
.nfq-pair-evidence-intelligence>summary{cursor:pointer;padding:8px 0;font-size:12px;font-weight:620;color:var(--text,var(--nfq-accent-deep))}
.nfq-pair-evidence-intelligence>summary:focus-visible{outline:2px solid #2877dc;outline-offset:2px}
.nfq-pair-evidence-intelligence>p{margin:3px 0 7px;font-size:11px;line-height:1.5}
.nfq-pair-evidence-intelligence-content{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 28px}
@media(max-width:800px){.nfq-pair-evidence-intelligence-content{grid-template-columns:1fr}}
</style>

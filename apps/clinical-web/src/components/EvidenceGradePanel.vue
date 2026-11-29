<script setup lang="ts">
import {computed,ref,watch} from 'vue';
import ContextHelp from './ContextHelp.vue';
import {authController} from '../services/authSession';
import {configuredEvidencePubTypeClient,EvidenceGradeError} from '../services/evidencePubTypes';
import {BASIS_LABEL,DESIGN_LABEL,GRADE_LABEL,classifyEvidence,type EvidenceClassification} from '../domain/evidenceGrade';
import type {LiveEvidenceReference} from '../services/liveEvidence';

const props=defineProps<{item:LiveEvidenceReference;pubmedTypes?:readonly string[]|null}>();
const recorded=ref<EvidenceClassification|null>(null);
const status=ref<{kind:'idle'|'saving'|'saved'|'error';message?:string}>({kind:'idle'});
watch(()=>props.item.id,()=>{recorded.value=null;status.value={kind:'idle'};});

const current=computed(()=>recorded.value??props.item.classification??null);
// What NCBI types would produce under the same rubric, before anything is stored.
const preview=computed(()=>props.pubmedTypes?.length?classifyEvidence({
 studyType:null,publicationTypes:props.pubmedTypes,category:props.item.category,type:props.item.type,title:props.item.title
}):null);
const signedIn=computed(()=>authController?.state.phase==='signed-in');
const canRecord=computed(()=>!!preview.value&&preview.value.basis==='pubmed_pubtype'&&signedIn.value&&
 !(current.value?.basis==='pubmed_pubtype'&&current.value.design===preview.value.design));

async function record(){
 const client=configuredEvidencePubTypeClient(authController);
 if(!client||!props.pubmedTypes?.length){status.value={kind:'error',message:'Sign in with a research account to record publication types.'};return;}
 status.value={kind:'saving'};
 try{
  recorded.value=await client.record(props.item.id,props.pubmedTypes);
  status.value={kind:'saved'};
 }catch(error){
  status.value={kind:'error',message:error instanceof EvidenceGradeError?error.message:'The grading service did not answer.'};
 }
}
</script>

<template>
 <section class="nfq-evidence-grade-panel" aria-label="Study-design grade" data-testid="evidence-grade-panel">
  <div class="nfq-evidence-section-heading">
   <h3>Study-design grade</h3>
   <ContextHelp label="About the study-design grade" title="Rubric evidence-design-v1">
    <p>The grade is the starting level of the study design in the evidence hierarchy (as in GRADE): randomised trials start high; systematic reviews, clinical trials and observational studies moderate; case reports, laboratory functional studies and narrative reviews low; editorials and letters very low.</p>
    <p>It does not appraise risk of bias, precision or the paper's conclusions. Journal impact factor and the recorded quality score do not influence it. A reference whose design cannot be established is shown as such, not as weak evidence.</p>
   </ContextHelp>
  </div>
  <p v-if="current" class="nfq-evidence-grade-line">
   <span class="nfq-evidence-grade" :data-grade="current.grade">{{GRADE_LABEL[current.grade]}}</span>
   <span>{{DESIGN_LABEL[current.design]}}</span>
   <small>From {{BASIS_LABEL[current.basis]}} · {{current.ruleVersion}}</small>
  </p>
  <p v-else class="nfq-evidence-caution">This reference has not been graded yet.</p>
  <p v-if="current&&current.grade==='ungraded'&&!preview" class="nfq-evidence-caution">Check the PubMed publication types below to establish the design.</p>
  <div v-if="preview" class="nfq-evidence-grade-preview" role="status">
   <template v-if="preview.basis==='pubmed_pubtype'">
    <span>NCBI types indicate <strong>{{DESIGN_LABEL[preview.design]}}</strong> → <span class="nfq-evidence-grade" :data-grade="preview.grade">{{GRADE_LABEL[preview.grade]}}</span></span>
    <button v-if="canRecord" type="button" :disabled="status.kind==='saving'" data-testid="evidence-grade-record" @click="record">{{status.kind==='saving'?'Recording…':'Record these types for grading'}}</button>
    <small v-else-if="!signedIn">Signed-in research members can record these types so the grade is stored for everyone.</small>
   </template>
   <span v-else>The NCBI types returned do not establish a study design under this rubric.</span>
  </div>
  <p v-if="status.kind==='saved'" role="status" class="nfq-evidence-grade-saved">Recorded. The stored grade now uses NCBI publication types.</p>
  <p v-else-if="status.kind==='error'" role="alert" class="nfq-evidence-caution">{{status.message}}</p>
 </section>
</template>

<style scoped>
.nfq-evidence-grade-panel{padding-top:14px;margin-top:17px;border-top:1px solid var(--nfq-line)}
.nfq-evidence-grade-line,.nfq-evidence-grade-preview{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:8px 0}
.nfq-evidence-grade-line small,.nfq-evidence-grade-preview small{color:var(--nfq-ink-3)}
.nfq-evidence-grade-saved{color:var(--nfq-success)}
.nfq-evidence-grade{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:650;letter-spacing:.02em;border:1px solid var(--nfq-line);background:var(--nfq-sunken);color:var(--nfq-ink-2)}
.nfq-evidence-grade[data-grade="high"]{background:var(--nfq-success-soft);color:var(--nfq-success);border-color:transparent}
.nfq-evidence-grade[data-grade="moderate"]{background:var(--nfq-accent-soft);color:var(--nfq-accent-text);border-color:transparent}
.nfq-evidence-grade[data-grade="low"]{background:var(--nfq-warning-soft);color:var(--nfq-warning);border-color:transparent}
.nfq-evidence-grade[data-grade="very_low"]{background:var(--nfq-danger-soft);color:var(--nfq-danger);border-color:transparent}
</style>

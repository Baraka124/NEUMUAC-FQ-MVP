<script setup lang="ts">
// The answer a clinician looks for first: disease liability (CFTR2), ClinVar classification,
// recorded functional class and modulator status — each with its source and date.
import {computed} from 'vue';
import type {ScientificDossier} from '../services/scientificDossier';
import {CONCORDANCE_TEXT,cftr2Tone,clinvarTone,shortDate,sourceConcordance,stars} from '../domain/sourceVerdict';

const props=defineProps<{dossier:ScientificDossier|null;loading:boolean;recordedClass:string|null}>();
const d=computed(()=>props.dossier);
const notInCftr2=computed(()=>d.value?.cftr2Status==='not_in_cftr2');
// The CFTR2 tile only carries a CFTR2 value when the official list is its source.
const determination=computed(()=>notInCftr2.value?null:d.value?.recordedDetermination??null);
const cftr2Label=computed(()=>notInCftr2.value?'Not in CFTR2':!determination.value||determination.value==='No interpretation available'?'Not interpreted':determination.value);
const concordance=computed(()=>{
 if(!d.value)return null;
 if(notInCftr2.value)return d.value.clinvarSignificance&&!/^not provided/i.test(d.value.clinvarSignificance)
  ?{tone:'neutral' as const,text:'Not in CFTR2; ClinVar is the only official classification.'}
  :{tone:'attention' as const,text:'No official classification found in CFTR2 or ClinVar.'};
 return CONCORDANCE_TEXT[sourceConcordance(determination.value,d.value.clinvarSignificance)];
});
const clinvarUrl=computed(()=>d.value?.clinvarVariationId?'https://www.ncbi.nlm.nih.gov/clinvar/variation/'+d.value.clinvarVariationId+'/':null);
const classLabel=computed(()=>d.value?.functionalClass||props.recordedClass||null);
</script>

<template>
 <section class="nfq-verdict" aria-label="Variant verdict across sources" data-testid="variant-verdict">
  <div class="nfq-verdict-grid">
   <div class="nfq-verdict-tile" data-source="cftr2">
    <p class="nfq-verdict-source">CFTR2</p>
    <p class="nfq-verdict-value" :data-tone="cftr2Tone(determination)" data-testid="verdict-cftr2">
     <span class="nfq-verdict-dot" aria-hidden="true"></span>{{loading&&!d?'Loading…':cftr2Label}}
    </p>
    <p v-if="notInCftr2" class="nfq-verdict-sub" data-testid="verdict-cftr2-note"><span>Not listed in the CFTR2 variant list</span>
     <span v-if="d?.recordedDetermination&&d.recordedDetermination!=='No interpretation available'">Catalogue value "{{d.recordedDetermination}}" has no recorded source</span></p>
    <p v-else class="nfq-verdict-sub"><span>Disease liability</span><span v-if="d?.cftr2Release">Release {{shortDate(d.cftr2Release)}}</span>
     <span v-if="d?.cftr2Status==='matches_official'" class="nfq-verdict-ok">✓ Matches official CFTR2 list</span></p>
   </div>
   <div class="nfq-verdict-tile" data-source="clinvar">
    <p class="nfq-verdict-source">ClinVar</p>
    <p class="nfq-verdict-value" :data-tone="clinvarTone(d?.clinvarSignificance)" data-testid="verdict-clinvar">
     <span class="nfq-verdict-dot" aria-hidden="true"></span>{{loading&&!d?'Loading…':d?.clinvarSignificance??'No record'}}
    </p>
    <p class="nfq-verdict-sub">
     <span v-if="d?.clinvarStars!==null&&d?.clinvarStars!==undefined" class="nfq-verdict-stars" :aria-label="d.clinvarStars+' of 4 review stars'">{{stars(d.clinvarStars)}}</span>
     <span v-if="d?.clinvarReviewStatus">{{d.clinvarReviewStatus}}</span>
     <span v-if="d?.clinvarLastEvaluated">Evaluated {{shortDate(d.clinvarLastEvaluated)}}</span>
     <a v-if="clinvarUrl" :href="clinvarUrl" target="_blank" rel="noopener noreferrer">{{d?.clinvarId}}</a>
    </p>
   </div>
   <div class="nfq-verdict-tile" data-source="class">
    <p class="nfq-verdict-source">CFTR class</p>
    <p class="nfq-verdict-value" data-tone="none" data-testid="verdict-class">{{classLabel??'Not recorded'}}</p>
    <p class="nfq-verdict-sub"><slot name="class-note">Mechanism class (I–VI)</slot></p>
   </div>
   <div class="nfq-verdict-tile nfq-verdict-modulators" data-source="modulators">
    <p class="nfq-verdict-source">Modulators</p>
    <slot name="modulators"><p class="nfq-verdict-sub">No recorded response</p></slot>
   </div>
  </div>
  <div class="nfq-verdict-foot">
  <p v-if="concordance" class="nfq-verdict-concordance" :data-tone="concordance.tone" data-testid="verdict-concordance">
   <svg v-if="concordance.tone==='ok'" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
   <svg v-else-if="concordance.tone==='attention'" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 2.5l6 11H2z M8 6.5v3.5 M8 12v.01" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
   {{concordance.text}}
  </p>
  <slot name="actions"/>
  </div>
 </section>
</template>

<style scoped>
.nfq-verdict{margin:18px 0 6px}
.nfq-verdict-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid var(--nfq-line);border-radius:12px;background:var(--nfq-paper);overflow:hidden}
.nfq-verdict-tile{padding:14px 16px 13px;min-width:0}
.nfq-verdict-tile+.nfq-verdict-tile{border-left:1px solid var(--nfq-line)}
.nfq-verdict-source{margin:0 0 6px;font-size:10.5px;font-weight:650;letter-spacing:.07em;text-transform:uppercase;color:var(--nfq-ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nfq-verdict-source span{font-weight:500;letter-spacing:.02em;text-transform:none}
.nfq-verdict-value{display:flex;align-items:center;gap:8px;margin:0;font-size:16px;font-weight:650;line-height:1.25;color:var(--nfq-ink);overflow-wrap:anywhere}
.nfq-verdict-dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--nfq-ink-3)}
.nfq-verdict-value[data-tone="causing"] .nfq-verdict-dot{background:var(--nfq-danger)}
.nfq-verdict-value[data-tone="varying"] .nfq-verdict-dot,.nfq-verdict-value[data-tone="uncertain"] .nfq-verdict-dot{background:var(--nfq-warning)}
.nfq-verdict-value[data-tone="benign"] .nfq-verdict-dot{background:var(--nfq-success)}
.nfq-verdict-value[data-tone="none"] .nfq-verdict-dot{display:none}
.nfq-verdict-sub{display:flex;flex-direction:column;gap:2px;margin:6px 0 0;font-size:12px;color:var(--nfq-ink-3)}
.nfq-verdict-sub a{align-self:flex-start;color:var(--nfq-accent-text);font-weight:600}
.nfq-verdict-ok{color:var(--nfq-success)}
.nfq-verdict-stars{color:var(--nfq-warning);letter-spacing:1px}
.nfq-verdict-modulators :slotted(.nfq-dossier-classification-strip){display:flex;flex-direction:column;align-items:flex-start;gap:4px;margin:0;padding:0;border:0;background:none}
.nfq-verdict-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;margin-top:10px}
.nfq-verdict-concordance{display:flex;align-items:center;gap:6px;margin:0 2px;font-size:12.5px;color:var(--nfq-ink-3)}
.nfq-verdict-concordance[data-tone="ok"]{color:var(--nfq-success)}
.nfq-verdict-concordance[data-tone="attention"]{color:var(--nfq-warning)}
@media (max-width:900px){
 .nfq-verdict-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
 .nfq-verdict-tile:nth-child(3){border-left:0}
 .nfq-verdict-tile:nth-child(n+3){border-top:1px solid var(--nfq-line)}
}
</style>

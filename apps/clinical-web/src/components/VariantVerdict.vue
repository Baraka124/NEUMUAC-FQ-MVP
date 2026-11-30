<script setup lang="ts">
// Three witnesses side by side — the catalogue, CFTR2 and ClinVar — none of them master.
// A status line says whether they agree; source changes over time are listed with dates.
import {computed,onBeforeUnmount,ref,watch} from 'vue';
import type {ScientificDossier} from '../services/scientificDossier';
import {configuredVariantSourcesClient,type SourceStatus,type VariantSources} from '../services/variantSources';
import {shortDate,stars} from '../domain/sourceVerdict';

const props=defineProps<{variantId:number|null;dossier:ScientificDossier|null;loading:boolean;recordedClass:string|null}>();
const client=configuredVariantSourcesClient();
const sources=ref<VariantSources|null>(null);
const state=ref<'idle'|'loading'|'ready'|'error'>('idle');
const showHistory=ref(false);
let abort:AbortController|null=null;

async function load(id:number|null){
 abort?.abort();sources.value=null;showHistory.value=false;
 if(!client||!id){state.value='idle';return;}
 abort=new AbortController();state.value='loading';
 try{sources.value=await client.get(id,abort.signal);state.value='ready';}
 catch{if(!abort.signal.aborted)state.value='error';}
}
watch(()=>props.variantId,id=>load(id),{immediate:true});
onBeforeUnmount(()=>abort?.abort());

const STATUS:Record<SourceStatus,{tone:'ok'|'attention'|'neutral';text:string}>={
 all_agree:{tone:'ok',text:'Your catalogue, CFTR2 and ClinVar agree.'},
 official_only:{tone:'neutral',text:'Official sources interpret this variant; your catalogue has no interpretation.'},
 catalogue_only:{tone:'attention',text:'Only your catalogue interprets this variant. No CFTR2 or ClinVar classification supports it.'},
 sources_disagree:{tone:'attention',text:'Sources disagree: one says disease-causing, another benign. Curator review needed.'},
 official_uncertain:{tone:'neutral',text:'Official sources report uncertain or conflicting significance.'},
 no_interpretation:{tone:'neutral',text:'No source interprets this variant yet.'}
};
const s=computed(()=>sources.value);
const status=computed(()=>s.value?STATUS[s.value.status]:null);
const clinvarUrl=computed(()=>s.value?.clinvar.variationId?'https://www.ncbi.nlm.nih.gov/clinvar/variation/'+s.value.clinvar.variationId+'/':null);
const classLabel=computed(()=>props.dossier?.functionalClass||props.recordedClass||null);
const cftr2Changed=computed(()=>!!s.value?.cftr2.previousValue&&s.value.cftr2.previousValue!==s.value.cftr2.value);
const CHANGE_TEXT:Record<string,string>={added:'added',removed:'removed',reclassified:'reclassified',review_changed:'review status changed'};
const changes=computed(()=>s.value?.changes??[]);
const catalogueOrigin=computed(()=>s.value?.catalogue.origin==='matches_cftr2'?'Matches CFTR2':s.value?.catalogue.origin==='submitted'?'Entered in catalogue · no official source':'');
const pending=computed(()=>state.value==='loading'||(props.loading&&!s.value));
</script>

<template>
 <section class="nfq-verdict" aria-label="Variant classification across sources" data-testid="variant-verdict">
  <div class="nfq-verdict-grid">
   <div class="nfq-verdict-tile" data-source="catalogue">
    <p class="nfq-verdict-source">Your catalogue</p>
    <p class="nfq-verdict-value" :data-tone="s?.catalogue.tone??'none'" data-testid="verdict-catalogue">
     <span class="nfq-verdict-dot" aria-hidden="true"></span>{{pending?'Loading…':s?.catalogue.value&&s.catalogue.value!=='No interpretation available'?s.catalogue.value:'Not interpreted'}}
    </p>
    <p v-if="catalogueOrigin" class="nfq-verdict-sub" :data-origin="s?.catalogue.origin">{{catalogueOrigin}}</p>
   </div>
   <div class="nfq-verdict-tile" data-source="cftr2">
    <p class="nfq-verdict-source">CFTR2</p>
    <p class="nfq-verdict-value" :data-tone="s?.cftr2.tone??'none'" data-testid="verdict-cftr2">
     <span class="nfq-verdict-dot" aria-hidden="true"></span>{{pending?'Loading…':!s?'Unavailable':!s.cftr2.listed?'Not listed':s.cftr2.value==='No interpretation available'?'Not interpreted':s.cftr2.value}}
    </p>
    <p class="nfq-verdict-sub">
     <span v-if="s?.cftr2.release">Release {{shortDate(s.cftr2.release)}}</span>
     <span v-if="s?.cftr2.alleles">{{s.cftr2.alleles.toLocaleString('en-GB')}} alleles reported</span>
     <span v-if="cftr2Changed" class="nfq-verdict-changed">Was “{{s?.cftr2.previousValue}}” in {{shortDate(s?.cftr2.previousRelease)}}</span>
     <span v-else-if="s?.cftr2.newInRelease" class="nfq-verdict-changed">New in this release</span>
    </p>
   </div>
   <div class="nfq-verdict-tile" data-source="clinvar">
    <p class="nfq-verdict-source">ClinVar</p>
    <p class="nfq-verdict-value" :data-tone="s?.clinvar.tone??'none'" data-testid="verdict-clinvar">
     <span class="nfq-verdict-dot" aria-hidden="true"></span>{{pending?'Loading…':!s?'Unavailable':!s.clinvar.listed?'No record':s.clinvar.value??'No classification'}}
    </p>
    <p class="nfq-verdict-sub">
     <span v-if="s?.clinvar.stars!==null&&s?.clinvar.stars!==undefined" class="nfq-verdict-stars" :aria-label="s.clinvar.stars+' of 4 review stars'">{{stars(s.clinvar.stars)}}</span>
     <span v-if="s?.clinvar.reviewStatus">{{s.clinvar.reviewStatus}}</span>
     <a v-if="clinvarUrl" :href="clinvarUrl" target="_blank" rel="noopener noreferrer">{{s?.clinvar.accession}}</a>
    </p>
   </div>
  </div>
  <div class="nfq-verdict-row2">
   <div class="nfq-verdict-mini" data-source="class">
    <span class="nfq-verdict-source">CFTR class</span>
    <strong data-testid="verdict-class">{{classLabel??'Not recorded'}}</strong>
   </div>
   <div class="nfq-verdict-mini nfq-verdict-modulators" data-source="modulators">
    <span class="nfq-verdict-source">Modulators</span>
    <slot name="modulators"><span class="nfq-verdict-sub">No recorded response</span></slot>
   </div>
  </div>
  <div class="nfq-verdict-foot">
   <p v-if="status" class="nfq-verdict-concordance" :data-tone="status.tone" :data-status="s?.status" data-testid="verdict-concordance">
    <svg v-if="status.tone==='ok'" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
    <svg v-else-if="status.tone==='attention'" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 2.5l6 11H2z M8 6.5v3.5 M8 12v.01" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
    {{status.text}}
   </p>
   <p v-else-if="state==='error'" class="nfq-verdict-concordance" data-tone="neutral">Source comparison unavailable right now.</p>
   <button v-if="changes.length" type="button" class="nfq-verdict-history-btn" :aria-expanded="showHistory" data-testid="verdict-history-toggle" @click="showHistory=!showHistory">
    Source history ({{changes.length}})
   </button>
   <slot name="actions"/>
  </div>
  <ol v-if="showHistory&&changes.length" class="nfq-verdict-history" data-testid="verdict-history">
   <li v-for="(c,i) in changes" :key="i">
    <span class="nfq-verdict-history-date">{{shortDate(c.toSnapshot)}}</span>
    <span>{{c.source==='cftr2'?'CFTR2':'ClinVar'}} {{CHANGE_TEXT[c.kind]}}<template v-if="c.kind==='reclassified'||c.kind==='review_changed'">: {{c.from??'—'}} → {{c.to??'—'}}</template><template v-else-if="c.kind==='added'&&c.to"> as {{c.to}}</template><template v-else-if="c.kind==='removed'&&c.from"> (was {{c.from}})</template></span>
   </li>
  </ol>
 </section>
</template>

<style scoped>
.nfq-verdict{margin:18px 0 6px}
.nfq-verdict-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--nfq-line);border-radius:12px;background:var(--nfq-paper);overflow:hidden}
.nfq-verdict-tile{padding:14px 16px 13px;min-width:0}
.nfq-verdict-tile+.nfq-verdict-tile{border-left:1px solid var(--nfq-line)}
.nfq-verdict-source{margin:0 0 6px;font-size:10.5px;font-weight:650;letter-spacing:.07em;text-transform:uppercase;color:var(--nfq-ink-3)}
.nfq-verdict-value{display:flex;align-items:center;gap:8px;margin:0;font-size:16px;font-weight:650;line-height:1.25;color:var(--nfq-ink);overflow-wrap:anywhere}
.nfq-verdict-dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--nfq-ink-3)}
.nfq-verdict-value[data-tone="causing"] .nfq-verdict-dot{background:var(--nfq-danger)}
.nfq-verdict-value[data-tone="varying"] .nfq-verdict-dot,.nfq-verdict-value[data-tone="uncertain"] .nfq-verdict-dot{background:var(--nfq-warning)}
.nfq-verdict-value[data-tone="benign"] .nfq-verdict-dot{background:var(--nfq-success)}
.nfq-verdict-value[data-tone="none"] .nfq-verdict-dot{display:none}
.nfq-verdict-sub{display:flex;flex-direction:column;gap:2px;margin:6px 0 0;font-size:12px;color:var(--nfq-ink-3)}
.nfq-verdict-sub[data-origin="submitted"]{color:var(--nfq-warning)}
.nfq-verdict-sub a{align-self:flex-start;color:var(--nfq-accent-text);font-weight:600}
.nfq-verdict-stars{color:var(--nfq-warning);letter-spacing:1px}
.nfq-verdict-changed{color:var(--nfq-accent-text);font-weight:600}
.nfq-verdict-row2{display:flex;flex-wrap:wrap;gap:8px 28px;align-items:flex-start;padding:10px 4px 0}
.nfq-verdict-mini{display:flex;align-items:baseline;gap:10px;min-width:0}
.nfq-verdict-mini .nfq-verdict-source{margin:0}
.nfq-verdict-mini strong{font-size:14px}
.nfq-verdict-modulators :slotted(.nfq-dossier-classification-strip){display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;margin:0;padding:0;border:0;background:none}
.nfq-verdict-foot{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:12px}
.nfq-verdict-foot>.nfq-verdict-concordance{flex:1 1 260px;min-width:0;margin-right:4px}
.nfq-verdict-concordance{display:flex;align-items:center;gap:6px;margin:0 2px;font-size:12.5px;color:var(--nfq-ink-3);flex:1 1 280px}
.nfq-verdict-concordance[data-tone="ok"]{color:var(--nfq-success)}
.nfq-verdict-concordance[data-tone="attention"]{color:var(--nfq-warning)}
.nfq-verdict-history-btn{font:inherit;font-size:12.5px;min-height:40px;padding:6px 10px;border:1px solid var(--nfq-line-strong);border-radius:8px;background:transparent;color:var(--nfq-ink-2);cursor:pointer}
.nfq-verdict-history{list-style:none;margin:10px 0 0;padding:10px 14px;border:1px solid var(--nfq-line);border-radius:10px;background:var(--nfq-sunken);font-size:12.5px;color:var(--nfq-ink-2)}
.nfq-verdict-history li{display:flex;gap:12px;padding:3px 0}
.nfq-verdict-history-date{flex:none;width:92px;color:var(--nfq-ink-3)}
@media (max-width:700px){
 .nfq-verdict-grid{grid-template-columns:1fr}
 .nfq-verdict-tile+.nfq-verdict-tile{border-left:0;border-top:1px solid var(--nfq-line)}
}
</style>

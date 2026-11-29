<script setup lang="ts">
import {computed,onUnmounted,ref,watch} from 'vue';
import {dateTime,locale,t} from '../i18n';
import type {MessageKey} from '../i18n/messages';
import {authSessionProvider} from '../services/authSession';
import {configuredGenotypeInterpretationClient,GenotypeInterpretationError,type GenotypeVerdict,type InterpretedAllele} from '../services/genotypeInterpretation';

const props=defineProps<{firstId:string;secondId:string}>();
const emit=defineEmits<{(e:'verdict',v:GenotypeVerdict|null):void}>();
const client=configuredGenotypeInterpretationClient(async()=>(await authSessionProvider?.getAccessToken())??null);
const state=ref<'loading'|'ready'|'error'|'unavailable'>(client?'loading':'unavailable');
const verdict=ref<GenotypeVerdict|null>(null);
const message=ref('');
let controller:AbortController|null=null;

async function load(){
 if(!client){state.value='unavailable';return;}
 controller?.abort();controller=new AbortController();
 const signal=controller.signal;
 state.value='loading';verdict.value=null;emit('verdict',null);
 try{
  const v=await client.interpret(props.firstId,props.secondId,signal);
  if(signal.aborted)return;
  verdict.value=v;state.value='ready';emit('verdict',v);
 }catch(error){
  if(signal.aborted)return;
  message.value=error instanceof GenotypeInterpretationError&&locale.value==='en'?error.message:t('gi.failed');
  state.value='error';
 }
}
watch(()=>[props.firstId,props.secondId],load,{immediate:true});
onUnmounted(()=>controller?.abort());

const CLASS_TOKEN:Record<string,string>={I:'i',II:'ii',III:'iii',IV:'iv',V:'v',VI:'vi'};
const classKey=(a:InterpretedAllele)=>CLASS_TOKEN[a.functionalClass]??'';
const name=(a:InterpretedAllele)=>a.legacyName||a.proteinName||'Variant '+a.id;
const tone=computed(()=>({eti_candidate:'success',eti_confirm:'warning',alyftrek_only:'accent',alternative:'accent',none:'danger'} as const)[verdict.value?.category??'none']);
const words=(s:string,kind:'pred'|'tier')=>{if(!s)return t('gi.notRecorded');const k=(kind+'.'+s) as MessageKey;const v=t(k);return v===k?s.replace(/_/g,' '):v;};
const verdictLabel=computed(()=>verdict.value?t(('cat.'+verdict.value.category) as MessageKey):'');
const dominant=computed(()=>verdict.value?verdict.value.alleles[verdict.value.dominantAllele-1]:null);
const responsive=computed(()=>verdict.value&&verdict.value.responsiveAllele?verdict.value.alleles[verdict.value.responsiveAllele-1]:null);
const cautions=computed(()=>{
 const v=verdict.value;if(!v)return [] as string[];
 const out:string[]=[];
 if(v.flags.eligibilityUncertain)out.push(t('gi.cUncertain',{who:v.flags.eti1Unknown&&v.flags.eti2Unknown?t('gi.both'):v.flags.eti1Unknown?name(v.alleles[0]):name(v.alleles[1])}));
 if(v.flags.hasExceptionalClassI)out.push(t('gi.cExceptional'));
 if(v.flags.alyftrekExpansionMutation)out.push(t('gi.cExpansion'));
 if(v.flags.etiMismatch)out.push(t('gi.cMismatch'));
 if(v.regimens.some(r=>r.eligible&&r.requiresMdtConfirmation))out.push(t('gi.cMdt',{list:v.regimens.filter(r=>r.eligible&&r.requiresMdtConfirmation).map(r=>r.name).join(', ')}));
 return out;
});
const computedAt=computed(()=>verdict.value?dateTime(verdict.value.computedAt):'');
</script>

<template>
 <section class="nfq-gi" aria-labelledby="nfq-gi-title" data-testid="genotype-interpretation">
  <header class="nfq-gi-head">
   <h2 id="nfq-gi-title">{{t('gi.title')}}</h2>
   <span v-if="verdict" class="nfq-gi-version" :title="t('gi.versionTitle')">{{t('gi.version',{v:verdict.ruleVersion})}}</span>
  </header>
  <p v-if="state==='loading'" role="status" class="nfq-gi-muted">{{t('gi.loading')}}</p>
  <p v-else-if="state==='unavailable'" role="status" class="nfq-gi-muted">{{t('gi.unconfigured')}}</p>
  <div v-else-if="state==='error'" role="alert" class="nfq-gi-muted">{{message}} <button type="button" class="nfq-gi-retry" @click="load">{{t('gi.retry')}}</button></div>
  <template v-else-if="verdict">
   <p class="nfq-gi-verdict" :data-tone="tone" data-testid="genotype-verdict-label">{{verdictLabel}}</p>
   <div class="nfq-gi-alleles">
    <div v-for="(a,i) in verdict.alleles" :key="i" class="nfq-gi-allele">
     <span class="nfq-gi-slot">{{t('gi.allele',{n:i+1})}}</span>
     <strong>{{name(a)}}</strong>
     <span class="nfq-gi-class" :data-class="classKey(a)">{{a.functionalClass?t('gi.class',{c:a.functionalClass}):t('gi.classMissing')}}<template v-if="a.classSubtype&&a.classSubtype!=='standard'&&a.classSubtype!=='true'"> · {{a.classSubtype}}</template></span>
     <dl>
      <div><dt>ETI</dt><dd>{{words(a.etiPrediction,'pred')}}<span v-if="a.etiEvidenceTier"> · {{words(a.etiEvidenceTier,'tier')}}</span><span v-if="a.onOriginalEtiLabelList"> · {{t('gi.onLabel')}}</span></dd></div>
      <div><dt>Alyftrek</dt><dd>{{words(a.alyftrekPrediction,'pred')}}<span v-if="a.alyftrekEvidenceTier"> · {{words(a.alyftrekEvidenceTier,'tier')}}</span></dd></div>
     </dl>
    </div>
   </div>
   <table class="nfq-gi-table">
    <caption>{{t('gi.matches')}}</caption>
    <thead><tr><th scope="col">{{t('gi.regimen')}}</th><th scope="col">{{t('gi.ruleMatch')}}</th><th scope="col">{{t('gi.mdt')}}</th></tr></thead>
    <tbody>
     <tr v-for="r in verdict.regimens" :key="r.name" :data-eligible="r.eligible">
      <th scope="row">{{r.name}}</th>
      <td>{{r.eligible?t('gi.match'):t('gi.noMatch')}}</td>
      <td>{{r.eligible?(r.requiresMdtConfirmation?t('gi.required'):t('gi.notRequired')):'—'}}</td>
     </tr>
    </tbody>
   </table>
   <dl class="nfq-gi-facts">
    <div><dt>{{t('gi.dominant')}}</dt><dd>{{dominant?name(dominant)+(dominant.functionalClass?' ('+t('gi.class',{c:dominant.functionalClass})+')':''):'—'}}</dd></div>
    <div><dt>{{t('gi.responsive')}}</dt><dd>{{responsive?name(responsive)+' ('+t('gi.etiResponsive')+')':t('gi.noneResponsive')}}</dd></div>
   </dl>
   <ul v-if="cautions.length" class="nfq-gi-cautions">
    <li v-for="c in cautions" :key="c">{{c}}</li>
   </ul>
   <p class="nfq-gi-report"><router-link :to="{path:'/genotype/report',query:{a:firstId,b:secondId}}" data-testid="genotype-report-link">{{t('gi.report')}}</router-link></p>
   <p class="nfq-gi-notice">{{t('gi.notice')}} {{t('gi.trans')}} {{t('gi.computed',{when:computedAt})}}</p>
  </template>
 </section>
</template>

<style scoped>
.nfq-gi{border:1px solid var(--nfq-line);border-radius:10px;background:var(--nfq-paper);padding:18px 20px;margin:16px 0;color:var(--nfq-ink)}
.nfq-gi-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px 16px}
.nfq-gi-head h2{margin:0;font-size:18px}
.nfq-gi-version{font-size:12px;color:var(--nfq-ink-3)}
.nfq-gi-muted{color:var(--nfq-ink-3);font-size:14px}
.nfq-gi-retry{font:inherit;font-size:13px;border:1px solid var(--nfq-line-strong);border-radius:6px;background:transparent;color:inherit;padding:4px 10px;cursor:pointer}
.nfq-gi-verdict{font-size:20px;font-weight:700;margin:14px 0;padding:10px 14px;border-radius:8px;border-left:4px solid}
.nfq-gi-verdict[data-tone="success"]{color:var(--nfq-success);background:var(--nfq-success-soft);border-color:var(--nfq-success)}
.nfq-gi-verdict[data-tone="warning"]{color:var(--nfq-warning);background:var(--nfq-warning-soft);border-color:var(--nfq-warning)}
.nfq-gi-verdict[data-tone="accent"]{color:var(--nfq-accent-text);background:var(--nfq-accent-soft);border-color:var(--nfq-brand)}
.nfq-gi-verdict[data-tone="danger"]{color:var(--nfq-danger);background:var(--nfq-danger-soft);border-color:var(--nfq-danger)}
.nfq-gi-alleles{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin-bottom:14px}
.nfq-gi-allele{border:1px solid var(--nfq-line);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:4px}
.nfq-gi-slot{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--nfq-ink-3)}
.nfq-gi-allele strong{font-size:16px}
.nfq-gi-class{align-self:flex-start;font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;color:var(--nfq-ink-2);background:var(--nfq-sunken)}
.nfq-gi-class[data-class="i"]{color:var(--nfq-class-i);background:var(--nfq-class-i-soft)}
.nfq-gi-class[data-class="ii"]{color:var(--nfq-class-ii);background:var(--nfq-class-ii-soft)}
.nfq-gi-class[data-class="iii"]{color:var(--nfq-class-iii);background:var(--nfq-class-iii-soft)}
.nfq-gi-class[data-class="iv"]{color:var(--nfq-class-iv);background:var(--nfq-class-iv-soft)}
.nfq-gi-class[data-class="v"]{color:var(--nfq-class-v);background:var(--nfq-class-v-soft)}
.nfq-gi-class[data-class="vi"]{color:var(--nfq-class-vi);background:var(--nfq-class-vi-soft)}
.nfq-gi-allele dl,.nfq-gi-facts{margin:0;display:grid;gap:4px}
.nfq-gi-allele dl div,.nfq-gi-facts div{display:flex;gap:8px;font-size:13px}
.nfq-gi dt{color:var(--nfq-ink-3);min-width:76px}
.nfq-gi dd{margin:0}
.nfq-gi-facts{margin:12px 0}
.nfq-gi-facts dt{min-width:190px}
.nfq-gi-table{width:100%;border-collapse:collapse;font-size:14px}
.nfq-gi-table caption{text-align:left;font-size:12px;color:var(--nfq-ink-3);padding-bottom:6px}
.nfq-gi-table th,.nfq-gi-table td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--nfq-line)}
.nfq-gi-table thead th{font-size:12px;color:var(--nfq-ink-3);font-weight:600}
.nfq-gi-table tr[data-eligible="true"] td:nth-child(2){color:var(--nfq-success);font-weight:600}
.nfq-gi-table tr[data-eligible="false"]{color:var(--nfq-ink-3)}
.nfq-gi-cautions{margin:8px 0;padding-left:18px;font-size:13px;color:var(--nfq-warning)}
.nfq-gi-cautions li{margin:3px 0}
.nfq-gi-report{margin:12px 0 0;font-size:14px}.nfq-gi-report a{color:var(--nfq-accent-text);font-weight:600}
.nfq-gi-notice{font-size:12px;color:var(--nfq-ink-3);margin:10px 0 0}
@media(max-width:560px){.nfq-gi{padding:14px}.nfq-gi-facts div{flex-direction:column;gap:0}.nfq-gi-facts dt{min-width:0}}
</style>

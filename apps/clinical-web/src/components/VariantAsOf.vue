<script setup lang="ts">
// What the platform said about this variant at a chosen moment: catalogue version, CFTR2 release
// and ClinVar snapshot held then. Answers are reproducible from these versions.
import {computed,ref} from 'vue';
import {configuredReproducibility,fetchVariantAsOf,versionsLine,type VariantAsOf} from '../services/dataVersions';

const props=defineProps<{variantId:string|number}>();
const config=configuredReproducibility();
const today=new Date().toISOString().slice(0,10);
const date=ref(today);
const result=ref<VariantAsOf|null>(null);
const state=ref<'idle'|'loading'|'ready'|'error'>('idle');
const FIELDS:readonly [string,string][]=[['finalDetermination','Determination'],['cftrClass','CFTR class'],['proteinName','Protein'],['cdnaName','cDNA'],
 ['etiPrediction','ETI prediction'],['alyftrekPrediction','Vanza/teza/deu prediction'],['clinvarSignificance','ClinVar (catalogue copy)']];
const rows=computed(()=>result.value?.catalogue.recorded?FIELDS.map(([k,l])=>[l,String(result.value!.catalogue.recorded?result.value!.catalogue.content[k]??'—':'—')]):[]);
async function load(){
 if(!config)return;state.value='loading';
 const at=date.value===today?new Date():new Date(date.value+'T23:59:59Z');
 try{result.value=await fetchVariantAsOf(config,props.variantId,at);state.value='ready';}catch{state.value='error';}
}
const fmt=(iso:string)=>{const d=new Date(iso);return Number.isNaN(d.getTime())?iso:d.toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'});};
</script>

<template>
 <details class="nfq-asof" data-testid="variant-as-of" @toggle="($event.target as HTMLDetailsElement).open&&!result&&load()">
  <summary>Record as of a date</summary>
  <p class="nfq-asof-muted">What neumuacFQ held for this variant at a chosen moment: the catalogue version, the CFTR2 release and the ClinVar snapshot then in use.</p>
  <form class="nfq-asof-form" @submit.prevent="load">
   <label :for="'nfq-asof-'+variantId">As of</label>
   <input :id="'nfq-asof-'+variantId" v-model="date" type="date" :max="today"/>
   <button type="submit">Show</button>
  </form>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-asof-muted">Loading…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-asof-muted">The record history could not be loaded.</p>
  <template v-else-if="result">
   <p class="nfq-asof-line" data-testid="variant-as-of-versions">{{versionsLine(result.versions)||'No data versions were held at that moment.'}}</p>
   <p v-if="!result.catalogue.recorded" class="nfq-asof-muted">{{result.catalogue.note}}</p>
   <template v-else>
    <p class="nfq-asof-muted">Catalogue version {{result.catalogue.version}} · since {{fmt(result.catalogue.since)}} · {{result.catalogue.reason}}</p>
    <dl class="nfq-asof-dl"><div v-for="[l,v] in rows" :key="l"><dt>{{l}}</dt><dd>{{v}}</dd></div></dl>
   </template>
   <dl class="nfq-asof-dl">
    <div><dt>CFTR2</dt><dd>{{result.cftr2.listed?result.cftr2.determination:(result.cftr2.release?'Not listed':'No CFTR2 release held')}}</dd></div>
    <div><dt>ClinVar</dt><dd>{{result.clinvar.listed?result.clinvar.classification+(result.clinvar.stars!==null?' · '+result.clinvar.stars+'★':''):(result.clinvar.snapshot?'Not in ClinVar':'No ClinVar snapshot held')}}</dd></div>
   </dl>
  </template>
 </details>
</template>

<style scoped>
.nfq-asof{border:1px solid var(--nfq-line);border-radius:10px;background:var(--nfq-paper);padding:10px 16px;margin:16px 0;color:var(--nfq-ink)}
.nfq-asof summary{cursor:pointer;font-weight:650;min-height:32px;display:flex;align-items:center}
.nfq-asof-muted{margin:6px 0 0;font-size:13px;color:var(--nfq-ink-3);line-height:1.45}
.nfq-asof-line{margin:10px 0 0;font-size:13px;font-weight:600;color:var(--nfq-ink-2)}
.nfq-asof-form{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px;font-size:13px}
.nfq-asof-form input{font:inherit;min-height:40px;padding:4px 10px;border:1px solid var(--nfq-line-strong);border-radius:8px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-asof-form button{font:inherit;font-weight:600;min-height:40px;padding:4px 14px;border-radius:8px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink);cursor:pointer}
.nfq-asof-dl{display:grid;gap:4px;margin:8px 0 0}
.nfq-asof-dl div{display:grid;grid-template-columns:180px 1fr;gap:8px;font-size:13px}
.nfq-asof-dl dt{color:var(--nfq-ink-3)}
.nfq-asof-dl dd{margin:0}
</style>

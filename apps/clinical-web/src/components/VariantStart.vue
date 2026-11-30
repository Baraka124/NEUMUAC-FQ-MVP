<script setup lang="ts">
// What the empty record panel offers: try a name in any notation, or go straight to a task.
import {RouterLink} from 'vue-router';
const emit=defineEmits<{pick:[term:string];batch:[]}>();
// Each notation the search understands, on real catalogue variants.
const EXAMPLES:readonly [string,string][]=[['F508del','Legacy name'],['p.Gly542Ter','Protein, current HGVS'],['c.3909C>G','cDNA'],
 ['ΔF508','Old delta notation'],['3849+10kbC>T','Legacy intronic'],['W1282*','Stop with *']];
</script>

<template>
 <div class="nfq-start" data-testid="variant-start">
  <p class="nfq-start-lead">Type a name in any notation. These all work:</p>
  <ul class="nfq-start-examples">
   <li v-for="[t,k] in EXAMPLES" :key="t"><button type="button" :data-testid="'variant-start-'+t" @click="emit('pick',t)"><code>{{t}}</code><small>{{k}}</small></button></li>
  </ul>
  <p class="nfq-start-lead">Or start from a task:</p>
  <div class="nfq-start-tasks">
   <RouterLink to="/genotype"><strong>Genotype answer</strong><span>Two alleles: EU and FDA modulator labels, trials, PDF</span></RouterLink>
   <button type="button" @click="emit('batch')"><strong>Batch lookup</strong><span>Paste a list of variants from a report</span></button>
   <RouterLink to="/quality"><strong>Quality</strong><span>How the catalogue compares with CFTR2 and ClinVar</span></RouterLink>
  </div>
 </div>
</template>

<style scoped>
.nfq-start{margin-top:22px;display:grid;gap:10px}
.nfq-start-lead{margin:0;font-size:13px;color:var(--nfq-ink-3)}
.nfq-start-examples{list-style:none;margin:0 0 8px;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.nfq-start-examples button{display:inline-flex;align-items:baseline;gap:8px;min-height:40px;padding:6px 12px;border:1px solid var(--nfq-line-strong);border-radius:999px;background:var(--nfq-paper);color:var(--nfq-ink);font:inherit;cursor:pointer}
.nfq-start-examples button:hover,.nfq-start-examples button:focus-visible{border-color:var(--nfq-brand)}
.nfq-start-examples code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;font-weight:600;color:var(--nfq-accent-text)}
.nfq-start-examples small{font-size:11.5px;color:var(--nfq-ink-3)}
.nfq-start-tasks{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}
.nfq-start-tasks>*{display:grid;gap:4px;text-align:left;padding:12px 14px;border:1px solid var(--nfq-line);border-radius:10px;background:var(--nfq-paper);color:var(--nfq-ink);font:inherit;text-decoration:none;cursor:pointer}
.nfq-start-tasks>*:hover,.nfq-start-tasks>*:focus-visible{border-color:var(--nfq-brand)}
.nfq-start-tasks strong{font-size:14px;color:var(--nfq-accent-text)}
.nfq-start-tasks span{font-size:12.5px;color:var(--nfq-ink-3);line-height:1.4}
</style>

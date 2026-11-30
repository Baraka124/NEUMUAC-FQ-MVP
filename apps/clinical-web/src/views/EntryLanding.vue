<script setup lang="ts">
// The public front door: say what the platform does, let people search straight away, and show
// tonight's measured quality instead of claims.
import {computed,onMounted,ref} from 'vue';
import {RouterLink,useRouter} from 'vue-router';
import ResearchAccessPanel from '../components/ResearchAccessPanel.vue';
import lockup from '../assets/brand/neumuacfq-lockup.png';
import {configuredQuality,pct,type QualitySnapshot} from '../services/quality';

const router=useRouter();
const loginOpen=ref(false);
const query=ref('');
const q=ref<QualitySnapshot|null>(null);
const load=configuredQuality();
onMounted(async()=>{if(load){try{q.value=await load();}catch{q.value=null;}}});
const day=(iso:string|undefined|null)=>{if(!iso)return '';const d=new Date(iso.length===10?iso+'T00:00:00Z':iso);
 return Number.isNaN(d.getTime())?iso:d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});};
const measured=computed(()=>q.value?new Date(q.value.takenAt).toLocaleDateString('en-GB',{day:'numeric',month:'long'}):'');
function search(){const t=query.value.trim();void router.push(t?{path:'/variants',query:{q:t}}:'/variants');}
const EXAMPLES=['F508del','p.Gly542Ter','c.3909C>G','ΔF508'];
</script>

<template>
  <div class="nfq-portal-landing nfq-entry-surface">
    <header class="nfq-portal-masthead">
      <RouterLink to="/" class="nfq-portal-brand" aria-label="neumuacFQ home">
        <img :src="lockup" alt="neumuacFQ · CFTR evidence, connected." width="646" height="160"/>
      </RouterLink>
      <div class="nfq-portal-masthead-right">
        <RouterLink to="/verify" class="nfq-portal-header-quiet">Verify a PDF</RouterLink>
        <button type="button" class="nfq-portal-header-link" :aria-expanded="loginOpen" aria-controls="nfq-portal-account" @click="loginOpen=!loginOpen">{{loginOpen?'Research tools':'Sign in'}} <span aria-hidden="true">→</span></button>
      </div>
    </header>

    <main id="main" tabindex="-1" class="nfq-portal-content">
      <div class="nfq-portal-layout" :class="{'nfq-portal-layout-auth':loginOpen}">
        <section class="nfq-portal-intro" aria-labelledby="nfq-entry-heading">
          <p class="nfq-portal-kicker">CFTR VARIANT EVIDENCE</p>
          <h1 id="nfq-entry-heading">CFTR variant research</h1>
          <p class="nfq-portal-description">Search a variant in any notation and see it against CFTR2, ClinVar, the EU and FDA modulator labels and the latest literature, with every source dated.</p>

          <form class="nfq-portal-search" role="search" @submit.prevent="search">
            <label for="nfq-portal-q" class="nfq-sr-only">Search a CFTR variant</label>
            <input id="nfq-portal-q" v-model="query" type="search" autocomplete="off" spellcheck="false" placeholder="F508del, p.Gly542Ter, c.3909C>G…"/>
            <button type="submit">Search</button>
          </form>
          <p class="nfq-portal-try">Try
            <template v-for="(x,i) in EXAMPLES" :key="x"><RouterLink :to="{path:'/variants',query:{q:x}}">{{x}}</RouterLink><template v-if="i<EXAMPLES.length-1"> · </template></template>
          </p>

          <div class="nfq-portal-actions" aria-label="Choose how to enter">
            <RouterLink to="/workspace" class="nfq-portal-enter">
              <span>Explore public research</span>
              <svg viewBox="0 0 24 24" aria-hidden="true" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
            </RouterLink>
            <RouterLink to="/genotype" class="nfq-portal-secondary">Genotype answer <span aria-hidden="true">→</span></RouterLink>
          </div>
          <p class="nfq-portal-access-note">Public research is available without an account.</p>
        </section>

        <section v-if="loginOpen" id="nfq-portal-account" class="nfq-portal-account nfq-portal-login-card" aria-labelledby="nfq-portal-account-title">
          <ResearchAccessPanel id-prefix="entry-account" heading-id="nfq-portal-account-title" @close="loginOpen=false"/>
        </section>
        <aside v-else class="nfq-portal-proof" aria-labelledby="nfq-portal-proof-title" data-testid="entry-proof">
          <p class="nfq-portal-kicker">MEASURED{{measured?' '+measured.toUpperCase():' NIGHTLY'}}</p>
          <h2 id="nfq-portal-proof-title">The catalogue, checked every night</h2>
          <dl v-if="q">
            <div><dt>Agreement with CFTR2 and ClinVar</dt><dd>{{pct(q.sources.agree,q.sources.comparable)}}%<small>{{q.sources.agree.toLocaleString('en-GB')}} of {{q.sources.comparable.toLocaleString('en-GB')}} comparable variants</small></dd></div>
            <div><dt>Variant names that resolve</dt><dd>{{q.benchmark.passed}} / {{q.benchmark.total}}<small>Every name CFTR2 gives its 100 most common variants</small></dd></div>
            <div><dt>Variants in the catalogue</dt><dd>{{q.sources.variants.toLocaleString('en-GB')}}<small v-if="q.versions">CFTR2 {{day(q.versions.cftr2?.release)}} · ClinVar {{day(q.versions.clinvar?.snapshot)}}</small></dd></div>
          </dl>
          <p v-else class="nfq-portal-proof-wait">Agreement with CFTR2 and ClinVar, name resolution and data versions are measured by the database every night.</p>
          <RouterLink to="/quality" class="nfq-portal-proof-link">How it is measured <span aria-hidden="true">→</span></RouterLink>
        </aside>
      </div>

      <nav class="nfq-portal-index" aria-labelledby="nfq-portal-index-heading">
        <div class="nfq-portal-index-top">
          <p class="nfq-portal-kicker">WORKSPACE DIRECTORY</p>
          <h2 id="nfq-portal-index-heading">Research tools</h2>
        </div>
        <div class="nfq-portal-index-grid">
          <RouterLink to="/variants" class="nfq-portal-index-link"><span><strong>Variant records</strong><small>Any notation, official verdicts side by side, literature and record history</small></span></RouterLink>
          <RouterLink to="/genotype" class="nfq-portal-index-link"><span><strong>Genotype answer</strong><small>Two alleles: EU and FDA modulator labels, trials and a PDF</small></span></RouterLink>
          <RouterLink to="/evidence" class="nfq-portal-index-link"><span><strong>Scientific references</strong><small>Graded by study design, checked against the indexed abstract</small></span></RouterLink>
          <RouterLink to="/geography" class="nfq-portal-index-link"><span><strong>Geographic atlas</strong><small>Spain-first regional map of recorded variants</small></span></RouterLink>
          <RouterLink to="/quality" class="nfq-portal-index-link"><span><strong>Quality and validation</strong><small>Nightly measurement and a validation report</small></span></RouterLink>
        </div>
      </nav>

      <div class="nfq-portal-research-notice" role="note">
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M12 10.5v6M12 7.5h.01" stroke-linecap="round"/></svg>
        <p>For research and clinical review. Classifications and label rules are shown with their sources; they are not a prescription or an independent clinical assessment.</p>
      </div>
    </main>

    <footer class="nfq-portal-footer">
      <span>neumuacFQ · CFTR research</span>
      <span><RouterLink to="/request-access">Request research access</RouterLink></span>
    </footer>
  </div>
</template>

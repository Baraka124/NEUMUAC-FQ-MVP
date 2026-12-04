<script setup lang="ts">
// The public front door: say what the platform does, let people search straight away, and show
// tonight's measured quality instead of claims.
import {computed,onMounted,ref} from 'vue';
import {RouterLink,useRouter} from 'vue-router';
import lockup from '../assets/brand/neumuacfq-lockup-light.png';
import mark from '../assets/brand/neumuacfq-mark.png';
import lockupInk from '../assets/brand/neumuacfq-lockup.png';
import BetaBadge from '../components/BetaBadge.vue';
import NavGlyph from '../components/NavGlyph.vue';
import {configuredGenotypeAnswer,REGIMEN_SHORT,type GenotypeAnswer,type LabelStatus,type RegimenId} from '../services/genotypeAnswer';
import {configuredEsFinancing,snsLine,type EsFinancing} from '../services/esFinancing';
import {configuredQuality,pct,type QualitySnapshot} from '../services/quality';

const router=useRouter();
const query=ref('');
const q=ref<QualitySnapshot|null>(null);
const load=configuredQuality();
onMounted(async()=>{if(load){try{q.value=await load();}catch{q.value=null;}}});
// A real genotype answer, computed by the database as the page loads (F508del / G551D): the
// product itself, not a picture of it. If it cannot be fetched the section is simply not shown.
const EXAMPLE={a:18,b:20};
const example=ref<GenotypeAnswer|null>(null);
const sns=ref<ReadonlyMap<RegimenId,EsFinancing>|null>(null);
const loadAnswer=configuredGenotypeAnswer(),loadSns=configuredEsFinancing();
onMounted(()=>{
 if(loadAnswer)void loadAnswer(EXAMPLE.a,EXAMPLE.b).then(g=>{example.value=g;}).catch(()=>{});
 if(loadSns)void loadSns().then(m=>{sns.value=m;}).catch(()=>{});
});
const CHIP:Record<LabelStatus,{t:string;tone:string}>={eligible:{t:'Within the label',tone:'yes'},not_eligible:{t:'Outside the label',tone:'no'},undetermined:{t:'Cannot be decided',tone:'maybe'},check:{t:'Check the label',tone:'maybe'}};
function snsChip(id:RegimenId,eu:LabelStatus){const f=sns.value?.get(id);if(!f)return null;const l=snsLine(f,eu);
 return {tone:l.tone,t:l.tone==='yes'?'Financed · '+f.ages:l.tone==='no'?'Not financed':'Follows the EU decision'};}
// The landing shows what the platform is built from and how fresh it is; the answers themselves
// (verdicts, label eligibility, literature) are inside the platform.
const sources=computed(()=>{const v=q.value?.versions;if(!v)return [];return [
 {name:'CFTR2',what:'Variant interpretations',when:v.cftr2?'Release '+day(v.cftr2.release):'—'},
 {name:'ClinVar',what:'Clinical significance',when:v.clinvar?'Snapshot '+day(v.clinvar.snapshot):'—'},
 {name:'FDA',what:'Modulator label, Table 6',when:v.fdaTable6?'Revision '+v.fdaTable6:'—'},
 {name:'PubMed',what:'Literature watch',when:v.literature?'Read to '+day(v.literature.to):'—'},
];});
const catalogueVersion=computed(()=>q.value?.versions?.catalogue?.version??null);

const day=(iso:string|undefined|null)=>{if(!iso)return '';const d=new Date(iso.length===10?iso+'T00:00:00Z':iso);
 return Number.isNaN(d.getTime())?iso:d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});};
const measured=computed(()=>q.value?new Date(q.value.takenAt).toLocaleDateString('en-GB',{day:'numeric',month:'long'}):'');
function search(){const t=query.value.trim();void router.push(t?{path:'/variants',query:{q:t}}:'/variants');}
const EXAMPLES=['F508del','p.Gly542Ter','c.3909C>G','ΔF508'];
const TOOLS=[
 {to:'/variants',name:'Variant records',text:'Any notation, official verdicts side by side, literature and record history'},
 {to:'/genotype',name:'Genotype answer',text:'Two alleles: EU and FDA labels, Spain\'s financing, trials and a PDF'},
 {to:'/evidence',name:'Scientific references',text:'Graded by study design, checked against the indexed abstract'},
 {to:'/geography',name:'Geographic atlas',text:'Spain-first regional map of recorded variants'},
 {to:'/quality',name:'Quality and validation',text:'Nightly measurement and a validation report'},
] as const;
</script>

<template>
  <div class="nfq-portal-landing nfq-entry-surface nfq-l2">
    <div class="nfq-l2-hero">
      <div class="nfq-l3-atmos" aria-hidden="true">
        <svg viewBox="0 0 1440 760" preserveAspectRatio="xMidYMid slice" focusable="false">
          <g fill="none" stroke-linecap="round">
            <path class="sw1" d="M-40 640C260 600 420 420 700 400s520 80 800-160"/>
            <path class="sw2" d="M-40 680C300 650 460 470 740 452s500 60 760-170"/>
            <path class="sw1" d="M-40 720C340 700 500 520 780 504s480 40 720-180"/>
            <path class="sw2" d="M620 760C760 600 900 520 1080 500s260-40 400-140"/>
          </g>
        </svg>
      </div>
      <header class="nfq-portal-masthead">
        <div class="nfq-brand-row">
          <RouterLink to="/" class="nfq-portal-brand" aria-label="neumuacFQ home">
            <picture>
              <source media="(max-width:420px)" :srcset="mark"/>
              <img :src="lockup" alt="neumuacFQ · Precision medicine" width="1234" height="156"/>
            </picture>
          </RouterLink>
          <BetaBadge tone="dark"/>
        </div>
        <div class="nfq-portal-masthead-right">
          <RouterLink to="/verify" class="nfq-portal-header-quiet">Verify a PDF</RouterLink>
          <RouterLink to="/sign-in" class="nfq-portal-header-link" data-testid="entry-sign-in">Sign in <span aria-hidden="true">→</span></RouterLink>
        </div>
      </header>

      <main id="main" tabindex="-1" class="nfq-portal-content">
        <div class="nfq-portal-layout" >
          <section class="nfq-portal-intro" aria-labelledby="nfq-entry-heading">
            <p class="nfq-portal-kicker">CFTR VARIANT EVIDENCE</p>
            <h1 id="nfq-entry-heading">Every CFTR variant.<br/><span>Every source, dated.</span></h1>
            <p class="nfq-portal-description">Search a variant in any notation and see it against CFTR2, ClinVar, the EU and FDA modulator labels and the latest literature.</p>

            <form class="nfq-portal-search" role="search" @submit.prevent="search">
              <label for="nfq-portal-q" class="nfq-sr-only">Search a CFTR variant</label>
              <svg class="nfq-l2-search-icon" viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
              <input id="nfq-portal-q" v-model="query" type="search" autocomplete="off" spellcheck="false" placeholder="F508del, p.Gly542Ter…"/>
              <button type="submit">Search</button>
            </form>
            <p class="nfq-portal-try">Try
              <template v-for="x in EXAMPLES" :key="x"><RouterLink :to="{path:'/variants',query:{q:x}}">{{x}}</RouterLink></template>
            </p>

            <div class="nfq-portal-actions" aria-label="Choose how to enter">
              <RouterLink to="/workspace" class="nfq-portal-enter">
                <span>Explore public research</span>
                <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
              </RouterLink>
              <span class="nfq-portal-access-note">No account needed to explore. Neumología staff can <RouterLink to="/sign-in">sign in with neumDESK</RouterLink>.</span>
            </div>
          </section>

          
          <aside class="nfq-l2-card" aria-labelledby="nfq-l2-card-title" data-testid="entry-sources">
            <div class="nfq-l2-card-top">
              <p class="nfq-l2-live"><span aria-hidden="true"></span>{{measured?'Checked '+measured:'Checked nightly'}}</p>
              <p class="nfq-l2-card-kind">{{catalogueVersion?'Catalogue version '+catalogueVersion:'Catalogue'}}</p>
            </div>
            <h2 id="nfq-l2-card-title">Built from official sources</h2>
            <ul v-if="sources.length" class="nfq-l2-sources">
              <li v-for="x in sources" :key="x.name"><strong>{{x.name}}</strong><span>{{x.what}}</span><time>{{x.when}}</time></li>
            </ul>
            <div v-else class="nfq-l2-card-wait" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
            <p class="nfq-l2-card-foot"><span>Verdicts, labels and papers for each variant are inside.</span><RouterLink to="/workspace">Open the catalogue <span aria-hidden="true">→</span></RouterLink></p>
          </aside>
        </div>
      </main>
    </div>

    <section class="nfq-l2-proof" aria-labelledby="nfq-portal-proof-title" data-testid="entry-proof">
      <div class="nfq-l2-proof-head">
        <p class="nfq-portal-kicker">MEASURED{{measured?' '+measured.toUpperCase():' NIGHTLY'}}</p>
        <h2 id="nfq-portal-proof-title">The catalogue is checked every night</h2>
        <RouterLink to="/quality" class="nfq-portal-proof-link">How it is measured <span aria-hidden="true">→</span></RouterLink>
      </div>
      <dl v-if="q">
        <div><dt>Agreement with CFTR2 and ClinVar</dt><dd>{{pct(q.sources.agree,q.sources.comparable)}}%</dd><small>{{q.sources.agree.toLocaleString('en-GB')}} of {{q.sources.comparable.toLocaleString('en-GB')}} comparable variants</small></div>
        <div><dt>Variant names that resolve</dt><dd>{{q.benchmark.passed}} / {{q.benchmark.total}}</dd><small>Every name CFTR2 gives its 100 most common variants</small></div>
        <div><dt>Variants in the catalogue</dt><dd>{{q.sources.variants.toLocaleString('en-GB')}}</dd><small>Each with its sources and their dates</small></div>
      </dl>
      <p v-else class="nfq-portal-proof-wait">Agreement with CFTR2 and ClinVar, name resolution and data versions are measured by the database every night.</p>
    </section>

    <section v-if="example" class="nfq-l3-show" aria-labelledby="nfq-l3-show-title" data-testid="entry-genotype-example">
      <div class="nfq-l3-show-copy">
        <p class="nfq-portal-kicker">GENOTYPE ANSWER</p>
        <h2 id="nfq-l3-show-title">One genotype.<br/>Every answer that applies.</h2>
        <p>Enter two alleles and see each modulator under the EU authorisation, the FDA label and Spain's public financing, every line with its official source. Computed live; nothing about the person is stored.</p>
        <RouterLink :to="{path:'/genotype',query:{a:EXAMPLE.a,b:EXAMPLE.b}}" class="nfq-l3-show-link">Open this genotype <span aria-hidden="true">→</span></RouterLink>
      </div>
      <figure class="nfq-l3-device">
        <figcaption>
          <span class="nfq-l3-device-kicker"><i aria-hidden="true"></i>Live answer</span>
          <strong>{{example.alleles[0].legacyName}} / {{example.alleles[1].legacyName}}</strong>
        </figcaption>
        <div class="nfq-l3-grid" role="table" :aria-label="'Modulators for '+example.alleles[0].legacyName+' / '+example.alleles[1].legacyName">
          <div role="row" class="nfq-l3-row head"><span role="columnheader">Medicine</span><span role="columnheader">EU · EMA</span><span role="columnheader">US · FDA</span><span role="columnheader">Spain · SNS</span></div>
          <div v-for="r in example.regimens" :key="r.id" role="row" class="nfq-l3-row">
            <span role="rowheader" class="nfq-l3-drug"><b>{{REGIMEN_SHORT[r.id]}}</b><small>{{r.eu.product}}</small></span>
            <span role="cell"><em :data-tone="CHIP[r.eu.status].tone">{{CHIP[r.eu.status].t}}</em></span>
            <span role="cell"><em :data-tone="CHIP[r.us.status].tone">{{CHIP[r.us.status].t}}</em></span>
            <span role="cell"><em v-if="snsChip(r.id,r.eu.status)" :data-tone="snsChip(r.id,r.eu.status)!.tone">{{snsChip(r.id,r.eu.status)!.t}}</em><em v-else data-tone="wait">—</em></span>
          </div>
        </div>
        <p class="nfq-l3-device-foot">Sources: EMA product information, FDA prescribing information, Ministerio de Sanidad (CIPM). Not a prescription.</p>
      </figure>
    </section>

    <nav class="nfq-portal-index" aria-labelledby="nfq-portal-index-heading">
      <div class="nfq-portal-index-top">
        <p class="nfq-portal-kicker">INSIDE THE PLATFORM</p>
        <h2 id="nfq-portal-index-heading">Research tools</h2>
      </div>
      <div class="nfq-portal-index-grid">
        <RouterLink v-for="t in TOOLS" :key="t.to" :to="t.to" class="nfq-portal-index-link">
          <span class="nfq-l3-tile"><NavGlyph :name="t.to"/></span>
          <span><strong>{{t.name}}</strong><small>{{t.text}}</small></span>
          <span class="nfq-l3-go" aria-hidden="true">→</span>
        </RouterLink>
      </div>
    </nav>

    <div class="nfq-portal-research-notice" role="note">
      <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M12 10.5v6M12 7.5h.01" stroke-linecap="round"/></svg>
      <p>For research and clinical review. Classifications and label rules are shown with their sources; they are not a prescription or an independent clinical assessment.</p>
    </div>

    <footer class="nfq-portal-footer nfq-l3-footer">
      <div class="nfq-l3-foot-brand">
        <img :src="lockupInk" alt="neumuacFQ · Precision medicine" width="1234" height="156"/>
        <span>CFTR variant evidence for research and clinical review.</span>
      </div>
      <nav aria-label="Site">
        <RouterLink to="/workspace">Catalogue</RouterLink>
        <RouterLink to="/quality">Quality</RouterLink>
        <RouterLink to="/verify">Verify a PDF</RouterLink>
        <RouterLink to="/request-access">Request research access</RouterLink>
      </nav>
    </footer>
  </div>
</template>

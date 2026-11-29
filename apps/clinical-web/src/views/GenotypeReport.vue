<script setup lang="ts">
// NFQ-040 / NFQ-032 — MDT genotype report, printable to PDF from the browser.
// Built only from the server verdict (rule version original-ef2d371) and verified label text.
// Unsourced content from the original report (class-level clinical ranges, its Alyftrek dosing
// note, which disagreed with the EU SmPC) is deliberately not reproduced.
import {computed,onMounted,ref} from 'vue';
import {useRoute} from 'vue-router';
import {authController} from '../services/authSession';
import {configuredGenotypeInterpretationClient,GenotypeInterpretationError,type GenotypeVerdict,type InterpretedAllele} from '../services/genotypeInterpretation';
import {configuredGenotypeCaseClient,GenotypeCaseError,type SavedCase} from '../services/genotypeCases';

const route=useRoute();
const verdict=ref<GenotypeVerdict|null>(null);
const saved=ref<SavedCase|null>(null);
const state=ref<'loading'|'ready'|'error'>('loading');
const message=ref('');
const PURPOSES=['Clinical review','Patient file','MDT meeting','Research','Audit / governance','Personal reference'] as const;
const reporter=ref('');const role=ref('');const purpose=ref<typeof PURPOSES[number]>('MDT meeting');
const generatedAt=new Date();

const ID=/^[1-9]\d{0,17}$/;
onMounted(async()=>{
 const caseId=String(route.query.case??'');const a=String(route.query.a??'');const b=String(route.query.b??'');
 try{
  if(ID.test(caseId)){
   const client=configuredGenotypeCaseClient(authController);
   if(!client)throw new GenotypeCaseError('forbidden','Sign in with a research account to open saved cases.');
   saved.value=await client.get(caseId);verdict.value=saved.value.verdict;reporter.value=saved.value.author;
  }else if(ID.test(a)&&ID.test(b)){
   const client=configuredGenotypeInterpretationClient(async()=>authController?(await authController.getAccessToken()):null);
   if(!client)throw new GenotypeInterpretationError('unavailable','The interpretation service is not configured in this build.');
   verdict.value=await client.interpret(a,b);
  }else throw new GenotypeInterpretationError('invalid','Open this report from the Genotype page.');
  state.value='ready';
 }catch(error){
  message.value=error instanceof Error?error.message:'The report could not be prepared.';state.value='error';
 }
});

const name=(x:InterpretedAllele)=>x.legacyName||x.proteinName||'Variant '+x.id;
const words=(s:string)=>s?s.replace(/_/g,' '):'not recorded';
const dominant=computed(()=>verdict.value?verdict.value.alleles[verdict.value.dominantAllele-1]:null);
const responsive=computed(()=>verdict.value?.responsiveAllele?verdict.value.alleles[verdict.value.responsiveAllele-1]:null);
const alyftrek=computed(()=>verdict.value?.regimens.find(r=>r.name.startsWith('Alyftrek'))??null);
const cautions=computed(()=>{
 const v=verdict.value;if(!v)return [] as string[];const out:string[]=[];
 if(v.flags.eligibilityUncertain)out.push('ETI response is not recorded for at least one allele; eligibility may be incomplete.');
 if(v.flags.etiMismatch)out.push('ETI predictions differ between alleles; the responsive allele drives the treatment message.');
 if(v.flags.hasExceptionalClassI)out.push('An exceptional Class I variant is present; it may respond despite the usual Class I exclusion. Verify with functional data.');
 if(v.flags.alyftrekExpansionMutation)out.push('Alyftrek matches while one allele is ETI non-responsive (label-expansion case); verify the evidence tier.');
 const mdt=v.regimens.filter(r=>r.eligible&&r.requiresMdtConfirmation).map(r=>r.name);
 if(mdt.length)out.push('MDT confirmation required for: '+mdt.join(', ')+'.');
 return out;
});
const fmt=(d:Date|string)=>new Date(d).toLocaleString('en-GB',{dateStyle:'long',timeStyle:'short'});
function print(){window.print();}
</script>

<template>
 <main class="nfq-mdt-page">
  <div class="nfq-mdt-controls" data-print="hide">
   <router-link :to="saved?{path:'/genotype',query:{a:saved.verdict.alleles[0].id,b:saved.verdict.alleles[1].id}}:{path:'/genotype',query:route.query.a?{a:route.query.a,b:route.query.b}:{}}" class="nfq-mdt-back">← Back to Genotype</router-link>
   <template v-if="state==='ready'">
    <label>Reporter <input v-model="reporter" maxlength="80" autocomplete="name" placeholder="Your name"></label>
    <label>Role <input v-model="role" maxlength="60" placeholder="e.g. Pulmonologist"></label>
    <label>Purpose <select v-model="purpose"><option v-for="p in PURPOSES" :key="p">{{p}}</option></select></label>
    <button type="button" class="nfq-mdt-print" @click="print">Print / save as PDF</button>
   </template>
  </div>
  <p v-if="state==='loading'" role="status">Preparing report…</p>
  <p v-else-if="state==='error'" role="alert">{{message}}</p>
  <article v-else-if="verdict" class="nfq-mdt-report" data-testid="mdt-report">
   <header class="nfq-mdt-head">
    <div><p class="nfq-mdt-kicker">NeumuacFQ · CFTR genotype report</p><h1>{{name(verdict.alleles[0])}} / {{name(verdict.alleles[1])}}</h1></div>
    <dl class="nfq-mdt-meta">
     <div><dt>Purpose</dt><dd>{{purpose}}</dd></div>
     <div v-if="saved?.caseCode"><dt>Case code</dt><dd>{{saved.caseCode}}</dd></div>
     <div><dt>Reporter</dt><dd>{{reporter||'Not stated'}}<template v-if="role"> · {{role}}</template></dd></div>
     <div><dt>Generated</dt><dd>{{fmt(generatedAt)}}</dd></div>
     <div v-if="saved"><dt>Case saved</dt><dd>{{fmt(saved.savedAt)}} by {{saved.author}}</dd></div>
     <div><dt>Interpretation computed</dt><dd>{{fmt(verdict.computedAt)}}</dd></div>
    </dl>
   </header>

   <section><h2>Interpretation</h2><p class="nfq-mdt-verdict">{{verdict.label}}</p></section>

   <section><h2>Alleles</h2>
    <table class="nfq-mdt-table">
     <thead><tr><th>Allele</th><th>Variant</th><th>Functional class</th><th>ETI (recorded)</th><th>Alyftrek (recorded)</th></tr></thead>
     <tbody><tr v-for="(a,i) in verdict.alleles" :key="i">
      <td>{{i+1}}</td><td><strong>{{name(a)}}</strong><br><small>{{a.proteinName}}</small></td>
      <td>{{a.functionalClass?'Class '+a.functionalClass:'Not recorded'}}<template v-if="a.classSubtype&&!['standard','true'].includes(a.classSubtype)"> ({{a.classSubtype}})</template></td>
      <td>{{words(a.etiPrediction)}}<br><small>{{words(a.etiEvidenceTier)}}</small></td>
      <td>{{words(a.alyftrekPrediction)}}<br><small>{{words(a.alyftrekEvidenceTier)}}</small></td>
     </tr></tbody>
    </table>
    <p class="nfq-mdt-small">Phenotype-dominant allele: <strong>{{dominant?name(dominant):'—'}}</strong>. Treatment-relevant allele: <strong>{{responsive?name(responsive):'none recorded as ETI responsive'}}</strong>. Alleles are assumed to be in trans.</p>
   </section>

   <section><h2>Modulator rule matches</h2>
    <table class="nfq-mdt-table">
     <thead><tr><th>Regimen</th><th>Rule match</th><th>MDT confirmation</th></tr></thead>
     <tbody><tr v-for="r in verdict.regimens" :key="r.name"><td>{{r.name}}</td><td>{{r.eligible?'Matches':'No match'}}</td><td>{{r.eligible?(r.requiresMdtConfirmation?'Required':'Not required'):'—'}}</td></tr></tbody>
    </table>
    <ul v-if="cautions.length" class="nfq-mdt-cautions"><li v-for="c in cautions" :key="c">{{c}}</li></ul>
   </section>

   <section v-if="alyftrek?.eligible" class="nfq-mdt-safety"><h2>Alyftrek — label safety and dosing (verified)</h2>
    <p><strong>Boxed warning (FDA): drug-induced liver injury and liver failure.</strong> Check liver function tests before and during treatment; interrupt for ALT or AST &gt;5× ULN, or ALT or AST &gt;3× ULN with bilirubin &gt;2× ULN, or signs of liver injury.</p>
    <p><strong>EU dosing (SmPC Table 1, ≥6 years, once daily with fat-containing food):</strong> &lt;40 kg — three tablets deutivacaftor 50 mg / tezacaftor 20 mg / vanzacaftor 4 mg; ≥40 kg — two tablets deutivacaftor 125 mg / tezacaftor 50 mg / vanzacaftor 10 mg. Reduce with moderate or strong CYP3A inhibitors as the SmPC specifies.</p>
   </section>

   <section v-if="saved?.note"><h2>Case note</h2><p>{{saved.note}}</p></section>

   <section class="nfq-mdt-sources"><h2>Sources and rules</h2>
    <ul>
     <li>Interpretation rules: original NeumuacFQ modulator rules, rule version {{verdict.ruleVersion}}, verified identical to the original on every variant pair.</li>
     <li>ETI responsiveness: FDA TRIKAFTA prescribing information rev. 03/2026, Section 12.1 Table 6; EU Kaftrio SmPC section 4.1 (at least one non-Class I mutation) and Table 5.</li>
     <li>Class I assignments: Burgel et al., eClinicalMedicine 2025 (Class I variants and ETI response).</li>
     <li>Alyftrek: FDA ALYFTREK prescribing information (boxed warning); EU Alyftrek SmPC Table 1.</li>
    </ul>
    <p class="nfq-mdt-disclaimer">{{verdict.notice}} This report contains no patient identifiers. It supports, and does not replace, clinical judgement and the current product information.</p>
   </section>
  </article>
 </main>
</template>

<style scoped>
.nfq-mdt-page{max-width:960px;margin:0 auto;padding:24px;color:var(--nfq-ink)}
.nfq-mdt-controls{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:end;margin-bottom:18px}
.nfq-mdt-controls label{display:flex;flex-direction:column;font-size:12px;color:var(--nfq-ink-3);gap:4px}
.nfq-mdt-controls input,.nfq-mdt-controls select{font:inherit;font-size:14px;color:var(--nfq-ink);background:var(--nfq-paper);border:1px solid var(--nfq-line-strong);border-radius:6px;padding:6px 8px}
.nfq-mdt-back{font-size:14px;color:var(--nfq-accent-text);margin-right:auto}
.nfq-mdt-print{font:inherit;font-size:14px;font-weight:600;color:var(--nfq-on-accent);background:var(--nfq-brand);border:0;border-radius:6px;padding:8px 14px;cursor:pointer}
.nfq-mdt-report{background:var(--nfq-paper);border:1px solid var(--nfq-line);border-radius:10px;padding:28px 32px}
.nfq-mdt-head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:16px;border-bottom:2px solid var(--nfq-ink);padding-bottom:14px;margin-bottom:8px}
.nfq-mdt-kicker{margin:0;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--nfq-ink-3)}
.nfq-mdt-head h1{margin:4px 0 0;font-size:24px}
.nfq-mdt-meta{margin:0;display:grid;gap:2px;font-size:12.5px}
.nfq-mdt-meta div{display:flex;gap:8px}.nfq-mdt-meta dt{color:var(--nfq-ink-3);min-width:150px}.nfq-mdt-meta dd{margin:0}
.nfq-mdt-report h2{font-size:15px;margin:18px 0 8px}
.nfq-mdt-verdict{font-size:19px;font-weight:700;margin:0}
.nfq-mdt-table{width:100%;border-collapse:collapse;font-size:13px}
.nfq-mdt-table th,.nfq-mdt-table td{text-align:left;vertical-align:top;padding:6px 8px;border-bottom:1px solid var(--nfq-line)}
.nfq-mdt-table th{font-size:11.5px;color:var(--nfq-ink-3)}
.nfq-mdt-small,.nfq-mdt-sources{font-size:12.5px}
.nfq-mdt-cautions{font-size:13px;padding-left:18px}
.nfq-mdt-safety{border-left:4px solid var(--nfq-warning);padding:2px 12px;font-size:13px}
.nfq-mdt-disclaimer{color:var(--nfq-ink-3)}
@media print{
 .nfq-mdt-page{max-width:none;padding:0;color:black}
 .nfq-mdt-report{border:0;padding:0;background:white;color:black}
 .nfq-mdt-report *{color:black!important}
 .nfq-mdt-table th,.nfq-mdt-table td{border-color:gray}
 .nfq-mdt-head{border-color:black}
}
</style>
<style>
/* Printing the report prints only the report, on white, whichever theme or layout is active. */
@media print{
 html:has(.nfq-mdt-report) .sidebar,html:has(.nfq-mdt-report) .institution-header,html:has(.nfq-mdt-report) .skip-link,
 html:has(.nfq-mdt-report) footer,html:has(.nfq-mdt-report) .mobile-nav,html:has(.nfq-mdt-report) [data-print="hide"]{display:none!important}
 html:has(.nfq-mdt-report),html:has(.nfq-mdt-report) body,html:has(.nfq-mdt-report) .app-frame,html:has(.nfq-mdt-report) .workspace-frame,html:has(.nfq-mdt-report) main{
  display:block!important;background:white!important;margin:0!important;padding:0!important;min-height:0!important;box-shadow:none!important;border:0!important}
 html:has(.nfq-mdt-report) *:has(.nfq-mdt-report){background:white!important;background-image:none!important;padding:0!important;margin:0!important;border:0!important;box-shadow:none!important;max-width:none!important}
 html:has(.nfq-mdt-report) .app-frame[data-nfq-theme] .workspace-frame,html:has(.nfq-mdt-report) .app-frame[data-nfq-theme] #main{background:white!important;background-image:none!important;padding:0!important;margin:0!important;border:0!important}
 html:has(.nfq-mdt-report) .nfq-mdt-report{page-break-inside:auto}
 html:has(.nfq-mdt-report) .nfq-mdt-report section{break-inside:avoid}
 @page{size:A4;margin:16mm}
}
</style>

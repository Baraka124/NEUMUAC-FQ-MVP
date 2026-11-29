<script setup lang="ts">
// NFQ-040 / NFQ-032 — MDT genotype report, printable to PDF from the browser.
// Built only from the server verdict (rule version original-ef2d371) and verified label text.
// Unsourced content from the original report (class-level clinical ranges, its Alyftrek dosing
// note, which disagreed with the EU SmPC) is deliberately not reproduced.
import {computed,onMounted,ref} from 'vue';
import {dateTime,t} from '../i18n';
import type {MessageKey} from '../i18n/messages';
import {useRoute} from 'vue-router';
import {authController} from '../services/authSession';
import {configuredGenotypeInterpretationClient,GenotypeInterpretationError,type GenotypeVerdict,type InterpretedAllele} from '../services/genotypeInterpretation';
import {configuredGenotypeCaseClient,GenotypeCaseError,type SavedCase} from '../services/genotypeCases';

const route=useRoute();
const verdict=ref<GenotypeVerdict|null>(null);
const saved=ref<SavedCase|null>(null);
const state=ref<'loading'|'ready'|'error'>('loading');
const message=ref('');
const PURPOSES=['clinical','file','mdt','research','audit','personal'] as const;
const reporter=ref('');const role=ref('');const purpose=ref<typeof PURPOSES[number]>('mdt');
const generatedAt=new Date();

const ID=/^[1-9]\d{0,17}$/;
onMounted(async()=>{
 const caseId=String(route.query.case??'');const a=String(route.query.a??'');const b=String(route.query.b??'');
 try{
  if(ID.test(caseId)){
   const client=configuredGenotypeCaseClient(authController);
   if(!client)throw new GenotypeCaseError('forbidden',t('mdt.signInCases'));
   saved.value=await client.get(caseId);verdict.value=saved.value.verdict;reporter.value=saved.value.author;
  }else if(ID.test(a)&&ID.test(b)){
   const client=configuredGenotypeInterpretationClient(async()=>authController?(await authController.getAccessToken()):null);
   if(!client)throw new GenotypeInterpretationError('unavailable','The interpretation service is not configured in this build.');
   verdict.value=await client.interpret(a,b);
  }else throw new GenotypeInterpretationError('invalid',t('mdt.openFromGenotype'));
  state.value='ready';
 }catch(error){
  message.value=error instanceof Error?error.message:'The report could not be prepared.';state.value='error';
 }
});

const name=(x:InterpretedAllele)=>x.legacyName||x.proteinName||'Variant '+x.id;
const words=(s:string,kind:'pred'|'tier')=>{if(!s)return t('gi.notRecorded');const k=(kind+'.'+s) as MessageKey;const v=t(k);return v===k?s.replace(/_/g,' '):v;};
const dominant=computed(()=>verdict.value?verdict.value.alleles[verdict.value.dominantAllele-1]:null);
const responsive=computed(()=>verdict.value?.responsiveAllele?verdict.value.alleles[verdict.value.responsiveAllele-1]:null);
const alyftrek=computed(()=>verdict.value?.regimens.find(r=>r.name.startsWith('Alyftrek'))??null);
const cautions=computed(()=>{
 const v=verdict.value;if(!v)return [] as string[];const out:string[]=[];
 if(v.flags.eligibilityUncertain)out.push(t('gi.cUncertain',{who:v.flags.eti1Unknown&&v.flags.eti2Unknown?t('gi.both'):v.flags.eti1Unknown?name(v.alleles[0]):name(v.alleles[1])}));
 if(v.flags.etiMismatch)out.push(t('gi.cMismatch'));
 if(v.flags.hasExceptionalClassI)out.push(t('gi.cExceptional'));
 if(v.flags.alyftrekExpansionMutation)out.push(t('gi.cExpansion'));
 const mdt=v.regimens.filter(r=>r.eligible&&r.requiresMdtConfirmation).map(r=>r.name);
 if(mdt.length)out.push(t('gi.cMdt',{list:mdt.join(', ')}));
 return out;
});
const fmt=(d:Date|string)=>dateTime(d,'long');
const purposeLabel=(p:string)=>t(('purpose.'+p) as MessageKey);
function print(){window.print();}
</script>

<template>
 <main class="nfq-mdt-page">
  <div class="nfq-mdt-controls" data-print="hide">
   <router-link :to="saved?{path:'/genotype',query:{a:saved.verdict.alleles[0].id,b:saved.verdict.alleles[1].id}}:{path:'/genotype',query:route.query.a?{a:route.query.a,b:route.query.b}:{}}" class="nfq-mdt-back">{{t('mdt.back')}}</router-link>
   <template v-if="state==='ready'">
    <label>{{t('mdt.reporter')}} <input v-model="reporter" maxlength="80" autocomplete="name" :placeholder="t('mdt.reporterPh')"></label>
    <label>{{t('mdt.role')}} <input v-model="role" maxlength="60" :placeholder="t('mdt.rolePh')"></label>
    <label>{{t('mdt.purpose')}} <select v-model="purpose"><option v-for="p in PURPOSES" :key="p" :value="p">{{purposeLabel(p)}}</option></select></label>
    <button type="button" class="nfq-mdt-print" @click="print">{{t('mdt.print')}}</button>
   </template>
  </div>
  <p v-if="state==='loading'" role="status">{{t('mdt.loading')}}</p>
  <p v-else-if="state==='error'" role="alert">{{message}}</p>
  <article v-else-if="verdict" class="nfq-mdt-report" data-testid="mdt-report">
   <header class="nfq-mdt-head">
    <div><p class="nfq-mdt-kicker">{{t('mdt.kicker')}}</p><h1>{{name(verdict.alleles[0])}} / {{name(verdict.alleles[1])}}</h1></div>
    <dl class="nfq-mdt-meta">
     <div><dt>{{t('mdt.purpose')}}</dt><dd>{{purposeLabel(purpose)}}</dd></div>
     <div v-if="saved?.caseCode"><dt>{{t('mdt.caseCode')}}</dt><dd>{{saved.caseCode}}</dd></div>
     <div><dt>{{t('mdt.reporter')}}</dt><dd>{{reporter||t('mdt.notStated')}}<template v-if="role"> · {{role}}</template></dd></div>
     <div><dt>{{t('mdt.generated')}}</dt><dd>{{fmt(generatedAt)}}</dd></div>
     <div v-if="saved"><dt>{{t('mdt.caseSaved')}}</dt><dd>{{t('mdt.savedBy',{when:fmt(saved.savedAt),who:saved.author})}}</dd></div>
     <div><dt>{{t('mdt.computed')}}</dt><dd>{{fmt(verdict.computedAt)}}</dd></div>
    </dl>
   </header>

   <section><h2>{{t('mdt.interpretation')}}</h2><p class="nfq-mdt-verdict">{{t(('cat.'+verdict.category) as MessageKey)}}</p></section>

   <section><h2>{{t('mdt.alleles')}}</h2>
    <table class="nfq-mdt-table">
     <thead><tr><th>{{t('mdt.allele')}}</th><th>{{t('mdt.variant')}}</th><th>{{t('mdt.fclass')}}</th><th>{{t('mdt.eti')}}</th><th>{{t('mdt.aly')}}</th></tr></thead>
     <tbody><tr v-for="(a,i) in verdict.alleles" :key="i">
      <td>{{i+1}}</td><td><strong>{{name(a)}}</strong><br><small>{{a.proteinName}}</small></td>
      <td>{{a.functionalClass?t('gi.class',{c:a.functionalClass}):t('mdt.notRecorded')}}<template v-if="a.classSubtype&&!['standard','true'].includes(a.classSubtype)"> ({{a.classSubtype}})</template></td>
      <td>{{words(a.etiPrediction,'pred')}}<br><small>{{words(a.etiEvidenceTier,'tier')}}</small></td>
      <td>{{words(a.alyftrekPrediction,'pred')}}<br><small>{{words(a.alyftrekEvidenceTier,'tier')}}</small></td>
     </tr></tbody>
    </table>
    <p class="nfq-mdt-small">{{t('mdt.dominantLine',{d:dominant?name(dominant):'—',r:responsive?name(responsive):t('mdt.noneResponsive')})}}</p>
   </section>

   <section><h2>{{t('mdt.matches')}}</h2>
    <table class="nfq-mdt-table">
     <thead><tr><th>{{t('gi.regimen')}}</th><th>{{t('gi.ruleMatch')}}</th><th>{{t('gi.mdt')}}</th></tr></thead>
     <tbody><tr v-for="r in verdict.regimens" :key="r.name"><td>{{r.name}}</td><td>{{r.eligible?t('gi.match'):t('gi.noMatch')}}</td><td>{{r.eligible?(r.requiresMdtConfirmation?t('gi.required'):t('gi.notRequired')):'—'}}</td></tr></tbody>
    </table>
    <ul v-if="cautions.length" class="nfq-mdt-cautions"><li v-for="c in cautions" :key="c">{{c}}</li></ul>
   </section>

   <section v-if="alyftrek?.eligible" class="nfq-mdt-safety"><h2>{{t('mdt.safetyTitle')}}</h2>
    <p><strong>{{t('mdt.boxed')}}</strong> {{t('mdt.boxedBody')}}</p>
    <p><strong>{{t('mdt.dosing')}}</strong> {{t('mdt.dosingBody')}}</p>
   </section>

   <section v-if="saved?.note"><h2>{{t('mdt.note')}}</h2><p>{{saved.note}}</p></section>

   <section class="nfq-mdt-sources"><h2>{{t('mdt.sources')}}</h2>
    <ul>
     <li>{{t('mdt.src1',{v:verdict.ruleVersion})}}</li>
     <li>{{t('mdt.src2')}}</li>
     <li>{{t('mdt.src3')}}</li>
     <li>{{t('mdt.src4')}}</li>
    </ul>
    <p class="nfq-mdt-disclaimer">{{t('gi.notice')}} {{t('mdt.disclaimer')}}</p>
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

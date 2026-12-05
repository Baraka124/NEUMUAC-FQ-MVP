<script setup lang="ts">
// The genotype answer: what the two alleles mean and which highly effective modulators the EU
// authorisation and the FDA label cover, with open trials. Nothing about the person is stored.
// The same component shows a saved case: it is then given the answer frozen at saving
// (`frozen`) instead of asking the server, so the page, the saved case and the MDT report
// can only ever show one answer.
import {computed,onUnmounted,ref,watch} from 'vue';
import {RouterLink} from 'vue-router';
import {classText,complexText,FINDING_TEXT,configuredGenotypeAnswer,genotypeAnswerDocument,type CaseDetails,REGIMEN_SHORT,REGIMEN_BRANDS,STATUS_TEXT,type RegimenAnswer,trialInput,type AlleleAnswer,type GenotypeAnswer,type LabelAnswer} from '../services/genotypeAnswer';
import {searchTrials,STATUS_LABEL as TRIAL_STATUS,phaseLabel,type TrialSearch} from '../services/liveTrials';
import {configuredRegister,withResults,type RegisteredTrial} from '../services/trialRegister';
import {dayText} from '../services/sourceFreshness';
import {openPreview} from '../documents/preview';
import {saveBlob} from '../documents/save';
import {fhirFilename,genotypeAnswerBundle} from '../services/fhir/genomicsExport';
import {track} from '../services/usage';
import {ageLine,configuredAgeCheck,toMonths,type AgeRow} from '../services/ageCheck';
import {classIText,configuredPassport,euLabelText,labText,PASSPORT_SOURCES,type AllelePassport} from '../services/allelePassport';
import {configuredEsFinancing,snsLine,type EsFinancing} from '../services/esFinancing';
import {configuredSafeStart,grouped,TOPIC_LABEL,type SafeStart} from '../services/safeStart';
import {alleleCausality,configuredRoute,routeReason,type RouteStep} from '../services/rareRoute';
import type {RegimenId} from '../services/genotypeAnswer';
import {configuredFreshness,freshnessText as freshnessEn,freshnessTextEs,type Freshness,type SourceFreshness} from '../services/sourceFreshness';
import {basisEs,STATUS_ES} from '../services/answerEs';
import {locale} from '../i18n';

const props=withDefaults(defineProps<{first?:string;second?:string;frozen?:GenotypeAnswer|null;saved?:CaseDetails|null;kicker?:string}>(),{first:'',second:'',frozen:null,saved:null,kicker:'Genotype answer'});
const load=configuredGenotypeAnswer();
const loadPassport=configuredPassport();
const passports=ref<readonly [AllelePassport|null,AllelePassport|null]>([null,null]);
const answer=ref<GenotypeAnswer|null>(null);
const state=ref<'loading'|'ready'|'error'>('loading');
const trials=ref<TrialSearch|null>(null);
// Studies of the nightly trial register that name these variants and have posted results.
const loadRegister=configuredRegister();
const register=ref<readonly RegisteredTrial[]>([]);
const reported=computed(()=>withResults(register.value));
// Spain: SNS financing per regimen. Reference data, loaded once; the answer stands without it.
const loadSns=configuredEsFinancing();
const sns=ref<ReadonlyMap<RegimenId,EsFinancing>|null>(null);
if(loadSns)void loadSns().then(m=>{sns.value=m;}).catch(()=>{});
// Before starting: the SmPC checks per medicine. Reference text, loaded once; the answer stands without it.
const loadSafe=configuredSafeStart();
const safe=ref<SafeStart|null>(null);
if(loadSafe)void loadSafe().then(m=>{safe.value=m;}).catch(()=>{});
// Outside the label: ECFS next steps and the Spanish route, when no modulator is within the EU label.
const loadRoute=configuredRoute();
const route=ref<readonly RouteStep[]|null>(null);
if(loadRoute)void loadRoute().then(m=>{route.value=m;}).catch(()=>{});
// Where each decision comes from and how old that information is. Loaded once; the answer stands without it.
// Spanish: approved renderings only (services/answerEs); a sentence without one stays in English, marked.
const es=computed(()=>locale.value==='es');
const statusText=(l:LabelAnswer)=>es.value?STATUS_ES[l.status]:STATUS_TEXT[l.status];
const say=(t:string|null)=>es.value?basisEs(t):{text:t??'',complete:true};
const freshnessText=(s:SourceFreshness)=>es.value?freshnessTextEs(s):freshnessEn(s);
const W=computed(()=>es.value
 ?{medicine:'Medicamento',eu:'UE (EMA) · aplica en España',us:'EE. UU. (FDA)',ch:'Suiza (Swissmedic)',official:'Texto oficial',sns:'España · SNS',original:'texto original en inglés',route:'Más allá de la ficha técnica · siguientes pasos',safe:'Antes de empezar · ficha técnica (UE)',passport:'Los dos alelos · pasaporte de evidencia',trials:'Ensayos clínicos',posted:'Resultados publicados'}
 :{medicine:'Medicine',eu:'EU (EMA) · applies in Spain',us:'US (FDA)',ch:'Switzerland (Swissmedic)',official:'Official text',sns:'Spain · SNS',original:'original English text',route:'Beyond the label · next steps',safe:'Before starting · EU product information',passport:'The two alleles · evidence passport',trials:'Clinical trials',posted:'Results posted'});
const loadFresh=configuredFreshness();
const fresh=ref<Freshness|null>(null);
if(loadFresh)void loadFresh().then(m=>{fresh.value=m;}).catch(()=>{});
const srcOf=(id:RegimenId,role:'eu'|'us'|'sns'|'ch')=>fresh.value?.get(id,role);
const cells=(r:RegimenAnswer)=>[{role:'eu' as const,l:r.eu},{role:'us' as const,l:r.us},...(r.ch?[{role:'ch' as const,l:r.ch}]:[])];
const startable=(g:GenotypeAnswer)=>g.regimens.filter(r=>(r.eu.status==='eligible'||r.eu.status==='check')&&safe.value?.byRegimen.has(r.id));
const trialState=ref<'idle'|'loading'|'ready'|'error'>('idle');
// Age (optional, never stored): turns the authorised age and the SNS financing window into a direct line per medicine.
const loadAge=configuredAgeCheck();
const ageYears=ref('');const ageMonths=ref('');
const ageMonthsTotal=computed(()=>toMonths(ageYears.value,ageMonths.value));
const ageRows=ref<ReadonlyMap<RegimenId,AgeRow>|null>(null);
const ageProblem=computed(()=>(ageYears.value.trim()||ageMonths.value.trim())&&ageMonthsTotal.value===null?'Enter whole years (0–120) and months (0–11).':'');
let ageCtl:AbortController|null=null;let ageTimer:ReturnType<typeof setTimeout>|null=null;
watch(ageMonthsTotal,m=>{
 if(ageTimer)clearTimeout(ageTimer);ageCtl?.abort();
 if(m===null||!loadAge){ageRows.value=null;return;}
 ageTimer=setTimeout(()=>{const c=new AbortController();ageCtl=c;loadAge(m,c.signal).then(r=>{if(!c.signal.aborted)ageRows.value=r;}).catch(()=>{if(!c.signal.aborted)ageRows.value=null;});},250);
});
let ctl:AbortController|null=null;

async function run(){
 ctl?.abort();const c=new AbortController();ctl=c;
 answer.value=null;trials.value=null;register.value=[];trialState.value='idle';passports.value=[null,null];
 if(props.frozen){answer.value=props.frozen;state.value='ready';}
 else{
  if(!load||!props.first||!props.second){state.value='error';return;}
  state.value='loading';
  try{answer.value=await load(props.first,props.second,c.signal);state.value='ready';}
  catch{if(!c.signal.aborted)state.value='error';return;}
 }
 // The passport is extra evidence: if it cannot be fetched the answer still stands.
 if(loadPassport){const [a,b]=answer.value.alleles;
  void Promise.all([loadPassport(a.id,c.signal),loadPassport(b.id,c.signal)]).then(r=>{if(!c.signal.aborted)passports.value=[r[0],r[1]];}).catch(()=>{});}
 trialState.value='loading';
 if(loadRegister&&answer.value)void loadRegister(answer.value.alleles[0].id,answer.value.alleles[1].id,c.signal).then(r=>{register.value=r;}).catch(()=>{});
 try{trials.value=await searchTrials(trialInput(answer.value),{signal:c.signal,limit:5});trialState.value='ready';}
 catch{if(!c.signal.aborted)trialState.value='error';}
}
watch(()=>[props.first,props.second,props.frozen],()=>void run(),{immediate:true});
onUnmounted(()=>ctl?.abort());

const tone=(l:LabelAnswer)=>l.status==='eligible'?'yes':l.status==='not_eligible'?'no':'maybe';
const sourceText=(a:AlleleAnswer,k:'cftr2'|'clinvar')=>{
 const v=a[k];if(!v.value)return k==='cftr2'?'Not listed':'Not in ClinVar';
 return k==='cftr2'?v.value:v.value+(v.stars!==null?' · '+'★'.repeat(v.stars)+'☆'.repeat(Math.max(0,4-v.stars)):'');
};
const t6Text=(a:AlleleAnswer)=>a.f508del?'F508del (named in the indication)':a.fdaTable6?`Table 6 · ${a.fdaTable6.sublist==='clinical'?'clinical data':'in vitro data'}`:'Not listed';
// The same answer for the health record: FHIR R4, HL7 Genomics Reporting IG 3.0.0. No patient is included.
function fhir(){
 if(!answer.value)return;
 const code=props.saved?.caseCode??null;
 saveBlob(new Blob([JSON.stringify(genotypeAnswerBundle(answer.value,{caseCode:code}),null,2)],{type:'application/fhir+json'}),fhirFilename(answer.value,code));
 track('export_data',{props:{kind:'Genotype answer',format:'FHIR'}});
}
function pdf(){if(answer.value)openPreview(genotypeAnswerDocument(answer.value,trials.value,passports.value,sns.value,safe.value,route.value,props.saved,fresh.value,es.value?'es':'en'));}
</script>

<template>
 <section class="nfq-ga" aria-labelledby="nfq-ga-title" data-testid="genotype-answer">
  <header class="nfq-ga-head">
   <div>
    <p class="nfq-ga-kicker">{{kicker}}</p>
    <h2 id="nfq-ga-title">{{answer?answer.alleles[0].legacyName+' / '+answer.alleles[1].legacyName:'Preparing the answer…'}}</h2>
    <p v-if="answer" class="nfq-ga-note">{{answer.jurisdictionNote}}</p>
    <p v-if="answer?.phaseNote" class="nfq-ga-phase" data-testid="genotype-phase-note">{{answer.phaseNote}}</p>
    <div v-if="answer&&loadAge" class="nfq-ga-age" data-testid="genotype-age">
     <span>Age (optional, not stored)</span>
     <label>Years<input v-model="ageYears" inputmode="numeric" maxlength="3" autocomplete="off" data-testid="genotype-age-years"></label>
     <label>Months<input v-model="ageMonths" inputmode="numeric" maxlength="2" autocomplete="off" data-testid="genotype-age-months"></label>
     <small v-if="ageProblem" role="alert">{{ageProblem}}</small>
    </div>
   </div>
   <div v-if="answer" class="nfq-ga-exports">
    <button type="button" class="nfq-ga-fhir" data-testid="genotype-answer-fhir" title="FHIR R4 · HL7 Genomics Reporting 3.0.0, for the health record" @click="fhir">FHIR · JSON</button>
    <button type="button" class="nfq-ga-pdf" data-testid="genotype-answer-pdf" @click="pdf">{{saved?'MDT report · PDF':'Preview answer · PDF'}}</button>
   </div>
  </header>
  <p v-if="state==='loading'" role="status" class="nfq-ga-muted">Applying the label rules…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-ga-muted">The genotype answer could not be prepared. <button type="button" class="nfq-ga-link" @click="run">Retry</button></p>
  <template v-else-if="answer">
   <div v-if="answer.alleles.some(a=>a.complex)" class="nfq-ga-complex" role="note" data-testid="genotype-complex">
    <b>Complex allele</b>
    <span v-for="(a,i) in answer.alleles" v-show="a.complex" :key="i">Allele {{i+1}} is {{a.complex?.components.join(' + ')}} on the same chromosome<template v-if="a.complex?.nullComponent">, including a change that stops protein production</template>.</span>
    <span>The labels list some complex alleles by name; one that is not listed is not counted as its parts. Response can differ from that of each variant alone.</span>
   </div>
   <div class="nfq-ga-grid" role="table" aria-label="Modulators: one answer per jurisdiction" :data-cols="answer.regimens.some(r=>r.ch)?3:2">
    <div role="row" class="nfq-ga-row head">
     <span role="columnheader">{{W.medicine}}</span>
     <span role="columnheader">{{W.eu}}</span>
     <span role="columnheader">{{W.us}}</span>
     <span v-if="answer.regimens.some(r=>r.ch)" role="columnheader">{{W.ch}}</span>
    </div>
    <div v-for="r in answer.regimens" :key="r.id" role="row" class="nfq-ga-row" :data-testid="'genotype-regimen-'+r.id">
     <span role="cell" class="nfq-ga-drug"><strong>{{REGIMEN_SHORT[r.id]}}</strong><small>{{r.name}} · {{REGIMEN_BRANDS[r.id]}}</small></span>
     <span v-for="{role,l} in cells(r)" :key="role" role="cell" class="nfq-ga-cell" :data-tone="tone(l)">
      <b :data-testid="'status-'+role+'-'+r.id">{{statusText(l)}}</b>
      <small>{{l.product}} · {{l.ageText}}</small>
      <span :data-testid="'basis-'+role+'-'+r.id">{{say(l.basis).text}}<small v-if="!say(l.basis).complete" class="nfq-ga-orig"> ({{W.original}})</small></span>
      <em v-if="l.flag">{{say(l.flag).text}}<small v-if="!say(l.flag).complete" class="nfq-ga-orig"> ({{W.original}})</small></em>
      <a :href="l.source" target="_blank" rel="noopener noreferrer">{{W.official}}</a>
      <small v-if="srcOf(r.id,role)" class="nfq-ga-fresh" :data-overdue="(srcOf(r.id,role)!.overdue||!!srcOf(r.id,role)!.pending)||undefined" :data-testid="'fresh-'+role+'-'+r.id">{{freshnessText(srcOf(r.id,role)!)}}</small>
      <span v-if="l===r.eu&&sns?.get(r.id)" class="nfq-ga-sns" :data-tone="snsLine(sns.get(r.id)!,l.status).tone" :data-testid="'sns-'+r.id">
       <b>{{W.sns}}</b> {{snsLine(sns.get(r.id)!,l.status).text}}
       <a :href="sns.get(r.id)!.sourceUrl" target="_blank" rel="noopener noreferrer" :title="sns.get(r.id)!.decision">{{sns.get(r.id)!.sourceLabel}}</a>
       <small v-if="srcOf(r.id,'sns')" class="nfq-ga-fresh" :data-overdue="(srcOf(r.id,'sns')!.overdue||!!srcOf(r.id,'sns')!.pending)||undefined" :data-testid="'fresh-sns-'+r.id">{{freshnessText(srcOf(r.id,'sns')!)}}</small>
      </span>
      <span v-if="l===r.eu&&ageRows?.get(r.id)&&ageMonthsTotal!==null" class="nfq-ga-agerow" :data-tone="ageLine(ageRows.get(r.id)!,l.status,ageMonthsTotal).tone" :data-testid="'age-'+r.id">
       {{ageLine(ageRows.get(r.id)!,l.status,ageMonthsTotal).text}}
       <a v-if="ageRows.get(r.id)!.formulation" :href="ageRows.get(r.id)!.formulation!.url" target="_blank" rel="noopener noreferrer">{{ageRows.get(r.id)!.formulation!.source}}</a>
      </span>
     </span>
     <ul v-if="r.complexEvidence.length" class="nfq-ga-evidence" :data-testid="'genotype-complex-evidence-'+r.id">
      <li v-for="(e,k) in r.complexEvidence" :key="k" :data-finding="e.finding">
       <b>{{FINDING_TEXT[e.finding]}}</b> · {{e.alleleName}}. {{e.summary}}
       <a :href="e.url" target="_blank" rel="noopener noreferrer">{{e.citation}}</a>
      </li>
     </ul>
    </div>
   </div>

   <section v-if="route?.length&&routeReason(answer)" class="nfq-ga-route" aria-labelledby="nfq-ga-route-title" data-testid="genotype-rare-route">
    <h3 id="nfq-ga-route-title" class="nfq-ga-h3">{{W.route}}</h3>
    <p class="nfq-ga-route-why" data-testid="genotype-rare-route-why">{{routeReason(answer)}}</p>
    <ol>
     <li v-for="st in route" :key="st.key" :data-testid="'route-'+st.key">
      <b>{{st.title}}</b>
      <span>{{st.body}}</span>
      <span v-if="st.key==='confirm'" class="nfq-ga-route-alleles">{{answer.alleles.map(alleleCausality).join(' ')}}</span>
      <small><a :href="st.sourceUrl" target="_blank" rel="noopener noreferrer">{{st.sourceLabel}}</a><template v-if="st.extra"> · <a :href="st.extra.url" target="_blank" rel="noopener noreferrer">{{st.extra.label}}</a></template></small>
     </li>
    </ol>
   </section>

   <section v-if="safe&&startable(answer).length" class="nfq-ga-safe" aria-labelledby="nfq-ga-safe-title" data-testid="genotype-safe-start">
    <h3 id="nfq-ga-safe-title" class="nfq-ga-h3">{{W.safe}}</h3>
    <p class="nfq-ga-muted">What each product information asks before and after starting, for the medicines within or close to the EU label. Nothing about the patient is asked or kept.</p>
    <details v-for="r in startable(answer)" :key="r.id" class="nfq-ga-safe-med" :data-testid="'safe-start-'+r.id">
     <summary><b>{{REGIMEN_SHORT[r.id]}}</b> · {{r.eu.product}}</summary>
     <div v-for="g in grouped(safe.byRegimen.get(r.id)!)" :key="g.title" class="nfq-ga-safe-group">
      <h4>{{g.title}}</h4>
      <dl>
       <div v-for="i in g.items" :key="i.topic"><dt>{{TOPIC_LABEL[i.topic]}}</dt><dd>{{i.recommendation}} <small>SmPC {{i.section}}</small></dd></div>
      </dl>
     </div>
     <a :href="safe.byRegimen.get(r.id)![0]!.sourceUrl" target="_blank" rel="noopener noreferrer">{{safe.byRegimen.get(r.id)![0]!.sourceLabel}}</a>
    </details>
    <ul v-if="safe.general.length" class="nfq-ga-safe-general">
     <li v-for="i in safe.general" :key="i.topic"><b>{{TOPIC_LABEL[i.topic]}}.</b> {{i.recommendation}} <a :href="i.sourceUrl" target="_blank" rel="noopener noreferrer">ECFS, {{i.section}}</a></li>
    </ul>
   </section>

   <h3 class="nfq-ga-h3">{{W.passport}}</h3>
   <div class="nfq-ga-alleles">
    <article v-for="(a,i) in answer.alleles" :key="i" class="nfq-ga-allele" :data-testid="'genotype-allele-'+(i+1)">
     <header><small>Allele {{i+1}}</small><RouterLink :to="'/variants/'+a.id">{{a.legacyName}}</RouterLink></header>
     <p class="nfq-ga-muted">{{[a.proteinName,a.cdnaName].filter(Boolean).join(' · ')||'—'}}</p>
     <dl>
      <div><dt>CFTR2</dt><dd :data-tone="a.cftr2.tone">{{sourceText(a,'cftr2')}}</dd></div>
      <div><dt>ClinVar</dt><dd :data-tone="a.clinvar.tone">{{sourceText(a,'clinvar')}}</dd></div>
      <div v-if="a.complex"><dt>Structure</dt><dd data-testid="genotype-allele-structure">{{complexText(a)}}</dd></div>
      <div><dt>Class</dt><dd :data-predicted="!a.cftrClass&&a.predicted?.category!=='undetermined'||undefined" data-testid="genotype-allele-class">{{classText(a)}}</dd></div>
      <div><dt>FDA ETI list</dt><dd>{{t6Text(a)}}</dd></div>
      <template v-if="passports[i]">
       <div><dt>EU texts</dt><dd data-testid="passport-eu">{{euLabelText(passports[i]!)}}</dd></div>
       <div><dt>Class I list</dt><dd data-testid="passport-class-i">{{classIText(passports[i]!)}}</dd></div>
       <div><dt>Lab · vanzacaftor</dt><dd data-testid="passport-lab" :data-lab="passports[i]!.lab?.response">{{labText(passports[i]!)}}</dd></div>
      </template>
     </dl>
    </article>
   </div>

   <p v-if="passports[0]&&passports[1]" class="nfq-ga-muted nfq-ga-sources" data-testid="passport-sources">{{PASSPORT_SOURCES}}</p>

   <h3 class="nfq-ga-h3">{{W.trials}}</h3>
   <ul v-if="reported.length" class="nfq-ga-trials nfq-ga-reported" data-testid="trials-reported">
    <li v-for="t in reported" :key="t.nctId"><b>{{W.posted}} {{dayText(t.resultsPosted!)}}:</b> <a :href="t.url+'?tab=results'" target="_blank" rel="noopener noreferrer">{{t.nctId}}</a> {{t.title}} <small>names {{t.names.join(', ')}}</small></li>
   </ul>
   <p v-if="trialState==='loading'" role="status" class="nfq-ga-muted">Searching ClinicalTrials.gov…</p>
   <p v-else-if="trialState==='error'" class="nfq-ga-muted">ClinicalTrials.gov could not be reached.</p>
   <template v-else-if="trials">
    <p class="nfq-ga-muted">{{trials.openTotal}} open of {{trials.total}} trials naming {{trials.term}}<template v-if="answer.alleles.some(a=>a.f508del)&&!answer.alleles.every(a=>a.f508del)"> (F508del left out: trials enrolling it are the standard modulator programme)</template>. <a :href="trials.searchUrl" target="_blank" rel="noopener noreferrer">Full search</a></p>
    <ul v-if="trials.trials.length" class="nfq-ga-trials">
     <li v-for="t in trials.trials" :key="t.nctId"><a :href="t.url" target="_blank" rel="noopener noreferrer">{{t.nctId}}</a> {{t.title}} <small>{{TRIAL_STATUS[t.status]??t.status}}{{t.phases.length?' · '+phaseLabel(t.phases):''}}</small></li>
    </ul>
   </template>
   <p class="nfq-ga-notice" role="note">{{answer.notice}}</p>
  </template>
 </section>
</template>

<style scoped>
.nfq-ga{border:1px solid var(--nfq-line-strong);border-radius:14px;background:var(--nfq-paper);padding:20px 22px;margin:18px 0;color:var(--nfq-ink)}
.nfq-ga-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
.nfq-ga-kicker{margin:0;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--nfq-accent-text)}
.nfq-ga h2{margin:2px 0 0;font-size:22px}
.nfq-ga-note,.nfq-ga-muted{margin:4px 0 0;font-size:13px;color:var(--nfq-ink-3);line-height:1.45}
.nfq-ga-exports{display:flex;gap:8px;flex:none;flex-wrap:wrap}
.nfq-ga-fhir{flex:none;font:inherit;font-size:13px;font-weight:600;min-height:40px;padding:6px 14px;border-radius:8px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink);cursor:pointer}
.nfq-ga-fhir:hover{border-color:var(--nfq-brand);color:var(--nfq-accent-text)}
.nfq-ga-pdf{flex:none;font:inherit;font-size:13px;font-weight:600;min-height:40px;padding:6px 14px;border-radius:8px;border:1px solid var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent);cursor:pointer}
.nfq-ga-grid{margin-top:16px;border:1px solid var(--nfq-line);border-radius:10px;overflow:hidden}
.nfq-ga-row{display:grid;grid-template-columns:minmax(150px,1fr) 2fr 2fr}
.nfq-ga-grid[data-cols="3"] .nfq-ga-row{grid-template-columns:minmax(140px,1fr) 2fr 2fr 2fr}
.nfq-ga-row>span{padding:12px 14px;border-top:1px solid var(--nfq-line)}
.nfq-ga-row.head>span{border-top:0;background:var(--nfq-sunken);font-size:12px;font-weight:650;color:var(--nfq-ink-2)}
.nfq-ga-drug{display:grid;gap:2px}
.nfq-ga-drug small{font-size:12px;color:var(--nfq-ink-3)}
.nfq-ga-cell{display:grid;gap:3px;font-size:13px;line-height:1.4;border-left:4px solid var(--nfq-line-strong)}
.nfq-ga-cell[data-tone="yes"]{border-left-color:var(--nfq-brand)}
.nfq-ga-cell[data-tone="no"]{border-left-color:var(--nfq-ink-3)}
.nfq-ga-cell[data-tone="maybe"]{border-left-color:var(--nfq-accent-text);border-left-style:dashed}
.nfq-ga-cell b{font-size:14px}
.nfq-ga-cell small{color:var(--nfq-ink-3)}
.nfq-ga-cell em{font-style:normal;font-weight:600;color:var(--nfq-ink)}
.nfq-ga-cell a{font-size:12px;color:var(--nfq-accent-text)}
.nfq-ga-h3{margin:20px 0 8px;font-size:15px}
.nfq-ga-alleles{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
.nfq-ga-allele{border:1px solid var(--nfq-line);border-radius:10px;padding:12px 14px}
.nfq-ga-allele header{display:flex;align-items:baseline;gap:8px}
.nfq-ga-allele header small{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--nfq-ink-3)}
.nfq-ga-allele header a{font-size:17px;font-weight:700;color:var(--nfq-accent-text)}
.nfq-ga-allele dl{margin:8px 0 0;display:grid;gap:4px}
.nfq-ga-allele dl div{display:grid;grid-template-columns:100px 1fr;gap:8px;font-size:13px}
.nfq-ga-allele dt{color:var(--nfq-ink-3)}
.nfq-ga-allele dd{margin:0}
.nfq-ga-reported{background:var(--nfq-sunken);border-radius:8px;padding:8px 12px 8px 26px}
.nfq-ga-trials{margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.5}
.nfq-ga-trials a{font-weight:600;color:var(--nfq-accent-text)}
.nfq-ga-trials small{color:var(--nfq-ink-3)}
.nfq-ga-phase{margin:6px 0 0;font-size:12.5px;line-height:1.45;color:var(--nfq-ink-3);max-width:70ch}
.nfq-ga-complex{display:grid;gap:4px;margin:0 0 14px;padding:10px 14px;border-radius:10px;border:1px solid var(--nfq-line-strong);border-left:3px solid var(--nfq-accent-text);background:var(--nfq-sunken);font-size:13px;line-height:1.5}
.nfq-ga-complex b{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--nfq-accent-text)}
.nfq-ga-evidence{grid-column:1/-1;margin:2px 0 4px;padding:8px 12px 8px 26px;border-radius:8px;background:var(--nfq-sunken);font-size:12.5px;line-height:1.5}
.nfq-ga-evidence li+li{margin-top:4px}
.nfq-ga-evidence li[data-finding="reduced"] b{color:var(--nfq-danger,var(--nfq-ink))}
.nfq-ga-evidence a{margin-left:4px}
.nfq-ga-route{margin-top:6px;border:1px solid var(--nfq-line-strong);border-radius:12px;padding:4px 16px 12px;background:var(--nfq-paper)}
.nfq-ga-route-why{margin:0 0 6px;font-size:13.5px;font-weight:600;color:var(--nfq-ink)}
.nfq-ga-route ol{margin:6px 0 0;padding-left:22px;display:grid;gap:10px}
.nfq-ga-route li{font-size:13px;line-height:1.55}
.nfq-ga-route li b{display:block;font-size:13.5px}
.nfq-ga-route li span{display:block;color:var(--nfq-ink-2)}
.nfq-ga-route-alleles{margin-top:2px;font-weight:600;color:var(--nfq-ink)!important}
.nfq-ga-route li small{display:block;margin-top:2px;font-size:12px}
.nfq-ga-safe{margin-top:6px}
.nfq-ga-safe-med{border:1px solid var(--nfq-line);border-radius:10px;margin-top:8px;background:var(--nfq-paper)}
.nfq-ga-safe-med summary{cursor:pointer;padding:10px 14px;font-size:14px;min-height:24px}
.nfq-ga-safe-med[open] summary{border-bottom:1px solid var(--nfq-line)}
.nfq-ga-safe-med>a{display:inline-block;margin:0 14px 12px;font-size:12.5px}
.nfq-ga-safe-group{padding:8px 14px 2px}
.nfq-ga-safe-group h4{margin:4px 0 6px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--nfq-accent-text)}
.nfq-ga-safe-group dl{margin:0;display:grid;gap:6px}
.nfq-ga-safe-group dl div{display:grid;grid-template-columns:200px 1fr;gap:10px;font-size:13px;line-height:1.5}
.nfq-ga-safe-group dt{color:var(--nfq-ink-2);font-weight:600}
.nfq-ga-safe-group dd{margin:0}
.nfq-ga-safe-group small{color:var(--nfq-ink-3);white-space:nowrap}
.nfq-ga-safe-general{margin:10px 0 0;padding-left:18px;font-size:12.5px;line-height:1.55;color:var(--nfq-ink-2)}
@media(max-width:620px){.nfq-ga-safe-group dl div{grid-template-columns:1fr;gap:2px}}
.nfq-ga-notice{margin:16px 0 0;font-size:12.5px;color:var(--nfq-ink-2);background:var(--nfq-sunken);border-radius:8px;padding:8px 12px}
.nfq-ga-link{font:inherit;background:none;border:0;padding:0 4px;color:var(--nfq-accent-text);text-decoration:underline;cursor:pointer;min-height:40px}
@media (max-width:720px){.nfq-ga-row{grid-template-columns:1fr}.nfq-ga-row.head{display:none}.nfq-ga-cell{border-top:0!important}.nfq-ga-head{flex-direction:column}}
.nfq-ga-allele dd[data-predicted]{font-style:italic}
.nfq-ga-allele dd[data-lab="responsive"]{color:var(--nfq-brand);font-weight:600}
.nfq-ga-sources{margin-top:8px;font-size:12px}
.nfq-ga-orig{opacity:.7;font-style:italic}
.nfq-ga-fresh{display:block;font-size:11px;opacity:.75}
.nfq-ga-fresh[data-overdue]{opacity:1;color:#9a5b00}
.nfq-ga-age{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px 12px;margin-top:10px;font-size:12.5px;color:var(--nfq-ink-2)}
.nfq-ga-age>span{width:100%;font-weight:600;color:var(--nfq-ink)}
.nfq-ga-age label{display:grid;gap:2px;font-size:12px}
.nfq-ga-age input{font:inherit;font-size:14px;width:72px;min-height:36px;padding:4px 8px;border:1px solid var(--nfq-line-strong);border-radius:6px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-ga-age small{width:100%;color:var(--nfq-danger)}
.nfq-ga-agerow{display:block;margin-top:6px;padding:6px 8px;border-radius:6px;font-size:12px;line-height:1.45;border-left:3px solid var(--nfq-line-strong);background:var(--nfq-sunken);color:var(--nfq-ink-2)}
.nfq-ga-agerow[data-tone="yes"]{border-left-color:var(--nfq-success)}
.nfq-ga-agerow[data-tone="no"]{border-left-color:var(--nfq-danger)}
.nfq-ga-agerow[data-tone="maybe"]{border-left-color:var(--nfq-warning)}
.nfq-ga-sns{display:block;margin-top:6px;padding:6px 8px;border-radius:6px;background:var(--nfq-sunken);font-size:12px;line-height:1.45;color:var(--nfq-ink-2)}
.nfq-ga-sns b{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--nfq-accent-text);margin-right:4px}
.nfq-ga-sns[data-tone="no"] b{color:var(--nfq-ink-3)}
.nfq-ga-sns a{display:block;margin-top:2px}
</style>

<script setup lang="ts">
// MDT genotype report. One answer everywhere: this page shows the same GenotypeAnswer component
// as the Genotype page. A saved case shows the answer frozen when it was saved (the server
// refuses later edits) and, when today's rules give a different answer, today's answer below it.
// A case saved under the retired original rules shows that rule's stored verdict, labelled,
// with today's answer. The PDF is the answer's own document, with the case details.
import {computed,onMounted,ref} from 'vue';
import {dateTime,t} from '../i18n';
import {useRoute} from 'vue-router';
import {authController} from '../services/authSession';
import {configuredGenotypeCaseClient,GenotypeCaseError,type SavedCase} from '../services/genotypeCases';
import type {CaseDetails} from '../services/genotypeAnswer';
import GenotypeAnswer from '../components/GenotypeAnswer.vue';

const route=useRoute();
const ID=/^[1-9]\d{0,17}$/;
const caseId=String(route.query.case??'');
const a=String(route.query.a??'');const b=String(route.query.b??'');
const saved=ref<SavedCase|null>(null);
const state=ref<'loading'|'ready'|'error'>('loading');
const message=ref('');

onMounted(async()=>{
 try{
  if(ID.test(caseId)){
   const client=configuredGenotypeCaseClient(authController);
   if(!client)throw new GenotypeCaseError('forbidden',t('mdt.signInCases'));
   saved.value=await client.get(caseId);
  }else if(!(ID.test(a)&&ID.test(b)))throw new Error(t('mdt.openFromGenotype'));
  state.value='ready';
 }catch(error){message.value=error instanceof Error?error.message:'The report could not be prepared.';state.value='error';}
});

const details=computed<CaseDetails|null>(()=>saved.value?{caseCode:saved.value.caseCode,note:saved.value.note,savedAt:saved.value.savedAt,
 author:saved.value.author,changed:saved.value.changed}:null);
const pair=computed(()=>{const g=saved.value?.current;return g?{a:String(g.alleles[0].id),b:String(g.alleles[1].id)}:{a,b};});
const fmt=(d:string)=>dateTime(d,'long');
</script>

<template>
 <main class="nfq-mdt-page">
  <div class="nfq-mdt-controls">
   <router-link :to="{path:'/genotype',query:pair.a?{a:pair.a,b:pair.b}:{}}" class="nfq-mdt-back">{{t('mdt.back')}}</router-link>
  </div>
  <p v-if="state==='loading'" role="status">{{t('mdt.loading')}}</p>
  <p v-else-if="state==='error'" role="alert">{{message}}</p>

  <template v-else-if="saved">
   <section class="nfq-mdt-case" data-testid="mdt-report" aria-labelledby="nfq-mdt-case-title">
    <p class="nfq-mdt-kicker">{{t('mdt.savedCase')}}</p>
    <h1 id="nfq-mdt-case-title">{{saved.caseCode||t('gc.case',{id:saved.id})}}</h1>
    <dl class="nfq-mdt-meta">
     <div><dt>{{t('mdt.caseSaved')}}</dt><dd>{{t('mdt.savedBy',{when:fmt(saved.savedAt),who:saved.author})}}</dd></div>
     <div><dt>{{t('mdt.rule')}}</dt><dd data-testid="mdt-rule">{{saved.ruleVersion}}</dd></div>
     <div v-if="saved.note"><dt>{{t('mdt.note')}}</dt><dd>{{saved.note}}</dd></div>
    </dl>
    <p v-if="saved.answer&&saved.changed" class="nfq-mdt-changed" role="note" data-testid="mdt-changed">{{t('mdt.changed')}}</p>
    <div v-if="saved.retired" class="nfq-mdt-changed" role="note" data-testid="mdt-retired">
     <p>{{t('mdt.retired',{rule:saved.retired.rule,label:saved.retired.label})}}</p>
     <p v-if="saved.retired.eligible.length">{{t('mdt.retiredList',{list:saved.retired.eligible.join(', ')})}}</p>
     <p>{{t('mdt.retiredToday')}}</p>
    </div>
   </section>
   <GenotypeAnswer v-if="saved.answer" :frozen="saved.answer" :saved="details" :kicker="t('mdt.asSaved')"/>
   <GenotypeAnswer v-if="!saved.answer||saved.changed" :frozen="saved.current" :kicker="t('mdt.today')"/>
  </template>

  <GenotypeAnswer v-else :first="a" :second="b"/>
 </main>
</template>

<style scoped>
.nfq-mdt-page{max-width:1080px;margin:0 auto;padding:24px;color:var(--nfq-ink)}
.nfq-mdt-controls{margin-bottom:14px}
.nfq-mdt-back{font-size:14px;color:var(--nfq-accent-text)}
.nfq-mdt-case{border:1px solid var(--nfq-line-strong);border-radius:14px;background:var(--nfq-paper);padding:18px 22px}
.nfq-mdt-kicker{margin:0;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--nfq-accent-text)}
.nfq-mdt-case h1{margin:4px 0 10px;font-size:22px}
.nfq-mdt-meta{margin:0;display:grid;gap:4px;font-size:13px}
.nfq-mdt-meta div{display:flex;gap:10px}.nfq-mdt-meta dt{color:var(--nfq-ink-3);min-width:120px}.nfq-mdt-meta dd{margin:0}
.nfq-mdt-changed{margin:12px 0 0;padding:10px 14px;border-left:4px solid var(--nfq-warning);background:var(--nfq-sunken);border-radius:6px;font-size:13.5px;line-height:1.5}
.nfq-mdt-changed p{margin:0}.nfq-mdt-changed p+p{margin-top:4px}
@media(max-width:640px){.nfq-mdt-page{padding:14px}.nfq-mdt-meta div{flex-direction:column;gap:0}}
</style>

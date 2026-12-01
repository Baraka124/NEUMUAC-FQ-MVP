<script setup lang="ts">
// Usage measurement switch (administrators only). Off by default; turning it on is
// audited and requires confirming that the privacy notice declares it.
import {onMounted,ref} from 'vue';
import type {UsageAdminClient,UsageSettings} from '../services/usageAdmin';
import {shortDate} from '../domain/sourceVerdict';

const props=defineProps<{client:UsageAdminClient|null}>();
const s=ref<UsageSettings|null>(null);
const state=ref<'loading'|'ready'|'error'>('loading');
const retention=ref(395);
const confirmNotice=ref(false);
const busy=ref(false);
const notice=ref('');
async function load(){
 if(!props.client){state.value='error';return;}
 try{s.value=await props.client.settings();retention.value=s.value.retentionDays;state.value='ready';}catch{state.value='error';}
}
onMounted(load);
async function change(enabled:boolean){
 if(!props.client||!s.value)return;
 if(enabled&&!confirmNotice.value){notice.value='Confirm that the privacy notice declares usage measurement first.';return;}
 busy.value=true;notice.value='';
 try{await props.client.set(enabled,retention.value,enabled?'Activated with privacy notice confirmed':'Deactivated');
  notice.value=enabled?'Usage measurement is on. New page loads start recording.':'Usage measurement is off. Nothing new is recorded.';
  confirmNotice.value=false;await load();}
 catch(e){notice.value=e instanceof Error?e.message:'The setting could not be changed.';}
 finally{busy.value=false;}
}
async function saveRetention(){if(s.value)await change(s.value.enabled);}
</script>

<template>
 <section class="nfq-usage" aria-labelledby="nfq-usage-title" data-testid="admin-usage">
  <header>
   <div>
    <h3 id="nfq-usage-title">Usage measurement</h3>
    <p>First-party only, stored in this project's database. While off, nothing is recorded and visitors' browsers make no further requests. Only administrators see results.</p>
   </div>
   <span v-if="s" class="nfq-usage-state" :data-on="s.enabled" data-testid="admin-usage-state">{{s.enabled?'On':'Off'}}</span>
  </header>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-usage-muted">Checking…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-usage-muted">The setting could not be read. <button type="button" class="nfq-usage-link" @click="load">Retry</button></p>
  <template v-else-if="s">
   <dl class="nfq-usage-facts">
    <div><dt>Events stored</dt><dd>{{s.events.toLocaleString('en-GB')}}</dd></div>
    <div><dt>Collected since</dt><dd>{{s.firstEvent?shortDate(s.firstEvent.slice(0,10)):'—'}}</dd></div>
    <div><dt>Keep raw events for</dt><dd><input v-model.number="retention" type="number" min="30" max="800" aria-label="Retention in days"/> days <button v-if="retention!==s.retentionDays" type="button" class="nfq-usage-link" :disabled="busy" @click="saveRetention">Save</button></dd></div>
   </dl>
   <div class="nfq-usage-actions">
    <template v-if="!s.enabled">
     <label><input v-model="confirmNotice" type="checkbox"/> The privacy notice tells users that anonymous and account-level usage is measured.</label>
     <button type="button" class="nfq-usage-on" :disabled="busy||!confirmNotice" data-testid="admin-usage-enable" @click="change(true)">Turn on</button>
    </template>
    <button v-else type="button" :disabled="busy" data-testid="admin-usage-disable" @click="change(false)">Turn off</button>
   </div>
   <p v-if="notice" role="status" class="nfq-usage-muted">{{notice}}</p>
   <details v-if="s.history.length" class="nfq-usage-history"><summary>Change history ({{s.history.length}})</summary>
    <ol><li v-for="(h,i) in s.history" :key="i">{{new Date(h.at).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})}} · turned {{h.enabled?'on':'off'}}</li></ol>
   </details>
  </template>
 </section>
</template>

<style scoped>
.nfq-usage{border:1px solid var(--nfq-line);border-radius:10px;padding:16px 18px;margin:16px 0;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-usage header{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
.nfq-usage h3{margin:0;font-size:16px}
.nfq-usage header p,.nfq-usage-muted{margin:4px 0 0;font-size:13px;color:var(--nfq-ink-3)}
.nfq-usage-state{flex:none;font-size:12px;font-weight:650;padding:3px 10px;border-radius:999px;border:1px solid var(--nfq-line-strong);color:var(--nfq-ink-3)}
.nfq-usage-state[data-on="true"]{border-color:var(--nfq-brand);color:var(--nfq-accent-text)}
.nfq-usage-facts{display:flex;flex-wrap:wrap;gap:10px 28px;margin:12px 0 0}
.nfq-usage-facts dt{font-size:11px;font-weight:650;letter-spacing:.05em;text-transform:uppercase;color:var(--nfq-ink-3)}
.nfq-usage-facts dd{margin:3px 0 0;font-size:14px;display:flex;align-items:center;gap:6px}
.nfq-usage-facts input{width:78px;font:inherit;font-size:13px;min-height:36px;padding:4px 8px;border:1px solid var(--nfq-line-strong);border-radius:6px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-usage-actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:14px}
.nfq-usage-actions label{display:flex;gap:8px;align-items:flex-start;font-size:13px;color:var(--nfq-ink-2);flex:1 1 320px}
.nfq-usage-actions input{accent-color:var(--nfq-brand);margin-top:3px}
.nfq-usage-actions button{font:inherit;font-size:13px;min-height:40px;padding:5px 14px;border-radius:8px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink);cursor:pointer}
.nfq-usage-actions .nfq-usage-on{border-color:var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent);font-weight:600}
.nfq-usage-actions button:disabled{opacity:.6;cursor:not-allowed}
.nfq-usage-link{font:inherit;font-size:13px;background:none;border:0;padding:0 4px;color:var(--nfq-accent-text);text-decoration:underline;cursor:pointer;min-height:36px}
.nfq-usage-history{margin-top:10px;font-size:12.5px;color:var(--nfq-ink-3)}
.nfq-usage-history summary{cursor:pointer;min-height:32px;display:flex;align-items:center}
.nfq-usage-history ol{margin:4px 0 0;padding-left:18px}
@media (max-width:640px){.nfq-usage header{flex-direction:column}}
</style>

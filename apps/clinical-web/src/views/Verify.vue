<script setup lang="ts">
// Public verification of a saved PDF: the code printed in its footer opens the exact content
// that was issued, with the data versions behind it.
import {computed,ref,watch} from 'vue';
import {useRoute,useRouter} from 'vue-router';
import {CODE,configuredReproducibility,verifyDocument,versionsLine,type VerifiedDocument} from '../services/dataVersions';
import {openPreview} from '../documents/preview';
import {changePassportDocument,decodeShared,isSharedPassport} from '../services/changePassports';

const route=useRoute(),router=useRouter();
const config=configuredReproducibility();
const input=ref(String(route.params.code??'').toUpperCase());
const result=ref<VerifiedDocument|null>(null);
const state=ref<'idle'|'loading'|'found'|'missing'|'invalid'|'error'>('idle');
const issued=computed(()=>result.value?new Date(result.value.issuedAt).toLocaleString('en-GB',{dateStyle:'long',timeStyle:'short'}):'');

async function check(code:string){
 const c=code.trim().toUpperCase();result.value=null;
 if(!c){state.value='idle';return;}
 if(!CODE.test(c)){state.value='invalid';return;}
 if(!config){state.value='error';return;}
 state.value='loading';
 try{result.value=await verifyDocument(config,c);state.value=result.value?'found':'missing';}
 catch{state.value='error';}
}
watch(()=>route.params.code,c=>{input.value=String(c??'').toUpperCase();void check(input.value);},{immediate:true});
function submit(){void router.replace('/verify/'+input.value.trim().toUpperCase());}
// A change passport is kept as its own record and laid out here with the same reader as the review page.
const passport=computed(()=>{const r=result.value;if(!r||r.content||!isSharedPassport(r.raw))return null;try{return decodeShared(r.raw);}catch{return null;}});
function view(){const r=result.value;if(!r)return;const doc=r.content??(passport.value?changePassportDocument(passport.value):null);
 if(doc)openPreview({...doc,stamp:{versions:versionsLine(r.dataVersions),code:r.code}});}
</script>

<template>
 <div class="page nfq-verify" data-testid="verify-page">
  <header>
   <p class="nfq-verify-kicker">Document verification</p>
   <h1>Check a neumuacFQ PDF</h1>
   <p>Every PDF saved by a research account carries a code in its footer. The code opens the exact content that was issued and the data it was based on.</p>
  </header>
  <form class="nfq-verify-form" @submit.prevent="submit">
   <label for="nfq-verify-code">Verification code</label>
   <div><input id="nfq-verify-code" v-model="input" autocomplete="off" spellcheck="false" placeholder="ABCD-EFGH-JKLM" maxlength="14"/><button type="submit">Verify</button></div>
  </form>
  <p v-if="state==='loading'" role="status" class="nfq-loading">Checking…</p>
  <p v-else-if="state==='invalid'" role="alert">A code has three groups of four letters or digits, for example ABCD-EFGH-JKLM.</p>
  <p v-else-if="state==='missing'" role="alert" data-testid="verify-missing">No document was issued with this code. The PDF was not produced by neumuacFQ, or the code was mistyped.</p>
  <p v-else-if="state==='error'" role="alert">The verification service could not be reached.</p>
  <section v-else-if="state==='found'&&result" class="nfq-verify-card" data-testid="verify-found">
   <p class="nfq-verify-ok">Issued by neumuacFQ</p>
   <h2>{{result.title}}</h2>
   <dl>
    <div><dt>Document</dt><dd>{{result.kind}}</dd></div>
    <div><dt>Issued</dt><dd>{{issued}}</dd></div>
    <div><dt>Code</dt><dd><code>{{result.code}}</code></dd></div>
    <div><dt>Data used</dt><dd>{{versionsLine(result.dataVersions)}}</dd></div>
    <div><dt>Content SHA-256</dt><dd><code class="nfq-verify-hash">{{result.sha256}}</code></dd></div>
   </dl>
   <p>Compare the PDF you hold with the issued content below. Any difference means the PDF was changed after it was issued.</p>
   <button v-if="result.content||passport" type="button" data-testid="verify-view" @click="view">View the issued document</button>
  </section>
 </div>
</template>

<style scoped>
.nfq-verify{max-width:760px}
.nfq-verify-kicker{margin:0;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--nfq-accent-text)}
.nfq-verify h1{margin:4px 0 6px}
.nfq-verify header p{color:var(--nfq-ink-2);margin:0}
.nfq-verify-form{margin:20px 0}
.nfq-verify-form label{display:block;font-size:13px;font-weight:600;margin-bottom:6px}
.nfq-verify-form div{display:flex;gap:8px;flex-wrap:wrap}
.nfq-verify-form input{flex:1 1 220px;font:inherit;font-size:18px;letter-spacing:.08em;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;min-height:44px;padding:6px 12px;border:1px solid var(--nfq-line-strong);border-radius:8px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-verify-form button,.nfq-verify-card button{font:inherit;font-weight:600;min-height:44px;padding:6px 18px;border-radius:8px;border:1px solid var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent);cursor:pointer}
.nfq-verify-card{border:1px solid var(--nfq-line-strong);border-left:4px solid var(--nfq-brand);border-radius:12px;background:var(--nfq-paper);padding:18px 20px}
.nfq-verify-ok{margin:0;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--nfq-accent-text)}
.nfq-verify-card h2{margin:4px 0 10px}
.nfq-verify-card dl{display:grid;gap:6px;margin:0 0 12px}
.nfq-verify-card dl div{display:grid;grid-template-columns:140px 1fr;gap:10px;font-size:14px}
.nfq-verify-card dt{color:var(--nfq-ink-3)}
.nfq-verify-card dd{margin:0}
.nfq-verify-hash{font-size:11.5px;overflow-wrap:anywhere}
.nfq-verify-card p{font-size:13px;color:var(--nfq-ink-2)}
@media (max-width:560px){.nfq-verify-card dl div{grid-template-columns:1fr}}
</style>

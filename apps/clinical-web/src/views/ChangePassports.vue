<script setup lang="ts">
// What's changed: one change passport per significant change in what the platform answers.
// Drafts wait here for a reviewer or administrator; approval freezes a shareable copy with a
// verification code. Case counts are shown here only, never in the shared copy.
import {computed,ref,watch} from 'vue';
import {authController} from '../services/authSession';
import {researcherRole} from '../services/researchRole';
import {openPreview} from '../documents/preview';
import {verifyUrl} from '../services/dataVersions';
import {REGIMEN_SHORT} from '../services/genotypeAnswer';
import {dayText} from '../services/sourceFreshness';
import {affectedLine,changePassportDocument,ChangePassportError,configuredChangePassports,ROLE_TEXT,SIGNIFICANCE_TEXT,sourceLine,STATUS_TEXT,type ChangePassport,type PassportList} from '../services/changePassports';
import {refreshPassportCount} from '../services/passportCount';

const api=configuredChangePassports(authController);
const role=computed(()=>researcherRole.phase==='verified'?researcherRole.role:null);
const allowed=computed(()=>role.value==='reviewer'||role.value==='administrator');
const list=ref<PassportList|null>(null);
const state=ref<'idle'|'loading'|'ready'|'error'>('idle');
const message=ref('');
const notes=ref<Record<number,string>>({});
const armed=ref<{id:number;decision:'approved'|'dismissed'}|null>(null);
const busy=ref<number|null>(null);
const notice=ref('');

async function load(){
 if(!api||!allowed.value)return;
 state.value='loading';
 try{list.value=await api.list();state.value='ready';}
 catch(e){message.value=e instanceof ChangePassportError?e.message:'The change passports could not be loaded.';state.value='error';}
}
watch(allowed,()=>void load(),{immediate:true});

// Two clicks: the first arms the decision, the second records it under the signed-in reviewer.
async function decide(p:ChangePassport,decision:'approved'|'dismissed'){
 if(!api)return;
 if(armed.value?.id!==p.passportId||armed.value.decision!==decision){armed.value={id:p.passportId,decision};notice.value='';return;}
 armed.value=null;busy.value=p.passportId;
 try{
  const r=await api.decide(p.passportId,decision,notes.value[p.passportId]??'');
  notice.value=decision==='approved'?'Passport '+p.passportId+' approved. Verification code '+r.documentCode+'.':'Passport '+p.passportId+' dismissed.';
  await load();void refreshPassportCount();
 }catch(e){notice.value=e instanceof ChangePassportError?e.message:'The decision was not recorded.';}
 finally{busy.value=null;}
}
function share(p:ChangePassport){
 if(!p.documentCode)return;
 openPreview({...changePassportDocument(p),stamp:{versions:p.ruleTo?'rule '+p.ruleTo:'',code:p.documentCode,verifyUrl:verifyUrl(p.documentCode)}});
}
const when=(iso:string|null)=>iso?dayText(iso.slice(0,10)):'';
</script>

<template>
 <div class="page nfq-cp-page nfq-science-ui">
  <header class="nfq-cp-head">
   <span class="nfq-cp-eyebrow">CHANGE PASSPORTS</span>
   <h1>What's changed</h1>
   <p>Each significant change in what the platform answers, with who it concerns, the effect per medicine, what to do and the sources with the date of their information. Approve one to share it with clinicians as a PDF with a verification code.</p>
  </header>
  <p v-if="!allowed" class="nfq-cp-muted" data-testid="cp-forbidden">Change passports are for reviewers and administrators.</p>
  <p v-else-if="state==='loading'" role="status" class="nfq-loading">Loading the change passports…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-cp-muted">{{message}} <button type="button" class="nfq-cp-link" @click="load">Retry</button></p>
  <template v-else-if="list">
   <p class="nfq-cp-count" data-testid="cp-open">{{list.open}} awaiting review · {{list.passports.length}} in total</p>
   <p v-if="notice" role="status" class="nfq-cp-notice" data-testid="cp-notice">{{notice}}</p>
   <p v-if="!list.passports.length" class="nfq-cp-muted">No change passports yet.</p>
   <article v-for="p in list.passports" :key="p.passportId" class="nfq-cp" :data-status="p.status" :data-testid="'cp-'+p.passportId">
    <header>
     <div class="nfq-cp-tags"><span class="nfq-cp-chip" :data-status="p.status">{{STATUS_TEXT[p.status]}}</span><span>{{SIGNIFICANCE_TEXT[p.significance]}}</span><span>Effective {{when(p.effectiveOn)}}</span><span v-if="p.ruleFrom||p.ruleTo">{{p.ruleFrom??'—'}} → {{p.ruleTo??'—'}}</span></div>
     <h2>{{p.headline}}</h2>
     <p>{{p.summary}}</p>
    </header>
    <div class="nfq-cp-ba">
     <div><h3>Before</h3><p>{{p.before}}</p></div>
     <div><h3>Now</h3><p>{{p.after}}</p></div>
    </div>
    <table class="nfq-cp-table" :data-testid="'cp-impact-'+p.passportId">
     <thead><tr><th scope="col">Medicine</th><th scope="col">Where</th><th scope="col">Before</th><th scope="col">Now</th></tr></thead>
     <tbody><tr v-for="(i,k) in p.impact" :key="k"><th scope="row">{{REGIMEN_SHORT[i.regimenId]}}</th><td>{{ROLE_TEXT[i.role]}}</td><td>{{i.before}}</td><td>{{i.after}}</td></tr></tbody>
    </table>
    <details>
     <summary>Who it concerns</summary>
     <ul class="nfq-cp-concerns"><li v-for="c in p.concerns" :key="c.label"><b>{{c.label}}.</b> {{c.variants}}</li></ul>
    </details>
    <p class="nfq-cp-action"><b>What to do.</b> {{p.action}}</p>
    <ul class="nfq-cp-sources" :data-testid="'cp-sources-'+p.passportId">
     <li v-for="x in p.sources" :key="x.key"><a :href="x.url" target="_blank" rel="noopener noreferrer">{{x.title}}</a> · {{sourceLine(x)}}</li>
    </ul>
    <p v-if="p.affected" class="nfq-cp-admin" :data-testid="'cp-affected-'+p.passportId"><b>On this platform (not shared):</b> {{affectedLine(p.affected)}}.</p>
    <p v-if="p.supersedes" class="nfq-cp-muted">Follows passport {{p.supersedes.passportId}}<template v-if="p.supersedes.code"> ({{p.supersedes.code}})</template>: {{p.supersedes.headline}}</p>
    <footer v-if="p.status==='draft'" class="nfq-cp-decide">
     <label>Note (required to dismiss)<textarea v-model="notes[p.passportId]" maxlength="1000" rows="2" :data-testid="'cp-note-'+p.passportId"></textarea></label>
     <div>
      <button type="button" class="nfq-cp-approve" :disabled="busy===p.passportId" :data-testid="'cp-approve-'+p.passportId" @click="decide(p,'approved')">{{armed?.id===p.passportId&&armed.decision==='approved'?'Confirm: approve and freeze':'Approve for sharing'}}</button>
      <button type="button" class="nfq-cp-dismiss" :disabled="busy===p.passportId" :data-testid="'cp-dismiss-'+p.passportId" @click="decide(p,'dismissed')">{{armed?.id===p.passportId&&armed.decision==='dismissed'?'Confirm: dismiss':'Dismiss'}}</button>
     </div>
    </footer>
    <footer v-else class="nfq-cp-decided">
     <span>{{STATUS_TEXT[p.status]}} {{when(p.decidedAt)}}<template v-if="p.decidedBy"> by {{p.decidedBy}}</template><template v-if="p.decisionNote"> · {{p.decisionNote}}</template></span>
     <button v-if="p.documentCode" type="button" class="nfq-cp-approve" :data-testid="'cp-share-'+p.passportId" @click="share(p)">Passport · PDF ({{p.documentCode}})</button>
    </footer>
   </article>
  </template>
 </div>
</template>

<style scoped>
.nfq-cp-page{max-width:980px}
.nfq-cp-head h1{margin:4px 0}
.nfq-cp-head p{color:var(--nfq-ink-3);max-width:70ch;line-height:1.5}
.nfq-cp-eyebrow{font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--nfq-accent-text)}
.nfq-cp-muted{color:var(--nfq-ink-3);font-size:13px}
.nfq-cp-count{font-weight:650;margin:14px 0 6px}
.nfq-cp-notice{padding:8px 12px;border-radius:8px;background:var(--nfq-sunken)}
.nfq-cp{border:1px solid var(--nfq-line-strong);border-radius:14px;background:var(--nfq-paper);padding:18px 22px;margin:16px 0;color:var(--nfq-ink)}
.nfq-cp[data-status="draft"]{border-left:4px solid var(--nfq-brand)}
.nfq-cp h2{font-size:18px;margin:8px 0 4px}
.nfq-cp h3{font-size:12px;text-transform:uppercase;letter-spacing:.06em;margin:0 0 4px;color:var(--nfq-ink-3)}
.nfq-cp p{line-height:1.5}
.nfq-cp-tags{display:flex;flex-wrap:wrap;gap:8px;font-size:12px;color:var(--nfq-ink-3)}
.nfq-cp-chip{font-weight:700;padding:2px 8px;border-radius:999px;background:var(--nfq-sunken);color:var(--nfq-ink)}
.nfq-cp-chip[data-status="approved"]{background:#e3f2e8;color:#1d5c34}
.nfq-cp-ba{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:10px 0}
.nfq-cp-ba>div{background:var(--nfq-sunken);border-radius:10px;padding:10px 12px}
.nfq-cp-ba p{margin:0;font-size:13.5px}
.nfq-cp-table{width:100%;border-collapse:collapse;font-size:13px;margin:8px 0}
.nfq-cp-table th,.nfq-cp-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--nfq-line);vertical-align:top}
.nfq-cp details{margin:8px 0}.nfq-cp summary{cursor:pointer;font-weight:650;font-size:14px}
.nfq-cp-concerns{font-size:13px;line-height:1.5}
.nfq-cp-action{font-size:14px}
.nfq-cp-sources{font-size:12.5px;color:var(--nfq-ink-2);padding-left:18px}
.nfq-cp-admin{font-size:12.5px;color:var(--nfq-ink-3);border-top:1px dashed var(--nfq-line);padding-top:8px}
.nfq-cp-decide{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;justify-content:space-between;border-top:1px solid var(--nfq-line);padding-top:12px;margin-top:10px}
.nfq-cp-decide label{display:flex;flex-direction:column;font-size:12px;gap:4px;flex:1;min-width:240px}
.nfq-cp-decide textarea{font:inherit;font-size:13px;padding:6px 8px;border:1px solid var(--nfq-line-strong);border-radius:8px}
.nfq-cp-decide>div{display:flex;gap:8px}
.nfq-cp-decided{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;border-top:1px solid var(--nfq-line);padding-top:10px;margin-top:10px;font-size:13px;color:var(--nfq-ink-3)}
.nfq-cp-approve,.nfq-cp-dismiss{font:inherit;font-size:13px;font-weight:600;min-height:40px;padding:6px 14px;border-radius:8px;cursor:pointer}
.nfq-cp-approve{border:1px solid var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent)}
.nfq-cp-dismiss{border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink)}
.nfq-cp-link{font:inherit;background:none;border:0;color:var(--nfq-accent-text);text-decoration:underline;cursor:pointer}
@media (max-width:640px){.nfq-cp-ba{grid-template-columns:1fr}.nfq-cp{padding:14px}}
</style>

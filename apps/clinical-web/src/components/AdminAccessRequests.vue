<script setup lang="ts">
// Administrator queue of outside-researcher access requests. Approval records the
// decision, then sends the standard guest invitation; capabilities are granted
// separately through the audited role management below.
import {onMounted,ref} from 'vue';
import {AccessRequestError,CAPABILITY_LABEL,type AccessRequest,type AccessRequestAdminClient} from '../services/accessRequests';
import {shortDate} from '../domain/sourceVerdict';

const props=defineProps<{client:AccessRequestAdminClient|null;invite:((email:string)=>Promise<void>)|null}>();
const emit=defineEmits<{(e:'invited'):void}>();
const filter=ref<'pending'|'all'>('pending');
const items=ref<readonly AccessRequest[]>([]);
const state=ref<'loading'|'ready'|'error'>('loading');
const busy=ref<number|null>(null);
const declining=ref<number|null>(null);
const note=ref('');
const notice=ref('');

async function load(){
 if(!props.client){state.value='error';return;}
 state.value='loading';
 try{items.value=await props.client.list(filter.value);state.value='ready';}catch{state.value='error';}
}
onMounted(load);
async function sendInvite(r:AccessRequest){
 if(!props.invite){notice.value='The invitation service is not enabled. Use the invitation panel when it is.';return false;}
 try{await props.invite(r.email);emit('invited');return true;}
 catch{notice.value='Approved, but the invitation for '+r.email+' could not be confirmed. Check invitation history before retrying.';return false;}
}
async function approve(r:AccessRequest){
 if(!props.client)return;busy.value=r.id;notice.value='';
 try{await props.client.decide(r.id,'approved');if(await sendInvite(r))notice.value='Approved. Invitation sent to '+r.email+'.';await load();}
 catch(e){notice.value=e instanceof AccessRequestError?e.message:'The decision could not be saved.';}
 finally{busy.value=null;}
}
async function retryInvite(r:AccessRequest){busy.value=r.id;notice.value='';if(await sendInvite(r))notice.value='Invitation sent to '+r.email+'.';await load();busy.value=null;}
async function decline(r:AccessRequest){
 if(!props.client)return;
 if(note.value.trim().length<5){notice.value='Give a short reason for declining (it is kept with the decision).';return;}
 busy.value=r.id;notice.value='';
 try{await props.client.decide(r.id,'declined',note.value.trim());declining.value=null;note.value='';notice.value='Declined: '+r.email+'.';await load();}
 catch(e){notice.value=e instanceof AccessRequestError?e.message:'The decision could not be saved.';}
 finally{busy.value=null;}
}
function setFilter(f:'pending'|'all'){filter.value=f;void load();}
const pendingInvite=(r:AccessRequest)=>r.status==='approved'&&!r.invitation&&!r.hasAccount;
</script>

<template>
 <section class="nfq-arq" aria-labelledby="nfq-arq-title" data-testid="admin-access-requests">
  <header class="nfq-arq-head">
   <div><h3 id="nfq-arq-title">Access requests</h3><p>Researchers outside the department ask from the public "Request access" page. Approving sends a guest invitation; research permissions are assigned separately.</p></div>
   <div class="nfq-arq-filter" role="group" aria-label="Show requests">
    <button type="button" :aria-pressed="filter==='pending'" @click="setFilter('pending')">Pending</button>
    <button type="button" :aria-pressed="filter==='all'" @click="setFilter('all')">All</button>
   </div>
  </header>
  <p v-if="notice" role="status" class="nfq-arq-notice">{{notice}}</p>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-arq-muted">Loading requests…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-arq-muted">Requests could not be loaded. <button type="button" class="nfq-arq-link" @click="load">Retry</button></p>
  <p v-else-if="!items.length" class="nfq-arq-muted">{{filter==='pending'?'No pending requests.':'No requests yet.'}}</p>
  <ol v-else class="nfq-arq-list">
   <li v-for="r in items" :key="r.id" :data-status="r.status" data-testid="access-request">
    <div class="nfq-arq-who">
     <strong>{{r.fullName}}</strong>
     <span>{{[r.position,r.institution,r.country].filter(Boolean).join(' · ')}}</span>
     <span class="nfq-arq-meta">{{r.email}}<template v-if="r.orcid"> · <a :href="'https://orcid.org/'+r.orcid" target="_blank" rel="noopener noreferrer">ORCID {{r.orcid}}</a></template> · {{shortDate(r.createdAt.slice(0,10))}} · {{r.language==='es'?'Español':'English'}}</span>
    </div>
    <p class="nfq-arq-purpose"><span>Asks for: {{CAPABILITY_LABEL[r.capability]}}</span><template v-if="r.purpose">{{r.purpose}}</template><em v-else>No research purpose given.</em></p>
    <div class="nfq-arq-state">
     <span v-if="r.status!=='pending'" class="nfq-arq-badge" :data-status="r.status">{{r.status}}<template v-if="r.decidedAt"> {{shortDate(r.decidedAt.slice(0,10))}}</template></span>
     <span v-if="r.invitation" class="nfq-arq-badge">invitation {{r.invitation.status}}</span>
     <span v-if="r.hasAccount" class="nfq-arq-badge">has an account</span>
     <span v-if="r.decisionNote" class="nfq-arq-note">“{{r.decisionNote}}”</span>
    </div>
    <div v-if="r.status==='pending'" class="nfq-arq-actions">
     <template v-if="declining===r.id">
      <label class="nfq-sr-only" :for="'nfq-arq-note-'+r.id">Reason for declining</label>
      <input :id="'nfq-arq-note-'+r.id" v-model="note" maxlength="600" placeholder="Reason (kept with the decision)"/>
      <button type="button" :disabled="busy===r.id" @click="decline(r)">Confirm decline</button>
      <button type="button" class="nfq-arq-link" @click="declining=null;note=''">Cancel</button>
     </template>
     <template v-else>
      <button type="button" class="nfq-arq-primary" :disabled="busy===r.id" data-testid="access-request-approve" @click="approve(r)">{{busy===r.id?'Working…':'Approve & invite'}}</button>
      <button type="button" :disabled="busy===r.id" @click="declining=r.id;note=''">Decline</button>
     </template>
    </div>
    <div v-else-if="pendingInvite(r)" class="nfq-arq-actions"><button type="button" :disabled="busy===r.id" @click="retryInvite(r)">Send invitation</button></div>
   </li>
  </ol>
 </section>
</template>

<style scoped>
.nfq-arq{border:1px solid var(--nfq-line);border-radius:10px;padding:16px 18px;margin:0 0 16px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-arq-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
.nfq-arq-head h3{margin:0;font-size:16px}
.nfq-arq-head p,.nfq-arq-muted,.nfq-arq-notice{margin:4px 0 0;font-size:13px;color:var(--nfq-ink-3)}
.nfq-arq-notice{color:var(--nfq-ink-2)}
.nfq-arq-filter{display:flex;border:1px solid var(--nfq-line-strong);border-radius:8px;overflow:hidden;flex:none}
.nfq-arq-filter button{font:inherit;font-size:12.5px;min-height:40px;padding:4px 12px;border:0;background:transparent;color:var(--nfq-ink-2);cursor:pointer}
.nfq-arq-filter button[aria-pressed="true"]{background:var(--nfq-sunken);color:var(--nfq-ink);font-weight:650}
.nfq-arq-list{list-style:none;margin:10px 0 0;padding:0}
.nfq-arq-list>li{border-top:1px solid var(--nfq-line);padding:12px 0;display:grid;gap:6px}
.nfq-arq-who{display:flex;flex-direction:column;gap:2px;font-size:13.5px}
.nfq-arq-who span{color:var(--nfq-ink-2)}
.nfq-arq-meta{font-size:12.5px;color:var(--nfq-ink-3)!important}
.nfq-arq-meta a{color:var(--nfq-accent-text)}
.nfq-arq-purpose{margin:0;font-size:13.5px;line-height:1.5;padding:8px 10px;border-radius:8px;background:var(--nfq-sunken);white-space:pre-wrap}
.nfq-arq-purpose span{display:block;font-size:11px;font-weight:650;letter-spacing:.05em;text-transform:uppercase;color:var(--nfq-ink-3);margin-bottom:3px}
.nfq-arq-state{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.nfq-arq-badge{font-size:11.5px;padding:2px 8px;border-radius:999px;border:1px solid var(--nfq-line-strong);color:var(--nfq-ink-2);text-transform:capitalize}
.nfq-arq-note{font-size:12.5px;color:var(--nfq-ink-3)}
.nfq-arq-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.nfq-arq-actions input{flex:1 1 240px;font:inherit;font-size:13px;min-height:40px;padding:6px 10px;border:1px solid var(--nfq-line-strong);border-radius:8px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-arq-actions button{font:inherit;font-size:13px;min-height:40px;padding:5px 12px;border-radius:8px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink);cursor:pointer}
.nfq-arq-actions .nfq-arq-primary{border-color:var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent);font-weight:600}
.nfq-arq-link{font:inherit;background:none!important;border:0!important;padding:0 4px;color:var(--nfq-accent-text)!important;text-decoration:underline;cursor:pointer;min-height:40px}
@media (max-width:640px){.nfq-arq-head{flex-direction:column}}
</style>

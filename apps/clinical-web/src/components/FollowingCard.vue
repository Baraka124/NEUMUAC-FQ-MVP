<script setup lang="ts">
// "Following": the variants this researcher follows and what official sources changed since
// they last looked, plus open curation work on them.
import {computed,onMounted,ref} from 'vue';
import {RouterLink} from 'vue-router';
import {authController} from '../services/authSession';
import {changeText,configuredFollowClient,type FollowedVariant} from '../services/follows';
import {shortDate} from '../domain/sourceVerdict';

const client=configuredFollowClient(authController);
const items=ref<readonly FollowedVariant[]>([]);
const state=ref<'loading'|'ready'|'error'>('loading');
const newTotal=computed(()=>items.value.reduce((a,i)=>a+i.newCount+i.newPapers,0));
async function load(){
 if(!client){state.value='error';return;}
 try{items.value=await client.list();state.value='ready';}catch{state.value='error';}
}
onMounted(load);
async function markAllSeen(){if(!client)return;try{await client.markSeen();await load();}catch{/* keep list */}}
const STATUS:Record<string,string>={all_agree:'Sources agree',catalogue_only:'Catalogue only',sources_disagree:'Sources disagree',
 official_uncertain:'Official sources uncertain',official_only:'Not interpreted in catalogue',no_interpretation:'No interpretation'};
</script>

<template>
 <section class="nfq-follow-card" aria-labelledby="nfq-follow-title" data-testid="following-card">
  <header>
   <div>
    <h2 id="nfq-follow-title">Following <span v-if="state==='ready'&&newTotal" class="nfq-follow-new">{{newTotal}} new</span></h2>
    <p>Variants you follow: what CFTR2 or ClinVar changed and which new papers name them since you last looked. The bot checks every month.</p>
   </div>
   <button v-if="newTotal" type="button" data-testid="following-mark-seen" @click="markAllSeen">Mark all as seen</button>
  </header>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-follow-muted">Loading…</p>
  <p v-else-if="state==='error'" class="nfq-follow-muted">Followed variants could not be loaded.</p>
  <p v-else-if="!items.length" class="nfq-follow-muted">You don't follow any variant yet. Open a variant and choose <strong>Follow</strong>.</p>
  <ul v-else>
   <li v-for="i in items" :key="i.variantId" :data-new="i.newCount+i.newPapers>0" data-testid="following-item">
    <div class="nfq-follow-top">
     <RouterLink :to="'/variants/'+i.variantId">{{i.legacyName}}</RouterLink>
     <small v-if="i.proteinName">{{i.proteinName}}</small>
     <span v-if="i.status" class="nfq-follow-status">{{STATUS[i.status]??i.status}}</span>
     <span v-if="i.newCount+i.newPapers" class="nfq-follow-new">{{i.newCount+i.newPapers}} new</span>
    </div>
    <p v-for="(c,k) in i.changes.slice(0,2)" :key="k" class="nfq-follow-change" :data-new="c.isNew">{{shortDate(c.toSnapshot)}} · {{changeText(c)}}</p>
    <p v-for="p in i.papers.slice(0,2)" :key="p.pmid" class="nfq-follow-change" :data-new="p.isNew" data-testid="following-paper">
     <a :href="'https://pubmed.ncbi.nlm.nih.gov/'+p.pmid+'/'" target="_blank" rel="noopener noreferrer">{{p.title??('PubMed '+p.pmid)}}</a>{{p.year?' · '+p.year:''}}{{p.inTitle?' · named in title':''}}
    </p>
    <p v-if="i.pendingProposals||i.openDrafts" class="nfq-follow-muted">
     <template v-if="i.pendingProposals">{{i.pendingProposals}} correction{{i.pendingProposals>1?'s':''}} awaiting review</template>
     <template v-if="i.pendingProposals&&i.openDrafts"> · </template>
     <template v-if="i.openDrafts">{{i.openDrafts}} bot draft{{i.openDrafts>1?'s':''}} in Helios</template>
    </p>
   </li>
  </ul>
 </section>
</template>

<style scoped>
.nfq-follow-card{border:1px solid var(--nfq-line);border-radius:12px;background:var(--nfq-paper);padding:18px 20px;color:var(--nfq-ink);margin:20px 0}
.nfq-follow-card header{display:flex;justify-content:space-between;gap:14px;align-items:flex-start}
.nfq-follow-card h2{margin:0;font-size:18px;display:flex;align-items:center;gap:8px}
.nfq-follow-card header p,.nfq-follow-muted{margin:4px 0 0;font-size:13px;color:var(--nfq-ink-3)}
.nfq-follow-card header button{flex:none;font:inherit;font-size:13px;min-height:40px;padding:5px 12px;border-radius:8px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink);cursor:pointer}
.nfq-follow-new{font-size:11.5px;font-weight:650;padding:2px 8px;border-radius:999px;background:var(--nfq-brand);color:var(--nfq-on-accent)}
.nfq-follow-card ul{list-style:none;margin:12px 0 0;padding:0}
.nfq-follow-card li{border-top:1px solid var(--nfq-line);padding:10px 0;display:grid;gap:4px}
.nfq-follow-card li[data-new="true"]{box-shadow:inset 3px 0 0 var(--nfq-brand);padding-left:10px}
.nfq-follow-top{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}
.nfq-follow-top a{font-weight:650;color:var(--nfq-accent-text)}
.nfq-follow-top small{font-size:12px;color:var(--nfq-ink-3)}
.nfq-follow-status{font-size:11.5px;color:var(--nfq-ink-2);border:1px solid var(--nfq-line-strong);border-radius:999px;padding:1px 8px}
.nfq-follow-change{margin:0;font-size:13px;color:var(--nfq-ink-2)}
.nfq-follow-change[data-new="true"]{color:var(--nfq-ink);font-weight:600}
@media (max-width:640px){.nfq-follow-card header{flex-direction:column}}
</style>

<script setup lang="ts">
// Research sign-in: one page, two ways in. Left: what an account adds (only what the platform
// actually does for a signed-in person). Right: neumDESK first for Neumología staff, then email.
import EntrySplit from '../components/EntrySplit.vue';
import {RouterLink} from 'vue-router';
import ResearchAccessPanel from '../components/ResearchAccessPanel.vue';
import {deskStartUrl} from '../services/deskSignIn';
function desk(){location.href=deskStartUrl('signin');}
const ADDS=[
 {t:'Follow variants',d:'See CFTR2 and ClinVar changes and new papers on the variants you follow since you last looked.'},
 {t:'Issue verifiable PDFs',d:'Every document you save carries a code that anyone can check against the catalogue version it came from.'},
 {t:'Propose corrections',d:'Send a change with its source to a curator. Nothing is written into the catalogue without review.'},
] as const;
</script>

<template>
 <EntrySplit labelledby="nfq-signin-title">
  <template #context>
   <p class="nfq-signin-eyebrow">RESEARCH ACCOUNT</p>
   <h2>What an account adds</h2>
   <ul class="nfq-s3-adds">
    <li v-for="(a,i) in ADDS" :key="a.t"><span class="nfq-s3-n" aria-hidden="true">0{{i+1}}</span><div><strong>{{a.t}}</strong><p>{{a.d}}</p></div></li>
   </ul>
   <p class="nfq-s3-open">Variant records, genotype answers, references, the atlas and the quality report are open without an account. <RouterLink to="/workspace">Explore public research <span aria-hidden="true">→</span></RouterLink></p>
  </template>
  <section class="nfq-login-card" aria-labelledby="nfq-signin-title">
   <ResearchAccessPanel id-prefix="dedicated-account" heading-id="nfq-signin-title" dedicated>
    <template #before-form>
     <div class="nfq-s3-desk">
      <button type="button" class="nfq-signin-desk" data-testid="signin-desk" @click="desk">
       <span>Continue with neum<b>DESK</b></span><span aria-hidden="true">→</span>
      </button>
      <p>For Neumología staff. Signs you in when your neumDESK email matches a neumuacFQ research account.</p>
     </div>
     <p class="nfq-s3-or"><span>or with your email</span></p>
    </template>
   </ResearchAccessPanel>
   <p class="nfq-signin-request">No account yet? <RouterLink to="/request-access" data-testid="signin-request-access">Request research access</RouterLink></p>
  </section>
 </EntrySplit>
</template>

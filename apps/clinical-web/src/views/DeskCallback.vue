<script setup lang="ts">
// Return from neumDESK: verify the signed confirmation, then sign in or connect.
// Shown in the same branded frame as sign-in, so the hand-off never looks like a blank app page.
import {computed,onMounted,ref} from 'vue';
import {RouterLink,useRoute,useRouter} from 'vue-router';
import {authController} from '../services/authSession';
import {OUTCOME_TEXT,redeemAssertion,takeNonce,type DeskOutcome} from '../services/deskSignIn';
import EntrySplit from '../components/EntrySplit.vue';

const route=useRoute(),router=useRouter();
const outcome=ref<DeskOutcome|null>(null);
const deskEmail=ref('');
const success=computed(()=>outcome.value==='signed_in'||outcome.value==='linked');
onMounted(async()=>{
 const assertion=String(route.query.assertion??''),returned=String(route.query.nonce??'');
 void router.replace({path:'/desk-callback'});   // the assertion leaves the address bar at once
 const stored=takeNonce();
 if(!stored||!assertion||stored.n!==returned){outcome.value='nonce_mismatch';return;}
 const token=stored.mode==='connect'&&authController?await authController.getAccessToken():null;
 const r=await redeemAssertion(assertion,stored.n,token);
 deskEmail.value=r.deskEmail??'';
 if(r.tokenHash&&authController){const ok=await authController.signInWithOneTimeToken(r.tokenHash);if(!ok){outcome.value='error';return;}
  outcome.value=r.outcome;void router.replace('/workspace');return;}
 outcome.value=r.outcome;
});
</script>

<template>
 <EntrySplit labelledby="nfq-desk-title" back-label="Back to sign-in" back-to="/sign-in">
  <template #context>
   <p class="nfq-signin-eyebrow">NEUMOLOGÍA STAFF</p>
   <h2>Sign in with neumDESK</h2>
   <ol class="nfq-s3-adds">
    <li><span class="nfq-s3-n" aria-hidden="true">01</span><div><strong>neumDESK confirms who you are</strong><p>A signed, single-use confirmation comes back to this tab.</p></div></li>
    <li><span class="nfq-s3-n" aria-hidden="true">02</span><div><strong>neumuacFQ checks it</strong><p>The confirmation is verified on the server and matched to your research account.</p></div></li>
    <li><span class="nfq-s3-n" aria-hidden="true">03</span><div><strong>Your workspace opens</strong><p>What you can do is set by your neumuacFQ research role, not by neumDESK.</p></div></li>
   </ol>
  </template>
  <section class="nfq-login-card nfq-desk-cb" data-testid="desk-callback">
   <h1 id="nfq-desk-title">{{!outcome?'Signing you in':success?(outcome==='linked'?'neumDESK connected':'Signed in'):'Sign-in not completed'}}</h1>
   <div class="nfq-desk-progress" :class="{'is-done':success,'is-stopped':outcome&&!success}" aria-hidden="true"><span/></div>
   <p v-if="!outcome" role="status" class="nfq-loading nfq-s3-note">Checking the confirmation from neumDESK…</p>
   <template v-else>
    <p role="status" data-testid="desk-callback-outcome" :class="success?'nfq-s3-note':'nfq-s3-alert'">{{OUTCOME_TEXT[outcome]}}<span v-if="outcome==='signed_in'"> Opening your workspace…</span></p>
    <p class="nfq-signin-request">
     <RouterLink v-if="outcome==='no_account'" :to="{path:'/request-access',query:{from:'neumdesk',email:deskEmail||undefined}}">Request research access</RouterLink>
     <RouterLink v-else-if="outcome==='linked'" to="/admin">Back to my account</RouterLink>
     <RouterLink v-else-if="outcome==='signed_in'" to="/workspace">Open my workspace</RouterLink>
     <RouterLink v-else to="/sign-in">Back to sign-in</RouterLink>
    </p>
   </template>
  </section>
 </EntrySplit>
</template>

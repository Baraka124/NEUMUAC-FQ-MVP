<script setup lang="ts">
// Return from neumDESK: verify the signed confirmation, then sign in or connect.
import {onMounted,ref} from 'vue';
import {RouterLink,useRoute,useRouter} from 'vue-router';
import {authController} from '../services/authSession';
import {OUTCOME_TEXT,redeemAssertion,takeNonce,type DeskOutcome} from '../services/deskSignIn';

const route=useRoute(),router=useRouter();
const outcome=ref<DeskOutcome|null>(null);
const deskEmail=ref('');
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
 <div class="page nfq-desk-cb" data-testid="desk-callback">
  <h1>neumDESK</h1>
  <p v-if="!outcome" role="status">Checking the confirmation from neumDESK…</p>
  <template v-else>
   <p role="status" data-testid="desk-callback-outcome">{{OUTCOME_TEXT[outcome]}}</p>
   <p v-if="outcome==='no_account'"><RouterLink :to="{path:'/request-access',query:{from:'neumdesk',email:deskEmail||undefined}}">Request research access</RouterLink></p>
   <p v-else-if="outcome==='linked'"><RouterLink to="/admin">Back to my account</RouterLink></p>
   <p v-else><RouterLink to="/sign-in">Back to sign-in</RouterLink></p>
  </template>
 </div>
</template>
<style scoped>.nfq-desk-cb{max-width:620px}.nfq-desk-cb a{color:var(--nfq-accent-text);font-weight:600}</style>

<script setup lang="ts">
import {ref} from 'vue';
import {RouterLink} from 'vue-router';
import {authController} from '../services/authSession';
import EntrySplit from '../components/EntrySplit.vue';
const address=ref('');
const busy=ref(false);
const sent=ref(false);
const error=ref(false);
async function submit(){
 if(busy.value||!authController)return;
 busy.value=true;error.value=false;
 try{
  const ok=await authController.requestPasswordRecovery(address.value);
  if(ok){sent.value=true;address.value='';}
  else error.value=true;
 }finally{busy.value=false;}
}
</script>
<template>
 <EntrySplit labelledby="nfq-recovery-title" back-label="Return to sign-in" back-to="/sign-in">
  <template #context>
   <p class="nfq-signin-eyebrow">RESEARCH ACCOUNT</p>
   <h2>Password recovery</h2>
   <ol class="nfq-s3-adds">
    <li><span class="nfq-s3-n" aria-hidden="true">01</span><div><strong>Enter your research email</strong><p>The address your neumuacFQ account was created with.</p></div></li>
    <li><span class="nfq-s3-n" aria-hidden="true">02</span><div><strong>Open the email</strong><p>If the account exists, a link arrives to choose a new password.</p></div></li>
   </ol>
   <p class="nfq-s3-open">Signing in with neumDESK uses your neumDESK password, which is managed in neumDESK.</p>
  </template>
  <section class="nfq-login-card nfq-recovery-panel">
   <h1 id="nfq-recovery-title">Reset your password</h1>
   <form v-if="!sent" class="nfq-s3-form" @submit.prevent="submit">
    <label for="nfq-recovery-email">Research email</label>
    <input id="nfq-recovery-email" v-model="address" type="email" autocomplete="email" required maxlength="254"/>
    <button type="submit" :disabled="busy||!authController">{{busy?'Sending…':'Send recovery email'}}</button>
   </form>
   <p v-else role="status" class="nfq-s3-note">If this address is registered, a password-recovery email has been requested. Check your inbox and spam folder.</p>
   <p v-if="error" role="alert" class="nfq-s3-alert">Recovery could not be requested. Try again or contact the research administrator.</p>
   <p class="nfq-signin-request"><RouterLink to="/sign-in">Return to sign-in</RouterLink></p>
  </section>
 </EntrySplit>
</template>

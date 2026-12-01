<script setup lang="ts">
import EntrySplit from '../components/EntrySplit.vue';
import {ref} from 'vue';
import {RouterLink} from 'vue-router';
import {invitationActivation,finishInvitation} from '../services/invitationActivation';
const password=ref(''),confirm=ref(''),busy=ref(false),notice=ref('');
async function submit(){
 if(busy.value||invitationActivation.phase!=='ready')return;
 if(password.value!==confirm.value){notice.value='Passwords do not match.';return;}
 busy.value=true;notice.value='';
 try{
  const ok=await finishInvitation(password.value);
  if(ok){password.value='';confirm.value='';}
  else notice.value=invitationActivation.message;
 }finally{busy.value=false;}
}
</script>
<template>
 <EntrySplit labelledby="invite-title" back-label="Return to sign-in" back-to="/sign-in">
  <template #context>
   <p class="nfq-signin-eyebrow">RESEARCH ACCOUNT</p>
   <h2>{{invitationActivation.purpose==='recovery'?'New password':'Your research account'}}</h2>
   <ol class="nfq-s3-adds">
    <li><span class="nfq-s3-n" aria-hidden="true">01</span><div><strong>Choose your own password</strong><p>At least 12 characters. Your administrator never needs to know it.</p></div></li>
    <li><span class="nfq-s3-n" aria-hidden="true">02</span><div><strong>Permissions are separate</strong><p>An account does not by itself grant scientific editing or approval; an administrator assigns those.</p></div></li>
   </ol>
  </template>
  <section class="nfq-login-card nfq-invite-panel">
   <h1 id="invite-title">{{invitationActivation.purpose==='recovery'?'Set a new password':'Activate your research account'}}</h1>
   <p v-if="invitationActivation.phase==='verifying'" role="status" class="nfq-s3-note">Verifying invitation…</p>
   <p v-else-if="invitationActivation.phase==='error'" role="alert" class="nfq-s3-alert">{{invitationActivation.message}}</p>
   <form v-else-if="invitationActivation.phase==='ready'" class="nfq-s3-form" @submit.prevent="submit">
    <label for="nfq-new-password">New password</label>
    <input id="nfq-new-password" v-model="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required/>
    <label for="nfq-confirm-password">Confirm new password</label>
    <input id="nfq-confirm-password" v-model="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="128" required/>
    <p class="nfq-s3-note">Use at least 12 characters and a unique password.</p>
    <p v-if="notice" role="alert" class="nfq-s3-alert">{{notice}}</p>
    <button type="submit" :disabled="busy||!password||!confirm">{{busy?'Saving…':'Create password'}}</button>
   </form>
   <div v-else-if="invitationActivation.phase==='complete'">
    <p role="status" class="nfq-s3-note">Your password is set. Your account is ready to sign in; research permissions remain independently assigned.</p>
    <RouterLink to="/admin" class="nfq-invite-continue">Open research workspace</RouterLink>
   </div>
   <p v-else role="status" class="nfq-s3-note">Open the invitation link from your email to activate your account.</p>
   <p v-if="invitationActivation.phase!=='complete'" class="nfq-signin-request"><RouterLink to="/sign-in" class="nfq-invite-back">Return to sign-in</RouterLink></p>
  </section>
 </EntrySplit>
</template>

<script setup lang="ts">
// Follow a variant: CFTR2/ClinVar changes to it appear in "Following" on the overview.
import {onMounted,ref,watch} from 'vue';
import {authController} from '../services/authSession';
import {researcherRole} from '../services/researchRole';
import {configuredFollowClient} from '../services/follows';

const props=defineProps<{variantId:number}>();
const client=configuredFollowClient(authController);
const following=ref(false);
const busy=ref(false);
const ready=ref(false);
async function load(){
 ready.value=false;following.value=false;
 if(!client||researcherRole.phase!=='verified')return;
 try{following.value=await client.status(props.variantId);ready.value=true;}catch{ready.value=false;}
}
onMounted(load);
watch([()=>props.variantId,()=>researcherRole.phase],load);
async function toggle(){
 if(!client||busy.value)return;busy.value=true;
 try{following.value=await client.set(props.variantId,!following.value);}catch{/* keep the previous state */}
 finally{busy.value=false;}
}
</script>

<template>
 <button v-if="ready" type="button" class="nfq-save-record nfq-follow" :aria-pressed="following" :disabled="busy" data-testid="follow-variant"
  :title="following?'You are told when CFTR2 or ClinVar changes this variant':'Get told when CFTR2 or ClinVar changes this variant'" @click="toggle">
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z M10 20a2 2 0 0 0 4 0"/></svg>
  {{following?'Following':'Follow'}}
 </button>
</template>

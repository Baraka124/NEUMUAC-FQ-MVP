<script setup lang="ts">
// Shared frame for the account pages (sign-in, request access, password recovery, invitation):
// a flat navy context column with the light lockup, and a white column for the form.
// On phones: logo, then the form, then the context.
import {RouterLink} from 'vue-router';
import lockupLight from '../assets/brand/neumuacfq-lockup-light.png';
import mark from '../assets/brand/neumuacfq-mark.png';
import BetaBadge from './BetaBadge.vue';
withDefaults(defineProps<{wide?:boolean;backLabel?:string;backTo?:string;labelledby?:string}>(),{wide:false,backLabel:'Back to home',backTo:'/'});
</script>

<template>
 <div class="nfq-entry-landing nfq-entry-signin nfq-signin-institutional nfq-entry-surface nfq-s3" :class="{'nfq-s3-wide':wide}">
  <aside class="nfq-s3-side">
   <header class="nfq-entry-header nfq-signin-masthead">
    <RouterLink to="/" class="nfq-entry-logo" aria-label="neumuacFQ home">
     <picture>
      <source media="(max-width:420px)" :srcset="mark"/>
      <img :src="lockupLight" alt="neumuacFQ" width="1234" height="156"/>
     </picture>
    </RouterLink>
    <BetaBadge tone="dark"/>
   </header>
   <div class="nfq-signin-context"><slot name="context"/></div>
   <footer class="nfq-entry-footer nfq-signin-footer"><span>neumuacFQ · CFTR research</span><RouterLink :to="backTo">{{backLabel}}</RouterLink></footer>
  </aside>
  <main id="main" tabindex="-1" class="nfq-entry-main nfq-signin-main">
   <section class="nfq-signin-stage" :aria-labelledby="labelledby">
    <slot/>
   </section>
  </main>
 </div>
</template>

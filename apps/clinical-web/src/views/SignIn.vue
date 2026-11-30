<script setup lang="ts">
import {RouterLink} from 'vue-router';
import ResearchAccessPanel from '../components/ResearchAccessPanel.vue';
</script>

<template>
 <div class="nfq-entry-landing nfq-entry-signin nfq-signin-institutional nfq-entry-surface">
  <header class="nfq-entry-header nfq-signin-masthead">
   <RouterLink to="/" class="nfq-entry-logo" aria-label="neumuacFQ home">
    <img src="/brand/neumuacfq-logo.png" alt="neumuacFQ" />
   </RouterLink>
   <RouterLink to="/workspace" class="nfq-signin-header-link">Explore public research <span aria-hidden="true">↗</span></RouterLink>
  </header>

  <main id="main" tabindex="-1" class="nfq-entry-main nfq-signin-main">
   <section class="nfq-signin-stage" aria-labelledby="nfq-signin-title">
    <div class="nfq-signin-context">
      <p class="nfq-signin-eyebrow">CFTR RESEARCH · ACCOUNT ACCESS</p>
      <h2>CFTR variant research</h2>
      <p>Explore recorded CFTR variants and scientific evidence without an account. Sign in for research workflows assigned to you.</p>
    </div>
    <section class="nfq-login-card" aria-labelledby="nfq-signin-title">
     <ResearchAccessPanel id-prefix="dedicated-account" heading-id="nfq-signin-title" dedicated/>
     <p class="nfq-signin-request">No account yet? <RouterLink to="/request-access" data-testid="signin-request-access">Request research access</RouterLink></p>
    </section>
   </section>
  </main>

  <footer class="nfq-entry-footer nfq-signin-footer">
   <span>neumuacFQ · CFTR research</span>
   <RouterLink to="/">Back to home</RouterLink>
  </footer>
 </div>
</template>
<style scoped>
.nfq-signin-request{margin:14px 0 0;padding-top:12px;border-top:1px solid var(--nfq-line);font-size:13px;color:var(--nfq-ink-3)}
.nfq-signin-request a{color:var(--nfq-accent-text);font-weight:600}
</style>

<script setup lang="ts">
// Shown only to members whose searches an administrator marked as tests (beta): a constant reminder
// that what they search now never counts as real activity.
import {researcherRole} from '../services/researchRole';
</script>
<template>
 <span v-if="researcherRole.phase==='verified'&&researcherRole.searchesAreTests" class="nfq-test-mode" role="status" data-testid="test-mode-tag"
       title="Your searches are recorded as tests: they never count toward variant activity, the unresolved-search queue or the atlas.">
  <span aria-hidden="true"></span>Test mode
 </span>
</template>
<style scoped>
.nfq-test-mode{display:inline-flex;align-items:center;gap:7px;height:28px;padding:0 10px;border-radius:999px;flex:none;
 border:1px dashed var(--nfq-line-strong);color:var(--nfq-ink-2);font-size:12px;font-weight:650;white-space:nowrap}
.nfq-test-mode span{width:7px;height:7px;border-radius:50%;background:var(--nfq-warning)}
</style>

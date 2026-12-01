<script setup lang="ts">
// "Beta" next to the logo: the platform is in validation; features and data may still change.
// tone: 'dark' on navy, 'light' on white, 'theme' follows the research workspace theme.
withDefaults(defineProps<{tone?:'dark'|'light'|'theme'}>(),{tone:'dark'});
</script>
<template>
 <span class="nfq-beta" :data-tone="tone" title="Beta: the platform is being validated; features and data may still change.">Beta</span>
</template>
<style scoped>
.nfq-beta{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:999px;flex:none;
 border:1px solid var(--nfq-beta-line);background:var(--nfq-beta-fill);color:var(--nfq-beta-ink);
 font-family:'IBM Plex Sans',system-ui,sans-serif;font-size:10px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;line-height:1;white-space:nowrap}
.nfq-beta:is([data-tone="light"],[data-tone="theme"]){color:var(--nfq-beta-ink-light)}
</style>

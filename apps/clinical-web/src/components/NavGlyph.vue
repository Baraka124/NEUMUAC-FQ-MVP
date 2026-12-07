<script setup lang="ts">
// One drawn mark per workspace, on a 24px grid: a soft tinted shape gives the
// mark weight, a single 1.6px line draws it. Each mark names what the area does,
// so no two areas share an icon.
defineProps<{name:string}>();
</script>

<template>
 <svg class="nav-glyph" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
  stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" :data-glyph="name">
  <!-- Overview: a dashboard, one large panel and two small ones -->
  <template v-if="name==='/workspace'">
   <rect class="g-fill" x="3.5" y="3.5" width="9" height="17" rx="2"/>
   <rect x="3.5" y="3.5" width="9" height="17" rx="2"/><rect x="14.5" y="3.5" width="6" height="7" rx="1.6"/><rect x="14.5" y="13.5" width="6" height="7" rx="1.6"/>
  </template>
  <!-- Variants: the double helix -->
  <template v-else-if="name==='/variants'">
   <path class="g-fill" d="M7.5 9.5h9v5h-9z"/>
   <path d="M7 3c11 5 11 13 0 18M17 3C6 8 6 16 17 21"/><path d="M9.2 6h5.6M7.8 10h8.4M7.8 14h8.4M9.2 18h5.6"/>
  </template>
  <!-- Evidence & curation: a source document, checked -->
  <template v-else-if="name==='/evidence'">
   <path class="g-fill" d="M7.5 3H14l4 4v12.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19.5v-15A1.5 1.5 0 0 1 7.5 3Z"/>
   <path d="M7.5 3H14l4 4v12.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19.5v-15A1.5 1.5 0 0 1 7.5 3Z"/><path d="M14 3v4h4"/><path d="m9.2 13.6 2 2 3.8-4.2"/>
  </template>
  <!-- Helios: the sun that names it -->
  <template v-else-if="name==='/helios'">
   <circle class="g-fill" cx="12" cy="12" r="4"/>
   <circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5l1.5 1.5M17 17l1.5 1.5M5.5 18.5 7 17M17 7l1.5-1.5"/>
  </template>
  <!-- Genotype: two alleles, read together -->
  <template v-else-if="name==='/genotype'">
   <path class="g-fill" d="M12 7.9a5.2 5.2 0 0 1 0 8.2 5.2 5.2 0 0 1 0-8.2Z"/>
   <circle cx="8.8" cy="12" r="5.2"/><circle cx="15.2" cy="12" r="5.2"/>
  </template>
  <!-- Research coverage: rising bars on a baseline -->
  <template v-else-if="name==='/intelligence'">
   <rect class="g-fill" x="15.5" y="5" width="3.5" height="15" rx="1"/>
   <path d="M3.5 20.5h17"/><rect x="5" y="13" width="3.5" height="7" rx="1"/><rect x="10.25" y="9" width="3.5" height="11" rx="1"/><rect x="15.5" y="5" width="3.5" height="15" rx="1"/>
  </template>
  <!-- Reports & audit: the clipboard record -->
  <template v-else-if="name==='/reports'">
   <rect class="g-fill" x="5.5" y="4.5" width="13" height="17" rx="2"/>
   <rect x="5.5" y="4.5" width="13" height="17" rx="2"/><path d="M9 4.5v-.7a1.3 1.3 0 0 1 1.3-1.3h3.4A1.3 1.3 0 0 1 15 3.8v.7"/><path d="M9 10h6M9 13.5h6M9 17h3.5"/>
  </template>
  <!-- What's changed: a page with a fresh corner mark -->
  <template v-else-if="name==='/changes'">
   <rect class="g-fill" x="5" y="4" width="12" height="16" rx="2"/>
   <rect x="5" y="4" width="12" height="16" rx="2"/><path d="M8.5 9h5M8.5 12.5h5M8.5 16h3"/><circle cx="18" cy="5.5" r="2.5"/>
  </template>
  <!-- Governance: the institution and its pillars -->
  <template v-else-if="name==='/governance'">
   <path class="g-fill" d="M3.5 9h17L12 4.2Z"/>
   <path d="M3.5 9h17L12 4.2Z"/><path d="M6 11.5v6M10 11.5v6M14 11.5v6M18 11.5v6M3.5 20.5h17"/>
  </template>
  <!-- Geographic atlas: the globe -->
  <template v-else-if="name==='/geography'">
   <circle class="g-fill" cx="12" cy="12" r="9"/>
   <circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-4.6 5-4.6 13 0 18M12 3c4.6 5 4.6 13 0 18"/>
  </template>
  <!-- Account: an administrator's shield, or the member -->
  <template v-else-if="name==='account-admin'">
   <path class="g-fill" d="M12 3 19 6v5c0 5-3.5 8.3-7 10-3.5-1.7-7-5-7-10V6l7-3Z"/>
   <path d="M12 3 19 6v5c0 5-3.5 8.3-7 10-3.5-1.7-7-5-7-10V6l7-3Z"/><path d="m9.2 11.8 2 2 3.6-4"/>
  </template>
  <template v-else-if="name==='account'">
   <circle class="g-fill" cx="12" cy="8" r="4"/>
   <circle cx="12" cy="8" r="4"/><path d="M4.5 20.5v-1a7.5 7.5 0 0 1 15 0v1"/>
  </template>
  <!-- Clinic view: a grid of pairs -->
  <template v-else-if="name==='/cohort'">
   <rect class="g-fill" x="3.5" y="4" width="17" height="16" rx="3"/>
   <rect x="3.5" y="4" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M3.5 14.5h17M10 4v16"/>
  </template>
  <!-- Evidence requests: a dossier folder -->
  <template v-else-if="name==='/evidence-requests'">
   <path class="g-fill" d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/>
   <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><path d="M8 12.5h8M8 15.5h5"/>
  </template>
  <!-- Quality and validation: a measured seal -->
  <template v-else-if="name==='/quality'">
   <path class="g-fill" d="M12 2.8l2.3 1.7 2.8-.2.9 2.7 2.4 1.5-.9 2.7.9 2.7-2.4 1.5-.9 2.7-2.8-.2L12 19.6l-2.3-1.7-2.8.2-.9-2.7-2.4-1.5.9-2.7-.9-2.7 2.4-1.5.9-2.7 2.8.2Z"/>
   <path d="M12 2.8l2.3 1.7 2.8-.2.9 2.7 2.4 1.5-.9 2.7.9 2.7-2.4 1.5-.9 2.7-2.8-.2L12 19.6l-2.3-1.7-2.8.2-.9-2.7-2.4-1.5.9-2.7-.9-2.7 2.4-1.5.9-2.7 2.8.2Z"/><path d="m8.8 11.4 2.2 2.2 4.2-4.4"/>
  </template>
  <template v-else><path d="M6 5h12M6 10h12M6 15h8M6 20h12"/></template>
 </svg>
</template>

<style scoped>
.g-fill{fill:currentColor;stroke:none;opacity:.16}
</style>

<script setup lang="ts">
import {ref} from 'vue';
import {RouterLink,useRouter} from 'vue-router';
import FollowingCard from '../components/FollowingCard.vue';
import {researcherRole} from '../services/researchRole';

const query=ref('');
const pathwaysExpanded=ref(false);
const router=useRouter();
function openVariantSearch():void{
  const q=query.value.trim();
  void router.push({path:'/variants',query:q?{q}:{}});
}
</script>

<template>
  <div class="page research-home nfq-workspace-home">
    <header class="research-home-intro nfq-workspace-intro">
      <div class="eyebrow">PUBLIC RESEARCH · READ ONLY</div>
      <h1>CFTR variant research</h1>
      <p class="intro">Search recorded CFTR variants, then explore their evidence and context.</p>
    </header>

    <FollowingCard v-if="researcherRole.phase==='verified'" />
    <div class="nfq-research-entry-grid">
    <section class="nfq-home-discovery" aria-labelledby="nfq-home-search-heading">
      <div class="nfq-home-discovery-heading">
        <div>
          <span class="section-label">VARIANT SEARCH</span>
          <h2 id="nfq-home-search-heading">Search recorded variants</h2>
        </div>
        <span class="nfq-home-read-status">Public access</span>
      </div>
      <form class="nfq-home-search-form" role="search" aria-label="Search CFTR variants" @submit.prevent="openVariantSearch">
        <label for="nfq-home-search">Search CFTR variants</label>
        <div class="nfq-home-search-controls">
          <input id="nfq-home-search" v-model="query" type="search" autocomplete="off"
            spellcheck="false" placeholder="Variant name, HGVS or recorded alias" />
          <button type="submit">Search variants <span aria-hidden="true">→</span></button>
        </div>
      </form>
      <div class="nfq-home-links">
        <RouterLink to="/variants">Explore variant records <span aria-hidden="true">→</span></RouterLink>
        <RouterLink to="/variants?class=I">Open Class I variant worklist <span aria-hidden="true">→</span></RouterLink>
        <RouterLink to="/geography">Explore geographic atlas <span aria-hidden="true">→</span></RouterLink>
        <button class="nfq-home-pathways-entry" type="button" :aria-label="pathwaysExpanded?'Hide research pathways':'Explore research pathways'" :aria-expanded="pathwaysExpanded" aria-controls="nfq-pathway-options" @click="pathwaysExpanded=!pathwaysExpanded">{{pathwaysExpanded?'Hide pathways':'Pathways'}} <span aria-hidden="true">→</span></button>
      </div>
    </section>

    <aside class="nfq-research-pathways" :class="{'nfq-mobile-pathways-open':pathwaysExpanded}" aria-labelledby="nfq-pathways-heading">
      <header class="nfq-pathways-heading">
        <div>
          <span class="section-label">RESEARCH PATHWAYS</span>
          <h2 id="nfq-pathways-heading">Beyond the variant</h2>
        </div>
        <button class="nfq-pathway-toggle" type="button" :aria-expanded="pathwaysExpanded" aria-controls="nfq-pathway-options" @click="pathwaysExpanded=!pathwaysExpanded">
          {{pathwaysExpanded?'Hide pathways':'Explore pathways'}}
          <svg aria-hidden="true" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7"><path :d="pathwaysExpanded?'m5 12 5-5 5 5':'m5 8 5 5 5-5'"/></svg>
        </button>
      </header>
      <nav id="nfq-pathway-options" class="nfq-pathway-list" :class="{'nfq-pathways-expanded':pathwaysExpanded}" aria-label="Research pathways">
        <RouterLink to="/genotype" class="nfq-pathway" data-testid="nfq-pathway-genotype">
          <span class="nfq-pathway-topic">GENOTYPE</span>
          <strong>Compare two variants</strong>
          <span class="nfq-pathway-description">Explore a recorded variant pair in context.</span>
          <svg aria-hidden="true" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h12m-5-5 5 5-5 5"/></svg>
        </RouterLink>
        <RouterLink to="/evidence" class="nfq-pathway" data-testid="nfq-pathway-evidence">
          <span class="nfq-pathway-topic">PROVENANCE</span>
          <strong>Trace the evidence</strong>
          <span class="nfq-pathway-description">Examine recorded sources and research references.</span>
          <svg aria-hidden="true" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h12m-5-5 5 5-5 5"/></svg>
        </RouterLink>
        <RouterLink to="/intelligence" class="nfq-pathway" data-testid="nfq-pathway-coverage">
          <span class="nfq-pathway-topic">RESEARCH COVERAGE</span>
          <strong>Inspect knowledge gaps</strong>
          <span class="nfq-pathway-description">Review recorded-link coverage and missing documentation.</span>
          <svg aria-hidden="true" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h12m-5-5 5 5-5 5"/></svg>
        </RouterLink>
      </nav>
    </aside>
    </div>

    <p class="nfq-home-research-note">Variant names, functional classes and scientific determinations are database-recorded fields. They are not independently validated clinical assessments.</p>
  </div>
</template>

<style scoped>
/* 14H137C — original instrument scale: quiet controls, proportionate search.
   Source: original neumuacFQ; search behaviour and form semantics unchanged. */
.nfq-workspace-home{
 width:100%;max-width:880px;margin-inline:0;
 padding-top:clamp(10px,1.6vw,20px);
}
.nfq-workspace-intro{max-width:780px;margin:0 0 21px}
.nfq-workspace-intro h1{
 font-size:clamp(30px,3vw,44px);line-height:1.15;margin:8px 0 9px;letter-spacing:-.055em;
}
.nfq-workspace-intro .intro{
 font-size:14px;line-height:1.6;max-width:650px;margin:0;color:var(--nfq-ink-2);
}
.nfq-home-discovery{
 width:100%;max-width:780px;background:var(--nfq-paper);border:1px solid var(--nfq-line);
 border-radius:8px;padding:clamp(16px,2vw,24px);box-shadow:none;
}
.nfq-home-discovery-heading{
 display:flex;align-items:start;justify-content:space-between;gap:12px;
}
.nfq-home-discovery-heading h2{
 font-size:clamp(19px,2vw,24px);letter-spacing:-.035em;
 margin:5px 0 17px;color:var(--nfq-ink);
}
.nfq-home-read-status{
 font-size:11px;color:var(--nfq-ink-3);background:transparent;
 border:1px solid var(--nfq-line);border-radius:5px;
 white-space:nowrap;padding:4px 7px;
}
.nfq-home-search-form{display:block}
.nfq-home-search-form label{
 display:block;margin:0 0 7px;font-size:12px;font-weight:610;color:var(--nfq-ink-2);
}
.nfq-home-search-controls{
 display:grid;grid-template-columns:minmax(0,1fr) auto;
 align-items:center;gap:8px;width:100%;max-width:540px;min-width:0;
}
.nfq-home-search-controls input{
 display:block;min-width:0;width:100%;max-width:100%;
 height:42px;min-height:42px;
 border:1px solid var(--nfq-line-strong);border-radius:6px;background:var(--nfq-paper);
 color:var(--nfq-ink);padding:8px 11px;
 font:inherit;font-size:13px;font-weight:400;
 box-shadow:none;outline-offset:2px;
}
.nfq-home-search-controls input::placeholder{color:var(--nfq-ink-3);opacity:1}
.nfq-home-search-controls input:hover{border-color:#a8bddd}
.nfq-home-search-controls input:focus-visible{
 outline:2px solid var(--nfq-brand);outline-offset:2px;border-color:var(--nfq-brand);
}
.nfq-home-search-controls button{
 display:inline-flex;align-items:center;justify-content:center;gap:7px;
 flex:none;min-width:0;min-height:40px;height:40px;
 border:1px solid var(--nfq-line-strong);border-radius:6px;background:transparent;
 color:var(--nfq-accent-text);padding:7px 12px;box-shadow:none;
 font:inherit;font-size:12px;font-weight:600;letter-spacing:0;
 white-space:nowrap;cursor:pointer;transition:background-color .12s ease,border-color .12s ease;
}
.nfq-home-search-controls button:hover{
 background:rgba(41,121,255,.065);border-color:#8eafe1;color:var(--nfq-accent-deep);
}
.nfq-home-search-controls button:focus-visible{
 outline:2px solid var(--nfq-brand);outline-offset:3px;
}
.nfq-home-links{
 display:flex;gap:9px 22px;flex-wrap:wrap;
 border-top:1px solid var(--nfq-line);margin-top:20px;padding-top:14px;
}
.nfq-home-links a{
 color:var(--nfq-accent-text);font-size:12px;font-weight:590;
 text-decoration:none;text-underline-offset:4px;
}
.nfq-home-links a:hover{text-decoration:underline}
.nfq-home-links a:focus-visible{outline:2px solid var(--nfq-brand);outline-offset:3px}
.nfq-home-research-note{
 font-size:12px;color:var(--nfq-ink-3);line-height:1.6;
 max-width:740px;margin:15px 0 0;
}

/* Research entry is an editorial reading surface, not a second dashboard.
   Search is the primary instrument; the right column reveals existing,
   working scientific pathways without invented counters or statuses. */
.nfq-research-entry-grid{
 display:grid;
 grid-template-columns:minmax(0,1.15fr) minmax(260px,.8fr);
 align-items:start;
 column-gap:clamp(22px,3vw,48px);
 width:100%;
 max-width:1160px;
}
.nfq-research-entry-grid>.nfq-home-discovery{
 min-width:0;
 width:100%;
}
.nfq-research-pathways{
 min-width:0;
 padding:2px 0;
 color:var(--ed-ink,var(--nfq-ink));
}
.nfq-pathways-heading{
 padding-bottom:14px;
}
.nfq-pathways-heading .section-label{
 display:block;
 margin:0 0 8px;
}
.nfq-pathways-heading h2{
 margin:0;
 font-size:clamp(18px,1.7vw,22px);
 line-height:1.2;
 font-weight:600;
 letter-spacing:-.035em;
}
.nfq-pathway-toggle{display:none}
.nfq-pathway-list{
 display:grid;
 grid-template-columns:minmax(0,1fr);
}
.nfq-pathway{
 position:relative;
 display:grid;
 grid-template-columns:minmax(0,1fr) 18px;
 grid-template-rows:auto auto auto;
 align-items:center;
 row-gap:4px;
 column-gap:10px;
 min-width:0;
 padding:15px 3px 16px 0;
 border-top:1px solid var(--ed-line,var(--nfq-line));
 color:var(--ed-ink,var(--nfq-ink));
 text-decoration:none;
}
.nfq-pathway-topic{
 grid-column:1;
 display:block;
 font-size:10px;
 font-weight:630;
 line-height:1.25;
 letter-spacing:.045em;
 color:var(--ed-secondary,var(--nfq-ink-2));
}
.nfq-pathway strong{
 grid-column:1;
 display:block;
 min-width:0;
 font-size:14px;
 line-height:1.35;
 letter-spacing:-.021em;
 font-weight:620;
}
.nfq-pathway-description{
 grid-column:1;
 font-size:11.5px;
 line-height:1.5;
 color:var(--ed-secondary,var(--nfq-ink-2));
}
.nfq-pathway svg{
 grid-column:2;
 grid-row:2;
 justify-self:end;
 color:var(--ed-muted,var(--nfq-ink-3));
 transition:transform .14s ease,color .14s ease;
}
.nfq-pathway:hover strong,
.nfq-pathway:focus-visible strong{color:var(--ed-accent,var(--nfq-accent-text))}
.nfq-pathway:hover svg,
.nfq-pathway:focus-visible svg{
 transform:translateX(2px);
 color:var(--ed-accent,var(--nfq-accent-text));
}
.nfq-pathway:focus-visible{outline:2px solid var(--ed-accent,var(--nfq-accent-text));outline-offset:3px}
@media(max-width:1000px){
 .nfq-research-entry-grid{grid-template-columns:minmax(0,1fr);row-gap:26px}
 .nfq-research-pathways{max-width:780px}
 .nfq-pathway-list{grid-template-columns:repeat(2,minmax(0,1fr));gap:0 18px}
 .nfq-pathway{min-width:0;padding-right:6px}
}
@media(max-width:850px){
 .nfq-pathway-list{grid-template-columns:minmax(0,1fr);gap:0}
}


.nfq-home-pathways-entry{display:none}
@media(max-width:1000px){
 .nfq-research-pathways:not(.nfq-mobile-pathways-open){display:none}
 .nfq-home-pathways-entry{
  display:inline-flex;
  gap:5px;
  align-items:center;
  padding:0;
  min-height:32px;
  border:0;
  background:transparent;
  color:var(--ed-accent,var(--nfq-accent-text));
  font:inherit;
  font-size:12px;
  font-weight:590;
  cursor:pointer;
  text-align:left;
 }
 .nfq-home-pathways-entry:focus-visible{outline:2px solid var(--ed-accent,var(--nfq-accent-text));outline-offset:3px}
 .nfq-research-pathways.nfq-mobile-pathways-open{display:block;max-width:780px}
}

@media(max-width:760px){
 .nfq-pathways-heading{
  display:flex;
  flex-wrap:wrap;
  gap:8px 12px;
  align-items:center;
  justify-content:space-between;
  border-bottom:1px solid var(--ed-line,var(--nfq-line));
  padding:0 0 11px;
 }
 .nfq-pathways-heading h2{
  font-size:18px;
 }
 .nfq-pathways-heading .section-label{
  margin-bottom:4px;
 }
 .nfq-pathway-toggle{
  display:inline-flex;
  align-items:center;
  gap:6px;
  min-height:38px;
  border:1px solid var(--ed-line-strong,var(--nfq-line-strong));
  border-radius:5px;
  background:transparent;
  color:var(--ed-accent,var(--nfq-accent-text));
  font:inherit;
  font-size:11.5px;
  font-weight:600;
  padding:7px 9px;
  cursor:pointer;
 }
 .nfq-pathway-toggle:focus-visible{
  outline:2px solid var(--ed-accent,var(--nfq-accent-text));
  outline-offset:2px;
 }
 .nfq-pathway-list:not(.nfq-pathways-expanded){display:none}
}
@media(max-width:650px){
 .nfq-research-entry-grid{row-gap:21px}
 .nfq-pathway-list{grid-template-columns:minmax(0,1fr);gap:0}
 .nfq-pathway{padding:13px 2px 13px 0}
 .nfq-pathways-heading{padding-bottom:9px}
}
@media(prefers-reduced-motion:reduce){
 .nfq-pathway svg{transition:none}
 .nfq-pathway:hover svg,.nfq-pathway:focus-visible svg{transform:none}
}

@media(max-width:520px){
 .nfq-workspace-home{padding-top:10px}
 .nfq-workspace-intro{margin-bottom:16px}
 .nfq-home-discovery{padding:15px 14px}
 .nfq-home-discovery-heading h2{margin-bottom:13px}
 .nfq-home-read-status{display:none}
 .nfq-home-search-controls{grid-template-columns:minmax(0,1fr);justify-items:start;gap:9px}
 .nfq-home-search-controls input{height:42px;min-height:42px}
 .nfq-home-search-controls button{width:auto;min-height:40px;height:40px}
 .nfq-home-links{display:flex;gap:12px 18px;margin-top:16px}
}
@media(prefers-reduced-motion:reduce){
 .nfq-home-search-controls button{transition:none}
}
</style>

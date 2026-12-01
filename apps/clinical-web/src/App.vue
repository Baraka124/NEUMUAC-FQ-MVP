<script setup lang="ts">
import brandLockup from './assets/brand/neumuacfq-lockup.png';
import brandLockupLight from './assets/brand/neumuacfq-lockup-light.png';
import brandMark from './assets/brand/neumuacfq-mark.png';
import BetaBadge from './components/BetaBadge.vue';
import TestModeTag from './components/TestModeTag.vue';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import DocumentPreview from './components/DocumentPreview.vue';
import { researchWorkspaces, researchShortcuts } from './domain/researchWorkspaces';
import {connectedResearchDestination} from './domain/connectedResearchNavigation';
import {authController} from './services/authSession';
import {researchVisitSession} from './domain/researchVisitSession';
import {researcherRole} from './services/researchRole';
import {guestDesignation} from './services/guestDesignation';
import {resolveWorkspacePersona,workspaceTitle} from './domain/workspacePersona';
import {readConfigFromEnvironment} from './services/liveVariants';
import {locale,setLocale,t} from './i18n';
import {nextResearchTheme,parseResearchTheme,RESEARCH_THEME_STORAGE_KEY,type ResearchTheme} from './domain/researchTheme';

// The visit ledger is owned by this browser tab and the current authenticated identity.
// No usage events are sent to the server. Inactivity only gates future recording.
const sessionActivity=()=>{if(authController?.state.phase==='signed-in')researchVisitSession.activity(!document.hidden);};
const sessionVisibility=()=>{if(document.hidden)researchVisitSession.check(false);};
let sessionIdleInterval:ReturnType<typeof setInterval>|null=null;
watch(()=>[authController?.state.phase,authController?.state.userId] as const,([phase,id])=>{
 researchVisitSession.reconcile(phase??'signed-out',id??null);
},{immediate:true});

const route = useRoute();
const router=useRouter();
const persona=computed(()=>resolveWorkspacePersona(
 authController?.state.phase??'signed-out',researcherRole.phase,researcherRole.role,guestDesignation.phase
));
const accountWorkspaceTitle=computed(()=>{locale.value;const p=persona.value;return t(('title.'+(p==='pending'?'account':['administrator','reviewer','researcher','guest','account'].includes(p)?p:'public')) as never)||workspaceTitle(p);});
const sidebarAccessSummary=computed(()=>{locale.value;return t(('persona.'+persona.value) as never);});

function workspaceTarget(path:string){return connectedResearchDestination(path,{path:route.path,fullPath:route.fullPath,query:route.query});}
function goToShortcut(path:string){closeLauncher();void router.push(workspaceTarget(path));}
const isHome = computed(() => route.path==='/workspace');
// One stable name for the account link once signed in; the page itself carries the role-specific title.
const accountLinkLabel=computed(()=>persona.value==='public'?accountWorkspaceTitle.value:t('shell.myProfile'));
const activeWorkspaceLabel=computed(()=>{
 if(route.path==='/admin')return accountWorkspaceTitle.value;
 if(route.path.startsWith('/variants/'))return t('shell.variantDossier');
 return availableSections.value.find(item=>item.path===route.path)?.name??t('shell.researchWorkspace');
});
const isOuterEntry = computed(() => route.path==='/' || route.path==='/sign-in' || route.path==='/activate' || route.path==='/recover' || route.path==='/request-access' || route.path==='/desk-callback');
const researchTheme=ref<ResearchTheme>('light');
function switchResearchTheme():void{
 researchTheme.value=nextResearchTheme(researchTheme.value);
 try{window.localStorage.setItem(RESEARCH_THEME_STORAGE_KEY,researchTheme.value);}
 catch{/* Nonessential visual preference is still active for this session. */}
}
const mobileMenuOpen = ref(false);
const launcherOpen=ref(false);
const launcherQuery=ref('');
const launcherInput=ref<HTMLInputElement|null>(null);
const launcherTrigger=ref<HTMLButtonElement|null>(null);
const launcherDialog=ref<HTMLElement|null>(null);
const launcherResults=computed(()=>[
 ...availableSections.value,
 ...researchShortcuts.map(item=>item.id==='staff'
  ?{...item,name:accountWorkspaceTitle.value,description:t('ws.staff.desc')}
  :{...item,name:t(('ws.'+item.id+'.name') as never),description:t(('ws.'+item.id+'.desc') as never),keywords:[...item.keywords,item.name.toLowerCase()]})
].filter(item=>{
 const q=launcherQuery.value.trim().toLocaleLowerCase();
 return !q||[item.name,item.description,...item.keywords].some(v=>v.toLocaleLowerCase().includes(q));
}));
// A typed identifier offers only a real search route, never an invented CFTR record.
const launcherVariantQuery=computed(()=>launcherQuery.value.trim());
function searchLauncherVariants():void{
 const q=launcherVariantQuery.value;
 if(!q)return;
 closeLauncher();
 void router.push({path:'/variants',query:{q}});
}
function activateLauncherPrimary():void{
 const first=launcherResults.value[0];
 if(first){goToShortcut(first.path);return;}
 if(launcherVariantQuery.value)searchLauncherVariants();
}
function openLauncher(){mobileMenuOpen.value=false;launcherQuery.value='';launcherOpen.value=true;void nextTick(()=>launcherInput.value?.focus());}
function closeLauncher(){
 if(!launcherOpen.value)return;
 launcherOpen.value=false;
 void nextTick(()=>launcherTrigger.value?.focus());
}
/** Focus stays inside the open workspace switcher, including Shift+Tab.
 * Arrow keys move between actual options without inventing selection state. */
function launcherKeyboard(e:KeyboardEvent){
 const dialog=launcherDialog.value;
 if(!dialog)return;
 const controls=Array.from(dialog.querySelectorAll<HTMLElement>('input:not([disabled]),button:not([disabled])'))
  .filter(el=>el.getClientRects().length>0);
 if(!controls.length)return;
 const active=document.activeElement;
 const index=controls.findIndex(el=>el===active);
 if(e.key==='Tab'){
  if(e.shiftKey&&active===controls[0]){e.preventDefault();controls[controls.length-1]?.focus();}
  else if(!e.shiftKey&&active===controls[controls.length-1]){e.preventDefault();controls[0]?.focus();}
 }else if(e.key==='ArrowDown'&&active===launcherInput.value){
  const firstOption=dialog.querySelector<HTMLButtonElement>('.launcher-options button');
  if(firstOption){e.preventDefault();firstOption.focus();}
 }else if(e.key==='ArrowDown'&&index>=0&&active instanceof HTMLButtonElement){
  const next=controls.slice(index+1).find(el=>el.closest('.launcher-options'));
  if(next){e.preventDefault();next.focus();}
 }else if(e.key==='ArrowUp'&&active instanceof HTMLButtonElement&&active.closest('.launcher-options')){
  const previous=controls.slice(0,index).reverse().find(el=>el.closest('.launcher-options'));
  e.preventDefault();(previous??launcherInput.value)?.focus();
 }
}
function keyboardShortcut(e:KeyboardEvent){
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();launcherOpen.value?closeLauncher():openLauncher();}
 if(e.key==='Escape'){closeLauncher();closeNavigation();}
}

const sidebarCollapsed = ref(false);
const NAV_STORAGE_KEY = 'nfq-sidebar-collapsed-v1';
let compactQuery: MediaQueryList | null = null;
let manualPreference: boolean | null = null;

function syncSidebarToViewport(): void {
  sidebarCollapsed.value = manualPreference ?? false;
}

onMounted(() => {
  try{researchTheme.value=parseResearchTheme(window.localStorage.getItem(RESEARCH_THEME_STORAGE_KEY));}
  catch{researchTheme.value='light';}
  compactQuery = window.matchMedia('(max-width: 760px)');
  try {
    const stored = window.localStorage.getItem(NAV_STORAGE_KEY);
    manualPreference = stored === 'true' ? true : stored === 'false' ? false : null;
  } catch { manualPreference = null; }
  syncSidebarToViewport();
  compactQuery.addEventListener('change', syncSidebarToViewport);
  window.addEventListener('keydown',keyboardShortcut);
  for(const event of ['pointerdown','keydown','wheel','touchstart'] as const)
    window.addEventListener(event,sessionActivity,{passive:true});
  document.addEventListener('visibilitychange',sessionVisibility);
  sessionIdleInterval=setInterval(()=>researchVisitSession.check(!document.hidden),15000);
});

onUnmounted(() => {
 compactQuery?.removeEventListener('change', syncSidebarToViewport);
 window.removeEventListener('keydown',keyboardShortcut);
 for(const event of ['pointerdown','keydown','wheel','touchstart'] as const)
  window.removeEventListener(event,sessionActivity);
 document.removeEventListener('visibilitychange',sessionVisibility);
 if(sessionIdleInterval!==null)clearInterval(sessionIdleInterval);
});

function toggleSidebar(): void {
  sidebarCollapsed.value = !sidebarCollapsed.value;
  manualPreference = sidebarCollapsed.value;
  try { window.localStorage.setItem(NAV_STORAGE_KEY, String(manualPreference)); }
  catch { /* Optional UI preference only; private storage may be unavailable. */ }
}
const availableSections = computed(()=>{locale.value;return researchWorkspaces.map(w=>({...w,name:t(('ws.'+w.id+'.name') as never),description:t(('ws.'+w.id+'.desc') as never),keywords:[...w.keywords,w.name.toLowerCase()]}));});
function switchLanguage(){setLocale(locale.value==='es'?'en':'es');}
// A configured endpoint does not mean a successful authenticated connection.
const sourceConfigured = Boolean(readConfigFromEnvironment());
watch(() => route.fullPath, () => { mobileMenuOpen.value = false;launcherOpen.value=false; });

function closeNavigation(): void { mobileMenuOpen.value = false; }
</script>

<template>
  <div v-if="isOuterEntry" class="nfq-outer-shell"><a class="skip-link" href="#main">{{t('shell.skip')}}</a><RouterView /></div>
  <div v-else class="app-frame" :data-nfq-theme="researchTheme" :class="{ 'sidebar-collapsed': sidebarCollapsed }" @keydown.esc="closeNavigation">
    <a class="skip-link" href="#main">{{t('shell.skip')}}</a>

    <aside class="sidebar" aria-label="Application navigation">
      <div class="sidebar-scroll">
      <div class="nfq-sidebar-brand-row">
      <RouterLink class="wordmark" to="/workspace" aria-label="neumuacFQ overview" title="neumuacFQ overview">
        <!-- The signature lockup is the only brand mark; the collapsed rail shows its emblem. -->
        <span class="wordmark-icon" :class="{'is-lockup':!sidebarCollapsed}" aria-hidden="true"><img :src="sidebarCollapsed?brandMark:brandLockupLight" alt=""/></span>
        <BetaBadge v-if="!sidebarCollapsed" tone="dark"/>
      </RouterLink>
      <button class="sidebar-toggle" type="button" aria-controls="primary-workspace-nav"
        :aria-expanded="!sidebarCollapsed"
        :aria-label="sidebarCollapsed ? t('shell.expandSidebar') : t('shell.collapseSidebar')"
        :title="sidebarCollapsed ? t('shell.expandNav') : t('shell.collapseNav')"
        @click="toggleSidebar">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path v-if="sidebarCollapsed" d="m9 5 7 7-7 7"/>
          <path v-else d="m15 5-7 7 7 7"/>
        </svg>
      </button>
      </div>

      <div v-if="!sidebarCollapsed" class="sidebar-caption">{{t('shell.workspaces')}}</div>
      <nav id="primary-workspace-nav" class="workspace-nav" aria-label="Workspaces">
        <RouterLink v-for="section in availableSections" :key="section.path" :to="workspaceTarget(section.path)"
          :aria-current="(route.path===section.path || (section.path==='/variants' && route.path.startsWith('/variants/')))?'page':undefined"
          :aria-label="section.name" :title="sidebarCollapsed ? section.name : undefined"
          :class="{ 'variant-route-active': section.path === '/variants' && route.path.startsWith('/variants/') }">
          <svg class="nav-glyph" viewBox="0 0 24 24" width="21" height="21" fill="none"
            stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <template v-if="section.path === '/workspace'">
              <rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/>
              <rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/>
              <rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/>
              <rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>
            </template>
            <template v-else-if="section.path === '/variants'">
              <path d="M7 3c11 5 11 13 0 18M17 3C6 8 6 16 17 21"/>
              <path d="M9 6h6M7.5 10h9M7.5 14h9M9 18h6"/>
            </template>
            <template v-else-if="section.path === '/genotype'">
              <circle cx="8.5" cy="12" r="5.5"/><circle cx="15.5" cy="12" r="5.5"/>
            </template>
            <template v-else-if="section.path === '/intelligence'">
              <path d="M4 20V11M10 20V5M16 20V14M22 20V9"/>
            </template>
            <template v-else-if="section.path === '/geography'">
              <circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18"/>
            </template>
            <template v-else><path d="M6 5h12M6 10h12M6 15h8M6 20h12"/></template>
          </svg>
          <span v-if="!sidebarCollapsed" class="nav-name">{{ section.name }}</span>
        </RouterLink>
      </nav>
      <RouterLink class="staff-access-link" :to="workspaceTarget('/admin')" :aria-label="accountLinkLabel"
        :title="sidebarCollapsed ? accountLinkLabel : undefined">
        <svg class="nav-glyph" viewBox="0 0 24 24" width="21" height="21" fill="none"
          stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path v-if="persona==='administrator'" d="M12 3 19 6v5c0 5-3.5 8.3-7 10-3.5-1.7-7-5-7-10V6l7-3Z"/>
          <template v-else><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></template>
          <path v-if="persona==='administrator'" d="M9 12h6m-3-3v6"/>
        </svg>
        <span v-if="!sidebarCollapsed" class="staff-link-name">{{accountLinkLabel}} <span aria-hidden="true">→</span></span>
      </RouterLink>
      <div v-if="!sidebarCollapsed" class="sidebar-base">
        <span class="sidebar-rule" aria-hidden="true"></span>
        <span>{{sidebarAccessSummary}}</span>
      </div>
      </div>
    </aside>

    <div class="workspace-frame">
      <header class="institution-header">
        <div class="header-location">
          <button class="mobile-menu-button" type="button" aria-controls="mobile-workspace-nav"
            :aria-label="t('shell.menu')"
            :aria-expanded="mobileMenuOpen" @click="mobileMenuOpen = !mobileMenuOpen">
            <svg class="hamburger" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path v-if="mobileMenuOpen" d="m5 5 14 14M19 5 5 19"/><path v-else d="M4 7h16M4 12h16M4 17h16"/></svg>
            <span>{{ mobileMenuOpen ? t('shell.closeMenu') : t('shell.menu') }}</span>
          </button>
          <RouterLink class="header-path header-overview-link" to="/workspace" :aria-label="t('shell.researchOverview')">{{t('shell.research')}}</RouterLink>
          <span class="nfq-editorial-crumb-divider" aria-hidden="true">/</span>
          <span class="nfq-editorial-crumb-current" aria-current="page">{{activeWorkspaceLabel}}</span>
        </div>
        <RouterLink class="nfq-phone-wordmark" to="/workspace" aria-label="neumuacFQ research overview"><img class="nfq-phone-lockup nfq-on-light" :src="brandLockup" alt=""/><img class="nfq-phone-lockup nfq-on-dark" :src="brandLockupLight" alt=""/><BetaBadge tone="theme"/></RouterLink>
        <button type="button" class="workspace-launcher-trigger" ref="launcherTrigger" :aria-expanded="launcherOpen" aria-haspopup="dialog" @click="openLauncher" :aria-label="t('shell.openSwitcher')"><svg class="nfq-phone-launcher-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><span>{{t('shell.switchWs')}}</span><kbd>Ctrl K</kbd></button>
        <div class="nfq-header-right">
          <TestModeTag/>
          <button type="button" class="nfq-theme-switch" data-testid="nfq-research-theme-switch"
            :aria-label="researchTheme==='light'?t('shell.toMidnight'):t('shell.toLight')"
            :title="researchTheme==='light'?'Switch to midnight scientific workspace':'Switch to light scientific workspace'"
            :aria-pressed="researchTheme==='midnight'" @click="switchResearchTheme">
            <svg v-if="researchTheme==='light'" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M20.9 13.2A8.7 8.7 0 0 1 10.8 3.1 8.8 8.8 0 1 0 20.9 13.2Z"/>
            </svg>
            <svg v-else viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>
            </svg>
            <span class="nfq-theme-switch-label">{{researchTheme==='light'?t('shell.midnight'):t('shell.daylight')}}</span>
          </button>
        <button type="button" class="nfq-lang-switch" data-testid="nfq-language-switch" :lang="locale==='es'?'en':'es'" :aria-label="t('lang.switchLabel')" :title="t('lang.switchLabel')" @click="switchLanguage"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z"/></svg><span class="nfq-theme-switch-label">{{t('lang.switch')}}</span></button>
        <div class="header-environment" :class="{ 'preview-environment': !sourceConfigured }" role="status">
          <span class="environment-dot" aria-hidden="true"></span>
          <template v-if="!sourceConfigured"><span>{{t('shell.sourcePending')}}</span></template>
          <template v-else-if="authController?.state.phase==='signed-in'">
           <RouterLink class="nfq-header-profile-link" :to="workspaceTarget('/admin')" :aria-label="t('shell.openProfile')">
            <span class="nfq-header-profile-mark" aria-hidden="true">FQ</span>
            <span class="nfq-header-profile-copy"><strong>{{t('shell.myProfile')}}</strong><small>{{sidebarAccessSummary}}</small></span>
           </RouterLink>
           <button type="button" class="nfq-header-signout" :aria-label="t('shell.signOut')" @click="authController.signOut()"><svg class="nfq-phone-signout-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="M13 8l4 4-4 4M8 12h9"/></svg><span class="nfq-signout-copy">Sign out</span></button>
          </template>
          <RouterLink v-else-if="authController" to="/sign-in">{{t('shell.signIn')}}</RouterLink>
          <span v-else>{{t('shell.publicAccess')}}</span>
        </div>
        </div>
      </header>

      <button v-if="mobileMenuOpen" type="button" class="mobile-nav-backdrop" tabindex="-1" :aria-label="t('shell.closeNav')" @click="closeNavigation"></button>
      <nav v-if="mobileMenuOpen" id="mobile-workspace-nav" class="mobile-nav" :aria-label="t('shell.mobileWorkspaces')">
        <div class="mobile-nav-heading">{{t('shell.researchWorkspaces')}} <button type="button" :aria-label="t('shell.closeMenu')" @click="closeNavigation">×</button></div>
        <RouterLink v-for="section in availableSections" :key="section.path" :to="workspaceTarget(section.path)" @click="closeNavigation">
          {{ section.name }}
        </RouterLink>
        <RouterLink class="mobile-admin-link" :to="workspaceTarget('/admin')" @click="closeNavigation">{{accountLinkLabel}}</RouterLink>
        <div class="nfq-mobile-theme-row">
          <span>{{t('shell.appearance')}}</span>
          <button type="button" class="nfq-mobile-theme-switch"
            :aria-label="researchTheme==='light'?t('shell.toMidnight'):t('shell.toLight')"
            :aria-pressed="researchTheme==='midnight'" @click="switchResearchTheme">
            {{researchTheme==='light'?t('shell.midnight'):t('shell.daylight')}}
          </button>
        </div>
        <div class="nfq-mobile-theme-row"><span>{{t('shell.language')}}</span><button type="button" class="nfq-mobile-theme-switch" @click="switchLanguage">{{t('lang.switch')}}</button></div>
      </nav>

      <div v-if="launcherOpen" class="launcher-backdrop" @click.self="closeLauncher">
        <section role="dialog" aria-modal="true" :aria-label="t('shell.switcher')" class="workspace-launcher" ref="launcherDialog" @keydown="launcherKeyboard" @keydown.esc.stop="closeLauncher">
          <div class="launcher-search"><input ref="launcherInput" v-model="launcherQuery" type="search" :aria-label="t('shell.findWorkspace')" aria-description="Type a workspace name or a CFTR identifier to search the recorded variant source" :placeholder="t('shell.findPh')" @keydown.enter.prevent="activateLauncherPrimary"/><button type="button" aria-label="Close workspace switcher" @click="closeLauncher">×</button></div>
          <p class="launcher-heading">{{t('shell.shortcuts')}}</p>
          <div class="launcher-options"><button v-for="item in launcherResults" :key="item.id" type="button" @click="goToShortcut(item.path)"><strong>{{item.name}}</strong><span>{{item.description}}</span></button><button v-if="!launcherResults.length&&launcherVariantQuery" type="button" class="nfq-launcher-variant-query" :aria-label="'Search recorded CFTR variants for '+launcherVariantQuery" @click="searchLauncherVariants"><strong>Search recorded variants</strong><span>Search the recorded source for “{{launcherVariantQuery}}”</span></button><p v-if="!launcherResults.length&&!launcherVariantQuery" role="status">No matching research workspace.</p></div>
          <p class="launcher-footnote">{{t('shell.launcherFoot')}}</p>
        </section>
      </div>
      <main id="main" tabindex="-1" :class="{'home-main':isHome}">
        <div v-if="!sourceConfigured" class="development-notice" :class="{ 'preview-notice': !sourceConfigured }" role="note">
          <span class="notice-symbol" aria-hidden="true">i</span>
          <details class="nfq-source-info">
            <summary><strong>Live CFTR research interface</strong><span class="nfq-source-more">Details</span></summary>
            <p>Variant search uses the live source when configured. Changes and approvals are reserved for authorized staff.</p>
          </details>
        </div>
        <RouterView />
      </main>
      <footer class="page-footer">
        <span>{{t('shell.footerBrand')}}</span>
        <span>{{ sourceConfigured ? t('shell.footerLive') : t('shell.footerPending') }}</span>
      </footer>
    </div>
  </div>
  <DocumentPreview />
</template>

import {createApp} from 'vue';
import {createPinia} from 'pinia';
import App from './App.vue';
import {createClinicalRouter} from './router';
import './design-tokens.css';
import './fonts.css';
import './styles.css';
import './ultra-system.css';
import './modulator-intelligence.css';
import './variant-discovery-system.css';
import './science-operations-system.css';
import './institutional-shell.css';
import './clinical-mineral.css';
import './user-profile-shell.css';
import './original-signature.css';
import './midnight-workspace.css';
import './phone-native.css';
import './reconciled-search-theme.css';
import './reports-audit.css';
import './governance-shell-consistency.css';
import './conflict-review-preparation.css';
import './evidence-conflict-traceability.css';
import './original-workflow-parity.css';
import './premium-visual-finish.css';
import './premium-control-coherence.css';
import './editorial-research-system.css';
// E01 design foundation remains last: optical tokens without clinical data changes.
import './clinical-editorial-foundation.css';
import './clinical-control-precision.css';
import './clinical-editorial-integration.css';
import './public-entry-editorial.css';
import './entry-landing.css';
import './brand-display.css';
import './ui-coherence.css';
import {authController} from './services/authSession';
import {refreshResearcherRole} from './services/researchRole';
import {refreshGuestDesignation} from './services/guestDesignation';
import {consumeInvitationReturn} from './services/invitationActivation';
import {watch} from 'vue';
import {readConfigFromEnvironment} from './services/liveVariants';
import {createUsageTracker,installUsage,track} from './services/usage';
async function start(){
 const isInvite=await consumeInvitationReturn(window.location,
  url=>window.history.replaceState(null,'',url));
 if(authController&&!isInvite)await authController.initialize();
 // Creating the hash router before reading an Auth callback can rewrite the
 // #access_token fragment to #/, destroying the one-time invitation return.
 const router=createClinicalRouter();
 createApp(App).use(createPinia()).use(router).mount('#app');
 // Usage measurement: inert unless an administrator has switched it on (one config check).
 const usageConfig=readConfigFromEnvironment();
 if(usageConfig){
  installUsage(createUsageTracker({endpoint:usageConfig.endpoint,publishableKey:usageConfig.publishableKey,
   getToken:async()=>authController?.state.phase==='signed-in'?authController.getAccessToken():null,
   privacySignal:(navigator as Navigator&{globalPrivacyControl?:boolean}).globalPrivacyControl===true}));
  track('session_start');
  router.afterEach(to=>{
   const pattern=to.matched[to.matched.length-1]?.path;
   const id=typeof to.params.id==='string'?to.params.id:null;
   track('page_view',{route:pattern,variantId:pattern==='/variants/:id'?id:null});
   if(pattern==='/variants/:id'&&id)track('variant_open',{route:pattern,variantId:id});
  });
  if(authController)watch(()=>authController!.state.phase,(now,before)=>{if(now==='signed-in'&&before!=='signed-in')track('sign_in');});
 }
 // Some persisted sessions are restored before account modules register their
 // initial watchers. Resolve both independent FQ access channels once the
 // application is mounted; each lookup verifies its own session and RLS.
 if(authController?.state.phase==='signed-in'){
  void refreshResearcherRole();
  void refreshGuestDesignation();
 }
}
void start();

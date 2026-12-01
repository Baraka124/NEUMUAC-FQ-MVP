<script setup lang="ts">
// Beta search activity for administrators: geography switch, member test flags and regions,
// and a monitor of every recorded search with removal and test marking (counters are recomputed
// by the database). Removal always asks for an inline confirmation first.
import {computed,onMounted,ref} from 'vue';
import {SearchActivityError,SPAIN_REGIONS,type MonitorFilter,type MonitorPage,type SearchActivityClient,type SearchSettings} from '../services/searchActivity';

const props=defineProps<{client:SearchActivityClient|null}>();
const settings=ref<SearchSettings|null>(null);
const page=ref<MonitorPage|null>(null);
const items=ref<MonitorPage['items']>([]);
const filter=ref<MonitorFilter>('all');
const state=ref<'loading'|'ready'|'error'>('loading');
const busy=ref(false);
const notice=ref('');
const selected=ref<Set<number>>(new Set());
const confirming=ref<null|{kind:'selected'}|{kind:'visit';sessionId:string;count:number}|{kind:'geo';enable:boolean}>(null);
const PAGE=50;
const FILTERS:readonly [MonitorFilter,string][]=[['all','All'],['real','Real'],['tests','Tests'],['members','Members'],['public','Public visitors'],['misses','Not found']];
const REGIONS=Object.entries(SPAIN_REGIONS);
const fmt=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Madrid'});
const when=(iso:string)=>fmt.format(new Date(iso));
const message=(e:unknown,fallback:string)=>e instanceof SearchActivityError?e.message:fallback;

async function loadSettings(){if(props.client)settings.value=await props.client.settings();}
async function loadPage(reset=true){
 if(!props.client)return;
 const p=await props.client.monitor(filter.value,reset?0:items.value.length,PAGE);
 page.value=p;items.value=reset?p.items:[...items.value,...p.items];
 if(reset)selected.value=new Set();
}
async function load(){
 if(!props.client){state.value='error';return;}
 state.value='loading';
 try{await Promise.all([loadSettings(),loadPage()]);state.value='ready';}catch{state.value='error';}
}
onMounted(load);
function setFilter(f:MonitorFilter){filter.value=f;void loadPage().catch(()=>{notice.value='Searches could not be loaded.';});}
function toggle(id:number){const s=new Set(selected.value);s.has(id)?s.delete(id):s.add(id);selected.value=s;}
const allShownSelected=computed(()=>items.value.length>0&&items.value.every(i=>selected.value.has(i.id)));
function toggleAll(){selected.value=allShownSelected.value?new Set():new Set(items.value.map(i=>i.id));}
async function run(task:()=>Promise<string>){
 busy.value=true;notice.value='';
 try{notice.value=await task();await loadPage();}catch(e){notice.value=message(e,'The change could not be saved.');}
 finally{busy.value=false;confirming.value=null;}
}
const markSelected=(isTest:boolean)=>run(async()=>{const n=await props.client!.markTest([...selected.value],isTest);return `${n} search${n===1?'':'es'} marked as ${isTest?'tests':'real'}.`;});
const removeSelected=()=>run(async()=>{const n=await props.client!.remove({ids:[...selected.value]});return `${n} search${n===1?'':'es'} removed.`;});
const removeVisit=(sessionId:string)=>run(async()=>{const n=await props.client!.remove({sessionId});return `Visit removed (${n} search${n===1?'':'es'}).`;});
function askVisit(sessionId:string){confirming.value={kind:'visit',sessionId,count:items.value.filter(i=>i.sessionId===sessionId).length};}
async function setGeography(enable:boolean){
 if(!props.client)return;busy.value=true;notice.value='';
 try{await props.client.setGeography(enable);await loadSettings();notice.value=enable?'Geography is on.':'Geography is off. No location is stored.';}
 catch(e){notice.value=message(e,'The switch could not be changed.');}
 finally{busy.value=false;confirming.value=null;}
}
async function setMember(userId:string,tests:boolean,regionCode:string|null){
 if(!props.client)return;busy.value=true;notice.value='';
 try{await props.client.setMember(userId,tests,regionCode);await loadSettings();notice.value='Member settings saved.';}
 catch(e){notice.value=message(e,'Member settings could not be saved.');}
 finally{busy.value=false;}
}
const more=computed(()=>!!page.value&&items.value.length<page.value.total);
</script>

<template>
 <section class="nfq-sa" aria-labelledby="nfq-sa-title" data-testid="admin-search-activity">
  <header class="nfq-sa-head">
   <div>
    <p class="nfq-sa-kicker">Beta</p>
    <h3 id="nfq-sa-title">Search activity</h3>
    <p>Every variant search is recorded through one checked function. Test searches are kept here but never count toward hit counts, the unresolved-search queue, daily totals or the atlas.</p>
   </div>
   <dl v-if="page" class="nfq-sa-stats">
    <div><dt>Searches</dt><dd>{{page.counts.all.toLocaleString('en-GB')}}</dd></div>
    <div><dt>Marked as tests</dt><dd>{{page.counts.tests.toLocaleString('en-GB')}}</dd></div>
    <div><dt>Visits</dt><dd>{{page.counts.sessions.toLocaleString('en-GB')}}</dd></div>
   </dl>
  </header>

  <p v-if="notice" role="status" class="nfq-sa-notice">{{notice}}</p>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-sa-muted">Loading search activity…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-sa-muted">Search activity could not be loaded. <button type="button" class="nfq-sa-link" @click="load">Retry</button></p>

  <template v-else-if="settings">
   <div class="nfq-sa-geo" :data-on="settings.geographyEnabled" data-testid="search-geography">
    <div>
     <h4>Geography</h4>
     <p v-if="settings.geographyEnabled">On. Searches by members with a region count toward the atlas, shown only where a region has at least 20 searches from 10 visits.</p>
     <p v-else>Off. No location is stored with any search, and the atlas shows no search activity.</p>
    </div>
    <template v-if="confirming?.kind==='geo'">
     <span class="nfq-sa-confirm-text">{{confirming.enable?'Start recording member regions?':'Stop recording regions?'}}</span>
     <button type="button" class="nfq-sa-primary" :disabled="busy" @click="setGeography(confirming.enable)">Confirm</button>
     <button type="button" class="nfq-sa-link" @click="confirming=null">Cancel</button>
    </template>
    <button v-else type="button" class="nfq-sa-switch" role="switch" :aria-checked="settings.geographyEnabled" :disabled="busy"
            data-testid="search-geography-switch" @click="confirming={kind:'geo',enable:!settings.geographyEnabled}">
     <span aria-hidden="true"></span>{{settings.geographyEnabled?'On':'Off'}}
    </button>
   </div>

   <div class="nfq-sa-block">
    <h4>Members</h4>
    <p class="nfq-sa-muted">A member's region is the only location ever attached to their searches. Tests are on for administrators by default.</p>
    <table class="nfq-sa-members">
     <thead><tr><th scope="col">Member</th><th scope="col">Searches are tests</th><th scope="col">Region</th></tr></thead>
     <tbody>
      <tr v-for="m in settings.members" :key="m.userId">
       <th scope="row">{{m.name}}<small>{{m.role}}</small></th>
       <td><label class="nfq-sa-check"><input type="checkbox" :checked="m.searchesAreTests" :disabled="busy"
           @change="setMember(m.userId,($event.target as HTMLInputElement).checked,m.regionCode)"/><span>{{m.searchesAreTests?'Tests':'Real'}}</span></label></td>
       <td><select :value="m.regionCode??''" :disabled="busy" :aria-label="'Region for '+m.name"
           @change="setMember(m.userId,m.searchesAreTests,($event.target as HTMLSelectElement).value||null)">
        <option value="">No region</option>
        <option v-for="[code,name] in REGIONS" :key="code" :value="code">{{name}}</option>
       </select></td>
      </tr>
     </tbody>
    </table>
   </div>

   <div class="nfq-sa-block">
    <div class="nfq-sa-monitor-head">
     <h4>Recorded searches</h4>
     <div class="nfq-sa-filter" role="group" aria-label="Show searches">
      <button v-for="[f,label] in FILTERS" :key="f" type="button" :aria-pressed="filter===f" @click="setFilter(f)">{{label}}</button>
     </div>
    </div>
    <div v-if="selected.size" class="nfq-sa-bulk" data-testid="search-bulk">
     <span>{{selected.size}} selected</span>
     <template v-if="confirming?.kind==='selected'">
      <span class="nfq-sa-confirm-text">Remove {{selected.size}} permanently?</span>
      <button type="button" class="nfq-sa-danger" :disabled="busy" @click="removeSelected">Remove</button>
      <button type="button" class="nfq-sa-link" @click="confirming=null">Cancel</button>
     </template>
     <template v-else>
      <button type="button" :disabled="busy" @click="markSelected(true)">Mark as tests</button>
      <button type="button" :disabled="busy" @click="markSelected(false)">Mark as real</button>
      <button type="button" class="nfq-sa-danger-quiet" :disabled="busy" @click="confirming={kind:'selected'}">Remove…</button>
     </template>
    </div>
    <p v-if="!items.length" class="nfq-sa-muted">No searches here yet.</p>
    <table v-else class="nfq-sa-list">
     <thead><tr>
      <th scope="col"><input type="checkbox" :checked="allShownSelected" aria-label="Select all shown" @change="toggleAll"/></th>
      <th scope="col">When</th><th scope="col">Search</th><th scope="col">Who</th><th scope="col"><span class="nfq-sr-only">Visit</span></th>
     </tr></thead>
     <tbody>
      <tr v-for="s in items" :key="s.id" :data-test="s.isTest" data-testid="monitored-search">
       <td><input type="checkbox" :checked="selected.has(s.id)" :aria-label="'Select search '+s.query" @change="toggle(s.id)"/></td>
       <td class="nfq-sa-when">{{when(s.searchedAt)}}</td>
       <td><code>{{s.query}}</code> <span class="nfq-sa-arrow" aria-hidden="true">→</span>
        <RouterLink v-if="s.variantId" :to="'/variants/'+s.variantId">{{s.variantName??'Record '+s.variantId}}</RouterLink>
        <em v-else>not found</em>
        <span v-if="s.isTest" class="nfq-sa-tag">Test</span>
        <span v-if="s.regionCode" class="nfq-sa-tag nfq-sa-tag-geo">{{SPAIN_REGIONS[s.regionCode]}}</span>
       </td>
       <td>{{s.member??'Public visitor'}}</td>
       <td class="nfq-sa-visit">
        <template v-if="confirming?.kind==='visit'&&confirming.sessionId===s.sessionId">
         <button type="button" class="nfq-sa-danger" :disabled="busy" @click="removeVisit(s.sessionId)">Remove visit</button>
         <button type="button" class="nfq-sa-link" @click="confirming=null">Cancel</button>
        </template>
        <button v-else type="button" class="nfq-sa-link" :title="'Visit '+s.session" @click="askVisit(s.sessionId)">Remove visit…</button>
       </td>
      </tr>
     </tbody>
    </table>
    <button v-if="more" type="button" class="nfq-sa-more" :disabled="busy" @click="loadPage(false)">Show more ({{items.length}} of {{page?.total}})</button>
   </div>
  </template>
 </section>
</template>

<style scoped>
.nfq-sa{border:1px solid var(--nfq-line);border-radius:12px;padding:20px 22px;margin:0 0 16px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-sa-head{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;flex-wrap:wrap}
.nfq-sa-head>div{max-width:620px}
.nfq-sa-kicker{display:inline-block;margin:0 0 6px;padding:2px 8px;border-radius:999px;border:1px solid var(--nfq-line-strong);font-size:10.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--nfq-accent-text)}
.nfq-sa-head h3{margin:0;font-size:18px;letter-spacing:-.02em}
.nfq-sa-head p:not(.nfq-sa-kicker){margin:6px 0 0;font-size:13.5px;line-height:1.55;color:var(--nfq-ink-2)}
.nfq-sa-stats{display:flex;gap:22px;margin:0}
.nfq-sa-stats dt{font-size:11.5px;color:var(--nfq-ink-3)}
.nfq-sa-stats dd{margin:2px 0 0;font-size:24px;font-weight:650;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.nfq-sa-notice,.nfq-sa-muted{margin:10px 0 0;font-size:13px;color:var(--nfq-ink-3)}
.nfq-sa-notice{color:var(--nfq-ink-2)}
.nfq-sa-geo{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:18px;padding:14px 16px;border-radius:10px;border:1px solid var(--nfq-line);background:var(--nfq-sunken)}
.nfq-sa-geo>div{flex:1 1 320px}
.nfq-sa-geo h4,.nfq-sa-block h4{margin:0;font-size:14.5px}
.nfq-sa-geo p{margin:4px 0 0;font-size:13px;line-height:1.5;color:var(--nfq-ink-2)}
.nfq-sa-switch{display:inline-flex;align-items:center;gap:10px;min-height:40px;padding:0 14px 0 8px;border-radius:999px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink);font:inherit;font-size:13px;font-weight:650;cursor:pointer}
.nfq-sa-switch span{position:relative;width:34px;height:20px;border-radius:999px;background:var(--nfq-line-strong);transition:background .15s}
.nfq-sa-switch span::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--nfq-paper);transition:transform .15s}
.nfq-sa-switch[aria-checked="true"] span{background:var(--nfq-brand)}
.nfq-sa-switch[aria-checked="true"] span::after{transform:translateX(14px)}
.nfq-sa-block{margin-top:20px}
.nfq-sa-members,.nfq-sa-list{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px}
.nfq-sa-members th,.nfq-sa-members td,.nfq-sa-list th,.nfq-sa-list td{padding:9px 10px 9px 0;border-top:1px solid var(--nfq-line);text-align:left;vertical-align:middle}
.nfq-sa-members thead th,.nfq-sa-list thead th{border-top:0;font-size:11.5px;font-weight:650;letter-spacing:.04em;text-transform:uppercase;color:var(--nfq-ink-3)}
.nfq-sa-members tbody th small{display:block;font-weight:400;color:var(--nfq-ink-3);text-transform:capitalize}
.nfq-sa-members select{font:inherit;font-size:13px;min-height:36px;padding:4px 8px;border:1px solid var(--nfq-line-strong);border-radius:8px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-sa-check{display:inline-flex;align-items:center;gap:8px;cursor:pointer}
.nfq-sa-check input,.nfq-sa-list input{accent-color:var(--nfq-brand);width:16px;height:16px}
.nfq-sa-monitor-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.nfq-sa-filter{display:flex;flex-wrap:wrap;border:1px solid var(--nfq-line-strong);border-radius:8px;overflow:hidden}
.nfq-sa-filter button{font:inherit;font-size:12.5px;min-height:36px;padding:4px 11px;border:0;background:transparent;color:var(--nfq-ink-2);cursor:pointer}
.nfq-sa-filter button[aria-pressed="true"]{background:var(--nfq-sunken);color:var(--nfq-ink);font-weight:650}
.nfq-sa-bulk{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px;padding:8px 12px;border-radius:8px;background:var(--nfq-sunken);font-size:13px}
.nfq-sa-bulk>span:first-child{font-weight:650;margin-right:6px}
.nfq-sa-bulk button,.nfq-sa-geo button:not(.nfq-sa-switch):not(.nfq-sa-link),.nfq-sa-more,.nfq-sa-visit button:not(.nfq-sa-link){font:inherit;font-size:12.5px;min-height:34px;padding:4px 12px;border-radius:8px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink);cursor:pointer}
.nfq-sa-primary{border-color:var(--nfq-brand)!important;background:var(--nfq-brand)!important;color:var(--nfq-on-accent)!important;font-weight:650}
.nfq-sa-danger{border-color:var(--nfq-danger)!important;background:var(--nfq-danger)!important;color:var(--nfq-on-accent)!important;font-weight:650}
.nfq-sa-danger-quiet{color:var(--nfq-danger)!important}
.nfq-sa-confirm-text{font-size:13px;font-weight:600}
.nfq-sa-link{font:inherit;font-size:12.5px;background:none;border:0;padding:0 4px;color:var(--nfq-accent-text);text-decoration:underline;cursor:pointer;min-height:34px}
.nfq-sa-when{white-space:nowrap;color:var(--nfq-ink-3);font-variant-numeric:tabular-nums}
.nfq-sa-list code{font-size:12.5px}
.nfq-sa-list a{color:var(--nfq-accent-text);font-weight:600;text-decoration:none}
.nfq-sa-list a:hover{text-decoration:underline}
.nfq-sa-list em{color:var(--nfq-ink-3)}
.nfq-sa-arrow{color:var(--nfq-ink-3);margin:0 2px}
.nfq-sa-list tr[data-test="true"] td{color:var(--nfq-ink-3)}
.nfq-sa-tag{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:650;border:1px solid var(--nfq-line-strong);color:var(--nfq-ink-2)}
.nfq-sa-tag-geo{color:var(--nfq-accent-text)}
.nfq-sa-visit{text-align:right;white-space:nowrap}
.nfq-sa-more{margin-top:12px}
@media(max-width:760px){
 .nfq-sa{padding:16px}
 .nfq-sa-list thead{display:none}
 .nfq-sa-list tr{display:grid;grid-template-columns:24px 1fr;gap:2px 8px;padding:10px 0;border-top:1px solid var(--nfq-line)}
 .nfq-sa-list td{border:0;padding:0}
 .nfq-sa-list td:first-child{grid-row:span 4}
 .nfq-sa-visit{text-align:left}
}
</style>

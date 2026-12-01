<script setup lang="ts">
// Literature watch: new PubMed papers naming catalogue variants, found by the monthly bot run.
// Used in Helios (whole catalogue) and on a variant dossier (variant-id set, compact).
import {computed,onMounted,ref} from 'vue';
import {RouterLink} from 'vue-router';
import {authController} from '../services/authSession';
import {configuredLiteratureClient,DESIGN_LABEL,GRADE_LABEL,HIT_STATUSES,LiteratureError,STATUS_LABEL,STATUS_NOTE,
 type HitStatus,type LiteratureHit,type WatchRun} from '../services/literatureWatch';

const props=withDefaults(defineProps<{canAdopt:boolean;canRequest?:boolean;variantId?:number|null}>(),{canRequest:false,variantId:null});
const client=configuredLiteratureClient(authController);
const PAGE=props.variantId?8:15;
const status=ref<HitStatus|'any'>(props.variantId?'any':'open');
const counts=ref<Partial<Record<HitStatus,number>>>({});
const items=ref<LiteratureHit[]>([]);
const total=ref(0);
const runs=ref<readonly WatchRun[]>([]);
const state=ref<'loading'|'ready'|'error'>('loading');
const busy=ref<number|null>(null);
const dismissing=ref<number|null>(null);
const expanded=ref<number|null>(null);
const note=ref('');
const notice=ref('');
const latest=computed(()=>runs.value[0]??null);
const more=computed(()=>total.value>items.value.length);
const compact=computed(()=>props.variantId!==null);

async function load(reset=true){
 if(!client){state.value='error';return;}
 if(reset){state.value='loading';items.value=[];}
 try{
  const [page,r]=await Promise.all([
   client.list(status.value==='any'?null:status.value,props.variantId,PAGE,reset?0:items.value.length),
   reset&&!compact.value?client.runs():Promise.resolve(runs.value)]);
  total.value=page.total;counts.value=page.counts;runs.value=r;
  items.value=reset?[...page.items]:[...items.value,...page.items];state.value='ready';
 }catch{state.value='error';}
}
onMounted(()=>void load());
function choose(s:HitStatus){status.value=s;notice.value='';expanded.value=null;void load();}
function drop(h:LiteratureHit){
 if(compact.value)return;
 items.value=items.value.filter(x=>x.id!==h.id);total.value=Math.max(0,total.value-1);
 const n=counts.value[h.status];if(n)counts.value={...counts.value,[h.status]:n-1};
}
async function adopt(h:LiteratureHit){
 if(!client)return;busy.value=h.id;notice.value='';
 try{const id=await client.adopt(h.id);drop(h);notice.value=`${h.legacyName}: PMID ${h.pmid} added as pending reference #${id}. A reviewer accepts or rejects it in the evidence review queue.`;if(compact.value)await load();}
 catch(e){notice.value=e instanceof LiteratureError?e.message:'The paper could not be adopted.';if(e instanceof LiteratureError&&e.kind==='not-open')drop(h);}
 finally{busy.value=null;}
}
async function dismiss(h:LiteratureHit){
 if(!client)return;
 if(note.value.trim().length<5){notice.value='Give a short reason for dismissing (kept with the paper).';return;}
 busy.value=h.id;notice.value='';
 try{await client.dismiss(h.id,note.value.trim());drop(h);dismissing.value=null;note.value='';notice.value=`PMID ${h.pmid}: dismissed for ${h.legacyName}.`;if(compact.value)await load();}
 catch(e){notice.value=e instanceof LiteratureError?e.message:'The paper could not be dismissed.';}
 finally{busy.value=null;}
}
async function requestRun(){
 if(!client)return;notice.value='';
 try{await client.requestRun();notice.value='Literature run requested. New papers appear here in a few minutes.';}
 catch(e){notice.value=e instanceof LiteratureError?e.message:'The run could not be requested.';}
}
const fmt=(d:string)=>{const t=new Date(d+'T00:00:00Z');return Number.isNaN(t.getTime())?d:t.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});};
const gradeClass=(g:string)=>'g-'+(['high','moderate','low','very_low'].includes(g)?g:'none');
const open=(h:LiteratureHit)=>h.status==='open'||h.status==='background';
</script>

<template>
 <section class="nfq-lw" :class="{compact}" aria-labelledby="nfq-lw-title" data-testid="literature-watch">
  <header class="nfq-lw-head">
   <div>
    <h2 id="nfq-lw-title">{{compact?'New literature':'Literature watch'}} <span v-if="state==='ready'&&!compact">{{counts.open??0}} to review</span></h2>
    <p v-if="!compact">Every month the bot reads every new PubMed record on cystic fibrosis or CFTR and matches it against all catalogue names. Nothing becomes evidence until a contributor adopts it and a reviewer accepts it.</p>
    <p v-else>Papers the monthly literature watch found naming this variant.</p>
   </div>
   <button v-if="props.canRequest&&!compact" type="button" class="nfq-lw-btn" data-testid="literature-watch-request" @click="requestRun">Run now</button>
  </header>

  <p v-if="latest&&!compact" class="nfq-lw-run" data-testid="literature-watch-run">
   Last run {{fmt(latest.from)}} – {{fmt(latest.to)}} ·
   <template v-if="latest.status==='completed'">{{latest.papersRead}} papers read, {{latest.hits}} variant mentions, {{latest.drafts}} to review, {{latest.background}} background</template>
   <template v-else-if="latest.status==='running'">running…</template>
   <template v-else>failed: {{latest.error}}</template>
   · <a :href="latest.searchUrl" target="_blank" rel="noopener noreferrer">Same search on PubMed</a>
  </p>

  <div v-if="state!=='error'&&!compact" class="nfq-lw-tabs" role="tablist" aria-label="Paper status">
   <button v-for="s in HIT_STATUSES" :key="s" type="button" role="tab" :aria-selected="status===s" :data-testid="'literature-tab-'+s" @click="choose(s)">
    {{STATUS_LABEL[s]}} <span>{{counts[s]??0}}</span>
   </button>
  </div>
  <p v-if="state==='ready'&&!compact&&status!=='any'" class="nfq-lw-muted">{{STATUS_NOTE[status]}}</p>
  <p v-if="notice" role="status" class="nfq-lw-notice">{{notice}}</p>
  <p v-if="state==='loading'" role="status" class="nfq-loading nfq-lw-muted">Loading papers…</p>
  <p v-else-if="state==='error'" role="alert" class="nfq-lw-muted">Papers could not be loaded. <button type="button" class="nfq-lw-link" @click="load()">Retry</button></p>
  <p v-else-if="!items.length" class="nfq-lw-muted">{{compact?'No new papers since the watch started.':'Nothing here. The watch runs on the 3rd of each month.'}}</p>
  <ol v-else class="nfq-lw-list">
   <li v-for="h in items" :key="h.id" data-testid="literature-hit">
    <div class="nfq-lw-top">
     <RouterLink v-if="!compact" :to="'/variants/'+h.variantId" class="nfq-lw-variant">{{h.legacyName}}</RouterLink>
     <span class="nfq-lw-where" :class="{title:h.inTitle}">{{h.inTitle?'In title':'In abstract'}} as <code>{{h.matchedName}}</code></span>
     <span class="nfq-lw-grade" :class="gradeClass(h.grade)" :title="'Design: '+(DESIGN_LABEL[h.design]??h.design)+' · rule evidence-design-v1'">{{DESIGN_LABEL[h.design]??h.design}} · {{GRADE_LABEL[h.grade]??h.grade}}</span>
     <span v-if="h.status!=='open'" class="nfq-lw-status">{{STATUS_LABEL[h.status]}}</span>
    </div>
    <a class="nfq-lw-title" :href="h.url" target="_blank" rel="noopener noreferrer">{{h.title??('PubMed '+h.pmid)}}</a>
    <p class="nfq-lw-meta">{{[h.journal,h.year].filter(Boolean).join(' · ')}} · PMID {{h.pmid}}</p>
    <p v-if="h.abstractExcerpt&&expanded===h.id" class="nfq-lw-abs">{{h.abstractExcerpt}}{{h.abstractExcerpt.length>=600?'…':''}}</p>
    <p v-if="h.decisionNote" class="nfq-lw-muted">Reason: {{h.decisionNote}}</p>
    <div class="nfq-lw-actions">
     <button v-if="h.abstractExcerpt" type="button" class="nfq-lw-link" :aria-expanded="expanded===h.id" @click="expanded=expanded===h.id?null:h.id">{{expanded===h.id?'Hide abstract':'Abstract'}}</button>
     <template v-if="open(h)&&props.canAdopt">
      <template v-if="dismissing===h.id">
       <label class="nfq-sr-only" :for="'nfq-lw-note-'+h.id">Reason for dismissing</label>
       <input :id="'nfq-lw-note-'+h.id" v-model="note" maxlength="600" placeholder="Reason (e.g. mentions the variant only as background)"/>
       <button type="button" class="nfq-lw-btn" :disabled="busy===h.id" @click="dismiss(h)">Confirm dismiss</button>
       <button type="button" class="nfq-lw-link" @click="dismissing=null;note=''">Cancel</button>
      </template>
      <template v-else>
       <button type="button" class="nfq-lw-btn primary" :disabled="busy===h.id" data-testid="literature-hit-adopt" @click="adopt(h)">{{busy===h.id?'Adding…':'Add as evidence'}}</button>
       <button type="button" class="nfq-lw-btn" :disabled="busy===h.id" @click="dismissing=h.id;note=''">Not relevant</button>
      </template>
     </template>
    </div>
   </li>
  </ol>
  <button v-if="state==='ready'&&more" type="button" class="nfq-lw-btn nfq-lw-more" @click="load(false)">Show more ({{total-items.length}} left)</button>
 </section>
</template>

<style scoped>
.nfq-lw{border:1px solid var(--nfq-line);border-radius:10px;background:var(--nfq-paper);padding:18px 20px;margin:16px 0;color:var(--nfq-ink)}
.nfq-lw.compact{padding:14px 16px}
.nfq-lw-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.nfq-lw h2{margin:0;font-size:18px}
.nfq-lw.compact h2{font-size:15px}
.nfq-lw h2 span{font-size:13px;font-weight:500;color:var(--nfq-ink-3);margin-left:6px}
.nfq-lw-head p,.nfq-lw-muted,.nfq-lw-run{margin:4px 0 0;font-size:13px;color:var(--nfq-ink-3);line-height:1.45}
.nfq-lw-run a{color:var(--nfq-accent-text)}
.nfq-lw-notice{margin:8px 0 0;font-size:13px;color:var(--nfq-ink-2)}
.nfq-lw-tabs{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.nfq-lw-tabs button{display:inline-flex;gap:6px;align-items:center;min-height:40px;padding:5px 12px;border-radius:999px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink-2);font:inherit;font-size:13px;cursor:pointer}
.nfq-lw-tabs button[aria-selected="true"]{border-color:var(--nfq-brand);background:var(--nfq-sunken);color:var(--nfq-ink);font-weight:650}
.nfq-lw-tabs span{font-variant-numeric:tabular-nums;color:var(--nfq-ink-3)}
.nfq-lw-list{list-style:none;margin:10px 0 0;padding:0}
.nfq-lw-list>li{border-top:1px solid var(--nfq-line);padding:12px 0;display:grid;gap:4px}
.nfq-lw-top{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;font-size:12px}
.nfq-lw-variant{font-weight:650;font-size:14px;color:var(--nfq-accent-text)}
.nfq-lw-where{color:var(--nfq-ink-3)}
.nfq-lw-where.title{color:var(--nfq-ink-2);font-weight:600}
.nfq-lw-where code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;background:var(--nfq-sunken);border-radius:4px;padding:1px 5px}
.nfq-lw-grade,.nfq-lw-status{border-radius:999px;padding:2px 8px;border:1px solid var(--nfq-line-strong);color:var(--nfq-ink-2);font-weight:600}
.nfq-lw-grade.g-high,.nfq-lw-grade.g-moderate{border-color:var(--nfq-brand);color:var(--nfq-ink)}
.nfq-lw-title{font-size:14px;font-weight:600;color:var(--nfq-ink);text-decoration:none;line-height:1.35}
.nfq-lw-title:hover{text-decoration:underline}
.nfq-lw-meta{margin:0;font-size:12px;color:var(--nfq-ink-3)}
.nfq-lw-abs{margin:4px 0 0;font-size:13px;line-height:1.5;color:var(--nfq-ink-2);background:var(--nfq-sunken);border-radius:8px;padding:8px 10px}
.nfq-lw-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:4px}
.nfq-lw-actions input{flex:1 1 240px;font:inherit;font-size:13px;min-height:40px;padding:6px 10px;border:1px solid var(--nfq-line-strong);border-radius:8px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-lw-btn{font:inherit;font-size:13px;min-height:40px;padding:5px 12px;border-radius:8px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink);cursor:pointer}
.nfq-lw-btn.primary{border-color:var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent);font-weight:600}
.nfq-lw-btn:disabled{opacity:.6;cursor:progress}
.nfq-lw-more{margin-top:8px}
.nfq-lw-link{font:inherit;font-size:13px;background:none;border:0;padding:0 4px;color:var(--nfq-accent-text);text-decoration:underline;cursor:pointer;min-height:40px}
</style>

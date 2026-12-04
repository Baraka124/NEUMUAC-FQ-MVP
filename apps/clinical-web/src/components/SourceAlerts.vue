<script setup lang="ts">
// Source watch: what the nightly read of EMA, FDA and the Ministry (CIPM) found. Each alert is
// closed by a reviewer with a note; "Accept the new revision" moves the source registry to it.
import {computed,ref} from 'vue';
import {authController} from '../services/authSession';
import {dayText} from '../services/sourceFreshness';
import {changeLine,configuredSourceAlerts,KIND_TEXT,SourceAlertError,type SourceAlert,type SourceAlerts} from '../services/sourceAlerts';
import {refreshPassportCount} from '../services/passportCount';

const api=configuredSourceAlerts(authController);
const data=ref<SourceAlerts|null>(null);
const notes=ref<Record<number,string>>({});
const armed=ref<{id:number;accept:boolean}|null>(null);
const notice=ref('');
const showLogged=ref(false);
async function load(){if(api)data.value=await api.list().catch(()=>null);}
void load();
const shown=computed(()=>data.value?.alerts.filter(a=>a.status!=='logged'||showLogged.value)??[]);
const logged=computed(()=>data.value?.alerts.filter(a=>a.status==='logged').length??0);
const when=(iso:string|null)=>iso?dayText(iso.slice(0,10)):'';
async function close(a:SourceAlert,accept:boolean){
 if(!api)return;
 if(armed.value?.id!==a.id||armed.value.accept!==accept){armed.value={id:a.id,accept};notice.value='';return;}
 armed.value=null;
 try{await api.close(a.id,notes.value[a.id]??'',accept);notice.value='Alert '+a.id+' closed'+(accept?'; the source now shows the new revision.':'.');await load();void refreshPassportCount();}
 catch(e){notice.value=e instanceof SourceAlertError?e.message:'The alert was not closed.';}
}
</script>

<template>
 <section v-if="data" class="nfq-sa" aria-labelledby="nfq-sa-title" data-testid="sa">
  <h2 id="nfq-sa-title">Source watch <span v-if="data.open" class="nfq-sa-count" data-testid="sa-open">{{data.open}} to review</span></h2>
  <p class="nfq-sa-muted">Every night the platform reads the EMA medicines file and safety letters, the FDA labels and the Ministry's CIPM agreements. An unchanged source is confirmed (its "checked" date on each answer is that night's). A change opens an alert here, and the answers say a newer revision is under review until you close it.</p>
  <p v-if="data.lastRun" class="nfq-sa-muted" data-testid="sa-last">Last read {{when(data.lastRun.ranAt)}}: {{data.lastRun.confirmed}} confirmed, {{data.lastRun.alerts}} new alert{{data.lastRun.alerts===1?'':'s'}}<template v-if="data.lastRun.errors.length"> · could not read: {{data.lastRun.errors.join('; ')}}</template>.</p>
  <p v-if="notice" role="status" class="nfq-sa-notice" data-testid="sa-notice">{{notice}}</p>
  <article v-for="a in shown" :key="a.id" class="nfq-sa-item" :data-status="a.status" :data-testid="'sa-'+a.id">
   <div class="nfq-sa-tags"><b>{{KIND_TEXT[a.kind]}}</b><span>found {{when(a.foundAt)}}</span><span v-if="a.status!=='open'">{{a.status==='logged'?'Logged automatically':'Closed'}}</span></div>
   <h3><a :href="a.url" target="_blank" rel="noopener noreferrer">{{a.title}}</a></h3>
   <p v-if="changeLine(a)" class="nfq-sa-change" :data-testid="'sa-change-'+a.id">{{changeLine(a)}}</p>
   <p v-if="a.detail" class="nfq-sa-muted">{{a.detail}}</p>
   <p v-if="a.status==='closed'" class="nfq-sa-muted">Closed {{when(a.closedAt)}}<template v-if="a.closedBy"> by {{a.closedBy}}</template><template v-if="a.registryUpdated"> · registry updated</template> · {{a.closeNote}}</p>
   <div v-if="a.status==='open'" class="nfq-sa-close">
    <label>What the new text changes, or why it changes nothing<textarea v-model="notes[a.id]" rows="2" maxlength="1000" :data-testid="'sa-note-'+a.id"></textarea></label>
    <div>
     <button v-if="a.kind==='revised'||a.kind==='new_session'" type="button" class="nfq-sa-primary" :data-testid="'sa-accept-'+a.id" @click="close(a,true)">{{armed?.id===a.id&&armed.accept?'Confirm: rule data matches':'Accept the new revision'}}</button>
     <button type="button" class="nfq-sa-plain" :data-testid="'sa-close-'+a.id" @click="close(a,false)">{{armed?.id===a.id&&!armed.accept?'Confirm: close':'Close, keep the reviewed revision'}}</button>
    </div>
   </div>
  </article>
  <button v-if="logged" type="button" class="nfq-sa-link" data-testid="sa-logged" @click="showLogged=!showLogged">{{showLogged?'Hide':'Show'}} {{logged}} logged automatically</button>
 </section>
</template>

<style scoped>
.nfq-sa{border:1px solid var(--nfq-line);border-radius:12px;padding:14px 18px;margin:14px 0;background:var(--nfq-sunken)}
.nfq-sa h2{font-size:15px;margin:0 0 4px;display:flex;gap:8px;align-items:center}
.nfq-sa-count{font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--nfq-brand);color:var(--nfq-on-accent)}
.nfq-sa-muted{font-size:12.5px;color:var(--nfq-ink-3);line-height:1.5;margin:4px 0}
.nfq-sa-notice{font-size:13px;padding:6px 10px;border-radius:8px;background:var(--nfq-paper)}
.nfq-sa-item{background:var(--nfq-paper);border:1px solid var(--nfq-line-strong);border-radius:10px;padding:10px 14px;margin:10px 0}
.nfq-sa-item[data-status="open"]{border-left:4px solid #b7791f}
.nfq-sa-item h3{font-size:14px;margin:4px 0}
.nfq-sa-tags{display:flex;gap:8px;flex-wrap:wrap;font-size:11.5px;color:var(--nfq-ink-3)}
.nfq-sa-change{font-family:var(--nfq-mono,ui-monospace,monospace);font-size:12.5px;margin:2px 0}
.nfq-sa-close{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;justify-content:space-between;margin-top:8px}
.nfq-sa-close label{display:flex;flex-direction:column;gap:4px;font-size:12px;flex:1;min-width:240px}
.nfq-sa-close textarea{font:inherit;font-size:13px;padding:6px 8px;border:1px solid var(--nfq-line-strong);border-radius:8px}
.nfq-sa-close>div{display:flex;gap:8px;flex-wrap:wrap}
.nfq-sa-primary,.nfq-sa-plain{font:inherit;font-size:13px;font-weight:600;min-height:40px;padding:6px 12px;border-radius:8px;cursor:pointer}
.nfq-sa-primary{border:1px solid var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent)}
.nfq-sa-plain{border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink)}
.nfq-sa-link{font:inherit;font-size:12.5px;background:none;border:0;color:var(--nfq-accent-text);text-decoration:underline;cursor:pointer;padding:0}
</style>

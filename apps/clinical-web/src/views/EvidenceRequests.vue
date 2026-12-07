<script setup lang="ts">
// Evidence requests: submit variants, choose what to know, and receive a frozen, dated evidence
// dossier researched in the background. Each request is recorded under the member who sent it.
import {computed,onUnmounted,ref,watch} from 'vue';
import {RouterLink,useRoute,useRouter} from 'vue-router';
import {locale} from '../i18n';
import {authController} from '../services/authSession';
import {researcherRole} from '../services/researchRole';
import {configuredEvidenceClient,dossierCsv,dossierDocument,dossierReadme,dossierRis,labLine,labelsText,MAX_VARIANTS,MODULE_LABEL,MODULES,
 officialText,paperCitation,parseTerms,progressShare,responseText,zip,type Dossier,type Module,type RequestSummary} from '../services/evidenceRequests';
import {openPreview} from '../documents/preview';
import {saveBlob} from '../documents/save';

const client=configuredEvidenceClient(authController);
const member=computed(()=>!!client&&authController?.state.phase==='signed-in'&&researcherRole.phase==='verified'&&researcherRole.role!==null);
const es=computed(()=>locale.value==='es');
const lang=computed(()=>es.value?'es':'en');
const T=computed(()=>es.value?{
 kicker:'Evidencia',title:'Solicitudes de evidencia',intro:'Envíe las variantes que necesite y elija qué quiere saber. La plataforma reutiliza lo que ya tiene, investiga en segundo plano lo nuevo o caducado y prepara un dosier fechado, con la fuente de cada dato.',
 signin:'Inicie sesión con su cuenta de la plataforma para enviar solicitudes.',variants:'Variantes, una por línea',title2:'Título (opcional)',
 holds:'Lo que la plataforma ya tiene',research:'Investigado en segundo plano',submit:'Enviar solicitud',sending:'Enviando…',count:'{n} variantes',
 dupes:'{n} repetidas se ignoran',tooMany:'Hasta {n} variantes por solicitud.',sent:'Solicitud {id} enviada: {r} de {t} variantes encontradas.',notFound:'No encontradas o ambiguas',
 mine:'Mis solicitudes',none:'Todavía no ha enviado ninguna solicitud.',open:'Abrir',queued:'En cola',running:'Investigando',ready:'Listo',failed:'No completado',
 back:'← Todas las solicitudes',preview:'Ver dosier · PDF',zip:'Descargar todo (.zip)',csv:'Hallazgos · CSV',ris:'Referencias · RIS',
 frozen:'Congelado el {d}',progress:'{d} de {t} búsquedas hechas',waiting:'Se está preparando. Esta página se actualiza sola.',
 summary:'Resumen',papers:'Artículos',records:'Otros registros',trials:'Ensayos (abiertos)',entered:'introducida como',
 confirmed:'{c} confirmados · {t} encontrados por la búsqueda · consultado el {d}',fulltext:'{n} solo en el texto completo o sin confirmar',full:'Búsqueda completa',
 inTitle:'en el título',free:'texto completo gratuito',unreachable:'La fuente no respondió el {d}.',notResearched:'No investigado.',
 rule:'Solo se incluyen artículos, registros y ensayos que nombran la variante en el título o el resumen (ensayos: título, resumen o criterios).'}
:{kicker:'Evidence',title:'Evidence requests',intro:'Send the variants you need and choose what you want to know. The platform reuses what it already holds, researches what is new or out of date in the background, and prepares a dated dossier with the source of every finding.',
 signin:'Sign in with your platform account to send requests.',variants:'Variants, one per line',title2:'Title (optional)',
 holds:'What the platform holds',research:'Researched in the background',submit:'Send request',sending:'Sending…',count:'{n} variants',
 dupes:'{n} repeated, ignored',tooMany:'Up to {n} variants per request.',sent:'Request {id} sent: {r} of {t} variants found.',notFound:'Not found or ambiguous',
 mine:'My requests',none:'You have not sent a request yet.',open:'Open',queued:'Queued',running:'Researching',ready:'Ready',failed:'Not completed',
 back:'← All requests',preview:'View dossier · PDF',zip:'Download all (.zip)',csv:'Findings · CSV',ris:'References · RIS',
 frozen:'Frozen on {d}',progress:'{d} of {t} searches done',waiting:'Being prepared. This page updates by itself.',
 summary:'Summary',papers:'Papers',records:'Other records',trials:'Trials (open)',entered:'entered as',
 confirmed:'{c} confirmed · {t} found by the search · checked {d}',fulltext:'{n} only in the full text or not confirmed',full:'Full search',
 inTitle:'named in title',free:'free full text',unreachable:'The source did not answer on {d}.',notResearched:'Not researched.',
 rule:'Only papers, records and trials that name the variant in their title or abstract are listed (trials: title, summary or eligibility).'});
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??''));
const day=(iso:string|null)=>iso?iso.slice(0,10):'—';

const route=useRoute(),router=useRouter();
const selectedId=computed(()=>{const v=Number(route.params.id);return Number.isInteger(v)&&v>0?v:null;});

// --- Submit
const text=ref('');const title=ref('');
const chosen=ref<Set<Module>>(new Set(MODULES));
const parsed=computed(()=>parseTerms(text.value));
const busy=ref(false);const error=ref('');const sent=ref<{id:number;resolved:number;total:number;unresolved:readonly {term:string}[]}|null>(null);
function toggle(m:Module){const s=new Set(chosen.value);s.has(m)?s.delete(m):s.add(m);chosen.value=s;}
async function submit(){
 if(!client)return;error.value='';sent.value=null;
 const terms=parsed.value.terms;
 if(terms.length>MAX_VARIANTS){error.value=fill(T.value.tooMany,{n:MAX_VARIANTS});return;}
 busy.value=true;
 try{
  const r=await client.submit(terms,[...chosen.value],false,title.value.trim()||null);
  sent.value={id:r.id,resolved:r.resolved,total:terms.length,unresolved:r.unresolved};
  text.value='';title.value='';await loadList();
 }catch(e){error.value=e instanceof Error?e.message:'The request could not be submitted.';}
 finally{busy.value=false;}
}

// --- My requests (refreshed while any is in progress)
const list=ref<readonly RequestSummary[]>([]);const listError=ref('');
let timer:number|null=null;
async function loadList(){
 if(!client||!member.value)return;
 try{list.value=await client.list();listError.value='';}catch(e){listError.value=e instanceof Error?e.message:'';}
 schedule();
}
function schedule(){
 if(timer!==null){clearTimeout(timer);timer=null;}
 const active=list.value.some(r=>r.status==='queued'||r.status==='running')||(dossier.value&&(dossier.value.status==='queued'||dossier.value.status==='running'));
 if(active)timer=window.setTimeout(()=>{void loadList();if(selectedId.value)void loadDossier(selectedId.value,true);},8000);
}
onUnmounted(()=>{if(timer!==null)clearTimeout(timer);});

// --- One dossier
const dossier=ref<Dossier|null>(null);const dossierError=ref('');const exporting=ref(false);
async function loadDossier(id:number,quiet=false){
 if(!client)return;
 if(!quiet){dossier.value=null;dossierError.value='';}
 try{dossier.value=await client.dossier(id);}catch(e){dossierError.value=e instanceof Error?e.message:'The dossier could not be read.';}
 schedule();
}
watch([member,selectedId],([m,id])=>{if(!m)return;void loadList();if(id)void loadDossier(id);else dossier.value=null;},{immediate:true});

const found=computed(()=>dossier.value?.variants.filter(v=>v.variantId!==null)??[]);
const missing=computed(()=>dossier.value?.variants.filter(v=>v.variantId===null)??[]);
const has=(m:Module)=>dossier.value?.modules.includes(m)??false;
const statusLabel=(s:RequestSummary['status'])=>T.value[s];
const base=computed(()=>dossier.value?'evidence-dossier-'+dossier.value.id:'evidence-dossier');
function preview(){if(dossier.value)openPreview(dossierDocument(dossier.value));}
function csv(){if(dossier.value)saveBlob(new Blob([dossierCsv(dossier.value)],{type:'text/csv;charset=utf-8'}),base.value+'.csv');}
function ris(){if(dossier.value)saveBlob(new Blob([dossierRis(dossier.value)],{type:'application/x-research-info-systems'}),base.value+'.ris');}
async function downloadZip(){
 const d=dossier.value;if(!d)return;exporting.value=true;
 try{
  const enc=new TextEncoder();
  // The PDF engine is loaded on demand, as for every other export, so the app bundle stays small.
  const {renderPdf,loadPdfAssets}=await import('../documents/pdf');
  const pdf=await renderPdf(dossierDocument(d),await loadPdfAssets());
  const bytes=zip([{name:base.value+'/dossier.pdf',data:pdf},{name:base.value+'/findings.csv',data:enc.encode(dossierCsv(d))},
   {name:base.value+'/references.ris',data:enc.encode(dossierRis(d))},{name:base.value+'/README.txt',data:enc.encode(dossierReadme(d))}]);
  saveBlob(new Blob([bytes as BlobPart],{type:'application/zip'}),base.value+'.zip');
 }catch(e){dossierError.value=e instanceof Error?e.message:'The download could not be prepared.';}
 finally{exporting.value=false;}
}
const pct=(r:Pick<RequestSummary,'progress'|'status'>)=>Math.round(progressShare(r)*100);
</script>

<template>
 <div class="page nfq-ev">
  <header class="nfq-ev-head">
   <p class="nfq-ev-kicker">{{T.kicker}}</p>
   <h1>{{T.title}}</h1>
   <p>{{T.intro}}</p>
  </header>
  <p v-if="!member" class="nfq-ev-note" role="note">{{T.signin}}</p>

  <template v-else-if="!selectedId">
   <section class="nfq-ev-form" data-testid="evidence-form">
    <div class="nfq-ev-cols">
     <label class="nfq-ev-terms">{{T.variants}}
      <textarea v-model="text" rows="10" spellcheck="false" placeholder="N1303K&#10;c.3909C>G&#10;3849+10kbC>T" data-testid="evidence-terms"></textarea>
      <small>{{fill(T.count,{n:parsed.terms.length})}}<template v-if="parsed.duplicates"> · {{fill(T.dupes,{n:parsed.duplicates})}}</template><template v-if="parsed.terms.length>MAX_VARIANTS"> · <b class="bad">{{fill(T.tooMany,{n:MAX_VARIANTS})}}</b></template></small>
     </label>
     <div class="nfq-ev-modules">
      <fieldset><legend>{{T.holds}}</legend>
       <label v-for="m in (['official','labels','response','lab'] as const)" :key="m"><input type="checkbox" :checked="chosen.has(m)" @change="toggle(m)"> {{MODULE_LABEL[lang][m]}}</label>
      </fieldset>
      <fieldset><legend>{{T.research}}</legend>
       <label v-for="m in (['papers','records','trials'] as const)" :key="m"><input type="checkbox" :checked="chosen.has(m)" @change="toggle(m)"> {{MODULE_LABEL[lang][m]}}</label>
      </fieldset>
      <label class="nfq-ev-title">{{T.title2}}<input v-model="title" maxlength="120" type="text"></label>
     </div>
    </div>
    <div class="nfq-ev-actions">
     <button type="button" class="nfq-ev-primary" :disabled="busy||!parsed.terms.length||!chosen.size||parsed.terms.length>MAX_VARIANTS" data-testid="evidence-submit" @click="submit">{{busy?T.sending:T.submit}}</button>
    </div>
    <p v-if="error" role="alert" class="nfq-ev-error">{{error}}</p>
    <div v-if="sent" role="status" class="nfq-ev-sent">
     {{fill(T.sent,{id:sent.id,r:sent.resolved,t:sent.total})}} <RouterLink :to="'/evidence-requests/'+sent.id">{{T.open}} →</RouterLink>
     <p v-if="sent.unresolved.length"><b>{{T.notFound}}:</b> {{sent.unresolved.map(u=>u.term).join(', ')}}</p>
    </div>
   </section>

   <h2>{{T.mine}}</h2>
   <p v-if="listError" role="alert" class="nfq-ev-error">{{listError}}</p>
   <p v-else-if="!list.length" class="nfq-ev-muted">{{T.none}}</p>
   <ul v-else class="nfq-ev-list" data-testid="evidence-list">
    <li v-for="r in list" :key="r.id" :data-status="r.status">
     <div><b>{{r.title??('#'+r.id)}}</b><small>{{day(r.createdAt)}} · {{fill(T.count,{n:r.resolved})}} · {{r.modules.map(m=>MODULE_LABEL[lang][m]).join(', ')}}</small></div>
     <div class="nfq-ev-state">
      <span class="nfq-ev-badge">{{statusLabel(r.status)}}</span>
      <span v-if="r.status==='queued'||r.status==='running'" class="nfq-ev-bar" :aria-label="pct(r)+'%'"><i :style="{width:pct(r)+'%'}"></i></span>
      <small v-if="r.error">{{r.error}}</small>
      <RouterLink :to="'/evidence-requests/'+r.id">{{T.open}}</RouterLink>
     </div>
    </li>
   </ul>
  </template>

  <template v-else>
   <p><RouterLink to="/evidence-requests">{{T.back}}</RouterLink></p>
   <p v-if="dossierError" role="alert" class="nfq-ev-error">{{dossierError}}</p>
   <template v-if="dossier">
    <div class="nfq-ev-dhead">
     <div>
      <h2>{{dossier.title??('#'+dossier.id)}}</h2>
      <p class="nfq-ev-muted">{{dossier.requestedBy}} · {{day(dossier.createdAt)}} · {{fill(T.count,{n:dossier.resolved})}}<template v-if="dossier.status==='ready'"> · {{fill(T.frozen,{d:day(dossier.finishedAt)})}}</template></p>
     </div>
     <div v-if="dossier.status==='ready'" class="nfq-ev-dl">
      <button type="button" class="nfq-ev-primary" @click="preview">{{T.preview}}</button>
      <button type="button" class="nfq-ev-ghost" :disabled="exporting" data-testid="evidence-zip" @click="downloadZip">{{T.zip}}</button>
      <button type="button" class="nfq-ev-ghost" @click="csv">{{T.csv}}</button>
      <button v-if="has('papers')||has('records')" type="button" class="nfq-ev-ghost" @click="ris">{{T.ris}}</button>
     </div>
    </div>

    <div v-if="dossier.status==='queued'||dossier.status==='running'" class="nfq-ev-note" role="status">
     <span class="nfq-ev-bar wide"><i :style="{width:pct(dossier)+'%'}"></i></span>
     <p>{{fill(T.progress,{d:(dossier.progress?.needed??0)-(dossier.progress?.waiting??0),t:dossier.progress?.needed??0})}} · {{T.waiting}}</p>
    </div>
    <p v-else-if="dossier.status==='failed'" role="alert" class="nfq-ev-error">{{dossier.error}}</p>

    <template v-if="dossier.status==='ready'">
     <p class="nfq-ev-muted">{{T.rule}}</p>
     <p v-if="missing.length" class="nfq-ev-note"><b>{{T.notFound}}:</b> {{missing.map(v=>v.term).join(', ')}}</p>
     <h3>{{T.summary}}</h3>
     <div class="nfq-ev-table-wrap">
      <table class="nfq-ev-table" data-testid="evidence-summary">
       <thead><tr><th>Variant</th><th v-if="has('official')">{{MODULE_LABEL[lang].official}}</th><th v-if="has('papers')">{{T.papers}}</th><th v-if="has('records')">{{T.records}}</th><th v-if="has('trials')">{{T.trials}}</th></tr></thead>
       <tbody><tr v-for="v in found" :key="v.position">
        <td><a :href="'#v'+v.position" class="mono">{{v.legacyName??v.term}}</a></td>
        <td v-if="has('official')">{{officialText(v.official)}}</td>
        <td v-if="has('papers')">{{v.papers?v.papers.items.length:'—'}}</td>
        <td v-if="has('records')">{{v.records?v.records.items.length:'—'}}</td>
        <td v-if="has('trials')">{{v.trials?`${v.trials.items.length} (${v.trials.items.filter(t=>t.open).length})`:'—'}}</td>
       </tr></tbody>
      </table>
     </div>

     <article v-for="v in found" :id="'v'+v.position" :key="v.position" class="nfq-ev-variant">
      <header><h3><RouterLink :to="'/variants/'+v.variantId" class="mono">{{v.legacyName??v.term}}</RouterLink><small v-if="v.term!==v.legacyName"> · {{T.entered}} {{v.term}}</small></h3>
       <p class="nfq-ev-muted">{{[v.proteinName,v.cdnaName].filter(Boolean).join(' · ')}}</p></header>
      <dl>
       <div v-if="has('official')"><dt>{{MODULE_LABEL[lang].official}}</dt><dd>{{officialText(v.official)}}</dd></div>
       <div v-if="has('labels')"><dt>{{MODULE_LABEL[lang].labels}}</dt><dd>{{labelsText(v)}}</dd></div>
       <div v-if="has('response')"><dt>{{MODULE_LABEL[lang].response}}</dt><dd>{{responseText(v)}}</dd></div>
       <div v-if="has('lab')"><dt>{{MODULE_LABEL[lang].lab}}</dt><dd>{{labLine(v)}}</dd></div>
      </dl>
      <template v-for="m in (['papers','records'] as const)" :key="m">
       <details v-if="has(m)" :open="m==='papers'">
        <summary><b>{{MODULE_LABEL[lang][m]}}</b> · {{v[m]?.items.length??0}}</summary>
        <p v-if="!v[m]" class="nfq-ev-muted">{{T.notResearched}}</p>
        <p v-else-if="v[m]!.error" class="nfq-ev-error">{{fill(T.unreachable,{d:day(v[m]!.checkedAt)})}}</p>
        <template v-else>
         <p class="nfq-ev-muted">{{fill(T.confirmed,{c:v[m]!.items.length,t:v[m]!.total,d:day(v[m]!.checkedAt)})}}<template v-if="v[m]!.notConfirmed"> · {{fill(T.fulltext,{n:v[m]!.notConfirmed})}}</template>
          <template v-if="v[m]!.searchUrl"> · <a :href="v[m]!.searchUrl!" target="_blank" rel="noopener noreferrer">{{T.full}}</a></template></p>
         <ol class="nfq-ev-papers">
          <li v-for="p in v[m]!.items" :key="p.id"><a :href="p.url" target="_blank" rel="noopener noreferrer">{{p.title}}</a>
           <small>{{paperCitation(p).replace(p.title.replace(/\.$/,'')+'.','').trim()}} · {{p.kind}}<template v-if="p.inTitle"> · {{T.inTitle}}</template>
            <template v-if="p.openAccessUrl&&p.openAccessUrl!==p.url"> · <a :href="p.openAccessUrl" target="_blank" rel="noopener noreferrer">{{T.free}}</a></template></small></li>
         </ol>
        </template>
       </details>
      </template>
      <details v-if="has('trials')" open>
       <summary><b>{{MODULE_LABEL[lang].trials}}</b> · {{v.trials?.items.length??0}}</summary>
       <p v-if="!v.trials" class="nfq-ev-muted">{{T.notResearched}}</p>
       <p v-else-if="v.trials.error" class="nfq-ev-error">{{fill(T.unreachable,{d:day(v.trials.checkedAt)})}}</p>
       <ul v-else class="nfq-ev-trials">
        <li v-for="t in v.trials.items" :key="t.nctId" :data-open="t.open||undefined"><a :href="t.url" target="_blank" rel="noopener noreferrer">{{t.nctId}}</a> {{t.title}}
         <small>{{t.status.replace(/_/g,' ').toLowerCase()}}<template v-if="t.phases.length"> · {{t.phases.join(', ')}}</template><template v-if="t.sponsor"> · {{t.sponsor}}</template><template v-if="t.resultsPosted"> · results posted</template></small></li>
        <li v-if="!v.trials.items.length" class="nfq-ev-muted">—</li>
       </ul>
      </details>
     </article>
    </template>
   </template>
  </template>
 </div>
</template>

<style scoped>
.nfq-ev{max-width:1180px}
.nfq-ev-kicker{font-size:.78rem;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:var(--nfq-accent);margin:0}
.nfq-ev-head p{max-width:820px}
.nfq-ev-note{padding:14px 16px;border:1px solid var(--nfq-line-strong);border-radius:12px}
.nfq-ev-muted{opacity:.72;font-size:.9rem}
.nfq-ev-error{color:var(--nfq-danger)}
.bad{color:var(--nfq-l3-maybe)}
.mono{font-family:'IBM Plex Mono',ui-monospace,monospace}
.nfq-ev-form{border:1px solid var(--nfq-line-strong);border-radius:16px;padding:18px}
.nfq-ev-cols{display:grid;grid-template-columns:minmax(260px,1.1fr) 1fr;gap:22px}
@media (max-width:820px){.nfq-ev-cols{grid-template-columns:1fr}}
.nfq-ev-terms{display:flex;flex-direction:column;gap:6px;font-weight:600}
.nfq-ev-terms textarea{font:14px/1.5 'IBM Plex Mono',ui-monospace,monospace;padding:12px 14px;border-radius:12px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink);resize:vertical}
.nfq-ev-terms small{font-weight:400;opacity:.75}
.nfq-ev-modules fieldset{border:0;padding:0;margin:0 0 14px;display:flex;flex-direction:column;gap:6px}
.nfq-ev-modules legend{font-weight:600;margin-bottom:6px}
.nfq-ev-modules label{display:flex;gap:8px;align-items:center;cursor:pointer}
.nfq-ev-title{display:flex;flex-direction:column;gap:6px;font-weight:600}
.nfq-ev-title input{font:inherit;font-weight:400;padding:8px 10px;border-radius:10px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-ev-actions{display:flex;justify-content:flex-end;margin-top:12px}
.nfq-ev-primary{background:var(--nfq-accent);color:var(--nfq-on-accent);border:0;border-radius:10px;padding:10px 18px;font-weight:600;cursor:pointer}
.nfq-ev-ghost{background:none;border:1px solid var(--nfq-line-strong);border-radius:10px;padding:9px 14px;color:inherit;cursor:pointer}
.nfq-ev-primary:disabled,.nfq-ev-ghost:disabled{opacity:.55;cursor:default}
.nfq-ev-sent{margin-top:12px;padding:12px 14px;border-radius:12px;border:1px solid var(--nfq-line-strong)}
.nfq-ev h2{font-size:1.1rem;margin:28px 0 10px}
.nfq-ev-list{list-style:none;padding:0;margin:0;border:1px solid var(--nfq-line-strong);border-radius:14px;overflow:hidden}
.nfq-ev-list li{display:flex;justify-content:space-between;gap:16px;align-items:center;padding:12px 16px;border-top:1px solid var(--nfq-line)}
.nfq-ev-list li:first-child{border-top:0}
.nfq-ev-list small{display:block;opacity:.72;font-size:.84rem}
.nfq-ev-state{display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:flex-end}
.nfq-ev-badge{font-size:.78rem;border:1px solid var(--nfq-line-strong);border-radius:999px;padding:2px 10px}
li[data-status=ready] .nfq-ev-badge{background:var(--nfq-accent);color:var(--nfq-on-accent);border-color:transparent}
.nfq-ev-bar{display:inline-block;width:120px;height:6px;border-radius:99px;background:var(--nfq-line);overflow:hidden}
.nfq-ev-bar.wide{width:100%;display:block}
.nfq-ev-bar i{display:block;height:100%;background:var(--nfq-accent);transition:width .6s ease}
.nfq-ev-dhead{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
.nfq-ev-dhead h2{margin:6px 0 4px}
.nfq-ev-dl{display:flex;gap:8px;flex-wrap:wrap}
.nfq-ev-table-wrap{overflow:auto;border:1px solid var(--nfq-line-strong);border-radius:14px}
.nfq-ev-table{border-collapse:collapse;width:100%;font-size:.9rem}
.nfq-ev-table th{text-align:left;font-weight:600;padding:10px 12px;border-bottom:1px solid var(--nfq-line-strong)}
.nfq-ev-table td{padding:9px 12px;border-top:1px solid var(--nfq-line)}
.nfq-ev-variant{margin-top:22px;padding:16px 18px;border:1px solid var(--nfq-line-strong);border-radius:16px}
.nfq-ev-variant h3{margin:0;font-size:1.05rem}
.nfq-ev-variant header p{margin:4px 0 8px}
.nfq-ev-variant dl{display:grid;gap:6px;margin:0 0 10px}
.nfq-ev-variant dl div{display:grid;grid-template-columns:200px 1fr;gap:12px}
@media (max-width:700px){.nfq-ev-variant dl div{grid-template-columns:1fr}}
.nfq-ev-variant dt{font-weight:600;opacity:.8}
.nfq-ev-variant dd{margin:0}
.nfq-ev-variant details{border-top:1px solid var(--nfq-line);padding:10px 0 4px}
.nfq-ev-variant summary{cursor:pointer}
.nfq-ev-papers{margin:8px 0 0;padding-left:22px;display:grid;gap:8px}
.nfq-ev-papers small,.nfq-ev-trials small{display:block;opacity:.72;font-size:.84rem}
.nfq-ev-trials{list-style:none;padding:0;margin:8px 0 0;display:grid;gap:8px}
.nfq-ev-trials li[data-open] a{font-weight:700}
</style>

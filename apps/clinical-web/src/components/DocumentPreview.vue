<script setup lang="ts">
import {track} from '../services/usage';
// Full-screen document preview. The page mirrors the PDF layout; Download PDF is the
// primary action and the original data file stays available for analysis tools.
import {computed,nextTick,ref,watch} from 'vue';
import {closePreview,downloadDataFile,previewDocument} from '../documents/preview';
import type {ExportDocument,Inline} from '../documents/model';
import {configuredReproducibility,fetchDataVersions,issueDocument,versionsLine,verifyUrl,type DataVersions} from '../services/dataVersions';
import {authController} from '../services/authSession';
import {researcherRole} from '../services/researchRole';

import lockupSrc from '../assets/brand/neumuacfq-lockup.png';
const dialog=ref<HTMLDialogElement|null>(null);
const busy=ref(false);
const status=ref('');
const stale=ref(false);
const doc=computed(()=>previewDocument.value);
const landscape=computed(()=>!!doc.value&&(doc.value.orientation==='landscape'||(doc.value.orientation!=='portrait'&&doc.value.blocks.some(b=>b.type==='table'&&b.columns.length>=7))));
const generated=computed(()=>doc.value?new Date(doc.value.generatedAt).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}):'');
const repro=configuredReproducibility();
const versions=ref<DataVersions|null>(null);
const issuedCode=ref<string|null>(null);
// Issued documents carry their own stamp (verify page); others get the versions in force now.
const stampText=computed(()=>doc.value?.stamp?.versions??(versions.value?versionsLine(versions.value):''));
const canIssue=computed(()=>Boolean(repro&&authController&&researcherRole.phase==='verified'&&researcherRole.role));
const rowCount=computed(()=>doc.value?.blocks.reduce((n,b)=>n+(b.type==='table'?b.rows.length:0),0)??0);

let versionCtl:AbortController|null=null;
watch(doc,async d=>{
 status.value='';stale.value=false;busy.value=false;issuedCode.value=d?.stamp?.code??null;
 versionCtl?.abort();
 if(d&&!d.stamp&&repro){const c=new AbortController();versionCtl=c;fetchDataVersions(repro,c.signal).then(v=>{if(!c.signal.aborted)versions.value=v;}).catch(()=>{});}
 await nextTick();
 const el=dialog.value;if(!el)return;
 if(d&&!el.open){if(typeof el.showModal==='function')el.showModal();else el.setAttribute('open','');document.documentElement.classList.add('nfq-doc-open');}
 if(!d&&el.open){el.close();}
 if(!d)document.documentElement.classList.remove('nfq-doc-open');
});
function onClose(){if(previewDocument.value)closePreview();document.documentElement.classList.remove('nfq-doc-open');}
async function pdf(){
 const d=doc.value;if(!d||busy.value)return;
 busy.value=true;status.value='Preparing the PDF…';
 try{
  // The PDF engine loads on demand. If it cannot (a page opened before a newer version was
  // published asks for a file of the old build), say so and offer a reload instead of a generic failure.
  let engine:typeof import('../documents/pdf');
  try{engine=await import('../documents/pdf');}
  catch{stale.value=true;status.value='A newer version of NeumuacFQ is live. Reload the page, then download again.';return;}
  const {downloadPdf}=engine;
  let out:ExportDocument=d;
  if(!d.stamp){
   // A research account gets a verification code: the content is kept so the PDF can be checked later.
   const issued=canIssue.value&&repro&&authController?await issueDocument(repro,authController,d).catch(()=>null):null;
   const v=issued?.dataVersions??versions.value;
   if(issued){issuedCode.value=issued.code;out={...d,stamp:{versions:v?versionsLine(v):'',code:issued.code,verifyUrl:verifyUrl(issued.code)}};}
   else if(v)out={...d,stamp:{versions:versionsLine(v)}};
  }
  const name=await downloadPdf(out);track('export_pdf',{props:{kind:d.kind}});
  status.value='Saved '+name+(out.stamp?.code?' · verification code '+out.stamp.code:'')+'.';
 }
 catch{status.value='The PDF could not be prepared. The data file is still available.';}
 finally{busy.value=false;}
}
function reload(){location.reload();}
function data(){const f=doc.value?.dataFile;if(f){downloadDataFile(f);track('export_data',{props:{kind:doc.value!.kind,format:f.label}});status.value='Saved '+f.filename+'.';}}
const isLink=(s:Inline[number])=>!!s.href&&/^https:\/\//.test(s.href);
</script>

<template>
 <dialog ref="dialog" class="nfq-doc" aria-labelledby="nfq-doc-title" data-testid="doc-preview" @close="onClose" @cancel.prevent="closePreview">
  <template v-if="doc">
   <header class="nfq-doc-bar">
    <div class="nfq-doc-bar-title">
     <span class="nfq-doc-kind">{{doc.kind}}</span>
     <strong id="nfq-doc-title">{{doc.title}}</strong>
    </div>
    <div class="nfq-doc-actions">
     <span class="nfq-doc-status" role="status" aria-live="polite">{{status}}</span>
     <button v-if="doc.dataFile" type="button" class="nfq-doc-secondary" data-testid="doc-preview-data" @click="data">
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M8 2v8m-3.5-3.5L8 10l3.5-3.5M3 13h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
      {{doc.dataFile.label}} file
     </button>
     <button v-if="stale" type="button" class="nfq-doc-primary" data-testid="doc-preview-reload" @click="reload">Reload page</button>
     <button v-else type="button" class="nfq-doc-primary" :disabled="busy" data-testid="doc-preview-pdf" @click="pdf">
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M4 1.5h5.5L13 5v9.5H4z M9.5 1.5V5H13 M6 9h5M6 11.5h3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
      {{busy?'Preparing…':'Download PDF'}}
     </button>
     <button type="button" class="nfq-doc-close" aria-label="Close preview" data-testid="doc-preview-close" @click="closePreview">
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
     </button>
    </div>
   </header>
   <div class="nfq-doc-canvas">
    <article class="nfq-doc-page" :class="{landscape}">
     <div class="nfq-doc-head">
      <div class="nfq-doc-brand"><img :src="lockupSrc" alt="neumuacFQ" width="1234" height="156"/></div>
      <div class="nfq-doc-headright"><span>{{doc.kind}}</span><small>Generated {{generated}}</small></div>
     </div>
     <h1>{{doc.title}}</h1>
     <p v-if="doc.subtitle" class="nfq-doc-sub">{{doc.subtitle}}</p>
     <dl v-if="doc.meta.length" class="nfq-doc-meta">
      <div v-for="(m,i) in doc.meta" :key="i"><dt>{{m.label}}</dt><dd><template v-for="(s,k) in m.value" :key="k"><a v-if="isLink(s)" :href="s.href" target="_blank" rel="noopener noreferrer">{{s.text}}</a><strong v-else-if="s.strong">{{s.text}}</strong><template v-else>{{s.text}}</template></template></dd></div>
     </dl>
     <template v-for="(b,i) in doc.blocks" :key="i">
      <h2 v-if="b.type==='heading'&&b.level!==3">{{b.text}}</h2>
      <h3 v-else-if="b.type==='heading'">{{b.text}}</h3>
      <p v-else-if="b.type==='paragraph'" :class="{muted:b.tone==='muted'}"><template v-for="(s,k) in b.text" :key="k"><a v-if="isLink(s)" :href="s.href" target="_blank" rel="noopener noreferrer">{{s.text}}</a><strong v-else-if="s.strong">{{s.text}}</strong><template v-else>{{s.text}}</template></template></p>
      <dl v-else-if="b.type==='meta'" class="nfq-doc-meta">
       <div v-for="(m,j) in b.items" :key="j"><dt>{{m.label}}</dt><dd><template v-for="(s,k) in m.value" :key="k"><a v-if="isLink(s)" :href="s.href" target="_blank" rel="noopener noreferrer">{{s.text}}</a><template v-else>{{s.text}}</template></template></dd></div>
      </dl>
      <component :is="b.ordered?'ol':'ul'" v-else-if="b.type==='list'">
       <li v-for="(it,j) in b.items" :key="j"><template v-for="(s,k) in it" :key="k"><a v-if="isLink(s)" :href="s.href" target="_blank" rel="noopener noreferrer">{{s.text}}</a><strong v-else-if="s.strong">{{s.text}}</strong><template v-else>{{s.text}}</template></template></li>
      </component>
      <p v-else-if="b.type==='note'" class="nfq-doc-note" :data-tone="b.tone"><template v-for="(s,k) in b.text" :key="k"><a v-if="isLink(s)" :href="s.href" target="_blank" rel="noopener noreferrer">{{s.text}}</a><template v-else>{{s.text}}</template></template></p>
      <div v-else-if="b.type==='table'" class="nfq-doc-table" tabindex="0" :aria-label="b.caption??'Table'">
       <p v-if="b.caption" class="nfq-doc-caption">{{b.caption}}</p>
       <table>
        <thead><tr><th v-for="(c,j) in b.columns" :key="j" scope="col" :class="{num:c.align==='right'}">{{c.label}}</th></tr></thead>
        <tbody><tr v-for="(r,j) in b.rows" :key="j"><td v-for="(c,k) in r" :key="k" :class="{num:b.columns[k]?.align==='right'}"><template v-for="(s,n) in c" :key="n"><a v-if="isLink(s)" :href="s.href" target="_blank" rel="noopener noreferrer">{{s.text}}</a><template v-else>{{s.text}}</template></template></td></tr></tbody>
       </table>
      </div>
     </template>
     <footer class="nfq-doc-foot"><span>{{doc.footnote}}</span><span v-if="rowCount">{{rowCount.toLocaleString('en-GB')}} rows</span></footer>
     <p v-if="stampText" class="nfq-doc-stamp" data-testid="doc-preview-stamp"><template v-if="issuedCode">Verification code <strong>{{issuedCode}}</strong> · </template>Data: {{stampText}}<template v-if="!issuedCode&&canIssue"> · A verification code is issued when you save the PDF.</template></p>
    </article>
   </div>
  </template>
 </dialog>
</template>

<style scoped>
.nfq-doc{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:var(--nfq-canvas);color:var(--nfq-ink);display:flex;flex-direction:column}
.nfq-doc:not([open]){display:none}
.nfq-doc::backdrop{background:var(--nfq-print-scrim)}
.nfq-doc-bar{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:12px 20px;flex-wrap:wrap;padding:10px clamp(14px,3vw,28px);background:var(--nfq-paper);border-bottom:1px solid var(--nfq-line)}
.nfq-doc-bar-title{display:flex;flex-direction:column;min-width:0}
.nfq-doc-kind{font-size:10.5px;font-weight:650;letter-spacing:.08em;text-transform:uppercase;color:var(--nfq-ink-3)}
.nfq-doc-bar-title strong{font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nfq-doc-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.nfq-doc-status{font-size:12.5px;color:var(--nfq-ink-3)}
.nfq-doc-actions button{display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:6px 14px;border-radius:8px;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.nfq-doc-primary{border:1px solid var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent)}
.nfq-doc-primary:disabled{opacity:.7;cursor:progress}
.nfq-doc-secondary{border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink-2)}
.nfq-doc-secondary:hover{border-color:var(--nfq-brand);color:var(--nfq-accent-text)}
.nfq-doc-close{width:40px;justify-content:center;padding:0!important;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink-2)}
.nfq-doc-actions button:focus-visible{outline:2px solid var(--nfq-brand);outline-offset:2px}
.nfq-doc-canvas{flex:1;overflow:auto;padding:clamp(12px,3vw,36px) clamp(8px,3vw,36px) 60px}
/* The page is always paper-white, in both themes, because it previews print. */
.nfq-doc-page{--ink:var(--nfq-print-ink);--ink2:var(--nfq-print-ink-2);--ink3:var(--nfq-print-ink-3);--line:var(--nfq-print-line);--brand:var(--nfq-print-brand);--link:var(--nfq-print-link);
 max-width:794px;margin:0 auto;background:var(--nfq-print-paper);color:var(--ink);border-radius:4px;box-shadow:0 12px 36px var(--nfq-print-shadow);padding:clamp(20px,5vw,56px) clamp(18px,5vw,60px) 34px;font-size:13px;line-height:1.5}
.nfq-doc-page.landscape{max-width:1123px}
.nfq-doc-head{display:flex;justify-content:space-between;gap:12px;padding-bottom:10px;border-bottom:2px solid var(--brand);margin-bottom:26px}
.nfq-doc-brand{display:flex;align-items:center}.nfq-doc-brand img{display:block;width:auto;height:24px;max-width:100%}
.nfq-doc-brand span,.nfq-doc-headright{display:flex;flex-direction:column}
.nfq-doc-brand strong{font-size:14px}
.nfq-doc-brand small,.nfq-doc-headright small{font-size:10.5px;color:var(--ink3)}
.nfq-doc-headright{align-items:flex-end;text-align:right}
.nfq-doc-headright span{font-size:10px;font-weight:650;letter-spacing:.07em;text-transform:uppercase;color:var(--brand)}
.nfq-doc-page h1{font-size:clamp(21px,3vw,27px);line-height:1.2;margin:0 0 4px;letter-spacing:-.01em}
.nfq-doc-sub{color:var(--ink2);font-size:14px;margin:0 0 6px}
.nfq-doc-meta{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px 18px;margin:14px 0 18px;padding:12px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.nfq-doc-meta dt{font-size:9.5px;font-weight:650;letter-spacing:.07em;text-transform:uppercase;color:var(--ink3)}
.nfq-doc-meta dd{margin:2px 0 0;font-size:12.5px;overflow-wrap:anywhere}
.nfq-doc-page h2{font-size:17px;margin:24px 0 8px;padding-bottom:5px;border-bottom:1px solid var(--line)}
.nfq-doc-page h3{font-size:14px;margin:16px 0 6px}
.nfq-doc-page p{margin:0 0 9px}
.nfq-doc-page p.muted{color:var(--ink3)}
.nfq-doc-page ul,.nfq-doc-page ol{margin:0 0 12px;padding-left:20px}
.nfq-doc-page ul li::marker{color:var(--brand)}
.nfq-doc-page li{margin:3px 0}
.nfq-doc-page a{color:var(--link);overflow-wrap:anywhere}
.nfq-doc-note{background:var(--nfq-print-note);border-left:3px solid var(--brand);padding:9px 12px;color:var(--ink2);font-size:12.5px}
.nfq-doc-note[data-tone="caution"]{background:var(--nfq-print-caution-soft);border-left-color:var(--nfq-print-caution)}
.nfq-doc-table{overflow-x:auto;margin:6px 0 18px}
.nfq-doc-table:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.nfq-doc-caption{font-weight:650;font-size:12.5px}
.nfq-doc-table table{border-collapse:collapse;width:100%;font-size:11.5px}
.nfq-doc-table th{text-align:left;font-size:9.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink3);font-weight:650;padding:6px 8px;border-bottom:1.5px solid var(--ink);vertical-align:bottom;position:sticky;top:0;background:var(--nfq-print-paper)}
.nfq-doc-table td{padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:break-word;max-width:300px}
.nfq-doc-table th{max-width:300px}
.nfq-doc-table tbody tr:nth-child(even){background:var(--nfq-print-zebra)}
.nfq-doc-table .num{text-align:right;font-variant-numeric:tabular-nums}
.nfq-doc-foot{display:flex;justify-content:space-between;gap:12px;margin-top:28px;padding-top:9px;border-top:1px solid var(--line);font-size:10.5px;color:var(--ink3)}
@media (max-width:640px){
 .nfq-doc-bar{padding:8px 12px}
 .nfq-doc-actions{width:100%}
 .nfq-doc-actions .nfq-doc-status{order:3;width:100%}
 .nfq-doc-primary{flex:1;justify-content:center}
 .nfq-doc-head{flex-direction:column}
 .nfq-doc-headright{align-items:flex-start;text-align:left}
 .nfq-doc-table table{width:max-content;min-width:100%}
 .nfq-doc-table td,.nfq-doc-table th{max-width:240px}
}
.nfq-doc-stamp{margin:6px 0 0;font-size:11.5px;color:var(--nfq-ink-3);line-height:1.45}
.nfq-doc-stamp strong{color:var(--nfq-ink);letter-spacing:.04em}
</style>

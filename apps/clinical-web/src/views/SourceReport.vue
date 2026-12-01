<script setup lang="ts">
import {track} from '../services/usage';
// Source divergence report: printable (Save as PDF) review document produced by the background bot.
import {computed,onMounted,ref} from 'vue';
import {RouterLink,useRoute} from 'vue-router';
import {authController} from '../services/authSession';
import {configuredSourceReportClient,sourceReportDocument,REPORT_SECTIONS,SECTION_NOTE,SECTION_TITLE,SourceReportError,type ReportItem,type ReportPaper,type SourceReport} from '../services/sourceReports';
import {shortDate,stars} from '../domain/sourceVerdict';
import {DESIGN_LABEL,designFromPublicationTypes} from '../domain/evidenceGrade';

const route=useRoute();
const client=configuredSourceReportClient(authController);
const report=ref<SourceReport|null>(null);
const state=ref<'loading'|'ready'|'error'>('loading');
const message=ref('');

onMounted(async()=>{
 const id=Number(route.params.id);
 if(!client){state.value='error';message.value='Sign in with a research account to read source reports.';return;}
 try{report.value=await client.get(id);state.value='ready';track('report_open',{route:'/reports/source-divergence/:id',props:{report:id}});}
 catch(e){state.value='error';message.value=e instanceof SourceReportError?e.message:'The report could not be loaded.';}
});
const sections=computed(()=>report.value?REPORT_SECTIONS.map(k=>({key:k,title:SECTION_TITLE[k],note:SECTION_NOTE[k],items:report.value!.items[k]})):[]);
const generated=computed(()=>report.value?new Date(report.value.generatedAt).toLocaleString('en-GB',{dateStyle:'long',timeStyle:'short'}):'');
const value=(v:string|null|undefined,listed=true)=>!listed?'Not listed':!v||v==='No interpretation available'?'Not interpreted':v;
function literature(i:ReportItem){return report.value?.literature[String(i.variantId)]??null;}
function design(p:ReportPaper){const d=designFromPublicationTypes(p.pubTypes);return d?DESIGN_LABEL[d]:null;}
const CHANGE:Record<string,string>={reclassified:'reclassified',removed:'removed',review_changed:'review status changed',added:'added'};
const pdfBusy=ref(false);const pdfStatus=ref('');
async function downloadReportPdf(){
 if(!report.value||pdfBusy.value)return;pdfBusy.value=true;pdfStatus.value='Preparing the PDF…';
 try{const {downloadPdf}=await import('../documents/pdf');pdfStatus.value='Saved '+await downloadPdf(sourceReportDocument(report.value))+'.';track('report_pdf',{props:{report:report.value.id}});}
 catch{pdfStatus.value='The PDF could not be prepared.';}
 finally{pdfBusy.value=false;}
}
</script>

<template>
 <div class="nfq-sr-page">
  <p v-if="state==='loading'" role="status" class="nfq-loading">Loading report…</p>
  <p v-else-if="state==='error'" role="alert">{{message}}</p>
  <article v-else-if="report" class="nfq-mdt-report nfq-sr" data-testid="source-report">
   <header class="nfq-sr-head">
    <div>
     <p class="nfq-sr-kicker">NeumuacFQ · Source divergence report #{{report.id}}</p>
     <h1>Catalogue compared with official sources</h1>
     <p class="nfq-sr-meta">Generated {{generated}} ({{report.trigger==='scheduled'?'background run':'requested run'}}) ·
      CFTR2 release {{shortDate(report.cftr2Release)}} · ClinVar snapshot {{shortDate(report.clinvarSnapshot)}}
      <template v-if="report.literatureAt"> · literature searched {{shortDate(report.literatureAt.slice(0,10))}}</template></p>
    </div>
    <div class="nfq-sr-actions" data-print="hide">
     <RouterLink to="/helios">Back to Helios</RouterLink>
     <button type="button" data-testid="source-report-pdf" :disabled="pdfBusy" @click="downloadReportPdf">{{pdfBusy?'Preparing…':'Download PDF'}}</button>
     <span v-if="pdfStatus" role="status" class="nfq-sr-status">{{pdfStatus}}</span>
    </div>
   </header>

   <section class="nfq-sr-summary" aria-label="Summary">
    <p>{{report.variants.toLocaleString('en-GB')}} catalogue variants compared. The catalogue was not changed; every item below needs a reviewer's decision.</p>
    <table>
     <tbody>
      <tr v-for="s in sections" :key="s.key"><th scope="row"><a :href="'#sr-'+s.key">{{s.title}}</a></th><td>{{s.items.length}}</td></tr>
     </tbody>
    </table>
   </section>

   <section v-for="s in sections" :id="'sr-'+s.key" :key="s.key" class="nfq-sr-section" :data-testid="'source-report-'+s.key">
    <h2>{{s.title}} <span>({{s.items.length}})</span></h2>
    <p class="nfq-sr-note">{{s.note}}</p>
    <p v-if="!s.items.length" class="nfq-sr-note">None in this report.</p>
    <article v-for="i in s.items" :key="s.key+i.variantId" class="nfq-sr-item">
     <h3><RouterLink :to="'/variants/'+i.variantId">{{i.legacyName}}</RouterLink>
      <small>{{[i.proteinName,i.cdnaName].filter(Boolean).join(' · ')}}<template v-if="i.addedAt"> · in catalogue since {{shortDate(i.addedAt)}}</template></small></h3>
     <table class="nfq-sr-witness">
      <thead><tr><th>Your catalogue</th><th>CFTR2</th><th>ClinVar</th></tr></thead>
      <tbody><tr>
       <td>{{value(i.sources.catalogue.value)}}</td>
       <td>{{value(i.sources.cftr2.value,i.sources.cftr2.listed)}}<small v-if="i.sources.cftr2.release"> · {{shortDate(i.sources.cftr2.release)}}</small></td>
       <td>{{i.sources.clinvar.listed?(i.sources.clinvar.value??'No classification'):'No record'}}<small v-if="i.sources.clinvar.stars!==null"> · {{stars(i.sources.clinvar.stars)}}</small></td>
      </tr></tbody>
     </table>
     <ul v-if="i.pendingChanges.length||i.sources.changes.length" class="nfq-sr-changes">
      <li v-for="(c,n) in (i.pendingChanges.length?i.pendingChanges:i.sources.changes)" :key="n">{{shortDate(c.toSnapshot)}}: {{c.source==='cftr2'?'CFTR2':'ClinVar'}} {{CHANGE[c.kind]??c.kind}}<template v-if="c.kind!=='added'&&c.kind!=='removed'"> {{c.from??'—'}} → {{c.to??'—'}}</template><template v-else-if="c.kind==='removed'"> (was {{c.from??'—'}})</template><template v-else> as {{c.to??'—'}}</template></li>
     </ul>
     <p class="nfq-sr-links">
      <a v-if="i.links.clinvar" :href="i.links.clinvar" target="_blank" rel="noopener noreferrer">ClinVar {{i.sources.clinvar.accession}}</a>
      <a v-if="i.links.cftr2&&i.sources.cftr2.listed" :href="i.links.cftr2" target="_blank" rel="noopener noreferrer">CFTR2 record</a>
     </p>
     <div v-if="i.catalogPapers.length" class="nfq-sr-papers">
      <p class="nfq-sr-label">Catalogue references naming the variant</p>
      <ol><li v-for="p in i.catalogPapers" :key="p.pmid"><a :href="p.url" target="_blank" rel="noopener noreferrer">{{p.title}}</a> <small>{{p.journal}}<template v-if="p.year"> ({{p.year}})</template> · PMID {{p.pmid}}<template v-if="p.review"> · {{p.review==='accepted'?'accepted':'awaiting review'}}</template></small></li></ol>
     </div>
     <div v-if="literature(i)" class="nfq-sr-papers">
      <p class="nfq-sr-label">PubMed papers naming the variant: {{literature(i)!.total}}<a v-if="literature(i)!.total&&literature(i)!.searchUrl" :href="literature(i)!.searchUrl!" target="_blank" rel="noopener noreferrer" data-print="hide"> · see all</a></p>
      <ol v-if="literature(i)!.papers.length"><li v-for="p in literature(i)!.papers" :key="p.pmid"><a :href="p.url" target="_blank" rel="noopener noreferrer">{{p.title}}</a> <small><template v-if="design(p)">{{design(p)}} · </template>{{p.journal}}<template v-if="p.year"> ({{p.year}})</template> · PMID {{p.pmid}}</small></li></ol>
      <p v-else class="nfq-sr-note">No PubMed title or abstract names this variant.</p>
     </div>
    </article>
   </section>

   <footer class="nfq-sr-foot">
    Generated automatically by NeumuacFQ from the CFTR2 variant list (cftr2.org; clinical, research and educational use) and NCBI ClinVar and PubMed.
    PubMed results are papers whose title or abstract names the variant; they are not appraised. Nothing in the catalogue was changed. Research information, not clinically validated.
   </footer>
  </article>
 </div>
</template>

<style scoped>
.nfq-sr-page{max-width:980px;margin:0 auto;padding:24px 20px 60px;color:var(--nfq-ink)}
.nfq-sr{background:var(--nfq-paper);border:1px solid var(--nfq-line);border-radius:12px;padding:28px 32px}
.nfq-sr-head{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;border-bottom:2px solid var(--nfq-ink);padding-bottom:14px}
.nfq-sr-kicker{margin:0;font-size:11px;font-weight:650;letter-spacing:.08em;text-transform:uppercase;color:var(--nfq-ink-3)}
.nfq-sr h1{margin:4px 0 6px;font-size:24px}
.nfq-sr-meta{margin:0;font-size:12.5px;color:var(--nfq-ink-3)}
.nfq-sr-actions{display:flex;flex-direction:column;align-items:flex-end;gap:8px;flex:none}
.nfq-sr-actions a{font-size:13px;color:var(--nfq-accent-text)}
.nfq-sr-actions button{font:inherit;font-size:13px;min-height:40px;padding:6px 14px;border-radius:8px;border:1px solid var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent);cursor:pointer}
.nfq-sr-status{font-size:12px;color:var(--nfq-ink-3)}
.nfq-sr-summary{margin:18px 0 8px;font-size:14px}
.nfq-sr-summary table{border-collapse:collapse;margin-top:8px;min-width:420px}
.nfq-sr-summary th,.nfq-sr-summary td{text-align:left;padding:5px 12px 5px 0;border-bottom:1px solid var(--nfq-line);font-weight:500}
.nfq-sr-summary td{text-align:right;font-variant-numeric:tabular-nums;font-weight:650}
.nfq-sr-summary a{color:var(--nfq-ink)}
.nfq-sr-section{margin-top:28px}
.nfq-sr-section h2{font-size:18px;margin:0 0 4px;padding-top:10px;border-top:1px solid var(--nfq-line-strong)}
.nfq-sr-section h2 span{color:var(--nfq-ink-3);font-weight:500}
.nfq-sr-note{margin:2px 0 10px;font-size:12.5px;color:var(--nfq-ink-3)}
.nfq-sr-item{padding:12px 0;border-bottom:1px solid var(--nfq-line);break-inside:avoid}
.nfq-sr-item h3{margin:0 0 6px;font-size:15px;display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline}
.nfq-sr-item h3 a{color:var(--nfq-accent-text)}
.nfq-sr-item h3 small{font-weight:400;font-size:12px;color:var(--nfq-ink-3)}
.nfq-sr-witness{width:100%;border-collapse:collapse;font-size:13px;table-layout:fixed}
.nfq-sr-witness th{text-align:left;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--nfq-ink-3);font-weight:650;padding:2px 8px 2px 0}
.nfq-sr-witness td{padding:2px 8px 2px 0;vertical-align:top}
.nfq-sr-witness small{color:var(--nfq-ink-3)}
.nfq-sr-changes{margin:6px 0 0;padding-left:18px;font-size:12.5px;color:var(--nfq-ink-2)}
.nfq-sr-links{display:flex;gap:14px;margin:6px 0 0;font-size:12.5px}
.nfq-sr-links a,.nfq-sr-papers a{color:var(--nfq-accent-text)}
.nfq-sr-papers{margin-top:8px;font-size:12.5px}
.nfq-sr-label{margin:0 0 3px;font-weight:650;color:var(--nfq-ink-2)}
.nfq-sr-papers ol{margin:0;padding-left:18px}
.nfq-sr-papers li{margin:2px 0}
.nfq-sr-papers small{color:var(--nfq-ink-3)}
.nfq-sr-foot{margin-top:26px;padding-top:10px;border-top:1px solid var(--nfq-line);font-size:11.5px;color:var(--nfq-ink-3)}
@media print{
 .nfq-sr-page{max-width:none;padding:0}
 .nfq-sr{border:0;padding:0}
 .nfq-sr a{color:black;text-decoration:none}
 .nfq-sr-section{break-before:auto}
 .nfq-sr-item{break-inside:avoid}
 [data-print="hide"]{display:none!important}
}
</style>

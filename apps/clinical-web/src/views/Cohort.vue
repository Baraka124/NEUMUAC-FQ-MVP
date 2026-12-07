<script setup lang="ts">
// Clinic view: a unit's genotype list answered for every medicine in the EU, the US and Switzerland.
// The list stays in this page; only code-style references are sent, never names.
import {computed,ref} from 'vue';
import {RouterLink} from 'vue-router';
import {locale} from '../i18n';
import {authController} from '../services/authSession';
import {researcherRole} from '../services/researchRole';
import {COHORT_MAX,cohortCsv,configuredCohortClient,parseCohort,ROLES,summarize,type CellStatus,type CohortResult,type Role} from '../services/cohort';
import {REGIMEN_SHORT,REGIMEN_BRANDS,type RegimenId} from '../services/genotypeAnswer';
import {saveBlob} from '../documents/save';

const client=configuredCohortClient(authController);
const member=computed(()=>!!client&&authController?.state.phase==='signed-in'&&researcherRole.phase==='verified'&&researcherRole.role!==null);
const es=computed(()=>locale.value==='es');
const T=computed(()=>es.value?{
 kicker:'Clínica',title:'Vista de unidad',intro:'Pegue la lista de genotipos de su unidad: una pareja por línea, en dos columnas copiadas de una hoja de cálculo, o como «F508del / G542X». Una primera columna opcional puede llevar un código (solo letras, cifras, - y _). No escriba nombres de pacientes. La lista no se guarda.',
 sample:'Cargar ejemplo',analyse:'Analizar',analysing:'Analizando… {d} de {t}',signin:'Inicie sesión con una cuenta de investigación para usar la vista de unidad.',
 tooMany:'Hasta {n} parejas por análisis.',unreadable:'Línea {l}: no se entiende (use dos columnas o «A / B»).',refDropped:'Línea {l}: el código no se envía (solo letras, cifras, - y _).',
 summary:'Resumen por medicamento y autoridad',medicine:'Medicamento',within:'dentro',outside:'fuera',check:'revisar',undetermined:'sin decidir',
 none:'Sin ningún modulador dentro de ficha',unresolved:'Nombres no encontrados o ambiguos',all:'Todas las parejas',open:'Abrir',csv:'Descargar CSV',
 rule:'Regla {r} · {a} de {t} parejas respondidas',failed:'No se pudo completar el análisis.',notFound:'no encontrada'}
:{kicker:'Clinical',title:'Clinic view',intro:'Paste your unit\'s genotype list: one pair per line, as two columns copied from a spreadsheet, or as "F508del / G542X". An optional first column can hold a code (letters, digits, - and _ only). Do not write patient names. The list is not stored.',
 sample:'Load example',analyse:'Analyse',analysing:'Analysing… {d} of {t}',signin:'Sign in with a research account to use the clinic view.',
 tooMany:'Up to {n} pairs per analysis.',unreadable:'Line {l}: not understood (use two columns or "A / B").',refDropped:'Line {l}: the code is not sent (letters, digits, - and _ only).',
 summary:'Summary by medicine and authority',medicine:'Medicine',within:'within',outside:'outside',check:'check',undetermined:'undetermined',
 none:'No modulator within the label',unresolved:'Names not found or ambiguous',all:'All pairs',open:'Open',csv:'Download CSV',
 rule:'Rule {r} · {a} of {t} pairs answered',failed:'The analysis could not be completed.',notFound:'not found'});
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??''));
const ROLE_LABEL=computed<Record<Role,string>>(()=>es.value?{eu:'UE',us:'EE.UU.',ch:'Suiza'}:{eu:'EU',us:'US',ch:'Switzerland'});
const MARK:Record<CellStatus,string>={eligible:'✓',not_eligible:'✗',check:'?',undetermined:'?'};
const IDS=Object.keys(REGIMEN_SHORT) as RegimenId[];

const text=ref('');
const parsed=computed(()=>parseCohort(text.value));
const busy=ref(false);const progress=ref<[number,number]>([0,0]);const error=ref('');
const result=ref<CohortResult|null>(null);
const s=computed(()=>result.value?summarize(result.value.rows):null);
const onlyRole=ref<Role>('eu');
function sample(){text.value='Código\tAlelo 1\tAlelo 2\nU-01\tF508del\tF508del\nU-02\tF508del\tG542X\nU-03\tN1303K\tG542X\nU-04\tI1005R\tG542X\nU-05\tc.1584+18672A>G\tF508del\nU-06\t1717-1G->A\tG542X\nU-07\tG551D\tR117H\nU-08\tW1282X\tW1282X';}
async function analyse(){
 if(!client||!parsed.value.rows.length)return;
 if(parsed.value.rows.length>COHORT_MAX){error.value=fill(T.value.tooMany,{n:COHORT_MAX});return;}
 busy.value=true;error.value='';result.value=null;progress.value=[0,parsed.value.rows.length];
 try{result.value=await client.analyse(parsed.value.rows,(d,t)=>{progress.value=[d,t];});}
 catch(e){error.value=e instanceof Error&&!es.value?e.message:T.value.failed;}
 finally{busy.value=false;}
}
function csv(){if(result.value)saveBlob(new Blob([cohortCsv(result.value.rows,result.value.rule,es.value?'es':'en')],{type:'text/csv;charset=utf-8'}),'neumuacFQ-clinic-view.csv');}
const pairLink=(a:number|null,b:number|null)=>a&&b?{path:'/genotype',query:{a:String(a),b:String(b)}}:null;
</script>

<template>
 <div class="page nfq-cohort" data-testid="cohort-page">
  <header class="nfq-co-head">
   <p class="nfq-co-kicker">{{T.kicker}}</p>
   <h1>{{T.title}}</h1>
   <p>{{T.intro}}</p>
  </header>
  <p v-if="!member" class="nfq-co-note" role="note">{{T.signin}}</p>
  <template v-else>
   <section class="nfq-co-input">
    <textarea v-model="text" rows="9" spellcheck="false" :aria-label="T.title" data-testid="cohort-input" placeholder="F508del / G542X&#10;N1303K / G542X"></textarea>
    <div class="nfq-co-actions">
     <button type="button" class="nfq-co-ghost" @click="sample">{{T.sample}}</button>
     <button type="button" class="nfq-co-primary" :disabled="busy||!parsed.rows.length" data-testid="cohort-analyse" @click="analyse">{{busy?fill(T.analysing,{d:progress[0],t:progress[1]}):T.analyse+(parsed.rows.length?' · '+parsed.rows.length:'')}}</button>
    </div>
    <ul v-if="parsed.issues.length" class="nfq-co-issues">
     <li v-for="i in parsed.issues" :key="i.line">{{fill(i.kind==='unreadable'?T.unreadable:T.refDropped,{l:i.line})}}</li>
    </ul>
    <p v-if="error" role="alert" class="nfq-co-error">{{error}}</p>
   </section>

   <template v-if="result&&s">
    <p class="nfq-co-meta">{{fill(T.rule,{r:result.rule??'—',a:s.answered,t:s.total})}} <button type="button" class="nfq-co-ghost" data-testid="cohort-csv" @click="csv">{{T.csv}}</button></p>
    <h2>{{T.summary}}</h2>
    <div class="nfq-co-matrix" role="table" data-testid="cohort-summary">
     <div role="row" class="h"><span role="columnheader">{{T.medicine}}</span><span v-for="r in ROLES" :key="r" role="columnheader">{{ROLE_LABEL[r]}}</span></div>
     <div v-for="id in IDS" :key="id" role="row">
      <span role="cell"><b>{{REGIMEN_SHORT[id]}}</b><small>{{REGIMEN_BRANDS[id]}}</small></span>
      <span v-for="r in ROLES" :key="r" role="cell" class="c">
       <b class="n" :data-zero="!s.counts[id][r].eligible||undefined">{{s.counts[id][r].eligible}}</b> <span>{{T.within}}</span>
       <small>{{s.counts[id][r].not_eligible}} {{T.outside}}<template v-if="s.counts[id][r].check+s.counts[id][r].undetermined"> · {{s.counts[id][r].check+s.counts[id][r].undetermined}} {{T.check}}</template></small>
      </span>
     </div>
    </div>

    <h2>{{T.none}} <span class="nfq-co-tabs"><button v-for="r in ROLES" :key="r" type="button" :aria-pressed="onlyRole===r" @click="onlyRole=r">{{ROLE_LABEL[r]}} · {{s.noneWithin[r].length}}</button></span></h2>
    <ul class="nfq-co-list" data-testid="cohort-none">
     <li v-for="row in s.noneWithin[onlyRole]" :key="row.row"><b>{{row.ref??'#'+row.row}}</b> {{row.a.name}} / {{row.b.name}} <RouterLink v-if="pairLink(row.a.id,row.b.id)" :to="pairLink(row.a.id,row.b.id)!">{{T.open}}</RouterLink></li>
     <li v-if="!s.noneWithin[onlyRole].length" class="nfq-co-empty">—</li>
    </ul>

    <template v-if="s.unresolved.length">
     <h2>{{T.unresolved}} · {{s.unresolved.length}}</h2>
     <ul class="nfq-co-list" data-testid="cohort-unresolved">
      <li v-for="row in s.unresolved" :key="row.row"><b>{{row.ref??'#'+row.row}}</b> <span :class="{bad:!row.a.id}">{{row.a.name??row.a.term}}</span> / <span :class="{bad:!row.b.id}">{{row.b.name??row.b.term}}</span></li>
     </ul>
    </template>

    <h2>{{T.all}}</h2>
    <div class="nfq-co-table-wrap">
     <table class="nfq-co-table" data-testid="cohort-table">
      <thead><tr><th>#</th><th></th><th>{{es?'Alelo 1':'Allele 1'}}</th><th>{{es?'Alelo 2':'Allele 2'}}</th><th v-for="id in IDS" :key="id">{{REGIMEN_SHORT[id]}}<small>{{ROLES.map(r=>ROLE_LABEL[r]).join(' · ')}}</small></th><th></th></tr></thead>
      <tbody>
       <tr v-for="row in result.rows" :key="row.row">
        <td>{{row.row}}</td><td>{{row.ref??''}}</td>
        <td :class="{bad:!row.a.id}" :title="row.a.reading??''">{{row.a.name??row.a.term+' ('+T.notFound+')'}}</td>
        <td :class="{bad:!row.b.id}" :title="row.b.reading??''">{{row.b.name??row.b.term+' ('+T.notFound+')'}}</td>
        <td v-for="id in IDS" :key="id" class="m"><span v-for="(st,i) in (row.cells?.[id]??[])" :key="i" :data-st="st??'none'">{{st?MARK[st]:'·'}}</span></td>
        <td><RouterLink v-if="pairLink(row.a.id,row.b.id)" :to="pairLink(row.a.id,row.b.id)!">{{T.open}}</RouterLink></td>
       </tr>
      </tbody>
     </table>
    </div>
   </template>
  </template>
 </div>
</template>

<style scoped>
.nfq-cohort{max-width:1180px}
.nfq-co-kicker{font-size:.78rem;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:var(--nfq-accent);margin:0}
.nfq-co-head p{max-width:820px}
.nfq-co-note{padding:14px 16px;border:1px solid var(--nfq-line-strong);border-radius:12px}
.nfq-co-input textarea{width:100%;font:14px/1.5 'IBM Plex Mono',ui-monospace,monospace;padding:12px 14px;border-radius:12px;border:1px solid var(--nfq-line-strong);background:var(--nfq-paper);color:var(--nfq-ink);box-sizing:border-box}
.nfq-co-actions{display:flex;gap:10px;justify-content:flex-end;margin:10px 0}
.nfq-co-primary{background:var(--nfq-accent);color:var(--nfq-on-accent);border:0;border-radius:10px;padding:10px 18px;font-weight:600;cursor:pointer}
.nfq-co-primary:disabled{opacity:.55;cursor:default}
.nfq-co-ghost{background:none;border:1px solid var(--nfq-line-strong);border-radius:10px;padding:8px 14px;color:inherit;cursor:pointer}
.nfq-co-issues{margin:6px 0;padding-left:18px;font-size:.9rem;color:var(--nfq-l3-maybe)}
.nfq-co-error{color:var(--nfq-danger)}
.nfq-co-meta{display:flex;align-items:center;gap:14px;justify-content:space-between;margin:18px 0 6px;opacity:.9}
.nfq-cohort h2{font-size:1.05rem;margin:26px 0 10px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.nfq-co-matrix{border:1px solid var(--nfq-line-strong);border-radius:14px;overflow:hidden}
.nfq-co-matrix [role=row]{display:grid;grid-template-columns:minmax(180px,1.2fr) repeat(3,1fr);border-top:1px solid var(--nfq-line)}
.nfq-co-matrix [role=row].h{border-top:0;font-size:.85rem;font-weight:600;opacity:.8}
.nfq-co-matrix [role=row]>*{padding:12px 14px}
.nfq-co-matrix small{display:block;opacity:.7;font-size:.82rem}
.nfq-co-matrix .n{font-size:1.5rem;color:var(--nfq-accent)}
.nfq-co-matrix .n[data-zero]{color:inherit;opacity:.45}
.nfq-co-tabs{display:inline-flex;gap:6px}
.nfq-co-tabs button{font-size:.82rem;border:1px solid var(--nfq-line-strong);background:none;border-radius:999px;padding:4px 12px;color:inherit;cursor:pointer}
.nfq-co-tabs button[aria-pressed=true]{background:var(--nfq-accent);border-color:transparent;color:var(--nfq-on-accent)}
.nfq-co-list{list-style:none;padding:0;margin:0;columns:2;column-gap:28px}
.nfq-co-list li{padding:6px 0;break-inside:avoid;border-bottom:1px solid var(--nfq-line)}
.nfq-co-list li b{font-family:'IBM Plex Mono',ui-monospace,monospace;margin-right:8px}
.nfq-co-list a{margin-left:8px}
.bad{color:var(--nfq-l3-maybe)}
.nfq-co-table-wrap{overflow:auto;border:1px solid var(--nfq-line-strong);border-radius:14px}
.nfq-co-table{border-collapse:collapse;width:100%;font-size:.9rem}
.nfq-co-table th,.nfq-co-table td{padding:8px 10px;border-top:1px solid var(--nfq-line);text-align:left;white-space:nowrap}
.nfq-co-table th small{display:block;font-weight:400;opacity:.65;font-size:.72rem}
.nfq-co-table td.m span{display:inline-block;width:1.4em;text-align:center;font-weight:700}
.nfq-co-table [data-st=eligible]{color:var(--nfq-success)}
.nfq-co-table [data-st=not_eligible]{opacity:.45}
.nfq-co-table [data-st=check],.nfq-co-table [data-st=undetermined]{color:var(--nfq-l3-maybe)}
@media (max-width:760px){.nfq-co-list{columns:1}.nfq-co-matrix [role=row]{grid-template-columns:1fr repeat(3,.8fr)}}
</style>

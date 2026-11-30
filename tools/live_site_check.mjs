#!/usr/bin/env node
// Post-deploy check of the published site (fq.neumact.org) and its public database API.
// Catches what CI cannot see: files that the publish step did not copy, broken asset
// references, or public functions that stopped answering. Read-only; no secrets.
import {readdirSync} from 'node:fs';

const SITE=process.env.NFQ_SITE_URL||'https://fq.neumact.org/';
const API=process.env.NFQ_SUPABASE_URL||'https://oxlkisjwfarseyqgeyuw.supabase.co';
const KEY=process.env.NFQ_PUBLISHABLE_KEY||'sb_publishable_vKCe5bc1Qr20_LI_awKIYw_CqSFrblh';
const ATTEMPTS=Number(process.env.NFQ_CHECK_ATTEMPTS||6),WAIT_MS=Number(process.env.NFQ_CHECK_WAIT_MS||30000);
const failures=[];const passes=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function get(url,init={}){
  const r=await fetch(url,{redirect:'follow',cache:'no-store',...init});
  return {status:r.status,type:r.headers.get('content-type')||'',body:Buffer.from(await r.arrayBuffer())};
}
function check(name,ok,detail){(ok?passes:failures).push(ok?name:`${name}: ${detail}`);}

async function siteChecks(){
  const local=[];
  const index=await get(SITE);
  check('site index',index.status===200&&index.type.includes('text/html'),`HTTP ${index.status} ${index.type}`);
  const html=index.body.toString('utf8');
  // Every asset the published index references must load.
  const refs=[...new Set([...html.matchAll(/(?:src|href)="(\.?\/?assets\/[^"]+)"/g)].map(m=>m[1]))];
  check('index references assets',refs.length>0,'no assets/ references found');
  for(const ref of refs){const r=await get(new URL(ref,SITE));check('asset '+ref,r.status===200&&r.body.length>0,`HTTP ${r.status}`);}
  // The PDF fonts and brand images that this commit published must be served.
  let fonts=[];try{fonts=readdirSync('assets').filter(f=>/^Inter-.*\.ttf$/.test(f));}catch{/* not run from the repo root */}
  check('PDF fonts present in published assets',fonts.length>=3,`found ${fonts.length}`);
  for(const f of fonts){const r=await get(new URL('assets/'+f,SITE));check('font '+f,r.status===200&&r.body.length>10000,`HTTP ${r.status}, ${r.body.length} bytes`);}
  for(const b of ['brand/neumuacfq-icon.png','brand/neumuacfq-logo.png']){const r=await get(new URL(b,SITE));check(b,r.status===200&&r.type.includes('image'),`HTTP ${r.status} ${r.type}`);}
  return local;
}
async function apiChecks(){
  const h={apikey:KEY,Authorization:'Bearer '+KEY,Accept:'application/json'};
  const rpc=async(fn,params)=>{const u=new URL('/rest/v1/rpc/'+fn,API);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
    const r=await get(u,{headers:h});let json=null;try{json=JSON.parse(r.body.toString('utf8'));}catch{/* not JSON */}return {...r,json};};
  const cfg=await rpc('nfq_usage_config',{});
  check('usage config answers',cfg.status===200&&typeof cfg.json?.enabled==='boolean',`HTTP ${cfg.status}`);
  const res=await rpc('nfq_variant_resolve',{p_terms:'{"c.2051_2052delAAinsG"}'});
  check('resolver finds 2183AA->G by notation',res.status===200&&res.json?.[0]?.status==='catalogue'&&res.json[0].matches?.[0]?.legacyName==='2183AA->G',`HTTP ${res.status} ${JSON.stringify(res.json)?.slice(0,160)}`);
  const src=await rpc('nfq_variant_sources',{p_variant_id:'18'});
  check('source comparison for F508del',src.status===200&&src.json?.variantId===18,`HTTP ${src.status}`);
  const wit=await rpc('nfq_variant_field_witnesses',{p_variant_id:'18'});
  check('field witnesses for F508del',wit.status===200&&wit.json?.cftr2?.listed===true,`HTTP ${wit.status}`);
}

for(let attempt=1;attempt<=ATTEMPTS;attempt++){
  failures.length=0;passes.length=0;
  try{await siteChecks();await apiChecks();}catch(e){failures.push('unexpected error: '+(e?.message||e));}
  if(!failures.length)break;
  if(attempt<ATTEMPTS){console.log(`Attempt ${attempt}: ${failures.length} check(s) failing, retrying in ${WAIT_MS/1000}s (Pages may still be deploying)…`);await sleep(WAIT_MS);}
}
for(const p of passes)console.log('ok   '+p);
for(const f of failures)console.log('FAIL '+f);
if(failures.length){console.log(`\n${failures.length} live check(s) failed for ${SITE}`);process.exit(1);}
console.log(`\nAll ${passes.length} live checks passed for ${SITE}`);

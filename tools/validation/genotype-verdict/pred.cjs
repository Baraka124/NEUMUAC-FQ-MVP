// Original predicates, copied verbatim in logic from MODULATOR_MAP (ef2d371)
const A=require('./eti_authority.js'),IVA=require('./iva.js');
const onLabel=v=>[v.legacy_name,v.protein_name,v.cdna_name].filter(Boolean).map(n=>n.trim()).some(n=>A.fda_trikafta_approved.has(n));
const ivac=v=>{const s=new Set(IVA.map(x=>x.toUpperCase()));return [v.legacy_name,v.protein_name,...(v.alt_names?v.alt_names.split(/[,;|]+/).map(s=>s.trim()):[])].filter(Boolean).map(n=>n.toUpperCase()).some(n=>s.has(n));};
const f508=v=>{const n=(v.legacy_name||'').toUpperCase().trim(),p=(v.protein_name||'').toUpperCase().trim();return n==='F508DEL'||p==='P.PHE508DEL'||n==='C.1521_1523DEL';};
const f508raw=v=>{const n=(v.legacy_name||'').toUpperCase(),p=(v.protein_name||'').toUpperCase();return n==='F508DEL'||p==='P.PHE508DEL'||n==='C.1521_1523DEL';};
module.exports={onLabel,ivac,f508,f508raw};
if(require.main===module){
 const rows=JSON.parse(require('fs').readFileSync(process.argv[2],'utf8'));let bad=0;
 for(const r of rows){const v={legacy_name:r.l,protein_name:r.p,cdna_name:r.c,alt_names:r.a};
  const js=[onLabel(v),ivac(v),f508(v),f508raw(v)].map(Number).join('');
  if(js!==r.sqlbits){bad++;console.log('MISMATCH',r.id,r.l,'js',js,'sql',r.sqlbits);}}
 console.log(rows.length,'records checked,',bad,'mismatches');
}

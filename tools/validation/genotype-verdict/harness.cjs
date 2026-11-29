const fs=require('fs'),crypto=require('crypto');
const ETI_AUTHORITY=require('./eti_authority.js'),IVACAFTOR_VARIANTS=require('./iva.js');
eval(fs.readFileSync('modmap.js','utf8').replace('const MODULATOR_MAP','var MODULATOR_MAP'));
eval(fs.readFileSync('verdict.js','utf8'));
const reps=JSON.parse(fs.readFileSync(process.argv[2],'utf8')).map(r=>({id:r.id,legacy_name:r.l,protein_name:r.p,cdna_name:r.c,alt_names:r.a,cftr_class:r.cls,class_subtype:r.sub,eti_prediction:r.eti,eti_evidence_tier:r.et,alyftrek_prediction:r.aly,alyftrek_evidence_tier:r.at}));
reps.sort((a,b)=>a.id-b.id);
const order=['Trikafta (ETI)','Kalydeco (IVA)','Symdeko (TEZ/IVA)','Orkambi (LUM/IVA)','Alyftrek (VNZ/TEZ/D-IVA)'];
const b=x=>x?'1':'0';const lines=[];
for(const a1 of reps)for(const a2 of reps){
 const v=computeCompoundHetVerdict(a1,a2);const el=new Set(v.eligibleModulators.map(m=>m.name));
 const code=order.map(n=>b(el.has(n))).join('')+b(MODULATOR_MAP['Trikafta (ETI)'].requiresMDTConfirmation(a1,a2))+b(MODULATOR_MAP['Alyftrek (VNZ/TEZ/D-IVA)'].requiresMDTConfirmation(a1,a2))
  +(v.dominantAllele===a1?'1':'2')+(v.responsiveAllele===null?'0':v.responsiveAllele===a1?'1':'2')
  +[v.alyftrekOnlyEligible,v.alyftrekExpansionMutation,v.anyEligible,v.eligibilityUncertain,v.hasUnknownEti,v.eti1Unknown,v.eti2Unknown,v.hasExceptionalClassI,!!v.bothSameClass,!!v.etiMismatch].map(b).join('')+v.eligibility_label;
 lines.push(a1.id+':'+a2.id+'='+code);}
fs.writeFileSync('js-codes.txt',lines.join('\n'));
console.log(lines.length,'pairs; md5',crypto.createHash('md5').update(lines.join('\n')).digest('hex'));

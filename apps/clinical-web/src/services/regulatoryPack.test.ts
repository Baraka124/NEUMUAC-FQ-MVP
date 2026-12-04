import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe,expect,it,vi} from 'vitest';
import {affectedText,decodeRegulatoryPack,fetchRegulatoryPack,regulatoryPackDocument,summary} from './regulatoryPack';
import {renderPdf} from '../documents/pdf';

// Trimmed from the live answer of public.nfq_regulatory_pack (4 Dec 2026, administrator).
const PACK={generatedAt:'2026-12-04T18:17:27.310901+00:00',
 identity:[{key:'name',label:'Device',value:'NeumuacFQ: CFTR genotype answer for modulator decisions'},{key:'users',label:'Intended users',value:'Signed in through neumDESK.'}],
 dataVersions:{rules:{evidenceGrade:'evidence-design-v1',genotypeAnswer:'genotype-answer-v4',nullPrediction:'null-prediction-v3'}},
 conditions:[
  {code:'a',source:'MDR Art. 5(5)(a)',status:'partial',requirement:'Not transferred to another legal entity.',platformEvidence:'Clinical use is through neumDESK sign-in.',institutionAction:'State it in the declaration.'},
  {code:'d',source:'MDR Art. 5(5)(d)',status:'met',requirement:'Information on request.',platformEvidence:'This pack.',institutionAction:null},
  {code:'es9',source:'RD 192/2023 art. 9',status:'institution',requirement:'Communicate to AEMPS before starting.',platformEvidence:'The pack holds the documentation.',institutionAction:'Send it.'},
  {code:'qual',source:'MDR Annex VIII rule 11; MDCG 2019-11',status:'open',requirement:'Qualification.',platformEvidence:'Interprets a laboratory genotype.',institutionAction:'Decide it.'}],
 releases:[{rule:'original-ef2d371',family:'genotypeInterpretation',summary:'The original rules.',migration:'20261129020000_x',retiredAt:'2026-12-04T16:49:52.5455+00:00',releasedAt:'2026-11-29T01:04:40+00:00'},
  {rule:'genotype-answer-v4',family:'genotypeAnswer',summary:'Complex alleles.',migration:'20261204140000_nfq_complex_alleles',retiredAt:null,releasedAt:'2026-12-04T13:18:32+00:00'}],
 correctiveActions:[
  {id:12,kind:'rule',title:'Saved cases and the MDT report used the original rules',action:'One answer everywhere.',effect:null,source:null,foundOn:'2026-12-04',problem:'Two rule sets.',trigger:'internal_review',
   affected:{savedCases:1,issuedDocuments:0,validationCases:0},closedAt:'2026-12-04T16:49:52+00:00',variants:0,migration:'nfq_one_genotype_answer',supersededRule:'original-ef2d371'},
  {id:10,kind:'catalogue',title:'Class I recorded where a protein is made',action:'Class cleared.',effect:null,source:'Burgel 2025',foundOn:'2026-12-04',problem:'28 records said "true class I".',trigger:'reference_check',
   affected:{savedCases:0,issuedDocuments:0,validationCases:0},closedAt:'2026-12-04T14:34:26+00:00',variants:28,migration:'nfq_class_i_protein_made',supersededRule:'null-prediction-v2'}],
 helios:{pending:372,approved:3,rejected:1,superseded:494},validation:{cases:[],total:0,perMedicine:[]},
 benchmark:{total:295,passed:295,accuracy:100},qualityTakenAt:'2026-12-04T03:13:00.197558+00:00',
 references:[{name:'SmPC checks before starting',checkedOn:'2026-12-04'},{name:'FDA Trikafta Table 6',checkedOn:'03/2026'}],
 marketScan:[{maker:'Saphetor SA',product:'VarSome Clinical',checkedOn:'2026-12-04',sourceUrl:'https://www.businesswire.com/news/home/20240724536462/en',whatItDoes:'Classifies variants.',
  regulatoryStatus:'CE-marked under IVDR (notified body TÜV SÜD, 2024)',whyNotEquivalent:'Does not apply the EU modulator authorisations to a CFTR genotype.'}],
 access:{members:{reviewer:1,contributor:1,administrator:1},neumdeskLinked:1}};

describe('regulatory pack',()=>{
 it('decodes the live shape and totals the conditions',()=>{
  const p=decodeRegulatoryPack(PACK);
  expect(summary(p)).toMatchObject({met:1,partial:1,institution:1,open:1,actions:2});
  expect(p.rulesInForce.genotypeAnswer).toBe('genotype-answer-v4');
  expect(p.releases[0]?.retiredAt).toBe('2026-12-04T16:49:52.5455+00:00');
  expect(p.validationCases).toBe(0);
 });
 it('says what each corrective action touched',()=>{
  const [a,b]=decodeRegulatoryPack(PACK).correctiveActions;
  expect(affectedText(a!.affected)).toBe('1 saved case recorded before the fix');
  expect(affectedText(b!.affected)).toBe('No saved case, validation case or issued document recorded before the fix');
 });
 it('refuses an unknown condition status rather than showing it',()=>{
  expect(()=>decodeRegulatoryPack({...PACK,conditions:[{...PACK.conditions[0],status:'done'}]})).toThrow();
 });
 it('needs a signed-in reviewer or administrator',async()=>{
  const cfg={endpoint:'https://p.supabase.co',publishableKey:'k'} as never;
  await expect(fetchRegulatoryPack(cfg,{getAccessToken:async()=>null})).rejects.toMatchObject({kind:'forbidden'});
  const t=vi.fn(async()=>new Response(JSON.stringify({code:'42501'}),{status:403}));
  await expect(fetchRegulatoryPack(cfg,{getAccessToken:async()=>'jwt'},t as unknown as typeof fetch)).rejects.toMatchObject({kind:'forbidden'});
 });
 it('renders as a PDF with every section',async()=>{
  const font=(n:string)=>new Uint8Array(readFileSync(resolve(__dirname,'../assets/fonts/'+n)));
  const doc=regulatoryPackDocument(decodeRegulatoryPack(PACK));
  const headings=doc.blocks.filter(b=>b.type==='heading').map(b=>(b as {text:string}).text);
  expect(headings).toEqual(['Device','Conditions of the exemption','Rule releases','Corrective actions','Performance','Reference data','Market scan: equivalent CE-marked devices','Access']);
  const bytes=await renderPdf(doc,{regular:font('Inter-Regular.ttf'),semibold:font('Inter-SemiBold.ttf'),italic:font('Inter-Italic.ttf')});
  expect(new TextDecoder().decode(bytes.subarray(0,5))).toBe('%PDF-');
 });
});

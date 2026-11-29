import {describe,expect,it,vi} from 'vitest';
import {createGenotypeInterpretationClient,decodeGenotypeVerdict,GenotypeInterpretationError} from './genotypeInterpretation';

// Recorded answer of public.nfq_genotype_interpret(18,19) (F508del / G542X), 29 Nov 2026.
const F508DEL_G542X={label:'✓ Trikafta candidate',notice:'Rule matching from the original NeumuacFQ rules for clinician and MDT review; not a prescription.',
 allele1:{id:18,aly:'responsive',cls:'II',eti:'responsive',iva:false,sub:'standard',f508:true,alyTier:'clinical_trial',etiTier:'',f508raw:true,onLabel:true,cdnaName:'c.1521_1523delCTT',legacyName:'F508del',proteinName:'p.Phe508del'},
 allele2:{id:19,aly:'unknown',cls:'I',eti:'non_responsive',iva:false,sub:'true',f508:false,alyTier:'class_rule',etiTier:'literature',f508raw:false,onLabel:false,cdnaName:'c.1624G>T',legacyName:'G542X',proteinName:'p.Gly542X'},
 category:'eti_candidate',eligible:['Trikafta (ETI)','Alyftrek (VNZ/TEZ/D-IVA)'],
 regimens:[{name:'Trikafta (ETI)',eligible:true,requiresMdtConfirmation:false},{name:'Kalydeco (IVA)',eligible:false,requiresMdtConfirmation:false},{name:'Symdeko (TEZ/IVA)',eligible:false,requiresMdtConfirmation:false},{name:'Orkambi (LUM/IVA)',eligible:false,requiresMdtConfirmation:false},{name:'Alyftrek (VNZ/TEZ/D-IVA)',eligible:true,requiresMdtConfirmation:true}],
 computedAt:'2026-11-29T01:09:17.262809+00:00',anyEligible:true,eti1Unknown:false,eti2Unknown:false,etiMismatch:true,ruleVersion:'original-ef2d371',phaseAssumed:'trans',bothSameClass:false,hasUnknownEti:false,dominantAllele:2,alyftrekEligible:true,responsiveAllele:1,trikaftaEligible:true,alyftrekOnlyEligible:false,eligibilityUncertain:false,hasExceptionalClassI:false,alyftrekExpansionMutation:true};

const config={endpoint:'https://example.supabase.co',publishableKey:'sb_publishable_test',enabled:true};
const ok=(body:unknown,status=200)=>vi.fn(async()=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}));

describe('genotype interpretation decoder',()=>{
 it('decodes the recorded F508del / G542X verdict',()=>{
  const v=decodeGenotypeVerdict(F508DEL_G542X);
  expect(v.category).toBe('eti_candidate');
  expect(v.regimens.filter(r=>r.eligible).map(r=>r.name)).toEqual(['Trikafta (ETI)','Alyftrek (VNZ/TEZ/D-IVA)']);
  expect(v.dominantAllele).toBe(2);
  expect(v.responsiveAllele).toBe(1);
  expect(v.alleles[0].onOriginalEtiLabelList).toBe(true);
  expect(v.flags.alyftrekExpansionMutation).toBe(true);
 });
 it('rejects unknown categories, reordered regimens and other phases',()=>{
  expect(()=>decodeGenotypeVerdict({...F508DEL_G542X,category:'prescribe'})).toThrow(GenotypeInterpretationError);
  expect(()=>decodeGenotypeVerdict({...F508DEL_G542X,regimens:[...F508DEL_G542X.regimens].reverse()})).toThrow(GenotypeInterpretationError);
  expect(()=>decodeGenotypeVerdict({...F508DEL_G542X,phaseAssumed:'cis'})).toThrow(GenotypeInterpretationError);
  expect(()=>decodeGenotypeVerdict({...F508DEL_G542X,trikaftaEligible:'yes'})).toThrow(GenotypeInterpretationError);
 });
});

describe('genotype interpretation client',()=>{
 it('posts numeric ids to the RPC with the publishable key when signed out',async()=>{
  const t=ok(F508DEL_G542X);
  await createGenotypeInterpretationClient(config,async()=>null,t as unknown as typeof fetch).interpret('18','19');
  const [url,init]=t.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://example.supabase.co/rest/v1/rpc/nfq_genotype_interpret');
  expect(JSON.parse(String(init.body))).toEqual({p_allele1:18,p_allele2:19});
  expect((init.headers as Record<string,string>).Authorization).toBe('Bearer sb_publishable_test');
 });
 it('uses the signed-in token when one exists',async()=>{
  const t=ok(F508DEL_G542X);
  await createGenotypeInterpretationClient(config,async()=>'jwt-abc',t as unknown as typeof fetch).interpret('18','19');
  expect(((t.mock.calls[0] as unknown as [string,RequestInit])[1].headers as Record<string,string>).Authorization).toBe('Bearer jwt-abc');
 });
 it('refuses malformed ids before any request',async()=>{
  const t=ok(F508DEL_G542X);
  await expect(createGenotypeInterpretationClient(config,undefined,t as unknown as typeof fetch).interpret('18','x')).rejects.toMatchObject({kind:'invalid'});
  expect(t).not.toHaveBeenCalled();
 });
 it('maps a missing variant to not-found',async()=>{
  const t=ok({code:'P0002',message:'Unknown variant id'},400);
  await expect(createGenotypeInterpretationClient(config,undefined,t as unknown as typeof fetch).interpret('18','999999')).rejects.toMatchObject({kind:'not-found'});
 });
});

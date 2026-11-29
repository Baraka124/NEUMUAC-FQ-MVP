import {describe,expect,it} from 'vitest';
import {createEvidenceReviewClient,decodeReviewQueue} from './evidenceReview';
import {countsAsEvidence,decodeReviewState} from '../domain/evidenceReview';
const cfg={endpoint:'https://review.supabase.co',publishableKey:'sb_publishable_x',enabled:true};
const row={id:31,variant_id:14,legacy_name:'I507del',title:'PubMed article 29221674',indexed_title:'Sweat chloride and mortality',indexed_year:2018,
 indexed_journal:'Journal of cystic fibrosis',pmid:'29221674',url:'https://pubmed.ncbi.nlm.nih.gov/29221674/',type:'pubmed',added_by:'HelixBot',
 verification_status:'variant_in_abstract',matched_name:'I507del',study_design:'unclassified',evidence_grade:'ungraded',duplicate_of:null,variants_sharing_pmid:1,priority:1};

describe('evidence review queue',()=>{
 it('decodes verified queue items',()=>{
  const [i]=decodeReviewQueue([row]);
  expect(i).toMatchObject({id:31,variantName:'I507del',verification:'variant_in_abstract',matchedName:'I507del',pmid:'29221674',addedBy:'HelixBot',variantsSharingPmid:1});
 });
 it('fails closed on unknown status, bad PMID or non-https links',()=>{
  expect(()=>decodeReviewQueue([{...row,verification_status:'trusted'}])).toThrow();
  expect(()=>decodeReviewQueue([{...row,pmid:'12;drop'}])).toThrow();
  expect(decodeReviewQueue([{...row,url:'javascript:alert(1)'}])[0]!.url).toBeNull();
 });
 it('sends decisions with a note and maps role errors',async()=>{
  let body:unknown=null;
  const ok=(async(_u:string,init:RequestInit)=>{body=JSON.parse(String(init.body));return new Response('{}',{status:200});}) as unknown as typeof fetch;
  await createEvidenceReviewClient(cfg,{getAccessToken:async()=>'t'},ok).decide(31,'rejected','  Paper is about sweat chloride, not I507del  ');
  expect(body).toEqual({p_link_id:31,p_decision:'rejected',p_note:'Paper is about sweat chloride, not I507del'});
  const denied=(async()=>new Response(JSON.stringify({code:'42501'}),{status:403})) as unknown as typeof fetch;
  await expect(createEvidenceReviewClient(cfg,{getAccessToken:async()=>'t'},denied).decide(31,'accepted','Named in the abstract')).rejects.toMatchObject({kind:'forbidden'});
  await expect(createEvidenceReviewClient(cfg,{getAccessToken:async()=>'t'},ok).decide(31,'accepted','short')).rejects.toMatchObject({kind:'invalid'});
 });
});
describe('review state on references',()=>{
 it('only accepted references count as evidence',()=>{
  const s=decodeReviewState({verification_status:'variant_in_abstract',review_status:'pending'});
  expect(s?.review).toBe('pending');expect(countsAsEvidence(s)).toBe(false);
  expect(countsAsEvidence(decodeReviewState({verification_status:'not_pubmed',review_status:'accepted'}))).toBe(true);
  expect(decodeReviewState({id:1})).toBeNull();
  expect(decodeReviewState({verification_status:'ok',review_status:'pending'})).toBeNull();
 });
});

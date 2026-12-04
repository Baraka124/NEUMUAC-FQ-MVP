/**
 * Regulatory pack for the health-institution exemption (MDR Art. 5(5); MDCG 2023-1; RD 192/2023
 * art. 9), assembled live by public.nfq_regulatory_pack from the platform's own records: rule
 * releases, corrective actions and what each touched, the validation study, the quality benchmark,
 * reference dates and the market scan. Reviewers and administrators only. What only the institution
 * can do is listed as such; the pack never claims it.
 */
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import type {AuthController} from './authSession';
import {inline,nowIso,safeFilename,type Block,type ExportDocument,type Inline} from '../documents/model';

export type ConditionStatus='met'|'partial'|'institution'|'open';
export interface IdentityItem{readonly key:string;readonly label:string;readonly value:string}
export interface Condition{readonly code:string;readonly source:string;readonly requirement:string;readonly platformEvidence:string;readonly institutionAction:string|null;readonly status:ConditionStatus}
export interface RuleRelease{readonly rule:string;readonly family:string;readonly releasedAt:string;readonly retiredAt:string|null;readonly summary:string;readonly migration:string}
export interface Affected{readonly savedCases:number;readonly validationCases:number;readonly issuedDocuments:number}
export interface CorrectiveAction{
 readonly id:number;readonly foundOn:string;readonly closedAt:string|null;readonly kind:string;readonly trigger:string;
 readonly title:string;readonly problem:string;readonly action:string;readonly effect:string|null;readonly variants:number;
 readonly supersededRule:string|null;readonly source:string|null;readonly affected:Affected;
}
export interface MarketItem{readonly product:string;readonly maker:string;readonly regulatoryStatus:string;readonly whatItDoes:string;readonly whyNotEquivalent:string;readonly sourceUrl:string;readonly checkedOn:string}
export interface ReferenceDate{readonly name:string;readonly checkedOn:string|null}
export interface RegulatoryPack{
 readonly generatedAt:string;readonly identity:readonly IdentityItem[];readonly conditions:readonly Condition[];
 readonly releases:readonly RuleRelease[];readonly correctiveActions:readonly CorrectiveAction[];
 readonly helios:Readonly<Record<string,number>>;readonly validationCases:number;
 readonly benchmark:{readonly total:number;readonly passed:number;readonly accuracy:number}|null;readonly qualityTakenAt:string|null;
 readonly references:readonly ReferenceDate[];readonly marketScan:readonly MarketItem[];
 readonly access:{readonly members:Readonly<Record<string,number>>;readonly neumdeskLinked:number};
 readonly rulesInForce:Readonly<Record<string,string>>;
}
export class RegulatoryPackError extends Error{constructor(readonly kind:'forbidden'|'unavailable',message:string){super(message);this.name='RegulatoryPackError';}}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const arr=(v:unknown)=>Array.isArray(v)?v.filter(isObj):[];
const s=(v:unknown,max=2000)=>typeof v==='string'&&v.length<=max?v:null;
const req=(v:unknown,max=2000)=>{const x=s(v,max);if(x===null)throw bad();return x;};
const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:0;
const bad=()=>new RegulatoryPackError('unavailable','The regulatory pack could not be verified.');
const STATUSES:readonly ConditionStatus[]=['met','partial','institution','open'];
const counts=(v:unknown)=>{const o:Record<string,number>={};if(isObj(v))for(const [k,x] of Object.entries(v))if(typeof x==='number')o[k]=x;return Object.freeze(o);};

export function decodeRegulatoryPack(p:unknown):RegulatoryPack{
 if(!isObj(p)||!Array.isArray(p.conditions)||!Array.isArray(p.correctiveActions))throw bad();
 const conditions=arr(p.conditions).map(c=>{
  const status=c.status as ConditionStatus;if(!STATUSES.includes(status))throw bad();
  return Object.freeze({code:req(c.code,10),source:req(c.source,200),requirement:req(c.requirement),platformEvidence:req(c.platformEvidence),institutionAction:s(c.institutionAction),status});
 });
 const correctiveActions=arr(p.correctiveActions).map(a=>{
  const f=isObj(a.affected)?a.affected:{};
  return Object.freeze({id:n(a.id),foundOn:req(a.foundOn,20),closedAt:s(a.closedAt,40),kind:req(a.kind,20),trigger:req(a.trigger,30),
   title:req(a.title,300),problem:req(a.problem),action:req(a.action),effect:s(a.effect),variants:n(a.variants),supersededRule:s(a.supersededRule,60),source:s(a.source,400),
   affected:Object.freeze({savedCases:n(f.savedCases),validationCases:n(f.validationCases),issuedDocuments:n(f.issuedDocuments)})});
 });
 const v=isObj(p.validation)?p.validation:{};const b=isObj(p.benchmark)?p.benchmark:null;
 const dv=isObj(p.dataVersions)&&isObj(p.dataVersions.rules)?p.dataVersions.rules:{};
 const rules:Record<string,string>={};for(const [k,x] of Object.entries(dv))if(typeof x==='string'&&x.length<=60)rules[k]=x;
 const acc=isObj(p.access)?p.access:{};
 return Object.freeze({
  generatedAt:req(p.generatedAt,40),
  identity:Object.freeze(arr(p.identity).map(i=>Object.freeze({key:req(i.key,40),label:req(i.label,120),value:req(i.value)}))),
  conditions:Object.freeze(conditions),
  releases:Object.freeze(arr(p.releases).map(r=>Object.freeze({rule:req(r.rule,60),family:req(r.family,40),releasedAt:req(r.releasedAt,40),retiredAt:s(r.retiredAt,40),summary:req(r.summary),migration:req(r.migration,200)}))),
  correctiveActions:Object.freeze(correctiveActions),
  helios:counts(p.helios),validationCases:Array.isArray(v.cases)?v.cases.length:n(v.total),
  benchmark:b?Object.freeze({total:n(b.total),passed:n(b.passed),accuracy:n(b.accuracy)}):null,qualityTakenAt:s(p.qualityTakenAt,40),
  references:Object.freeze(arr(p.references).map(r=>Object.freeze({name:req(r.name,200),checkedOn:s(r.checkedOn,20)}))),
  marketScan:Object.freeze(arr(p.marketScan).map(m=>Object.freeze({product:req(m.product,200),maker:req(m.maker,200),regulatoryStatus:req(m.regulatoryStatus,300),
   whatItDoes:req(m.whatItDoes),whyNotEquivalent:req(m.whyNotEquivalent),sourceUrl:req(m.sourceUrl,500),checkedOn:req(m.checkedOn,20)}))),
  access:Object.freeze({members:counts(acc.members),neumdeskLinked:n(acc.neumdeskLinked)}),
  rulesInForce:Object.freeze(rules),
 });
}

export const STATUS_TEXT:Readonly<Record<ConditionStatus,string>>={met:'Met by the platform',partial:'Platform part done',institution:'For the institution',open:'Open question'};
export const KIND_TEXT:Readonly<Record<string,string>>={catalogue:'Catalogue',rule:'Rule',reference:'Reference data',software:'Software'};
export const TRIGGER_TEXT:Readonly<Record<string,string>>={internal_review:'Internal review',reference_check:'Reference check',automated_check:'Automated check (Helios)',literature:'Literature',user_report:'User report'};
const day=(iso:string|null)=>iso?iso.slice(0,10):'—';
const utc=(iso:string|null)=>iso?iso.slice(0,16).replace('T',' ')+' UTC':'Open';
export function affectedText(a:Affected):string{
 const parts=[[a.savedCases,'saved case'],[a.validationCases,'validation case'],[a.issuedDocuments,'issued document']] as const;
 const hit=parts.filter(([k])=>k>0).map(([k,w])=>k+' '+w+(k===1?'':'s'));
 return hit.length?hit.join(', ')+' recorded before the fix':'No saved case, validation case or issued document recorded before the fix';
}
export function summary(p:RegulatoryPack){
 const by=(st:ConditionStatus)=>p.conditions.filter(c=>c.status===st).length;
 return {met:by('met'),partial:by('partial'),institution:by('institution'),open:by('open'),actions:p.correctiveActions.length,open_actions:p.correctiveActions.filter(a=>!a.closedAt).length};
}

/** The pack as a designed document (PDF), in the same words as the panel. */
export function regulatoryPackDocument(p:RegulatoryPack):ExportDocument{
 const link=(label:string,url:string):Inline=>[{text:label,href:url}];
 const blocks:Block[]=[
  {type:'note',tone:'info',text:inline('Assembled from the platform\'s own records at the moment shown. What only the institution can do is listed as such; this pack does not claim it.')},
  {type:'heading',level:2,text:'Device'},
  {type:'table',columns:[{label:''},{label:''}],rows:p.identity.map(i=>[inline(i.label,{strong:true}),inline(i.value)])},
  {type:'heading',level:2,text:'Conditions of the exemption'},
  {type:'table',columns:[{label:'Condition'},{label:'Requirement'},{label:'What the platform provides'},{label:'For the institution'},{label:'Status'}],
   rows:p.conditions.map(c=>[inline(c.source,{strong:true}),inline(c.requirement),inline(c.platformEvidence),inline(c.institutionAction??'—'),inline(STATUS_TEXT[c.status])])},
  {type:'heading',level:2,text:'Rule releases'},
  {type:'table',columns:[{label:'Rule'},{label:'Live from'},{label:'Retired'},{label:'What it does'}],
   rows:p.releases.map(r=>[inline(r.rule,{strong:true}),inline(utc(r.releasedAt)),inline(r.retiredAt?utc(r.retiredAt):'—'),inline(r.summary)])},
  {type:'paragraph',tone:'muted',text:inline('Rules in force: '+Object.values(p.rulesInForce).join(', ')+'. The database refuses a release that disagrees with this register.')},
  {type:'heading',level:2,text:'Corrective actions'},
  {type:'table',columns:[{label:'Found'},{label:'Problem'},{label:'Action'},{label:'What it touched'}],
   rows:p.correctiveActions.map(a=>[inline(day(a.foundOn)+' · '+(KIND_TEXT[a.kind]??a.kind)+' · '+(TRIGGER_TEXT[a.trigger]??a.trigger)),
    [{text:a.title+'. ',strong:true},{text:a.problem}],inline(a.action+(a.source?' Source: '+a.source+'.':'')),
    inline((a.effect?a.effect+' ':'')+affectedText(a.affected)+'. Closed '+utc(a.closedAt)+'.')])},
  {type:'heading',level:2,text:'Performance'},
  {type:'list',items:[
   inline(p.benchmark?`Quality benchmark: ${p.benchmark.passed} of ${p.benchmark.total} reference genotypes answered as expected (${p.benchmark.accuracy}%), ${utc(p.qualityTakenAt)}.`:'Quality benchmark: not available.'),
   inline(`Validation study against MDT decisions: ${p.validationCases} ${p.validationCases===1?'case':'cases'} recorded.`),
   inline('Automated catalogue checks (Helios): '+(Object.entries(p.helios).map(([k,v])=>v+' '+k).join(', ')||'none')+'.')]},
  {type:'heading',level:2,text:'Reference data'},
  {type:'table',columns:[{label:'Source'},{label:'Checked or released'}],rows:p.references.map(r=>[inline(r.name),inline(r.checkedOn??'—')])},
  {type:'heading',level:2,text:'Market scan: equivalent CE-marked devices'},
  {type:'table',columns:[{label:'Product'},{label:'Status'},{label:'Why it is not equivalent'}],
   rows:p.marketScan.map(m=>[[{text:m.product,strong:true},{text:' · '+m.maker+' · '},...link('source',m.sourceUrl)],inline(m.regulatoryStatus),inline(m.whyNotEquivalent)])},
  {type:'heading',level:2,text:'Access'},
  {type:'paragraph',text:inline('Active accounts by role: '+(Object.entries(p.access.members).map(([k,v])=>v+' '+k).join(', ')||'none')+'. Accounts linked to neumDESK: '+p.access.neumdeskLinked+'.')},
  {type:'paragraph',tone:'muted',text:[{text:'Sources: '},...link('MDCG 2023-1','https://health.ec.europa.eu/system/files/2023-01/mdcg_2023-1_en.pdf'),{text:'; '},
   ...link('RD 192/2023 (BOE, consolidated)','https://www.boe.es/buscar/pdf/2023/BOE-A-2023-7416-consolidado.pdf'),{text:'.'}]},
 ];
 return {kind:'Regulatory pack',title:'Health-institution exemption: MDR Art. 5(5)',subtitle:'NeumuacFQ · draft for the institution to review',generatedAt:nowIso(),orientation:'landscape',
  meta:[{label:'Assembled',value:inline(utc(p.generatedAt))},{label:'Genotype rule',value:inline(p.rulesInForce.genotypeAnswer??'—')},{label:'Patient data',value:inline('None')}],
  blocks,filename:safeFilename('neumuacFQ-regulatory-pack-'+p.generatedAt.slice(0,10))};
}

export async function fetchRegulatoryPack(config:ReadOnlyConfig,session:Pick<AuthController,'getAccessToken'>,transport:typeof fetch=fetch):Promise<RegulatoryPack>{
 const token=await session.getAccessToken();
 if(!token)throw new RegulatoryPackError('forbidden','Sign in as a reviewer or administrator.');
 let r:Response;
 try{r=await transport(new URL('/rest/v1/rpc/nfq_regulatory_pack',config.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:'{}'});}
 catch{throw new RegulatoryPackError('unavailable','The regulatory pack could not be reached.');}
 const payload:unknown=await r.json().catch(()=>null);
 if(!r.ok){if(isObj(payload)&&payload.code==='42501')throw new RegulatoryPackError('forbidden','The regulatory pack is for reviewers and administrators.');
  throw new RegulatoryPackError('unavailable','The regulatory pack did not answer.');}
 return decodeRegulatoryPack(payload);
}
export function configuredRegulatoryPack(session:Pick<AuthController,'getAccessToken'>|null|undefined){
 if(!session)return null;const c=readConfigFromEnvironment();return c?()=>fetchRegulatoryPack(c,session):null;
}

// Where each decision comes from and how old that information is (public.nfq_source_freshness).
// The date of the information itself comes first (the revision of the product information, the
// financing agreement, the year of a study); the date the platform last checked it comes second,
// with a warning once that check is overdue.
import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import {REGIMEN_SHORT,type RegimenId} from './genotypeAnswer';

export type SourceRole='eu'|'us'|'sns'|'ch';
export type SourceKind='regulatory'|'financing'|'database'|'publication'|'guidance'|'law';
export interface SourceFreshness{
 readonly key:string;readonly title:string;readonly issuer:string;readonly kind:SourceKind;readonly url:string;
 readonly revision:string|null;readonly issuedOn:string|null;readonly issuedYear:number;readonly issuedText:string;
 readonly checkedOn:string;readonly recheckDays:number;readonly overdue:boolean;
 readonly regimenId:RegimenId|null;readonly role:SourceRole|null;
 /** A newer revision found by the nightly watch and not yet reviewed against the rule data. */
 readonly pending:{readonly value:string;readonly issuedOn:string|null}|null;
}
export interface Freshness{readonly all:readonly SourceFreshness[];readonly byKey:ReadonlyMap<string,SourceFreshness>;get(regimen:RegimenId,role:SourceRole):SourceFreshness|undefined;}

const KINDS:readonly SourceKind[]=['regulatory','financing','database','publication','guidance','law'];
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const str=(v:unknown,max=300)=>typeof v==='string'&&v.length>0&&v.length<=max?v:null;
const isoDate=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))?v:null;

export function decodeFreshness(raw:unknown):Freshness{
 if(!Array.isArray(raw))throw new Error('The source dates could not be verified.');
 const all:SourceFreshness[]=[];
 for(const r of raw){
  if(!isObj(r))continue;
  const key=str(r.key,60),title=str(r.title,200),issuer=str(r.issuer,120),url=str(r.url,400),issuedText=str(r.issuedText,120),checkedOn=isoDate(r.checkedOn);
  const kind=KINDS.includes(r.kind as SourceKind)?r.kind as SourceKind:null;
  const year=typeof r.issuedYear==='number'&&Number.isInteger(r.issuedYear)&&r.issuedYear>=1990&&r.issuedYear<=2100?r.issuedYear:null;
  const days=typeof r.recheckDays==='number'&&Number.isInteger(r.recheckDays)&&r.recheckDays>0?r.recheckDays:null;
  if(!key||!title||!issuer||!url||!url.startsWith('https://')||!issuedText||!checkedOn||!kind||year===null||days===null||typeof r.overdue!=='boolean')continue;
  const regimenId=typeof r.regimenId==='string'&&r.regimenId in REGIMEN_SHORT?r.regimenId as RegimenId:null;
  const role=r.role==='eu'||r.role==='us'||r.role==='sns'||r.role==='ch'?r.role:null;
  const pv=isObj(r.pending)?str(r.pending.value,80):null;
  const pending=pv&&isObj(r.pending)?Object.freeze({value:pv,issuedOn:isoDate(r.pending.issuedOn)}):null;
  all.push(Object.freeze({key,title,issuer,kind,url,revision:str(r.revision,80),issuedOn:isoDate(r.issuedOn),issuedYear:year,issuedText,
   checkedOn,recheckDays:days,overdue:r.overdue,regimenId,role,pending}));
 }
 if(!all.length)throw new Error('The source dates could not be verified.');
 const byKey=new Map(all.map(s=>[s.key,s]));
 const byPair=new Map(all.filter(s=>s.regimenId&&s.role).map(s=>[s.regimenId+':'+s.role,s]));
 return Object.freeze({all:Object.freeze(all),byKey,get:(g:RegimenId,role:SourceRole)=>byPair.get(g+':'+role)});
}

const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function dayText(iso:string):string{const [y,m,d]=iso.split('-').map(Number);return d+' '+MONTHS[(m??1)-1]+' '+y;}

const MONTHS_ES:Record<string,string>={Jan:'ene',Feb:'feb',Mar:'mar',Apr:'abr',May:'may',Jun:'jun',Jul:'jul',Aug:'ago',Sep:'sept',Oct:'oct',Nov:'nov',Dec:'dic'};
const es=(t:string)=>t.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g,m=>MONTHS_ES[m]??m)
 .replace(/^revised /,'revisada el ').replace(/^agreed /,'acordado el ').replace(/^published online /,'publicado en línea el ').replace(/^published /,'publicado en ')
 .replace(/^label of (\d{4}) \(supplement (\d+)\)/,'ficha de $1 (suplemento $2)').replace(/^label of /,'ficha de ').replace(/^release of /,'versión del ')
 .replace(/^valid from /,'vigente desde el ').replace(/^snapshot of /,'copia del ').replace(/^current label \(Drugs@FDA\)/,'ficha vigente (Drugs@FDA)').replace(/^in force since (\d{4}) \(consolidated\)/,'en vigor desde $1 (texto consolidado)');
/** The same line in Spanish: issuer · date of the information (revision) · date consulted. */
export function freshnessTextEs(s:SourceFreshness):string{
 const rev=s.revision&&!s.issuedText.includes(s.revision)&&!s.issuedText.includes('(')?' ('+s.revision+')':'';
 const newer=s.pending?' · hay una revisión más reciente ('+(s.pending.issuedOn?es(dayText(s.pending.issuedOn)):s.pending.value)+'), en revisión':'';
 return s.issuer+' · '+es(s.issuedText)+rev+' · consultado el '+es(dayText(s.checkedOn))+(s.overdue?' · revisión pendiente':'')+newer;
}
/** One line, the same on the page and in the PDF: issuer · information date (revision) · checked date. */
export function freshnessText(s:SourceFreshness):string{
 // The revision is added unless the date text already names it ("label of 2024 (supplement 018)").
 const rev=s.revision&&!s.issuedText.includes(s.revision)&&!s.issuedText.includes('(')?' ('+s.revision+')':'';
 const newer=s.pending?' · newer revision found ('+(s.pending.issuedOn?dayText(s.pending.issuedOn):s.pending.value)+'), under review':'';
 return s.issuer+' · '+s.issuedText+rev+' · checked '+dayText(s.checkedOn)+(s.overdue?' · recheck overdue':'')+newer;
}

export async function fetchFreshness(config:ReadOnlyConfig,signal?:AbortSignal,transport:typeof fetch=fetch):Promise<Freshness>{
 const url=new URL('/rest/v1/rpc/nfq_source_freshness',config.endpoint);
 const r=await transport(url.toString(),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:signal??null,
  headers:{apikey:config.publishableKey,Authorization:'Bearer '+config.publishableKey,Accept:'application/json'}});
 if(!r.ok)throw new Error('The source dates are unavailable.');
 return decodeFreshness(await r.json());
}
export function configuredFreshness(){const c=readConfigFromEnvironment();return c?(signal?:AbortSignal)=>fetchFreshness(c,signal):null;}

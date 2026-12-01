import {readConfigFromEnvironment,type ReadOnlyConfig} from './liveVariants';
import {authController} from './authSession';

/**
 * NFQ-006 — search logging for the curation loop (database function nfq_log_search).
 * Sends only the query text, the exact matched variant id (or none) and a random per-visit
 * id. No IP, location, name or institution. A signed-in member's searches carry their session token so the
 * database can attribute them (own history; administrators' test searches never count as real activity). The server also refuses queries without a digit,
 * so names are never stored; the client applies the same rule to avoid sending them at all.
 * Each query is sent at most once per visit; failures are silent (logging never blocks search).
 */
const SESSION_KEY='nfq-search-session-v1';
const LOGGABLE=/^(?=.*\d)[^@<{}\\]{2,80}$/;

export function loggableQuery(raw:string):string|null{
 const q=raw.trim().replace(/\s+/g,' ');
 return LOGGABLE.test(q)?q:null;
}

function newSessionId():string{
 const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);
 return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
export function searchSessionId(storage:Pick<Storage,'getItem'|'setItem'>|null=typeof sessionStorage!=='undefined'?sessionStorage:null):string{
 try{
  const existing=storage?.getItem(SESSION_KEY);
  if(existing&&/^[a-f0-9]{32}$/.test(existing))return existing;
  const id=newSessionId();storage?.setItem(SESSION_KEY,id);return id;
 }catch{return newSessionId();}
}

export interface SearchLogger{record(query:string,matchedVariantId:string|null):void}

type TokenSource=()=>Promise<string|null>;
const JWT=/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
export function createSearchLogger(config:ReadOnlyConfig,session:()=>string=()=>searchSessionId(),transport:typeof fetch=fetch,userToken:TokenSource=async()=>null):SearchLogger{
 const sent=new Set<string>();
 const endpoint=new URL('/rest/v1/rpc/nfq_log_search',config.endpoint).toString();
 return {
  record(query,matchedVariantId){
   const q=loggableQuery(query);
   if(!q)return;
   const id=matchedVariantId&&/^[1-9]\d{0,17}$/.test(matchedVariantId)?Number(matchedVariantId):null;
   const key=q.toLowerCase()+'|'+(id??'miss');
   if(sent.has(key))return;
   sent.add(key);
   const body=JSON.stringify({p_query:q,p_matched_variant_id:id,p_matched_field:null,p_session:session()});
   void userToken().catch(()=>null).then(t=>transport(endpoint,{method:'POST',credentials:'omit',cache:'no-store',keepalive:true,
    headers:{apikey:config.publishableKey,Authorization:'Bearer '+(t&&JWT.test(t)?t:config.publishableKey),'Content-Type':'application/json'},
    body})).catch(()=>undefined);
  },
 };
}

let shared:SearchLogger|null|undefined;
export function configuredSearchLogger():SearchLogger|null{
 if(shared===undefined){const c=readConfigFromEnvironment();
  shared=c?createSearchLogger(c,undefined,undefined,async()=>authController?.state.phase==='signed-in'?authController.getAccessToken():null):null;}
 return shared;
}

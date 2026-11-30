/**
 * Sign in with neumDESK. neumuacFQ sends the person to neumDESK with a one-time nonce; neumDESK,
 * where they are already signed in, asks them to confirm and returns a short-lived signed assertion
 * to /#/desk-callback. The edge function nfq-desk-signin verifies it and signs in the linked account.
 * Linking never grants a research role: roles stay with the administrator.
 */
import {readConfigFromEnvironment} from './liveVariants';

export const DESK_URL=(import.meta.env.VITE_NFQ_DESK_URL as string|undefined)?.replace(/\/+$/,'')||'https://desk.neumact.org';
const KEY='nfq.desk.nonce';
export type DeskMode='signin'|'connect';
export type DeskOutcome='signed_in'|'linked'|'no_account'|'linked_elsewhere'|'account_has_other_link'|'invalid_assertion'|'assertion_reused'|'not_configured'|'nonce_mismatch'|'error';
export interface DeskResult{readonly outcome:DeskOutcome;readonly tokenHash?:string;readonly email?:string;readonly deskEmail?:string;readonly deskName?:string}

function nonce():string{const b=new Uint8Array(24);crypto.getRandomValues(b);return btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
/** The neumDESK address that asks the person to confirm; the nonce is kept for this tab only. */
export function deskStartUrl(mode:DeskMode,storage:Pick<Storage,'setItem'>=sessionStorage,returnTo=location.origin+location.pathname):string{
 const n=nonce();storage.setItem(KEY,JSON.stringify({n,mode,at:Date.now()}));
 const u=new URL(DESK_URL+'/');u.searchParams.set('fq',n);u.searchParams.set('fq_mode',mode);u.searchParams.set('fq_return',returnTo.replace(/#.*$/,''));
 return u.toString();
}
/** The stored nonce, once: valid for 10 minutes and removed when read. */
export function takeNonce(storage:Pick<Storage,'getItem'|'removeItem'>=sessionStorage,now=Date.now()):{n:string;mode:DeskMode}|null{
 const raw=storage.getItem(KEY);storage.removeItem(KEY);
 try{const v=JSON.parse(raw??'null');if(v&&typeof v.n==='string'&&(v.mode==='signin'||v.mode==='connect')&&now-Number(v.at)<600000)return {n:v.n,mode:v.mode};}catch{/* ignore */}
 return null;
}
const OUTCOMES:readonly DeskOutcome[]=['signed_in','linked','no_account','linked_elsewhere','account_has_other_link','invalid_assertion','assertion_reused','not_configured','error'];
export async function redeemAssertion(assertion:string,n:string,accessToken:string|null,transport:typeof fetch=fetch):Promise<DeskResult>{
 const cfg=readConfigFromEnvironment();if(!cfg)return {outcome:'error'};
 let r:Response;
 try{r=await transport(new URL('/functions/v1/nfq-desk-signin',cfg.endpoint).toString(),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
  headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+(accessToken??cfg.publishableKey),'Content-Type':'application/json'},body:JSON.stringify({assertion,nonce:n})});}
 catch{return {outcome:'error'};}
 const p:unknown=await r.json().catch(()=>null);
 const o=typeof p==='object'&&p!==null?p as Record<string,unknown>:{};
 const outcome=OUTCOMES.includes(o.outcome as DeskOutcome)?o.outcome as DeskOutcome:'error';
 const str=(v:unknown)=>typeof v==='string'&&v.length<=320?v:undefined;
 return {outcome,...(str(o.tokenHash)?{tokenHash:str(o.tokenHash)}:{}),...(str(o.email)?{email:str(o.email)}:{}),
  ...(str(o.deskEmail)?{deskEmail:str(o.deskEmail)}:{}),...(str(o.deskName)?{deskName:str(o.deskName)}:{})};
}
export const OUTCOME_TEXT:Readonly<Record<DeskOutcome,string>>=Object.freeze({
 signed_in:'Signed in with neumDESK.',linked:'Your neumDESK account is now connected.',
 no_account:'There is no neumuacFQ account for this neumDESK user yet. Ask for access below; the administrator decides what you can do.',
 linked_elsewhere:'This neumDESK user is connected to a different neumuacFQ account.',
 account_has_other_link:'This neumuacFQ account is already connected to another neumDESK user. Disconnect it first.',
 invalid_assertion:'The neumDESK confirmation could not be verified or has expired. Start again.',
 assertion_reused:'This neumDESK confirmation was already used. Start again.',
 not_configured:'Sign-in with neumDESK is not switched on yet.',
 nonce_mismatch:'This confirmation was not started from this browser tab. Start again.',
 error:'neumDESK sign-in could not be completed. Try again.'});

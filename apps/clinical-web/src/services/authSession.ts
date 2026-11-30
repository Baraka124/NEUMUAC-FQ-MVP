import {createClient, type Session, type SupabaseClient} from '@supabase/supabase-js';
import {reactive, readonly} from 'vue';
import {readConfigFromEnvironment, validateReadOnlyConfig, type ReadSessionProvider} from './liveVariants';
import {validActivationPassword,type InvitationTokens} from '../domain/invitationReturn';

export type AuthPhase='checking'|'signed-out'|'signed-in'|'error';
export interface AuthView {
  phase: AuthPhase;
  email: string | null;
  /** Signed-in identity for ownership-scoped membership reads, never an authorization claim. */
  userId: string | null;
  message: string | null;
}
export type AuthPort = Pick<SupabaseClient['auth'], 'getSession' | 'signInWithPassword' | 'signOut' | 'onAuthStateChange' | 'setSession' | 'updateUser' | 'resetPasswordForEmail'> & Partial<Pick<SupabaseClient['auth'],'verifyOtp'>>;

function verifiedUserId(session:Session|null):string|null {
  const id=session?.user?.id;
  return typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)?id:null;
}
function verifiedEmail(session:Session|null):string|null {
  return typeof session?.user?.email==='string' ? session.user.email : null;
}
/** Client session drives UI state only. Supabase REST and RLS must verify access. */
export function createAuthController(auth:AuthPort) {
  const state=reactive<AuthView>({phase:'checking',email:null,userId:null,message:null});
  let sequence=0;
  function applySession(session:Session|null):void {
    state.phase=session?.access_token?'signed-in':'signed-out';
    state.email=session?.access_token?verifiedEmail(session):null;
    state.userId=session?.access_token?verifiedUserId(session):null;
    state.message=null;
  }
  auth.onAuthStateChange((_event,session)=>{
    ++sequence;
    applySession(session);
  });
  return {
    state:readonly(state),
    async initialize():Promise<void>{
      const current=sequence;
      try {
        const {data,error}=await auth.getSession();
        if(current!==sequence)return;
        if(error){state.phase='error';state.message='The authentication session could not be restored.';return;}
        applySession(data.session);
      }catch{
        if(current===sequence){state.phase='error';state.message='Authentication is currently unavailable.';}
      }
    },
    async requestPasswordRecovery(email:string):Promise<boolean>{
      const address=email.trim().toLowerCase();
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)||address.length>254)return false;
      try{
        const {error}=await auth.resetPasswordForEmail(address,{redirectTo:'https://fq.neumact.org'});
        // Avoid disclosing whether an email address belongs to a research account.
        return !error;
      }catch{return false;}
    },
    async establishInvitation(tokens:InvitationTokens):Promise<boolean>{
      state.message=null;
      try{
        const {data,error}=await auth.setSession({access_token:tokens.accessToken,refresh_token:tokens.refreshToken});
        if(error||!data.session?.access_token||!verifiedUserId(data.session)){
          state.message='The invitation link is expired or could not be verified. Request a new invitation.';
          return false;
        }
        applySession(data.session);
        return true;
      }catch{
        state.message='The invitation could not be verified. Request a new invitation.';
        return false;
      }
    },
    async chooseInvitationPassword(password:string):Promise<boolean>{
      if(!validActivationPassword(password)||state.phase!=='signed-in'||!state.userId){
        state.message='A verified invitation and a password of at least 12 characters are required.';
        return false;
      }
      const subject=state.userId;
      try{
        const {data,error}=await auth.updateUser({password});
        if(state.phase!=='signed-in'||state.userId!==subject){
          state.message='The account changed during activation. Sign in again.';
          return false;
        }
        if(error||!data.user||data.user.id!==subject){
          state.message='Password setup was not confirmed. Request a new invitation if the link expired.';
          return false;
        }
        state.message=null;
        return true;
      }catch{
        state.message='Password setup could not be confirmed. Try again before leaving this page.';
        return false;
      }
    },
    async signIn(email:string,password:string):Promise<boolean>{
      if(!email.trim()||!password)return false;
      state.message=null;
      try {
        const {data,error}=await auth.signInWithPassword({email:email.trim(),password});
        if(error||!data.session){state.message='Sign-in failed. Check your credentials and account access.';return false;}
        applySession(data.session);
        return true;
      }catch{
        state.message='Sign-in could not be completed. Please try again.';
        return false;
      }
    },
    /** One-time sign-in token issued by the server after a verified neumDESK assertion. */
    async signInWithOneTimeToken(tokenHash:string):Promise<boolean>{
      state.message=null;
      if(!auth.verifyOtp||!/^[A-Za-z0-9_-]{16,200}$/.test(tokenHash))return false;
      try{
        const {data,error}=await auth.verifyOtp({token_hash:tokenHash,type:'magiclink'});
        if(error||!data.session){state.message='The neumDESK sign-in could not be completed. Try again.';return false;}
        applySession(data.session);
        return true;
      }catch{state.message='The neumDESK sign-in could not be completed. Try again.';return false;}
    },
    async signOut():Promise<boolean>{
      // Clear visible data before waiting for any network response.
      ++sequence;
      applySession(null);
      try {
        const {error}=await auth.signOut({scope:'local'});
        if(error){state.message='Local session ended. Remote sign-out could not be confirmed.';return false;}
        return true;
      }catch{
        state.message='Local session ended. Remote sign-out could not be confirmed.';
        return false;
      }
    },
    async getAccessToken():Promise<string|null>{
      // Do not promote a session fetched before sign-out or account switch.
      // UI sessions grant no permissions; the server independently verifies JWT
      // and its active session before returning private scientific records.
      if(state.phase!=='signed-in')return null;
      const requestSequence=sequence;
      try {
        const {data,error}=await auth.getSession();
        if(requestSequence!==sequence||state.phase!=='signed-in')return null;
        if(error||!data.session?.access_token){++sequence;applySession(null);return null;}
        // Reject a session that no longer belongs to the account shown in the UI.
        // The database still enforces authorization through JWT and RLS.
        const fetchedUserId=verifiedUserId(data.session);
        if(!fetchedUserId||!state.userId||fetchedUserId!==state.userId){
          ++sequence;applySession(null);
          return null;
        }
        return data.session.access_token;
      }catch{return null;}
    }
  };
}
export type AuthController=ReturnType<typeof createAuthController>;

function configureAuth():AuthController|null {
  const cfg=readConfigFromEnvironment();
  // Signing in grants a session for authorized staff operations; public catalog
  // reads can remain anonymous independently of the authentication controller.
  if(!cfg)return null;
  try {validateReadOnlyConfig(cfg);} catch {return null;}
  const client=createClient(cfg.endpoint,cfg.publishableKey,{
    auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}
  });
  return createAuthController(client.auth);
}
export const authController=configureAuth();
export const authSessionProvider:ReadSessionProvider|undefined=authController??undefined;

<script setup lang="ts">
// Account card: connect this neumuacFQ account to neumDESK (one sign-in for both), or disconnect.
import {onMounted,ref} from 'vue';
import {authController} from '../services/authSession';
import {readConfigFromEnvironment} from '../services/liveVariants';
import {deskStartUrl} from '../services/deskSignIn';

const cfg=readConfigFromEnvironment();
const status=ref<{linked:boolean;deskEmail?:string;linkedAt?:string}|null>(null);
const busy=ref(false);
async function call(fn:string,method:'GET'|'POST'){
 const token=authController?await authController.getAccessToken():null;if(!cfg||!token)return null;
 const r=await fetch(new URL('/rest/v1/rpc/'+fn,cfg.endpoint).toString(),{method,credentials:'omit',cache:'no-store',
  headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+token,Accept:'application/json',...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:'{}'}:{})});
 return r.ok?r.json():null;
}
async function load(){const p=await call('nfq_desk_link_status','GET').catch(()=>null);status.value=p&&typeof p.linked==='boolean'?p:{linked:false};}
onMounted(load);
function connect(){location.href=deskStartUrl('connect');}
async function disconnect(){busy.value=true;await call('nfq_desk_unlink','POST').catch(()=>null);busy.value=false;await load();}
</script>

<template>
 <section class="nfq-desk-connect" data-testid="desk-connect" aria-labelledby="nfq-desk-connect-title">
  <h2 id="nfq-desk-connect-title">neumDESK</h2>
  <template v-if="status?.linked">
   <p>Connected to <strong>{{status.deskEmail}}</strong>. You can sign in here with neumDESK. Your research role is still the one an administrator gave you.</p>
   <button type="button" :disabled="busy" @click="disconnect">Disconnect</button>
  </template>
  <template v-else-if="status">
   <p>Use your neumDESK sign-in here too. Connecting changes no permission: research roles are still given by an administrator.</p>
   <button type="button" class="primary" data-testid="desk-connect-start" @click="connect">Connect my neumDESK</button>
  </template>
 </section>
</template>
<style scoped>
.nfq-desk-connect{border:1px solid var(--nfq-line);border-radius:12px;background:var(--nfq-paper);padding:16px 18px;margin:16px 0}
.nfq-desk-connect h2{margin:0 0 6px;font-size:16px}
.nfq-desk-connect p{margin:0 0 10px;font-size:13.5px;color:var(--nfq-ink-2)}
.nfq-desk-connect button{font:inherit;font-weight:600;min-height:40px;padding:6px 14px;border-radius:8px;border:1px solid var(--nfq-line-strong);background:transparent;color:var(--nfq-ink);cursor:pointer}
.nfq-desk-connect button.primary{border-color:var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent)}
</style>

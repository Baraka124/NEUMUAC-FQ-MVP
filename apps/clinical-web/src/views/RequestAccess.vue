<script setup lang="ts">
// Public access request for researchers outside the department. Grants nothing:
// an administrator reviews it, and approval arrives as an emailed invitation.
import {computed,nextTick,reactive,ref} from 'vue';
import {RouterLink,useRoute} from 'vue-router';
import {locale} from '../i18n';
import {AccessRequestError,configuredAccessRequestSubmit,PURPOSE_MAX,validateAccessRequest,type AccessRequestInput,type Capability} from '../services/accessRequests';
import {track} from '../services/usage';
import EntrySplit from '../components/EntrySplit.vue';

const submit=configuredAccessRequestSubmit();
const es=computed(()=>locale.value==='es');
const T=computed(()=>es.value?{
 eyebrow:'INVESTIGACIÓN CFTR · SOLICITUD DE ACCESO',title:'Solicitar acceso',
 lead:'Para investigadores fuera del Servicio de Neumología del CHUAC. Un administrador revisa cada solicitud; si se aprueba, recibirás una invitación por correo.',
 name:'Nombre completo',email:'Correo institucional',institution:'Institución',position:'Cargo',country:'País',orcid:'ORCID iD',
 capability:'Qué necesitas hacer',purpose:'Propósito de investigación',purposeHint:'Proyecto, pregunta de investigación o uso previsto.',
 optional:'opcional',send:'Enviar solicitud',sending:'Enviando…',
 privacy:'Usamos estos datos solo para decidir sobre tu solicitud y, si se aprueba, para crear tu cuenta. Las solicitudes rechazadas se eliminan a los 180 días.',
 done:'Solicitud recibida',doneText:'Si se aprueba, recibirás una invitación en el correo indicado. No necesitas hacer nada más.',
 back:'Volver al inicio',signin:'¿Ya tienes cuenta? Iniciar sesión',offline:'El servicio de solicitudes no está configurado.',
 caps:{read:'Consultar y exportar',contribute:'Proponer correcciones',review:'Revisión científica'} as Record<Capability,string>,
 capNote:'Los permisos los asigna un administrador; la solicitud no los concede.',
 steps:[{t:'Envías esta solicitud',d:'Nombre, institución y para qué necesitas la cuenta.'},{t:'Un administrador la revisa',d:'La solicitud no concede permisos por sí sola.'},{t:'Recibes una invitación',d:'Si se aprueba, llega a tu correo y eliges tu contraseña.'}]
}:{
 eyebrow:'CFTR RESEARCH · ACCESS REQUEST',title:'Request access',
 lead:'For researchers outside the CHUAC Pulmonology Department. An administrator reviews every request; if approved, you will receive an invitation by email.',
 name:'Full name',email:'Institutional email',institution:'Institution',position:'Position',country:'Country',orcid:'ORCID iD',
 capability:'What you need to do',purpose:'Research purpose',purposeHint:'Project, research question or intended use.',
 optional:'optional',send:'Send request',sending:'Sending…',
 privacy:'We use these details only to decide on your request and, if approved, to create your account. Declined requests are deleted after 180 days.',
 done:'Request received',doneText:'If it is approved, an invitation will arrive at the address you gave. There is nothing else you need to do.',
 back:'Back to home',signin:'Already have an account? Sign in',offline:'The request service is not configured.',
 caps:{read:'Read and export',contribute:'Propose corrections',review:'Scientific review'} as Record<Capability,string>,
 capNote:'Permissions are assigned by an administrator; a request does not grant them.',
 steps:[{t:'You send this request',d:'Your name, institution and what you need the account for.'},{t:'An administrator reviews it',d:'A request grants no permissions by itself.'},{t:'You receive an invitation',d:'If approved, it arrives by email and you choose your password.'}]
});
const prefill=String(useRoute().query.email??'');
const form=reactive({fullName:'',email:/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(prefill)?prefill:'',institution:'',position:'',country:'',orcid:'',capability:'read' as Capability,purpose:'',website:''});
const errors=ref<Partial<Record<keyof AccessRequestInput,string>>>({});
const state=ref<'editing'|'sending'|'done'>('editing');
const message=ref('');
async function send(){
 const input:AccessRequestInput={...form,language:es.value?'es':'en'};
 errors.value=validateAccessRequest(input);message.value='';
 if(Object.keys(errors.value).length){await nextTick();document.querySelector<HTMLElement>('[data-testid="request-access"] [aria-invalid="true"]')?.focus();return;}
 if(!submit){message.value=T.value.offline;return;}
 state.value='sending';
 try{await submit(input);state.value='done';track('access_request',{route:'/request-access',props:{capability:form.capability}});}
 catch(e){state.value='editing';message.value=e instanceof AccessRequestError?e.message:T.value.offline;}
}
</script>

<template>
 <EntrySplit wide labelledby="nfq-ra-title" :back-label="T.back">
  <template #context>
   <p class="nfq-signin-eyebrow">{{T.eyebrow}}</p>
   <h2 id="nfq-ra-title">{{T.title}}</h2>
   <p class="nfq-s3-lead">{{T.lead}}</p>
   <ol class="nfq-s3-adds">
    <li v-for="(x,i) in T.steps" :key="x.t"><span class="nfq-s3-n" aria-hidden="true">0{{i+1}}</span><div><strong>{{x.t}}</strong><p>{{x.d}}</p></div></li>
   </ol>
   <p class="nfq-s3-open"><RouterLink to="/sign-in">{{T.signin}} <span aria-hidden="true">→</span></RouterLink></p>
  </template>
 <section class="nfq-login-card nfq-ra-card" data-testid="request-access">
  <div v-if="state==='done'" class="nfq-ra-done" role="status" data-testid="request-access-done">
   <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7.5 12.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
   <h3>{{T.done}}</h3><p>{{T.doneText}}</p>
   <RouterLink to="/">{{T.back}}</RouterLink>
  </div>
  <form v-else novalidate @submit.prevent="send">
   <div class="nfq-ra-grid">
    <div class="nfq-ra-field"><label :class="{bad:errors.fullName}"><span>{{T.name}}</span><input v-model="form.fullName" autocomplete="name" maxlength="120" :aria-invalid="!!errors.fullName" :aria-describedby="errors.fullName?'nfq-ra-err-fullName':undefined" required/></label><small v-if="errors.fullName" :id="'nfq-ra-err-fullName'" class="nfq-ra-err">{{errors.fullName}}</small></div>
    <div class="nfq-ra-field"><label :class="{bad:errors.email}"><span>{{T.email}}</span><input v-model="form.email" type="email" autocomplete="email" maxlength="254" :aria-invalid="!!errors.email" :aria-describedby="errors.email?'nfq-ra-err-email':undefined" required/></label><small v-if="errors.email" :id="'nfq-ra-err-email'" class="nfq-ra-err">{{errors.email}}</small></div>
    <div class="nfq-ra-field"><label :class="{bad:errors.institution}"><span>{{T.institution}}</span><input v-model="form.institution" autocomplete="organization" maxlength="160" :aria-invalid="!!errors.institution" :aria-describedby="errors.institution?'nfq-ra-err-institution':undefined" required/></label><small v-if="errors.institution" :id="'nfq-ra-err-institution'" class="nfq-ra-err">{{errors.institution}}</small></div>
    <div class="nfq-ra-field"><label><span>{{T.position}} <em>({{T.optional}})</em></span><input v-model="form.position" autocomplete="organization-title" maxlength="120"/></label></div>
    <div class="nfq-ra-field"><label><span>{{T.country}} <em>({{T.optional}})</em></span><input v-model="form.country" autocomplete="country-name" maxlength="80"/></label></div>
    <div class="nfq-ra-field"><label :class="{bad:errors.orcid}"><span>{{T.orcid}} <em>({{T.optional}})</em></span><input v-model="form.orcid" inputmode="numeric" placeholder="0000-0000-0000-0000" maxlength="19" :aria-invalid="!!errors.orcid" :aria-describedby="errors.orcid?'nfq-ra-err-orcid':undefined"/></label><small v-if="errors.orcid" :id="'nfq-ra-err-orcid'" class="nfq-ra-err">{{errors.orcid}}</small></div>
   </div>
   <fieldset class="nfq-ra-caps">
    <legend>{{T.capability}}</legend>
    <label v-for="c in (['read','contribute','review'] as Capability[])" :key="c" :class="{on:form.capability===c}"><input v-model="form.capability" type="radio" name="capability" :value="c"/>{{T.caps[c]}}</label>
    <small>{{T.capNote}}</small>
   </fieldset>
   <label class="nfq-ra-purpose" :class="{bad:errors.purpose}"><span>{{T.purpose}} <em>({{T.optional}})</em></span>
    <textarea v-model="form.purpose" rows="4" :maxlength="PURPOSE_MAX" :aria-invalid="!!errors.purpose" aria-describedby="nfq-ra-purpose-help" :placeholder="T.purposeHint"></textarea>
   </label>
   <small id="nfq-ra-purpose-help" class="nfq-ra-err" :class="{bad:errors.purpose}">{{errors.purpose??(form.purpose.trim().length+' / '+PURPOSE_MAX)}}</small>
   <!-- Spam trap: hidden from people and assistive technology. -->
   <div class="nfq-ra-trap" aria-hidden="true"><label>Website<input v-model="form.website" tabindex="-1" autocomplete="off"/></label></div>
   <p class="nfq-ra-privacy">{{T.privacy}}</p>
   <p v-if="message" role="alert" class="nfq-ra-alert">{{message}}</p>
   <button type="submit" class="nfq-ra-send" :disabled="state==='sending'" data-testid="request-access-send">{{state==='sending'?T.sending:T.send}}</button>
  </form>
 </section>
 </EntrySplit>
</template>

<style scoped>
.nfq-login-card.nfq-ra-card{max-width:620px;width:100%}
.nfq-ra-card form{width:100%;max-width:none}
.nfq-ra-purpose,.nfq-ra-purpose textarea,.nfq-ra-send{width:100%;box-sizing:border-box}
.nfq-ra-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 14px}
.nfq-ra-card input:not([type=radio]){width:100%;box-sizing:border-box;min-width:0}
.nfq-ra-card label{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:600;color:var(--nfq-ink-2)}
.nfq-ra-card em{font-style:normal;font-weight:400;color:var(--nfq-ink-3)}
.nfq-ra-card input:not([type=radio]),.nfq-ra-card textarea{font:inherit;font-size:14px;font-weight:400;min-height:42px;padding:9px 11px;border:1px solid var(--nfq-line-strong);border-radius:8px;background:var(--nfq-paper);color:var(--nfq-ink)}
.nfq-ra-card textarea{resize:vertical;min-height:96px}
.nfq-ra-card input:focus-visible,.nfq-ra-card textarea:focus-visible{outline:2px solid var(--nfq-brand);outline-offset:1px}
.nfq-ra-card label.bad input,.nfq-ra-card label.bad textarea{border-color:var(--nfq-danger,var(--nfq-warning))}
.nfq-ra-card small{font-weight:400;font-size:12px;color:var(--nfq-ink-3)}
.nfq-ra-field{display:flex;flex-direction:column}
.nfq-ra-err{display:block;margin-top:4px}
.nfq-ra-field label.bad+.nfq-ra-err,.nfq-ra-err.bad{color:var(--nfq-danger,var(--nfq-warning))}
.nfq-ra-caps{border:0;margin:16px 0 4px;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.nfq-ra-caps legend{font-size:13px;font-weight:600;color:var(--nfq-ink-2);margin-bottom:6px;padding:0}
.nfq-ra-caps label{flex-direction:row;align-items:center;gap:7px;min-height:40px;padding:6px 12px;border:1px solid var(--nfq-line-strong);border-radius:999px;cursor:pointer;font-weight:550}
.nfq-ra-caps label.on{border-color:var(--nfq-brand);color:var(--nfq-accent-text);background:var(--nfq-sunken)}
.nfq-ra-caps input{accent-color:var(--nfq-brand)}
.nfq-ra-caps small{flex-basis:100%}
.nfq-ra-purpose{margin-top:12px}
.nfq-ra-trap{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
.nfq-ra-privacy{font-size:12px;color:var(--nfq-ink-3);margin:12px 0 0}
.nfq-ra-alert{font-size:13px;color:var(--nfq-warning);margin:8px 0 0}
.nfq-ra-send{margin-top:14px;width:100%;min-height:44px;border-radius:8px;border:1px solid var(--nfq-brand);background:var(--nfq-brand);color:var(--nfq-on-accent);font:inherit;font-size:14px;font-weight:650;cursor:pointer}
.nfq-ra-send:disabled{opacity:.7;cursor:progress}
.nfq-ra-done{display:flex;flex-direction:column;align-items:flex-start;gap:6px;color:var(--nfq-ink)}
.nfq-ra-done svg{color:var(--nfq-brand)}
.nfq-ra-done h3{margin:4px 0 0;font-size:18px}
.nfq-ra-done p{margin:0;color:var(--nfq-ink-2);font-size:14px}
.nfq-ra-done a{margin-top:8px;color:var(--nfq-accent-text);font-weight:600}
@media (max-width:900px){
 .nfq-signin-stage.nfq-ra-stage{display:block;max-width:620px}
 .nfq-signin-context.nfq-ra-context{display:block;margin-bottom:20px}
 .nfq-signin-context.nfq-ra-context h2{font-size:30px}
}
@media (max-width:640px){.nfq-ra-grid{grid-template-columns:1fr}}
</style>

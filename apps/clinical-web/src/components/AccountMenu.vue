<script setup lang="ts">
// Signed-in account chip: initials on a teal ring; the menu holds the profile link and sign-out,
// so the header carries one compact control instead of a profile card plus a separate button.
import {computed,nextTick,onBeforeUnmount,ref} from 'vue';
import {RouterLink} from 'vue-router';
const props=defineProps<{email:string|null;summary:string;profileTo:unknown;profileLabel:string;openLabel:string;signOutLabel:string}>();
const emit=defineEmits<{signOut:[]}>();
const open=ref(false);
const root=ref<HTMLElement|null>(null);
const trigger=ref<HTMLButtonElement|null>(null);
const menu=ref<HTMLElement|null>(null);
const initials=computed(()=>{
 const local=(props.email??'').split('@')[0]??'';
 const parts=local.split(/[._-]+/).filter(Boolean);
 const letters=parts.length>1?parts[0]![0]!+parts[1]![0]!:local.slice(0,2);
 return (letters||'FQ').toUpperCase();
});
function onDocument(e:Event){if(root.value&&!root.value.contains(e.target as Node))close(false);}
async function toggle(){
 open.value=!open.value;
 if(open.value){document.addEventListener('pointerdown',onDocument);await nextTick();menu.value?.querySelector<HTMLElement>('a,button')?.focus();}
 else document.removeEventListener('pointerdown',onDocument);
}
function close(refocus=true){
 if(!open.value)return;open.value=false;document.removeEventListener('pointerdown',onDocument);
 if(refocus)trigger.value?.focus();
}
onBeforeUnmount(()=>document.removeEventListener('pointerdown',onDocument));
</script>

<template>
 <div ref="root" class="nfq-account" @keydown.esc.stop="close()">
  <button ref="trigger" type="button" class="nfq-account-chip" data-testid="nfq-account-chip"
   :aria-label="openLabel" :aria-expanded="open" aria-haspopup="menu" aria-controls="nfq-account-menu" @click="toggle">
   <span class="nfq-account-initials" aria-hidden="true">{{initials}}</span>
   <svg class="nfq-account-caret" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
  </button>
  <div v-show="open" id="nfq-account-menu" ref="menu" class="nfq-account-menu" role="menu" :aria-label="openLabel">
   <div class="nfq-account-who" role="presentation">
    <span class="nfq-account-initials is-large" aria-hidden="true">{{initials}}</span>
    <span><strong>{{email||profileLabel}}</strong><small>{{summary}}</small></span>
   </div>
   <RouterLink role="menuitem" class="nfq-account-item" :to="profileTo as never" @click="close(false)">
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a8 8 0 0 1 16 0v1"/></svg>{{profileLabel}}
   </RouterLink>
   <button role="menuitem" type="button" class="nfq-account-item" data-testid="nfq-account-signout" @click="close(false);emit('signOut')">
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="M13 8l4 4-4 4M8 12h9"/></svg>{{signOutLabel}}
   </button>
  </div>
 </div>
</template>

<style scoped>
.nfq-account{position:relative;display:inline-flex}
.nfq-account-chip{display:inline-flex;align-items:center;gap:5px;height:36px;padding:0 8px 0 3px;border:1px solid var(--nfq-line-strong);border-radius:999px;background:transparent;color:var(--nfq-ink-2);cursor:pointer;font:inherit}
.nfq-account-chip:hover,.nfq-account-chip[aria-expanded="true"]{background:var(--nfq-hover)}
.nfq-account-chip:focus-visible,.nfq-account-item:focus-visible{outline:2px solid var(--nfq-focus);outline-offset:2px}
.nfq-account-initials{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--nfq-hero);color:var(--nfq-hero-text);box-shadow:inset 0 0 0 1.5px var(--nfq-beta-ink);font-size:11px;font-weight:700;letter-spacing:.04em}
.nfq-account-initials.is-large{width:36px;height:36px;font-size:13px;flex:none}
.nfq-account-menu{position:absolute;top:calc(100% + 8px);right:0;z-index:60;min-width:248px;max-width:min(320px,calc(100vw - 24px));padding:6px;border:1px solid var(--nfq-line);border-radius:10px;background:var(--nfq-paper);box-shadow:var(--nfq-menu-shadow);text-align:left;white-space:normal}
.nfq-account-who{display:flex;align-items:center;gap:10px;padding:8px 8px 10px;margin-bottom:4px;border-bottom:1px solid var(--nfq-line)}
.nfq-account-who>span:last-child{display:grid;gap:2px;min-width:0}
.nfq-account-who strong{font-size:13px;color:var(--nfq-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nfq-account-who small{font-size:11.5px;color:var(--nfq-ink-3)}
.nfq-account-item{display:flex;align-items:center;gap:10px;width:100%;min-height:38px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:var(--nfq-ink-2);font:inherit;font-size:13px;font-weight:560;text-decoration:none;cursor:pointer}
.nfq-account-item:hover{background:var(--nfq-hover);color:var(--nfq-ink)}
@media (max-width:760px){.nfq-account-caret{display:none}.nfq-account-chip{padding:0 3px;height:40px;width:40px;justify-content:center}.nfq-account-initials{width:30px;height:30px}}
</style>

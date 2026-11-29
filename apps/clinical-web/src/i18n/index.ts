import {computed,ref} from 'vue';
import {messages,type MessageKey} from './messages';

/**
 * NFQ-039 — Spanish/English interface (the original had an ES/EN toggle).
 * Choice order: the user's stored choice, then the browser language (es-* → Spanish,
 * otherwise English). Dependency-free; both dictionaries must define the same keys
 * (enforced by i18n.test.ts). Server data (variant names, sources) is never translated.
 */
export type Locale='es'|'en';
export const LOCALE_STORAGE_KEY='nfq-locale-v1';
export const LOCALES:readonly Locale[]=['es','en'];

function initialLocale():Locale{
 try{const stored=localStorage.getItem(LOCALE_STORAGE_KEY);if(stored==='es'||stored==='en')return stored;}catch{/* storage unavailable */}
 const nav=typeof navigator!=='undefined'?(navigator.languages?.[0]??navigator.language??''):'';
 return nav.toLowerCase().startsWith('es')?'es':'en';
}

export const locale=ref<Locale>(initialLocale());
applyDocumentLanguage(locale.value);

function applyDocumentLanguage(l:Locale){if(typeof document!=='undefined')document.documentElement.lang=l;}

export function setLocale(l:Locale){
 locale.value=l;applyDocumentLanguage(l);
 try{localStorage.setItem(LOCALE_STORAGE_KEY,l);}catch{/* storage unavailable */}
}

/** Translate a key; {name} placeholders are filled from params. Falls back to English. */
export function t(key:MessageKey,params?:Record<string,string|number>):string{
 const text=messages[locale.value][key]??messages.en[key]??key;
 return params?text.replace(/\{(\w+)\}/g,(m,k:string)=>k in params?String(params[k]):m):text;
}

export function dateTime(value:Date|string,style:'medium'|'long'='medium'):string{
 return new Date(value).toLocaleString(locale.value==='es'?'es-ES':'en-GB',{dateStyle:style,timeStyle:'short'});
}

export const isSpanish=computed(()=>locale.value==='es');

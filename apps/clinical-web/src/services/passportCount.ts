// The number of change passports awaiting review, for the badge in the navigation. Loaded only
// for reviewers and administrators; anyone else sees no badge.
import {ref} from 'vue';
import {authController} from './authSession';
import {configuredChangePassports} from './changePassports';

export const openPassports=ref<number|null>(null);
const api=configuredChangePassports(authController);
export async function refreshPassportCount(){
 if(!api){openPassports.value=null;return;}
 try{openPassports.value=(await api.list()).open;}catch{openPassports.value=null;}
}
export function clearPassportCount(){openPassports.value=null;}

// What awaits review on What's changed (draft passports and open source alerts), for the badge in
// the navigation. Loaded only for reviewers and administrators; anyone else sees no badge.
import {ref} from 'vue';
import {authController} from './authSession';
import {configuredChangePassports} from './changePassports';
import {configuredSourceAlerts} from './sourceAlerts';

export const openPassports=ref<number|null>(null);
const api=configuredChangePassports(authController);
const alerts=configuredSourceAlerts(authController);
export async function refreshPassportCount(){
 if(!api){openPassports.value=null;return;}
 try{
  const [p,a]=await Promise.all([api.list(),alerts?alerts.list().catch(()=>null):Promise.resolve(null)]);
  openPassports.value=p.open+(a?.open??0);
 }catch{openPassports.value=null;}
}
export function clearPassportCount(){openPassports.value=null;}

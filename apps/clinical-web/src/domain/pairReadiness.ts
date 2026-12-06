/** Pair data readiness, separate from the two restored variant identities. */
export type PairReadiness='loading'|'ready'|'error'|'unavailable';
const ES:Readonly<Record<PairReadiness,string>>={ready:'Comparación de los cinco tratamientos lista',loading:'Cargando la comparación de los cinco tratamientos…',error:'Falló la comparación de tratamientos · Reintente en los resultados',unavailable:'Comparación de tratamientos no disponible para esta pareja'};
export function pairReadinessText(state:PairReadiness,lang:'en'|'es'='en'):string{
 if(lang==='es')return ES[state];
 switch(state){
  case 'ready':return 'Five-regimen comparison ready';
  case 'loading':return 'Loading five-regimen comparison…';
  case 'error':return 'Therapy comparison failed · Retry in results';
  case 'unavailable':return 'Therapy comparison unavailable for this pair';
 }
}

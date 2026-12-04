import {describe,expect,it,vi} from 'vitest';
import {changeLine,closeSourceAlert,decodeSourceAlerts} from './sourceAlerts';

const KALYDECO={id:3,foundAt:'2026-12-04T21:07:35Z',sourceKey:'ema_kalydeco',sourceTitle:'Kalydeco product information (EU)',kind:'revised',
 title:'Kalydeco product information (EU) has a new revision',was:'WS2551',now:'PSUR/0000344411',issuedOn:'2026-12-02',
 url:'https://www.ema.europa.eu/en/medicines/human/EPAR/kalydeco',detail:'EMA lists a new procedure.',status:'open',closedAt:null,closeNote:null,closedBy:null,registryUpdated:false};
const CIPM={...KALYDECO,id:9,sourceKey:'cipm_269',kind:'new_session',title:'CIPM session 274 published',was:'273',now:'274',issuedOn:null,status:'logged',closedAt:'2026-12-04T22:40:00Z',
 url:'https://www.sanidad.gob.es/x/Acuerdos_CIPM_274_.pdf'};

describe('source alerts',()=>{
 it('decodes alerts and the last read, dropping unsafe links',()=>{
  const d=decodeSourceAlerts({open:1,lastRun:{ranAt:'2026-12-04T21:07:35Z',confirmed:6,alerts:4,errors:[]},alerts:[KALYDECO,CIPM,{...KALYDECO,id:4,url:'http://x'}]});
  expect(d.alerts.map(a=>a.id)).toEqual([3,9]);
  expect(d.lastRun?.confirmed).toBe(6);
 });
 it('states the change in one line',()=>{
  const d=decodeSourceAlerts({alerts:[KALYDECO,CIPM]});
  expect(changeLine(d.alerts[0]!)).toBe('WS2551 → PSUR/0000344411, 2 Dec 2026');
  expect(changeLine(d.alerts[1]!)).toBe('Session 273 → 274');
 });
 it('needs a note to close, and sends whether the registry takes the new revision',async()=>{
  const t=vi.fn(async()=>new Response(JSON.stringify({id:3,status:'closed',registryUpdated:true}),{status:200}));
  const cfg={endpoint:'https://x.supabase.co',publishableKey:'pk'} as never;const session={getAccessToken:async()=>'tok'};
  await expect(closeSourceAlert(cfg,session,3,' ',true,t as never)).rejects.toThrow('Say what');
  await closeSourceAlert(cfg,session,3,'Section 4.2 unchanged; rule data matches.',true,t as never);
  const [url,init]=t.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://x.supabase.co/rest/v1/rpc/nfq_source_alert_close');
  expect(JSON.parse(init.body as string)).toEqual({p_id:3,p_note:'Section 4.2 unchanged; rule data matches.',p_accept:true});
 });
});

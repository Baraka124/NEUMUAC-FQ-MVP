import {test,expect,type Page} from '@playwright/test';

/* Beta search controls (administrator) and "My searches" (any member), against a mocked backend.
 * Nothing is sent before an explicit confirmation for the geography switch and for removal. */
type Persona='administrator'|'contributor';
const ids={administrator:'0dde93f1-cf9e-4143-8727-88e97ddd5f8d',contributor:'2b921eaf-983e-411c-93dc-cccbb4e6fa93'};
const mine=[
 {id:11,query:'G542X',searchedAt:'2026-12-01T09:12:00Z',sessionId:'aaaabbbbccccdddd',variantId:19,variantName:'G542X',proteinName:'p.Gly542Ter',cdnaName:'c.1624G>T',cftrClass:'I'},
 {id:10,query:'deltaF508 1',searchedAt:'2026-12-01T09:10:00Z',sessionId:'aaaabbbbccccdddd',variantId:18,variantName:'F508del',proteinName:'p.Phe508del',cdnaName:'c.1521_1523del',cftrClass:'II'},
 {id:9,query:'F508del',searchedAt:'2026-11-29T16:00:00Z',sessionId:'eeeeffff00001111',variantId:18,variantName:'F508del',proteinName:'p.Phe508del',cdnaName:'c.1521_1523del',cftrClass:'II'},
];
async function mock(page:Page,persona:Persona){
 const id=ids[persona];
 const user={id,email:'test-'+persona+'@example.org',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
 const session={access_token:'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0IiwiZXhwIjoxODkzNDU2MDAwfQ.test',refresh_token:'r',token_type:'bearer',expires_in:3600,expires_at:1893456000,user};
 await page.addInitScript(v=>{window.localStorage.setItem('sb-example-auth-token',JSON.stringify(v));},session);
 const calls:{fn:string;body:Record<string,unknown>}[]=[];
 let geo=false;
 await page.route('https://example.supabase.co/**',async route=>{
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
  const path=new URL(route.request().url()).pathname;
  const fn=path.split('/rpc/')[1];
  if(fn)calls.push({fn,body:JSON.parse(route.request().postData()||'{}')});
  let data:unknown=[];
  if(path.endsWith('/nfq_research_memberships'))data=[{user_id:id,role:persona,revoked_at:null,searches_are_tests:persona==='administrator'}];
  if(path.endsWith('/nfq_professional_profiles'))data=[{display_name:'María García',staff_type:'biomedical_engineer',department:'Pulmonology',research_group:'neumACt',research_line:null,source_verified_at:'2026-11-06T08:00:00Z'}];
  if(path.endsWith('/auth/v1/user'))data=user;
  if(fn==='nfq_my_searches')data=mine;
  if(fn==='nfq_search_activity_settings')data={geographyEnabled:geo,members:[{userId:ids.administrator,role:'administrator',name:'María García',searchesAreTests:true,regionCode:'12'}]};
  if(fn==='nfq_search_activity_set_geography'){geo=Boolean((calls.at(-1)!.body as {p_enabled:boolean}).p_enabled);data={geographyEnabled:geo};}
  if(fn==='nfq_search_monitor')data={total:2,counts:{all:2,tests:1,sessions:1},items:[
   {id:21,query:'F508del',isHit:true,variantId:18,variantName:'F508del',searchedAt:'2026-12-01T10:00:00Z',sessionId:'1234567890abcdef',member:null,isTest:false,regionCode:null},
   {id:22,query:'zz9',isHit:false,variantId:null,variantName:null,searchedAt:'2026-12-01T10:01:00Z',sessionId:'1234567890abcdef',member:'María García',isTest:true,regionCode:null}]};
  if(fn==='nfq_search_remove')data={removed:1};
  if(fn==='nfq_search_mark_test')data={updated:1};
  await route.fulfill({status:200,contentType:'application/json',headers,body:JSON.stringify(data)});
 });
 return calls;
}

test('administrator: geography switch and removal send nothing before an explicit confirmation',async({page})=>{
 const calls=await mock(page,'administrator');
 await page.goto('/#/admin');
 const panel=page.getByTestId('admin-search-activity');
 await expect(panel).toBeVisible();
 // Searches marked as tests: a constant reminder in the header.
 await expect(page.getByTestId('test-mode-tag')).toBeVisible();
 await expect(panel.getByTestId('search-geography')).toContainText('Off. No location is stored');
 await expect(panel.getByTestId('monitored-search')).toHaveCount(2);
 await expect(panel.getByTestId('monitored-search').nth(0)).toContainText('Public visitor');
 await expect(panel.getByTestId('monitored-search').nth(1)).toContainText('Test');

 await panel.getByTestId('search-geography-switch').click();
 expect(calls.filter(c=>c.fn==='nfq_search_activity_set_geography')).toHaveLength(0);
 await panel.getByRole('button',{name:'Confirm'}).click();
 await expect(panel.getByTestId('search-geography')).toContainText('On. Searches by members with a region');
 expect(calls.filter(c=>c.fn==='nfq_search_activity_set_geography').map(c=>c.body)).toEqual([{p_enabled:true}]);

 await panel.getByLabel('Select search F508del').check();
 await panel.getByRole('button',{name:'Remove…'}).click();
 expect(calls.filter(c=>c.fn==='nfq_search_remove')).toHaveLength(0);
 await panel.getByTestId('search-bulk').getByRole('button',{name:'Remove',exact:true}).click();
 await expect(panel.getByRole('status')).toContainText('1 search removed');
 expect(calls.filter(c=>c.fn==='nfq_search_remove').map(c=>c.body)).toEqual([{p_ids:[21]}]);
});

test('member: My searches groups visits, opens a visit PDF, and shows no administrator controls',async({page})=>{
 await mock(page,'contributor');
 await page.goto('/#/admin');
 const mySearches=page.getByTestId('my-searches');
 await expect(mySearches).toBeVisible();
 await expect(page.getByTestId('admin-search-activity')).toHaveCount(0);
 await expect(page.getByTestId('test-mode-tag')).toHaveCount(0);
 await expect(mySearches.locator('.nfq-ms-visit')).toHaveCount(2);
 await expect(mySearches.locator('.nfq-ms-visit').first()).toContainText('2 searches · 2 variants');
 await expect(mySearches).toContainText('searched as deltaF508 1');
 await mySearches.getByTestId('my-searches-visit-pdf').click();
 await expect(page.getByRole('dialog')).toContainText('Research visit');
});

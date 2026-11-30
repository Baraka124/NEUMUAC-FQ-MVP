import {describe,expect,it} from 'vitest';
import {createSourceChangesClient,decodeSourceChanges} from './sourceChanges';
const row={id:12,source:'cftr2',source_key:'1342-1delG',variant_id:2582,legacy_name:'1342-1delG',catalogue_value:'CF-causing',
 change_kind:'removed',old_value:'CF-causing',new_value:null,from_snapshot:'2024-09-25',to_snapshot:'2026-01-30'};
describe('source changes',()=>{
 it('decodes pending changes and drops malformed rows',()=>{
  expect(decodeSourceChanges([row])[0]).toMatchObject({id:12,kind:'removed',variantName:'1342-1delG',oldValue:'CF-causing',newValue:null,toSnapshot:'2026-01-30'});
  expect(decodeSourceChanges([{...row,change_kind:'added'},{...row,source:'lovd'}])).toEqual([]);
  expect(()=>decodeSourceChanges({})).toThrow();
 });
 it('acknowledges with the member token and maps role errors',async()=>{
  let body:unknown=null;
  const ok=(async(_u:string,i:RequestInit)=>{body=JSON.parse(String(i.body));return new Response('{"id":12}',{status:200});}) as unknown as typeof fetch;
  await createSourceChangesClient({endpoint:'https://x.supabase.co',publishableKey:'k',enabled:true},{getAccessToken:async()=>'t'},ok).acknowledge(12);
  expect(body).toEqual({p_id:12});
  const denied=(async()=>new Response('{"code":"42501"}',{status:403})) as unknown as typeof fetch;
  await expect(createSourceChangesClient({endpoint:'https://x.supabase.co',publishableKey:'k',enabled:true},{getAccessToken:async()=>'t'},denied).acknowledge(12)).rejects.toMatchObject({kind:'forbidden'});
 });
});

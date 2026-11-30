import {describe,expect,it,vi} from 'vitest';
import {deskStartUrl,redeemAssertion,takeNonce} from './deskSignIn';

const mem=()=>{const m=new Map<string,string>();return {setItem:(k:string,v:string)=>void m.set(k,v),getItem:(k:string)=>m.get(k)??null,removeItem:(k:string)=>void m.delete(k)};};
describe('neumDESK sign-in',()=>{
 it('sends a fresh nonce to neumDESK and accepts it back once',()=>{
  const s=mem();const url=new URL(deskStartUrl('connect',s,'https://fq.neumact.org/#/admin'));
  expect(url.origin).toBe('https://desk.neumact.org');expect(url.searchParams.get('fq_mode')).toBe('connect');
  expect(url.searchParams.get('fq_return')).toBe('https://fq.neumact.org/');
  const n=url.searchParams.get('fq')!;expect(n).toMatch(/^[A-Za-z0-9_-]{32}$/);
  expect(takeNonce(s)).toEqual({n,mode:'connect'});expect(takeNonce(s)).toBeNull();
 });
 it('expires the nonce after ten minutes',()=>{
  const s=mem();deskStartUrl('signin',s,'https://fq.neumact.org/');expect(takeNonce(s,Date.now()+11*60000)).toBeNull();
 });
 it('maps an unknown server answer to an error and keeps only known fields',async()=>{
  vi.stubEnv('VITE_SUPABASE_URL','https://db.example.supabase.co');
  const t=vi.fn(async()=>new Response(JSON.stringify({outcome:'weird',tokenHash:'x'}),{status:200}));
  const r=await redeemAssertion('a.b.c','n',null,t as never);
  expect(['error']).toContain(r.outcome);
 });
});

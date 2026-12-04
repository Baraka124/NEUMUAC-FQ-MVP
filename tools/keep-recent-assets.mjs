#!/usr/bin/env node
// Publish the new build's assets without breaking pages that are already open.
//
// Every build gives its lazily loaded chunks (the PDF engine, for example) new hashed names.
// Deleting the previous build's files on each deploy meant a tab opened before a deploy failed
// when it loaded such a chunk ("The PDF could not be prepared"). Instead, each file is kept until
// it has not been part of a deploy for KEEP_DAYS days. assets/deploy-manifest.json records when
// each file was last deployed.
//
// Usage: node tools/keep-recent-assets.mjs <new-build-assets-dir> <published-assets-dir> [now-iso]
import {cpSync,existsSync,mkdirSync,readdirSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

export const KEEP_DAYS=7;
export const MANIFEST='deploy-manifest.json';

/** Which files to keep and the updated manifest. Pure: no file access. */
export function plan(published,built,manifest,now){
 const out={};
 const cutoff=new Date(now).getTime()-KEEP_DAYS*86400000;
 for(const f of built)out[f]=now;
 const remove=[];
 for(const f of published){
  if(f===MANIFEST||out[f])continue;
  const last=manifest[f]??now; // a file published before the manifest existed counts as deployed now
  if(new Date(last).getTime()<cutoff)remove.push(f);else out[f]=last;
 }
 return {manifest:out,remove:remove.sort()};
}

function main(){
 const [src,dst,now=new Date().toISOString()]=process.argv.slice(2);
 if(!src||!dst)throw new Error('usage: keep-recent-assets.mjs <build-assets> <published-assets> [now]');
 const files=d=>existsSync(d)?readdirSync(d).filter(f=>statSync(join(d,f)).isFile()):[];
 mkdirSync(dst,{recursive:true});
 const manifestPath=join(dst,MANIFEST);
 const manifest=existsSync(manifestPath)?JSON.parse(readFileSync(manifestPath,'utf8')):{};
 const built=files(src);
 if(!built.length)throw new Error('the new build has no assets');
 for(const d of readdirSync(src))if(!statSync(join(src,d)).isFile())throw new Error('unexpected folder in build assets: '+d);
 const p=plan(files(dst),built,manifest,now);
 for(const f of built)cpSync(join(src,f),join(dst,f));
 for(const f of p.remove)rmSync(join(dst,f));
 writeFileSync(manifestPath,JSON.stringify(p.manifest,null,1)+'\n');
 console.log(`assets: ${built.length} from this build, ${Object.keys(p.manifest).length-built.length} kept from earlier builds, ${p.remove.length} removed`);
}
if(import.meta.url===`file://${process.argv[1]}`)main();

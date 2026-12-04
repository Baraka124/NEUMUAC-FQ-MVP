import {test} from 'node:test';
import assert from 'node:assert/strict';
import {plan,MANIFEST} from './keep-recent-assets.mjs';

const NOW='2026-12-04T18:00:00.000Z';

test('the new build is published and recorded',()=>{
 const p=plan([],['index-A.js','pdf-A.js'],{},NOW);
 assert.deepEqual(p.manifest,{'index-A.js':NOW,'pdf-A.js':NOW});
 assert.deepEqual(p.remove,[]);
});

test('a previous build stays for pages already open, and goes after seven days',()=>{
 const p=plan(['pdf-OLD.js','pdf-GONE.js',MANIFEST],['pdf-NEW.js'],
  {'pdf-OLD.js':'2026-12-04T13:00:00.000Z','pdf-GONE.js':'2026-11-26T18:00:00.000Z'},NOW);
 assert.equal(p.manifest['pdf-OLD.js'],'2026-12-04T13:00:00.000Z');
 assert.equal(p.manifest['pdf-NEW.js'],NOW);
 assert.deepEqual(p.remove,['pdf-GONE.js']);
 assert.equal(MANIFEST in p.manifest,false);
});

test('files published before the manifest existed are kept, counted from now',()=>{
 const p=plan(['pdf-LEGACY.js'],['pdf-NEW.js'],{},NOW);
 assert.equal(p.manifest['pdf-LEGACY.js'],NOW);
 assert.deepEqual(p.remove,[]);
});

test('a file deployed again is renewed',()=>{
 const p=plan(['Inter-Regular-X.ttf'],['Inter-Regular-X.ttf'],{'Inter-Regular-X.ttf':'2026-11-01T00:00:00.000Z'},NOW);
 assert.equal(p.manifest['Inter-Regular-X.ttf'],NOW);
 assert.deepEqual(p.remove,[]);
});

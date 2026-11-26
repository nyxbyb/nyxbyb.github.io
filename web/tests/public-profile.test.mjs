import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
test('both public profile paths serve only a migration notice; full profile generation is disabled',async()=>{
 const root=new URL('../../',import.meta.url);
 const paths=['docs/profile.md','web/public/docs/profile.md','web/dist/docs/profile.md','web/dist/web/docs/profile.md'];
 const docs=await Promise.all(paths.map(p=>readFile(new URL(p,root),'utf8')));
 assert.ok(docs.every(d=>d===docs[0]&&d.startsWith('# 私有资料说明\n')&&d.length<800));
 assert.doesNotMatch(docs[0],/mp\.weixin\.qq\.com|附录|保昱冰/);
 execFileSync(process.execPath,['scripts/build-public-profile.mjs','--check'],{cwd:root,stdio:'pipe'});
 assert.throws(()=>execFileSync(process.execPath,['scripts/build-public-profile.mjs'],{cwd:root,stdio:'pipe'}));
});

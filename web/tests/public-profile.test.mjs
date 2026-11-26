import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';

test('both public profile URLs retain every article and long text from the public catalog',async()=>{
 const root=new URL('../../',import.meta.url);
 execFileSync(process.execPath,['scripts/build-public-profile.mjs','--check'],{cwd:root,stdio:'pipe'});
 const read=relative=>readFile(new URL(relative,root),'utf8');
 const [source,canonical,legacy,built,raw]=await Promise.all([
  read('docs/profile.md'),read('web/public/docs/profile.md'),read('web/dist/docs/profile.md'),
  read('web/dist/web/docs/profile.md'),read('web/public/data/articles.json')
 ]);
 assert.equal(source,canonical);assert.equal(built,canonical);assert.equal(legacy,canonical);
 const index=canonical.split('## 附录三、')[1].split('## 附录四、')[0];
 const appendix=canonical.split('## 附录四、')[1];
 const articles=JSON.parse(raw);
 const links=[...index.matchAll(/\]\((https:\/\/mp\.weixin\.qq\.com\/s\/[^)]+)\)/g)].map(m=>m[1]);
 assert.deepEqual(new Set(links),new Set(articles.map(a=>a.url)));
 assert.equal(links.length,articles.length,'Every entry must appear once in the complete index.');
 for(const a of articles.filter(a=>a.title.length>100)){
  const text=a.title.replace(/\\r\\n|\\n/g,'\n').replace(/&nbsp;/g,' ').replace(/\\x26quot;/g,'"').split('\n').map(s=>s.trimEnd()).join('\n').trim();
  assert.ok(appendix.includes(text),'Do not replace existing author text with a model summary.');
 }
 assert.match(canonical,/文档整理日期：2026-11-26/);
 assert.match(canonical,/这是已同步目录的覆盖日期/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {assertPublicationSources,assertPublicationArtifact,assertPublicationIndex} from '../scripts/publication-policy.mjs';

async function fixture(run){
 const root=await mkdtemp(path.join(tmpdir(),'caelum-privacy-'));
 const write=async(n,text)=>{const p=path.join(root,n);await mkdir(path.dirname(p),{recursive:true});await writeFile(p,text);};
 try{
  const contents={'data/articles.json':'[]','data/graph.json':JSON.stringify({nodes:[{id:'book',title:'Generic title',status:'unread',rating:0}]}),'data/inbox.json':'{"items":[]}','docs/profile.md':'# 私有资料说明\n\n迁移提示。\n'};
  for(const[n,s]of Object.entries(contents))await write('web/public/'+n,s);
  await write('docs/profile.md',contents['docs/profile.md']);
  await write('web/publication-policy.json',JSON.stringify({version:1,publicFiles:Object.keys(contents),compatibilityDocs:['profile.md']}));
  await assertPublicationSources(root,{tracked:false});
  await run({root,write});
 }finally{await rm(root,{recursive:true,force:true});}
}
test('new Markdown and JSON are blocked before either public directory can be published',async()=>{
 for(const name of ['docs/private-diary.md','web/public/data/private-diary.json'])await fixture(async({root,write})=>{
  await write(name,'synthetic private canary');
  await assert.rejects(assertPublicationSources(root,{tracked:false}),/unreviewed/);
 });
});
test('symlinks cannot copy a private file through an approved public filename',async()=>fixture(async({root,write})=>{
 await write('outside.txt','synthetic private canary');
 const target=path.join(root,'web/public/data/articles.json');await rm(target);await symlink(path.join(root,'outside.txt'),target);
 await assert.rejects(assertPublicationSources(root,{tracked:false}),/symbolic links/);
}));
test('reading metadata, private article text and populated public inbox all stop publication',async()=>{
 for(const[name,text]of [
  ['graph.json',JSON.stringify({nodes:[{title:'Generic title',status:'read',rating:4,wechat:{finished:'2026'}}]})],
  ['articles.json','[{"title":"synthetic private article"}]'],['inbox.json','{"items":[{"note":"synthetic private note"}]}']
 ])await fixture(async({root,write})=>{
  await write('web/public/data/'+name,text);
  await assert.rejects(assertPublicationSources(root,{tracked:false}),/private|personal|empty/);
 });
});
test('tracked private files fail even when ignored by gitignore',async()=>fixture(async({root,write})=>{
 execFileSync('git',['init','--quiet'],{cwd:root});await write('.gitignore','data/\n');await write('data/note.md','synthetic private canary');
 execFileSync('git',['add','-f','data/note.md'],{cwd:root});
 await assert.rejects(assertPublicationSources(root),/Private source is tracked/);
}));
test('credential detection withholds the credential from its error',async()=>fixture(async({root,write})=>{
 const token='gh'+'p_'+'A'.repeat(36);await write('docs/profile.md',token);
 await assert.rejects(assertPublicationSources(root,{tracked:false}),error=>error.message.includes('Possible credential')&&!error.message.includes(token));
}));
test('final artifact rejects an added file and a modified approved resource',async()=>fixture(async({root,write})=>{
 const policy=JSON.parse(await readFile(path.join(root,'web/publication-policy.json')));
 for(const n of policy.publicFiles)await write('web/dist/web/'+n,await readFile(path.join(root,'web/public',n)));
 await write('web/dist/docs/profile.md',await readFile(path.join(root,'docs/profile.md')));
 await assertPublicationArtifact(root);
 await write('web/dist/web/private.json','synthetic canary');
 await assert.rejects(assertPublicationArtifact(root),/Unapproved/);await rm(path.join(root,'web/dist/web/private.json'));
 await write('web/dist/web/data/articles.json','[{"title":"synthetic leak"}]');
 await assert.rejects(assertPublicationArtifact(root),/differs from reviewed source/);
}));
test('actual public sources and built artifact pass the privacy boundary',async()=>{
 await assertPublicationSources();await assertPublicationArtifact();
});
test('staged private content is rejected even after the working file is cleaned',async()=>fixture(async({root,write})=>{
 execFileSync('git',['init','--quiet'],{cwd:root});
 execFileSync('git',['add','docs/profile.md','web/public'],{cwd:root});
 await write('web/public/data/articles.json','[{"title":"synthetic private text"}]');
 execFileSync('git',['add','web/public/data/articles.json'],{cwd:root});
 await write('web/public/data/articles.json','[]');
 await assertPublicationSources(root,{tracked:false});
 assert.throws(()=>assertPublicationIndex(root),/Private articles in Git index/);
}));
test('index scan handles a full-size catalog and never echoes a staged credential',async()=>fixture(async({root,write})=>{
 execFileSync('git',['init','--quiet'],{cwd:root});
 await write('web/public/data/graph.json',JSON.stringify({nodes:Array.from({length:6000},(_,i)=>({id:'book'+i,title:'Synthetic generic title '.repeat(10),status:'unread',rating:0}))}));
 execFileSync('git',['add','docs/profile.md','web/public'],{cwd:root});
 assert.doesNotThrow(()=>assertPublicationIndex(root));
 const token='gh'+'p_'+'A'.repeat(36);await write('accidental.txt',token);
 execFileSync('git',['add','accidental.txt'],{cwd:root});
 assert.throws(()=>assertPublicationIndex(root),error=>error.message.includes('Possible credentials')&&!error.message.includes(token));
}));

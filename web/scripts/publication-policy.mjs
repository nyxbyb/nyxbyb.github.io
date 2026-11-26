import {readFile,readdir,lstat} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const repository=fileURLToPath(new URL('../../',import.meta.url));
const templates=new Set(['corpus/README.md','corpus/articles/_template.md','corpus/books/_template.md','corpus/papers/_template.md']);
const textExtensions=new Set(['.md','.json','.html','.js','.mjs','.py','.sh','.yml','.yaml','.css','.svg','.txt']);
const secretPatterns=[/\bgh[pousr]_[A-Za-z0-9]{36,255}\b/,/\bgithub_pat_[A-Za-z0-9_]{60,255}\b/,/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/];
const privateName=name=>name.split('/').some(p=>p.startsWith('.')||/^(?:private|secrets?|credentials?)(?:[._-]|$)/i.test(p))||/\.(?:pem|key|p12|pfx|map)$/i.test(name);
export async function filesIn(root){
 const files=[];
 async function visit(directory,prefix=''){
  for(const entry of await readdir(directory)){
   const relative=prefix+entry,absolute=path.join(directory,entry),stat=await lstat(absolute);
   if(stat.isSymbolicLink())throw new Error('Publication rejects symbolic links: '+relative);
   if(stat.isDirectory())await visit(absolute,relative+'/');
   else if(stat.isFile())files.push(relative);
   else throw new Error('Publication rejects non-regular files: '+relative);
  }
 }
 await visit(root);return files.sort();
}
export async function readPolicy(root=repository){
 const policy=JSON.parse(await readFile(path.join(root,'web/publication-policy.json'),'utf8'));
 if(policy.version!==1)throw new Error('Unsupported publication policy.');
 for(const [key,names]of Object.entries({publicFiles:policy.publicFiles,compatibilityDocs:policy.compatibilityDocs})){
  if(!Array.isArray(names)||new Set(names).size!==names.length||names.some(n=>typeof n!=='string'||!n||n.startsWith('/')||n.includes('\\')||n.split('/').some(p=>p==='..'||p==='.')||privateName(n)))throw new Error('Invalid publication allowlist: '+key);
 }
 return policy;
}
export async function scanText(filename,label=filename){
 if(!textExtensions.has(path.extname(filename)))return;
 const text=await readFile(filename,'utf8');
 if(secretPatterns.some(pattern=>pattern.test(text)))throw new Error('Possible credential in '+label+' (value withheld).');
}
export async function assertPublicData(root){
 const base=path.join(root,'web/public');
 const articles=JSON.parse(await readFile(path.join(base,'data/articles.json'),'utf8'));
 if(!Array.isArray(articles)||articles.length)throw new Error('Article archive is private; public articles must remain empty.');
 const graph=JSON.parse(await readFile(path.join(base,'data/graph.json'),'utf8'));
 const allowed=new Set(['id','type','title','author','douban_rating','x','y','z','sem','orth','status','rating']);
 if(!Array.isArray(graph.nodes)||!graph.nodes.length||graph.nodes.some(n=>n.status!=='unread'||n.rating!==0||Object.keys(n).some(k=>!allowed.has(k))))throw new Error('Public graph must not contain personal reading state, ratings or notes.');
 const notices=await Promise.all(['docs/profile.md','web/public/docs/profile.md'].map(n=>readFile(path.join(root,n),'utf8')));
 if(notices[0]!==notices[1]||!notices[0].startsWith('# 私有资料说明\n')||notices[0].length>800)throw new Error('Only the migration notice may be published at profile.md.');
 const inbox=JSON.parse(await readFile(path.join(base,'data/inbox.json'),'utf8'));
 if(!Array.isArray(inbox.items)||inbox.items.length||Object.keys(inbox).some(k=>k!=='items'))throw new Error('Public inbox must remain empty; use local/private drafts.');
}
export async function assertPublicationSources(root=repository,{tracked=true}={}){
 const policy=await readPolicy(root),actual=await filesIn(path.join(root,'web/public'));
 if(JSON.stringify(actual)!==JSON.stringify([...policy.publicFiles].sort()))throw new Error('web/public contains unreviewed or missing files. Review publication-policy.json before building.');
 const docs=(await filesIn(path.join(root,'docs'))).filter(n=>!n.includes('/')&&n.endsWith('.md'));
 if(JSON.stringify(docs)!==JSON.stringify([...policy.compatibilityDocs].sort()))throw new Error('docs contains unreviewed or missing Markdown. Review the explicit publication allowlist.');
 for(const name of actual){if(privateName(name))throw new Error('Private-looking public path: '+name);await scanText(path.join(root,'web/public',name),name);}
 for(const name of policy.compatibilityDocs)await scanText(path.join(root,'docs',name),'docs/'+name);
 if(tracked){
  const names=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
  for(const name of names){
   if((/^(?:data|private|\.private|pipeline\/raw)\//.test(name))||(name.startsWith('corpus/')&&!templates.has(name))||/(?:^|\/)\.env(?:\.|$)/.test(name)||/\.(?:pem|key|p12|pfx)$/.test(name))throw new Error('Private source is tracked by the public repository: '+name);
   await scanText(path.join(root,name),name);
  }
 }
 await assertPublicData(root);
 return policy;
}
export function assertPublicationIndex(root=repository){
 const git=args=>{
  try{return execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']});}
  catch(error){const safe=new Error('Git index read failed; output withheld.');safe.status=error.status;throw safe;}
 };
 const names=git(['ls-files','-z']).split('\0').filter(Boolean);
 for(const name of names)if(/^(?:data|private|\.private|pipeline\/raw)\//.test(name)||(name.startsWith('corpus/')&&!templates.has(name))||/(?:^|\/)\.env(?:\.|$)/.test(name)||/\.(?:pem|key|p12|pfx)$/.test(name))throw new Error('Private file in Git index: '+name);
 for(const name of ['web/public/data/articles.json','web/public/data/inbox.json','web/public/data/graph.json','docs/profile.md','web/public/docs/profile.md']){
  const source=git(['show',':'+name]);
  if(name.endsWith('articles.json')&&JSON.parse(source).length)throw new Error('Private articles in Git index.');
  if(name.endsWith('inbox.json')&&(JSON.parse(source).items?.length||Object.keys(JSON.parse(source)).some(k=>k!=='items')))throw new Error('Private inbox in Git index.');
  if(name.endsWith('graph.json')&&JSON.parse(source).nodes.some(n=>n.status!=='unread'||n.rating!==0||Object.keys(n).some(k=>!['id','type','title','author','douban_rating','x','y','z','sem','orth','status','rating'].includes(k))))throw new Error('Personal reading history in Git index.');
  if(name.endsWith('profile.md')&&(!source.startsWith('# 私有资料说明\n')||source.length>800))throw new Error('Private profile in Git index.');
 }
 // -l prints filenames only; a failed scan must never echo matched credentials.
 try{
  const matches=git(['grep','--cached','-Il','-E','(gh[pousr]_[[:alnum:]]{36,255}|github_pat_[[:alnum:]_]{60,255}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----)','--']);
  if(matches.trim())throw new Error('Possible credentials in Git index (values withheld): '+matches.trim().split('\n').join(', '));
 }catch(error){if(error.status!==1)throw error;}
}
export async function assertPublicationArtifact(root=repository){
 const policy=await readPolicy(root),output=path.join(root,'web/dist');
 const allowed=new Set(['index.html','.nojekyll',...policy.compatibilityDocs.map(n=>'docs/'+n),...policy.compatibilityDocs.map(n=>'web/docs/'+n),...policy.publicFiles.map(n=>'web/'+n),'web/index.html','web/room.html']);
 for(const name of await filesIn(output)){
  const asset=/^web\/assets\/[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8}\.(?:js|css|jpg|jpeg|png|svg|webp|woff2?)$/.test(name);
  if(!allowed.has(name)&&!asset)throw new Error('Unapproved file in Pages artifact: '+name);
  await scanText(path.join(output,name),name);
 }
 for(const name of policy.publicFiles){
  const [source,built]=await Promise.all([readFile(path.join(root,'web/public',name)),readFile(path.join(output,'web',name))]);
  if(!source.equals(built))throw new Error('Public resource differs from reviewed source: '+name);
 }
 for(const name of policy.compatibilityDocs){
  const source=await readFile(path.join(root,'docs',name));
  if(!source.equals(await readFile(path.join(output,'docs',name))))throw new Error('Compatibility document differs from reviewed source: '+name);
  if(!policy.publicFiles.includes('docs/'+name)&&!source.equals(await readFile(path.join(output,'web/docs',name))))throw new Error('Fallback document differs from reviewed source: '+name);
 }
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 await assertPublicationSources();
 if(process.argv.includes('--index'))assertPublicationIndex();
 if(process.argv.includes('--artifact'))await assertPublicationArtifact();
 console.log('Publication boundary checked: reviewed files only; private sources and common credential formats blocked.');
}

// Only public inputs are read. Never include corpus/, data/ or browser notes.
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const source=path.join(root,'docs/profile.md');
const target=path.join(root,'web/public/docs/profile.md');
const readJSON=async name=>JSON.parse(await readFile(path.join(root,'web/public',name),'utf8'));
const [document,articles,graph,tree]=await Promise.all([
 readFile(source,'utf8'),readJSON('data/articles.json'),readJSON('data/graph.json'),readJSON('tree.json')
]);
const start='<!-- PUBLIC-PROFILE-GENERATED:START -->';
const end='<!-- PUBLIC-PROFILE-GENERATED:END -->';
if(document.split(start).length!==2||document.split(end).length!==2)throw new Error('Profile needs exactly one generated section.');
const curated=document.slice(0,document.indexOf(start));
const aliases=new Map([...curated.matchAll(/\[([^\]\n]+)\]\((https:\/\/mp\.weixin\.qq\.com\/s\/[^)]+)\)/g)].map(m=>[m[2],m[1]]));
const clean=value=>String(value||'').replace(/\\r\\n|\\n/g,'\n').replace(/&nbsp;/g,' ').replace(/\\x26quot;/g,'"').split('\n').map(line=>line.trimEnd()).join('\n');
const inline=value=>clean(value).replace(/\s+/g,' ').replace(/([\\[\]])/g,'\\$1');
const titleOf=a=>a.title.length>100?(aliases.get(a.url)||clean(a.title).split('\n')[0].slice(0,50)+'…'):a.title;
if(!Array.isArray(articles)||!articles.length)throw new Error('No public articles.');
const urls=new Set();
for(const a of articles){
 const u=new URL(a.url);
 if(u.protocol!=='https:'||u.hostname!=='mp.weixin.qq.com'||urls.has(a.url)||typeof a.title!=='string')throw new Error('Invalid or duplicate public article.');
 urls.add(a.url);
}
const books=graph.nodes.filter(n=>n.type==='book');
const read=books.filter(n=>n.status==='read').length;
const latest=articles.map(a=>a.date||'').sort().at(-1).slice(0,10);
const long=articles.filter(a=>a.title.length>100);
const categories=[...new Set(['年终总结','随笔','日记','读书笔记',...articles.map(a=>a.category)])];
const counts=categories.map(c=>[c,articles.filter(a=>a.category===c).length]).filter(([,n])=>n);
const lines=[start,'','## 附录二、当前公开资料快照','',
 `公众号目录共 **${articles.length}篇**：${counts.map(([c,n])=>c+n+'篇').join('、')}。有日期条目最新至 **${latest}**；这是已同步目录的覆盖日期，不表示公众号在此后没有更新。`,
 '',`公开星图共有 **${books.length}个书目条目**，其中 **${read}个标记已读**、${books.filter(n=>n.status==='unread').length}个标记未读；条目可能包含不同版本、分卷或同名书，未读条目不能当成我已读过的书。`,
 '',`当前星域：${tree.domains.map(d=>d.zh).join('、')}。`,
 '',`以下${articles.length}篇都有原文链接；其中${long.length}条在原公开目录的标题字段里保留了长文本，附录四将其独立展开。其余条目只有标题和现有简介，不虚构全文或缺失日期。`,
 '', '源数据：', '',
 '- 文章：https://nyxbyb.github.io/web/data/articles.json',
 '- 阅读：https://nyxbyb.github.io/web/data/graph.json',
 '- 星域：https://nyxbyb.github.io/web/tree.json',
 '', '## 附录三、公众号完整索引与现有题记', ''];
for(const [category,count]of counts){
 lines.push(`### ${category}（${count}篇）`,'');
 const entries=articles.filter(a=>a.category===category).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
 for(const a of entries){
  lines.push(`- [${inline(titleOf(a))}](${a.url}) · ${a.date||'日期未记录'}${a.description?' · 原目录简介：'+inline(a.description):''}${long.includes(a)?' · 长文本见附录四':''}`);
 }
 lines.push('');
}
lines.push('## 附录四、原公开目录保留的长文本','','这部分只整理此前已公开的长文本：将字面量换行恢复为段落，不改写作者措辞。原目录未完整标注正文边界，故不将保留段一律宣称为完整文章；全文与原始语境请查各条原文链接。','');
for(const a of long){
 lines.push('### '+inline(titleOf(a)),'',`原文：${a.url}`,'',`日期：${a.date||'未记录'}；类别：${a.category}`,'',clean(a.title).trim(),'');
}
lines.push(end);
const result=curated+lines.join('\n')+'\n';
if(process.argv.includes('--check')){
 if(result!==document||result!==await readFile(target,'utf8'))throw new Error('Public profile is stale or the two URLs differ. Run node scripts/build-public-profile.mjs.');
 console.log(`Profile synchronized: ${articles.length} articles, ${long.length} long texts, ${books.length} book records.`);
}else{
 await writeFile(source,result);await writeFile(target,result);
 console.log(`Updated both public profiles: ${articles.length} articles, ${long.length} long texts, latest ${latest}.`);
}

// Private archives must not be regenerated into web/public/.
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../docs/profile.md',import.meta.url),'utf8');
const mirror=await readFile(new URL('../web/public/docs/profile.md',import.meta.url),'utf8');
if(source!==mirror||!source.startsWith('# 私有资料说明')||source.length>800)throw new Error('Public profile must contain only the migration notice.');
if(!process.argv.includes('--check'))throw new Error('Public profile generation is disabled. Maintain the full profile in the separate private repository.');
console.log('Public profile contains only the private-archive notice.');

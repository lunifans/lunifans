import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import subsetFont from 'subset-font';

// The current dictionaries and all literal UI labels are known at build time.
// Keep regular device fonts as fallbacks for characters outside the SC subset.
const output='.cache/public/fonts';
await mkdir(output,{recursive:true});
const [site,ui] = await Promise.all(['.cache/site.json','src/pages/index.astro'].map(file=>readFile(file,'utf8')));
const characters=[...new Set(Array.from(site + ui).filter(c=>c.codePointAt(0)>127))].join('');
for (const [family,weight] of [['serif',600],['sans',400]]) {
  const dir='node_modules/@fontsource/noto-'+family+'-sc';
  const font=await readFile(dir+'/files/noto-'+family+'-sc-chinese-simplified-'+weight+'-normal.woff2');
  const subset=await subsetFont(font,characters,{targetFormat:'woff2'});
  await writeFile(output+'/'+family+'.woff2',subset);
  await copyFile(dir+'/LICENSE',output+'/'+family+'-license.txt');
}
await copyFile('node_modules/@fontsource-variable/newsreader/LICENSE',output+'/newsreader-license.txt');
await copyFile('node_modules/@lucide/astro/LICENSE','.cache/public/icons-license.txt');

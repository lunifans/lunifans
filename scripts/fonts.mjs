import { readFile, writeFile, mkdir, copyFile, readdir, cp } from 'node:fs/promises';
import subsetFont from 'subset-font';

const root = '.cache/site',
  out = root + '/public',
  modules = 'node_modules/';
await mkdir(out + '/fonts', { recursive: true });
const source = (await readdir('src', { recursive: true })).filter((p) => /\.(astro|ts)$/.test(p));
const labels = (
  await Promise.all([root + '/site.json', ...source.map((p) => 'src/' + p)].map((p) => readFile(p, 'utf8')))
).join('');
const works = (
  await Promise.all((await readdir(root + '/content')).map((p) => readFile(root + '/content/' + p, 'utf8')))
).join('');
for (const [family, weight, file] of [
  ['serif', 400, 'reading'],
  ['sans', 400, 'ui'],
  ['sans', 600, 'medium'],
]) {
  const name = 'noto-' + family + '-sc',
    dir = modules + '@fontsource/' + name;
  const font = await readFile(dir + '/files/' + name + '-chinese-simplified-' + weight + '-normal.woff2');
  const text = labels + (family === 'serif' ? works : '');
  const characters = [...new Set(Array.from(text.match(/[^\x00-\x7f]/gu) || []))].join('');
  await writeFile(
    out + '/fonts/' + file + '.woff2',
    await subsetFont(font, characters, { targetFormat: 'woff2' }),
  );
  await copyFile(
    dir + '/files/' + name + '-latin-' + weight + '-normal.woff2',
    out + '/fonts/' + file + '-latin.woff2',
  );
  await copyFile(dir + '/LICENSE', out + '/fonts/' + family + '-license.txt');
}
const math = modules + '@mathjax/mathjax-newcm-font/chtml/woff2';
await cp(math, out + '/fonts/mathjax-newcm/woff2', { recursive: true });
for (const [name, license] of [
  ['basecoat-css', 'LICENSE.md'],
  ['@lucide/astro', 'LICENSE'],
  ['katex', 'LICENSE'],
  ['tailwindcss', 'LICENSE'],
]) {
  await copyFile(modules + name + '/' + license, out + '/' + name.split('/').pop() + '-license.txt');
}
const pdf = modules + 'pdfjs-dist/';
for (const p of [
  'build/pdf.min.mjs',
  'build/pdf.worker.min.mjs',
  'web/pdf_viewer.mjs',
  'web/pdf_viewer.css',
  'web/images',
  'wasm',
  'iccs',
  'cmaps',
  'standard_fonts',
  'LICENSE',
]) {
  await cp(pdf + p, out + '/pdfjs/' + p, { recursive: true });
}
await writeFile(
  out + '/fonts/mathjax-newcm/NOTICE.txt',
  'MathJax NewCM 4.1.3 · https://github.com/mathjax/MathJax-fonts\nApache License 2.0\n' +
    (await readFile(pdf + 'LICENSE', 'utf8')),
);

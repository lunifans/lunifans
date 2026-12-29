// Check the actual Pages output, including IDs after the browser's HTML parser
// has handled the imported markup. No live API calls during this step.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { parse } from 'parse5';

const domain = 'https://lunifans.com';
const read = (name) => readFile('dist/' + name, 'utf8');
const files = new Set(await readdir('dist', { recursive: true }));
const index = JSON.parse(await read('search.json'));
const urls = new Set(['/', '/articles', '/books', '/posts', ...index.map((item) => item.url)]);
assert.equal(urls.size, index.length + 4, 'Duplicate search destination');
assert.equal((await read('CNAME')).trim(), new URL(domain).hostname);
const sitemap = await read('sitemap.xml');
const rss = await read('feed.xml');
assert.equal((rss.match(/<item>/g) || []).length, index.length);
for (const path of urls) {
  const file = path.slice(1) + (path === '/' ? '' : '/') + 'index.html';
  const markup = await read(file);
  const ids = new Set(),
    anchors = new Set();
  assert.ok(sitemap.includes('<loc>' + domain + path + '</loc>'), path);
  assert.ok(markup.includes('rel="canonical" href="' + domain + path + '"'), file);
  if (/^\/[abp]\//.test(path)) {
    assert.ok(/^\/[abp]\/\d+$/.test(path));
    assert.ok(rss.includes('<link>' + domain + path + '</link>'), path);
  }
  let prose = false,
    post = false;
  function check(node) {
    if (node.tagName) {
      const attrs = Object.fromEntries(node.attrs.map((a) => [a.name, a.value]));
      if (attrs.id) {
        assert.ok(!ids.has(attrs.id), file + ' duplicate id ' + attrs.id);
        ids.add(attrs.id);
      }
      const classes = attrs.class?.split(/\s+/) || [];
      if (classes.includes('prose')) prose = true;
      if (classes.includes('post-body')) post = true;
      for (const link of [attrs.href, attrs.src]) {
        if (!link || link.startsWith('data:image/')) continue;
        if (link.startsWith('#')) anchors.add(decodeURIComponent(link.slice(1)));
        const url = new URL(link, domain + path);
        if (url.origin !== domain) continue;
        const target = decodeURIComponent(url.pathname);
        assert.ok(urls.has(target) || files.has(target.slice(1)), file + ' unresolved ' + target);
      }
      if (node.tagName === 'img') assert.ok(attrs.src && !attrs.src.startsWith('data-image-'), file);
    }
    for (const child of node.childNodes || []) check(child);
  }
  check(parse(markup));
  for (const id of anchors) assert.ok(ids.has(id), file + ' missing anchor ' + id);
  if (/^\/[ab]\//.test(path)) assert.ok(prose || ids.has('pdf'), file + ' missing edition');
  if (path.startsWith('/p/')) assert.ok(post, file + ' missing post');
}
for (const file of [
  'pdfjs/build/pdf.min.mjs',
  'pdfjs/build/pdf.worker.min.mjs',
  'pdfjs/web/pdf_viewer.mjs',
  'pdfjs/web/pdf_viewer.css',
  '404.html',
])
  assert.ok(files.has(file), file);
console.log('Verified', urls.size, 'canonical pages, static links, anchors, RSS and sitemap');

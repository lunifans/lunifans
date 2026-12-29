import { mkdir, writeFile, rm, rename, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fetchHome, origin, publication } from './rinspace.mjs';
import { renderPost, renderWork } from './content.mjs';
import { pool, request, saveImage, publishedFigures } from './media.mjs';

const read = (path) => request(origin + path);
const data = await fetchHome(read);
const works = [...data.articles, ...data.books];
const paths = new Set([...works, ...data.tweets].map((item) => item.url));
const root = '.cache/next',
  pub = root + '/public';
await rm(root, { recursive: true, force: true });
for (const dir of ['public/media', 'public/math', 'content'])
  await mkdir(root + '/' + dir, { recursive: true });
await copyFile('CNAME', pub + '/CNAME');
const assets = new Map();
const image = (url, width) => {
  if (!url) return null;
  const key = width + ' ' + url;
  if (!assets.has(key)) assets.set(key, saveImage(pub, url, width));
  return assets.get(key);
};

data.user.avatar = await image(data.user.avatar, 192);
await pool(data.tweets, 3, async (post) => {
  Object.assign(post, renderPost(post.content, paths));
  delete post.content;
  if (post.warning) post.text = post.warning;
  for (const m of post.media) {
    try {
      m.src = await image(m.src, 1920);
    } catch (error) {
      if (!/^HTTP (404|410)$/.test(error.message)) throw error;
      console.warn('Image no longer available', post.url);
      m.src = null;
    }
  }
});
console.log(works.length, 'publications and', data.tweets.length, 'posts');
await pool(works, 3, async (work) => {
  const { pages, pdf, commit } = await publication(work, read);
  work.cover = await image(work.cover, 448);
  work.pdf = pdf;
  work.revision = commit || pdf?.sha256 || work.date;
  work.toc = [];
  work.html = pages.length > 0;
  work.math = null;
  if (!work.html) return;
  const result = renderWork(work, pages, commit, paths);
  if (!result.html.trim()) throw Error('Empty HTML for ' + work.url);
  work.toc = result.toc;
  if (result.links.length) console.warn('Unresolved source references', work.url, result.links.length);
  if (result.css) {
    work.math = '/math/' + createHash('sha256').update(result.css).digest('hex').slice(0, 20) + '.css';
    await writeFile(pub + work.math, result.css);
  }
  let fallback;
  await pool(result.pictures, 2, async (picture) => {
    try {
      picture.src = await image(picture.url, 2200);
    } catch (error) {
      if (!pdf || !picture.url.startsWith(origin + '/repos/') || !/^\d+x\d+$/.test(picture.size)) throw error;
      fallback ??= publishedFigures(pub, work);
      picture.src = (await fallback).get(picture.size);
      if (!picture.src) throw error;
      console.log(work.url, 'recovered published figure', picture.size);
    }
  });
  const html = result.html.replace(
    /src="data-image-(\d+)"/g,
    (_, idx) => 'src="' + result.pictures[+idx].src + '"',
  );
  await writeFile(root + '/content/' + work.id + '.html', html);
  console.log(work.url, work.toc.length, 'headings', result.pictures.length, 'figures');
});
await writeFile(root + '/site.json', JSON.stringify(data, null, 2) + '\n');
await rm('.cache/site', { recursive: true, force: true });
await rename(root, '.cache/site');
console.log(
  'Synced',
  works.filter((w) => w.html).length,
  'HTML and',
  works.filter((w) => w.pdf).length,
  'PDF editions',
);

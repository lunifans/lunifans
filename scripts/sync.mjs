import { mkdir, writeFile, rm, rename, copyFile } from 'node:fs/promises';
import sharp from 'sharp';
import { fetchHome } from './rinspace.mjs';

async function request(url, image = false) {
  for (const attempt of [1, 2, 3]) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'lunifans.com static build', Accept: image ? 'image/*' : 'application/json' },
        redirect: 'error', signal: AbortSignal.timeout(20000)
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      if (!image) return await response.json();
      if (!/^image\/(jpeg|png|webp|avif|gif)\b/i.test(response.headers.get('content-type') || '')) throw new Error('Unexpected media type');
      const chunks = [];
      let bytes = 0;
      for await (const chunk of response.body) {
        bytes += chunk.length;
        if (bytes > 12 * 1024 * 1024) throw new Error('Image too large');
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise(resolve => setTimeout(resolve, attempt * 850));
    }
  }
}

const data = await fetchHome(path => request('https://rinspace.com' + path));
const staging = '.cache/next';
await rm(staging, {recursive:true, force:true});
await mkdir(staging + '/media', {recursive:true});
await copyFile('CNAME', staging + '/CNAME');
async function picture(url, name, width) {
  if (!url) return null;
  const filename = '/media/' + name + '.webp';
  try {
    const source = await request(url, true);
    await sharp(source, {limitInputPixels: 30_000_000}).rotate()
      .resize({width, withoutEnlargement:true}).webp({quality:84}).toFile(staging + filename);
    return filename;
  } catch (error) {
    console.warn('Skipping optional artwork', name, error.message);
    return null;
  }
}

data.user.avatar = await picture(data.user.avatar, 'lunifans', 240);
const queue = [
  ...data.books.map(book => async () => { book.cover = await picture(book.cover, 'book-' + book.id, 410); }),
  ...data.tweets.map((tweet,i) => async () => { tweet.image = await picture(tweet.image, 'note-' + i, 320); }),
];
async function worker() {
  while (queue.length) await queue.shift()();
}
await Promise.all([worker(),worker()]);
await rm('.cache/public', {recursive:true, force:true});
await rename(staging,'.cache/public');
await writeFile('.cache/site.json', JSON.stringify(data,null,2) + '\n');
console.log(data.articles.length, 'articles,', data.books.length, 'books,', data.tweets.length, 'public notes');

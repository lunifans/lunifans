import { parseFragment } from 'parse5';

const site = 'https://rinspace.com';
const username = 'lunifans';
const uid = '2065328952330686464';
const size = 50;

export function pictureURL(value) {
  if (!value) return null;
  const url = new URL(value, site);
  const allowed = new Set([
    site,
    'https://7269-rin-d4g27fex665629d82-1318633944.tcb.qcloud.la',
    'https://rin-d4g27fex665629d82.api.tcloudbasegateway.com',
  ]);
  if (!allowed.has(url.origin) || url.username || url.password) return null;
  if (url.origin === site && !/^\/(repos\/[ab]\/\d+\/raw\/commit\/[a-f0-9]{40}\/|system\/media_attachments\/)/.test(url.pathname)) return null;
  return url.href;
}

function plain(text) {
  return typeof text === 'string' ? text.replace(/\s+/gu, ' ').trim() : '';
}

function tweetText(html) {
  function visit(node) {
    if (node.nodeName === '#text') return node.value;
    if (['script', 'style', 'template'].includes(node.nodeName)) return '';
    if (node.nodeName === 'br') return ' ';
    return (node.childNodes || []).map(visit).join('') + (node.nodeName === 'p' ? ' ' : '');
  }
  return plain(visit(parseFragment(html)));
}

// Keep identifiers as strings. Rinspace UIDs exceed the JS safe integer range.
export function profile(data) {
  if (data?.id !== uid || data.username !== username || !plain(data.display_name)) {
    throw new Error('Unexpected profile. Check the public username and UID.');
  }
  return { name: plain(data.display_name), username, url: site + '/@' + username,
    bio: plain(data.bio), location: plain(data.location), avatar: pictureURL(data.avatar) };
}

function slug(title) {
  return title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '').slice(0, 96) || 'post';
}

export async function works(kind, read) {
  const items = new Map();
  for (let page = 1; page <= 100; page++) {
    const params = new URLSearchParams({ username, type: kind, order: 'newest', page: String(page), size: String(size) });
    const batch = await read('/api/content?' + params);
    if (!Array.isArray(batch?.items) || batch.page !== page || !(batch.pageSize > 0)) throw new Error('Unexpected content response');
    const start = items.size;
    for (const item of batch.items) {
      if (item.status !== 'published' || item.authorUid !== uid || item.type !== kind) continue;
      const title = plain(item.title);
      if (!title || !/^\d+$/.test(item.id) || !Number.isFinite(Date.parse(item.publishedAt))) throw new Error('Bad publication metadata');
      const path = kind === 'book' ? 'books' : 'a';
      items.set(item.id, {
        id: item.id, title, date: item.publishedAt, summary: plain(item.excerpt).slice(0, 220),
        tags: (item.tag_items || []).map(t => plain(t.display_name)).filter(Boolean),
        url: site + '/' + path + '/' + item.id + '/' + encodeURIComponent(slug(title)),
        cover: kind === 'book' ? pictureURL(item.coverUrl) : null,
      });
    }
    // count can be the current page length, not the whole library.
    if (batch.items.length < batch.pageSize) {
      return [...items.values()].sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
    }
    if (start === items.size) throw new Error('Feed did not advance');
  }
  throw new Error('Unexpected number of pages');
}

export function notes(data) {
  if (!Array.isArray(data?.items)) throw new Error('Unexpected status response');
  return data.items.flatMap(item => {
    if (item.visibility !== 'public' || item.spoilerText || !/^\d+$/.test(item.id)) return [];
    const text = tweetText(item.content || '');
    if (text.startsWith('@') || !Number.isFinite(Date.parse(item.createdAt))) return [];
    const media = item.media?.find(m => m.type === 'image');
    if (!text && !media) return [];
    const prefix = '/p/' + item.id + '/';
    const canonical = URL.parse(item.url);
    const url = canonical?.origin === site && canonical.pathname.startsWith(prefix)
      ? site + canonical.pathname
      : site + prefix + encodeURIComponent(slug(text));
    return [{text, date: item.createdAt, url,
      image: pictureURL(media?.previewUrl)}];
  });
}

export async function fetchHome(read) {
  const user = profile(await read('/api/personal/user/info?username=' + username));
  const articles = await works('blog', read);
  const books = await works('book', read);
  if (!articles.length && !books.length) throw new Error('No published works, keep the previous deployment');
  const tweets = notes(await read('/api/social/accounts/' + uid + '/statuses'));
  return {user, articles, books, tweets};
}

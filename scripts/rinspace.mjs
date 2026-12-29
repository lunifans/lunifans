export const origin = 'https://rinspace.com';
const username = 'lunifans';
export const uid = '2065328952330686464';
const decimal = (value) => typeof value === 'string' && /^[1-9][0-9]{0,19}$/.test(value);
const plain = (value) => (typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '');

export function pictureURL(value) {
  if (!value) return null;
  const url = URL.parse(value, origin);
  if (!url || url.username || url.password) return null;
  if (
    url.origin === origin &&
    /^\/(repos\/[ab]\/\d+\/raw\/commit\/[a-f0-9]{40}\/|system\/media_attachments\/|api\/content\/\d+\/render-assets\/[a-f0-9]{64}\/)/.test(
      url.pathname,
    )
  )
    return url.href;
  if (
    url.origin === 'https://7269-rin-d4g27fex665629d82-1318633944.tcb.qcloud.la' ||
    (url.origin === 'https://rin-d4g27fex665629d82.api.tcloudbasegateway.com' &&
      url.pathname.startsWith('/v1/storages/object/public/'))
  )
    return url.href;
  return null;
}

// User, publication and social IDs are decimal strings, including 18–19 digit IDs.
export function profile(data) {
  if (data?.id !== uid || data.username !== username || !plain(data.displayName))
    throw Error('Unexpected author');
  return {
    name: plain(data.displayName),
    username,
    url: origin + '/@' + username,
    bio: plain(data.bio),
    location: plain(data.location),
    avatar: pictureURL(data.avatarUrl),
  };
}

const api = '/api/public/v1';
const account = api + '/users/' + username;

async function collection(kind, read) {
  const entries = new Map();
  const seen = new Set();
  let token;
  do {
    const params = new URLSearchParams({ pageSize: '30' });
    if (token) params.set('pageToken', token);
    const page = await read(account + '/' + kind + 's?' + params);
    if (!Array.isArray(page?.items)) throw Error('Invalid ' + kind + ' collection');
    for (const item of page.items) {
      if (
        item.type !== kind ||
        item.authorId !== uid ||
        !decimal(item.id) ||
        !Number.isFinite(Date.parse(item.publishedAt))
      )
        throw Error('Unexpected ' + kind + ' identity');
      entries.set(item.id, item);
    }
    token = page.nextPageToken;
    if (token === undefined) break;
    if (typeof token !== 'string' || !token || seen.has(token) || seen.size >= 200)
      throw Error('Bad continuation for ' + kind);
    seen.add(token);
  } while (token);
  return [...entries.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

export async function works(kind, read) {
  if (kind !== 'article' && kind !== 'book') throw Error('Unknown work type');
  const items = await collection(kind, read);
  return items.map((item) => {
    const title = plain(item.title);
    if (!title) throw Error('Missing title ' + item.id);
    return {
      id: item.id,
      kind,
      title,
      date: item.publishedAt,
      summary: plain(item.excerpt).slice(0, 220),
      tags: item.tags.map((t) => plain(t.displayName)).filter(Boolean),
      url: (kind === 'book' ? '/b/' : '/a/') + item.id,
      cover: kind === 'book' ? pictureURL(item.coverUrl) : null,
    };
  });
}

export async function notes(read) {
  const items = await collection('post', read);
  return items.map((item) => ({
    id: item.id,
    url: '/p/' + item.id,
    date: item.publishedAt,
    content: item.html,
    warning: plain(item.contentWarning) || (item.sensitive ? '敏感内容' : ''),
    media: item.media
      .filter((m) => m.type === 'image')
      .map((m) => ({ src: pictureURL(m.url), alt: plain(m.description) })),
  }));
}

export async function fetchHome(read) {
  const user = profile(await read(account));
  const articles = await works('article', read);
  const books = await works('book', read);
  if (!articles.length && !books.length) throw Error('Empty publication feed');
  return { user, articles, books, tweets: await notes(read) };
}

export async function publication(work, read) {
  const { kind, id } = work;
  const d = await read(api + '/' + kind + 's/' + id);
  if (d.id !== id || d.authorId !== uid || plain(d.title) !== work.title || d.type !== kind)
    throw Error('Publication changed ' + id);
  let pdf = null;
  if (d.pdf) {
    const { version, sha256, pages, bytes, fileUrl } = d.pdf;
    if (
      !Number.isSafeInteger(pages) ||
      pages < 1 ||
      !/^[a-f0-9]{64}$/.test(sha256) ||
      !/^v\d+-[a-f0-9]{64}$/.test(version) ||
      !Number.isSafeInteger(bytes) ||
      bytes < 1 ||
      fileUrl !== '/api/publications/' + kind + '/' + id + '/pdf/' + version + '/' + sha256 + '/file'
    )
      throw Error('PDF edition mismatch ' + id);
    pdf = { version, sha256, pages, bytes };
  }
  const commit = d.publicationCommit;
  if (d.format === 'pdf' && pdf) return { pages: [], commit, pdf };
  if (d.format !== 'html') throw Error('Missing published format ' + id);
  const seen = new Set();
  const pages = kind === 'article' ? [d.html] : d.sections.map((section) => {
    if (!section.id || seen.has(section.id)) throw Error('Bad book section ' + id);
    seen.add(section.id);
    return section.html;
  });
  if (!pages.length || pages.some((p) => typeof p !== 'string' || !p.trim()))
    throw Error('Missing rendered content ' + id);
  return { pages, commit, pdf };
}

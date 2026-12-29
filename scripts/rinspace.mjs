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
  if (data?.id !== uid || data.username !== username || !plain(data.display_name))
    throw Error('Unexpected author');
  return {
    name: plain(data.display_name),
    username,
    url: origin + '/@' + username,
    bio: plain(data.bio),
    location: plain(data.location),
    avatar: pictureURL(data.avatar),
  };
}

export async function works(kind, read) {
  const items = new Map();
  for (let page = 1; page <= 100; page++) {
    const params = new URLSearchParams({
      username,
      type: kind,
      order: 'newest',
      page: String(page),
      size: '50',
    });
    const batch = await read('/api/content?' + params);
    if (!Array.isArray(batch?.items) || batch.page !== page || !(batch.pageSize > 0))
      throw Error('Unexpected content response');
    const start = items.size;
    for (const item of batch.items) {
      if (item.status !== 'published' || item.authorUid !== uid || item.type !== kind) continue;
      const title = plain(item.title);
      if (!title || !decimal(item.id) || !Number.isFinite(Date.parse(item.publishedAt)))
        throw Error('Bad publication metadata');
      items.set(item.id, {
        id: item.id,
        kind: kind === 'book' ? 'book' : 'article',
        title,
        date: item.publishedAt,
        summary: plain(item.excerpt).slice(0, 220),
        tags: (item.tag_items || []).map((t) => plain(t.display_name)).filter(Boolean),
        url: (kind === 'book' ? '/b/' : '/a/') + item.id,
        cover: kind === 'book' ? pictureURL(item.coverUrl) : null,
      });
    }
    if (batch.items.length < batch.pageSize)
      return [...items.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    if (start === items.size) throw Error('Feed did not advance');
  }
  throw Error('Unexpected number of pages');
}

export async function notes(read) {
  // Resolve the inner account through the verified outer account, then require the
  // author on each public status. Self-replies are part of the author's own threads.
  const { accountId } = await read('/api/social/accounts/' + uid + '/statuses');
  if (!decimal(accountId)) throw Error('Missing social account');
  const posts = new Map(),
    cursors = new Set();
  let cursor = '';
  do {
    if (cursors.has(cursor) || cursors.size >= 200) throw Error('Invalid status cursor');
    cursors.add(cursor);
    const page = await read(
      '/api/v1/accounts/' +
        accountId +
        '/statuses?exclude_replies=true&exclude_reblogs=true&limit=40' +
        (cursor ? '&max_id=' + cursor : ''),
    );
    if (!Array.isArray(page)) throw Error('Bad status feed');
    for (const item of page) {
      if (
        item.visibility !== 'public' ||
        item.reblog ||
        item.account?.id !== accountId ||
        item.account?.acct !== username ||
        (item.in_reply_to_id && item.in_reply_to_account_id !== accountId)
      )
        continue;
      if (!decimal(item.id) || !Number.isFinite(Date.parse(item.created_at))) throw Error('Bad status');
      const media = (item.media_attachments || [])
        .filter((m) => m.type === 'image')
        .map((m) => ({ src: pictureURL(m.url), alt: plain(m.description) }));
      posts.set(item.id, {
        id: item.id,
        url: '/p/' + item.id,
        date: item.created_at,
        content: item.content || '',
        warning: plain(item.spoiler_text) || (item.sensitive ? '敏感内容' : ''),
        media,
      });
    }
    if (page.length < 40) break;
    cursor = page.at(-1).id;
    if (!decimal(cursor)) throw Error('Bad status cursor');
  } while (cursor);
  return [...posts.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

export async function fetchHome(read) {
  const user = profile(await read('/api/personal/user/info?username=' + username));
  const articles = await works('blog', read);
  const books = await works('book', read);
  if (!articles.length && !books.length) throw Error('Empty publication feed');
  return { user, articles, books, tweets: await notes(read) };
}

function section(body, name) {
  const start = '[[RIN_' + name + ']]';
  const end = '[[/RIN_' + name + ']]';
  const last = body.lastIndexOf(end),
    first = body.lastIndexOf(start, last);
  return first < 0 || last < 0 ? '' : body.slice(first + start.length, last).trim();
}

export function articleHTML(body) {
  const encoded = section(body, 'MARKDOWN_RENDER');
  if (!encoded) return section(body, 'WRITER');
  const { result } = JSON.parse(Buffer.from(encoded, 'base64url').toString());
  const bundle = result?.inline;
  if (
    bundle?.state !== 'final' ||
    bundle.contentKind !== 'markdown' ||
    bundle.bundleHash !== result.resultHash ||
    bundle.pages.length !== 1 ||
    bundle.pages[0].fragmentFormat !== 'html'
  )
    throw Error('Invalid Markdown edition');
  return bundle.pages[0].fragment;
}

export async function publication(work, read) {
  const { kind, id } = work;
  const d = await read('/api/content/' + id);
  if (
    d.id !== id ||
    d.authorUid !== uid ||
    d.status !== 'published' ||
    plain(d.title) !== work.title ||
    d.type !== (kind === 'book' ? 'book' : 'blog')
  )
    throw Error('Publication changed ' + id);
  const commit = d.publicationCommit;
  let pdf = null;
  if (d.publicationPdf) {
    const meta = await read('/api/publications/' + kind + '/' + id + '/pdf');
    const { version, sha256, pages, bytes } = meta;
    if (
      meta.id !== id ||
      meta.kind !== kind ||
      meta.mediaType !== 'application/pdf' ||
      !Number.isSafeInteger(pages) ||
      pages < 1 ||
      version !== d.publicationPdf.version ||
      sha256 !== d.publicationPdf.sha256 ||
      !/^[a-f0-9]{64}$/.test(sha256) ||
      !/^v\d+-[a-f0-9]{64}$/.test(version) ||
      !Number.isSafeInteger(bytes) ||
      bytes < 1 ||
      meta.fileUrl !== '/api/publications/' + kind + '/' + id + '/pdf/' + version + '/' + sha256 + '/file'
    )
      throw Error('PDF edition mismatch ' + id);
    pdf = { version, sha256, pages, bytes };
  }
  const pages = [];
  if (kind === 'article') pages.push(articleHTML(d.body));
  else {
    const seen = new Set();
    let cursor = '',
      count;
    do {
      const entry = await read(
        '/api/books/' + id + '/read' + (cursor ? '?section=' + encodeURIComponent(cursor) : ''),
      );
      const page = entry.page;
      count ??= entry.pageCount;
      if (
        !page?.id ||
        seen.has(page.id) ||
        (cursor && cursor !== page.id) ||
        entry.post?.id !== id ||
        entry.post.authorUid !== uid ||
        entry.post.status !== 'published' ||
        commit !== entry.publicationCommit ||
        !Number.isInteger(count) ||
        entry.pageCount !== count ||
        count > 1000 ||
        seen.size >= count
      )
        throw Error('Book edition mismatch ' + id);
      seen.add(page.id);
      pages.push(page.html);
      cursor = entry.next?.id;
    } while (cursor);
    if (pages.length !== count) throw Error('Missing book pages ' + id);
  }
  const hasPdfMarker = (s) => /\bdata-rin-pdf\s*=/.test(s);
  if (pages.every((p) => !p || hasPdfMarker(p)) && pdf) pages.length = 0;
  if ((!pdf && !pages.length) || pages.some((p) => !p || hasPdfMarker(p)))
    throw Error('Missing rendered content ' + id);
  return { pages, commit, pdf };
}

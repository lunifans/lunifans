import test from 'node:test';
import assert from 'node:assert/strict';
import { articleHTML, publication, fetchHome, notes, pictureURL, profile, works } from './rinspace.mjs';

const id = '2065328952330686464';
const author = {
  username: 'lunifans',
  id,
  display_name: 'Lunifans',
  mobile: 'private',
  about_html: '<script>unsafe</script>',
};
const article = {
  authorUid: id,
  id: '25',
  title: 'Test A',
  type: 'blog',
  status: 'published',
  publishedAt: '2026-12-20T00:00:00Z',
};

test('only expose selected public profile fields and bind to the right author', () => {
  const a = profile(author);
  assert.equal(a.name, 'Lunifans');
  assert.equal('mobile' in a, false);
  assert.equal('about_html' in a, false);
  assert.throws(() => profile({ ...author, id: '100' }));
});

test('paginate irrespective of count, exclude drafts and foreign works, deduplicate', async () => {
  const data = [
    [article, { ...article, id: '26', status: 'draft' }],
    [
      { ...article, id: '9', authorUid: '123' },
      { ...article, id: '5', title: '代数群' },
    ],
    [article],
  ];
  const result = await works('blog', async (path) => {
    const params = new URL(path, 'https://rinspace.com').searchParams;
    assert.equal(params.get('username'), 'lunifans');
    assert.equal(params.has('include_drafts'), false);
    const page = Number(params.get('page'));
    return { page, pageSize: 2, count: 2, items: data[page - 1] };
  });
  assert.deepEqual(
    result.map((x) => x.id),
    ['25', '5'],
  );
  assert.equal(result[0].url, '/a/25');
});

test('invalid or looping feeds cannot overwrite the site', async () => {
  await assert.rejects(works('blog', async () => ({ error: true })));
  await assert.rejects(
    works('blog', async (path) => ({
      page: Number(new URL(path, 'https://rinspace.com').searchParams.get('page')),
      pageSize: 1,
      items: [article],
    })),
  );
  await assert.rejects(
    fetchHome(async (path) =>
      path.startsWith('/api/personal/') ? author : { page: 1, pageSize: 50, items: [] },
    ),
  );
});
test('only allow public HTTPS artwork from known locations', () => {
  for (const url of [
    'https://example.com/other',
    'http://127.0.0.1/',
    '/api/identity/v1/session',
    'data:image/svg+xml,hi',
  ])
    assert.equal(pictureURL(url), null);
  assert.equal(
    pictureURL('/system/media_attachments/files/1.jpg'),
    'https://rinspace.com/system/media_attachments/files/1.jpg',
  );
});
import { destination, renderPost, renderWork } from './content.mjs';
import { figureURL } from './media.mjs';

const entry = {
  id: '117825257767771483',
  account: { id: '77', acct: 'lunifans' },
  created_at: article.publishedAt,
  visibility: 'public',
  content: '<p>one &amp; two</p><script>bad</script>',
};
const paths = new Set(['/a/25', '/b/4', '/p/' + entry.id]);
test('preserve post IDs and self-threads, exclude foreign, non-public and boosted posts', async () => {
  const result = await notes(async (path) => {
    if (path === '/api/social/accounts/' + id + '/statuses') return { accountId: '77' };
    assert.ok(path.startsWith('/api/v1/accounts/77/statuses?exclude_replies=true&exclude_reblogs=true'));
    return [
      entry,
      entry,
      { ...entry, id: '1', visibility: 'unlisted' },
      { ...entry, id: '2', visibility: 'private' },
      { ...entry, id: '3', reblog: {} },
      { ...entry, id: '4', account: { id: '2', acct: 'lunifans' } },
      { ...entry, id: '5', in_reply_to_id: '6', in_reply_to_account_id: '1' },
      { ...entry, id: '6', in_reply_to_id: '7', in_reply_to_account_id: '77', sensitive: true },
      {
        ...entry,
        id: '7',
        content: '',
        media_attachments: [{ type: 'image', url: '/system/media_attachments/files/2.jpg' }],
      },
    ];
  });
  assert.deepEqual(
    result.map((n) => n.url),
    ['/p/117825257767771483', '/p/6', '/p/7'],
  );
  assert.ok(result[1].warning);
  assert.equal(result[2].media.length, 1);
  assert.deepEqual(renderPost(result[0].content, paths), { html: '<p>one &amp; two</p>', text: 'one & two' });
  await assert.rejects(
    notes(async (path) => (path.startsWith('/api/social/') ? { accountId: '77' } : Array(40).fill(entry))),
    /cursor/,
  );
});

test('link only mirrored content locally and strip unsafe markup', () => {
  assert.equal(destination('https://rinspace.com/a/25/title?ref=old', paths), '/a/25');
  assert.equal(destination('/books/4', paths), '/b/4');
  assert.equal(destination('/p/' + entry.id, paths), '/p/' + entry.id);
  assert.equal(destination('https://example.org/a/25', paths), 'https://example.org/a/25');
  assert.equal(destination('javascript:void(0)', paths), '');
  assert.equal(renderPost('<a href="javascript:alert(1)">Hi</a><iframe>bad</iframe>', paths).html, 'Hi');
  const page =
    '<h2 id="x">A</h2><a href="#x">link</a><p onclick="bad()" style="color:red;position:fixed">ok</p><script>bad()</script><style class="rin-mathjax-chtml-style">body{display:none}mjx-c{background:url(https://example.org/)}</style>';
  const res = renderWork({ url: '/a/25' }, [page, page], null, paths);
  assert.deepEqual(
    res.toc.map((t) => t.id),
    ['text-x', 'text-part1-x'],
  );
  assert.match(res.html, /href="#text-part1-x"/);
  assert.doesNotMatch(res.html, /onclick|bad|fixed|<script/);
  assert.doesNotMatch(res.css, /body|url/);
  assert.match(res.css, /\.prose mjx-c/);
});

test('resolve images inside the published commit', () => {
  const work = { url: '/b/4' },
    commit = 'd'.repeat(40);
  assert.equal(
    figureURL('./img/plot.png', work, commit),
    'https://rinspace.com/repos/b/4/raw/commit/' + commit + '/img/plot.png',
  );
  assert.equal(figureURL('../file.png', work, commit), null);
  assert.throws(() => renderWork(work, ['<img src="https://unapproved.invalid/image.png">'], commit, paths));
});

test('select the final rendered article without leaking the source', () => {
  const body = '[[RIN_WRITER]]<p>TeX</p>[[/RIN_WRITER]]';
  assert.equal(articleHTML(body), '<p>TeX</p>');
  const md = (state) =>
    '[[RIN_MARKDOWN_RENDER]]' +
    Buffer.from(
      JSON.stringify({
        result: {
          resultHash: 'r',
          inline: {
            state,
            contentKind: 'markdown',
            bundleHash: 'r',
            pages: [{ fragmentFormat: 'html', fragment: '<p>A</p>' }],
          },
        },
      }),
    ).toString('base64url') +
    '[[/RIN_MARKDOWN_RENDER]]';
  assert.equal(articleHTML(body + md('final')), '<p>A</p>');
  assert.throws(() => articleHTML(body + md('pending')));
});

test('read every book section from a consistent published edition', async () => {
  const post = { ...article, type: 'book', publicationCommit: 'v1' };
  const work = { id: post.id, kind: 'book', title: post.title };
  const read = async (path) => {
    if (path === '/api/content/25') return post;
    const second = path.endsWith('?section=two');
    return {
      post,
      publicationCommit: 'v1',
      pageCount: 2,
      page: { id: second ? 'two' : 'one', html: second ? 'B' : 'A' },
      next: second ? null : { id: 'two' },
    };
  };
  assert.deepEqual((await publication(work, read)).pages, ['A', 'B']);
  for (const change of [{ publicationCommit: 'v2' }, { pageCount: 3 }, { page: { id: 'one' } }]) {
    await assert.rejects(
      publication(work, async (path) =>
        path.includes('?') ? { ...(await read(path)), ...change } : read(path),
      ),
      /edition mismatch/,
    );
  }
  await assert.rejects(
    publication(work, async (path) => ({ ...(await read(path)), next: null })),
    /Missing book pages/,
  );
});

test('PDF-only works need a verified versioned file and public metadata', async () => {
  const sha256 = 'a'.repeat(64),
    version = 'v1-' + sha256;
  const meta = {
    id: article.id,
    kind: 'article',
    sha256,
    version,
    pages: 3,
    bytes: 200,
    mediaType: 'application/pdf',
    fileUrl: '/api/publications/article/25/pdf/' + version + '/' + sha256 + '/file',
  };
  const post = {
    ...article,
    body: '[[RIN_WRITER]]<div data-rin-pdf="1"></div>[[/RIN_WRITER]]',
    publicationPdf: { version, sha256 },
  };
  const read = (override) => async (path) => (path.endsWith('pdf') ? { ...meta, ...override } : post);
  const result = await publication({ ...article, kind: 'article' }, read({}));
  assert.equal(result.pages.length, 0);
  assert.equal(result.pdf.pages, 3);
  await assert.rejects(
    publication({ ...article, kind: 'article' }, read({ fileUrl: 'https://example.org/file' })),
    /PDF edition mismatch/,
  );
});

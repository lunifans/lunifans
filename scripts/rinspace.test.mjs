import test from 'node:test';
import assert from 'node:assert/strict';
import { publication, fetchHome, notes, pictureURL, profile, works } from './rinspace.mjs';

const id = '2065328952330686464';
const author = {
  username: 'lunifans',
  id,
  displayName: 'Lunifans',
  mobile: 'private',
  about_html: '<script>unsafe</script>',
};
const article = {
  authorId: id,
  id: '25',
  title: 'Test A',
  type: 'article',
  tags: [{ displayName: 'Geometry' }],
  publishedAt: '2026-12-20T00:00:00Z',
};

test('only expose selected public profile fields and bind to the right author', () => {
  const a = profile(author);
  assert.equal(a.name, 'Lunifans');
  assert.equal('mobile' in a, false);
  assert.equal('about_html' in a, false);
  assert.throws(() => profile({ ...author, id: '100' }));
});

test('use only v1 public resources and preserve the original IDs', async () => {
  const seen = [];
  const home = await fetchHome(async (path) => {
    seen.push(path);
    if (path.endsWith('/lunifans')) return author;
    if (path.includes('/articles?')) return { items: [article] };
    return { items: [] };
  });
  assert.deepEqual(seen, ['', '/articles?pageSize=30', '/books?pageSize=30', '/posts?pageSize=30']
    .map((suffix) => '/api/public/v1/users/lunifans' + suffix));
  assert.equal(home.articles[0].url, '/a/25');
  assert.deepEqual(home.articles[0].tags, ['Geometry']);
});

test('advance on empty or duplicate pages and treat tokens as opaque', async () => {
  const data = [
    { items: [article], nextPageToken: 'T-1' },
    { items: [], nextPageToken: 'T_2' },
    { items: [article, { ...article, id: '5' }] },
  ];
  const result = await works('article', async (path) => {
    const params = new URL(path, 'https://rinspace.com').searchParams;
    assert.equal(params.get('pageToken'), [null, 'T-1', 'T_2'][3 - data.length]);
    return data.shift();
  });
  assert.deepEqual(result.map((x) => x.id), ['25', '5']);
});

test('invalid, looping and foreign feeds cannot overwrite the site', async () => {
  await assert.rejects(works('article', async () => ({ error: true })));
  await assert.rejects(works('article', async () => ({ items: [], nextPageToken: 'stuck' })));
  await assert.rejects(works('book', async () => ({ items: [article] })));
  await assert.rejects(works('article', async () => ({ items: [{ ...article, authorId: '1' }] })));
  await assert.rejects(fetchHome(async (path) => path.endsWith('lunifans') ? author : { items: [] }));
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
  authorId: id,
  publishedAt: article.publishedAt,
  type: 'post',
  media: [],
  html: '<p>one &amp; two</p><script>bad</script>',
};
const paths = new Set(['/a/25', '/b/4', '/p/' + entry.id]);

test('preserve public post IDs, self-threads, warnings and alt text', async () => {
  const result = await notes(async () => ({
    items: [
      { ...entry, sensitive: true, inReplyToId: '7' },
      { ...entry, id: '9', contentWarning: 'warning',
        media: [{ type: 'image', url: '/system/media_attachments/files/1.jpg', description: 'figure' }] },
    ],
  }));
  assert.equal(result[0].url, '/p/' + entry.id);
  assert.equal(result[0].warning, '敏感内容');
  assert.equal(result[1].warning, 'warning');
  assert.equal(result[1].media[0].alt, 'figure');
  assert.equal(renderPost(result[0].content, paths).text, 'one & two');
  await assert.rejects(notes(async () => ({ items: [{ ...entry, authorId: '9' }] })));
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

test('accept only rendered HTML and check publication identity', async () => {
  const work = { id: article.id, kind: 'article', title: article.title };
  const data = { ...article, format: 'html', html: '<p>Published</p>' };
  const result = await publication(work, async (path) => {
    assert.equal(path, '/api/public/v1/articles/25');
    return data;
  });
  assert.deepEqual(result.pages, [data.html]);
  await assert.rejects(publication(work, async () => ({ ...data, html: '', body: 'source' })));
  await assert.rejects(publication(work, async () => ({ ...data, authorId: '9' })));
});

test('all sections of one book come from one snapshot', async () => {
  const work = { kind: 'book', id: '4', title: 'Geometry' };
  const first = { id: 'ch1', html: '<p>One</p>' };
  const last = { id: 'ch2', html: '<p>Two</p>' };
  const data = { ...work, type: 'book', authorId: id, format: 'html', sections: [first, last] };
  let calls = 0;
  const book = await publication(work, async (path) => {
    assert.equal(path, '/api/public/v1/books/4');
    calls++;
    return data;
  });
  assert.equal(calls, 1);
  assert.deepEqual(book.pages, [first.html, last.html]);
  for (const sections of [[], [first, first], [{ ...last, html: '' }]])
    await assert.rejects(publication(work, async () => ({ ...data, sections })));
});

test('PDF-only works need a verified versioned file and public metadata', async () => {
  const work = { id: article.id, kind: 'article', title: article.title };
  const version = 'v1-' + 'b'.repeat(64);
  const sha256 = 'a'.repeat(64);
  const pdf = { version, sha256, pages: 3, bytes: 222,
    fileUrl: '/api/publications/article/25/pdf/' + version + '/' + sha256 + '/file' };
  const run = (pdf) => publication(work, async () => ({ ...article, format: 'pdf', pdf }));
  assert.deepEqual((await run(pdf)).pages, []);
  await assert.rejects(run(null));
  await assert.rejects(run({ ...pdf, sha256: 'b'.repeat(64) }));
  await assert.rejects(run({ ...pdf, fileUrl: 'https://example.org/private.pdf' }));
  await assert.rejects(run({ ...pdf, bytes: -1 }));
});

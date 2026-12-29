import { articles, books, tweets, day } from '../site';
export function GET() {
  const works = [...articles, ...books].map((w) => ({
    url: w.url,
    kind: w.kind === 'book' ? '书籍' : '文章',
    title: w.title.replaceAll('$', ''),
    terms: [w.summary, ...w.tags, day(w.date)].join(' '),
  }));
  const notes = tweets.map((t) => ({
    url: t.url,
    kind: '推文',
    title: t.text || '图片 · ' + day(t.date),
    terms: day(t.date),
  }));
  return Response.json([...works, ...notes]);
}

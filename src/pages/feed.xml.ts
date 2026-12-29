import { user, articles, books, tweets } from '../site';

function xml(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}
export function GET() {
  const items = [...articles, ...books, ...tweets]
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .map((entry) => {
      const work = 'title' in entry;
      const title = work ? entry.title : entry.text.slice(0, 60) || '图片推文';
      const summary = work
        ? entry.summary
        : entry.warning ||
          entry.html.replaceAll('href="/', 'href="https://lunifans.com/') +
            entry.media
              .filter((m) => m.src)
              .map((m) => '<img src="https://lunifans.com' + m.src + '">')
              .join('');
      const guid = work ? 'rinspace:' + entry.id : 'rinspace:p:' + entry.id;
      return (
        '<item><title>' +
        xml(title) +
        '</title><link>https://lunifans.com' +
        entry.url +
        '</link><guid isPermaLink="false">' +
        guid +
        '</guid><pubDate>' +
        new Date(entry.date).toUTCString() +
        '</pubDate><description>' +
        xml(summary) +
        '</description></item>'
      );
    })
    .join('\n');
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>' +
      xml(user.name) +
      '</title><link>https://lunifans.com/</link><description>文章、书籍与推文</description>' +
      items +
      '</channel></rss>',
    { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } },
  );
}

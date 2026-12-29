import { user, articles, books } from '../../.cache/site.json';

function xml(text:string) {
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
export function GET() {
  const items = [...articles, ...books].sort((a,b)=> Date.parse(b.date)-Date.parse(a.date))
    .map(entry => '<item><title>'+xml(entry.title)+'</title><link>'+xml(entry.url)+'</link><guid isPermaLink="false">rinspace:'+entry.id+'</guid><pubDate>'+new Date(entry.date).toUTCString()+'</pubDate><description>'+xml(entry.summary)+'</description></item>').join('\n');
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>'+xml(user.name)+'</title><link>https://lunifans.com/</link><description>文章与书籍</description>'+items+'</channel></rss>',{headers:{'Content-Type':'application/rss+xml; charset=utf-8'}});
}

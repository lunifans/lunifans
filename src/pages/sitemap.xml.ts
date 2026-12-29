import { articles, books, tweets } from '../site';
export function GET() {
  const urls = [
    '/',
    '/articles',
    '/books',
    '/posts',
    ...[...articles, ...books, ...tweets].map((w) => w.url),
  ];
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      urls.map((p) => '<url><loc>https://lunifans.com' + p + '</loc></url>').join('') +
      '</urlset>',
  );
}

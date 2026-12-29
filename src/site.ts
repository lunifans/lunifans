import katex from 'katex';
import data from '../.cache/site/site.json';

export interface Work {
  id: string;
  kind: 'article' | 'book';
  url: string;
  title: string;
  summary: string;
  date: string;
  tags: string[];
  cover: string | null;
  revision: string;
  html: boolean;
  math: string | null;
  toc: { title: string; id: string; level: number }[];
  pdf: { version: string; sha256: string; pages: number; bytes: number } | null;
}
export interface Post {
  id: string;
  url: string;
  text: string;
  html: string;
  date: string;
  warning: string;
  media: { src: string | null; alt: string }[];
}
export const { user, articles, books, tweets } = data as {
  user: { name: string; username: string; url: string; bio: string; location: string; avatar: string | null };
  articles: Work[];
  books: Work[];
  tweets: Post[];
};
export const day = (iso: string) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date(iso));
export const timestamp = (iso: string) =>
  day(iso) +
  ' ' +
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit' }).format(
    new Date(iso),
  );
export const pdfURL = (work: Work) => work.url + (work.html ? '?view=pdf' : '');
export function richText(value: string) {
  return value
    .split(/(\$[^$]+\$)/gu)
    .map((s, i) =>
      i % 2
        ? katex.renderToString(s.slice(1, -1).replaceAll('\\\\', '\\'), {
            output: 'mathml',
            throwOnError: false,
            trust: false,
            maxExpand: 200,
            maxSize: 6,
          })
        : s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    )
    .join('');
}

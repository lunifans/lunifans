import { parseFragment } from 'parse5';
import postcss from 'postcss';
import katex from 'katex';
import { origin } from './rinspace.mjs';
import { figureURL } from './media.mjs';

const elements = new Set(
  'a article aside b blockquote br caption cite code col colgroup dd del details div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img kbd li mark ol p pre q s samp section small span strong sub summary sup table tbody td tfoot th thead tr u ul var wbr math mfrac mi mmultiscripts mn mo mover mprescripts mroot mrow mspace msqrt msub msubsup msup mtable mtd mtext mtr munder munderover'.split(
    ' ',
  ),
);
const skip = new Set(
  'style script iframe object embed form template svg video audio input button noscript nav'.split(' '),
);
const attributes = new Set(
  'alt title lang dir rowspan colspan start scope aria-hidden accent accentunder align atop columnalign columnspacing data-array-padding data-frame-styles data-vertical-align delims display displaystyle extra fence form jax justify limits lineno linethickness lspace mathvariant minsize noic overflow rowspacing rspace scriptlevel size space stretchy symmetric texclass unselectable variant width height'.split(
    ' ',
  ),
);
const inlineRule =
  /^(?:color|background-color|--ltx-fg-color|font-(?:family|size|style|weight)|list-style-type|border|display|vertical-align|text-align|math-shift|position|top|left|right|bottom|(?:min-|max-)?(?:width|height)|(?:margin|padding)(?:-(?:top|bottom|left|right))?)$/;
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const attr = (n, k) => n.attrs?.find((a) => a.name === k)?.value || '';
const oneLine = (s) => s.replace(/\s+/gu, ' ').trim();
const decode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const children = (n) => n.childNodes || [];
function words(n) {
  if (n.nodeName === '#text') return n.value;
  if (skip.has(n.tagName) || n.tagName === 'mjx-assistive-mml') return '';
  return children(n).map(words).join('') + (/^(?:p|br|h[1-6])$/.test(n.tagName) ? ' ' : '');
}
function inline(s) {
  return s
    .split(';')
    .filter((rule) => {
      const [prop, value] = rule.split(':').map((part) => part.trim());
      return (
        inlineRule.test(prop) &&
        value &&
        /^[a-z0-9 %,.#()_-]+$/i.test(value) &&
        !/(?:url|expression|var|attr)\s*\(|fixed|sticky/i.test(rule)
      );
    })
    .join(';');
}

// Only renderer-generated MathJax rules can cross the publishing boundary.
// Keep fonts local and scope every selector to this work's text.
function mathCSS(source) {
  const doc = postcss.parse(source);
  doc.walkAtRules((rule) => {
    if (rule.name !== 'font-face') rule.remove();
    else rule.params = '';
  });
  doc.walkRules((rule) => {
    if (
      !rule.selectors.every(
        (selector) =>
          /^(mjx-|\.NCM-|\[script-align)/i.test(selector.trim()) && !/[{}<>@\\]|:has\(/i.test(selector),
      )
    )
      rule.remove();
    else rule.selectors = rule.selectors.map((selector) => '.prose ' + selector);
  });
  doc.walkDecls((d) => {
    if (
      d.prop === 'src' &&
      d.parent.type === 'atrule' &&
      /^url\(["']?\/fonts\/mathjax-newcm\/woff2\/mjx-ncm-[a-z0-9-]+\.woff2["']?\) format\(["']woff2["']\)$/i.test(
        d.value,
      )
    )
      return;
    if (d.parent.type === 'atrule' && (d.prop !== 'font-family' || !/^MJX-[a-z0-9-]+$/i.test(d.value)))
      d.remove();
    else if (
      /url\s*\(|image-set|expression|fixed|sticky|[<>@]/i.test(d.value) ||
      (d.prop !== 'content' && d.value.includes('\\'))
    )
      d.remove();
  });
  doc.walkComments((c) => c.remove());
  return doc.toString();
}

export function destination(value, paths) {
  const u = URL.parse(value, origin);
  if (!u || u.username || u.password || !['https:', 'http:', 'mailto:'].includes(u.protocol)) return '';
  if (u.origin === origin) {
    const hit = u.pathname.match(/^\/(a|b|books|p)\/(\d+)(?:\/|$)/);
    if (hit) {
      const path = '/' + (hit[1] === 'books' ? 'b' : hit[1]) + '/' + hit[2];
      if (paths.has(path)) return path + u.hash;
    }
  }
  return u.href;
}

export function renderPost(source, paths) {
  const tree = parseFragment(source);
  function render(n) {
    if (n.nodeName === '#text') return esc(n.value);
    if (skip.has(n.tagName)) return '';
    if (n.tagName === 'br') return '<br>';
    const text = children(n).map(render).join('');
    if (n.tagName === 'a') {
      const url = destination(attr(n, 'href'), paths);
      if (url) return '<a rel="noreferrer" href="' + esc(url) + '">' + text + '</a>';
    }
    if (['p', 'b', 'i', 'em', 'strong', 'blockquote'].includes(n.tagName))
      return '<' + n.tagName + '>' + text + '</' + n.tagName + '>';
    return text;
  }
  return { html: render(tree), text: oneLine(words(tree)) };
}

export function renderWork(work, pages, commit, paths) {
  const toc = [],
    ids = new Map(),
    known = new Set(),
    styles = new Set(),
    pictures = [],
    links = [];
  const fragments = pages.map((parse) => parseFragment(parse));
  const skipNode = (n) =>
    skip.has(n.tagName) || /\b(?:ltx_title_document|ltx_authors)\b/.test(attr(n, 'class'));
  function gather(n, index) {
    if (skipNode(n)) return;
    const id = attr(n, 'id');
    if (id || /^h[1-4]$/.test(n.tagName)) {
      let key = id || 's' + (known.size + 1);
      if (known.has(key)) key = 'part' + index + '-' + key;
      while (known.has(key)) key += '_';
      n.anchor = key;
      known.add(key);
      if (id) {
        ids.set(index + '#' + id, key);
        if (!ids.has(id)) ids.set(id, key);
      }
      if (/^h[1-4]$/.test(n.tagName) && oneLine(words(n)))
        toc.push({ id: 'text-' + key, title: oneLine(words(n)), level: Math.max(2, +n.tagName[1]) });
    }
    for (const child of children(n)) gather(child, index);
  }
  fragments.forEach(gather);
  function render(n, index) {
    if (n.nodeName === '#text') return esc(n.value);
    const name = n.tagName;
    if (name === 'style' && attr(n, 'class') === 'rin-mathjax-chtml-style') {
      styles.add(
        children(n)
          .map((c) => c.value)
          .join(''),
      );
      return '';
    }
    if (skipNode(n)) return '';
    const css = attr(n, 'class');
    if (css.split(/\s+/).includes('rin-deferred-math') && attr(n, 'data-rin-math-source')) {
      const tex = attr(n, 'data-rin-math-source');
      return katex.renderToString(tex, {
        trust: false,
        throwOnError: false,
        output: 'mathml',
        maxExpand: 500,
        maxSize: 8,
        strict: 'ignore',
        displayMode: css.includes('display'),
      });
    }
    let tag = name === 'h1' ? 'h2' : name;
    if (!elements.has(tag) && !/^mjx-[a-z0-9-]+$/.test(tag))
      return children(n)
        .map((c) => render(c, index))
        .join('');
    let attrs = n.anchor ? ' id="text-' + esc(n.anchor) + '"' : '';
    if (css) {
      const names = css
        .split(/\s+/)
        .filter((c) =>
          /^(?:ltx_|rin-|mjx-|NCM-|MathJax|aligned$|cases$|multiline-equation$|right-align$|shiki$)/.test(c),
        )
        .join(' ');
      if (names) attrs += ' class="' + esc(names) + '"';
    }
    for (const { name: key, value } of n.attrs) {
      if (attributes.has(key)) attrs += ' ' + key + '="' + esc(value) + '"';
      if (key === 'style' && inline(value)) attrs += ' style="' + esc(inline(value)) + '"';
    }
    if (tag === 'a') {
      const href = attr(n, 'href');
      let url = '';
      if (href.startsWith('#')) {
        const target = decode(href.slice(1));
        const key = ids.get(index + '#' + target) || ids.get(target);
        if (key) url = '#text-' + encodeURIComponent(key);
        else links.push(target);
      } else if (href) url = destination(href, paths);
      if (url) attrs += ' href="' + esc(url) + '"';
      else tag = 'span';
    }
    if (tag === 'img') {
      const url = figureURL(attr(n, 'src'), work, commit);
      if (!url) throw Error('Unrecognized image in ' + work.url);
      const token = 'data-image-' + pictures.length;
      pictures.push({ token, url, size: attr(n, 'width') + 'x' + attr(n, 'height') });
      return '<img' + attrs + ' loading="lazy" decoding="async" src="' + token + '">';
    }
    const inner = children(n)
      .map((child) => render(child, index))
      .join('');
    const html =
      '<' + tag + attrs + '>' + (['br', 'wbr', 'hr', 'col'].includes(tag) ? '' : inner + '</' + tag + '>');
    if (tag === 'table') return '<div class="table-scroll">' + html + '</div>';
    return html;
  }
  const html = fragments.map((f, i) => render(f, i)).join('\n');
  return {
    html,
    toc,
    pictures,
    links,
    css: [...styles].map(mathCSS).join('\n'),
    text: oneLine(fragments.map(words).join(' ')),
  };
}

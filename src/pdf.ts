type PdfLib = typeof import('pdfjs-dist');
type ViewerLib = typeof import('pdfjs-dist/web/pdf_viewer.mjs');
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => el<HTMLButtonElement>(id);
const lib = '/pdfjs/';
async function libraries() {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = lib + 'web/pdf_viewer.css';
  const styles = new Promise<void>((done, fail) => {
    link.onload = () => done();
    link.onerror = fail;
  });
  document.head.append(link);
  const pdf: PdfLib = await import(/* @vite-ignore */ lib + 'build/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc = lib + 'build/pdf.worker.min.mjs';
  const viewer: ViewerLib = await import(/* @vite-ignore */ lib + 'web/pdf_viewer.mjs');
  await styles;
  return { pdf, viewer };
}

async function getBytes() {
  const { id, kind, sha, version, bytes } = el('pdf').dataset;
  const base = 'https://rinspace.com/api/publications/' + kind + '/' + id + '/pdf';
  const fetchPublic = async (url: string) => {
    const r = await fetch(url, {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(45000),
    });
    if (!r.ok) throw Error(r.status === 409 ? 'changed' : 'unavailable');
    return r;
  };
  // The versioned route checks the current edition and visibility before streaming.
  // A withdrawn edition returns 404 and an updated edition returns 409.
  const file = await fetchPublic(base + '/' + version + '/' + sha + '/file');
  const raw = await file.arrayBuffer();
  if (raw.byteLength !== Number(bytes)) throw Error('changed');
  const digest = await crypto.subtle.digest('SHA-256', raw);
  if (Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('') !== sha)
    throw Error('changed');
  const download = el<HTMLAnchorElement>('pdf-download');
  download.href = URL.createObjectURL(new Blob([raw], { type: 'application/pdf' }));
  download.download = el('pdf-title').textContent + '.pdf';
  download.hidden = false;
  return new Uint8Array(raw);
}

export async function openPDF() {
  const [{ pdf, viewer: ui }, data] = await Promise.all([libraries(), getBytes()]);
  const task = pdf.getDocument({
    data,
    cMapUrl: lib + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: lib + 'standard_fonts/',
    wasmUrl: lib + 'wasm/',
    iccUrl: lib + 'iccs/',
  });
  const doc = await task.promise;
  if (doc.numPages !== Number(el('pdf').dataset.pages)) throw Error('changed');
  const eventBus = new ui.EventBus();
  const linkService = new ui.PDFLinkService({
    eventBus,
    externalLinkTarget: 2,
    externalLinkRel: 'noopener noreferrer',
  });
  const findController = new ui.PDFFindController({ eventBus, linkService });
  const container = el<HTMLDivElement>('pdf-scroll');
  const viewer = new ui.PDFViewer({
    container,
    eventBus,
    linkService,
    findController,
    removePageBorders: true,
    annotationMode: pdf.AnnotationMode.ENABLE,
    textLayerMode: 1,
  });
  linkService.setViewer(viewer);
  linkService.setDocument(doc);
  const count = doc.numPages;
  const key = 'pdf:' + el('pdf').dataset.sha;
  const number = el<HTMLInputElement>('page-number');
  const limit = (n: number) => Math.min(count, Math.max(1, Math.trunc(n) || 1));
  const go = (dest: number) => {
    viewer.currentPageNumber = limit(dest);
    number.value = String(viewer.currentPageNumber);
  };
  const hashPage = () => Number(new URLSearchParams(location.hash.slice(1)).get('page'));
  const start = hashPage();
  let saved = 1;
  try {
    saved = Number(localStorage.getItem(key)) || 1;
  } catch {}
  let ready = false,
    auto = true,
    fitWidth = false;
  const fit = () => {
    viewer.currentScaleValue = fitWidth ? 'page-width' : 'auto';
    auto = true;
  };
  function track(page: number) {
    number.value = String(page);
    button('previous').disabled = page <= 1;
    button('next').disabled = page >= count;
    if (!ready) return;
    try {
      localStorage.setItem(key, String(page));
    } catch {}
    if (page !== hashPage()) history.replaceState(null, '', '#page=' + page);
  }
  eventBus.on('pagesinit', () => {
    fit();
    go(start || saved);
    ready = true;
    track(viewer.currentPageNumber);
  });
  eventBus.on('pagerendered', ({ error }: { error?: unknown }) => {
    const message = document.querySelector<HTMLElement>('.pdf-message')!;
    message.hidden = !error;
    if (error) {
      message.querySelector('p')!.textContent = '此页无法显示，请下载 PDF。';
      message.querySelector('a')!.hidden = false;
    }
  });
  eventBus.on('pagechanging', ({ pageNumber }: { pageNumber: number }) => track(pageNumber));
  window.addEventListener('hashchange', () => go(hashPage() || 1));
  viewer.setDocument(doc);
  button('previous').onclick = () => go(viewer.currentPageNumber - 1);
  button('next').onclick = () => go(viewer.currentPageNumber + 1);
  number.onfocus = () => number.select();
  number.onchange = () => go(Number(number.value) || viewer.currentPageNumber);
  number.onkeydown = (event) => {
    if (event.key === 'Enter') {
      number.blur();
      container.focus();
    }
  };
  button('minus').onclick = () => {
    auto = false;
    viewer.decreaseScale();
  };
  button('plus').onclick = () => {
    auto = false;
    viewer.increaseScale();
  };
  button('fit').onclick = () => {
    fitWidth = true;
    fit();
  };
  let width = container.clientWidth;
  new ResizeObserver(() => {
    if (ready && auto && width !== container.clientWidth) fit();
    width = container.clientWidth;
  }).observe(container);
  const panel = el<HTMLDialogElement>('pdf-directory');
  const list = panel.querySelector('section')!;
  const outline = await doc.getOutline();
  function add(items: NonNullable<typeof outline>, depth: number) {
    for (const item of items) {
      const dest = item.dest;
      if (dest) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = item.title;
        b.style.paddingLeft = 16 + Math.min(depth, 5) * 13 + 'px';
        b.onclick = () => {
          panel.close();
          linkService.goToDestination(dest);
        };
        list.append(b);
      }
      if (item.items?.length) add(item.items, depth + 1);
    }
  }
  if (outline) add(outline, 0);
  const nav = button('bookmarks');
  nav.hidden = !list.childElementCount;
  nav.disabled = false;
  nav.onclick = () => panel.showModal();
  const bar = document.querySelector<HTMLElement>('.findbar')!;
  const query = bar.querySelector('input')!;
  const info = bar.querySelector('span')!;
  const open = () => {
    bar.hidden = false;
    query.focus();
    query.select();
  };
  const close = () => {
    bar.hidden = true;
    eventBus.dispatch('findbarclose', { source: bar });
    button('find').focus();
  };
  function find(repeat = false, back = false) {
    if (!repeat) info.textContent = '';
    eventBus.dispatch('find', {
      source: bar,
      type: repeat ? 'again' : '',
      query: query.value,
      caseSensitive: false,
      entireWord: false,
      highlightAll: true,
      findPrevious: back,
      matchDiacritics: false,
    });
  }
  query.oninput = () => find();
  query.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) find(true, e.shiftKey);
  };
  button('find').onclick = () => (bar.hidden ? open() : close());
  button('find-close').onclick = close;
  button('find-back').onclick = () => find(true, true);
  button('find-forward').onclick = () => find(true);
  // PDF.js reports indexing progress and selection changes on different events.
  type SearchUpdate = { matchesCount: { current: number; total: number }; state?: number; rawQuery?: string };
  function updateCount({ matchesCount: m, state, rawQuery }: SearchUpdate) {
    if (rawQuery !== undefined && rawQuery !== query.value) return;
    if (!query.value) info.textContent = '';
    else if (state === ui.FindState.NOT_FOUND) info.textContent = '未找到';
    else if (state !== ui.FindState.PENDING && m.total) info.textContent = m.current + ' / ' + m.total;
  }
  eventBus.on('updatefindmatchescount', updateCount);
  eventBus.on('updatefindcontrolstate', updateCount);
  document.addEventListener('keydown', (event) => {
    if (document.querySelector('dialog[open]')) return;
    if ((event.ctrlKey || event.metaKey) && event.key === 'f') {
      event.preventDefault();
      open();
    } else if (event.key === 'Escape' && !bar.hidden) close();
    else if (!(event.target instanceof HTMLInputElement)) {
      if (event.key === 'ArrowRight') go(viewer.currentPageNumber + 1);
      if (event.key === 'ArrowLeft') go(viewer.currentPageNumber - 1);
    }
  });
}

function readHTML() {
  const root = document.querySelector<HTMLElement>('.reading')!;
  const key = root.dataset.key!;
  const toggle = document.querySelector<HTMLButtonElement>('#open-toc');
  const sheet = document.querySelector<HTMLDialogElement>('#directory');
  const links = [...root.querySelectorAll<HTMLAnchorElement>('.toc .chapter-list a')];
  const headings = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))!);
  const steps = root.querySelectorAll<HTMLElement>('.section-steps');
  let selected = -1;
  function current() {
    let i = 0;
    for (const [k, heading] of headings.entries()) {
      if (heading.getBoundingClientRect().top > 108) break;
      i = k;
    }
    if (selected === i) return;
    links[selected]?.removeAttribute('aria-current');
    links[i].setAttribute('aria-current', 'location');
    selected = i;
    for (const controls of steps) {
      controls.hidden = false;
      for (const link of controls.querySelectorAll<HTMLAnchorElement>('[data-step]')) {
        const target = links[i + Number(link.dataset.step)];
        if (target) {
          link.href = target.hash;
          link.title = target.textContent || '';
          link.removeAttribute('aria-disabled');
        } else {
          link.removeAttribute('href');
          link.removeAttribute('title');
          link.setAttribute('aria-disabled', 'true');
        }
      }
    }
    const nav = links[i].parentElement!;
    const b = links[i].getBoundingClientRect();
    if (b.top < 45 || b.bottom > innerHeight - 30) nav.scrollTop += b.top - innerHeight / 3;
  }
  if (sheet && toggle) {
    const list = sheet.querySelector('section')!;
    toggle.onclick = () => {
      list.replaceChildren(...links.map((link) => link.cloneNode(true)));
      sheet.showModal();
      list.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
    };
    list.addEventListener('click', (e) => {
      if (e.target instanceof HTMLAnchorElement) sheet.close();
    });
    window.addEventListener('scroll', current, { passive: true });
    current();
  }
  // Browsers restore history entries themselves. Only resume a fresh, unanchored visit.
  const visit = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (!location.hash && visit?.type === 'navigate') {
    try {
      const y = Number(localStorage.getItem(key));
      if (y > 0)
        window.addEventListener(
          'load',
          () => {
            if (!scrollY && !location.hash) scrollTo(0, y);
          },
          { once: true },
        );
    } catch {}
  }
  window.addEventListener('pagehide', () => {
    try {
      localStorage.setItem(key, String(scrollY));
    } catch {}
  });
}
if (document.documentElement.dataset.format === 'pdf') {
  import('./pdf')
    .then((m) => m.openPDF())
    .catch((e) => {
      const el = document.querySelector<HTMLElement>('.pdf-message')!;
      el.querySelector('p')!.textContent =
        e.message === 'changed' ? 'PDF 版本已更新，请稍后重新打开。' : '暂时无法载入 PDF。';
      el.querySelector('a')!.hidden = false;
      console.error(e);
    });
} else readHTML();

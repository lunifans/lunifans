const dialog = document.querySelector<HTMLDialogElement>('#search')!;
const input = dialog.querySelector('input')!;
const results = dialog.querySelector('ul')!;
const searchStatus = dialog.querySelector('p')!;
const normalize = (s: string) => s.normalize('NFKC').toLowerCase();
let entries: { kind: string; title: string; url: string; terms: string }[] = [];
function search() {
  const terms = normalize(input.value.trim()).split(/\s+/);
  const hits = entries.filter((item) =>
    terms.every((term) => normalize(item.title + ' ' + item.terms + ' ' + item.kind).includes(term)),
  );
  searchStatus.textContent = hits.length ? '' : '没有匹配的内容';
  results.replaceChildren(
    ...hits.map((item) => {
      const li = document.createElement('li'),
        a = document.createElement('a'),
        label = document.createElement('span');
      label.textContent = item.kind;
      a.href = item.url;
      a.append(label, item.title);
      li.append(a);
      return li;
    }),
  );
  results.scrollTop = 0;
}
async function openSearch() {
  input.value = '';
  dialog.showModal();
  input.focus();
  if (!entries.length) {
    try {
      searchStatus.textContent = '正在读取索引…';
      const r = await fetch('/search.json');
      if (!r.ok) throw Error();
      entries = await r.json();
    } catch {
      searchStatus.textContent = '搜索暂时不可用，请稍后重试。';
      return;
    }
  }
  search();
}
document.getElementById('open-search')!.addEventListener('click', openSearch);
input.addEventListener('input', () => {
  if (entries.length) search();
});
document.addEventListener('keydown', (event) => {
  if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
  if (
    event.key === '/' &&
    !document.querySelector('dialog[open]') &&
    !(event.target instanceof HTMLInputElement)
  ) {
    event.preventDefault();
    openSearch();
  } else if (dialog.open && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
    event.preventDefault();
    const options = [input, ...results.querySelectorAll('a')];
    const i = options.findIndex((el) => el === document.activeElement);
    options[(i + options.length + (event.key === 'ArrowDown' ? 1 : -1)) % options.length].focus();
  } else if (dialog.open && event.key === 'Enter' && event.target === input)
    results.querySelector('a')?.click();
});
for (const modal of document.querySelectorAll('dialog')) {
  modal.querySelector('[data-close]')?.addEventListener('click', () => modal.close());
  modal.addEventListener('click', (event) => {
    if (event.target === modal) modal.close();
  });
}
const photo = document.querySelector<HTMLDialogElement>('#photo')!;
const preview = new Image();
preview.addEventListener('click', () => photo.close());
for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-photo]')) {
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    preview.src = link.href;
    preview.alt = link.querySelector('img')!.alt;
    photo.append(preview);
    photo.showModal();
  });
}

const root = document.documentElement;
const tabs = [...document.querySelectorAll<HTMLAnchorElement>('nav [data-nav]')];
const dialog = document.querySelector<HTMLDialogElement>('#search')!;
const input = dialog.querySelector('input')!;
const results = dialog.querySelector('ul')!;
const empty = dialog.querySelector('p')!;
const searchButton = document.querySelector<HTMLButtonElement>('#open-search')!;
const siteName = document.title;
function navigate() {
  const active = tabs.find(tab => tab.hash === location.hash) ?? tabs[0];
  root.dataset.view = active.dataset.nav;
  for (const tab of tabs) {
    if (tab === active) tab.setAttribute('aria-current','page');
    else tab.removeAttribute('aria-current');
  }
  document.title = active === tabs[0] ? siteName : active.textContent + ' · ' + siteName;
  if (dialog.open) dialog.close();
}
navigate();
window.addEventListener('hashchange', () => {
  navigate();
  window.scrollTo(0,0);
  tabs.find(tab => tab.dataset.nav === root.dataset.view)?.focus({preventScroll:true});
});
tabs.forEach(tab => tab.addEventListener('click', event => {
  if (tab.hash === location.hash) { event.preventDefault(); window.scrollTo(0,0); }
}));

const entries = [...document.querySelectorAll<HTMLElement>('[data-entry]')].map(item => ({
  title:item.querySelector('h3')!.textContent ?? '',
  type:item.dataset.entry ?? '',
  key:item.dataset.key!.normalize('NFKC').toLowerCase(),
  href:item.querySelector('a')!.href,
}));
function search() {
  const terms = input.value.trim().normalize('NFKC').toLowerCase().split(/\s+/);
  const matches = entries.filter(entry=>terms.every(term=>entry.key.includes(term)));
  empty.hidden = matches.length !== 0;
  results.replaceChildren(...matches.map(entry=>{
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href=entry.href;
    const label = document.createElement('span');
    label.textContent=entry.type;
    link.append(label,entry.title);
    li.append(link);
    return li;
  }));
  results.scrollTop=0;
}
function openSearch() {
  input.value='';
  search();
  dialog.showModal();
  input.focus();
}
searchButton.addEventListener('click',openSearch);
dialog.querySelector('#close')!.addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',e=> { if (e.target===dialog) dialog.close(); });
input.addEventListener('input',search);
document.addEventListener('keydown',e=>{
  if (dialog.open && e.key==='Escape' && !e.isComposing) {
    e.preventDefault();
    dialog.close();
  } else if (!dialog.open && e.key==='/' && !(e.ctrlKey||e.altKey||e.metaKey)) {
    e.preventDefault(); openSearch();
  } else if (dialog.open && (e.key==='ArrowDown'||e.key==='ArrowUp')) {
    e.preventDefault();
    const nodes:HTMLElement[]=[input,...results.querySelectorAll<HTMLAnchorElement>('a')];
    const i=nodes.indexOf(document.activeElement as HTMLElement);
    nodes[(i+(e.key==='ArrowDown'?1:-1)+nodes.length)%nodes.length].focus();
  } else if (dialog.open && e.target===input && e.key==='Enter' && !e.isComposing) {
    results.querySelector('a')?.click();
  }
});

// Barra superior: menu da marca, grupos de botões recolhíveis e busca recolhida.
// Cada comportamento é um recurso do painel admin (veja featureOn) e só vale no computador (≥ 721 px);
// no celular a barra já é compacta, com o menu próprio (menu.js).
import { featureOn } from './store.js';

const DESKTOP = matchMedia('(min-width: 721px)');
const NARROW = matchMedia('(max-width: 1180px)'); // "tamanho padrão" = acima disso a barra tem espaço para os links
const root = document.documentElement;

// Recolhe/expande um elemento: abre ao passar o mouse (ou foco/toque) e fecha depois de um tempo sem o ponteiro por cima.
function autoCollapse(el, { holdOpen = () => false, mouseDelay = 2200, touchDelay = 4500 } = {}) {
  let timer = 0, touch = false;
  const open = () => { clearTimeout(timer); el.classList.add('is-open'); };
  const keep = () => holdOpen() || !!el.querySelector(':focus-visible'); // teclado em cima: não recolhe
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (keep()) later(); else el.classList.remove('is-open'); }, touch ? touchDelay : mouseDelay);
  };
  el.addEventListener('pointerenter', (e) => { touch = e.pointerType === 'touch'; open(); });
  el.addEventListener('pointerleave', later);
  el.addEventListener('focusin', open);
  el.addEventListener('focusout', later);
  el.addEventListener('click', () => { open(); later(); }); // escolheu algo ou tocou: conta o tempo a partir daí (se o ponteiro sair antes, vale o mais recente)
  return { open, later, reset() { clearTimeout(timer); el.classList.remove('is-open'); } };
}

function initCollapse() {
  const segs = [...document.querySelectorAll('.tools .seg')];
  const search = document.querySelector('.tools .search');
  const input = document.getElementById('search');
  const wantSeg = featureOn('collapseControls');
  const wantSearch = featureOn('collapseSearch');

  const segCtl = segs.map((s) => autoCollapse(s));
  const searchCtl = search && autoCollapse(search, { holdOpen: () => document.activeElement === input || !!input.value.trim(), mouseDelay: 2500 });
  // Terminou de escrever e apagou: recolhe depois do tempo normal.
  input?.addEventListener('input', () => { if (!input.value.trim() && document.activeElement !== input) searchCtl.later(); });
  input?.addEventListener('blur', () => searchCtl.later());

  const sync = () => {
    const on = DESKTOP.matches;
    segs.forEach((s, i) => { s.classList.toggle('is-collapsible', on && wantSeg); if (!(on && wantSeg)) segCtl[i].reset(); });
    search?.classList.toggle('is-collapsible', on && wantSearch);
    if (!(on && wantSearch)) searchCtl?.reset();
  };
  DESKTOP.addEventListener('change', sync);
  sync();
}

// Menu da marca: o nome ao lado da logo vira um menu suspenso com as seções (e, no futuro, as páginas do site).
function initBrandMenu() {
  const btn = document.getElementById('brandBtn');
  const panel = document.getElementById('brandMenu');
  const brand = btn?.closest('.brand');
  if (!btn || !panel) return;
  const always = featureOn('brandMenuAlways'); // padrão do site em qualquer largura (sobrepõe a regra por largura)
  const responsive = featureOn('brandMenu');
  let open = false;

  const setOpen = (next, restoreFocus = false) => {
    open = next;
    brand.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (!open && restoreFocus) btn.focus();
  };
  const sync = () => {
    const menuMode = DESKTOP.matches && (always || (responsive && NARROW.matches));
    root.classList.toggle('has-brand-menu', menuMode);
    if (!menuMode && open) setOpen(false);
  };
  btn.addEventListener('click', () => setOpen(!open));
  panel.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('pointerdown', (e) => { if (open && !brand.contains(e.target)) setOpen(false); });
  document.addEventListener('keydown', (e) => { if (open && e.key === 'Escape') setOpen(false, true); });
  DESKTOP.addEventListener('change', sync);
  NARROW.addEventListener('change', sync);
  sync();
}

export function initTopbar() {
  initBrandMenu();
  initCollapse();
}

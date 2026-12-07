// Barra superior: menu da marca (páginas), menu "Seções" quando a barra não comporta os links, e os botões e a busca que recolhem.
// Recolher é recurso do painel admin (featureOn) e só vale no computador (≥ 721 px): no celular a barra já é compacta (menu.js).
import { featureOn, state } from './store.js';

const DESKTOP = matchMedia('(min-width: 721px)');
const root = document.documentElement;
const SLACK = 80; // folga para um grupo de botões abrir sem empurrar os links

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
  el.addEventListener('click', () => { open(); later(); });
  return { open, later, reset() { clearTimeout(timer); el.classList.remove('is-open'); } };
}

function initCollapse() {
  const segs = [...document.querySelectorAll('.tools .seg')];
  const search = document.querySelector('.tools .search');
  const input = document.getElementById('search');
  const wantSeg = featureOn('collapseControls');
  const wantSearch = featureOn('collapseSearch');

  const ms = (k, d) => Math.round((Number(state.collapseDelays?.[k]) || d) * 1000);
  const segCtl = segs.map((s) => autoCollapse(s, { mouseDelay: ms('controls', 1.1), touchDelay: Math.max(ms('controls', 1.1) * 2, 3000) }));
  const searchCtl = search && autoCollapse(search, { holdOpen: () => document.activeElement === input || !!input.value.trim(), mouseDelay: ms('search', 2.5), touchDelay: Math.max(ms('search', 2.5) * 2, 4500) });
  input?.addEventListener('input', () => { if (!input.value.trim() && document.activeElement !== input) searchCtl.later(); });
  input?.addEventListener('blur', () => searchCtl.later());

  // A busca aberta nunca passa dos links ("Redes" etc.): a largura máxima acompanha o espaço livre, mesmo com os outros grupos abertos.
  const fitSearch = () => {
    if (!search?.classList.contains('is-collapsible')) return;
    const stop = [document.querySelector('.nav'), document.getElementById('navMore'), document.querySelector('.brand')].find((e) => e && e.getClientRects().length);
    const room = search.getBoundingClientRect().right - (stop?.getBoundingClientRect().right ?? 0) - 16;
    search.style.setProperty('--search-max', `${Math.max(44, Math.floor(room))}px`);
  };
  let loop = 0;
  const track = () => { // os grupos animam a largura por ~300 ms: acompanha quadro a quadro
    cancelAnimationFrame(loop);
    const end = performance.now() + 520;
    const tick = () => { fitSearch(); if (performance.now() < end) loop = requestAnimationFrame(tick); };
    tick();
  };
  document.querySelector('.tools')?.addEventListener('transitionrun', (e) => { if (e.target.closest('.seg')) track(); });
  new MutationObserver(track).observe(document.querySelector('.tools') || document.body, { attributes: true, attributeFilter: ['class'], subtree: true });
  addEventListener('resize', track);

  const sync = () => {
    const on = DESKTOP.matches;
    segs.forEach((s, i) => { s.classList.toggle('is-collapsible', on && wantSeg); if (!(on && wantSeg)) segCtl[i].reset(); });
    search?.classList.toggle('is-collapsible', on && wantSearch);
    if (!(on && wantSearch)) searchCtl?.reset();
    track();
  };
  DESKTOP.addEventListener('change', sync);
  sync();
}

// Menu suspenso genérico (marca e "Seções"): abre no clique, fecha ao escolher, clicar fora ou Esc.
function dropdown(wrap, btn, panel, enabled = () => true) {
  if (!wrap || !btn || !panel) return { close() {} };
  let open = false;
  const set = (next, restoreFocus = false) => {
    open = next;
    wrap.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (!open && restoreFocus) btn.focus();
  };
  btn.addEventListener('click', () => { if (enabled()) set(!open); });
  panel.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  document.addEventListener('pointerdown', (e) => { if (open && !wrap.contains(e.target)) set(false); });
  document.addEventListener('keydown', (e) => { if (open && e.key === 'Escape') set(false, true); });
  return { close: () => set(false) };
}

// A barra mostra as seções da página. Se elas e os controles não cabem juntos, os links viram o menu "Seções".
function initFit(brandMenu, moreMenu) {
  const inner = document.querySelector('.topbar__in');
  const nav = document.querySelector('.nav');
  const brand = document.querySelector('.brand');
  const tools = document.querySelector('.tools');
  if (!inner || !nav || !tools) return;
  let raf = 0;
  const visible = (el) => el.getClientRects().length > 0;

  const measure = () => {
    raf = 0;
    root.classList.remove('nav-compact');
    root.classList.toggle('has-brand-menu', DESKTOP.matches && root.classList.contains('has-pages'));
    if (!DESKTOP.matches || !nav.children.length) return;
    const gap = parseFloat(getComputedStyle(inner).columnGap) || 20;
    const kids = [...tools.children].filter(visible);
    const toolsW = kids.reduce((n, c) => n + (c.matches('.search:not(.is-collapsible)') ? 170 : c.offsetWidth), 0) + 10 * Math.max(0, kids.length - 1);
    const cs = getComputedStyle(inner);
    const avail = inner.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const need = brand.offsetWidth + nav.offsetWidth + toolsW + gap * 2 + SLACK;
    root.classList.toggle('nav-compact', need > avail);
    if (!root.classList.contains('nav-compact')) moreMenu.close();
    if (!root.classList.contains('has-brand-menu')) brandMenu.close();
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(measure); };
  new ResizeObserver(schedule).observe(inner);
  new MutationObserver(schedule).observe(nav, { attributes: true, attributeFilter: ['hidden'], subtree: true, childList: true }); // lista de desejos/redes aparecendo
  document.fonts?.ready.then(schedule);
  DESKTOP.addEventListener('change', schedule);
  window.addEventListener('pk-nav-changed', schedule);
  measure();
}

export function initTopbar() {
  const brandWrap = document.querySelector('.brand');
  const brandMenu = dropdown(brandWrap, document.getElementById('brandBtn'), document.getElementById('brandMenu'), () => root.classList.contains('has-brand-menu'));
  const moreMenu = dropdown(document.getElementById('navMore'), document.getElementById('navMoreBtn'), document.getElementById('navMorePanel'));
  initCollapse();
  initFit(brandMenu, moreMenu);
}

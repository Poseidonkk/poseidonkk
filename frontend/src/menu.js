import { reduceMotion } from './util.js';
// Barra do celular: menu suspenso (links + layout, cor e tema) e pesquisa que abre sob demanda.
// No computador nada disso aparece: os controles voltam para a barra superior.
export function initMobileNav() {
  const btn = document.getElementById('menuBtn');
  const panel = document.getElementById('mobileNav');
  const slot = document.getElementById('mnavTools');
  const searchBtn = document.getElementById('searchToggle');
  const input = document.getElementById('search');
  if (!btn || !panel) return;
  const topbar = btn.closest('.topbar');
  const tools = topbar.querySelector('.tools');
  const mobile = matchMedia('(max-width: 720px)');
  let open = false;

  // Controles que vivem na barra no computador e no menu no celular (os eventos continuam ligados).
  const movable = [...tools.children].filter((el) => !el.classList.contains('search'));
  const place = () => (mobile.matches ? slot : tools).append(...movable);

  const setMenu = (next, restoreFocus = false) => {
    open = next;
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
    topbar.classList.toggle('menu-open', open);
    if (open) { setSearch(false); panel.hidden = false; requestAnimationFrame(() => panel.classList.add('is-open')); }
    else {
      panel.classList.remove('is-open');
      const done = () => { if (!open) panel.hidden = true; };
      if (reduceMotion()) done(); else setTimeout(done, 200);
      if (restoreFocus) btn.focus();
    }
  };

  function setSearch(next, focus = false) {
    topbar.classList.toggle('search-open', next);
    searchBtn.setAttribute('aria-expanded', String(next));
    if (next) { if (open) setMenu(false); if (focus) requestAnimationFrame(() => input.focus()); }
  }
  const markQuery = () => searchBtn.classList.toggle('has-query', input.value.trim() !== '');

  btn.addEventListener('click', () => setMenu(!open));
  searchBtn.addEventListener('click', () => setSearch(!topbar.classList.contains('search-open'), true));
  input.addEventListener('input', markQuery);
  // Campo vazio e sem foco: recolhe de novo para liberar espaço.
  input.addEventListener('blur', () => setTimeout(() => { if (mobile.matches && !input.value.trim() && document.activeElement !== input) setSearch(false); }, 150));
  window.addEventListener('pk-open-search', () => { if (mobile.matches) setSearch(true, true); });
  panel.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('pointerdown', (e) => { if (open && !topbar.contains(e.target)) setMenu(false); });
  document.addEventListener('keydown', (e) => { if (open && e.key === 'Escape') setMenu(false, true); });
  mobile.addEventListener('change', () => { place(); if (!mobile.matches) { if (open) setMenu(false); setSearch(false); } });
  place();
  markQuery();
}

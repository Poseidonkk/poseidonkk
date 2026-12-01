// Modal de detalhes. Usa <dialog> (foco preso, Esc e fundo inerte já vêm do navegador).
// A URL guarda o jogo aberto (#/jogo/ID), então o link pode ser compartilhado e o botão
// "voltar" do navegador fecha o modal.

import { state } from './store.js';
import {
  h, icon, img, artEl, heroSrc, fmtRating, fmtHours, fmtDate, STATUS_LABEL, prefersReducedMotion,
} from './util.js';

let dlg;
let lastOrigin = null;
let openedByClick = false;
let closeTimer = 0;
let currentId = null;

const ROUTE = /^#\/jogo\/(\d+)$/;

function buildContent(g) {
  const banner = h(
    'div',
    { class: 'modal__banner' },
    artEl(g),
    img(heroSrc(g), { fallbacks: [g.header_image, g.cover_image] }),
    h('button', { type: 'button', class: 'modal__close', 'aria-label': 'Fechar', onclick: requestClose }, icon('close', 18)),
  );

  const cover = h('div', { class: 'modal__cover' }, artEl(g), img(g.cover_image || g.header_image, { fallbacks: [g.header_image] }));

  const statusLine = [STATUS_LABEL[g.status], g.completed_100 && '100%', g.is_favorite && 'Favorito'].filter(Boolean).join(' · ');
  const byline = [g.developer, g.publisher && g.publisher !== g.developer ? g.publisher : null, g.release_date && fmtDate(g.release_date)]
    .filter(Boolean).join(' · ');

  // Cada item só aparece se tiver valor; se nenhum tiver, a faixa inteira some.
  const tiles = [
    g.hours_played != null && ['Horas jogadas', fmtHours(g.hours_played)],
    g.started_at && ['Início', fmtDate(g.started_at)],
    g.finished_at && ['Conclusão', fmtDate(g.finished_at)],
  ].filter(Boolean);

  return [
    banner,
    h(
      'div',
      { class: 'modal__main' },
      h(
        'div',
        { class: 'modal__side' },
        cover,
        g.steam_url && h('a', { class: 'btn btn--primary', href: g.steam_url, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir na Steam', icon('out', 14)),
      ),
      h(
        'div',
        { class: 'modal__content' },
        h(
          'div',
          { class: 'modal__head' },
          h(
            'div',
            null,
            h('span', { class: 'modal__status' }, statusLine),
            h('h2', { class: 'modal__title', id: 'modalTitle' }, g.name),
            byline && h('p', { class: 'modal__sub' }, byline),
          ),
          g.rating != null && h('div', { class: 'modal__score' }, h('b', null, fmtRating(g.rating)), h('span', null, 'minha nota')),
        ),
        g.genres.length > 0 && h('div', { class: 'modal__tags' }, g.genres.map((name) => h('span', { class: 'pill' }, name))),
        g.comment && h('div', { class: 'modal__comment' }, h('h3', null, 'Meu comentário'), h('p', null, g.comment)),
        g.description && h('p', { class: 'modal__desc' }, g.description),
        tiles.length > 0 && h('div', { class: 'modal__stats' }, tiles.map(([label, value]) => h('div', { class: 'tile' }, h('span', null, label), h('b', null, value)))),
      ),
    ),
  ];
}

function show(id) {
  const g = state.games.find((x) => x.id === id);
  if (!g) {
    history.replaceState(null, '', location.pathname + location.search);
    return hide(true);
  }
  clearTimeout(closeTimer);
  dlg.classList.remove('is-closing');
  dlg.replaceChildren(...buildContent(g));
  dlg.setAttribute('aria-labelledby', 'modalTitle');
  dlg.scrollTop = 0;
  currentId = id;

  if (!dlg.open) {
    dlg.showModal();
    // O modal nasce a partir do card clicado (só no desktop).
    if (lastOrigin && window.innerWidth > 720) {
      const o = lastOrigin.getBoundingClientRect();
      const d = dlg.getBoundingClientRect();
      dlg.style.setProperty('--dx', `${o.left + o.width / 2 - (d.left + d.width / 2)}px`);
      dlg.style.setProperty('--dy', `${o.top + o.height / 2 - (d.top + d.height / 2)}px`);
    } else {
      dlg.style.removeProperty('--dx');
      dlg.style.removeProperty('--dy');
    }
    requestAnimationFrame(() => requestAnimationFrame(() => dlg.classList.add('is-open')));
  }
  lastOrigin = null;
}

function hide(immediate = false) {
  currentId = null;
  if (!dlg.open) return;
  dlg.classList.remove('is-open');
  if (immediate || prefersReducedMotion()) {
    dlg.close();
    return;
  }
  dlg.classList.add('is-closing');
  closeTimer = setTimeout(() => {
    dlg.close();
    dlg.classList.remove('is-closing');
  }, 190);
}

function syncFromHash() {
  const m = location.hash.match(ROUTE);
  if (m) show(Number(m[1]));
  else hide();
}

function requestClose() {
  if (openedByClick) {
    openedByClick = false;
    history.back(); // dispara hashchange, que fecha o modal
  } else {
    history.replaceState(null, '', location.pathname + location.search);
    hide();
  }
}

// Abre pelo clique em um card/botão, guardando o elemento para a animação de origem.
export function openGame(id, originEl) {
  lastOrigin = originEl || null;
  openedByClick = true;
  location.hash = `#/jogo/${id}`;
}

export function initModal() {
  dlg = document.getElementById('modal');
  dlg.addEventListener('click', (e) => { if (e.target === dlg) requestClose(); });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); requestClose(); });
  window.addEventListener('hashchange', syncFromHash);
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href^="#/jogo/"]');
    if (!a) return;
    const m = a.getAttribute('href').match(ROUTE);
    if (!m) return;
    e.preventDefault();
    openGame(Number(m[1]), a.querySelector('.card__media') || a);
  });
}

export function openFromLocation() {
  if (ROUTE.test(location.hash)) syncFromHash();
}

export const currentGameId = () => currentId;

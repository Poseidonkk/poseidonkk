// Biblioteca: categorias, filtros, ordenação e grade de cards.
// Pesquisa e filtros são resolvidos no navegador, então a resposta é instantânea (sem animação).

import { state, set } from './store.js';
import { h, icon, img, artEl, hue, norm, fmtRating, excerpt, yearOf, STATUS_LABEL } from './util.js';

export const CATEGORIES = [
  { id: 'all', label: 'Todos', test: () => true },
  { id: 'completed', label: 'Finalizados', test: (g) => g.status === 'completed' },
  { id: 'playing', label: 'Em andamento', test: (g) => g.status === 'playing' },
  { id: 'abandoned', label: 'Abandonados', test: (g) => g.status === 'abandoned' },
  { id: 'favorite', label: 'Favoritos', test: (g) => g.is_favorite },
  { id: 'backlog', label: 'Na fila', test: (g) => g.status === 'backlog' },
  { id: 'full', label: '100% concluídos', test: (g) => g.completed_100 },
];

const byRating = (dir) => (a, b) => {
  if (a.rating == null && b.rating == null) return b.id - a.id;
  if (a.rating == null) return 1; // sem nota vai para o fim nas duas direções
  if (b.rating == null) return -1;
  return (a.rating - b.rating) * dir || b.id - a.id;
};
const SORTERS = {
  'rating-desc': byRating(-1),
  'rating-asc': byRating(1),
  name: (a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }),
  recent: (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || b.id - a.id,
};

// Busca: cada palavra digitada deve ser o INÍCIO de uma palavra ("war" acha Warframe e God of War,
// mas não "software"). Nome vem antes; desenvolvedora/publisher só entram como segunda opção.
const wordsOf = (text) => norm(text).split(/[^a-z0-9]+/).filter(Boolean);
const startsAll = (words, tokens) => tokens.every((t) => words.some((w) => w.startsWith(t)));

function searchRank(g, tokens) {
  if (startsAll(wordsOf(g.name), tokens)) return 0;
  if (startsAll(wordsOf(`${g.developer || ''} ${g.publisher || ''}`), tokens)) return 1;
  return -1;
}

export function visibleGames() {
  const cat = CATEGORIES.find((c) => c.id === state.cat) || CATEGORIES[0];
  const tokens = wordsOf(state.query.trim());
  const sorter = SORTERS[state.sort] || SORTERS['rating-desc'];
  let list = state.games.filter((g) => cat.test(g)).filter((g) => !state.genre || g.genres.includes(state.genre));
  if (!tokens.length) return list.sort(sorter);
  return list
    .map((g) => ({ g, rank: searchRank(g, tokens) }))
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || sorter(a.g, b.g))
    .map((x) => x.g);
}

const els = {};
let cards = new Map();

function buildCard(g) {
  const cover = img(g.cover_image || g.header_image, { cls: 'img-cover', fallbacks: [g.header_image] });
  const wide = img(g.header_image || g.cover_image, { cls: 'img-header', fallbacks: [g.cover_image] });
  const meta = [g.genres[0], g.release_date && yearOf(g.release_date)].filter(Boolean).join(' · ');

  return h(
    'a',
    { class: 'card', href: `#/jogo/${g.id}`, dataset: { id: g.id, status: g.status } },
    h(
      'div',
      { class: 'card__media' },
      artEl(g),
      cover,
      wide,
      h('span', { class: 'card__scrim' }),
      h('span', { class: 'card__spot' }),
      g.completed_100 && h('span', { class: 'badge badge--full' }, '100%'),
      g.is_favorite && h('span', { class: 'badge badge--fav', title: 'Favorito' }, icon('heart', 15)),
      g.rating != null && h('span', { class: 'badge badge--rating' }, icon('star', 13), fmtRating(g.rating)),
    ),
    h(
      'div',
      { class: 'card__body' },
      h('span', { class: 'card__name' }, g.name),
      h('span', { class: 'card__meta' }, meta || STATUS_LABEL[g.status]),
      h('span', { class: 'card__extra' }, excerpt(g.comment || g.description, 140)),
      h('span', { class: 'card__tags' }, [STATUS_LABEL[g.status], ...g.genres.slice(0, 2)].filter(Boolean).join(' · ')),
    ),
  );
}

// Chamado quando a lista de jogos muda (carga inicial).
export function mountLibrary() {
  Object.assign(els, {
    chips: document.getElementById('chips'),
    genre: document.getElementById('genre'),
    sort: document.getElementById('sort'),
    search: document.getElementById('search'),
    games: document.getElementById('games'),
    empty: document.getElementById('empty'),
    title: document.getElementById('libTitle'),
    count: document.getElementById('resultCount'),
  });

  cards = new Map(state.games.map((g) => [g.id, buildCard(g)]));

  els.chips.replaceChildren(
    ...CATEGORIES.map((c) =>
      h('button', { type: 'button', class: 'chip', dataset: { cat: c.id }, 'aria-pressed': 'false', onclick: () => set({ cat: c.id }) },
        c.label, h('span', { class: 'chip__n' }, state.games.filter(c.test).length)),
    ),
  );

  const counts = new Map();
  for (const g of state.games) for (const name of g.genres) counts.set(name, (counts.get(name) || 0) + 1);
  const genres = [...counts].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  els.genre.replaceChildren(
    h('option', { value: '' }, 'Gênero: todos'),
    ...genres.map(([name, n]) => h('option', { value: name }, `${name} (${n})`)),
  );

  els.genre.addEventListener('change', () => set({ genre: els.genre.value }));
  els.sort.addEventListener('change', () => set({ sort: els.sort.value }));
  // Brilho que acompanha o mouse sobre a capa (só com mouse; não roda em toque).
  els.games.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const m = e.target.closest?.('.card__media');
    if (!m) return;
    const r = m.getBoundingClientRect();
    m.style.setProperty('--mx', `${e.clientX - r.left}px`);
    m.style.setProperty('--my', `${e.clientY - r.top}px`);
  });

  const section = document.getElementById('biblioteca');
  els.search.addEventListener('input', () => {
    const typing = els.search.value.trim() !== '';
    // Ao começar a digitar, vai para o topo da biblioteca (uma vez só).
    if (typing && !section.classList.contains('is-searching')) {
      section.classList.add('is-searching');
      section.scrollIntoView({ block: 'start' });
    } else if (!typing) {
      section.classList.remove('is-searching');
    }
    set({ query: els.search.value });
  });
}

export function renderLibrary({ animate = false } = {}) {
  const list = visibleGames();
  const cat = CATEGORIES.find((c) => c.id === state.cat) || CATEGORIES[0];

  els.chips.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === state.cat)));
  els.genre.value = state.genre;
  els.sort.value = state.sort;
  els.title.textContent = cat.id === 'all' ? 'Todos os jogos' : cat.label;
  els.count.textContent = list.length === state.games.length ? `${list.length} jogos` : `${list.length} de ${state.games.length}`;

  els.games.dataset.layout = state.layout;
  document.querySelectorAll('[data-layout]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.layout === state.layout)));

  list.forEach((g, i) => cards.get(g.id).style.setProperty('--i', i));
  els.games.replaceChildren(...list.map((g) => cards.get(g.id)));
  els.games.classList.toggle('is-entering', animate);

  els.empty.hidden = list.length > 0;
  if (!list.length) {
    els.empty.textContent = state.games.length
      ? 'Nenhum jogo encontrado com esses filtros.'
      : 'A biblioteca ainda está vazia. Adicione jogos pelo painel administrativo.';
  }
}

export { hue };

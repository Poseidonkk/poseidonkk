// Biblioteca: categorias, filtros, ordenação e grade de cards.
// Pesquisa e filtros são resolvidos no navegador, então a resposta é instantânea (sem animação).

import { state, set } from './store.js';
import { h, icon, img, artEl, hue, fmtRating, excerpt, yearOf, STATUS_LABEL } from './util.js';
import { wordsOf, searchRank } from './search.js';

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
export const SORTERS = {
  'rating-desc': byRating(-1),
  'rating-asc': byRating(1),
  name: (a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }),
  recent: (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || b.id - a.id,
};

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

// Filtros no endereço (?q=war&cat=playing&genre=RPG&sort=name): o link filtrado pode ser compartilhado.
const PARAMS = { q: 'query', cat: 'cat', genre: 'genre', sort: 'sort' };
const DEFAULTS = { query: '', cat: 'all', genre: '', sort: 'rating-desc' };

// Aplica um filtro vindo de fora (ex.: clique nas estatísticas) e leva o visitante até a lista.
export function applyFilter(patch) {
  const section = document.getElementById('biblioteca');
  els.search.value = '';
  section.classList.remove('is-searching');
  set({ query: '', cat: 'all', genre: '', ...patch });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  section.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  els.title.setAttribute('tabindex', '-1');
  els.title.focus({ preventScroll: true });
}

export function filtersFromUrl(games) {
  const p = new URLSearchParams(location.search);
  const out = {};
  const q = (p.get('q') || '').slice(0, 100);
  if (q.trim()) out.query = q;
  if (CATEGORIES.some((c) => c.id === p.get('cat'))) out.cat = p.get('cat');
  if (p.get('sort') in SORTERS) out.sort = p.get('sort');
  const genre = p.get('genre');
  if (genre && games.some((g) => g.genres.includes(genre))) out.genre = genre;
  return out;
}

export function syncUrl() {
  const p = new URLSearchParams(location.search);
  for (const [param, key] of Object.entries(PARAMS)) {
    if (state[key] && state[key] !== DEFAULTS[key]) p.set(param, state[key]);
    else p.delete(param);
  }
  const qs = p.toString();
  const next = `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`;
  if (next !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(history.state, '', next);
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
  els.search.value = state.query;
  if (state.query.trim()) section.classList.add('is-searching');
  els.search.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (els.search.value) {
      e.preventDefault();
      els.search.value = '';
      section.classList.remove('is-searching');
      set({ query: '' });
    } else {
      els.search.blur();
    }
  });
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
    const filtered = state.games.length > 0;
    els.empty.replaceChildren(
      filtered ? 'Nenhum jogo encontrado com esses filtros.' : 'A biblioteca ainda está vazia. Adicione jogos pelo painel administrativo.',
      filtered && h('button', {
        type: 'button', class: 'btn btn--ghost empty__clear',
        onclick: () => {
          els.search.value = '';
          document.getElementById('biblioteca').classList.remove('is-searching');
          set({ cat: 'all', genre: '', query: '' });
        },
      }, 'Limpar filtros'),
    );
  }
}

export { hue };

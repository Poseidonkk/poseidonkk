// Biblioteca: categorias, filtros, ordenação e grade de cards.
// Pesquisa e filtros são resolvidos no navegador, então a resposta é instantânea (sem animação).

import { state, set, featureOn } from './store.js';
import { h, icon, img, artEl, hue, fmtRating, excerpt, yearOf, STATUS_LABEL } from './util.js';
import { wordsOf, searchRank } from './search.js';
import { CATEGORIES, SORTERS, availableCategories, availableSorts, matchesExtras, extraLabel, BANDS } from './filters.js';
import { openGame } from './modal.js';
import { reduceMotion } from './util.js';

export { CATEGORIES, SORTERS, availableCategories, availableSorts };

export function visibleGames() {
  const cat = CATEGORIES.find((c) => c.id === state.cat) || CATEGORIES[0];
  const tokens = wordsOf(state.query.trim());
  const sorter = SORTERS[state.sort] || SORTERS['rating-desc'];
  let list = state.games
    .filter((g) => cat.test(g))
    .filter((g) => !state.genre || g.genres.includes(state.genre))
    .filter((g) => !state.tag || (g.tags || []).includes(state.tag))
    .filter((g) => matchesExtras(g, state));
  if (!tokens.length) return list.sort(sorter);
  return list
    .map((g) => ({ g, rank: searchRank(g, tokens) }))
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || sorter(a.g, b.g))
    .map((x) => x.g);
}

// Filtros no endereço (?q=war&cat=playing&genre=RPG&sort=name): o link filtrado pode ser compartilhado.
const PARAMS = { q: 'query', cat: 'cat', genre: 'genre', etiqueta: 'tag', sort: 'sort', ano: 'year', decada: 'decade', nota: 'band' };
const DEFAULTS = { query: '', cat: 'all', genre: '', tag: '', sort: 'rating-desc', year: '', decade: '', band: '' };

// Aplica um filtro vindo de fora (ex.: clique nas estatísticas) e leva o visitante até a lista.
export function applyFilter(patch) {
  const section = document.getElementById('biblioteca');
  els.search.value = '';
  section.classList.remove('is-searching');
  set({ query: '', cat: 'all', genre: '', tag: '', year: '', decade: '', band: '', ...patch });
  const reduce = reduceMotion();
  section.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  els.title.setAttribute('tabindex', '-1');
  els.title.focus({ preventScroll: true });
}

export function filtersFromUrl(games) {
  const p = new URLSearchParams(location.search);
  const out = {};
  const q = (p.get('q') || '').slice(0, 100);
  if (q.trim()) out.query = q;
  if (availableCategories(games).some((c) => c.id === p.get('cat'))) out.cat = p.get('cat');
  if (availableSorts(games).some(([id]) => id === p.get('sort'))) out.sort = p.get('sort');
  if (/^\d{4}$/.test(p.get('ano') || '')) out.year = p.get('ano');
  if (/^\d{4}$/.test(p.get('decada') || '')) out.decade = p.get('decada');
  if (p.get('nota') in BANDS) out.band = p.get('nota');
  const genre = p.get('genre');
  if (genre && games.some((g) => g.genres.includes(genre))) out.genre = genre;
  const tag = p.get('etiqueta');
  if (tag && games.some((g) => (g.tags || []).includes(tag))) out.tag = tag;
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
let lastLayout = null;

function flip(before) {
  const vh = innerHeight;
  for (const el of els.games.children) {
    const to = el.getBoundingClientRect();
    if (to.bottom < -80 || to.top > vh + 80) continue; // fora da tela: não gasta animação
    const from = before.get(el);
    if (!from) {
      el.animate([{ opacity: 0, transform: 'translateY(10px) scale(0.98)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.7,.2,1)' });
      continue;
    }
    const dx = from.left - to.left, dy = from.top - to.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
}

// Nota em anel: o arco enche conforme a nota (0 a 10). O gradiente fica definido uma vez no index.html.
function ring(rating, i = 0) {
  const t = document.createElement('template');
  const pct = Math.max(0, Math.min(100, rating * 10));
  t.innerHTML = `<span class="ring${rating >= 10 ? ' ring--ten' : ''}" style="--i:${i}" role="img" aria-label="Nota ${fmtRating(rating)} de 10"><svg viewBox="0 0 40 40" aria-hidden="true"><circle class="ring__track" cx="20" cy="20" r="16"/>${pct > 0 ? `<circle class="ring__arc" cx="20" cy="20" r="16" pathLength="100" stroke-dasharray="${pct} 100" transform="rotate(-90 20 20)"/>` : ''}</svg><b>${fmtRating(rating)}</b></span>`;
  return t.content.firstChild;
}

// Sem nota ainda: anel apagado e tracejado com "-", para ficar claro que é "ainda não avaliado" e não zero (0 é uma nota).
function ringEmpty() {
  const t = document.createElement('template');
  t.innerHTML = '<span class="ring ring--empty" role="img" aria-label="Ainda sem nota"><svg viewBox="0 0 40 40" aria-hidden="true"><circle class="ring__track" cx="20" cy="20" r="16"/></svg><b>-</b></span>';
  return t.content.firstChild;
}

// Etiquetas pessoais (até 2 no card; o resto aparece no filtro e na janela do jogo).
function labels(g) {
  const tags = featureOn('tags') ? g.tags || [] : [];
  if (!tags.length) return null;
  return h('span', { class: 'card__labels' }, tags.slice(0, 2).map((t) => h('i', null, t)), tags.length > 2 && h('i', { class: 'more' }, `+${tags.length - 2}`));
}

// Card único para biblioteca e lista de desejos (mesmas imagens, mesmo carregamento, mesmos layouts e efeitos).
// Desejo: sem nota/anel, sem comentário, com o selo "Desejo".
export function buildCard(g, i = 0) {
  const wish = g.status === 'wishlist';
  const peek = !wish && featureOn('commentPreview') && !!(g.comment || '').trim();
  const cover = img(g.cover_image || g.header_image, { cls: 'img-cover', fallbacks: [g.header_image], w: 320, sizes: '(max-width: 520px) 46vw, 320px' });
  const wide = img(g.header_image || g.cover_image, { cls: 'img-header', fallbacks: [g.cover_image], w: 360, sizes: '360px' });
  const meta = [g.genres[0], g.release_date && yearOf(g.release_date)].filter(Boolean).join(' · ');

  return h(
    'a',
    { class: `card${peek ? ' card--peek' : ''}${wish ? ' card--wish' : ''}`, href: `#/jogo/${g.id}`, dataset: { id: g.id, status: g.status },
      // Nome completo para leitores de tela (no layout "só capas" o texto do card fica escondido).
      'aria-label': [g.name, wish ? 'na lista de desejos' : g.rating != null ? `nota ${fmtRating(g.rating)}` : 'sem nota', !wish && STATUS_LABEL[g.status], g.is_favorite && 'favorito', g.completed_100 && '100% concluído'].filter(Boolean).join(', ') },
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
      wish ? h('span', { class: 'badge badge--wish', title: 'Na lista de desejos' }, icon('gift', 14), 'Desejo') : g.rating != null ? ring(g.rating, i) : ringEmpty(),
      h('span', { class: 'card__tip' }, g.name),
      peek && h('span', { class: 'card__peek' }, h('small', null, 'Meu comentário'), h('span', null, excerpt(g.comment, 130))),
    ),
    h(
      'div',
      { class: 'card__body' },
      h('span', { class: 'card__name' }, g.name),
      h('span', { class: 'card__meta' }, meta || (wish ? 'Ainda não joguei' : STATUS_LABEL[g.status])),
      labels(g),
      // Na lista: o comentário (se existir) ou a descrição; com os comentários ocultos, só a descrição.
      (g.comment || '').trim() && !wish
        ? [h('span', { class: 'card__extra card__x-c' }, excerpt(g.comment, 140)), h('span', { class: 'card__extra card__x-d' }, excerpt(g.description, 140))]
        : h('span', { class: 'card__extra' }, excerpt(g.comment || g.description, 140)),
      h('span', { class: 'card__tags' }, [wish ? 'Lista de desejos' : STATUS_LABEL[g.status], ...g.genres.slice(0, 2)].filter(Boolean).join(' · ')),
    ),
  );
}

// Chamado quando a lista de jogos muda (carga inicial).
export function mountLibrary() {
  Object.assign(els, {
    chips: document.getElementById('chips'),
    legend: document.getElementById('legend'),
    genre: document.getElementById('genre'),
    tag: document.getElementById('tag'),
    sort: document.getElementById('sort'),
    search: document.getElementById('search'),
    games: document.getElementById('games'),
    empty: document.getElementById('empty'),
    title: document.getElementById('libTitle'),
    count: document.getElementById('resultCount'),
    pills: document.getElementById('activeFilters'),
  });

  cards = new Map(state.games.map((g, i) => [g.id, buildCard(g, i)]));

  els.chips.replaceChildren(
    ...availableCategories(state.games).map((c) =>
      h('button', { type: 'button', class: 'chip', dataset: { cat: c.id }, 'aria-pressed': 'false', onclick: () => set({ cat: c.id }) },
        c.label, h('span', { class: 'chip__n' }, state.games.filter(c.test).length)),
    ),
  );

  // Legenda das bolinhas coloridas dos cards: só as situações que existem na lista.
  const LEGEND = ['completed', 'playing', 'occasional', 'abandoned', 'backlog', 'wishlist'];
  const present = LEGEND.filter((st) => state.games.some((g) => g.status === st));
  els.legend.replaceChildren(...present.map((st) => h('li', { class: 'legend__item', dataset: { status: st } }, h('i', { class: 'legend__dot', 'aria-hidden': 'true' }), STATUS_LABEL[st])));
  els.legend.hidden = present.length < 2;

  const counts = new Map();
  for (const g of state.games) for (const name of g.genres) counts.set(name, (counts.get(name) || 0) + 1);
  const genres = [...counts].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  els.genre.replaceChildren(
    h('option', { value: '' }, 'Gênero: todos'),
    ...genres.map(([name, n]) => h('option', { value: name }, `${name} (${n})`)),
  );

  // Filtro por etiqueta: só aparece se algum jogo tiver etiqueta (e o recurso estiver ligado).
  const tagCounts = new Map();
  if (featureOn('tags')) for (const g of state.games) for (const t of g.tags || []) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
  els.tag.replaceChildren(
    h('option', { value: '' }, 'Etiqueta: todas'),
    ...[...tagCounts].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR')).map(([name, n]) => h('option', { value: name }, `${name} (${n})`)),
  );
  els.tag.closest('label').hidden = tagCounts.size === 0;
  if (state.tag && !tagCounts.has(state.tag)) state.tag = '';
  els.tag.addEventListener('change', () => set({ tag: els.tag.value }));

  els.sort.replaceChildren(...availableSorts(state.games).map(([value, label]) => h('option', { value }, label)));
  if (!availableSorts(state.games).some(([v]) => v === state.sort)) state.sort = DEFAULTS.sort;

  // "Aleatório": abre um jogo qualquer da lista atual (respeita os filtros), sem repetir o anterior.
  els.random = document.getElementById('randomBtn');
  let lastRandom = null;
  els.random.addEventListener('click', () => {
    const list = visibleGames();
    if (!list.length) return;
    const pool = list.length > 1 ? list.filter((g) => g.id !== lastRandom) : list;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    lastRandom = pick.id;
    els.random.classList.remove('is-rolling');
    void els.random.offsetWidth; // reinicia a animação do dado
    els.random.classList.add('is-rolling');
    openGame(pick.id, els.random);
  });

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

// Ilustrações simples (traço fino, na cor de destaque) para os estados vazios.
const EMPTY_ART = {
  search: '<circle cx="42" cy="42" r="20" /><path d="M57 57l20 20" /><path d="M34 42h16" /><path d="M85 22v10M80 27h10" /><path d="M20 78v8M16 82h8" />',
  shelf: '<rect x="18" y="38" width="64" height="34" rx="14" /><path d="M36 50v10M31 55h10" /><circle cx="62" cy="52" r="2.4" /><circle cx="69" cy="58" r="2.4" /><path d="M30 38l4-12h32l4 12" /><path d="M86 20v10M81 25h10" />',
};
function emptyArt(kind) {
  const t = document.createElement('template');
  t.innerHTML = `<span class="empty__art" aria-hidden="true"><svg viewBox="0 0 100 100" width="96" height="96" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${EMPTY_ART[kind]}</svg></span>`;
  return t.content.firstChild;
}

let enterTimer = 0;
export function renderLibrary({ animate = false } = {}) {
  const list = visibleGames();
  const cat = CATEGORIES.find((c) => c.id === state.cat) || CATEGORIES[0];

  els.legend.classList.toggle('is-focus', els.legend.querySelector(`[data-status="${state.cat}"]`) != null);
  els.legend.querySelectorAll('.legend__item').forEach((li) => li.classList.toggle('is-on', li.dataset.status === state.cat));
  els.chips.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === state.cat)));
  els.genre.value = state.genre;
  els.tag.value = state.tag;
  els.sort.value = state.sort;
  els.title.textContent = cat.id === 'all' ? 'Todos os jogos' : cat.label;
  els.count.textContent = list.length === state.games.length ? `${list.length} ${list.length === 1 ? 'jogo' : 'jogos'}` : `${list.length} de ${state.games.length}`;

  els.random.hidden = state.games.length < 2;
  els.pills.replaceChildren(
    ...['year', 'decade', 'band'].filter((k) => state[k]).map((k) =>
      h('button', { type: 'button', class: 'pill-x', 'aria-label': `Remover filtro: ${extraLabel[k](state[k])}`, onclick: () => set({ [k]: '' }) }, extraLabel[k](state[k]), icon('close', 12))),
  );
  els.pills.hidden = !els.pills.children.length;

  els.games.dataset.layout = state.layout;
  document.querySelectorAll('button[data-layout]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.layout === state.layout)));

  list.forEach((g, i) => cards.get(g.id).style.setProperty('--i', i));
  // Animação entre filtros (FLIP): os cards que continuam deslizam até o novo lugar e os novos aparecem com fade.
  const before = new Map();
  const canFlip = !animate && lastLayout === state.layout && els.games.children.length > 0 && !reduceMotion();
  if (canFlip) for (const el of els.games.children) before.set(el, el.getBoundingClientRect());
  els.games.replaceChildren(...list.map((g) => cards.get(g.id)));
  els.games.classList.toggle('is-entering', animate);
  // O brilho de entrada dos anéis só vale na primeira exibição; depois a classe sai para o brilho do mouse funcionar sempre.
  clearTimeout(enterTimer);
  if (animate) enterTimer = setTimeout(() => els.games.classList.remove('is-entering'), 2800);
  if (canFlip && list.length <= 150) flip(before);
  lastLayout = state.layout;

  els.empty.hidden = list.length > 0;
  if (!list.length) {
    const filtered = state.games.length > 0;
    els.empty.replaceChildren(
      emptyArt(filtered ? 'search' : 'shelf'),
      filtered ? 'Nenhum jogo encontrado com esses filtros.' : 'A biblioteca ainda está vazia. Adicione jogos pelo painel administrativo.',
      filtered && h('button', {
        type: 'button', class: 'btn btn--ghost empty__clear',
        onclick: () => {
          els.search.value = '';
          document.getElementById('biblioteca').classList.remove('is-searching');
          set({ cat: 'all', genre: '', tag: '', query: '', year: '', decade: '', band: '' });
        },
      }, 'Limpar filtros'),
    );
  }
}

export { hue };

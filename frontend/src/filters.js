// Categorias, ordenações e filtros da biblioteca (sem DOM, para poder ser testado em Node).
// Regra geral: um filtro só aparece quando existe ao menos um jogo com aquela informação.

export const CATEGORIES = [
  { id: 'all', label: 'Todos', test: () => true },
  { id: 'completed', label: 'Finalizados', test: (g) => g.status === 'completed' },
  { id: 'playing', label: 'Em andamento', test: (g) => g.status === 'playing' },
  { id: 'occasional', label: 'Ocasionais', test: (g) => g.status === 'occasional' },
  { id: 'abandoned', label: 'Abandonados', test: (g) => g.status === 'abandoned' },
  { id: 'favorite', label: 'Favoritos', test: (g) => !!g.is_favorite },
  { id: 'backlog', label: 'Na fila', test: (g) => g.status === 'backlog' },
  { id: 'full', label: '100% concluídos', test: (g) => !!g.completed_100 },
];

// Só as categorias que têm pelo menos um jogo (e sempre "Todos").
export const availableCategories = (games) => CATEGORIES.filter((c) => c.id === 'all' || games.some(c.test));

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
  hours: (a, b) => (b.hours_played || 0) - (a.hours_played || 0) || b.id - a.id,
  finished: (a, b) => String(b.finished_at || '').localeCompare(String(a.finished_at || '')) || b.id - a.id,
};

// Opções do seletor "Ordenar por". As que dependem de um dado só entram se algum jogo tiver esse dado.
export function availableSorts(games) {
  const out = [
    ['rating-desc', 'Maior nota'],
    ['rating-asc', 'Menor nota'],
    ['name', 'Ordem alfabética'],
    ['recent', 'Mais recentes'],
  ];
  if (games.some((g) => g.hours_played > 0)) out.push(['hours', 'Mais horas jogadas']);
  if (games.some((g) => g.finished_at)) out.push(['finished', 'Concluídos recentemente']);
  return out;
}

// ---------- filtros que vêm das estatísticas ----------
export const BANDS = {
  '9': { label: 'Notas de 9 a 10', test: (r) => r >= 9 },
  '8': { label: 'Notas de 8 a 8,9', test: (r) => r >= 8 && r < 9 },
  '7': { label: 'Notas de 7 a 7,9', test: (r) => r >= 7 && r < 8 },
  low: { label: 'Notas abaixo de 7', test: (r) => r < 7 },
};

// Ordem de exibição fixa: do maior para o menor. (Object.keys põe chaves numéricas em ordem crescente, por isso a lista explícita.)
export const BAND_ORDER = ['9', '8', '7', 'low'];

export const bandOf = (rating) => (rating == null ? null : BAND_ORDER.find((k) => BANDS[k].test(rating)) || null);
export const decadeOf = (g) => {
  const y = Number(String(g.release_date || '').slice(0, 4));
  return Number.isFinite(y) && y > 0 ? Math.floor(y / 10) * 10 : null;
};
export const finishedYear = (g) => (g.finished_at ? String(g.finished_at).slice(0, 4) : null);

// Texto dos "selos" de filtro ativo (com botão para remover).
export const extraLabel = {
  year: (v) => `Concluídos em ${v}`,
  decade: (v) => `Lançados nos anos ${v}`,
  band: (v) => BANDS[v]?.label || '',
};

// Aplica os filtros extras (ano de conclusão, década de lançamento, faixa de nota).
export function matchesExtras(g, { year = '', decade = '', band = '' }) {
  if (year && finishedYear(g) !== String(year)) return false;
  if (decade && decadeOf(g) !== Number(decade)) return false;
  if (band && (g.rating == null || !BANDS[band]?.test(g.rating))) return false;
  return true;
}

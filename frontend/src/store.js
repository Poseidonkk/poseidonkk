// Estado mínimo da página, com assinatura de mudanças.
const listeners = new Set();

export const state = {
  games: [],
  cat: 'all',
  genre: '',
  sort: 'rating-desc',
  query: '',
  layout: 'grid',
};

export function set(patch) {
  Object.assign(state, patch);
  listeners.forEach((fn) => fn(state));
}

export const subscribe = (fn) => listeners.add(fn);

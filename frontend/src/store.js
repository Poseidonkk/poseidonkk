// Estado mínimo da página, com assinatura de mudanças.
const listeners = new Set();

export const state = {
  games: [],
  cat: 'all',
  genre: '',
  tag: '',
  sort: 'rating-desc',
  query: '',
  layout: 'grid',
  year: '', // ano de conclusão (vem das estatísticas)
  decade: '', // década de lançamento
  band: '', // faixa de nota
  features: {}, // recurso ausente = ligado (veja featureOn)
  socials: [],
  wishlist: [], // jogos com status 'wishlist': ficam fora da biblioteca, das estatísticas e dos destaques
  wishlistUrl: '',
};

export function set(patch) {
  Object.assign(state, patch);
  listeners.forEach((fn) => fn(state));
}

export const subscribe = (fn) => listeners.add(fn);

// Recursos do painel admin: só está desligado quando vem explicitamente como false.
// Recursos que nascem DESLIGADOS (o resto nasce ligado quando o painel ainda não salvou nada).
const OFF_BY_DEFAULT = new Set(['brandMenuAlways']);
export const featureOn = (key) => (OFF_BY_DEFAULT.has(key) ? state.features?.[key] === true : state.features?.[key] !== false);

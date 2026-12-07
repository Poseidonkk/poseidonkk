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
  collapseDelays: { controls: 1.1, search: 2.5, accent: 0.8 }, // segundos (vem do admin)
  glowBoost: 3, // multiplicador do fundo em degradê com a barra em 100% (vem do admin)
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
export const featureOn = (key) => state.features?.[key] !== false;

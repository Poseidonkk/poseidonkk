// Lista de desejos: jogos que ainda não joguei. Ficam separados da biblioteca (sem nota, fora das estatísticas e dos destaques).
// Usa o mesmo card, os mesmos layouts (verticais, só capas, horizontais) e o mesmo carregamento de imagens da biblioteca.
import { state, featureOn } from './store.js';
import { buildCard } from './library.js';

const cards = new Map(); // id → card (montado uma vez)

export function renderWishlist() {
  const section = document.getElementById('desejos');
  const list = [...state.wishlist].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
  const show = featureOn('wishlist') && list.length > 0;
  section.hidden = !show;
  document.querySelectorAll('[data-needs-wishlist]').forEach((el) => { el.hidden = !show; });
  if (!show) return;
  document.getElementById('wishCount').textContent = `${list.length} ${list.length === 1 ? 'jogo' : 'jogos'}`;
  const link = document.getElementById('wishLink');
  link.hidden = !state.wishlistUrl;
  if (state.wishlistUrl) link.href = state.wishlistUrl;
  const grid = document.getElementById('wishGames');
  grid.dataset.layout = state.layout;
  grid.replaceChildren(...list.map((g, i) => {
    let c = cards.get(g.id);
    if (!c) { c = buildCard(g, i); cards.set(g.id, c); }
    c.style.setProperty('--i', i);
    return c;
  }));
}

// Só troca o layout (acompanha os botões do menu); os cards já estão montados.
export function syncWishlistLayout() {
  const grid = document.getElementById('wishGames');
  if (grid && grid.dataset.layout !== state.layout) grid.dataset.layout = state.layout;
}

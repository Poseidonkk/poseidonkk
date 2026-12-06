// Lista de desejos: jogos que ainda não joguei. Ficam separados da biblioteca (sem nota, fora das estatísticas e dos destaques).
import { state, featureOn } from './store.js';
import { h, icon, img, artEl, yearOf } from './util.js';

function wishCard(g, i) {
  const meta = [g.genres[0], g.release_date && yearOf(g.release_date)].filter(Boolean).join(' · ');
  return h('a', { class: 'card card--wish', href: `#/jogo/${g.id}`, dataset: { id: g.id, status: g.status }, style: `--i:${i}` },
    h('div', { class: 'card__media' },
      artEl(g),
      img(g.cover_image || g.header_image, { cls: 'img-cover', fallbacks: [g.header_image], w: 320, sizes: '(max-width: 520px) 46vw, 320px' }),
      img(g.header_image || g.cover_image, { cls: 'img-header', fallbacks: [g.cover_image], w: 360 }),
      h('span', { class: 'card__scrim' }),
      h('span', { class: 'badge badge--wish', title: 'Na lista de desejos' }, icon('gift', 14), 'Desejo'),
      h('span', { class: 'card__tip' }, g.name)),
    h('div', { class: 'card__body' },
      h('span', { class: 'card__name' }, g.name),
      h('span', { class: 'card__meta' }, meta || 'Ainda não joguei')));
}

export function renderWishlist() {
  const section = document.getElementById('desejos');
  const list = [...state.wishlist].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
  const show = featureOn('wishlist') && list.length > 0;
  section.hidden = !show;
  if (!show) return;
  document.getElementById('wishCount').textContent = `${list.length} ${list.length === 1 ? 'jogo' : 'jogos'}`;
  const link = document.getElementById('wishLink');
  link.hidden = !state.wishlistUrl;
  if (state.wishlistUrl) link.href = state.wishlistUrl;
  document.getElementById('wishGames').replaceChildren(...list.map(wishCard));
}

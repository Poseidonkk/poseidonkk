// Lista dos jogos em HTML puro, gerada na hora de publicar o site (veja vite.config.js).
// Quem não roda JavaScript (alguns buscadores, leitores de página, prévias de link) vê isto em vez de uma página vazia;
// com JavaScript, o site normal assume e esta lista nem aparece (fica dentro de <noscript>).
const STATUS = { completed: 'Finalizado', playing: 'Em andamento', occasional: 'Ocasional', abandoned: 'Abandonado', backlog: 'Na fila', wishlist: 'Lista de desejos' };
const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));
const byRating = (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || String(a.name).localeCompare(String(b.name), 'pt-BR');

export function gamesNoscript(games) {
  const list = (Array.isArray(games) ? games : []).filter((g) => g && g.name);
  if (!list.length) return '';
  const owned = list.filter((g) => g.status !== 'wishlist').sort(byRating);
  const wish = list.filter((g) => g.status === 'wishlist').sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'));
  const item = (g) => {
    const bits = [g.status !== 'wishlist' && g.rating != null ? `nota ${fmt(Number(g.rating))}/10` : null, STATUS[g.status], g.is_favorite ? 'favorito' : null].filter(Boolean);
    return `<li><a href="#/jogo/${Number(g.id)}">${esc(g.name)}</a>${bits.length ? ` — ${esc(bits.join(', '))}` : ''}</li>`;
  };
  return `<section class="wrap"><h2>Jogos da biblioteca</h2><p>Esta é a lista simples dos jogos. Ative o JavaScript para ver a biblioteca completa, com capas, filtros e comentários.</p><ul>${owned.map(item).join('')}</ul>${wish.length ? `<h2>Lista de desejos</h2><ul>${wish.map(item).join('')}</ul>` : ''}</section>`;
}

// Dados estruturados (lista de itens) para buscadores.
export function gamesJsonLd(games, siteUrl) {
  const list = (Array.isArray(games) ? games : []).filter((g) => g && g.name && g.status !== 'wishlist').sort(byRating).slice(0, 100);
  if (!list.length) return '';
  const data = { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Biblioteca de jogos do Poseidonkk', url: siteUrl, numberOfItems: list.length, itemListElement: list.map((g, i) => ({ '@type': 'ListItem', position: i + 1, name: g.name })) };
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

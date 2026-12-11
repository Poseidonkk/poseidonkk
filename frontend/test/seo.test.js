import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gamesNoscript, gamesJsonLd } from '../seo-list.js';

const games = [
  { id: 1, name: 'Zelda <3', rating: 9.5, status: 'completed', is_favorite: true },
  { id: 2, name: 'Alpha', rating: 7, status: 'playing' },
  { id: 3, name: 'Futuro', rating: null, status: 'wishlist' },
];
test('lista em HTML: ordena por nota, escapa texto e separa a lista de desejos', () => {
  const html = gamesNoscript(games);
  assert.ok(html.indexOf('Zelda &lt;3') < html.indexOf('Alpha'));
  assert.match(html, /nota 9,5\/10, Finalizado, favorito/);
  assert.match(html, /<h2>Lista de desejos<\/h2><ul><li><a href="#\/jogo\/3">Futuro<\/a> — Lista de desejos/);
  assert.ok(!html.includes('<3'));
});
test('sem jogos não gera nada', () => {
  assert.equal(gamesNoscript([]), '');
  assert.equal(gamesNoscript(null), '');
  assert.equal(gamesJsonLd([], 'x'), '');
});
test('JSON-LD: só jogos da biblioteca e seguro dentro de <script>', () => {
  const out = gamesJsonLd(games, 'https://x/');
  const data = JSON.parse(out.replace(/^<script[^>]*>|<\/script>$/g, ''));
  assert.equal(data.numberOfItems, 2);
  assert.equal(data.itemListElement[0].name, 'Zelda <3');
  assert.ok(!out.slice(out.indexOf('>') + 1, -9).includes('<'));
});

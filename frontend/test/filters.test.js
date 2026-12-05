import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  availableCategories, availableSorts, bandOf, decadeOf, finishedYear, matchesExtras, SORTERS,
} from '../src/filters.js';

const g = (o = {}) => ({ id: 1, name: 'Jogo', status: 'backlog', genres: [], ...o });
const ids = (cats) => cats.map((c) => c.id);

test('categorias sem nenhum jogo ficam escondidas, "Todos" nunca', () => {
  assert.deepEqual(ids(availableCategories([])), ['all']);
  assert.deepEqual(ids(availableCategories([g({ status: 'playing' })])), ['all', 'playing', 'backlog'].filter((x) => x !== 'backlog'));
});

test('Favoritos e 100% aparecem assim que um jogo tem o campo preenchido', () => {
  const base = [g({ status: 'completed' })];
  assert.ok(!ids(availableCategories(base)).includes('favorite'));
  assert.ok(!ids(availableCategories(base)).includes('full'));
  const more = [...base, g({ id: 2, is_favorite: 1, completed_100: 1 })];
  assert.ok(ids(availableCategories(more)).includes('favorite'));
  assert.ok(ids(availableCategories(more)).includes('full'));
});

test('ordenar por horas e por conclusão só existem com dados', () => {
  const keys = (games) => availableSorts(games).map(([k]) => k);
  assert.ok(!keys([g()]).includes('hours'));
  assert.ok(!keys([g({ hours_played: 0 })]).includes('hours'));
  assert.ok(keys([g({ hours_played: 12 })]).includes('hours'));
  assert.ok(!keys([g()]).includes('finished'));
  assert.ok(keys([g({ finished_at: '2025-03-01' })]).includes('finished'));
});

test('ordenação por horas põe quem tem mais horas primeiro', () => {
  const list = [g({ id: 1, hours_played: 5 }), g({ id: 2, hours_played: 50 }), g({ id: 3 })];
  assert.deepEqual(list.sort(SORTERS.hours).map((x) => x.id), [2, 1, 3]);
});

test('faixas de nota, década e ano de conclusão', () => {
  assert.equal(bandOf(9.5), '9');
  assert.equal(bandOf(8), '8');
  assert.equal(bandOf(7.9), '7');
  assert.equal(bandOf(5), 'low');
  assert.equal(bandOf(null), null);
  assert.equal(decadeOf(g({ release_date: '2017-04-11' })), 2010);
  assert.equal(decadeOf(g({ release_date: '' })), null);
  assert.equal(finishedYear(g({ finished_at: '2024-12-31' })), '2024');
  assert.equal(finishedYear(g()), null);
});

test('matchesExtras combina os três filtros', () => {
  const x = g({ rating: 9.2, release_date: '2015-05-19', finished_at: '2024-06-01' });
  assert.ok(matchesExtras(x, {}));
  assert.ok(matchesExtras(x, { year: '2024', decade: '2010', band: '9' }));
  assert.ok(!matchesExtras(x, { year: '2023' }));
  assert.ok(!matchesExtras(x, { decade: '2020' }));
  assert.ok(!matchesExtras(x, { band: '8' }));
  assert.ok(!matchesExtras(g(), { band: '9' }));
});

test('faixas de nota ficam na ordem da maior para a menor', async () => {
  const { BAND_ORDER, BANDS } = await import('../src/filters.js');
  assert.deepEqual(BAND_ORDER, ['9', '8', '7', 'low']);
  assert.deepEqual([...BAND_ORDER].sort(), [...Object.keys(BANDS)].sort());
});

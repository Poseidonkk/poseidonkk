import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wordsOf, searchRank } from '../src/search.js';

const game = (name, developer = '', publisher = '') => ({ name, developer, publisher });
const rank = (g, q) => searchRank(g, wordsOf(q));

test('palavras ignoram acento, caixa e pontuação', () => {
  assert.deepEqual(wordsOf('  God of War: Ragnarök '), ['god', 'of', 'war', 'ragnarok']);
});

test('"war" acha pelo início de palavra no nome', () => {
  assert.equal(rank(game('Warframe'), 'war'), 0);
  assert.equal(rank(game('God of War'), 'war'), 0);
});

test('"war" não acha no meio de palavra ("software")', () => {
  assert.equal(rank(game('Borderlands 3', 'Gearbox Software', '2K'), 'war'), -1);
});

test('desenvolvedora/publisher é segunda opção', () => {
  assert.equal(rank(game('Borderlands 3', 'Gearbox Software', '2K'), 'gearbox'), 1);
  assert.equal(rank(game('Hardware Tycoon', 'X', 'Warner Bros'), 'war'), 1);
});

test('todas as palavras digitadas precisam casar', () => {
  assert.equal(rank(game('God of War'), 'god of'), 0);
  assert.equal(rank(game('Warframe'), 'god of'), -1);
});

test('busca tolera hífen, ponto e apóstrofo', async () => {
  const { searchRank, wordsOf } = await import('../src/search.js');
  const rank = (name, q) => searchRank({ name }, wordsOf(q));
  assert.equal(rank('Marvel’s Spider-Man', 'spiderman'), 0);
  assert.equal(rank('Spider-Man 2', 'spider man 2'), 0);
  assert.equal(rank('F.E.A.R.', 'fear'), 0);
  assert.equal(rank('F.E.A.R.', 'f.e.a.r'), 0);
  assert.equal(rank("Assassin's Creed", 'assassins creed'), 0);
  assert.equal(rank('Half-Life 2', 'halflife'), 0);
  assert.equal(rank('Software Inc', 'war'), -1);
  assert.equal(rank('God of War', 'war'), 0);
});

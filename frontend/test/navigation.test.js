import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderPages } from '../src/navigation.js';

const P = (id, label = id) => ({ id, label, href: `${id}.html` });

test('página inicial sempre primeiro e fixa', () => {
  assert.equal(orderPages([P('sobre')], ['sobre'])[0].id, 'home');
  assert.deepEqual(orderPages([]).map((p) => p.id), ['home']);
});
test('segue a ordem salva; páginas novas vão para o fim em ordem alfabética', () => {
  const ids = orderPages([P('b'), P('a'), P('c'), P('z', 'Álbum')], ['c', 'a']).map((p) => p.id);
  assert.deepEqual(ids, ['home', 'c', 'a', 'z', 'b']);
});
test('ordem salva com páginas que não existem mais é ignorada', () => {
  assert.deepEqual(orderPages([P('a')], ['x', 'a', 'y']).map((p) => p.id), ['home', 'a']);
});

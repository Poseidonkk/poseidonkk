// Busca da biblioteca (sem DOM, para poder ser testada em Node).
// Cada palavra digitada deve ser o INÍCIO de uma palavra ("war" acha Warframe e God of War,
// mas não "software"). Nome vem antes; desenvolvedora/publisher só entram como segunda opção.

import { norm } from './util.js';

export const wordsOf = (text) => norm(text).split(/[^a-z0-9]+/).filter(Boolean);
const startsAll = (words, tokens) => tokens.every((t) => words.some((w) => w.startsWith(t)));

// 0 = casou pelo nome, 1 = casou por desenvolvedora/publisher, -1 = não casou.
export function searchRank(g, tokens) {
  if (startsAll(wordsOf(g.name), tokens)) return 0;
  if (startsAll(wordsOf(`${g.developer || ''} ${g.publisher || ''}`), tokens)) return 1;
  return -1;
}

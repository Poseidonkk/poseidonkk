// Busca da biblioteca (sem DOM, para poder ser testada em Node).
// Cada palavra digitada deve ser o INÍCIO de uma palavra ("war" acha Warframe e God of War,
// mas não "software"). Nome vem antes; desenvolvedora/publisher só entram como segunda opção.
// Pontos, hífens e apóstrofos não atrapalham: "spiderman" acha "Spider-Man", "fear" acha "F.E.A.R.",
// "assassins creed" acha "Assassin's Creed".

import { norm } from './util.js';

const squash = (text) => norm(text).replace(/['’`]/g, '');
export const wordsOf = (text) => squash(text).split(/[^a-z0-9]+/).filter(Boolean);
const startsAll = (words, tokens) => tokens.every((t) => words.some((w) => w.startsWith(t)));

// "spider-man 2" vira "spiderman2": o texto digitado, sem separadores, precisa abrir uma sequência de palavras.
function compactMatch(words, tokens) {
  if (tokens.length === 0) return false;
  const q = tokens.join('');
  if (q.length < 3) return false;
  for (let i = 0; i < words.length; i++) if (words.slice(i).join('').startsWith(q)) return true;
  return false;
}
const matches = (text, tokens) => {
  const words = wordsOf(text);
  return startsAll(words, tokens) || compactMatch(words, tokens) || compactMatch([...squash(text).replace(/[^a-z0-9 ]+/g, '').split(/\s+/).filter(Boolean)], tokens);
};

// 0 = casou pelo nome, 1 = casou por desenvolvedora/publisher, -1 = não casou.
export function searchRank(g, tokens) {
  if (matches(g.name, tokens)) return 0;
  if (matches(`${g.developer || ''} ${g.publisher || ''}`, tokens)) return 1;
  return -1;
}

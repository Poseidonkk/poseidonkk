import { DEMO_GAMES } from './demo-data.js';

const cfg = window.POSEIDONKK_CONFIG || {};
const apiUrl = String(cfg.apiUrl || '').trim().replace(/\/$/, '');

// Sem resposta em 7 segundos, desiste e deixa o site cair para a cópia salva.
const TIMEOUT_MS = 7000;

async function getJson(url, timeout = TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Retorna { games, source } onde source é 'api' | 'snapshot' | 'demo' | 'error'.
// Se a API cair, usa a cópia (games.json) gerada pelo backup automático.
export async function loadGames() {
  if (apiUrl) {
    try {
      return { games: await getJson(`${apiUrl}/api/games`), source: 'api' };
    } catch {
      try {
        const games = await getJson('./games.json');
        if (Array.isArray(games) && games.length) return { games, source: 'snapshot' };
      } catch { /* sem cópia */ }
      return { games: [], source: 'error' };
    }
  }
  try {
    const games = await getJson('./games.json');
    if (Array.isArray(games) && games.length) return { games, source: 'snapshot' };
  } catch { /* sem cópia */ }
  return { games: DEMO_GAMES, source: 'demo' };
}

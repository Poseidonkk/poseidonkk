import { DEMO_GAMES } from './demo-data.js';

const cfg = window.POSEIDONKK_CONFIG || {};
const apiUrl = String(cfg.apiUrl || '').trim().replace(/\/$/, '');

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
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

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

export const API_URL = apiUrl;

// Configurações do painel admin (redes sociais e funções ligadas/desligadas).
// Se falhar, o site segue com os padrões: tudo ligado e nenhuma rede social.
export async function loadSettings() {
  const fallback = { features: {}, socials: [], wishlistUrl: '', pageOrder: [], collapseDelays: { controls: 1.1, search: 2.5, accent: 0.8 }, glowBoost: 3 };
  if (!apiUrl) return fallback;
  try {
    const s = await getJson(`${apiUrl}/api/settings`, 4000);
    return {
      features: { ...fallback.features, ...(s && typeof s.features === 'object' ? s.features : {}) },
      socials: Array.isArray(s?.socials) ? s.socials : [],
      collapseDelays: Object.fromEntries(['controls', 'search', 'accent'].map((k) => [k, Number.isFinite(s?.collapseDelays?.[k]) && s.collapseDelays[k] >= 0.2 && s.collapseDelays[k] <= 30 ? s.collapseDelays[k] : fallback.collapseDelays[k]])),
      glowBoost: Number.isFinite(s?.glowBoost) && s.glowBoost >= 1 && s.glowBoost <= 10 ? s.glowBoost : fallback.glowBoost,
      pageOrder: Array.isArray(s?.pageOrder) ? s.pageOrder.filter((x) => typeof x === 'string') : [],
      wishlistUrl: typeof s?.wishlistUrl === 'string' && /^https:\/\//.test(s.wishlistUrl) ? s.wishlistUrl : '',
    };
  } catch {
    return fallback;
  }
}

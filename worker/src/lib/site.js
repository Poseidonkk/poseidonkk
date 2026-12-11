// Configurações do site (redes sociais e recursos opcionais), contador de visitas
// e a página de compartilhamento de um jogo (com imagem e nota na pré-visualização).

import { allowedOrigins } from './http.js';
import { getGame, listGames } from './games.js';

// Redes aceitas. "website" serve para qualquer outro endereço (site, blog, loja...).
export const NETWORKS = [
  'youtube', 'twitch', 'kick', 'instagram', 'tiktok', 'x', 'facebook', 'threads', 'bluesky',
  'discord', 'telegram', 'steam', 'github', 'reddit', 'spotify', 'linkedin', 'email', 'website',
];

// Cada recurso é uma chave ligada/desligada no painel (aba Recursos). Tudo começa ligado.
export const FEATURE_KEYS = [
  'commentPreview', 'accentPicker', 'requirements', 'review', 'wishlist', 'screenshots', 'tags', 'fastImages', 'themeFade', 'bgGlow', 'collapseControls', 'collapseSearch', 'glowSlider',
  'stats', 'statsStrip', 'statsStatus', 'statsGenres', 'statsTop', 'statsBands', 'statsHours', 'statsDecades', 'statsYears', 'statsTimeline',
];

export const DEFAULT_SETTINGS = {
  socials: [],
  features: Object.fromEntries(FEATURE_KEYS.map((k) => [k, true])),
  glowBoost: 3, // multiplicador do fundo em degradê quando o visitante põe a barra em 100% (0% = intensidade atual)
  collapseDelays: { controls: 1.1, search: 2.5, accent: 0.8 }, // segundos que os botões/busca recolhidos ficam abertos depois que o mouse sai
  pageOrder: [], // ordem das páginas secundárias no menu da marca (a página inicial é sempre a primeira)
  wishlistUrl: 'https://store.steampowered.com/wishlist/id/tonirj/',
};

const MAX_SOCIALS = 40;
const MAX_PAGES = 60;

// As tabelas são criadas na primeira vez que são usadas, então não é preciso rodar migração.
const ready = new WeakSet();
export async function ensureSchema(db) {
  if (ready.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)').run();
  await db
    .prepare('CREATE TABLE IF NOT EXISTS visits (day TEXT PRIMARY KEY, views INTEGER NOT NULL DEFAULT 0, uniques INTEGER NOT NULL DEFAULT 0)')
    .run();
  ready.add(db);
}

function cleanUrl(v) {
  const s = String(v ?? '').trim();
  if (!s || s.length > 300) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

// E-mail: aceita "nome@dominio.com" (ou "mailto:nome@dominio.com") e guarda sempre como mailto:.
function cleanEmail(v) {
  const s = String(v ?? '').trim().replace(/^mailto:/i, '');
  return s.length <= 254 && /^[^\s@<>\"',;:()\[\]\\]+@[^\s@<>\"',;:()\[\]\\]+\.[^\s@<>\"',;:()\[\]\\]{2,}$/.test(s) ? `mailto:${s}` : null;
}

export function validateSettings(b) {
  const errors = [];
  const socials = [];
  if (b.socials != null && !Array.isArray(b.socials)) errors.push('Redes sociais em formato inválido.');
  const list = Array.isArray(b.socials) ? b.socials : [];
  if (list.length > MAX_SOCIALS) errors.push(`No máximo ${MAX_SOCIALS} links.`);
  list.slice(0, MAX_SOCIALS).forEach((s, i) => {
    if (!s || typeof s !== 'object') return errors.push(`Link ${i + 1} inválido.`);
    if (!NETWORKS.includes(s.network)) return errors.push(`Link ${i + 1}: rede desconhecida.`);
    const isMail = s.network === 'email';
    const url = isMail ? cleanEmail(s.url) : cleanUrl(s.url);
    if (!url) return errors.push(isMail ? `Link ${i + 1}: digite um e-mail válido, ex.: contato@exemplo.com` : `Link ${i + 1}: use um endereço completo começando com https://`);
    const label = String(s.label ?? '').trim();
    if (label.length > 40) return errors.push(`Link ${i + 1}: o nome passa de 40 caracteres.`);
    socials.push({ network: s.network, url, label });
  });

  const features = { ...DEFAULT_SETTINGS.features };
  if (b.features != null && (typeof b.features !== 'object' || Array.isArray(b.features))) errors.push('Recursos em formato inválido.');
  for (const key of Object.keys(features)) {
    if (b.features && key in b.features) features[key] = b.features[key] === true;
  }
  // Link da lista de desejos da Steam (vazio = sem botão no site).
  let wishlistUrl = DEFAULT_SETTINGS.wishlistUrl;
  if ('wishlistUrl' in b) {
    const raw = String(b.wishlistUrl ?? '').trim();
    if (!raw) wishlistUrl = '';
    else {
      const u = cleanUrl(raw);
      if (!u || !u.startsWith('https://')) errors.push('Lista de desejos: use um endereço https:// completo.');
      else wishlistUrl = u;
    }
  }
  // Tempos (em segundos) dos botões e da busca recolhidos.
  const collapseDelays = { ...DEFAULT_SETTINGS.collapseDelays };
  if (b.collapseDelays != null) {
    if (typeof b.collapseDelays !== 'object' || Array.isArray(b.collapseDelays)) errors.push('Tempos em formato inválido.');
    else for (const k of Object.keys(collapseDelays)) {
      if (!(k in b.collapseDelays)) continue;
      const n = Number(b.collapseDelays[k]);
      if (!Number.isFinite(n) || n < 0.2 || n > 30) errors.push('Tempo de recolher: use um valor entre 0,2 e 30 segundos.');
      else collapseDelays[k] = Math.round(n * 10) / 10;
    }
  }
  // Multiplicador do fundo em degradê (barra do seletor de cor em 100%).
  let glowBoost = DEFAULT_SETTINGS.glowBoost;
  if (b.glowBoost != null) {
    const n = Number(b.glowBoost);
    if (!Number.isFinite(n) || n < 1 || n > 10) errors.push('Intensidade do fundo: use um valor entre 1 e 10.');
    else glowBoost = Math.round(n * 10) / 10;
  }
  // Ordem das páginas: só os nomes (ids), sem repetir.
  let pageOrder = [];
  if (b.pageOrder != null) {
    if (!Array.isArray(b.pageOrder) || b.pageOrder.length > MAX_PAGES) errors.push('Ordem das páginas em formato inválido.');
    else {
      const seen = new Set();
      for (const id of b.pageOrder) {
        if (typeof id !== 'string' || !/^[a-z0-9_-]{1,60}$/.test(id) || id === 'home') { errors.push('Ordem das páginas: nome de página inválido.'); break; }
        if (!seen.has(id)) { seen.add(id); pageOrder.push(id); }
      }
    }
  }
  return { errors, value: { socials, features, wishlistUrl, pageOrder, collapseDelays, glowBoost } };
}

export async function getSettings(db) {
  await ensureSchema(db);
  const { results } = await db.prepare('SELECT key, value FROM settings').all();
  const out = { socials: [...DEFAULT_SETTINGS.socials], features: { ...DEFAULT_SETTINGS.features }, wishlistUrl: DEFAULT_SETTINGS.wishlistUrl, pageOrder: [], collapseDelays: { ...DEFAULT_SETTINGS.collapseDelays }, glowBoost: DEFAULT_SETTINGS.glowBoost };
  for (const row of results) {
    try {
      const v = JSON.parse(row.value);
      if (row.key === 'socials' && Array.isArray(v)) out.socials = v;
      if (row.key === 'features' && v && typeof v === 'object') out.features = { ...out.features, ...v };
      if (row.key === 'wishlistUrl' && typeof v === 'string') out.wishlistUrl = v;
      if (row.key === 'collapseDelays' && v && typeof v === 'object') out.collapseDelays = { ...out.collapseDelays, ...v };
      if (row.key === 'glowBoost' && typeof v === 'number') out.glowBoost = v;
      if (row.key === 'pageOrder' && Array.isArray(v)) out.pageOrder = v.filter((x) => typeof x === 'string');
    } catch { /* valor corrompido: usa o padrão */ }
  }
  return out;
}

export async function saveSettings(db, value) {
  await ensureSchema(db);
  const up = (key, v) =>
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(v));
  await db.batch([up('socials', value.socials), up('features', value.features), up('wishlistUrl', value.wishlistUrl), up('pageOrder', value.pageOrder ?? []), up('collapseDelays', value.collapseDelays ?? DEFAULT_SETTINGS.collapseDelays), up('glowBoost', value.glowBoost ?? DEFAULT_SETTINGS.glowBoost)]);
}

// ---------- visitas ----------
// Guarda só contadores por dia (visitas e visitantes únicos). Nenhum IP, nenhum identificador.
const dayOf = (ms) => new Date(ms - 3 * 3600 * 1000).toISOString().slice(0, 10); // dia em Brasília

export async function recordHit(db, unique, now = Date.now()) {
  await ensureSchema(db);
  await db
    .prepare('INSERT INTO visits (day, views, uniques) VALUES (?, 1, ?) ON CONFLICT(day) DO UPDATE SET views = views + 1, uniques = uniques + excluded.uniques')
    .bind(dayOf(now), unique ? 1 : 0)
    .run();
}

export async function getVisits(db, days = 30, now = Date.now()) {
  await ensureSchema(db);
  const { results } = await db.prepare('SELECT day, views, uniques FROM visits ORDER BY day').all();
  const byDay = new Map(results.map((r) => [r.day, r]));
  days = Math.min(180, Math.max(7, Math.floor(Number(days)) || 30));
  // Série longa o bastante para o período pedido, o período anterior (para comparar) e os resumos de 7 e 30 dias.
  const span = Math.max(days * 2, 30);
  const full = [];
  for (let i = span - 1; i >= 0; i--) {
    const day = dayOf(now - i * 86400000);
    const r = byDay.get(day);
    full.push({ day, views: r?.views ?? 0, uniques: r?.uniques ?? 0 });
  }
  const sum = (arr, k) => arr.reduce((s, x) => s + x[k], 0);
  const tot = (arr) => ({ views: sum(arr, 'views'), uniques: sum(arr, 'uniques') });
  const series = full.slice(-days);
  const best = series.reduce((b, d) => (d.views > b.views ? d : b), series[0]);
  return {
    days,
    series,
    today: series[series.length - 1],
    last7: tot(full.slice(-7)),
    last30: tot(full.slice(-30)),
    period: tot(series),
    prev: tot(full.slice(-days * 2, -days)), // o período imediatamente anterior, do mesmo tamanho
    best: best && best.views > 0 ? best : null,
    total: tot(results),
  };
}

// Só conta visitas vindas do site (ou de localhost, para testes).
export function isSiteOrigin(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) || allowedOrigins(env).includes(origin);
}

// ---------- compartilhamento ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const STATUS = { completed: 'Finalizado', playing: 'Em andamento', occasional: 'Ocasional', abandoned: 'Abandonado', backlog: 'Na fila', wishlist: 'Lista de desejos' };
const httpsOnly = (u) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : '');

export function siteUrl(env) {
  const fixed = String(env.SITE_URL || '').trim();
  if (fixed) return fixed.endsWith('/') ? fixed : `${fixed}/`;
  const first = allowedOrigins(env)[0];
  return first ? `${first}/` : '/';
}

export async function sharePage(env, request, id) {
  const base = siteUrl(env);
  const game = await getGame(env.DB, id);
  const target = game ? `${base}#/jogo/${game.id}` : base;
  const headers = {
    'content-type': 'text/html; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cache-control': 'public, max-age=300',
  };
  if (!game) return new Response(null, { status: 302, headers: { Location: base, 'cache-control': 'no-store' } });

  const rating = game.rating != null && game.status !== 'wishlist' ? `Nota ${String(game.rating).replace('.', ',')}` : '';
  const lead = [rating, STATUS[game.status], game.genres.slice(0, 2).join(', ')].filter(Boolean).join(' · ');
  const comment = (game.comment || game.description || '').replace(/\s+/g, ' ').trim();
  const desc = [lead, comment.length > 140 ? `${comment.slice(0, 139).trimEnd()}…` : comment].filter(Boolean).join(' — ');
  // Prefere uma captura de tela em alta resolução (a capa horizontal da Steam é pequena para prévias de link).
  const image = httpsOnly(game.screenshots?.[0]) || httpsOnly(game.header_image) || httpsOnly(game.cover_image);
  const title = `${game.name}${rating ? ` · ${rating}` : ''} · Poseidonkk`;
  const self = new URL(request.url).toString();
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Poseidonkk">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(self)}">
${image ? `<meta property="og:image" content="${esc(image)}">\n<meta property="og:image:alt" content="${esc(`Imagem de ${game.name}`)}">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:image" content="${esc(image)}">` : '<meta name="twitter:card" content="summary">'}
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta http-equiv="refresh" content="0;url=${esc(target)}">
<link rel="canonical" href="${esc(target)}">
</head><body><p>Abrindo <a href="${esc(target)}">${esc(game.name)}</a>…</p>
<script>location.replace(${JSON.stringify(target).replace(/</g, '\\u003c')});</script>
</body></html>`;
  return new Response(html, { status: 200, headers });
}

// Feed RSS das opiniões: os jogos (fora da lista de desejos) que têm comentário, do atualizado mais recentemente para o mais antigo.
const rssDate = (v) => { const d = new Date(`${String(v || '').replace(' ', 'T')}Z`); return Number.isNaN(d.getTime()) ? null : d.toUTCString(); };
export async function feedPage(env, request) {
  const base = siteUrl(env);
  const games = (await listGames(env.DB))
    .filter((g) => g.status !== 'wishlist' && (g.comment || '').trim())
    .sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at)))
    .slice(0, 30);
  const items = games.map((g) => {
    const link = `${base}#/jogo/${g.id}`;
    const rating = g.rating != null ? ` · Nota ${String(g.rating).replace('.', ',')}/10` : '';
    const pub = rssDate(g.updated_at || g.created_at);
    return `    <item>
      <title>${esc(`${g.name}${rating}`)}</title>
      <link>${esc(link)}</link>
      <guid isPermaLink="false">poseidonkk-game-${g.id}</guid>
${pub ? `      <pubDate>${pub}</pubDate>\n` : ''}      <description>${esc(`${STATUS[g.status] || ''}${STATUS[g.status] ? ' — ' : ''}${g.comment.replace(/\s+/g, ' ').trim()}`)}</description>
    </item>`;
  }).join('\n');
  const last = games.length ? rssDate(games[0].updated_at || games[0].created_at) : null;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Poseidonkk · Game Library</title>
    <link>${esc(base)}</link>
    <description>Opiniões e notas dos jogos da biblioteca do Poseidonkk.</description>
    <language>pt-BR</language>
${last ? `    <lastBuildDate>${last}</lastBuildDate>\n` : ''}    <atom:link href="${esc(new URL(request.url).toString())}" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>
`;
  return new Response(xml, { status: 200, headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=600' } });
}

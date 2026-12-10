// Integração com a Steam. Todo acesso passa pelo Worker: nada de chaves no navegador.
//
// Atenção: a busca e o "appdetails" da loja NÃO são APIs oficialmente documentadas e
// podem mudar. Por isso tudo aqui é tolerante a falhas e o painel permite edição manual.

import { HttpError } from './http.js';
import { getLinkedSteam } from './steam-link.js';
import { ensureGameColumns, cleanShotUrls, getGame, applySteamData } from './games.js';

const UA = { 'user-agent': 'Poseidonkk/1.0 (biblioteca pessoal)' };
const cached = (ttl) => ({ headers: UA, cf: { cacheTtl: ttl, cacheEverything: true } });

export async function searchGames(query) {
  const q = String(query || '').trim().slice(0, 100);
  if (q.length < 2) return [];
  const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=brazilian&cc=BR`;
  const res = await fetch(url, cached(600)).catch(() => null);
  if (!res || !res.ok) throw new HttpError(502, 'A Steam não respondeu. Tente de novo ou preencha manualmente.');
  const data = await res.json().catch(() => ({}));
  return (data.items || []).slice(0, 8).map((i) => ({
    appid: i.id,
    name: i.name,
    image: typeof i.tiny_image === 'string' && i.tiny_image.startsWith('https://') ? i.tiny_image : null,
  }));
}

const decodeEntities = (s) =>
  s
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

export const stripHtml = (s) => decodeEntities(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

// Requisitos de sistema (PC) do appdetails: vêm como HTML ("<li><strong>Memória:</strong> 8 GB</li>").
function parseReqBlock(html) {
  if (typeof html !== 'string' || !html.trim()) return [];
  const out = [];
  const parts = html.split(/<li[^>]*>/i).slice(1);
  for (const part of parts) {
    const m = part.match(/^\s*<strong>([\s\S]*?)<\/strong>\s*([\s\S]*)$/i);
    const l = m ? stripHtml(m[1]).replace(/[\s:*]+$/g, '').slice(0, 60) : '';
    const v = stripHtml(m ? m[2] : part).slice(0, 300);
    if (v) out.push({ l, v });
    if (out.length >= 12) break;
  }
  return out;
}

export function parseRequirements(pc) {
  if (!pc || typeof pc !== 'object' || Array.isArray(pc)) return { min: [], rec: [] };
  return { min: parseReqBlock(pc.minimum), rec: parseReqBlock(pc.recommended) };
}

const MONTHS = {
  jan: 1, fev: 2, feb: 2, mar: 3, abr: 4, apr: 4, mai: 5, may: 5, jun: 6, jul: 7,
  ago: 8, aug: 8, set: 9, sep: 9, out: 10, oct: 10, nov: 11, dez: 12, dec: 12,
};

// Converte "14 de mar. de 2023" ou "Mar 14, 2023" para AAAA-MM-DD. Retorna null se não entender.
export function parseSteamDate(text) {
  const s = String(text || '').toLowerCase();
  const pad = (n) => String(n).padStart(2, '0');
  let m = s.match(/(\d{1,2})\D+?([a-zç]{3})[a-zç]*\.?\D*?(\d{4})/);
  if (m && MONTHS[m[2]]) return `${m[3]}-${pad(MONTHS[m[2]])}-${pad(m[1])}`;
  m = s.match(/([a-zç]{3})[a-zç]*\.?\s+(\d{1,2}),?\s+(\d{4})/);
  if (m && MONTHS[m[1]]) return `${m[3]}-${pad(MONTHS[m[1]])}-${pad(m[2])}`;
  return null;
}

async function ownedMinutes(env, steamId) {
  if (!env.STEAM_API_KEY || !steamId) return null;
  const params = new URLSearchParams({
    key: env.STEAM_API_KEY, steamid: steamId, include_played_free_games: '1', format: 'json',
  });
  const res = await fetch(`https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?${params}`, { headers: UA }).catch(() => null);
  if (!res || !res.ok) return null;
  const data = await res.json().catch(() => null);
  const games = data?.response?.games;
  // Resposta vazia costuma significar perfil/detalhes de jogos privados.
  if (!Array.isArray(games)) return null;
  return new Map(games.map((g) => [g.appid, g.playtime_forever || 0]));
}

const toHours = (minutes) => Math.round((minutes / 60) * 10) / 10;

export async function getApp(env, appid) {
  if (!/^\d{1,10}$/.test(String(appid))) throw new HttpError(400, 'App ID inválido.');
  const res = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appid}&l=brazilian&cc=br`, cached(3600)).catch(() => null);
  if (!res || !res.ok) throw new HttpError(502, 'A Steam não respondeu. Tente de novo ou preencha manualmente.');
  const body = await res.json().catch(() => ({}));
  const entry = body?.[appid];
  if (!entry?.success || !entry.data) throw new HttpError(404, 'Jogo não encontrado na Steam.');
  const d = entry.data;

  // Capa vertical: nem todo jogo tem. Se não existir, o painel usa a imagem horizontal.
  const coverUrl = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/library_600x900.jpg`;
  const hasCover = await fetch(coverUrl, { method: 'HEAD', headers: UA, cf: { cacheTtl: 86400, cacheEverything: true } })
    .then((r) => r.ok).catch(() => false);

  const owned = await ownedMinutes(env, (await getLinkedSteam(env)).id);
  const minutes = owned?.get(Number(appid));

  return {
    steam_app_id: Number(appid),
    name: d.name,
    developer: (d.developers || []).join(', '),
    publisher: (d.publishers || []).join(', '),
    description: stripHtml(d.short_description),
    cover_image: hasCover ? coverUrl : null,
    header_image: typeof d.header_image === 'string' ? d.header_image : null,
    steam_url: `https://store.steampowered.com/app/${appid}/`,
    release_date: parseSteamDate(d.release_date?.date),
    genres: (d.genres || []).map((g) => g.description).filter(Boolean),
    hours_played: minutes != null ? toHours(minutes) : null,
    hours_source: minutes != null ? 'steam' : 'manual',
    requirements: parseRequirements(d.pc_requirements),
    screenshots: cleanShotUrls(d.screenshots),
  };
}

// Atualiza as horas dos jogos marcados com hours_source = 'steam'.
export async function syncHours(env) {
  const { id: steamId } = await getLinkedSteam(env);
  if (!env.STEAM_API_KEY || !steamId) {
    return { configured: false, checked: 0, updated: 0 };
  }
  const owned = await ownedMinutes(env, steamId);
  if (!owned) {
    throw new HttpError(502, 'Não consegui ler sua conta Steam. Confira a chave e se "Detalhes do jogo" está Público.');
  }
  const { results } = await env.DB
    .prepare("SELECT id, steam_app_id, hours_played FROM games WHERE hours_source = 'steam' AND steam_app_id IS NOT NULL")
    .all();
  const stmts = [];
  for (const g of results) {
    const minutes = owned.get(g.steam_app_id);
    if (minutes == null) continue;
    const hours = toHours(minutes);
    if (hours !== g.hours_played) {
      stmts.push(env.DB.prepare("UPDATE games SET hours_played = ?, updated_at = datetime('now') WHERE id = ?").bind(hours, g.id));
    }
  }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return { configured: true, checked: results.length, updated: stmts.length };
}

// Busca os requisitos de sistema dos jogos que ainda não têm (em lotes, por causa do limite de chamadas do Worker).
const REQ_BATCH = 20;
export async function syncRequirements(env) {
  await ensureGameColumns(env.DB);
  const { results } = await env.DB
    .prepare('SELECT id, steam_app_id FROM games WHERE steam_app_id IS NOT NULL AND (requirements IS NULL OR screenshots IS NULL) ORDER BY id LIMIT ?')
    .bind(REQ_BATCH).all();
  const stmts = [];
  let found = 0;
  for (const g of results) {
    let reqs = null;
    let shots = [];
    const res = await fetch(`https://store.steampowered.com/api/appdetails?appids=${g.steam_app_id}&filters=pc_requirements,screenshots&l=brazilian&cc=br`, cached(3600)).catch(() => null);
    if (res && res.ok) {
      const body = await res.json().catch(() => null);
      const entry = body?.[g.steam_app_id];
      if (entry?.success) {
        reqs = parseRequirements(entry.data?.pc_requirements); // sem requisitos publicados = vazio (não tenta de novo)
        shots = cleanShotUrls(entry.data?.screenshots);
      }
    }
    if (!reqs) continue; // a Steam falhou agora: tenta de novo na próxima vez
    if (reqs.min.length || reqs.rec.length) found++;
    stmts.push(env.DB.prepare('UPDATE games SET requirements = COALESCE(requirements, ?), screenshots = COALESCE(screenshots, ?) WHERE id = ?').bind(JSON.stringify(reqs), JSON.stringify(shots), g.id));
  }
  if (stmts.length) await env.DB.batch(stmts);
  const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM games WHERE steam_app_id IS NOT NULL AND (requirements IS NULL OR screenshots IS NULL)').first();
  return { checked: results.length, found, remaining: left?.n ?? 0 };
}

// Busca de novo os dados do jogo na Steam e grava só o que mudou (veja applySteamData).
export async function refreshGame(env, id) {
  const game = await getGame(env.DB, id);
  if (!game) throw new HttpError(404, 'Jogo não encontrado.');
  if (!game.steam_app_id) throw new HttpError(400, 'Este jogo não tem Steam App ID.');
  const app = await getApp(env, game.steam_app_id);
  const changed = await applySteamData(env.DB, game, app);
  return { changed, game: await getGame(env.DB, id) };
}

// Conta Steam vinculada pelo painel admin (no lugar de editar STEAM_ID no wrangler.toml).
// O SteamID fica salvo no banco. "Entrar com a Steam" usa OpenID: só prova quem você é e entrega o SteamID;
// ele NÃO dá acesso a dados privados (a biblioteca só é legível se "Detalhes dos jogos" estiver público).

import { HttpError } from './http.js';
import { ensureSchema } from './site.js';

const UA = { 'User-Agent': 'poseidonkk' };
const STEAM_ID_RE = /^7656119\d{10}$/;
const OPENID_ENDPOINT = 'https://steamcommunity.com/openid/login';
const CLAIMED_RE = /^https:\/\/steamcommunity\.com\/openid\/id\/(7656119\d{10})$/;

// Aceita o SteamID, o link do perfil (/profiles/ID ou /id/nome) ou só o nome do perfil.
export function parseProfile(input) {
  const s = String(input ?? '').trim();
  if (!s) return null;
  if (STEAM_ID_RE.test(s)) return { id: s };
  let path = s;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (/(^|\.)steamcommunity\.com$/i.test(u.hostname)) path = u.pathname;
    else if (/^https?:\/\//i.test(s)) return { error: 'Use um link do steamcommunity.com.' };
  } catch { /* não é link: tenta como nome */ }
  let m = path.match(/\/profiles\/(\d+)/);
  if (m) return STEAM_ID_RE.test(m[1]) ? { id: m[1] } : { error: 'SteamID inválido.' };
  m = path.match(/\/id\/([A-Za-z0-9_-]{2,32})\/?/);
  if (m) return { vanity: m[1] };
  if (/^[A-Za-z0-9_-]{2,32}$/.test(path)) return { vanity: path };
  return { error: 'Não reconheci esse perfil. Cole o link do perfil (steamcommunity.com/id/… ou /profiles/…).' };
}

async function steamJson(url) {
  const res = await fetch(url, { headers: UA }).catch(() => null);
  if (!res || !res.ok) return null;
  return res.json().catch(() => null);
}

async function resolveVanity(env, vanity) {
  if (!env.STEAM_API_KEY) {
    throw new HttpError(400, 'Para usar o nome do perfil é preciso a chave da Steam (STEAM_API_KEY). Cole o link com o número (steamcommunity.com/profiles/…) ou use "Entrar com a Steam".');
  }
  const params = new URLSearchParams({ key: env.STEAM_API_KEY, vanityurl: vanity });
  const data = await steamJson(`https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?${params}`);
  const r = data?.response;
  if (!r) throw new HttpError(502, 'A Steam não respondeu. Tente de novo.');
  if (r.success !== 1 || !STEAM_ID_RE.test(String(r.steamid))) throw new HttpError(404, 'Não achei esse perfil na Steam.');
  return String(r.steamid);
}

export async function playerSummary(env, id) {
  if (!env.STEAM_API_KEY) return null;
  const params = new URLSearchParams({ key: env.STEAM_API_KEY, steamids: id });
  const data = await steamJson(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?${params}`);
  const p = data?.response?.players?.[0];
  return p ? { name: p.personaname || '', avatar: p.avatarfull || p.avatar || '', visible: p.communityvisibilitystate === 3 } : null;
}

// SteamID em uso: o salvo pelo painel vale mais que o do arquivo de configuração.
export async function getLinkedSteam(env) {
  await ensureSchema(env.DB);
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'steam'").first();
  if (row) {
    try {
      const v = JSON.parse(row.value);
      if (STEAM_ID_RE.test(String(v?.id))) return { id: String(v.id), source: 'panel' };
    } catch { /* valor corrompido */ }
  }
  if (env.STEAM_ID && /^\d{17}$/.test(String(env.STEAM_ID).trim())) return { id: String(env.STEAM_ID).trim(), source: 'config' };
  return { id: null, source: null };
}

export async function steamStatus(env) {
  const { id, source } = await getLinkedSteam(env);
  const out = { steamId: id, source, hasKey: !!env.STEAM_API_KEY, name: '', avatar: '', visible: null };
  if (id) {
    const p = await playerSummary(env, id);
    if (p) Object.assign(out, { name: p.name, avatar: p.avatar, visible: p.visible });
  }
  return out;
}

async function saveId(env, id) {
  await ensureSchema(env.DB);
  if (!id) {
    await env.DB.prepare("DELETE FROM settings WHERE key = 'steam'").run();
    return;
  }
  await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind('steam', JSON.stringify({ id })).run();
}

// Vincula pelo texto colado no painel. Texto vazio desvincula.
export async function linkProfile(env, input) {
  const parsed = parseProfile(input);
  if (!parsed) { await saveId(env, null); return steamStatus(env); }
  if (parsed.error) throw new HttpError(400, parsed.error);
  const id = parsed.id || (await resolveVanity(env, parsed.vanity));
  if (env.STEAM_API_KEY && !(await playerSummary(env, id))) throw new HttpError(404, 'Não achei esse perfil na Steam.');
  await saveId(env, id);
  return steamStatus(env);
}

export async function linkById(env, id) {
  await saveId(env, id);
}

// ---------- Entrar com a Steam (OpenID 2.0) ----------
export const returnUrl = (origin, state) => `${origin}/api/admin/steam/callback?state=${state}`;

export function openIdUrl(origin, state) {
  const params = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': returnUrl(origin, state),
    'openid.realm': origin,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  });
  return `${OPENID_ENDPOINT}?${params}`;
}

// Confirma com a própria Steam que a resposta é verdadeira e devolve o SteamID.
export async function verifyOpenId(url, state) {
  const q = url.searchParams;
  if (q.get('openid.mode') !== 'id_res' || q.get('openid.op_endpoint') !== OPENID_ENDPOINT) return null;
  if (q.get('openid.return_to') !== returnUrl(url.origin, state)) return null;
  const claimed = CLAIMED_RE.exec(q.get('openid.claimed_id') || '');
  if (!claimed) return null;
  const form = new URLSearchParams();
  for (const [k, v] of q) if (k.startsWith('openid.')) form.set(k, v);
  form.set('openid.mode', 'check_authentication');
  const res = await fetch(OPENID_ENDPOINT, { method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form }).catch(() => null);
  const text = res && res.ok ? await res.text().catch(() => '') : '';
  return /(^|\n)is_valid:true(\n|$)/.test(text) ? claimed[1] : null;
}

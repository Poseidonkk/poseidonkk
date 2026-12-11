// Poseidonkk API — Cloudflare Worker.
// Rotas públicas: leitura da biblioteca. Rotas administrativas: exigem sessão + mesma origem.

import { HttpError, json, error, readJson, publicCors, isSameOrigin, redirect } from './lib/http.js';
import { getSession, requireAdmin, startLogin, finishLogin, logoutCookie, cookie as setCookie, parseCookies } from './lib/auth.js';
import { steamStatus, linkProfile, linkById, openIdUrl, verifyOpenId } from './lib/steam-link.js';
import { validateGame, listGames, getGame, createGame, updateGame, deleteGame } from './lib/games.js';
import { searchGames, getApp, syncHours, syncRequirements, refreshGame } from './lib/steam.js';
import { exportBackup, importBackup } from './lib/backup.js';
import { validateSettings, getSettings, saveSettings, recordHit, getVisits, isSiteOrigin, sharePage, feedPage } from './lib/site.js';

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (e) {
      if (e instanceof HttpError) return error(e.status, e.message);
      console.error(e);
      return error(500, 'Erro interno.');
    }
  },

  // Roda todo dia (veja [triggers] no wrangler.toml).
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(syncHours(env).catch((e) => console.error('sync de horas falhou:', e.message)));
    ctx.waitUntil(syncRequirements(env).catch((e) => console.error('sync de requisitos falhou:', e.message)));
  },
};

async function route(request, env) {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;
  const cors = publicCors(request, env);
  let m;

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400' },
    });
  }

  // ---------- Públicas ----------
  if (method === 'GET' && pathname === '/api/health') return json({ ok: true });

  if (method === 'GET' && pathname === '/api/games') {
    const fresh = url.searchParams.has('fresh');
    return json(await listGames(env.DB), 200, {
      ...cors,
      'cache-control': fresh ? 'no-store' : 'public, max-age=15, s-maxage=30',
    });
  }

  m = pathname.match(/^\/api\/games\/(\d+)$/);
  if (m && method === 'GET') {
    const game = await getGame(env.DB, Number(m[1]));
    return game ? json(game, 200, { ...cors, 'cache-control': 'public, max-age=15' }) : error(404, 'Jogo não encontrado.');
  }

  // Configurações públicas (redes sociais e recursos ligados/desligados).
  if (method === 'GET' && pathname === '/api/settings') {
    return json(await getSettings(env.DB), 200, { ...cors, 'cache-control': 'public, max-age=30, s-maxage=60' });
  }

  // Contador de visitas: só números por dia, sem IP nem identificador. Só aceita o site.
  if (method === 'POST' && pathname === '/api/hit') {
    if (!isSiteOrigin(request, env)) return new Response(null, { status: 204, headers: cors });
    await recordHit(env.DB, url.searchParams.get('u') === '1');
    return new Response(null, { status: 204, headers: { ...cors, 'cache-control': 'no-store' } });
  }

  // Link de compartilhamento: mostra capa, nota e comentário na pré-visualização e abre o jogo no site.
  m = pathname.match(/^\/api\/share\/(\d+)$/);
  if (m && method === 'GET') return sharePage(env, request, Number(m[1]));

  // Feed RSS das opiniões (comentários) da biblioteca.
  if (method === 'GET' && pathname === '/api/feed.xml') return feedPage(env, request);

  // ---------- Autenticação ----------
  if (pathname === '/api/auth/login' && method === 'GET') return startLogin(request, env);
  if (pathname === '/api/auth/callback' && method === 'GET') return finishLogin(request, env);
  if (pathname === '/api/auth/me' && method === 'GET') {
    const session = await getSession(request, env);
    return json(session ? { authenticated: true, login: session.login } : { authenticated: false }, 200, { 'cache-control': 'no-store' });
  }
  if (pathname === '/api/auth/logout' && method === 'POST') {
    if (!isSameOrigin(request)) return error(403, 'Origem não permitida.');
    return json({ ok: true }, 200, { 'Set-Cookie': logoutCookie() });
  }

  // ---------- Administrativas ----------
  if (!pathname.startsWith('/api/')) return error(404, 'Não encontrado.');
  await requireAdmin(request, env);
  if (method !== 'GET' && !isSameOrigin(request)) return error(403, 'Origem não permitida.');

  if (pathname === '/api/admin/settings' && method === 'GET') return json(await getSettings(env.DB), 200, { 'cache-control': 'no-store' });
  if (pathname === '/api/admin/settings' && method === 'PUT') {
    const { errors, value } = validateSettings(await readJson(request));
    if (errors.length) return json({ error: errors[0], errors }, 400);
    await saveSettings(env.DB, value);
    return json(await getSettings(env.DB));
  }
  // Páginas secundárias do site: lidas do pages.json que o build do site publica (uma página nova aparece sozinha).
  if (pathname === '/api/admin/pages' && method === 'GET') {
    const settings = await getSettings(env.DB);
    let pages = [], problem = '';
    try {
      const res = await fetch(new URL('pages.json', env.SITE_URL), { headers: { accept: 'application/json' }, cf: { cacheTtl: 0 } });
      if (!res.ok) problem = 'O site ainda não publicou a lista de páginas (pages.json). Faça o deploy do site primeiro.';
      else {
        const list = await res.json();
        pages = (Array.isArray(list) ? list : [])
          .filter((p) => p && /^[a-z0-9_-]{1,60}$/.test(p.id) && p.id !== 'home' && typeof p.href === 'string')
          .map((p) => ({ id: p.id, label: String(p.label || p.id).slice(0, 40), href: p.href }));
      }
    } catch {
      problem = 'Não consegui ler a lista de páginas do site agora.';
    }
    return json({ pages, order: settings.pageOrder, problem }, 200, { 'cache-control': 'no-store' });
  }
  if (pathname === '/api/admin/export' && method === 'GET') {
    return json(await exportBackup(env.DB), 200, { 'cache-control': 'no-store', 'content-disposition': `attachment; filename="poseidonkk-backup-${new Date().toISOString().slice(0, 10)}.json"` });
  }
  if (pathname === '/api/admin/import' && method === 'POST') {
    const r = await importBackup(env.DB, await readJson(request));
    return r.error ? error(400, r.error) : json(r);
  }
  if (pathname === '/api/admin/visits' && method === 'GET') return json(await getVisits(env.DB, Number(url.searchParams.get('days')) || 30), 200, { 'cache-control': 'no-store' });

  // Conta Steam: vincular pelo link do perfil ou por "Entrar com a Steam" (OpenID).
  if (pathname === '/api/admin/steam' && method === 'GET') return json(await steamStatus(env), 200, { 'cache-control': 'no-store' });
  if (pathname === '/api/admin/steam' && method === 'PUT') {
    const body = await readJson(request);
    return json(await linkProfile(env, body.profile));
  }
  if (pathname === '/api/admin/steam/login' && method === 'GET') {
    const state = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    return redirect(openIdUrl(url.origin, state), [setCookie('pk_steam_state', state, 600)]);
  }
  if (pathname === '/api/admin/steam/callback' && method === 'GET') {
    const state = parseCookies(request).pk_steam_state;
    const clear = setCookie('pk_steam_state', '', 0);
    if (!state || url.searchParams.get('state') !== state) return redirect('/admin/?steam=erro', [clear]);
    const id = await verifyOpenId(url, state);
    if (!id) return redirect('/admin/?steam=erro', [clear]);
    await linkById(env, id);
    return redirect('/admin/?steam=ok', [clear]);
  }

  if (pathname === '/api/steam/search' && method === 'GET') {
    return json(await searchGames(url.searchParams.get('q')), 200, { 'cache-control': 'no-store' });
  }
  m = pathname.match(/^\/api\/steam\/app\/(\d+)$/);
  if (m && method === 'GET') return json(await getApp(env, m[1]), 200, { 'cache-control': 'no-store' });
  if (pathname === '/api/steam/sync-hours' && method === 'POST') return json(await syncHours(env));
  if (pathname === '/api/steam/sync-requirements' && method === 'POST') return json(await syncRequirements(env));

  if (pathname === '/api/games' && method === 'POST') {
    const { errors, value } = validateGame(await readJson(request));
    if (errors.length) return json({ error: errors[0], errors }, 400);
    try {
      const id = await createGame(env.DB, value);
      return json(await getGame(env.DB, id), 201);
    } catch (e) {
      if (/UNIQUE/i.test(String(e.message))) return error(409, 'Este jogo já está na biblioteca.');
      if (/CHECK/i.test(String(e.message))) return error(409, 'O banco ainda não aceita este status. Rode a migração 002 (veja migrations/).');
      throw e;
    }
  }

  m = pathname.match(/^\/api\/games\/(\d+)$/);
  if (m && method === 'PUT') {
    const id = Number(m[1]);
    const { errors, value } = validateGame(await readJson(request));
    if (errors.length) return json({ error: errors[0], errors }, 400);
    const before = await getGame(env.DB, id);
    try {
      if (!(await updateGame(env.DB, id, value))) return error(404, 'Jogo não encontrado.');
    } catch (e) {
      if (/UNIQUE/i.test(String(e.message))) return error(409, 'Já existe outro jogo com esse Steam App ID.');
      if (/CHECK/i.test(String(e.message))) return error(409, 'O banco ainda não aceita este status. Rode a migração 002 (veja migrations/).');
      throw e;
    }
    // Saiu da lista de desejos: o jogo pode ter sido lançado desde que foi adicionado, então busca os dados de novo na Steam.
    if (before?.status === 'wishlist' && value.status !== 'wishlist' && value.steam_app_id) {
      try {
        const r = await refreshGame(env, id);
        if (r.changed.length) return json({ ...r.game, steam_refreshed: r.changed });
      } catch { /* a Steam falhou: o jogo já foi salvo; dá para atualizar depois pelo botão */ }
    }
    return json(await getGame(env.DB, id));
  }
  m = pathname.match(/^\/api\/games\/(\d+)\/refresh$/);
  if (m && method === 'POST') return json(await refreshGame(env, Number(m[1])), 200, { 'cache-control': 'no-store' });
  m = pathname.match(/^\/api\/games\/(\d+)$/);
  if (m && method === 'DELETE') {
    return (await deleteGame(env.DB, Number(m[1]))) ? json({ ok: true }) : error(404, 'Jogo não encontrado.');
  }

  return error(404, 'Não encontrado.');
}

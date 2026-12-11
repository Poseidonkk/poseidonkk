// Testes da API com um banco SQLite em memória no lugar do D1.
// Rode com:  npm test   (precisa do Node 22 ou superior)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';
import { signSession } from '../src/lib/auth.js';
import { parseSteamDate, stripHtml } from '../src/lib/steam.js';

// Adaptador mínimo com a mesma interface do D1.
function makeD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const run = (sql, args) => {
    const st = sqlite.prepare(sql);
    const results = st.all(...args);
    const changes = sqlite.prepare('SELECT changes() AS c').get().c;
    return { results, meta: { changes } };
  };
  const prepare = (sql) => ({
    sql,
    args: [],
    bind(...args) { this.args = args; return this; },
    async all() { return run(sql, this.args); },
    async first() { return run(sql, this.args).results[0] ?? null; },
    async run() { return run(sql, this.args); },
  });
  return {
    prepare,
    async batch(stmts) {
      sqlite.exec('BEGIN');
      try {
        const out = stmts.map((s) => run(s.sql, s.args));
        sqlite.exec('COMMIT');
        return out;
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

const ORIGIN = 'https://api.test';
const env = {
  DB: makeD1(),
  SESSION_SECRET: 'segredo-de-teste-bem-longo',
  ADMIN_GITHUB_LOGIN: 'Dono',
  ALLOWED_ORIGINS: 'https://dono.github.io',
  GITHUB_CLIENT_ID: 'abc',
};

const cookie = `pk_session=${await signSession('dono', env)}`;
const call = (path, { method = 'GET', body, headers = {}, auth = false, sameOrigin = true } = {}) =>
  worker.fetch(
    new Request(ORIGIN + path, {
      method,
      body: body ? JSON.stringify(body) : undefined,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(auth ? { Cookie: cookie } : {}),
        ...(method !== 'GET' && sameOrigin ? { Origin: ORIGIN } : {}),
        ...headers,
      },
    }),
    env,
    { waitUntil() {} },
  );

const game = (over = {}) => ({
  name: 'Abismo Cobalto', steam_app_id: 111, status: 'completed', rating: 9.5, comment: 'Ótimo',
  genres: ['RPG', 'Aventura'], is_favorite: true, cover_image: 'https://example.com/c.jpg', ...over,
});

test('lista pública começa vazia e aceita CORS do site', async () => {
  const res = await call('/api/games', { headers: { Origin: 'https://dono.github.io' } });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), []);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://dono.github.io');
});

test('origem desconhecida não recebe CORS', async () => {
  const res = await call('/api/games', { headers: { Origin: 'https://malvado.com' } });
  assert.equal(res.headers.get('access-control-allow-origin'), null);
});

test('escrever sem login retorna 401', async () => {
  const res = await call('/api/games', { method: 'POST', body: game() });
  assert.equal(res.status, 401);
});

test('cookie assinado para outro usuário é recusado', async () => {
  const other = `pk_session=${await signSession('intruso', env)}`;
  const res = await call('/api/games', { method: 'POST', body: game(), headers: { Cookie: other } });
  assert.equal(res.status, 401);
});

test('cookie adulterado é recusado', async () => {
  const bad = cookie.slice(0, -3) + 'xxx';
  const res = await call('/api/games', { method: 'POST', body: game(), headers: { Cookie: bad } });
  assert.equal(res.status, 401);
});

test('escrita de outra origem é bloqueada (CSRF)', async () => {
  const res = await call('/api/games', { method: 'POST', body: game(), auth: true, sameOrigin: false });
  assert.equal(res.status, 403);
});

test('cria, lista, edita e exclui um jogo', async () => {
  let res = await call('/api/games', { method: 'POST', body: game(), auth: true });
  assert.equal(res.status, 201);
  const created = await res.json();
  assert.equal(created.name, 'Abismo Cobalto');
  assert.deepEqual(created.genres.sort(), ['Aventura', 'RPG']);
  assert.equal(created.is_favorite, true);
  assert.equal(created.started_at, null);

  res = await call('/api/games');
  assert.equal((await res.json()).length, 1);

  res = await call(`/api/games/${created.id}`, {
    method: 'PUT', auth: true,
    body: game({ rating: 8, genres: ['RPG'], started_at: '2024-02-02', finished_at: '2024-03-28' }),
  });
  assert.equal(res.status, 200);
  const updated = await res.json();
  assert.equal(updated.rating, 8);
  assert.deepEqual(updated.genres, ['RPG']);
  assert.equal(updated.started_at, '2024-02-02');

  res = await call(`/api/games/${created.id}`, { method: 'DELETE', auth: true });
  assert.equal(res.status, 200);
  assert.equal((await (await call('/api/games')).json()).length, 0);
  res = await call(`/api/games/${created.id}`);
  assert.equal(res.status, 404);
});

test('jogo duplicado (mesmo Steam App ID) retorna 409', async () => {
  await call('/api/games', { method: 'POST', body: game({ steam_app_id: 222, name: 'A' }), auth: true });
  const res = await call('/api/games', { method: 'POST', body: game({ steam_app_id: 222, name: 'B' }), auth: true });
  assert.equal(res.status, 409);
});

test('só um jogo pode ser o destaque principal', async () => {
  const a = await (await call('/api/games', { method: 'POST', auth: true, body: game({ steam_app_id: 301, name: 'A', is_featured: true }) })).json();
  const b = await (await call('/api/games', { method: 'POST', auth: true, body: game({ steam_app_id: 302, name: 'B', is_featured: true }) })).json();
  const list = await (await call('/api/games')).json();
  assert.equal(list.filter((g) => g.is_featured).length, 1);
  assert.equal(list.find((g) => g.is_featured).id, b.id);
  // Trocar de volta pela edição
  await call(`/api/games/${a.id}`, { method: 'PUT', auth: true, body: game({ steam_app_id: 301, name: 'A', is_featured: true }) });
  const after = await (await call('/api/games')).json();
  assert.equal(after.find((g) => g.is_featured).id, a.id);
});

test('validação recusa dados inválidos', async () => {
  const bad = [
    { name: '' },
    { name: 'X', rating: 11 },
    { name: 'X', status: 'zumbi' },
    { name: 'X', cover_image: 'http://inseguro.com/a.jpg' },
    { name: 'X', cover_image: 'javascript:alert(1)' },
    { name: 'X', started_at: '2024-13-45' },
    { name: 'X', started_at: '2024-05-10', finished_at: '2024-05-01' },
    { name: 'X', hours_played: -3 },
  ];
  for (const body of bad) {
    const res = await call('/api/games', { method: 'POST', body, auth: true });
    assert.equal(res.status, 400, JSON.stringify(body));
  }
});

test('datas e nota são opcionais', async () => {
  const res = await call('/api/games', { method: 'POST', auth: true, body: { name: 'Sem nota', steam_app_id: 999 } });
  assert.equal(res.status, 201);
  const g = await res.json();
  assert.equal(g.rating, null);
  assert.equal(g.started_at, null);
  assert.equal(g.finished_at, null);
  assert.equal(g.status, 'backlog');
});

test('/api/auth/me reflete o estado do login', async () => {
  assert.deepEqual(await (await call('/api/auth/me')).json(), { authenticated: false });
  assert.deepEqual(await (await call('/api/auth/me', { auth: true })).json(), { authenticated: true, login: 'dono' });
});

test('login redireciona ao GitHub com state', async () => {
  const res = await call('/api/auth/login');
  assert.equal(res.status, 302);
  const loc = new URL(res.headers.get('location'));
  assert.equal(loc.origin + loc.pathname, 'https://github.com/login/oauth/authorize');
  assert.equal(loc.searchParams.get('client_id'), 'abc');
  assert.match(res.headers.get('set-cookie'), /pk_oauth_state=[0-9a-f]{32}.*HttpOnly.*Secure/);
});

test('callback com state errado é recusado', async () => {
  const res = await call('/api/auth/callback?code=x&state=errado', { headers: { Cookie: 'pk_oauth_state=outro' } });
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /erro=estado/);
});

test('integração Steam: busca, detalhes e sincronização (Steam simulada)', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input?.url ?? input);
    if (u.includes('storesearch')) {
      return Response.json({ items: [{ id: 42, name: 'Jogo Teste', tiny_image: 'https://cdn.example/t.jpg' }] });
    }
    if (u.includes('appdetails')) {
      return Response.json({
        42: { success: true, data: {
          name: 'Jogo Teste', developers: ['Dev A'], publishers: ['Pub B'],
          short_description: 'Uma <b>descrição</b> &amp; tanto.', header_image: 'https://cdn.example/h.jpg',
          genres: [{ description: 'Ação' }], release_date: { date: '14 de mar. de 2023' },
        } },
      });
    }
    if (init.method === 'HEAD') return new Response(null, { status: 200 });
    if (u.includes('GetOwnedGames')) return Response.json({ response: { games: [{ appid: 42, playtime_forever: 3720 }] } });
    return new Response('', { status: 404 });
  };
  try {
    const withSteam = { ...env, STEAM_API_KEY: 'k', STEAM_ID: '76561198000000000' };
    const callS = (p, o = {}) => worker.fetch(new Request(ORIGIN + p, { method: o.method || 'GET', headers: { Cookie: cookie, Origin: ORIGIN } }), withSteam, { waitUntil() {} });

    const search = await (await callS('/api/steam/search?q=teste')).json();
    assert.equal(search[0].appid, 42);

    const app = await (await callS('/api/steam/app/42')).json();
    assert.equal(app.name, 'Jogo Teste');
    assert.equal(app.description, 'Uma descrição & tanto.');
    assert.equal(app.release_date, '2023-03-14');
    assert.equal(app.hours_played, 62);
    assert.equal(app.hours_source, 'steam');
    assert.ok(app.cover_image.endsWith('library_600x900.jpg'));

    // salva com horas automáticas e sincroniza depois que o tempo mudou
    const created = await (await call('/api/games', { method: 'POST', auth: true, body: { ...app, status: 'playing' } })).json();
    assert.equal(created.hours_played, 62);
    await withSteam.DB.prepare('UPDATE games SET hours_played = 1 WHERE id = ?').bind(created.id).run();
    const sync = await (await callS('/api/steam/sync-hours', { method: 'POST' })).json();
    assert.deepEqual(sync, { configured: true, checked: 1, updated: 1 });
    assert.equal((await (await call(`/api/games/${created.id}`)).json()).hours_played, 62);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('jogo da lista de desejos: sai de "desejos" e atualiza os dados da Steam sozinho; botão manual também', async () => {
  const realFetch = globalThis.fetch;
  let released = false;
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input?.url ?? input);
    if (u.includes('appdetails')) {
      return Response.json({ 77: { success: true, data: {
        name: 'Futuro Jogo', developers: ['Dev Z'], publishers: ['Pub Z'], short_description: 'Do site.',
        header_image: 'https://cdn.example/h77.jpg', genres: [{ description: 'RPG' }],
        release_date: { date: released ? '5 de out. de 2026' : 'Em breve' },
        screenshots: released ? [{ path_full: 'https://shared.akamai.steamstatic.com/s1.jpg' }] : [],
      } } });
    }
    if (init.method === 'HEAD') return new Response(null, { status: 404 });
    return new Response('', { status: 404 });
  };
  try {
    const wish = await (await call('/api/games', { method: 'POST', auth: true, body: { name: 'Futuro Jogo', steam_app_id: 77, status: 'wishlist' } })).json();
    assert.equal(wish.release_date, null);
    // ainda "Em breve": o botão manual não apaga nem inventa data
    let r = await (await call(`/api/games/${wish.id}/refresh`, { method: 'POST', auth: true })).json();
    assert.equal(r.game.release_date, null);
    assert.equal(r.game.developer, 'Dev Z');
    // lançado: ao mudar o status, os dados vêm sozinhos
    released = true;
    const moved = await (await call(`/api/games/${wish.id}`, { method: 'PUT', auth: true, body: { name: 'Futuro Jogo', steam_app_id: 77, status: 'backlog', comment: 'meu comentário', rating: 8 } })).json();
    assert.equal(moved.release_date, '2026-10-05');
    assert.ok(moved.steam_refreshed.includes('release_date'));
    assert.deepEqual(moved.screenshots, ['https://shared.akamai.steamstatic.com/s1.jpg']);
    assert.equal(moved.comment, 'meu comentário'); // nada seu é tocado
    assert.equal(moved.rating, 8);
    // atualizar de novo sem novidade não muda nada
    r = await (await call(`/api/games/${wish.id}/refresh`, { method: 'POST', auth: true })).json();
    assert.deepEqual(r.changed, []);
    // sem login não pode
    assert.equal((await call(`/api/games/${wish.id}/refresh`, { method: 'POST' })).status, 401);
    // jogo sem App ID
    const manual = await (await call('/api/games', { method: 'POST', auth: true, body: { name: 'Manual', status: 'backlog' } })).json();
    assert.equal((await call(`/api/games/${manual.id}/refresh`, { method: 'POST', auth: true })).status, 400);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('feed RSS: só jogos com comentário, fora da lista de desejos, texto escapado', async () => {
  await call('/api/games', { method: 'POST', auth: true, body: { name: 'Com <opinião>', status: 'completed', rating: 8.5, comment: 'Gostei & muito.' } });
  await call('/api/games', { method: 'POST', auth: true, body: { name: 'Sem opinião', status: 'completed', rating: 7 } });
  await call('/api/games', { method: 'POST', auth: true, body: { name: 'Desejo com texto', status: 'wishlist', comment: 'quero' } });
  const res = await call('/api/feed.xml');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/rss\+xml/);
  const xml = await res.text();
  assert.match(xml, /<title>Com &lt;opinião&gt; · Nota 8,5\/10<\/title>/);
  assert.match(xml, /Finalizado — Gostei &amp; muito\./);
  assert.ok(!xml.includes('Sem opinião'));
  assert.ok(!xml.includes('Desejo com texto'));
});

test('conversão de datas e limpeza de HTML da Steam', () => {
  assert.equal(parseSteamDate('14 de mar. de 2023'), '2023-03-14');
  assert.equal(parseSteamDate('Mar 14, 2023'), '2023-03-14');
  assert.equal(parseSteamDate('1 de dez. de 2019'), '2019-12-01');
  assert.equal(parseSteamDate('Em breve'), null);
  assert.equal(stripHtml('<p>Oi&nbsp;<b>você</b></p>'), 'Oi você');
});

// ---------- configurações, visitas e compartilhamento ----------

test('configurações públicas começam com o padrão', async () => {
  const res = await call('/api/settings', { headers: { Origin: 'https://dono.github.io' } });
  assert.equal(res.status, 200);
  const s = await res.json();
  assert.deepEqual(s.socials, []);
  assert.ok(Object.values(s.features).every((v) => v === true) && s.features.review && s.features.statsTimeline && s.features.wishlist);
  assert.match(s.wishlistUrl, /^https:\/\/store\.steampowered\.com\/wishlist\//);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://dono.github.io');
});

test('salvar configurações exige login e mesma origem', async () => {
  assert.equal((await call('/api/admin/settings', { method: 'PUT', body: { socials: [] } })).status, 401);
  assert.equal((await call('/api/admin/settings', { method: 'PUT', body: { socials: [] }, auth: true, sameOrigin: false })).status, 403);
});

test('redes sociais: várias da mesma rede, e só endereços válidos', async () => {
  const good = {
    socials: [
      { network: 'youtube', url: 'https://youtube.com/@canal1', label: 'Canal principal' },
      { network: 'youtube', url: 'https://youtube.com/@canal2', label: 'Canal de cortes' },
      { network: 'instagram', url: 'https://instagram.com/eu' },
    ],
    features: { commentPreview: false, accentPicker: true, requirements: true },
  };
  let res = await call('/api/admin/settings', { method: 'PUT', body: good, auth: true });
  assert.equal(res.status, 200);
  const pub = await (await call('/api/settings')).json();
  assert.equal(pub.socials.length, 3);
  assert.equal(pub.socials.filter((s) => s.network === 'youtube').length, 2);
  assert.equal(pub.features.commentPreview, false);

  for (const bad of [
    { socials: [{ network: 'youtube', url: 'javascript:alert(1)' }] },
    { socials: [{ network: 'youtube', url: 'youtube.com/semprotocolo' }] },
    { socials: [{ network: 'rede-inventada', url: 'https://x.com/a' }] },
    { socials: [{ network: 'x', url: 'https://x.com/a', label: 'a'.repeat(41) }] },
    { socials: 'texto' },
  ]) {
    res = await call('/api/admin/settings', { method: 'PUT', body: bad, auth: true });
    assert.equal(res.status, 400, JSON.stringify(bad));
  }
  // Uma tentativa recusada não apaga o que já estava salvo.
  assert.equal((await (await call('/api/settings')).json()).socials.length, 3);
});

test('visitas: conta só do site e mostra no painel', async () => {
  const site = { Origin: 'https://dono.github.io' };
  assert.equal((await call('/api/hit?u=1', { method: 'POST', headers: site, sameOrigin: false })).status, 204);
  assert.equal((await call('/api/hit', { method: 'POST', headers: site, sameOrigin: false })).status, 204);
  // De outro site não conta.
  await call('/api/hit?u=1', { method: 'POST', headers: { Origin: 'https://malvado.com' }, sameOrigin: false });

  assert.equal((await call('/api/admin/visits')).status, 401);
  const v = await (await call('/api/admin/visits', { auth: true })).json();
  assert.equal(v.today.views, 2);
  assert.equal(v.today.uniques, 1);
  assert.equal(v.series.length, 30);
  assert.equal(v.total.views, 2);
  assert.equal(v.period.views, 2);
  assert.equal(v.prev.views, 0);
  assert.equal(v.best.views, 2);
  // Intervalos: 7, 90 (e valores absurdos são limitados a 7..180).
  const v90 = await (await call('/api/admin/visits?days=90', { auth: true })).json();
  assert.equal(v90.series.length, 90);
  assert.equal(v90.days, 90);
  assert.equal(v90.last30.views, 2);
  assert.equal((await (await call('/api/admin/visits?days=7', { auth: true })).json()).series.length, 7);
  assert.equal((await (await call('/api/admin/visits?days=99999', { auth: true })).json()).series.length, 180);
});

test('link de compartilhamento mostra o jogo e redireciona para o site', async () => {
  env.SITE_URL = 'https://dono.github.io/biblioteca/';
  const created = await (await call('/api/games', {
    method: 'POST', auth: true,
    body: game({ steam_app_id: 777, name: 'Jogo <b>"X"</b>', comment: 'Muito bom & divertido', header_image: 'https://example.com/h.jpg' }),
  })).json();
  const res = await call(`/api/share/${created.id}`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const html = await res.text();
  assert.match(html, /og:image" content="https:\/\/example\.com\/h\.jpg"/);
  assert.match(html, /Nota 9,5/);
  assert.match(html, new RegExp(`https://dono\\.github\\.io/biblioteca/#/jogo/${created.id}`));
  // Nada do que veio do jogo pode virar HTML.
  assert.ok(!html.includes('<b>"X"</b>'));
  assert.match(html, /&lt;b&gt;/);

  const missing = await call('/api/share/99999');
  assert.equal(missing.status, 302);
  assert.equal(missing.headers.get('location'), 'https://dono.github.io/biblioteca/');
  delete env.SITE_URL;
});

// ---------- Conta Steam vinculada pelo painel ----------
import { parseProfile, verifyOpenId, openIdUrl } from '../src/lib/steam-link.js';

test('parseProfile entende SteamID, links e nomes de perfil', () => {
  assert.deepEqual(parseProfile('76561198000000000'), { id: '76561198000000000' });
  assert.deepEqual(parseProfile('https://steamcommunity.com/profiles/76561198000000000/'), { id: '76561198000000000' });
  assert.deepEqual(parseProfile('https://steamcommunity.com/id/meu_nome/'), { vanity: 'meu_nome' });
  assert.deepEqual(parseProfile('steamcommunity.com/id/abc'), { vanity: 'abc' });
  assert.deepEqual(parseProfile('meu_nome'), { vanity: 'meu_nome' });
  assert.equal(parseProfile('   '), null);
  assert.ok(parseProfile('https://exemplo.com/id/abc').error);
  assert.ok(parseProfile('https://steamcommunity.com/profiles/123').error);
});

test('vincular conta Steam pelo painel: salva, é usada na sincronização e desvincula', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const u = String(input?.url ?? input);
    if (u.includes('ResolveVanityURL')) return Response.json({ response: { success: 1, steamid: '76561198000000001' } });
    if (u.includes('GetPlayerSummaries')) return Response.json({ response: { players: [{ personaname: 'Dono', communityvisibilitystate: 3 }] } });
    if (u.includes('GetOwnedGames')) {
      assert.ok(u.includes('steamid=76561198000000001'), 'usa o ID salvo no painel');
      return Response.json({ response: { games: [] } });
    }
    return new Response('', { status: 404 });
  };
  try {
    const e = { ...env, STEAM_API_KEY: 'k', STEAM_ID: '76561198999999999' };
    const callS = (p, o = {}) => worker.fetch(new Request(ORIGIN + p, { method: o.method || 'GET', body: o.body ? JSON.stringify(o.body) : undefined, headers: { Cookie: cookie, Origin: ORIGIN, 'content-type': 'application/json' } }), e, { waitUntil() {} });

    assert.equal((await callS('/api/admin/steam')).status, 200);
    assert.equal((await (await callS('/api/admin/steam')).json()).source, 'config'); // sem vínculo: usa o arquivo

    const linked = await (await callS('/api/admin/steam', { method: 'PUT', body: { profile: 'https://steamcommunity.com/id/dono' } })).json();
    assert.equal(linked.steamId, '76561198000000001');
    assert.equal(linked.source, 'panel');
    assert.equal(linked.name, 'Dono');
    assert.equal(linked.visible, true);
    assert.equal(linked.hasKey, true);
    assert.equal((await callS('/api/steam/sync-hours', { method: 'POST' })).status, 200);

    const bad = await callS('/api/admin/steam', { method: 'PUT', body: { profile: 'https://exemplo.com/x' } });
    assert.equal(bad.status, 400);
    assert.equal((await (await callS('/api/admin/steam')).json()).steamId, '76561198000000001'); // erro não apaga

    const off = await (await callS('/api/admin/steam', { method: 'PUT', body: { profile: '' } })).json();
    assert.equal(off.source, 'config'); // voltou ao arquivo
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('rotas de Steam exigem login e mesma origem', async () => {
  assert.equal((await call('/api/admin/steam')).status, 401);
  assert.equal((await call('/api/admin/steam', { method: 'PUT', body: { profile: 'x' }, auth: true, sameOrigin: false })).status, 403);
});

test('Entrar com a Steam: confirma com a Steam e recusa respostas falsas', async () => {
  const realFetch = globalThis.fetch;
  let valid = true;
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input?.url ?? input);
    if (u.startsWith('https://steamcommunity.com/openid/login') && init.method === 'POST') {
      assert.ok(String(init.body).includes('openid.mode=check_authentication'));
      return new Response(`ns:http://specs.openid.net/auth/2.0\nis_valid:${valid}\n`);
    }
    return new Response('', { status: 404 });
  };
  try {
    const state = 'abc123';
    const mk = (over = {}) => {
      const u = new URL(`${ORIGIN}/api/admin/steam/callback?state=${state}`);
      const p = {
        'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'id_res',
        'openid.op_endpoint': 'https://steamcommunity.com/openid/login',
        'openid.claimed_id': 'https://steamcommunity.com/openid/id/76561198000000002',
        'openid.return_to': `${ORIGIN}/api/admin/steam/callback?state=${state}`, ...over,
      };
      for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v);
      return u;
    };
    assert.equal(await verifyOpenId(mk(), state), '76561198000000002');
    assert.equal(await verifyOpenId(mk({ 'openid.claimed_id': 'https://evil.com/id/76561198000000002' }), state), null);
    assert.equal(await verifyOpenId(mk({ 'openid.return_to': 'https://evil.com/x' }), state), null);
    assert.equal(await verifyOpenId(mk(), 'outro-estado'), null);
    valid = false;
    assert.equal(await verifyOpenId(mk(), state), null);
    valid = true;

    // rota completa
    const login = await call('/api/admin/steam/login', { auth: true });
    assert.equal(login.status, 302);
    assert.ok(login.headers.get('location').startsWith('https://steamcommunity.com/openid/login?'));
    assert.match(login.headers.get('set-cookie'), /pk_steam_state=/);
    assert.ok(openIdUrl(ORIGIN, state).includes('identifier_select'));

    const u = mk();
    const ok = await call(u.pathname + u.search, { auth: true, headers: { Cookie: `${cookie}; pk_steam_state=${state}` } });
    assert.equal(ok.status, 302);
    assert.match(ok.headers.get('location'), /steam=ok/);
    assert.equal((await (await call('/api/admin/steam', { auth: true })).json()).steamId, '76561198000000002');

    const wrongState = await call(u.pathname + u.search, { auth: true, headers: { Cookie: `${cookie}; pk_steam_state=outro` } });
    assert.match(wrongState.headers.get('location'), /steam=erro/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ---------- Requisitos de sistema ----------
import { parseRequirements } from '../src/lib/steam.js';

const PC = {
  minimum: '<strong>Mínimos:</strong><br><ul class="bb_ul"><li><strong>Sistema operacional:</strong> Windows 10 64-bit<br></li><li><strong>Memória:</strong> 8 GB de RAM<br></li><li><strong>Observações adicionais:</strong> SSD &amp; DirectX 12</li></ul>',
  recommended: '<strong>Recomendados:</strong><br><ul class="bb_ul"><li><strong>Placa de vídeo:</strong> RTX 2060<br></li></ul>',
};

test('requisitos: lê a lista HTML da Steam', () => {
  const r = parseRequirements(PC);
  assert.deepEqual(r.min, [
    { l: 'Sistema operacional', v: 'Windows 10 64-bit' },
    { l: 'Memória', v: '8 GB de RAM' },
    { l: 'Observações adicionais', v: 'SSD & DirectX 12' },
  ]);
  assert.deepEqual(r.rec, [{ l: 'Placa de vídeo', v: 'RTX 2060' }]);
  assert.deepEqual(parseRequirements([]), { min: [], rec: [] });
  assert.deepEqual(parseRequirements(null), { min: [], rec: [] });
});

test('requisitos: salvar, ler, não apagar num PUT sem o campo e validar formato', async () => {
  const reqs = { min: [{ l: 'RAM', v: '8 GB' }], rec: [{ l: 'RAM', v: '16 GB' }] };
  const created = await (await call('/api/games', { method: 'POST', auth: true, body: game({ steam_app_id: 7001, name: 'Req', requirements: reqs }) })).json();
  assert.deepEqual(created.requirements, reqs);
  // PUT sem "requirements" mantém o que existe
  const kept = await (await call(`/api/games/${created.id}`, { method: 'PUT', auth: true, body: game({ steam_app_id: 7001, name: 'Req 2' }) })).json();
  assert.equal(kept.name, 'Req 2');
  assert.deepEqual(kept.requirements, reqs);
  // PUT com null apaga
  const cleared = await (await call(`/api/games/${created.id}`, { method: 'PUT', auth: true, body: game({ steam_app_id: 7001, name: 'Req 2', requirements: null }) })).json();
  assert.equal(cleared.requirements, null);
  const bad = await call(`/api/games/${created.id}`, { method: 'PUT', auth: true, body: game({ steam_app_id: 7001, name: 'x', requirements: 'texto' }) });
  assert.equal(bad.status, 400);
  const pub = await (await call('/api/games')).json();
  assert.ok(pub.every((g) => 'requirements' in g));
});

test('requisitos: coluna é criada sozinha em banco antigo e a busca em lote funciona', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const u = String(input?.url ?? input);
    if (u.includes('appdetails')) {
      const id = new URL(u).searchParams.get('appids');
      return Response.json({ [id]: { success: true, data: { pc_requirements: id === '8002' ? [] : PC, screenshots: id === '8001' ? [{ path_thumbnail: 'https://x/t.jpg', path_full: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/8001/ss_a.1920x1080.jpg?t=123' }, { path_full: 'http://evil.example/x.jpg' }] : [] } } });
    }
    return new Response('', { status: 404 });
  };
  try {
    await env.DB.prepare('INSERT INTO games (name, steam_app_id, status) VALUES (?, ?, ?), (?, ?, ?)').bind('S1', 8001, 'backlog', 'S2', 8002, 'backlog').run();
    const res = await call('/api/steam/sync-requirements', { method: 'POST', auth: true });
    assert.equal(res.status, 200);
    const out = await res.json();
    assert.equal(out.remaining, 0);
    assert.ok(out.found >= 1);
    const list = await (await call('/api/games')).json();
    assert.equal(list.find((g) => g.steam_app_id === 8001).requirements.min.length, 3);
    assert.deepEqual(list.find((g) => g.steam_app_id === 8002).requirements, { min: [], rec: [] }); // sem requisitos: marcado, não tenta de novo
    assert.deepEqual(list.find((g) => g.steam_app_id === 8001).screenshots, ['https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/8001/ss_a.1920x1080.jpg']); // sem ?t= e sem hosts de fora
    assert.deepEqual(list.find((g) => g.steam_app_id === 8002).screenshots, []);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('banco antigo sem a coluna requirements: ela é criada na primeira leitura', async () => {
  const old = makeD1();
  await old.prepare('ALTER TABLE games DROP COLUMN requirements').run();
  await old.prepare("INSERT INTO games (name, status) VALUES ('Velho', 'backlog')").run();
  const { listGames } = await import('../src/lib/games.js');
  const list = await listGames(old);
  assert.equal(list.length, 1);
  assert.equal(list[0].requirements, null);
  assert.equal((await old.prepare('PRAGMA table_info(games)').all()).results.some((c) => c.name === 'requirements'), true);
});

test('lista de desejos e resenha: status novo, resenha só muda quando enviada', async () => {
  let res = await call('/api/games', { method: 'POST', auth: true, body: { name: 'Quero Jogar', status: 'wishlist', review: 'Texto longo da resenha.' } });
  assert.equal(res.status, 201);
  const g = await res.json();
  assert.equal(g.status, 'wishlist');
  assert.equal(g.review, 'Texto longo da resenha.');
  // PUT sem o campo "review" mantém a resenha
  res = await call(`/api/games/${g.id}`, { method: 'PUT', auth: true, body: { name: 'Quero Jogar', status: 'backlog' } });
  assert.equal((await res.json()).review, 'Texto longo da resenha.');
  // PUT com "review" vazio apaga
  res = await call(`/api/games/${g.id}`, { method: 'PUT', auth: true, body: { name: 'Quero Jogar', status: 'backlog', review: '' } });
  assert.equal((await res.json()).review, null);
  res = await call('/api/games', { method: 'POST', auth: true, body: { name: 'X', review: 'a'.repeat(12001) } });
  assert.equal(res.status, 400);
});

test('lista de desejos: link configurável e validado', async () => {
  let res = await call('/api/admin/settings', { method: 'PUT', auth: true, body: { socials: [], wishlistUrl: 'https://store.steampowered.com/wishlist/id/outro/' } });
  assert.equal(res.status, 200);
  assert.equal((await (await call('/api/settings')).json()).wishlistUrl, 'https://store.steampowered.com/wishlist/id/outro/');
  res = await call('/api/admin/settings', { method: 'PUT', auth: true, body: { socials: [], wishlistUrl: 'javascript:alert(1)' } });
  assert.equal(res.status, 400);
  res = await call('/api/admin/settings', { method: 'PUT', auth: true, body: { socials: [], wishlistUrl: '' } });
  assert.equal((await (await call('/api/settings')).json()).wishlistUrl, '');
});

test('backup: exporta, importa sem duplicar e exige login', async () => {
  assert.equal((await call('/api/admin/export')).status, 401);
  const bk = await (await call('/api/admin/export', { auth: true })).json();
  assert.equal(bk.app, 'poseidonkk');
  assert.ok(bk.games.length > 0);
  const before = (await (await call('/api/games')).json()).length;
  // reimportar o mesmo arquivo atualiza, não duplica
  let res = await call('/api/admin/import', { method: 'POST', auth: true, body: bk });
  const r = await res.json();
  assert.equal(r.created, 0);
  assert.equal(r.updated, before);
  assert.equal((await (await call('/api/games')).json()).length, before);
  // jogo novo + jogo inválido
  res = await call('/api/admin/import', { method: 'POST', auth: true, body: { games: [{ name: 'Novo do backup', status: 'playing', rating: 8 }, { name: '', rating: 99 }] } });
  const r2 = await res.json();
  assert.equal(r2.created, 1);
  assert.equal(r2.failed.length, 1);
  assert.equal((await call('/api/admin/import', { method: 'POST', auth: true, body: { games: 'x' } })).status, 400);
});

test('etiquetas e capturas: limpeza, limites e PUT sem o campo não apaga', async () => {
  const body = game({ name: 'Com Etiquetas', tags: ['  Co-op ', 'co-op', 'Relaxar', '', 'x'.repeat(40)], screenshots: ['https://cdn.akamai.steamstatic.com/steam/apps/1/ss_1.1920x1080.jpg?t=1', 'https://evil.example/a.jpg', 'javascript:alert(1)'] });
  const created = await (await call('/api/games', { method: 'POST', auth: true, body })).json();
  assert.deepEqual(created.tags, ['Co-op', 'Relaxar', 'x'.repeat(24)]);
  assert.deepEqual(created.screenshots, ['https://cdn.akamai.steamstatic.com/steam/apps/1/ss_1.1920x1080.jpg']);
  const { tags, screenshots, ...rest } = body;
  const kept = await (await call(`/api/games/${created.id}`, { method: 'PUT', auth: true, body: { ...rest, name: 'Com Etiquetas 2' } })).json();
  assert.equal(kept.tags.length, 3);
  assert.equal(kept.screenshots.length, 1);
  const cleared = await (await call(`/api/games/${created.id}`, { method: 'PUT', auth: true, body: { ...rest, tags: [] } })).json();
  assert.deepEqual(cleared.tags, []);
  assert.equal((await call(`/api/games/${created.id}`, { method: 'PUT', auth: true, body: { ...rest, tags: 'texto' } })).status, 400);
  const many = await (await call('/api/games', { method: 'POST', auth: true, body: game({ name: 'Muitas', steam_app_id: null, tags: Array.from({ length: 30 }, (_, i) => `t${i}`) }) })).json();
  assert.equal(many.tags.length, 12);
});

// ---------- ordem das páginas ----------

test('ordem das páginas: salva só nomes válidos, sem repetir', async () => {
  let res = await call('/api/admin/settings', { method: 'PUT', body: { pageOrder: ['sobre', 'guias', 'sobre'] }, auth: true });
  assert.equal(res.status, 200);
  assert.deepEqual((await (await call('/api/settings')).json()).pageOrder, ['sobre', 'guias']);
  for (const bad of [{ pageOrder: ['home'] }, { pageOrder: ['../x'] }, { pageOrder: 'sobre' }, { pageOrder: [1] }]) {
    res = await call('/api/admin/settings', { method: 'PUT', body: bad, auth: true });
    assert.equal(res.status, 400, JSON.stringify(bad));
  }
});

test('admin/páginas lê o pages.json do site e ignora o que é inválido', async () => {
  const real = globalThis.fetch;
  env.SITE_URL = 'https://dono.github.io/biblioteca/';
  globalThis.fetch = async (u) => (String(u).endsWith('/pages.json')
    ? new Response(JSON.stringify([{ id: 'sobre', label: 'Sobre', href: 'sobre.html' }, { id: 'home', label: 'x', href: 'x' }, { id: 'Ruim!', label: 'x', href: 'x' }]), { status: 200 })
    : real(u));
  try {
    assert.equal((await call('/api/admin/pages')).status, 401);
    const r = await (await call('/api/admin/pages', { auth: true })).json();
    assert.deepEqual(r.pages, [{ id: 'sobre', label: 'Sobre', href: 'sobre.html' }]);
    assert.deepEqual(r.order, ['sobre', 'guias']);
    globalThis.fetch = async () => new Response('nope', { status: 404 });
    const r2 = await (await call('/api/admin/pages', { auth: true })).json();
    assert.deepEqual(r2.pages, []);
    assert.ok(r2.problem);
  } finally { globalThis.fetch = real; delete env.SITE_URL; }
});

test('tempos de recolher: valores entre 0,2 e 30 segundos', async () => {
  let res = await call('/api/admin/settings', { method: 'PUT', body: { collapseDelays: { controls: 0.6, search: 4 } }, auth: true });
  assert.equal(res.status, 200);
  assert.deepEqual((await (await call('/api/settings')).json()).collapseDelays, { controls: 0.6, search: 4, accent: 0.8 });
  for (const bad of [{ controls: 0 }, { search: 99 }, { controls: 'abc' }]) {
    res = await call('/api/admin/settings', { method: 'PUT', body: { collapseDelays: bad }, auth: true });
    assert.equal(res.status, 400, JSON.stringify(bad));
  }
});

test('intensidade do fundo e tempo do seletor: limites e padrões', async () => {
  const def = await (await call('/api/admin/settings', { auth: true })).json();
  assert.equal(def.glowBoost, 3);
  assert.equal(def.collapseDelays.accent, 0.8);
  assert.equal(def.features.glowSlider, true);
  let res = await call('/api/admin/settings', { method: 'PUT', body: { glowBoost: 5.5, collapseDelays: { accent: 1.5 } }, auth: true });
  assert.equal(res.status, 200);
  const pub = await (await call('/api/settings')).json();
  assert.equal(pub.glowBoost, 5.5);
  assert.equal(pub.collapseDelays.accent, 1.5);
  for (const bad of [{ glowBoost: 0.5 }, { glowBoost: 11 }, { glowBoost: 'x' }, { collapseDelays: { accent: 0 } }]) {
    res = await call('/api/admin/settings', { method: 'PUT', body: bad, auth: true });
    assert.equal(res.status, 400, JSON.stringify(bad));
  }
});

test('redes sociais: e-mail vira mailto: e rejeita endereço inválido', async () => {
  let res = await call('/api/admin/settings', { method: 'PUT', body: { socials: [{ network: 'email', url: ' contato@exemplo.com ' }] }, auth: true });
  assert.equal(res.status, 200);
  const pub = await (await call('/api/settings')).json();
  assert.equal(pub.socials[0].url, 'mailto:contato@exemplo.com');
  res = await call('/api/admin/settings', { method: 'PUT', body: { socials: [{ network: 'email', url: 'mailto:outro@exemplo.com' }] }, auth: true });
  assert.equal(res.status, 200);
  for (const bad of ['sem-arroba', 'a@b', 'https://exemplo.com', 'x@y.com, z@w.com', '<a@b.com>']) {
    res = await call('/api/admin/settings', { method: 'PUT', body: { socials: [{ network: 'email', url: bad }] }, auth: true });
    assert.equal(res.status, 400, bad);
  }
});

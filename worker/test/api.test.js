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
    const withSteam = { ...env, STEAM_API_KEY: 'k', STEAM_ID: '7656119800000000' };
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

test('conversão de datas e limpeza de HTML da Steam', () => {
  assert.equal(parseSteamDate('14 de mar. de 2023'), '2023-03-14');
  assert.equal(parseSteamDate('Mar 14, 2023'), '2023-03-14');
  assert.equal(parseSteamDate('1 de dez. de 2019'), '2019-12-01');
  assert.equal(parseSteamDate('Em breve'), null);
  assert.equal(stripHtml('<p>Oi&nbsp;<b>você</b></p>'), 'Oi você');
});

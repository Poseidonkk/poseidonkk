// Login administrativo via GitHub OAuth, restrito a uma lista de usuários.
// A sessão é um JWT (HS256) assinado com SESSION_SECRET e guardado em cookie HttpOnly.

import { HttpError, redirect } from './http.js';

const enc = new TextEncoder();
const dec = new TextDecoder();
const SESSION_COOKIE = 'pk_session';
const STATE_COOKIE = 'pk_oauth_state';
const SESSION_TTL = 7 * 24 * 3600;

const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlDecode = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const hmacKey = (secret) =>
  crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

export async function signSession(login, env, ttl = SESSION_TTL) {
  const header = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = b64url(enc.encode(JSON.stringify({ sub: login, exp: Math.floor(Date.now() / 1000) + ttl })));
  const data = `${header}.${payload}`;
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env.SESSION_SECRET), enc.encode(data));
  return `${data}.${b64url(sig)}`;
}

export async function verifySession(token, env) {
  try {
    const [h, p, s] = String(token).split('.');
    if (!h || !p || !s) return null;
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(env.SESSION_SECRET), b64urlDecode(s), enc.encode(`${h}.${p}`));
    if (!ok) return null;
    const payload = JSON.parse(dec.decode(b64urlDecode(p)));
    if (!payload.exp || payload.exp < Date.now() / 1000) return null;
    return payload;
  } catch {
    return null;
  }
}

export function adminLogins(env) {
  return (env.ADMIN_GITHUB_LOGIN || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function parseCookies(request) {
  const out = {};
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

export const cookie = (name, value, maxAge) =>
  `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export async function getSession(request, env) {
  if (!env.SESSION_SECRET) return null;
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token) return null;
  const payload = await verifySession(token, env);
  if (!payload || !adminLogins(env).includes(String(payload.sub).toLowerCase())) return null;
  return { login: payload.sub };
}

export async function requireAdmin(request, env) {
  const session = await getSession(request, env);
  if (!session) throw new HttpError(401, 'Não autenticado.');
  return session;
}

export function startLogin(request, env) {
  if (!env.GITHUB_CLIENT_ID || !env.SESSION_SECRET) {
    throw new HttpError(500, 'Login não configurado: faltam GITHUB_CLIENT_ID ou SESSION_SECRET.');
  }
  const url = new URL(request.url);
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const state = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const params = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: `${url.origin}/api/auth/callback`,
    state,
    allow_signup: 'false',
  });
  return redirect(`https://github.com/login/oauth/authorize?${params}`, [cookie(STATE_COOKIE, state, 600)]);
}

export async function finishLogin(request, env) {
  const url = new URL(request.url);
  const clearState = cookie(STATE_COOKIE, '', 0);
  const fail = (code) => redirect(`/admin/?erro=${code}`, [clearState]);

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expected = parseCookies(request)[STATE_COOKIE];
  if (!code || !state || !expected || state !== expected) return fail('estado');

  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'poseidonkk' },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${url.origin}/api/auth/callback`,
    }),
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenData.access_token) return fail('token');

  const userRes = await fetch('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${tokenData.access_token}`, 'User-Agent': 'poseidonkk', Accept: 'application/vnd.github+json' },
  });
  const user = await userRes.json().catch(() => ({}));
  if (!user.login) return fail('usuario');
  if (!adminLogins(env).includes(String(user.login).toLowerCase())) return fail('nao-autorizado');

  const token = await signSession(user.login, env);
  return redirect('/admin/', [cookie(SESSION_COOKIE, token, SESSION_TTL), clearState]);
}

export function logoutCookie() {
  return cookie(SESSION_COOKIE, '', 0);
}

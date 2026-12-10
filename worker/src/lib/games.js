// Validação e acesso ao banco para os jogos.

const STATUSES = ['completed', 'playing', 'occasional', 'abandoned', 'backlog', 'wishlist'];
const SEP = '\u001f';

const FIELDS = [
  'steam_app_id', 'name', 'developer', 'publisher', 'description',
  'cover_image', 'header_image', 'steam_url', 'release_date',
  'rating', 'comment', 'status', 'is_favorite', 'is_featured', 'completed_100',
  'hours_played', 'hours_source', 'started_at', 'finished_at', 'requirements', 'review', 'screenshots', 'tags',
];
// Campos "opcionais": só são gravados quando vêm no corpo (um PUT antigo não apaga o que já existe).
const OPTIONAL = new Set(['requirements', 'review', 'screenshots', 'tags']);

// Coluna criada sozinha na primeira vez (bancos antigos não têm): evita rodar migração à mão.
const columnsReady = new WeakMap();
export function ensureGameColumns(db) {
  if (!columnsReady.has(db)) {
    columnsReady.set(db, (async () => {
      const { results } = await db.prepare('PRAGMA table_info(games)').all();
      if (!results.some((c) => c.name === 'requirements')) await db.prepare('ALTER TABLE games ADD COLUMN requirements TEXT').run();
      if (!results.some((c) => c.name === 'review')) await db.prepare('ALTER TABLE games ADD COLUMN review TEXT').run();
      if (!results.some((c) => c.name === 'screenshots')) await db.prepare('ALTER TABLE games ADD COLUMN screenshots TEXT').run();
      if (!results.some((c) => c.name === 'tags')) await db.prepare('ALTER TABLE games ADD COLUMN tags TEXT').run();
    })().catch((e) => { columnsReady.delete(db); throw e; }));
  }
  return columnsReady.get(db);
}

// Requisitos: { min: [{l, v}], rec: [{l, v}] }. Guardado como texto JSON.
function cleanRequirements(v) {
  if (v == null) return { ok: true, value: null };
  if (typeof v !== 'object' || Array.isArray(v)) return { ok: false };
  const side = (arr) => {
    if (arr == null) return [];
    if (!Array.isArray(arr)) return null;
    const out = [];
    for (const it of arr.slice(0, 12)) {
      const l = String(it?.l ?? '').trim().slice(0, 60);
      const val = String(it?.v ?? '').trim().slice(0, 300);
      if (val) out.push({ l, v: val });
    }
    return out;
  };
  const min = side(v.min);
  const rec = side(v.rec);
  if (!min || !rec) return { ok: false };
  return { ok: true, value: JSON.stringify({ min, rec }) };
}

// Capturas de tela: só endereços https da Steam, sem parâmetros, no máximo 10. Guardado como texto JSON.
const SHOT_HOST = /^https:\/\/[a-z0-9.-]+\.(steamstatic\.com|akamaihd\.net)\//i;
export function cleanShotUrls(arr) {
  const out = [];
  for (const raw of Array.isArray(arr) ? arr : []) {
    const u = String(typeof raw === 'string' ? raw : raw?.path_full ?? '').split('?')[0].trim();
    if (u.length <= 400 && SHOT_HOST.test(u) && !out.includes(u)) out.push(u);
    if (out.length >= 10) break;
  }
  return out;
}

// Etiquetas pessoais ("co-op", "para relaxar"): até 12, com até 24 letras, sem repetir.
export function cleanTags(arr) {
  const out = [];
  for (const raw of Array.isArray(arr) ? arr : []) {
    const t = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length >= 12) break;
  }
  return out;
}

function isoDate(v) {
  if (v == null || v === '') return { ok: true, value: null };
  const s = String(v).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return { ok: false };
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return { ok: false };
  return { ok: true, value: s };
}

function httpsUrl(v) {
  if (v == null || v === '') return { ok: true, value: null };
  const s = String(v).trim();
  if (s.length > 600) return { ok: false };
  try {
    const u = new URL(s);
    return u.protocol === 'https:' ? { ok: true, value: u.toString() } : { ok: false };
  } catch {
    return { ok: false };
  }
}

const flag = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

// Retorna { errors: string[], value: objeto normalizado }.
export function validateGame(b) {
  const errors = [];
  const out = {};

  const text = (key, label, max, required = false) => {
    const v = b[key] == null ? '' : String(b[key]).trim();
    if (!v) {
      if (required) errors.push(`${label} é obrigatório.`);
      out[key] = null;
    } else if (v.length > max) {
      errors.push(`${label} passa de ${max} caracteres.`);
    } else {
      out[key] = v;
    }
  };
  text('name', 'Nome', 200, true);
  text('developer', 'Desenvolvedora', 200);
  text('publisher', 'Publicadora', 200);
  text('description', 'Descrição', 4000);
  text('comment', 'Comentário', 4000);
  // Resenha longa: só mexe se vier no corpo (assim um PUT antigo não apaga a que já existe).
  if ('review' in b) text('review', 'Resenha', 12000);

  for (const [key, label] of [['cover_image', 'Capa'], ['header_image', 'Imagem horizontal'], ['steam_url', 'Link da Steam']]) {
    const r = httpsUrl(b[key]);
    if (r.ok) out[key] = r.value;
    else errors.push(`${label}: use um link https válido.`);
  }

  for (const [key, label] of [['release_date', 'Lançamento'], ['started_at', 'Data de início'], ['finished_at', 'Data de conclusão']]) {
    const r = isoDate(b[key]);
    if (r.ok) out[key] = r.value;
    else errors.push(`${label}: use o formato AAAA-MM-DD.`);
  }
  if (out.started_at && out.finished_at && out.finished_at < out.started_at) {
    errors.push('A conclusão não pode ser anterior ao início.');
  }

  if (b.steam_app_id == null || b.steam_app_id === '') out.steam_app_id = null;
  else {
    const n = Number(b.steam_app_id);
    if (Number.isInteger(n) && n > 0) out.steam_app_id = n;
    else errors.push('Steam App ID inválido.');
  }

  if (b.rating == null || b.rating === '') out.rating = null;
  else {
    const n = Number(b.rating);
    if (Number.isFinite(n) && n >= 0 && n <= 10) out.rating = Math.round(n * 10) / 10;
    else errors.push('A nota deve estar entre 0 e 10.');
  }

  if (b.hours_played == null || b.hours_played === '') out.hours_played = null;
  else {
    const n = Number(b.hours_played);
    if (Number.isFinite(n) && n >= 0 && n <= 100000) out.hours_played = Math.round(n * 10) / 10;
    else errors.push('Horas jogadas inválidas.');
  }
  out.hours_source = b.hours_source === 'steam' ? 'steam' : 'manual';

  out.status = b.status == null || b.status === '' ? 'backlog' : String(b.status);
  if (!STATUSES.includes(out.status)) errors.push('Status inválido.');

  out.is_favorite = flag(b.is_favorite);
  out.is_featured = flag(b.is_featured);
  out.completed_100 = flag(b.completed_100);

  const genres = [];
  if (b.genres != null) {
    if (!Array.isArray(b.genres)) errors.push('Gêneros inválidos.');
    else {
      for (const g of b.genres) {
        const name = String(g).trim();
        if (!name) continue;
        if (name.length > 40) errors.push('Nome de gênero muito longo.');
        else if (!genres.includes(name)) genres.push(name);
      }
      if (genres.length > 12) errors.push('No máximo 12 gêneros.');
    }
  }
  out.genres = genres;

  // Só mexe nos requisitos se vierem no corpo (assim um PUT antigo não apaga o que já existe).
  if ('requirements' in b) {
    const r = cleanRequirements(b.requirements);
    if (r.ok) out.requirements = r.value;
    else errors.push('Requisitos em formato inválido.');
  }

  if ('screenshots' in b) {
    if (b.screenshots != null && !Array.isArray(b.screenshots)) errors.push('Capturas em formato inválido.');
    else out.screenshots = JSON.stringify(cleanShotUrls(b.screenshots));
  }
  if ('tags' in b) {
    if (b.tags != null && !Array.isArray(b.tags)) errors.push('Etiquetas em formato inválido.');
    else { const t = cleanTags(b.tags); out.tags = t.length ? JSON.stringify(t) : null; }
  }

  return { errors, value: out };
}

function toGame(row) {
  const { genres_raw, requirements, screenshots, tags, ...g } = row;
  const parse = (t) => { try { const v = t ? JSON.parse(t) : []; return Array.isArray(v) ? v : []; } catch { return []; } };
  let reqs = null;
  try { reqs = requirements ? JSON.parse(requirements) : null; } catch { /* texto corrompido */ }
  return {
    ...g,
    requirements: reqs,
    screenshots: parse(screenshots),
    tags: parse(tags),
    is_favorite: !!g.is_favorite,
    is_featured: !!g.is_featured,
    completed_100: !!g.completed_100,
    genres: genres_raw ? genres_raw.split(SEP) : [],
  };
}

const SELECT = `
  SELECT g.*, GROUP_CONCAT(ge.name, char(31)) AS genres_raw
  FROM games g
  LEFT JOIN game_genres gg ON gg.game_id = g.id
  LEFT JOIN genres ge ON ge.id = gg.genre_id`;

export async function listGames(db) {
  await ensureGameColumns(db);
  const { results } = await db.prepare(`${SELECT} GROUP BY g.id ORDER BY g.created_at DESC, g.id DESC`).all();
  return results.map(toGame);
}

export async function getGame(db, id) {
  await ensureGameColumns(db);
  const row = await db.prepare(`${SELECT} WHERE g.id = ? GROUP BY g.id`).bind(id).first();
  return row && row.id != null ? toGame(row) : null;
}

function genreStatements(db, id, genres) {
  const stmts = [db.prepare('DELETE FROM game_genres WHERE game_id = ?').bind(id)];
  for (const name of genres) {
    stmts.push(db.prepare('INSERT OR IGNORE INTO genres (name) VALUES (?)').bind(name));
    stmts.push(db.prepare('INSERT OR IGNORE INTO game_genres (game_id, genre_id) SELECT ?, id FROM genres WHERE name = ?').bind(id, name));
  }
  stmts.push(db.prepare('DELETE FROM genres WHERE id NOT IN (SELECT genre_id FROM game_genres)'));
  return stmts;
}

export async function createGame(db, v) {
  await ensureGameColumns(db);
  const insert = db
    .prepare(`INSERT INTO games (${FIELDS.join(', ')}) VALUES (${FIELDS.map(() => '?').join(', ')}) RETURNING id`)
    .bind(...FIELDS.map((f) => v[f] ?? null));
  const batch = v.is_featured ? [db.prepare('UPDATE games SET is_featured = 0 WHERE is_featured = 1'), insert] : [insert];
  const res = await db.batch(batch);
  const id = res[res.length - 1].results[0].id;
  await db.batch(genreStatements(db, id, v.genres));
  return id;
}

export async function updateGame(db, id, v) {
  await ensureGameColumns(db);
  const fields = FIELDS.filter((f) => !(OPTIONAL.has(f) && v[f] === undefined));
  const update = db
    .prepare(`UPDATE games SET ${fields.map((f) => `${f} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
    .bind(...fields.map((f) => v[f] ?? null), id);
  const batch = v.is_featured
    ? [db.prepare('UPDATE games SET is_featured = 0 WHERE is_featured = 1 AND id != ?').bind(id), update]
    : [update];
  const res = await db.batch(batch);
  if (!res[res.length - 1].meta.changes) return false;
  await db.batch(genreStatements(db, id, v.genres));
  return true;
}

export async function deleteGame(db, id) {
  const res = await db.batch([
    db.prepare('DELETE FROM games WHERE id = ?').bind(id),
    db.prepare('DELETE FROM genres WHERE id NOT IN (SELECT genre_id FROM game_genres)'),
  ]);
  return res[0].meta.changes > 0;
}

// Atualiza só o que vem da Steam (lançamento, equipe, imagens, gêneros, requisitos, capturas),
// sem tocar em nota, comentário, status, horas ou marcas. Devolve os campos que mudaram.
const isSteamImg = (u) => !u || /steamstatic\.com|steampowered\.com/.test(u);
export async function applySteamData(db, game, app) {
  await ensureGameColumns(db);
  const next = {};
  const set = (k, v) => { if (v != null && v !== '' && v !== game[k]) next[k] = v; };
  set('release_date', app.release_date); // jogo ainda sem data na Steam ("Em breve") mantém o que já tinha
  set('developer', app.developer);
  set('publisher', app.publisher);
  if (!game.description) set('description', app.description);
  if (isSteamImg(game.cover_image)) set('cover_image', app.cover_image);
  if (isSteamImg(game.header_image)) set('header_image', app.header_image);
  const shots = cleanShotUrls(app.screenshots);
  if (shots.length && JSON.stringify(shots) !== JSON.stringify(game.screenshots)) next.screenshots = JSON.stringify(shots);
  const reqs = app.requirements;
  if (reqs && (reqs.min?.length || reqs.rec?.length) && JSON.stringify(reqs) !== JSON.stringify(game.requirements)) next.requirements = JSON.stringify(reqs);
  const genresChanged = app.genres?.length && JSON.stringify(app.genres.slice(0, 12)) !== JSON.stringify(game.genres);
  const cols = Object.keys(next);
  const stmts = [];
  if (cols.length) stmts.push(db.prepare(`UPDATE games SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`).bind(...cols.map((c) => next[c]), game.id));
  if (genresChanged) stmts.push(...genreStatements(db, game.id, app.genres.slice(0, 12)));
  if (stmts.length) await db.batch(stmts);
  return [...cols, ...(genresChanged ? ['genres'] : [])];
}

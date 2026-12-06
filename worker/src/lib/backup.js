// Backup do catálogo: exporta tudo em JSON e importa de volta (sem apagar nada que já exista).
import { validateGame, listGames, createGame, updateGame } from './games.js';
import { getSettings, saveSettings, validateSettings } from './site.js';

const MAX_GAMES = 3000;

export async function exportBackup(db) {
  return { app: 'poseidonkk', version: 1, exported_at: new Date().toISOString(), games: await listGames(db), settings: await getSettings(db) };
}

// Jogos que já existem (mesmo Steam App ID, ou mesmo nome) são atualizados; os outros são criados.
export async function importBackup(db, body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.games)) return { error: 'Arquivo de backup inválido.' };
  if (body.games.length > MAX_GAMES) return { error: `O backup tem jogos demais (máximo ${MAX_GAMES}).` };

  const existing = await listGames(db);
  const byApp = new Map(existing.filter((g) => g.steam_app_id).map((g) => [g.steam_app_id, g.id]));
  const byName = new Map(existing.map((g) => [g.name.trim().toLowerCase(), g.id]));
  const result = { created: 0, updated: 0, failed: [], settings: false };

  for (const raw of body.games) {
    const { errors, value } = validateGame(raw && typeof raw === 'object' ? raw : {});
    const label = String(raw?.name ?? '?').slice(0, 80);
    if (errors.length) { result.failed.push({ name: label, error: errors[0] }); continue; }
    const id = (value.steam_app_id && byApp.get(value.steam_app_id)) || byName.get(value.name.trim().toLowerCase());
    try {
      if (id) { await updateGame(db, id, value); result.updated++; }
      else {
        const newId = await createGame(db, value);
        if (value.steam_app_id) byApp.set(value.steam_app_id, newId);
        byName.set(value.name.trim().toLowerCase(), newId);
        result.created++;
      }
    } catch (e) {
      result.failed.push({ name: label, error: /CHECK/i.test(String(e.message)) ? 'Status não aceito pelo banco (rode a migração 002).' : 'Não foi possível salvar.' });
    }
  }

  if (body.restore_settings && body.settings && typeof body.settings === 'object') {
    const { errors, value } = validateSettings(body.settings);
    if (!errors.length) { await saveSettings(db, value); result.settings = true; }
  }
  return result;
}

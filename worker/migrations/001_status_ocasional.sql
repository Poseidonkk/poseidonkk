-- Migração 001: adiciona o status "ocasional" (jogos que você joga de vez em quando).
-- O banco antigo só aceita 4 status (restrição CHECK), e o SQLite não permite alterar essa
-- restrição; por isso a tabela "games" é recriada com os mesmos dados.
-- Se o Worker novo já tiver criado a coluna "requirements" (requisitos de sistema), rode esta migração
-- ANTES de publicar o Worker, ou depois apenas rode "Buscar requisitos" de novo no painel.
-- Rode UMA vez, na pasta worker:
--   npx wrangler d1 execute poseidonkk --remote --file=migrations/001_status_ocasional.sql
-- Antes, por segurança, faça um backup:
--   npx wrangler d1 export poseidonkk --remote --output=backup-antes-da-migracao.sql

PRAGMA defer_foreign_keys = on;

-- Guarda a ligação jogo-gênero, porque apagar a tabela antiga apaga estas linhas em cascata.
CREATE TABLE game_genres_bak AS SELECT game_id, genre_id FROM game_genres;

CREATE TABLE games_new (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  steam_app_id  INTEGER UNIQUE,
  name          TEXT    NOT NULL,
  developer     TEXT,
  publisher     TEXT,
  description   TEXT,
  cover_image   TEXT,
  header_image  TEXT,
  steam_url     TEXT,
  release_date  TEXT,
  rating        REAL CHECK (rating IS NULL OR (rating >= 0 AND rating <= 10)),
  comment       TEXT,
  status        TEXT    NOT NULL DEFAULT 'backlog'
                CHECK (status IN ('completed','playing','occasional','abandoned','backlog')),
  is_favorite   INTEGER NOT NULL DEFAULT 0,
  is_featured   INTEGER NOT NULL DEFAULT 0,
  completed_100 INTEGER NOT NULL DEFAULT 0,
  hours_played  REAL,
  hours_source  TEXT    NOT NULL DEFAULT 'manual' CHECK (hours_source IN ('manual','steam')),
  started_at    TEXT,
  finished_at   TEXT,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO games_new (id, steam_app_id, name, developer, publisher, description, cover_image, header_image, steam_url,
  release_date, rating, comment, status, is_favorite, is_featured, completed_100, hours_played, hours_source,
  started_at, finished_at, created_at, updated_at)
SELECT id, steam_app_id, name, developer, publisher, description, cover_image, header_image, steam_url,
  release_date, rating, comment, status, is_favorite, is_featured, completed_100, hours_played, hours_source,
  started_at, finished_at, created_at, updated_at
FROM games;

DROP TABLE games;
ALTER TABLE games_new RENAME TO games;

CREATE UNIQUE INDEX IF NOT EXISTS one_featured_game ON games (is_featured) WHERE is_featured = 1;
CREATE INDEX IF NOT EXISTS games_status_idx ON games (status);

INSERT OR IGNORE INTO game_genres (game_id, genre_id) SELECT game_id, genre_id FROM game_genres_bak;
DROP TABLE game_genres_bak;

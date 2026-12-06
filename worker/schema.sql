-- Esquema do banco D1 do Poseidonkk.
-- Pode ser executado mais de uma vez sem apagar dados (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS games (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  steam_app_id  INTEGER UNIQUE,
  name          TEXT    NOT NULL,
  developer     TEXT,
  publisher     TEXT,
  description   TEXT,
  cover_image   TEXT,                 -- capa vertical (cards)
  header_image  TEXT,                 -- imagem horizontal (hero e modal)
  steam_url     TEXT,
  release_date  TEXT,                 -- AAAA-MM-DD
  rating        REAL CHECK (rating IS NULL OR (rating >= 0 AND rating <= 10)),
  comment       TEXT,
  status        TEXT    NOT NULL DEFAULT 'backlog'
                CHECK (status IN ('completed','playing','occasional','abandoned','backlog','wishlist')),
  is_favorite   INTEGER NOT NULL DEFAULT 0,
  is_featured   INTEGER NOT NULL DEFAULT 0,   -- destaque principal (no máximo um)
  completed_100 INTEGER NOT NULL DEFAULT 0,
  hours_played  REAL,
  hours_source  TEXT    NOT NULL DEFAULT 'manual' CHECK (hours_source IN ('manual','steam')),
  started_at    TEXT,                 -- AAAA-MM-DD (opcional)
  finished_at   TEXT,                 -- AAAA-MM-DD (opcional)
  requirements  TEXT,                 -- requisitos de sistema em JSON {min:[{l,v}], rec:[{l,v}]}
  review        TEXT,                 -- resenha longa (além do comentário curto)
  screenshots   TEXT,                 -- capturas de tela da Steam, lista JSON de endereços
  tags          TEXT,                 -- etiquetas pessoais, lista JSON
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Garante que só um jogo possa ser o destaque principal.
CREATE UNIQUE INDEX IF NOT EXISTS one_featured_game ON games (is_featured) WHERE is_featured = 1;
CREATE INDEX IF NOT EXISTS games_status_idx ON games (status);

CREATE TABLE IF NOT EXISTS genres (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS game_genres (
  game_id  INTEGER NOT NULL REFERENCES games(id)  ON DELETE CASCADE,
  genre_id INTEGER NOT NULL REFERENCES genres(id) ON DELETE CASCADE,
  PRIMARY KEY (game_id, genre_id)
);

-- Configurações do site (redes sociais e recursos) e contador de visitas.
-- O Worker também cria estas tabelas sozinho na primeira vez que as usa.
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS visits (
  day     TEXT PRIMARY KEY,           -- AAAA-MM-DD (horário de Brasília)
  views   INTEGER NOT NULL DEFAULT 0,
  uniques INTEGER NOT NULL DEFAULT 0
);

// A migração 001 precisa manter todos os jogos e gêneros e passar a aceitar o status "ocasional".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const OLD_SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8')
  .replace("'completed','playing','occasional','abandoned','backlog'", "'completed','playing','abandoned','backlog'");

test('migração 001: preserva dados e libera o status ocasional', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(OLD_SCHEMA);
  db.exec("INSERT INTO games (id, name, status, rating, is_featured, steam_app_id) VALUES (1,'A','playing',9.5,1,111),(2,'B','completed',8,0,222),(7,'C','backlog',NULL,0,NULL)");
  db.exec("INSERT INTO genres (id, name) VALUES (1,'RPG'),(2,'Ação')");
  db.exec('INSERT INTO game_genres VALUES (1,1),(1,2),(2,2),(7,1)');
  assert.throws(() => db.exec("UPDATE games SET status='occasional' WHERE id=1"), /CHECK/);

  db.exec(readFileSync(new URL('../migrations/001_status_ocasional.sql', import.meta.url), 'utf8'));

  assert.equal(db.prepare('SELECT COUNT(*) c FROM games').get().c, 3);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM game_genres').get().c, 4);
  assert.deepEqual({ ...db.prepare('SELECT name, rating, is_featured, steam_app_id, status FROM games WHERE id=1').get() }, { name: 'A', rating: 9.5, is_featured: 1, steam_app_id: 111, status: 'playing' });
  assert.equal(db.prepare('SELECT COUNT(*) c FROM game_genres WHERE game_id=1').get().c, 2);
  db.exec("UPDATE games SET status='occasional' WHERE id=2");
  assert.equal(db.prepare('SELECT status FROM games WHERE id=2').get().status, 'occasional');
  // ids continuam e restrições continuam valendo
  db.exec("INSERT INTO games (name) VALUES ('D')");
  assert.ok(db.prepare("SELECT id FROM games WHERE name='D'").get().id > 7);
  assert.throws(() => db.exec('UPDATE games SET is_featured=1 WHERE id=2'), /UNIQUE/);
  assert.throws(() => db.exec("UPDATE games SET status='x' WHERE id=2"), /CHECK/);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
});

test('migração 002: preserva dados (inclusive requisitos e resenha) e libera o status wishlist', () => {
  const OLD2 = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(",'backlog','wishlist')", ",'backlog')");
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(OLD2);
  db.exec("INSERT INTO games (id, name, status, rating, requirements, review) VALUES (1,'A','playing',9,'{\"min\":[],\"rec\":[]}','resenha'),(2,'B','backlog',NULL,NULL,NULL)");
  db.exec("INSERT INTO genres (id, name) VALUES (1,'RPG')");
  db.exec('INSERT INTO game_genres VALUES (1,1),(2,1)');
  assert.throws(() => db.exec("UPDATE games SET status='wishlist' WHERE id=2"), /CHECK/);
  db.exec(readFileSync(new URL('../migrations/002_status_wishlist.sql', import.meta.url), 'utf8'));
  assert.equal(db.prepare('SELECT COUNT(*) c FROM games').get().c, 2);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM game_genres').get().c, 2);
  assert.deepEqual({ ...db.prepare('SELECT requirements, review FROM games WHERE id=1').get() }, { requirements: '{"min":[],"rec":[]}', review: 'resenha' });
  db.exec("UPDATE games SET status='wishlist' WHERE id=2");
  assert.throws(() => db.exec("UPDATE games SET status='x' WHERE id=2"), /CHECK/);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
});

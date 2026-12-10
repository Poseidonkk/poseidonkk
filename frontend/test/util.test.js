import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lastUpdated } from '../src/util.js';

test('lastUpdated: maior updated_at (ou created_at), em UTC', () => {
  const d = lastUpdated([
    { updated_at: '2026-12-01 10:00:00', created_at: '2026-01-01 00:00:00' },
    { updated_at: '2026-12-09 23:30:00' },
    { created_at: '2026-11-30 12:00:00' },
  ]);
  assert.equal(d.toISOString(), '2026-12-09T23:30:00.000Z');
});
test('lastUpdated: sem datas válidas devolve null', () => {
  assert.equal(lastUpdated([]), null);
  assert.equal(lastUpdated([{ name: 'x' }, { updated_at: 'lixo' }]), null);
});

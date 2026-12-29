// Archivos de datos y combinación de cambios hechos en dos lugares.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readData, writeJSONAtomic, backup, backupsOf } = require('../storage');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gl-'));

test('un archivo dañado se aparta y se recupera la última copia buena', () => {
  const d = tmp();
  const f = path.join(d, 'data.json');
  fs.writeFileSync(path.join(d, 'data-2026-01-01-10-00.json'), '{"v":1}');
  fs.writeFileSync(path.join(d, 'data-2026-01-02-10-00.json'), '{roto');
  fs.writeFileSync(f, '{"v":2');
  assert.deepEqual(readData(f, { backupDir: d, prefix: 'data' }), { v: 1 });
  assert.equal(fs.readFileSync(fs.readdirSync(d).map((x) => path.join(d, x)).find((x) => x.includes('danado')), 'utf8'), '{"v":2');
  assert.equal(readData(path.join(d, 'no-existe.json')), null);
});
test('las copias no se repiten y se conservan las últimas', () => {
  const d = tmp();
  const f = path.join(d, 'x.json');
  for (let i = 1; i <= 4; i++) fs.writeFileSync(path.join(d, `data-2026-01-0${i}-10-00.json`), String(i));
  writeJSONAtomic(f, { a: 1 });
  assert.equal(backup(f, d, 'data', 3), true);
  assert.equal(backup(f, d, 'data', 3), false);
  assert.equal(backupsOf(d, 'data').length, 3);
});

test('mergeDb combina cambios de dos dispositivos', async () => {
  const { mergeDb, snapshot } = await import('../public/js/merge.js');
  const mk = (videos) => ({ rev: 1, areas: [], courses: [], videos });
  const start = mk([{ id: 'a', title: 'A', notes: '' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }, { id: 'd', title: 'D' }]);
  const base = snapshot(start);
  const mine = mk([{ id: 'a', title: 'A', notes: 'mía' }, { id: 'b', title: 'B' }, { id: 'd', title: 'D editado' }, { id: 'n1', title: 'nuevo mío' }]);
  const theirs = { ...mk([{ id: 'a', title: 'A del celular', notes: '' }, { id: 'c', title: 'C' }, { id: 'n2', title: 'nuevo suyo' }]), rev: 7 };
  const r = mergeDb(base, mine, theirs);
  assert.equal(r.rev, 7);
  assert.deepEqual(r.videos, [
    { id: 'a', title: 'A del celular', notes: 'mía' }, // cada uno cambió un campo distinto
    { id: 'n2', title: 'nuevo suyo' },
    { id: 'd', title: 'D editado' }, // lo borraron allá, pero yo lo edité
    { id: 'n1', title: 'nuevo mío' },
  ]); // b: borrado allá; c: borrado por mí
});

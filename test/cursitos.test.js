// Cursitos: agrupar, unir repetidos, resumir y cambios a mano, con una IA simulada.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ai = require('../ai');
const createCursitos = require('../cursitos');

const item = (id, o = {}) => ({ id, source: 'instagram', kind: 'reel', title: 'video ' + id, status: 'ok', ...o });
function setup(items, answers) {
  const d = { items };
  const asked = [];
  ai.chat = async (_, o) => (asked.push(o.messages[0].content), { text: JSON.stringify(answers.shift()) });
  let n = 0;
  const c = createCursitos({ config: () => ({}), load: () => d, save: () => {}, uid: () => 'c' + ++n });
  const call = (what, body = {}) => c.handle(null, null, 'POST /api/saved/cursitos/' + what, 'main', { send: (_, s, b) => b, readJSONBody: async () => body });
  return { d, asked, call };
}

test('agrupa solo los cortos con texto y reutiliza el cursito aunque cambien tildes o mayúsculas', async () => {
  const { d, asked, call } = setup(
    [item('a'), item('b'), item('c'), item('yt', { source: 'youtube', kind: 'video' }), item('perfil', { kind: 'profile' }), item('mudo', { title: '' })],
    [{ items: [{ n: 1, cursito: 'Rutinas de gimnasio' }, { n: 2, cursito: 'rutinas de GIMNÁSIO' }, { n: 9, cursito: 'No existe' }] }]
  );
  const r = await call('assign', { ids: d.items.map((x) => x.id) });
  assert.equal(r.cursitos.length, 1);
  assert.deepEqual(r.assigned, { a: 'c1', b: 'c1', c: '' }); // "c" no vino en la respuesta: queda leído
  assert.equal((asked[0].match(/^- n /gm) || []).length, 3);
});

test('une repetidos, pone áreas y respeta los renombrados y descartados', async () => {
  const { d, call } = setup(['a', 'b', 'c', 'e'].map((id, i) => item(id, { cursito: 'k' + (i + 1) })), [
    { unir: [{ en: 1, desde: [1, 2, 3, 4, 99] }], areas: [{ nombre: 'Ejercicio', cursitos: [1, 3] }] },
  ]);
  d.cursitos = [{ id: 'k1', name: 'Gym' }, { id: 'k2', name: 'Gimnasio' }, { id: 'k3', name: 'Mío', own: true }, { id: 'k4', name: 'Otro', dismissed: true }];
  await call('organize');
  assert.deepEqual(d.items.map((x) => x.cursito), ['k1', 'k1', 'k3', 'k4']);
  assert.deepEqual(d.cursitos.map((c) => [c.id, c.area]), [['k1', 'Ejercicio'], ['k3', 'Ejercicio'], ['k4', 'Otros']]);
});

test('el resumen guarda el orden sin números inventados', async () => {
  const { d, call } = setup([item('a', { cursito: 'k1' }), item('b', { cursito: 'k1' })], [{ cursitos: [{ n: 1, resumen: ' Dos rutinas. ', orden: [2, 1, 2, 7] }, { n: 5, resumen: 'x', orden: [] }] }]);
  d.cursitos = [{ id: 'k1', name: 'Gym' }];
  await call('describe', { ids: ['k1'] });
  assert.equal(d.cursitos[0].summary, 'Dos rutinas.');
  assert.deepEqual(d.cursitos[0].order, ['b', 'a']);
});

test('cambios a mano: mover, crear, renombrar, aplazar y descartar', async () => {
  const { d, call } = setup([item('a', { cursito: 'k1' }), item('b', { cursito: 'k2' })], []);
  d.cursitos = [{ id: 'k1', name: 'Uno' }, { id: 'k2', name: 'Dos' }];
  await call('move', { item: 'a', name: 'Fotos' });
  assert.deepEqual(d.cursitos.map((c) => c.name), ['Dos', 'Fotos']); // "Uno" quedó vacío
  await assert.rejects(call('update', { id: 'k2', name: 'fotos' }), /Ya tienes/);
  await assert.rejects(call('update', { id: 'nada', opened: true }), /ya no existe/);
  await call('update', { id: 'k2', snooze: 7 });
  assert.ok(d.cursitos[0].snoozeUntil > new Date(Date.now() + 6 * 864e5).toISOString());
  await call('update', { id: 'k2', opened: true });
  assert.equal(d.cursitos[0].snoozeUntil, '');
  await call('update', { id: 'k2', dismissed: true });
  assert.equal(d.cursitos[0].dismissed, true);
  await call('move', { item: 'b', to: '' });
  assert.equal(d.items[1].cursito, '');
});

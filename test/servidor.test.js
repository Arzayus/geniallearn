// Rutas principales con el servidor de verdad, en una carpeta temporal y con una IA simulada.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-srv-'));
const VIDEOS = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-vid-'));
const PORT = 4900 + Math.floor(Math.random() * 90);
const LOCAL = `http://127.0.0.1:${PORT}`;
const lan = Object.values(os.networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal)?.address;
let srv;
let ia;
const prompts = [];

const api = async (route, { base = LOCAL, method = 'GET', body, raw, headers = {} } = {}) => {
  const r = await fetch(base + route, { method, headers: { 'x-genial-learn': '1', ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const post = (route, body, o) => api(route, { method: 'POST', body, ...o });

test.before(async () => {
  // IA simulada con el formato de Ollama: pone el tema "Motion" a todo, y uno inventado al primero.
  ia = http.createServer((req, res) => {
    if (req.url.endsWith('/models')) return res.end('{"data":[{"id":"prueba"}]}');
    let b = '';
    req.on('data', (c) => (b += c)).on('end', () => {
      const text = JSON.parse(b).messages.at(-1).content;
      prompts.push(text);
      const items = [...text.matchAll(/^- id (\w+)/gm)].map((m, i) => ({ id: m[1], tema: i ? 'motion' : 'Inventado' }));
      res.end('data: ' + JSON.stringify({ choices: [{ delta: { content: JSON.stringify({ items }) } }] }) + '\n\ndata: [DONE]\n\n');
    });
  });
  await new Promise((r) => ia.listen(0, '127.0.0.1', r));
  const saved = ['uno', 'dos', 'tres'].map((title, i) => ({ id: 'id' + i, key: 'fb:' + i, source: 'facebook', kind: 'video', url: 'https://fb.watch/' + i, title, note: '', topic: '', status: 'ok' }));
  fs.mkdirSync(path.join(DATA, 'saved'));
  fs.writeFileSync(path.join(DATA, 'saved', 'main.json'), JSON.stringify({ items: [...saved, { ...saved[0], id: 'vacio', key: 'fb:v', title: '' }], topics: [{ name: 'Motion', color: '#8b7cf6' }, { name: 'Web', color: '#4f9cf9' }] }));
  fs.writeFileSync(path.join(DATA, 'config.json'), JSON.stringify({ ai: { provider: 'ollama', urls: { ollama: `http://127.0.0.1:${ia.address().port}/v1` } } }));
  fs.writeFileSync(path.join(VIDEOS, 'a.mp4'), Buffer.alloc(1000, 7));
  srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, GL_DATA_DIR: DATA, PORT: String(PORT) }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    if (await api('/api/session').then(() => true, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('El servidor no arrancó');
});
test.after(() => {
  srv?.kill();
  ia?.close();
});

test('sin la cabecera propia no se entra a la API', async () => {
  assert.equal((await fetch(LOCAL + '/api/data')).status, 403);
});

test('guardar respeta la revisión y avisa del choque', async () => {
  const { body: data } = await api('/api/data');
  assert.equal((await api('/api/data', { method: 'PUT', body: { rev: data.rev, data } })).body.rev, data.rev + 1);
  const clash = await api('/api/data', { method: 'PUT', body: { rev: data.rev, data } });
  assert.equal(clash.status, 409);
  assert.equal(clash.body.data.rev, data.rev + 1);
  assert.equal((await api('/api/data', { method: 'PUT', body: { data: { areas: 1 } } })).status, 400);
});

test('borrar mucho deja antes una copia; un cambio pequeño no', async () => {
  const copies = () => fs.readdirSync(path.join(DATA, 'backups')).filter((n) => n.startsWith('data-')).map((n) => JSON.parse(fs.readFileSync(path.join(DATA, 'backups', n), 'utf8')));
  const put = async (change) => {
    const { body: data } = await api('/api/data');
    change(data);
    assert.equal((await api('/api/data', { method: 'PUT', body: { rev: data.rev, data } })).status, 200);
  };
  await put((d) => (d.videos = [1, 2, 3].map((n) => ({ id: 'v' + n, title: 'Video ' + n }))));
  const before = copies().length;
  await put((d) => d.videos.pop());
  assert.equal(copies().length, before);
  await put((d) => ((d.courses = []), (d.videos = [])));
  assert.equal(copies().length, before + 1);
  assert.ok(copies().some((c) => c.videos.length === 2 && c.courses.length === 2));
});

test('una carpeta vigilada dentro de otra no repite los videos', async () => {
  const sub = path.join(VIDEOS, 'Curso');
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(sub, 'b.mp4'), 'x');
  assert.equal((await post('/api/folders', { folders: [VIDEOS, sub] })).status, 200);
  const { body } = await api('/api/scan');
  assert.deepEqual(body.found.map((x) => path.basename(x.path)).sort(), ['a.mp4', 'b.mp4']);
});

test('una publicación en varias colecciones las conserva todas', async () => {
  const post2 = (href) => ({ dict: [{ label: 'URL', value: href, href }] });
  const col = (name) => ({ label_values: [{ label: 'Tipo', value: 'x' }, { label: 'Nombre', value: name }, { dict: [post2('https://www.instagram.com/reel/Cabcdefghij/')] }] });
  const raw = JSON.stringify([col('Ideas'), col('Motion')]);
  for (const added of [1, 0]) assert.equal((await api('/api/saved/import?name=saved_collections.json', { method: 'POST', raw })).body.added, added);
  const it = (await api('/api/saved')).body.items.find((x) => x.key === 'ig:Cabcdefghij');
  assert.equal(it.collection, 'Ideas');
  assert.deepEqual(it.collections, ['Ideas', 'Motion']);
  await post('/api/saved/drop', { id: it.id });
});

test('una solicitud mal formada responde 400 y una enorme 413', async () => {
  assert.equal((await api('/api/libraries', { method: 'POST', raw: '{mal' })).status, 400);
  assert.equal((await api('/api/libraries', { method: 'POST', raw: 'x'.repeat(200000) })).status, 413);
});

test('video local: saltos válidos, los últimos bytes y fuera de rango', async () => {
  assert.equal((await post('/api/folders', { folders: [VIDEOS] })).status, 200);
  const url = (f) => LOCAL + '/media?p=' + Buffer.from(f).toString('base64url');
  const get = async (range) => {
    const r = await fetch(url(path.join(VIDEOS, 'a.mp4')), { headers: range ? { range } : {} });
    return [r.status, (await r.arrayBuffer()).byteLength, r.headers.get('content-range')];
  };
  assert.deepEqual(await get(), [200, 1000, null]);
  assert.deepEqual(await get('bytes=100-199'), [206, 100, 'bytes 100-199/1000']);
  assert.deepEqual(await get('bytes=-50'), [206, 50, 'bytes 950-999/1000']);
  assert.deepEqual(await get('bytes=5000-'), [416, 0, 'bytes */1000']);
  assert.equal((await fetch(url(path.join(DATA, 'config.json')))).status, 403);
  assert.equal((await api('/api/session')).status, 200);
});

test('clasificar por lotes: guarda el tema, ignora los que no tienen texto', async () => {
  const { body } = await post('/api/saved/classify-batch', { ids: ['id0', 'id1', 'vacio'] });
  assert.deepEqual(body.items, [{ id: 'id0', topic: 'Otros' }, { id: 'id1', topic: 'Motion' }]);
  assert.ok(!prompts.at(-1).includes('vacio'));
  const { body: s } = await api('/api/saved');
  assert.equal(s.items.find((x) => x.id === 'id2').topic, '');
  assert.ok(s.topics.some((t) => t.name === 'Otros'));
  const n = prompts.length;
  assert.deepEqual((await post('/api/saved/classify-batch', { ids: ['vacio'] })).body.items, []);
  assert.equal(prompts.length, n); // sin texto no se gasta una consulta
});

test('temas: se pueden intercambiar nombres y unir sin importar mayúsculas', async () => {
  await post('/api/saved/update', { id: 'id0', topic: 'Web' });
  await post('/api/saved/topics', { topics: [{ name: 'Web' }, { name: 'Motion' }], renames: [{ from: 'Motion', to: 'Web' }, { from: 'Web', to: 'Motion' }] });
  let { items } = (await api('/api/saved')).body;
  assert.deepEqual(items.slice(0, 2).map((x) => x.topic), ['Motion', 'Web']);
  await post('/api/saved/topics', { topics: [{ name: 'Web' }], renames: [{ from: 'Motion', to: 'web' }] });
  items = (await api('/api/saved')).body.items;
  assert.deepEqual(items.slice(0, 2).map((x) => x.topic), ['Web', 'Web']);
});

test('desde otro dispositivo: solo lectura sin PIN; con PIN no abre carpetas del PC', { skip: !lan && 'sin red local' }, async () => {
  const base = `http://${lan}:${PORT}`;
  assert.equal((await api('/api/data', { base })).status, 200);
  const edits = ['saved/update', 'saved/drop', 'saved/topics', 'saved/import', 'saved/download', 'saved/reveal', 'saved/settings', 'saved/classify-batch', 'saved/suggest', 'libraries', 'image', 'translate', 'transcribe', 'open', 'folders', 'pin', 'geni/task', 'geni/config', 'geni/shorten', 'studio/run', 'studio/config', 'studio/image/generate'];
  for (const r of edits) assert.equal((await post('/api/' + r, {}, { base })).status, 403, r);
  await post('/api/pin', { pin: '4821' });
  const headers = { 'x-pin': '4821' };
  assert.equal((await post('/api/saved/update', { id: 'id0', fav: true }, { base, headers })).status, 200);
  for (const r of ['saved/reveal', 'saved/settings', 'open', 'folders', 'pin']) assert.equal((await post('/api/' + r, {}, { base, headers })).status, 403, r);
});

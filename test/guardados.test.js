// Analizadores de Guardados: WhatsApp, Instagram (3 formatos) y enlaces.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { classify, igPublished, fixText, parseWhatsApp, parseInstagram, parseInstagramHtml, parseUpload } = require('../saved').parsers;

const YT = 'https://youtu.be/abcdefghijk';
const day = (iso) => {
  const d = new Date(iso);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].join('-');
};
const first = (text) => day(parseWhatsApp(text)[0].savedAt);

test('classify reconoce cada red y normaliza el enlace', () => {
  assert.equal(classify('https://www.instagram.com/user/reel/DABCDEFGHIJ/?igsh=x').key, 'ig:DABCDEFGHIJ');
  assert.equal(classify('https://instagram.com/p/DABCDEFGHIJ/').kind, 'post');
  assert.equal(classify('https://www.instagram.com/Alguien/').key, 'igu:alguien');
  assert.equal(classify('https://www.instagram.com/stories/x/1'), null);
  for (const u of [YT + '?si=1', 'https://www.youtube.com/watch?v=abcdefghijk&t=3', 'https://m.youtube.com/shorts/abcdefghijk']) assert.equal(classify(u).key, 'yt:abcdefghijk');
  assert.equal(classify('https://ejemplo.com/x'), null);
  assert.equal(classify('no es un enlace'), null);
});

test('Facebook: cada video de /watch es distinto y los reels conservan su clave', () => {
  const a = classify('https://www.facebook.com/watch/?v=111&ref=share');
  const b = classify('https://www.facebook.com/watch/?v=222');
  assert.notEqual(a.key, b.key);
  assert.equal(a.url, 'https://www.facebook.com/watch/?v=111');
  assert.equal(classify('https://www.facebook.com/reel/123/?s=9').key, 'fb:https://www.facebook.com/reel/123');
});

test('igPublished saca la fecha del código', () => {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const ms = Date.UTC(2024, 11, 7, 12);
  let n = BigInt(ms - 1314220021721) << 23n;
  let code = '';
  while (n) (code = abc[Number(n % 64n)] + code), (n /= 64n);
  assert.equal(igPublished(code.padStart(11, 'A')), new Date(ms).toISOString());
  assert.equal(igPublished('corto'), null);
});

test('fixText repara tildes y deja igual lo que está bien', () => {
  assert.equal(fixText(Buffer.from('Descripción 🎬').toString('latin1')), 'Descripción 🎬');
  assert.equal(fixText('Descripción'), 'Descripción');
});

test('WhatsApp: día/mes en español aunque lleve "p. m."', () => {
  assert.equal(first(`05/12/2026, 9:29 p. m. - Jona: ${YT}`), '2026-12-5-21-29');
  assert.equal(first(`[5/12/26, 9:29:41\u202fp.\u00a0m.] Jona: ${YT}`), '2026-12-5-21-29');
  assert.equal(first(`05/12/2026, 21:29 - Jona: ${YT}`), '2026-12-5-21-29');
});
test('WhatsApp: mes/día en inglés', () => {
  assert.equal(first(`[8/9/26, 12:05:41\u202fAM] Jona: ${YT}`), '2026-8-9-0-5');
  assert.equal(first(`[8/31/26, 9:29:41 PM] Jona: ${YT}`), '2026-8-31-21-29');
});
test('WhatsApp: una fecha clara decide el orden de todo el chat', () => {
  assert.equal(first(`5/12/26, 21:00 - Jona: ${YT}\n12/31/26, 21:00 - Jona: hola`), '2026-5-12-21-0');
  assert.equal(first(`5/12/26, 9:00 PM - Jona: ${YT}\n31/12/26, 9:00 PM - Jona: hola`), '2026-12-5-21-0');
});
test('WhatsApp: mensajes de varias líneas, notas y marcas invisibles', () => {
  const r = parseWhatsApp(`[31/8/26, 21:29:41] Jona: mira esto\n${YT} para la intro\n\u200e[31/8/26, 21:30:00] Jona: \u200eimagen omitida`);
  assert.equal(r.length, 1);
  assert.equal(r[0].note, 'mira esto para la intro');
});

const REEL = 'https://www.instagram.com/reel/DABCDEFGHIJ/';
test('Instagram JSON viejo con colecciones', () => {
  const r = parseInstagram({ saved: [{ title: 'Collection', string_map_data: { Name: { value: 'Motion' } } }, { title: 'autor', string_map_data: { 'Saved on': { href: REEL, timestamp: 1700000000 } } }] });
  assert.equal(r.length, 1);
  assert.equal(r[0].collection, 'Motion');
  assert.equal(r[0].savedAt, new Date(1700000000000).toISOString());
});
test('Instagram JSON nuevo (label_values)', () => {
  const l1 = (s) => Buffer.from(s).toString('latin1');
  const post = [{ label: 'URL', href: REEL }, { label: l1('Descripción'), value: l1('Animación fácil') }, { title: 'Propietario', dict: [{ dict: [{ label: 'Nombre de usuario', value: 'autor' }] }] }];
  const r = parseInstagram([{ timestamp: 1700000000, label_values: post }, { label_values: [{ label: 'Nombre', value: 'Ideas' }, { label: 'Tipo', value: 'x' }, { title: 'Contenido', dict: [{ dict: post }] }] }]);
  assert.equal(r.length, 2);
  assert.equal(r[0].author, 'autor');
  assert.equal(r[0].note, 'Animación fácil');
  assert.equal(r[1].collection, 'Ideas');
});
test('Instagram HTML', () => {
  const r = parseInstagramHtml(`<div>URL</div><a>${REEL}</a><div>Descripción</div><div>Hola &amp; adiós</div><div>Nombre de usuario</div><div>autor</div><div>ago 31, 2026 9:29 pm</div>`);
  assert.equal(r[0].note, 'Hola & adiós');
  assert.equal(r[0].author, 'autor');
  assert.equal(day(r[0].savedAt), '2026-8-31-21-29');
});

// .zip sin comprimir, suficiente para probar el lector.
function zip(files) {
  const parts = [];
  const dir = [];
  let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name);
    const d = Buffer.from(text);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt32LE(d.length, 20);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(off, 42);
    parts.push(h, n, d);
    dir.push(c, n);
    off += 30 + n.length + d.length;
  }
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0);
  e.writeUInt16LE(Object.keys(files).length, 10);
  e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, ...dir, e]);
}
test('Un .zip completo de Instagram solo trae los guardados, no los likes', () => {
  const item = (href) => JSON.stringify([{ title: 'a', string_map_data: { x: { href } } }]);
  const r = parseUpload('ig.zip', zip({ 'your_instagram_activity/saved/saved_posts.json': item(REEL), 'your_instagram_activity/likes/liked_posts.json': item('https://www.instagram.com/p/DZZZZZZZZZZ/') }));
  assert.deepEqual(r.map((x) => x.key), ['ig:DABCDEFGHIJ']);
});
test('Archivos vacíos o dañados dan un mensaje claro', () => {
  assert.throws(() => parseUpload('a.txt', Buffer.alloc(0)), /vacío/);
  assert.throws(() => parseUpload('a.zip', Buffer.from('no soy un zip, de verdad que no')), /dañado/);
});

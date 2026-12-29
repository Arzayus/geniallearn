// Texto que llega de páginas web.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeEntities, metaTag, chunkText } = require('../texto');

test('metaTag respeta los apóstrofos y el orden de los atributos', () => {
  assert.equal(metaTag(`<meta property="og:title" content="Don't stop">`, ['og:title']), "Don't stop");
  assert.equal(metaTag(`<meta content='Di "hola"' name='description'>`, ['description']), 'Di "hola"');
  assert.equal(metaTag('<meta property="og:title" content=""><meta name="twitter:title" content="B &amp; C">', ['og:title', 'twitter:title']), 'B & C');
  assert.equal(metaTag('<meta property="og:image" data-x="1" content="u">', 'og:image'), 'u');
  assert.equal(metaTag('<meta name="viewport" content="x"><meta name="author" content="Ana">', 'author'), 'Ana');
  assert.equal(metaTag('<p>nada</p>', 'og:title'), '');
});

test('decodeEntities no falla con números imposibles ni decodifica dos veces', () => {
  assert.equal(decodeEntities('a&#99999999;b &#x1F600; &amp;lt; &nbsp;| &raro;'), 'a\u{0}b'.replace('\u{0}', '') + ' \u{1F600} &lt;  | &raro;');
});

test('chunkText no pierde texto en líneas muy largas', () => {
  const words = (s) => s.split(/\s+/).filter(Boolean).join(' ');
  const text = 'Corta.\n' + 'Una frase de relleno para probar. '.repeat(200) + '\n' + 'x'.repeat(3000);
  const parts = chunkText(text, 1400);
  assert.ok(parts.every((p) => p.length <= 1400));
  assert.equal(words(parts.join(' ')).replace(/ /g, ''), words(text).replace(/ /g, ''));
  assert.deepEqual(chunkText('a\n\nb'), ['a\n\nb']);
});

// Texto que llega de páginas web: entidades HTML, etiquetas <meta> y trozos para traducir.
'use strict';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
// Un número imposible (&#99999999;) no debe tumbar la lectura de toda la página.
const char = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');

// De una sola pasada: "&amp;lt;" es el texto "&lt;", no "<".
const decodeEntities = (s) =>
  String(s || '').replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, hex, dec, name) => (hex ? char(parseInt(hex, 16)) : dec ? char(Number(dec)) : ENT[name.toLowerCase()] ?? m));

// Contenido de la primera etiqueta <meta> con alguno de esos nombres.
// Se respeta la comilla que abre: en content="Don't stop" el apóstrofo es parte del texto.
function metaTag(html, names) {
  for (const name of [].concat(names)) {
    const key = `(?:property|name)=["']${name}["']`;
    const val = `content=(?:"([^"]*)"|'([^']*)')`;
    const m = html.match(new RegExp(`<meta[^>]+${key}[^>]*?\\s${val}`, 'i')) || html.match(new RegExp(`<meta[^>]*?\\s${val}[^>]*${key}`, 'i'));
    const text = m && decodeEntities(m[1] ?? m[2]).trim();
    if (text) return text;
  }
  return '';
}

// Parte un texto en trozos de hasta `max` letras, por líneas. Una línea más larga se corta
// al final de una frase (o de una palabra): no se pierde nada.
function chunkText(text, max = 1400) {
  const lines = [];
  for (let line of String(text).split('\n')) {
    while (line.length > max) {
      const head = line.slice(0, max);
      const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! ')) + 1;
      const cut = stop > max / 2 ? stop : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : max;
      lines.push(line.slice(0, cut));
      line = line.slice(cut).trimStart();
    }
    lines.push(line);
  }
  const out = [];
  let cur = '';
  for (const line of lines) {
    if ((cur + '\n' + line).length > max && cur) {
      out.push(cur);
      cur = line;
    } else cur = cur ? cur + '\n' + line : line;
  }
  if (cur) out.push(cur);
  return out;
}

module.exports = { decodeEntities, metaTag, chunkText };

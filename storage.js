// Lectura y escritura segura de los archivos de datos (JSON).
// - Un archivo dañado nunca se pisa: se guarda aparte y se recupera la copia más reciente que sirva.
// - En Windows el antivirus puede bloquear el archivo un instante: se reintenta antes de fallar.
'use strict';

const fs = require('fs');
const path = require('path');

const parse = (text) => JSON.parse(text.replace(/^\uFEFF/, ''));
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function retry(fn) {
  for (let i = 0; ; i++) {
    try {
      return fn();
    } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || i >= 5) throw e;
      pause(40 * (i + 1));
    }
  }
}

function readJSON(file, fallback) {
  try {
    return parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJSONAtomic(file, obj, indent = 2) {
  const tmp = file + '.tmp';
  const text = JSON.stringify(obj, null, indent);
  retry(() => fs.writeFileSync(tmp, text, 'utf8'));
  retry(() => fs.renameSync(tmp, file));
}

// Copias de un archivo, de la más nueva a la más vieja: "<prefijo>-2026-12-22-18-30-05-123.json".
function backupsOf(dir, prefix) {
  try {
    return fs.readdirSync(dir).filter((f) => f.startsWith(prefix + '-2') && f.endsWith('.json')).sort().reverse().map((f) => path.join(dir, f));
  } catch {
    return [];
  }
}

// Como readJSON, pero para datos que no se pueden perder.
// Si no existe devuelve null; si no se puede leer (bloqueado) lanza el error en vez de fingir que está vacío.
function readData(file, { backupDir, prefix, valid = () => true } = {}) {
  let text;
  try {
    text = retry(() => fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  try {
    const d = parse(text);
    if (d && valid(d)) return d;
  } catch {}
  const aside = file.replace(/\.json$/, '') + `.danado-${Date.now()}.json`;
  retry(() => fs.copyFileSync(file, aside));
  for (const b of backupDir ? backupsOf(backupDir, prefix) : []) {
    const d = readJSON(b, null);
    if (d && valid(d)) {
      console.log(`  AVISO: ${path.basename(file)} estaba dañado. Se recuperó la copia ${path.basename(b)}; el dañado quedó en ${path.basename(aside)}.`);
      writeJSONAtomic(file, d);
      return d;
    }
  }
  console.log(`  AVISO: ${path.basename(file)} estaba dañado y no hay copias. El archivo quedó en ${path.basename(aside)}.`);
  return null;
}

// Guarda una copia y conserva las últimas `max`. Si nada cambió desde la última, no gasta un lugar.
function backup(file, dir, prefix, max) {
  if (!fs.existsSync(file)) return false;
  const last = backupsOf(dir, prefix)[0];
  const now = fs.readFileSync(file);
  if (last && fs.readFileSync(last).equals(now)) return false;
  const stamp = new Date().toISOString().replace(/[:T.]/g, '-').slice(0, 23); // con milisegundos: dos copias seguidas no se pisan
  fs.writeFileSync(path.join(dir, `${prefix}-${stamp}.json`), now);
  for (const f of backupsOf(dir, prefix).slice(max)) fs.unlinkSync(f);
  return true;
}

module.exports = { readJSON, writeJSONAtomic, readData, backup, backupsOf };

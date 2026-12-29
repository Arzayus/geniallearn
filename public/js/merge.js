// Combina dos versiones de la biblioteca cuando se editó en dos lugares a la vez (PC y celular, o dos pestañas).
// base: huella de lo último que estaba igual en ambos lados. Sin dependencias, para poder probarlo aparte.
const COLS = ['areas', 'courses', 'videos'];

// Huella: por colección, id -> texto del elemento.
export const snapshot = (db) => Object.fromEntries(COLS.map((k) => [k, new Map(db[k].map((x) => [x.id, JSON.stringify(x)]))]));

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Campo por campo: gana lo que cambié yo; el resto queda como en el servidor.
function mergeItem(base, mine, theirs) {
  const out = { ...theirs };
  for (const k of new Set([...Object.keys(base), ...Object.keys(mine)])) {
    if (same(mine[k], base[k])) continue;
    if (k in mine) out[k] = mine[k];
    else delete out[k];
  }
  return out;
}

export function mergeDb(base, mine, theirs) {
  const out = { ...theirs };
  for (const k of COLS) {
    const b = base[k];
    const my = new Map(mine[k].map((x) => [x.id, x]));
    const their = new Set(theirs[k].map((x) => x.id));
    const list = [];
    for (const t of theirs[k]) {
      const m = my.get(t.id);
      const was = b.get(t.id);
      const theyChanged = was !== JSON.stringify(t);
      if (!m) {
        // Lo borré yo: se respeta, salvo que del otro lado lo hayan editado (o sea nuevo).
        if (!was || theyChanged) list.push(t);
        continue;
      }
      if (was && was === JSON.stringify(m)) list.push(t);
      else if (was && !theyChanged) list.push(m);
      else list.push(mergeItem(was ? JSON.parse(was) : {}, m, t));
    }
    for (const m of mine[k]) {
      if (their.has(m.id)) continue;
      // Nuevo mío, o borrado allá pero editado por mí: se conserva.
      if (b.get(m.id) !== JSON.stringify(m)) list.push(m);
    }
    out[k] = list;
  }
  return out;
}

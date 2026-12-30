// Cursitos: los videos cortos de Guardados, agrupados por lo que enseñan, con recordatorio de lo pendiente.
import { esc, icon, relDate } from './util.js';
import * as S from './store.js';
import { toast, confirmModal, formModal } from './ui.js';
import { saved, libQ, cards, openItem, setCursitoTools } from './saved.js';

let app = { render: () => {}, softRender: () => {} };
export const setCursitosApp = (a) => (app = a);

const BATCH = 40; // enlaces por consulta (igual que en el servidor)
const DESCRIBE = 10; // cursitos por consulta
const LOOSE = 'sueltos';
const st = { area: '', run: null, opened: null };

const isShort = (x) => x.kind !== 'profile' && !(x.source === 'youtube' && x.kind === 'video');
const shorts = () => (saved.items || []).filter(isShort);
const hasText = (x) => Boolean((x.title || x.note || '').trim());
const toRead = () => shorts().filter((x) => x.cursito === undefined && x.status !== 'pending' && hasText(x));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Los videos de un cursito en el orden sugerido; los que llegaron después van al final.
function videosOf(c) {
  const pos = new Map((c.order || []).map((id, i) => [id, i]));
  return shorts()
    .filter((x) => x.cursito === c.id)
    .sort((a, b) => (pos.get(a.id) ?? 1e6) - (pos.get(b.id) ?? 1e6));
}
// Todos con sus cuentas, recorriendo los enlaces una sola vez.
function all() {
  const by = new Map((saved.cursitos || []).map((c) => [c.id, { c, n: 0, seen: 0, last: '' }]));
  for (const x of shorts()) {
    const g = by.get(x.cursito);
    if (!g) continue;
    g.n++;
    if (x.seen) g.seen++;
    const at = String(x.savedAt || x.addedAt || '');
    if (at > g.last) g.last = at;
  }
  return [...by.values()].filter((g) => g.n || g.c.own);
}
export const cursitosCount = () => all().filter((g) => !g.c.dismissed && g.n > 1).length;
// Sin resumen todavía, o que crecieron bastante desde que se escribió.
const toDescribe = () => all().filter((g) => !g.c.dismissed && g.n > 1 && (!g.c.summary || g.n >= (g.c.described || 0) + 5));

// ---------- Pendientes ----------
const last = (g) => g.c.openedAt || g.last || g.c.createdAt;
const why = (g) => (g.c.openedAt ? `No lo abres desde ${relDate(g.c.openedAt)}` : g.last ? `Sin abrir · guardaste el último ${relDate(g.last)}` : 'Sin abrir');
// Lo que hace más tiempo no se toca. Entre los 12 más olvidados rota cada día, para no mostrar siempre lo mismo.
function pending(max) {
  const now = new Date();
  const recent = new Date(now - 3 * 864e5).toISOString();
  const day = now.toDateString();
  const mix = (s) => [...(s + day)].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7);
  return all()
    .filter((g) => g.n > 1 && g.seen < g.n && !g.c.dismissed && !(g.c.snoozeUntil > now.toISOString()) && !(g.c.openedAt > recent))
    .sort((a, b) => last(a).localeCompare(last(b)))
    .slice(0, 12)
    .sort((a, b) => mix(a.c.id) - mix(b.c.id))
    .slice(0, max);
}

// ---------- Piezas ----------
const link = (c) => '#/cursitos/' + c.id;
const bar = (g) => `<span class="cu-bar"><i style="width:${g.n ? Math.round((g.seen / g.n) * 100) : 0}%"></i></span>`;
const thumbs = (c, max = 3) => {
  const vs = videosOf(c);
  const pics = [...vs.filter((x) => x.thumb), ...vs.filter((x) => !x.thumb)].slice(0, max);
  return `<span class="cu-thumbs">${pics.map((x) => `<span>${x.thumb ? `<img src="${esc(x.thumb)}" alt="" loading="lazy">` : icon(x.source)}</span>`).join('')}</span>`;
};
const cardHtml = (g) => `<a class="cu-card ${g.n && g.seen === g.n ? 'done' : ''}" href="${link(g.c)}">${thumbs(g.c)}
  <strong>${esc(g.c.name)}</strong>${g.c.summary ? `<p>${esc(g.c.summary)}</p>` : ''}
  <span class="cu-foot">${bar(g)}<small>${g.n && g.seen === g.n ? 'Completo' : `${g.seen} de ${g.n}`}</small></span></a>`;
const pendingHtml = (g) => `<article class="cu-pend">${thumbs(g.c)}
  <div class="cu-pend-b"><a href="${link(g.c)}"><strong>${esc(g.c.name)}</strong></a><small>${esc(why(g))} · te ${g.n - g.seen === 1 ? 'falta 1' : 'faltan ' + (g.n - g.seen)}</small>
  <div class="cu-btns"><a class="btn sm primary" href="${link(g.c)}">${icon('play')} Ver ahora</a><button class="btn sm edit-only" data-cu="later" data-id="${g.c.id}" title="Te lo recuerdo en una semana">Más tarde</button><button class="link-btn edit-only" data-cu="dismiss" data-id="${g.c.id}">Ya no me interesa</button></div></div></article>`;

// Cuadro de Inicio.
export function pendingSquare() {
  const g = pending(1)[0];
  if (!g) return '';
  return `<a class="box sq sq-resume sq-cursito" href="${link(g.c)}">
    <span class="sq-label">${icon('guide')} Para repasar</span>${thumbs(g.c)}
    <span class="sq-title">${esc(g.c.name)}</span>
    <span class="sq-sub" title="${esc(why(g))}">${esc(why(g))}</span></a>`;
}

const runBtn = () => {
  if (st.run) return `<button class="btn edit-only" data-cu="stop"><span class="spin"></span> ${st.run.stop ? 'Deteniendo…' : `${st.run.label} · Detener`}</button>`;
  const n = toRead().length;
  if (n) return `<button class="btn primary edit-only" data-cu="run">${icon('sparkle')} Organizar ${plural(n, 'video', 'videos')}${saved.cursitos?.length ? ' que faltan' : ' con Geni'}</button>`;
  return toDescribe().length ? `<button class="btn edit-only" data-cu="run">${icon('sparkle')} Completar resúmenes</button>` : '';
};

// ---------- Vistas ----------
export function cursitosView(id) {
  const crumbs = [{ label: 'Cursitos', href: id ? '#/cursitos' : undefined }];
  const wrap = (html, title = 'Cursitos', extra = []) => ({ title, crumbs: [...crumbs, ...extra], html });
  if (!saved.items) return wrap('<div class="page-head"><div class="titles"><h1>Cursitos</h1></div></div><p class="muted">Cargando…</p>');
  if (id === LOOSE) return looseView(wrap);
  if (id) return detailView(id, wrap);

  const groups = all();
  const vis = groups.filter((g) => !g.c.dismissed);
  const head = `<div class="page-head sv-head"><div class="titles"><h1>Cursitos</h1><p>Tus reels, shorts y videos de Facebook, agrupados por lo que enseñan.${vis.length ? ` ${plural(shorts().length, 'video corto', 'videos cortos')} en total.` : ''}</p></div><div class="sv-actions">${runBtn()}</div></div>`;
  if (!groups.length) {
    const n = toRead().length;
    return wrap(
      head +
        `<div class="box sv-empty">${icon('guide')}<h2>${n ? 'Convierte tus guardados en cursos cortos' : 'Todavía no hay videos cortos para agrupar'}</h2>
        <p>${n ? `Geni lee la descripción de cada video y los junta por lo que enseñan, por ejemplo "Rutinas de gimnasio en casa". Después esta página te recuerda los que llevas tiempo sin abrir.` : 'Trae primero tus enlaces de Instagram, Facebook o YouTube en <a href="#/saved">Guardados</a>.'}</p></div>`
    );
  }
  const pend = pending(3);
  const count = (list) => list.length;
  const areas = [...vis.filter((g) => g.n > 1).reduce((m, g) => m.set(g.c.area || 'Otros', (m.get(g.c.area || 'Otros') || 0) + 1), new Map())].sort((a, b) => (a[0] === 'Otros') - (b[0] === 'Otros') || a[0].localeCompare(b[0]));
  const gone = groups.filter((g) => g.c.dismissed);
  if (st.area && st.area !== '__gone' && !areas.some(([a]) => a === st.area)) st.area = '';
  if (st.area === '__gone' && !gone.length) st.area = '';
  const chip = (v, label, n) => `<button class="chip ${st.area === v ? 'on' : ''}" data-cu-area="${esc(v)}">${esc(label)} <span>${n}</span></button>`;
  const many = vis.filter((g) => g.n !== 1);
  const single = vis.filter((g) => g.n === 1);
  // Primero los que faltan por ver; los completos, al final.
  const order = (a, b) => (a.n === a.seen) - (b.n === b.seen) || b.n - a.n || a.c.name.localeCompare(b.c.name);
  const grid = (list) => `<div class="cu-grid">${[...list].sort(order).map(cardHtml).join('')}</div>`;
  const shown = st.area === '__gone' ? gone : many.filter((g) => !st.area || (g.c.area || 'Otros') === st.area);
  const sections = st.area
    ? grid(shown)
    : areas.map(([a]) => `<h2 class="cu-area">${esc(a)}</h2>${grid(many.filter((g) => (g.c.area || 'Otros') === a))}`).join('') + (single.length ? `<h2 class="cu-area">Con un solo video</h2>${grid(single)}` : '');
  const loose = looseList().length;
  return wrap(
    head +
      (pend.length ? `<section class="cu-pends"><h2>Tienes esto pendiente</h2><div class="cu-pend-row">${pend.map(pendingHtml).join('')}</div></section>` : '') +
      `<div class="chips cu-chips">${chip('', 'Todos', count(many))}${areas.map(([a, n]) => chip(a, a, n)).join('')}${gone.length ? chip('__gone', 'Ya no me interesan', gone.length) : ''}</div>` +
      sections +
      (loose ? `<p class="muted cu-loose">${plural(loose, 'video no tiene', 'videos no tienen')} cursito: su descripción no dice de qué ${loose === 1 ? 'trata' : 'tratan'}${toRead().length ? ' o falta organizarlo' : ''}. <a href="#/cursitos/${LOOSE}">Verlos</a></p>` : '')
  );
}

const looseList = () => {
  const ids = new Set((saved.cursitos || []).map((c) => c.id));
  return shorts().filter((x) => !ids.has(x.cursito));
};
function looseView(wrap) {
  const list = looseList();
  return wrap(`<div class="page-head"><div class="titles"><h1>Sin cursito</h1><p>Ábrelos y ponles un cursito a mano, si quieres.</p></div></div>${list.length ? `<div class="sv-grid">${cards(list.slice(0, 120))}</div>${list.length > 120 ? `<p class="muted cu-loose">Mostrando 120 de ${list.length}.</p>` : ''}` : '<p class="muted">No queda ninguno.</p>'}`, 'Sin cursito', [{ label: 'Sin cursito' }]);
}

function detailView(id, wrap) {
  const g = all().find((x) => x.c.id === id);
  if (!g) return null;
  const { c } = g;
  // Entrar cuenta como revisarlo: deja de salir en los pendientes por unos días.
  if (st.opened !== id) {
    st.opened = id;
    if (S.canEdit()) post('update', { id, opened: true }).catch(() => {});
  }
  const vs = videosOf(c);
  return wrap(
    `<div class="page-head"><div class="titles"><h1>${esc(c.name)}</h1>${c.summary ? `<p>${esc(c.summary)}</p>` : ''}
      <div class="cu-foot cu-prog">${bar(g)}<small>${g.seen} de ${g.n} vistos</small></div></div>
      <div class="sv-actions">${g.n ? `<button class="btn primary" data-cu="play">${icon('play')} ${g.seen === 0 ? 'Empezar' : g.seen < g.n ? 'Seguir' : 'Repasar'}</button>` : ''}
        <button class="btn edit-only" data-cu="rename" data-id="${c.id}">${icon('pencil')} Cambiar nombre</button>
        ${c.dismissed ? `<button class="btn edit-only" data-cu="restore" data-id="${c.id}">Volver a mostrar</button>` : `<button class="btn edit-only" data-cu="dismiss" data-id="${c.id}">Ya no me interesa</button>`}</div></div>
    ${vs.length ? `<div class="sv-grid">${cards(vs)}</div>` : '<p class="muted">Este cursito no tiene videos.</p>'}`,
    c.name,
    [{ label: c.name }]
  );
}

// ---------- Cambios ----------
const post = async (what, body, lib = libQ()) => {
  const d = await S.api(`/api/saved/cursitos/${what}?${lib}`, { method: 'POST', body });
  if (lib !== libQ()) return; // se cambió de biblioteca mientras tanto
  saved.cursitos = d.cursitos;
  for (const x of saved.items || []) {
    if (x.id in d.assigned) x.cursito = d.assigned[x.id];
    else delete x.cursito;
  }
};
const change = async (what, body, msg) => {
  try {
    await post(what, body);
    if (msg) toast(msg);
  } catch (e) {
    toast(e.message, 'error');
  }
  app.render();
};

// Selector "Cursito" de la ventana de cada video.
setCursitoTools({
  options: (it) => {
    const list = all().map((g) => g.c).sort((a, b) => a.name.localeCompare(b.name));
    if (!isShort(it) || !(saved.cursitos || []).length) return '';
    return `<option value="">Sin cursito</option>${list.map((c) => `<option value="${c.id}" ${c.id === it.cursito ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="__new">＋ Nuevo cursito…</option>`;
  },
  set: async (it, value) => {
    if (value !== '__new') return change('move', { item: it.id, to: value }, 'Cursito cambiado');
    const d = await formModal({ title: 'Nuevo cursito', fields: [{ name: 'name', label: 'Nombre', placeholder: 'Organizar mis fotos', required: true }], ok: 'Crear' });
    if (d?.name?.trim()) await change('move', { item: it.id, name: d.name }, 'Cursito creado');
  },
});

// ---------- Organizar con Geni ----------
async function organize() {
  if (st.run) return;
  const list = toRead();
  const reads = Math.ceil(list.length / BATCH);
  // Los cursitos que saldrán no se conocen antes: se calcula uno por cada 8 videos.
  const writes = Math.ceil((toDescribe().length + list.length / 8) / DESCRIBE);
  const total = reads + (reads ? 1 : 0) + writes;
  const ok = await confirmModal(`Geni leerá la descripción de <strong>${plural(list.length, 'video', 'videos')}</strong>, los agrupará y escribirá un resumen de cada cursito. Son <strong>unas ${total} consultas</strong> a tu proveedor de IA (gasta de tu cuota). Puedes detenerlo cuando quieras: lo hecho queda guardado y luego sigues desde ahí.`, { title: 'Organizar en cursitos', ok: 'Organizar', danger: false });
  if (!ok) return;
  const lib = libQ();
  const run = (st.run = { label: 'Empezando', stop: false });
  const paint = (label) => {
    run.label = label;
    if (location.hash.startsWith('#/cursitos')) app.softRender();
  };
  const go = () => !run.stop && lib === libQ();
  let error = '';
  try {
    for (let i = 0; i < list.length && go(); i += BATCH) {
      paint(`Leyendo ${i} de ${list.length}`);
      await post('assign', { ids: list.slice(i, i + BATCH).map((x) => x.id) }, lib);
    }
    if (go() && (saved.cursitos || []).some((c) => !c.area)) {
      paint('Uniendo repetidos');
      await post('organize', {}, lib);
    }
    const left = go() ? toDescribe().map((g) => g.c.id) : [];
    for (let i = 0; i < left.length && go(); i += DESCRIBE) {
      paint(`Escribiendo resúmenes ${i} de ${left.length}`);
      await post('describe', { ids: left.slice(i, i + DESCRIBE) }, lib);
    }
  } catch (e) {
    error = e.message;
  }
  st.run = null;
  if (error) toast(`Se detuvo: ${error} Lo hecho quedó guardado.`, 'error');
  else toast(run.stop ? 'Detenido. Lo hecho quedó guardado.' : `Listo: ${plural(cursitosCount(), 'cursito', 'cursitos')}`);
  if (/^#\/(cursitos|$)/.test(location.hash || '#/')) app.softRender();
}

// ---------- Eventos ----------
export function mountCursitos() {
  window.addEventListener('hashchange', () => {
    if (st.opened && location.hash !== '#/cursitos/' + st.opened) st.opened = null;
  });
  document.addEventListener('click', async (e) => {
    if (!location.hash.startsWith('#/cursitos') || e.target.closest('.modal-back')) return;
    const id = decodeURIComponent(location.hash.split('/')[2] || '');
    const c = (saved.cursitos || []).find((x) => x.id === id);
    const listNow = () => (c ? videosOf(c) : looseList());
    const o = e.target.closest('[data-sv-open]');
    if (o) {
      const it = saved.items?.find((x) => x.id === o.dataset.svOpen);
      if (it) openItem(it, listNow().map((x) => x.id));
      return;
    }
    const a = e.target.closest('[data-cu-area]');
    if (a) {
      st.area = a.dataset.cuArea;
      return app.render();
    }
    const b = e.target.closest('[data-cu]');
    if (!b) return;
    const what = b.dataset.cu;
    if (what === 'run') organize();
    if (what === 'stop' && st.run) {
      st.run.stop = true;
      app.render();
    }
    if (what === 'play') {
      const vs = listNow();
      if (vs.length) openItem(vs.find((x) => !x.seen) || vs[0], vs.map((x) => x.id));
    }
    if (what === 'later') change('update', { id: b.dataset.id, snooze: 7 }, 'Te lo recuerdo en una semana');
    if (what === 'dismiss') change('update', { id: b.dataset.id, dismissed: true }, 'No te lo recordaré más. Sus videos siguen en Guardados.');
    if (what === 'restore') change('update', { id: b.dataset.id, dismissed: false }, 'Vuelve a estar en tus cursitos');
    if (what === 'rename') {
      const cur = saved.cursitos.find((x) => x.id === b.dataset.id);
      const d = await formModal({ title: 'Cambiar nombre', fields: [{ name: 'name', label: 'Nombre', value: cur.name, required: true }], ok: 'Guardar' });
      if (d?.name?.trim()) change('update', { id: cur.id, name: d.name }, 'Nombre guardado');
    }
  });
}

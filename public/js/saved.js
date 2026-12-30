// Guardados: cuadrícula con los enlaces de Instagram, YouTube y Facebook que te guardas a ti mismo.
// Viven aparte de la biblioteca; un botón pasa cualquiera a Sin organizar.
import { $, esc, icon } from './util.js';
import * as S from './store.js';
import { toast, openModal, confirmModal } from './ui.js';

let app = { render: () => {}, softRender: () => {} };
export const setSavedApp = (a) => (app = a);

const PAGE = 120;
const st = { limit: PAGE, sig: '', sort: 'saved', items: null, topics: [], pending: 0, loading: false, f: { q: '', source: '', topic: '', state: '', author: '', when: '', collection: '', year: '' }, timer: null, busy: '', cls: null };
export const saved = st; // lo comparte la pestaña Cursitos
export const libQ = () => 'lib=' + encodeURIComponent(S.lib()?.id || 'main');
const SOURCES = { instagram: 'Instagram', youtube: 'YouTube', facebook: 'Facebook' };
const KINDS = { reel: 'Reel', post: 'Publicación', profile: 'Perfil', video: 'Video', short: 'Short' };

// Cursitos se conecta aquí para mostrar su selector en la ventana de cada video.
let cursito = { options: () => '', set: async () => {} };
export const setCursitoTools = (t) => (cursito = t);

export const savedCount = () => (st.items ? st.items.length : 0);

async function load() {
  if (st.loading) return;
  st.loading = true;
  try {
    const d = await S.api('/api/saved?' + libQ());
    st.items = d.items;
    st.topics = d.topics || [];
    st.cursitos = d.cursitos || [];
    st.pending = d.pending;
  } catch (e) {
    st.items = st.items || [];
    toast(e.message, 'error');
  }
  st.loading = false;
  // Mientras se traen textos y miniaturas, se actualiza cada pocos segundos.
  clearTimeout(st.timer);
  if (st.pending && location.hash.startsWith('#/saved')) st.timer = setTimeout(() => load().then(() => location.hash.startsWith('#/saved') && app.softRender()), 4000);
}

// Se llama al entrar a la pestaña (y al cambiar de biblioteca).
export function savedRouteChanged(view) {
  // Cada biblioteca tiene sus propios guardados.
  const lib = S.lib()?.id;
  if (st.lib !== lib) {
    st.lib = lib;
    st.items = null;
  }
  // Se cargan al abrir la app para mostrar el contador en el menú.
  if (st.items === null) load().then(() => app.render());
  // Al entrar a la pestaña se trae la lista al día (por si se importó desde otro lado).
  if (['saved', 'cursitos'].includes(view) && st.lastView !== view && st.items !== null) load().then(() => app.render());
  st.lastView = view;
}
export function resetSaved() {
  st.items = null;
}

let libIndex = null;
const inLibrary = (it) => S.inIndex(libIndex, it.page) || S.inIndex(libIndex, it.url);
const text = (it) => it.title || it.note || '';
// La exportación de Instagram trae la descripción como nota: solo es "tu nota" si dice algo distinto.
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const ownNote = (it) => (it.title && it.note && !flat(it.title).startsWith(flat(it.note).slice(0, 80)) ? it.note : '');
// Una publicación de Instagram puede estar en varias colecciones.
const colsOf = (it) => it.collections || (it.collection ? [it.collection] : []);
const colTag = (it) => (it.collection ? `<span class="sv-col" title="${esc(colsOf(it).join(', '))}">${icon('bookmark')}<span>${esc(it.collection)}${colsOf(it).length > 1 ? ` +${colsOf(it).length - 1}` : ''}</span></span>` : '');
function matches(it, skip = '') {
  const f = st.f;
  if (skip !== 'source' && f.source && it.source !== f.source) return false;
  if (skip !== 'topic' && f.topic && (f.topic === '__none' ? it.topic : it.topic !== f.topic)) return false;
  if (f.state === 'unseen' && it.seen) return false;
  if (f.state === 'fav' && !it.fav) return false;
  if (skip !== 'author' && f.author && it.author !== f.author) return false;
  if (skip !== 'collection' && f.collection && !colsOf(it).includes(f.collection)) return false;
  if (f.year && (it.publishedAt || '').slice(0, 4) !== f.year) return false;
  if (f.when) {
    const days = { week: 7, month: 31, quarter: 92 }[f.when];
    if (Date.now() - new Date(it.savedAt || it.addedAt).getTime() > days * 864e5) return false;
  }
  if (f.q) {
    const hay = `${text(it)} ${it.author} ${it.topic} ${colsOf(it).join(' ')}`.toLowerCase();
    if (!f.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

// ---------- Vista ----------
const chip = (k, v, label, n, extra = '') => `<button class="chip ${st.f[k] === v ? 'on' : ''}" data-sv-filter="${k}" data-v="${esc(v)}" ${extra}>${label}${n != null ? `<span>${n}</span>` : ''}</button>`;
const areaColor = (name) => st.topics.find((t) => t.name === name)?.color || '#9a948a';

// "7 dic 2024": la fecha en que el autor lo subió a su perfil.
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const dateTip = (it) => [it.publishedAt && 'Subido el ' + fmtDate(it.publishedAt), it.savedAt && 'Guardado el ' + fmtDate(it.savedAt)].filter(Boolean).join(' · ');
function card(it) {
  const lib = inLibrary(it);
  const img = it.thumb ? `<img src="${esc(it.thumb)}" alt="" loading="lazy">` : `<span class="sv-ph">${icon(it.source)}${it.status === 'fail' ? `<small title="${esc(it.error || '')}">Sin vista previa</small>` : ''}</span>`;
  const state = it.status === 'pending' ? '<em class="sv-loading">Cargando…</em>' : it.status === 'fail' && it.thumb ? `<em class="sv-fail" title="${esc(it.error || '')}">Sin vista previa</em>` : '';
  return `<article class="sv-card ${it.seen ? 'seen' : ''}" data-sv-open="${it.id}" tabindex="0" role="button" aria-label="${esc((it.author ? '@' + it.author + ': ' : '') + text(it).slice(0, 80))}">
    <div class="sv-thumb">${img}<span class="sv-src ${it.source}" title="${SOURCES[it.source]}">${icon(it.source)}</span>
      ${it.fav ? `<span class="sv-fav">${icon('heart')}</span>` : ''}${it.seen ? `<span class="sv-seen">${icon('check')}</span>` : ''}${it.file ? `<span class="sv-dl" title="Descargado">${icon('download')}</span>` : ''}${lib ? '<span class="sv-inlib">En tu biblioteca</span>' : ''}</div>
    <div class="sv-body">
      <div class="sv-author">${it.author ? '@' + esc(it.author) : esc(KINDS[it.kind] || '')}${state}</div>
      <p>${esc(text(it).slice(0, 160)) || '<span class="muted">Sin texto</span>'}</p>
      <div class="sv-meta">${it.topic ? `<span class="sv-topic" style="--c:${areaColor(it.topic)}">${esc(it.topic)}</span>` : ''}${colTag(it)}<span class="grow"></span>${it.publishedAt ? `<time title="${esc(dateTip(it))}">${icon('upload')}${fmtDate(it.publishedAt)}</time>` : ''}</div>
    </div></article>`;
}

export function cards(items) {
  libIndex = S.urlIndex();
  return items.map(card).join('');
}

export function savedView() {
  const items = st.items;
  libIndex = S.urlIndex();
  const head = `<div class="page-head sv-head"><div class="titles"><h1>Guardados</h1><p>Lo que te guardas de Instagram, YouTube y Facebook${items ? ` · ${items.length} enlaces` : ''}. Va aparte de tu biblioteca.</p></div>
    <div class="sv-actions edit-only">
      ${st.cls ? `<button class="btn" data-sv="stop"><span class="spin"></span> ${st.cls.stop ? 'Deteniendo…' : `Clasificando ${st.cls.done} de ${st.cls.total} · Detener`}</button>` : items && toClassify().length ? `<button class="btn" data-sv="classify" ${st.busy ? 'disabled' : ''}>${icon('sparkle')} Clasificar con Geni (${toClassify().length})</button>` : ''}
      <button class="btn primary" data-sv="import" ${st.busy ? 'disabled' : ''}>${icon('upload')} ${st.busy === 'import' ? 'Importando…' : 'Importar'}</button></div></div>`;
  if (!items) return { title: 'Guardados', crumbs: [{ label: 'Guardados' }], html: head + '<p class="muted">Cargando…</p>' };
  if (!items.length) {
    return {
      title: 'Guardados',
      crumbs: [{ label: 'Guardados' }],
      html: head + `<div class="box sv-empty">${icon('bookmark')}<h2>Trae tus enlaces guardados</h2>
        <p><b>Chat de WhatsApp contigo mismo:</b> en el chat → ⋯ → Más → Exportar chat → <i>Sin archivos</i>. Importa el .zip.</p>
        <p><b>Guardados de Instagram:</b> Centro de cuentas → Tu información y permisos → Descargar tu información → solo <i>Publicaciones guardadas</i>, formato <i>JSON</i>. Importa el .zip que te llega.</p></div>`,
    };
  }
  const count = (k, v) => items.filter((x) => (k === 'source' ? x.source === v : k === 'topic' ? (v === '__none' ? !x.topic : x.topic === v) : true) && matches(x, k)).length;
  // Todos tus temas (también los nuevos sin enlaces todavía), "Otros" al final.
  const topics = [...new Set([...st.topics.map((t) => t.name), ...items.map((x) => x.topic).filter(Boolean)])].sort((a, b) => (a === 'Otros') - (b === 'Otros') || a.localeCompare(b));
  const authors = Object.entries(items.reduce((m, x) => (x.author && (m[x.author] = (m[x.author] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const cols = [...new Set(items.flatMap(colsOf))].sort();
  const years = [...new Set(items.map((x) => (x.publishedAt || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const sel = (k, opts, all) => `<select class="select sv-sel ${st.f[k] ? 'on' : ''}" data-sv-sel="${k}"><option value="">${all}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${st.f[k] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const more = `<div class="sv-more">
    ${sel('author', authors.map(([a, n]) => [a, `@${a} (${n})`]), 'Todos los autores')}
    ${sel('when', [['week', 'Última semana'], ['month', 'Último mes'], ['quarter', 'Últimos 3 meses']], 'Cualquier fecha')}
    ${cols.length ? sel('collection', cols.map((c) => [c, c]), 'Todas las colecciones') : ''}
    ${years.length ? sel('year', years.map((y) => [y, `Subido en ${y}`]), 'Subido cualquier año') : ''}
    <select class="select sv-sel" data-sv-sort title="Orden">${[['saved', 'Guardados recientes'], ['new', 'Subidos más recientes'], ['old', 'Subidos más antiguos']].map(([v, l]) => `<option value="${v}" ${st.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    ${S.session().local ? `<button class="link-btn" data-sv="dldir" title="Dónde se guardan los videos descargados">${icon('folder')} Carpeta de descargas</button>` : ''}
    ${Object.values(st.f).some(Boolean) ? `<button class="link-btn" data-sv="clear">${icon('x')} Quitar filtros</button>` : ''}</div>`;
  // Se dibujan de a 120 para que la pestaña abra rápido aunque haya miles; al cambiar un filtro se vuelve a empezar.
  const sig = JSON.stringify(st.f) + st.sort;
  if (sig !== st.sig) {
    st.sig = sig;
    st.limit = PAGE;
  }
  const saved = (x) => String(x.savedAt || x.addedAt);
  // Los que no tienen fecha de subida (Facebook) van al final.
  const pub = (x) => x.publishedAt || (st.sort === 'old' ? '9' : '0');
  const order = { saved: (a, b) => saved(b).localeCompare(saved(a)), new: (a, b) => pub(b).localeCompare(pub(a)), old: (a, b) => pub(a).localeCompare(pub(b)) }[st.sort] || ((a, b) => saved(b).localeCompare(saved(a)));
  const shown = items.filter((x) => matches(x)).sort(order);
  const filters = `<div class="sv-filters box">
    <label class="sv-search">${icon('search')}<input data-sv-q placeholder="Buscar en el texto, autor o tema…" value="${esc(st.f.q)}"></label>
    <div class="chips">${chip('source', '', 'Todo', items.filter((x) => matches(x, 'source')).length)}${Object.entries(SOURCES).map(([k, n]) => (items.some((x) => x.source === k) ? chip('source', k, icon(k) + n, count('source', k)) : '')).join('')}
      <span class="sv-sep"></span>${chip('state', 'unseen', 'Por ver')}${chip('state', 'fav', icon('heart') + 'Favoritos')}</div>
    <div class="chips sv-topics">${chip('topic', '', 'Todos los temas')}${topics.map((t) => chip('topic', t, `<span class="dot" style="background:${areaColor(t)}"></span>${esc(t)}`, count('topic', t))).join('')}${items.some((x) => !x.topic) ? chip('topic', '__none', 'Sin tema', count('topic', '__none')) : ''}
      <button class="chip tp-newchip edit-only" data-sv="new-topic">${icon('plus')} Nuevo tema</button>
      <button class="link-btn edit-only" data-sv="topics">${icon('pencil')} Editar temas</button></div>
    ${more}
    ${st.pending ? `<div class="sv-progress"><span class="spin"></span> Trayendo texto y miniatura de ${st.pending} enlace${st.pending === 1 ? '' : 's'}…</div>` : ''}
  </div>`;
  return {
    title: 'Guardados',
    crumbs: [{ label: 'Guardados' }],
    html:
      head +
      filters +
      (shown.length
        ? `<div class="sv-grid">${shown.slice(0, st.limit).map(card).join('')}</div>` +
          (shown.length > st.limit ? `<div class="sv-pager"><button class="btn" data-sv="more">Ver más</button><span class="muted">Mostrando ${st.limit} de ${shown.length}</span></div>` : '')
        : '<p class="muted sv-none">No hay enlaces con estos filtros.</p>'),
  };
}

// ---------- Ventana: se reproduce aquí ----------
function embedOf(it) {
  if (it.source === 'instagram' && it.kind !== 'profile') return `https://www.instagram.com/${it.kind === 'post' ? 'p' : 'reel'}/${it.key.slice(3)}/embed/captioned/`;
  if (it.source === 'youtube') return `https://www.youtube-nocookie.com/embed/${it.key.slice(3)}?rel=0`;
  if (it.source === 'facebook') return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(it.page || it.url)}&show_text=false`;
  return '';
}

// En el celular solo se avisa que ya está descargado: la carpeta se abre en el PC.
const fileBtn = (it) => (S.session().local ? `<button class="btn on" data-svm="reveal" title="${esc(it.file)}">${icon('folder')} Descargado · Mostrar en carpeta</button>` : `<span class="btn on">${icon('check')} Descargado en el PC</span>`);

async function update(it, fields) {
  const before = Object.fromEntries(Object.keys(fields).map((k) => [k, it[k]]));
  Object.assign(it, fields);
  try {
    await S.api('/api/saved/update?' + libQ(), { method: 'POST', body: { id: it.id, ...fields } });
  } catch (e) {
    Object.assign(it, before); // no se guardó: no se muestra como si sí
    toast(e.message, 'error');
  }
}

// `list` son los ids de su cursito: con ella aparece el botón Siguiente.
export function openItem(it, list = []) {
  // Abrirlo cuenta como visto (se puede desmarcar en la ventana).
  if (S.canEdit() && !it.seen) update(it, { seen: true }).then(() => app.render());
  const emb = embedOf(it);
  libIndex = S.urlIndex();
  const lib = inLibrary(it);
  const topics = st.topics.map((t) => t.name);
  const edit = S.canEdit();
  const next = st.items.find((x) => x.id === list[list.indexOf(it.id) + 1]);
  const cuOptions = edit ? cursito.options(it) : '';
  const m = openModal({
    title: it.author ? '@' + it.author : SOURCES[it.source],
    wide: true,
    cls: 'sv-modal',
    body: `<div class="sv-view ${it.source}">
      <div class="sv-player">${emb ? `<iframe src="${esc(emb)}" allow="autoplay; encrypted-media; picture-in-picture; clipboard-write" allowfullscreen loading="lazy"></iframe>` : `<div class="sv-ph big">${icon(it.source)}</div>`}</div>
      <div class="sv-side">
        <div class="sv-tags"><span class="sv-src-l ${it.source}">${icon(it.source)} ${SOURCES[it.source]} · ${KINDS[it.kind] || ''}</span>${colTag(it)}${lib ? `<a class="sv-inlib" href="#/item/${lib.id}" data-close>En tu biblioteca</a>` : ''}</div>
        ${dateTip(it) ? `<p class="sv-dates">${esc(dateTip(it))}</p>` : ''}
        <div class="sv-caption">${esc(text(it)) || '<span class="muted">Sin texto.</span>'}</div>
        ${ownNote(it) ? `<p class="sv-note"><b>Tu nota:</b> ${esc(ownNote(it))}</p>` : ''}
        ${edit ? `<label class="st-f"><span>Tema</span><select class="select" data-svm="topic"><option value="">Sin tema</option>${topics.map((t) => `<option ${t === it.topic ? 'selected' : ''}>${esc(t)}</option>`).join('')}<option value="__new">＋ Nuevo tema…</option></select></label>` : ''}
        ${cuOptions ? `<label class="st-f"><span>Cursito</span><select class="select" data-svm="cursito">${cuOptions}</select></label>` : ''}
        <div class="sv-btns">
          ${next ? `<button class="btn primary" data-svm="next">${icon('arrow')} Siguiente (${list.indexOf(it.id) + 2} de ${list.length})</button>` : ''}
          <a class="btn" href="${esc(it.page || it.url)}" target="_blank" rel="noopener">${icon('external')} Abrir en ${SOURCES[it.source]}</a>
          ${edit ? `<button class="btn ${it.seen ? 'on' : ''}" data-svm="seen">${icon('check')} ${it.seen ? 'Visto' : 'Marcar visto'}</button>
          <button class="btn ${it.fav ? 'on' : ''}" data-svm="fav">${icon('heart')} ${it.fav ? 'Favorito' : 'Favorito'}</button>
          ${it.kind === 'profile' ? '' : it.file ? fileBtn(it) : `<button class="btn" data-svm="download">${icon('download')} Descargar video</button>`}
          ${lib ? '' : `<button class="btn" data-svm="move">${icon('inbox')} Pasar a la biblioteca</button>`}
          ${it.status === 'fail' ? `<button class="btn" data-svm="refresh">${icon('download')} Reintentar vista previa</button>` : ''}
          <button class="btn danger" data-svm="drop">${icon('trash')} Quitar</button>` : ''}
        </div>
      </div></div>`,
  });
  m.el.addEventListener('change', (e) => {
    if (e.target.dataset.svm === 'cursito') {
      const sel = e.target;
      return cursito.set(it, sel.value).then(() => (sel.innerHTML = cursito.options(it)));
    }
    if (e.target.dataset.svm !== 'topic') return;
    const sel = e.target;
    if (sel.value === '__new') {
      sel.value = it.topic || '';
      // Se crea el tema y se le pone a este enlace.
      return newTopic(async (name) => {
        await update(it, { topic: name });
        const o = document.createElement('option');
        o.textContent = name;
        sel.insertBefore(o, sel.querySelector('[value="__new"]'));
        sel.value = name;
      });
    }
    update(it, { topic: sel.value }).then(() => app.render());
  });
  m.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-svm]');
    if (!b) return;
    const a = b.dataset.svm;
    if (a === 'next') {
      m.close();
      return openItem(next, list);
    }
    if (a === 'download') {
      b.disabled = true;
      b.innerHTML = '<span class="spin"></span> Descargando…';
      try {
        const d = await S.api('/api/saved/download?' + libQ(), { method: 'POST', body: { id: it.id } });
        Object.assign(it, d.item);
        b.outerHTML = fileBtn(it);
        toast('Video descargado en ' + it.file);
        app.render();
      } catch (err) {
        b.disabled = false;
        b.innerHTML = `${icon('download')} Descargar video`;
        toast(err.message, 'error');
      }
    }
    if (a === 'reveal') S.api('/api/saved/reveal?' + libQ(), { method: 'POST', body: { id: it.id } }).catch((err) => toast(err.message, 'error'));
    if (a === 'seen' || a === 'fav') {
      await update(it, { [a]: !it[a] });
      b.classList.toggle('on', it[a]);
      b.lastChild.textContent = a === 'seen' ? (it.seen ? ' Visto' : ' Marcar visto') : ' Favorito';
      app.render();
    }
    if (a === 'refresh') {
      await update(it, { refresh: true, status: 'pending' });
      m.close();
      st.pending++;
      load().then(app.render);
    }
    if (a === 'move') {
      // Pasa a Sin organizar de la biblioteca; desde ahí lo ubicas en un curso.
      const first = text(it).split('\n').find((l) => l.trim()) || '';
      const v = S.addVideo({
        url: it.page || it.url,
        title: first.slice(0, 140) || (it.author ? '@' + it.author : SOURCES[it.source]),
        channel: it.author || '',
        platform: SOURCES[it.source],
        description: text(it),
        thumbnail: it.thumb || '',
        tags: it.topic && it.topic !== 'Otros' ? [it.topic.toLowerCase()] : [],
      });
      if (it.source === 'youtube') S.enqueueMeta(v.id);
      S.commit();
      await update(it, { movedId: v.id });
      toast('Pasado a Sin organizar');
      m.close();
      app.render();
    }
    if (a === 'drop') {
      if (!(await confirmModal(`Se quita de Guardados (no borra nada en Instagram, YouTube ni Facebook).${it.file ? ' El video que descargaste se queda en su carpeta.' : ''}`, { title: '¿Quitar este enlace?', ok: 'Quitar' }))) return;
      try {
        await S.api('/api/saved/drop?' + libQ(), { method: 'POST', body: { id: it.id } });
      } catch (err) {
        return toast(err.message, 'error');
      }
      st.items = st.items.filter((x) => x.id !== it.id);
      m.close();
      app.render();
    }
  });
}

// ---------- Carpeta de descargas ----------
async function downloadFolder() {
  let cur = '';
  try {
    cur = (await S.api('/api/saved/settings?' + libQ())).downloadDir;
  } catch {}
  const m = openModal({
    title: 'Carpeta de descargas',
    cls: 'tp-modal tp-quick',
        body: `<p class="muted">Los videos que descargues desde Guardados quedan aquí, en una carpeta por tema ("Sin tema" si aún no tiene). Si cambias el tema, el video se mueve solo.</p>
      <input class="input" data-dd="dir" value="${esc(cur)}" placeholder="D:\\Videos\\Guardados">`,
    footer: `<button class="btn" data-dd="open">${icon('folder')} Abrir carpeta</button><span class="grow"></span><button class="btn" data-close>Cancelar</button><button class="btn primary" data-dd="save">Guardar</button>`,
  });
  m.el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-dd]')?.dataset.dd;
    if (a === 'open') S.api('/api/saved/reveal?' + libQ(), { method: 'POST', body: {} }).catch((err) => toast(err.message, 'error'));
    if (a === 'save') {
      try {
        const d = await S.api('/api/saved/settings?' + libQ(), { method: 'POST', body: { downloadDir: m.el.querySelector('[data-dd="dir"]').value } });
        m.close();
        toast('Las descargas irán a ' + d.downloadDir);
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  });
}

// ---------- Editor de temas ----------
const PALETTE = ['#8b7cf6', '#4f9cf9', '#22b8cf', '#14b8a6', '#34c38f', '#84cc16', '#f5c542', '#f0a63a', '#fb8c4a', '#f26d5b', '#ef4f6f', '#e86bb8', '#c063e8', '#a0785a', '#64748b'];
// Crear un tema rápido (solo de Guardados: no toca las áreas de la biblioteca).
async function createTopic(name, color) {
  const topics = st.topics.map(({ name, color }) => ({ name, color }));
  const oi = topics.findIndex((t) => t.name === 'Otros');
  topics.splice(oi === -1 ? topics.length : oi, 0, { name, color });
  const d = await S.api('/api/saved/topics?' + libQ(), { method: 'POST', body: { topics, renames: [] } });
  st.topics = d.topics;
}
function newTopic(onDone) {
  let color = PALETTE[st.topics.length % PALETTE.length];
  const m = openModal({
    title: 'Nuevo tema',
    cls: 'tp-modal tp-quick',
    body: `<p class="muted">Solo para Guardados. Las áreas de tu biblioteca no cambian.</p>
      <input class="input" data-nt="name" placeholder="Viajes, Recetas, Carros…" maxlength="40">
      <div class="tp-colors">${PALETTE.map((c) => `<button class="tp-sw ${c === color ? 'on' : ''}" data-nt-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>`,
    footer: `<span class="grow"></span><button class="btn" data-close>Cancelar</button><button class="btn primary" data-nt="ok">Crear tema</button>`,
  });
  const inp = m.el.querySelector('[data-nt="name"]');
  setTimeout(() => inp.focus(), 50);
  const ok = async () => {
    const name = inp.value.trim();
    if (!name) return inp.focus();
    if (st.topics.some((t) => t.name.toLowerCase() === name.toLowerCase())) return toast('Ya tienes un tema con ese nombre', 'error');
    try {
      await createTopic(name, color);
      m.close();
      toast(`Tema "${name}" creado`);
      if (onDone) await onDone(name);
      app.render();
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  m.el.addEventListener('keydown', (e) => e.key === 'Enter' && e.target === inp && ok());
  m.el.addEventListener('click', (e) => {
    const sw = e.target.closest('[data-nt-c]');
    if (sw) {
      color = sw.dataset.ntC;
      m.el.querySelectorAll('.tp-sw').forEach((x) => x.classList.toggle('on', x === sw));
    }
    if (e.target.closest('[data-nt="ok"]')) ok();
  });
}
function topicsEditor() {
  const rows = st.topics.map((t) => ({ ...t, orig: t.name }));
  const used = (name) => (st.items || []).filter((x) => x.topic === name).length;
  const rowHtml = (t, i) => `<div class="tp-row" data-i="${i}"><input type="color" value="${esc(t.color)}" data-tp="color" title="Color"><input class="input" value="${esc(t.name)}" data-tp="name" maxlength="40"><small>${t.orig ? used(t.orig) : 0}</small><button class="btn-icon" data-tp="del" title="Borrar tema">${icon('trash')}</button></div>`;
  const m = openModal({
    title: 'Temas de Guardados',
    cls: 'tp-modal',
    body: `<p class="muted">Estos temas son solo de Guardados: crear, renombrar o borrar aquí no cambia las áreas de tu biblioteca. Si borras uno, sus enlaces quedan "Sin tema".</p>
      <div class="tp-list"></div>
      <div class="tp-add"><input class="input" data-tp="new" placeholder="Nuevo tema: Viajes, Negocios, Recetas…" maxlength="40"><button class="btn" data-tp="add">${icon('plus')} Agregar</button></div>
      <div class="tp-geni"><button class="btn" data-tp="suggest">${icon('sparkle')} Sugerir temas con Geni</button><span class="muted">Mira lo que quedó en "Otros" y propone temas nuevos.</span><div class="tp-sug"></div></div>`,
    footer: `<label class="tp-re"><input type="checkbox" data-tp="re" checked> Al guardar, que Geni reclasifique "Otros" y "Sin tema"</label><span class="grow"></span><button class="btn" data-close>Cancelar</button><button class="btn primary" data-tp="save">Guardar</button>`,
  });
  const list = m.el.querySelector('.tp-list');
  const paint = () => (list.innerHTML = rows.map(rowHtml).join(''));
  paint();
  const add = (name) => {
    name = String(name || '').trim();
    if (!name || rows.some((r) => r.name.toLowerCase() === name.toLowerCase())) return;
    // Los temas nuevos van antes de "Otros".
    const oi = rows.findIndex((r) => r.name === 'Otros');
    rows.splice(oi === -1 ? rows.length : oi, 0, { name, color: PALETTE[rows.length % PALETTE.length], orig: '' });
    paint();
  };
  m.el.addEventListener('input', (e) => {
    const row = e.target.closest('.tp-row');
    if (!row) return;
    rows[+row.dataset.i][e.target.dataset.tp] = e.target.value;
  });
  m.el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset.tp === 'new') {
      add(e.target.value);
      e.target.value = '';
    }
  });
  m.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-tp]');
    if (!b) return;
    const a = b.dataset.tp;
    if (a === 'del') {
      rows.splice(+b.closest('.tp-row').dataset.i, 1);
      paint();
    }
    if (a === 'add') {
      const i = m.el.querySelector('[data-tp="new"]');
      add(i.value);
      i.value = '';
    }
    if (a === 'sug') {
      add(b.dataset.name);
      b.remove();
    }
    if (a === 'suggest') {
      const box = m.el.querySelector('.tp-sug');
      b.disabled = true;
      box.innerHTML = '<span class="muted">Geni está leyendo tus guardados…</span>';
      try {
        const { suggestions } = await S.api('/api/saved/suggest?' + libQ(), { method: 'POST', body: {} });
        box.innerHTML = suggestions.length ? suggestions.map((s) => `<button class="tchip" data-tp="sug" data-name="${esc(s.name)}">${icon('plus')} ${esc(s.name)} <span>~${s.count}</span></button>`).join('') : '<span class="muted">No hay suficientes publicaciones en "Otros" para sugerir.</span>';
      } catch (err) {
        box.innerHTML = `<span class="sv-err">${esc(err.message)}</span>`;
      }
      b.disabled = false;
    }
    if (a === 'save') {
      const renames = rows.filter((r) => r.orig && r.orig !== r.name.trim()).map((r) => ({ from: r.orig, to: r.name.trim() }));
      try {
        const d = await S.api('/api/saved/topics?' + libQ(), { method: 'POST', body: { topics: rows.map(({ name, color }) => ({ name, color })), renames } });
        st.topics = d.topics;
        const re = m.el.querySelector('[data-tp="re"]').checked;
        m.close();
        await load();
        app.render();
        toast('Temas guardados');
        if (re) classify(eligible(true));
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  });
}

// ---------- Importar y clasificar ----------
async function importFile() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.zip,.txt,.json,.html,.htm';
  inp.onchange = async () => {
    const f = inp.files[0];
    if (!f) return;
    st.busy = 'import';
    app.render();
    try {
      const headers = { 'x-genial-learn': '1' };
      try {
        const pin = sessionStorage.getItem('gl-pin');
        if (pin) headers['x-pin'] = pin;
      } catch {}
      const r = await fetch(`/api/saved/import?${libQ()}&name=${encodeURIComponent(f.name)}`, { method: 'POST', headers, body: f });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo importar');
      const parts = Object.entries(d.bySource || {}).map(([k, n]) => `${n} de ${SOURCES[k]}`);
      toast(d.added ? `${d.added} enlaces nuevos (${parts.join(', ')})${d.merged ? ` · ${d.merged} ya estaban` : ''}` : d.found ? 'Todos esos enlaces ya estaban en Guardados.' : 'No encontré enlaces de Instagram, YouTube ni Facebook en ese archivo.');
      await load();
    } catch (e) {
      toast(e.message, 'error');
    }
    st.busy = '';
    app.render();
  };
  inp.click();
}

// Lo que Geni puede clasificar: con texto y sin tema (o también "Otros").
const eligible = (otros = false) => (st.items || []).filter((x) => x.status !== 'pending' && text(x) && (!x.topic || (otros && x.topic === 'Otros')));
// Solo lo que se está viendo: los filtros sirven para clasificar por partes.
const toClassify = () => eligible(st.f.topic === 'Otros').filter((x) => matches(x));

const BATCH = 30;
async function classify(list) {
  if (st.cls) return;
  if (!list.length) return toast('No hay enlaces con texto para clasificar.');
  const calls = Math.ceil(list.length / BATCH);
  const ok = await confirmModal(`Geni leerá <strong>${list.length} enlace${list.length === 1 ? '' : 's'}</strong> en ${calls} consulta${calls === 1 ? '' : 's'} a tu proveedor de IA (gasta de tu cuota). Lo que se vaya clasificando queda guardado y puedes detenerlo cuando quieras.`, { title: 'Clasificar con Geni', ok: 'Clasificar', danger: false });
  if (!ok) return;
  const lib = libQ();
  const run = (st.cls = { done: 0, total: list.length, stop: false });
  let tagged = 0;
  let error = '';
  app.render();
  for (let i = 0; i < list.length && !run.stop; i += BATCH) {
    const batch = list.slice(i, i + BATCH);
    try {
      const { items } = await S.api('/api/saved/classify-batch?' + lib, { method: 'POST', body: { ids: batch.map((x) => x.id) } });
      const got = new Map(items.map((x) => [x.id, x.topic]));
      if (lib === libQ()) for (const x of st.items || []) if (got.has(x.id)) x.topic = got.get(x.id);
      tagged += items.length;
    } catch (e) {
      error = e.message;
      break;
    }
    run.done += batch.length;
    if (location.hash.startsWith('#/saved')) app.softRender();
  }
  st.cls = null;
  if (error) toast(`${tagged ? `Se clasificaron ${tagged} y se detuvo: ` : ''}${error}`, 'error');
  else toast(`Geni clasificó ${tagged} enlace${tagged === 1 ? '' : 's'}`);
  if (lib === libQ()) await load();
  if (location.hash.startsWith('#/saved')) app.softRender();
}

// ---------- Eventos ----------
let qTimer = null;
export function mountSaved() {
  document.addEventListener('click', (e) => {
    if (!location.hash.startsWith('#/saved') || e.target.closest('.modal-back')) return;
    const f = e.target.closest('[data-sv-filter]');
    if (f) {
      st.f[f.dataset.svFilter] = st.f[f.dataset.svFilter] === f.dataset.v ? '' : f.dataset.v;
      return app.render();
    }
    const o = e.target.closest('[data-sv-open]');
    if (o) {
      const it = st.items?.find((x) => x.id === o.dataset.svOpen);
      if (it) openItem(it);
      return;
    }
    const b = e.target.closest('[data-sv]');
    if (b?.dataset.sv === 'import') importFile();
    if (b?.dataset.sv === 'classify') classify(toClassify());
    if (b?.dataset.sv === 'stop' && st.cls) {
      st.cls.stop = true;
      app.render();
    }
    if (b?.dataset.sv === 'topics') topicsEditor();
    if (b?.dataset.sv === 'new-topic') newTopic();
    if (b?.dataset.sv === 'dldir') downloadFolder();
    if (b?.dataset.sv === 'more') {
      st.limit += PAGE;
      app.render();
    }
    if (b?.dataset.sv === 'clear') {
      for (const k of Object.keys(st.f)) st.f[k] = '';
      app.render();
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-sv-open]')) {
      e.preventDefault();
      e.target.click();
    }
  });
  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-sv-sort]') && location.hash.startsWith('#/saved')) {
      st.sort = e.target.value;
      return app.render();
    }
    const s = e.target.closest('[data-sv-sel]');
    if (!s || !location.hash.startsWith('#/saved')) return;
    st.f[s.dataset.svSel] = s.value;
    app.render();
  });
  document.addEventListener('input', (e) => {
    if (!e.target.matches('[data-sv-q]')) return;
    st.f.q = e.target.value.trim();
    clearTimeout(qTimer);
    qTimer = setTimeout(() => {
      app.render();
      const i = $('[data-sv-q]');
      if (i) {
        i.focus();
        i.setSelectionRange(i.value.length, i.value.length);
      }
    }, 250);
  });
}

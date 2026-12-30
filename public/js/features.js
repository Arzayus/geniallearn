// Agregar enlaces, importar favoritos, buscador global y exportación.
import { $, $$, esc, icon, uid, norm, debounce, extractUrls, youtubeId, isVideoUrl, hostOf, urlKey, fmtTime, parseTime, download, readFile, today } from './util.js';
import * as S from './store.js';
import { openModal, confirmModal, toast } from './ui.js';
import { views, courseOptions, mini, kindOf, videoCard, pageRow } from './views.js';
import { pendingSquare } from './cursitos.js';
import { looksLikeQuestion, inlineAsk, mascot } from './geni.js';

let app = { render() {}, route: () => ({}) };
export const setApp = (a) => (app = a);

// Temas que se sugieren aunque todavía no existan como etiqueta.
const SEED_TOPICS = ['flow', 'higgsfield', 'claude', 'gemini', 'chatgpt', 'elementor', 'wordpress', 'antigravity', 'after effects', 'premiere', 'davinci', 'figma', 'spline', 'gsap', 'seedance', 'kling', 'veo', 'notebooklm', 'n8n', 'framer', 'webflow', 'blender', 'midjourney', 'elevenlabs', 'vox', 'mcp'];

export function topicCandidates() {
  return [...new Set([...S.allTags().map(([t]) => t), ...SEED_TOPICS])];
}

// Temas cuyo nombre aparece en el texto.
export function detectTopics(text) {
  const n = ' ' + norm(text).replace(/[^a-z0-9]+/g, ' ') + ' ';
  return topicCandidates().filter((t) => n.includes(' ' + norm(t).replace(/[^a-z0-9]+/g, ' ').trim() + ' '));
}

// ---------- Agregar enlaces ----------

export function openAddModal({ text = '', title = '', popup = false } = {}) {
  if (!S.canEdit()) return toast('Solo lectura. Ingresa el PIN para editar.', 'error');
  const r = app.route();
  let dest = sessionStorage.getItem('gl-last-dest') || '__inbox';
  let here = null; // curso abierto, si lo hay
  if (r.view === 'course') here = S.course(r.id);
  if (r.view === 'item') here = S.course(S.video(r.id)?.courseId);
  if (here) dest = 'course:' + here.id;
  if (dest.startsWith('area:') && !S.area(dest.slice(5))) dest = '__inbox';
  const tile = (value, name, sub, color, ic, cls = '') =>
    `<button type="button" class="dest-tile ${cls} ${dest === value ? 'on' : ''}" data-dest="${esc(value)}" style="--c:${color}"><span class="dt-ic">${icon(ic)}</span><span class="dt-check">${icon('check')}</span><span class="dt-name">${esc(name)}</span>${sub ? `<span class="dt-sub">${esc(sub)}</span>` : ''}</button>`;
  const destTiles = () =>
    (here ? tile('course:' + here.id, here.name, 'Este curso', S.area(here.areaId)?.color || '#8b8578', 'folder') : '') +
    S.areas().map((a) => tile('area:' + a.id, a.name, '', a.color, a.icon || 'folder')).join('') +
    tile('__inbox', 'Sin organizar', 'Lo ordeno después', '#8b8578', 'inbox', 'neutral');
  const destOptions = () =>
    (here ? `<option value="course:${here.id}" ${dest === 'course:' + here.id ? 'selected' : ''}>Este curso: ${esc(here.name)}</option>` : '') +
    S.areas().map((a) => `<option value="area:${a.id}" ${dest === 'area:' + a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('') +
    `<option value="__inbox" ${dest === '__inbox' ? 'selected' : ''}>Sin organizar</option>`;

  const items = new Map(); // url -> { meta, title, kind, tags:Set, loading }
  const m = openModal({
    title: 'Agregar enlace',
    wide: true,
    cls: 'add-modal',
    body: `
      <label class="add-url">${icon('link')}<textarea id="add-urls" rows="1" placeholder="Pega aquí el enlace del video o la página (puedes pegar varios, uno por línea)">${esc(text)}</textarea></label>
      <div class="add-prev" id="add-prev"></div>
      <div class="add-box"><div class="add-box-head">${icon('folder')} Guardar en</div>
      <div class="field" style="margin:0"><input type="hidden" id="add-dest" value="${esc(dest)}"><div class="dest-tiles">${destTiles()}</div>
        <input type="hidden" id="add-course" value=""><div class="course-pick" id="add-courses"></div></div></div>
      <p class="hint">Consejo: con Genial Learn abierto, pega un enlace con <kbd>Ctrl V</kbd> en cualquier parte y se abre esta ventana.</p>`,
    footer: `<span class="hint" id="add-count"></span><span class="grow"></span><button class="btn" data-close>Cancelar</button><button class="btn primary" id="add-ok" disabled>Guardar</button>`,
  });
  const el = m.el;
  const baseClose = m.close;
  m.close = () => {
    baseClose();
    if (libChanged && !popup) app.render();
  };
  const ta = $('#add-urls', el);
  const prev = $('#add-prev', el);
  const destSel = $('#add-dest', el);
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-dest]');
    if (!t) return;
    destSel.value = t.dataset.dest;
    el.querySelectorAll('.dest-tile').forEach((x) => x.classList.toggle('on', x === t));
    renderCourses();
  });

  // Cursos del área elegida: el último usado en esa área, o el primero.
  const courseInp = $('#add-course', el);
  const coursesBox = $('#add-courses', el);
  function renderCourses() {
    const choice = destSel.value;
    if (!choice.startsWith('area:')) {
      coursesBox.innerHTML = '';
      courseInp.value = '';
      return;
    }
    const areaId = choice.slice(5);
    const cs = S.courses(areaId).filter((c) => norm(c.name) !== 'general');
    const last = sessionStorage.getItem('gl-last-course-' + areaId);
    let sel = courseInp.dataset.area === areaId ? courseInp.value : '';
    if (!sel) sel = cs.some((c) => c.id === last) ? last : cs[0]?.id || 'general';
    courseInp.value = sel;
    courseInp.dataset.area = areaId;
    const chip = (val, label, extra = '') => `<button type="button" class="cp-chip ${extra} ${sel === val ? 'on' : ''}" data-course="${val}">${label}</button>`;
    coursesBox.innerHTML = `<div class="cp-head">Curso</div><div class="cp-list">${cs.map((c) => chip(c.id, esc(c.name))).join('')}${chip('general', 'General', 'muted')}${chip('__new', '+ Nuevo curso', 'new')}</div>
      <input class="input cp-new" id="add-new-course" placeholder="Nombre del curso nuevo" ${sel === '__new' ? '' : 'hidden'}>`;
    if (sel === '__new') setTimeout(() => $('#add-new-course', el)?.focus(), 0);
  }
  coursesBox.addEventListener('click', (e) => {
    const c = e.target.closest('[data-course]');
    if (!c) return;
    courseInp.value = c.dataset.course;
    renderCourses();
  });
  renderCourses();

  const libChanged = false;

  const urls = () => extractUrls(ta.value);

  function itemHtml(url) {
    const it = items.get(url);
    const dup = S.findByUrl(url);
    const dupCourse = dup && S.course(dup.courseId);
    const fake = { url, thumbnail: it.meta?.thumbnail || '', thumbnailRemote: it.meta?.thumbnailRemote || '', kind: it.kind, courseId: null };
    const topics = [...new Set([...it.detected, ...it.tags])];
    return `<div class="add-item" data-url="${esc(url)}">
      <div class="add-main">
        <div class="mini">${mini(fake)}${it.loading ? '<span class="add-loading"><span class="spin"></span></span>' : ''}</div>
        <div class="txt">
          <span class="add-plat">${esc(it.meta?.platform || hostOf(url))}</span>
          <textarea class="t" data-k="title" rows="2" placeholder="${it.loading ? 'Buscando título...' : esc(hostOf(url))}">${esc(it.title)}</textarea>
          <span class="s">${esc([it.meta?.channel, it.meta?.duration ? fmtTime(it.meta.duration).replace(/^00:/, '0:') : ''].filter(Boolean).join(' · '))}</span>
          ${dup ? `<span class="warn">Ya lo tienes guardado en ${esc(dupCourse ? dupCourse.name : 'Sin organizar')}. <a href="#/item/${dup.id}" data-close style="text-decoration:underline">Abrir</a></span>` : ''}
          <div class="seg" style="align-self:flex-start"><button type="button" data-kind="video" class="${it.kind === 'video' ? 'on' : ''}">${icon('play')} Video</button><button type="button" data-kind="page" class="${it.kind === 'page' ? 'on' : ''}">${icon('web')} Página</button></div>
        </div>
      </div>
      <div class="add-boxes">
        <div class="add-box"><div class="add-box-head">${icon('tag')} Temas</div>
          <div class="topic-pick">${topics.map((t) => `<button type="button" class="tchip ${it.tags.has(t) ? 'on' : ''}" data-topic="${esc(t)}">#${esc(t)}</button>`).join('')}<input class="tchip-in" data-k="newtag" placeholder="+ tema"></div></div>
        <div class="add-box"><div class="add-box-head">${icon('file')} Resumen</div>
          <textarea class="add-notes" data-k="notes" placeholder="De qué trata el video. Pega aquí el resumen de Gemini (opcional).">${esc(it.notes || '')}</textarea></div>
      </div>
    </div>`;
  }

  function renderPrev() {
    const list = urls();
    // Conserva el foco y el cursor si se redibuja mientras escribes.
    const a = document.activeElement;
    const keep = a && prev.contains(a) && a.dataset.k ? { url: a.closest('.add-item')?.dataset.url, k: a.dataset.k, s: a.selectionStart, e: a.selectionEnd } : null;
    prev.innerHTML = list.map(itemHtml).join('');
    if (keep) {
      const box = [...prev.querySelectorAll('.add-item')].find((b) => b.dataset.url === keep.url);
      const f = box?.querySelector(`[data-k="${keep.k}"]`);
      if (f) {
        f.focus();
        try {
          f.setSelectionRange(keep.s, keep.e);
        } catch {}
      }
    }
    const fresh = list.filter((u) => !S.findByUrl(u));
    $('#add-ok', el).disabled = !list.length;
    $('#add-ok', el).textContent = list.length > 1 ? `Guardar ${list.length}` : 'Guardar';
    $('#add-count', el).textContent = list.length && fresh.length < list.length ? `${list.length - fresh.length} ya guardado(s)` : '';
  }

  function sync() {
    for (const url of urls()) {
      if (items.has(url)) continue;
      const it = { meta: null, title: '', kind: isVideoUrl(url) ? 'video' : 'page', tags: new Set(), detected: [], loading: true };
      if (title && urls().length === 1) it.title = title;
      items.set(url, it);
      S.getMeta(url).then((meta) => {
        it.loading = false;
        it.meta = meta;
        if (meta?.title && !it.edited) it.title = meta.title;
        it.detected = detectTopics([it.title, meta?.description, meta?.channel].join(' '));
        if (!it.touchedTags) it.detected.forEach((t) => it.tags.add(t));
        renderPrev();
      });
    }
    renderPrev();
  }
  ta.addEventListener('input', debounce(sync, 300));
  if (text) sync();

  prev.addEventListener('input', (e) => {
    const box = e.target.closest('.add-item');
    if (!box) return;
    const it = items.get(box.dataset.url);
    if (e.target.dataset.k === 'title') {
      it.title = e.target.value;
      it.edited = true;
    }
    if (e.target.dataset.k === 'notes') it.notes = e.target.value;
  });
  prev.addEventListener('keydown', (e) => {
    if (e.target.dataset.k === 'title' && e.key === 'Enter') return e.preventDefault();
    if (e.target.dataset.k !== 'newtag' || (e.key !== 'Enter' && e.key !== ',')) return;
    e.preventDefault();
    const it = items.get(e.target.closest('.add-item').dataset.url);
    const t = cleanTag(e.target.value);
    if (t) {
      it.tags.add(t);
      it.touchedTags = true;
      renderPrev();
      $(`.add-item[data-url="${CSS.escape(e.target.closest('.add-item')?.dataset.url || '')}"] .tchip-in`, el)?.focus();
    }
  });
  prev.addEventListener('click', (e) => {
    const box = e.target.closest('.add-item');
    if (!box) return;
    const it = items.get(box.dataset.url);
    const k = e.target.closest('[data-kind]');
    if (k) {
      it.kind = k.dataset.kind;
      renderPrev();
    }
    const tp = e.target.closest('[data-topic]');
    if (tp) {
      it.touchedTags = true;
      it.tags.has(tp.dataset.topic) ? it.tags.delete(tp.dataset.topic) : it.tags.add(tp.dataset.topic);
      renderPrev();
    }
  });

  $('#add-ok', el).addEventListener('click', () => {
    const choice = destSel.value;
    let courseId = null;
    if (choice.startsWith('course:')) courseId = choice.slice(7);
    if (choice.startsWith('area:')) {
      const areaId = choice.slice(5);
      const pick = courseInp.value;
      if (pick === '__new') {
        const name = ($('#add-new-course', el)?.value || '').trim();
        if (!name) return $('#add-new-course', el)?.focus();
        courseId = S.addCourse({ areaId, name }).id;
      } else if (pick && pick !== 'general' && S.course(pick)) courseId = pick;
      else courseId = S.generalCourse(areaId).id;
      sessionStorage.setItem('gl-last-course-' + areaId, courseId);
    }
    const sectionId = null;
    const created = [];
    for (const url of urls()) {
      if (S.findByUrl(url)) continue;
      const it = items.get(url) || { tags: new Set(), kind: isVideoUrl(url) ? 'video' : 'page', title: '' };
      const v = S.addVideo({ url, courseId, sectionId, kind: it.kind, title: it.title || '', tags: [...it.tags] });
      if (it.meta) S.applyMeta(v, it.meta);
      else {
        v.autoTitle = !it.edited;
        v.needsMeta = true;
        S.enqueueMeta(v.id);
      }
      if (it.edited) v.title = it.title;
      if (it.notes?.trim()) v.notes = it.notes.trim();
      created.push(v);
    }
    if (!choice.startsWith('course:')) sessionStorage.setItem('gl-last-dest', choice);
    S.commit();
    m.close();
    const where = courseId ? [S.area(S.course(courseId).areaId)?.name, S.course(courseId).name].filter(Boolean).join(' › ') : 'Sin organizar';
    if (!created.length) return toast('Esos enlaces ya estaban guardados.');
    toast(created.length === 1 ? `Guardado en ${where}` : `${created.length} enlaces guardados en ${where}`);
    if (popup) return showPopupDone(where);
    if (libChanged && created.length > 1) location.hash = '#/';
    if (created.length === 1) location.hash = `#/item/${created[0].id}`;
    else app.render();
  });
}

export const cleanTag = (t) => norm(t).replace(/^#/, '').replace(/[,]/g, ' ').replace(/\s+/g, ' ').trim();

// Ventana abierta desde el botón de la barra de favoritos.
function showPopupDone(where) {
  document.body.innerHTML = `<div style="height:100vh;display:grid;place-items:center;text-align:center;font:15px var(--font);color:var(--text)">
    <div><div style="font-size:42px">✓</div><p>Guardado en <strong>${esc(where)}</strong></p><p style="color:var(--text-3);font-size:13px">Esta ventana se cerrará sola.</p></div></div>`;
  setTimeout(() => window.close(), 1100);
}

// ---------- Importar favoritos del navegador ----------

// Lee el HTML de favoritos (formato Netscape) -> [{ title, url, folder }]
function parseBookmarks(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out = [];
  const walk = (node, path) => {
    for (const el of node.children) {
      const tag = el.tagName;
      if (tag === 'DT') {
        const a = el.querySelector(':scope > a');
        const h3 = el.querySelector(':scope > h3');
        if (a && /^https?:/i.test(a.getAttribute('href') || '')) {
          out.push({ title: a.textContent.trim(), url: a.getAttribute('href'), folder: path.at(-1) || '' , path: path.join(' › ') });
        }
        if (h3) {
          let dl = el.querySelector(':scope > dl');
          if (!dl && el.nextElementSibling?.tagName === 'DL') dl = el.nextElementSibling;
          if (dl) walk(dl, [...path, h3.textContent.trim()]);
        } else walk(el, path);
      } else if (tag === 'DL' || tag === 'P') {
        walk(el, path);
      }
    }
  };
  walk(doc.body, []);
  // Las carpetas raíz del navegador no cuentan como curso.
  const roots = /^(barra de favoritos|bookmarks bar|favorites bar|barra de marcadores|otros favoritos|other bookmarks|favoritos|marcadores)$/i;
  for (const b of out) if (roots.test(b.folder)) b.folder = '';
  const seen = new Set();
  return out.filter((b) => {
    const k = urlKey(b.url);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export async function importBookmarksFile(file) {
  const all = parseBookmarks(await readFile(file));
  const fresh = all.filter((b) => !S.findByUrl(b.url));
  const yt = fresh.filter((b) => youtubeId(b.url));
  const others = fresh.filter((b) => !youtubeId(b.url));
  if (!fresh.length) return toast(all.length ? 'Todos esos enlaces ya están en tu biblioteca.' : 'No se encontraron enlaces en el archivo.');

  const ytFolders = [...new Set(yt.map((b) => b.folder))].filter(Boolean);
  const groups = new Map();
  others.forEach((b, i) => {
    const g = b.path || 'Sin carpeta';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push({ ...b, i });
  });
  const othersHtml = [...groups.entries()]
    .map(([g, list]) => `<div class="imp-group"><label class="imp-head"><input type="checkbox" data-group="${esc(g)}"> <strong>${esc(g)}</strong> <span class="hint">${list.length}</span></label>
      ${list.map((b) => `<label class="imp-row"><input type="checkbox" data-i="${b.i}" data-g="${esc(g)}"><span class="imp-t">${esc(b.title || hostOf(b.url))}</span><span class="hint">${esc(hostOf(b.url))}</span></label>`).join('')}</div>`)
    .join('');

  const m = openModal({
    title: 'Importar favoritos',
    wide: true,
    body: `
      <div class="imp-sum">${icon('play')}<div><strong>${yt.length} videos de YouTube</strong> se importarán automáticamente${all.length > fresh.length ? ` <span class="hint">(${all.length - fresh.length} ya estaban guardados)</span>` : ''}.</div></div>
      ${yt.length ? `<div class="field"><label>¿Dónde los pongo?</label>
        <select class="select" id="imp-mode">
          ${ytFolders.length ? `<option value="folders">Crear un curso por cada carpeta de favoritos (${ytFolders.length})</option>` : ''}
          <option value="inbox">Todos a Sin organizar (los ordeno después)</option>
        </select></div>
        <div class="field" id="imp-area-wrap" ${ytFolders.length ? '' : 'hidden'}><label>Área para los cursos nuevos</label><select class="select" id="imp-area">${S.areas().map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select>
        <span class="hint">Carpetas: ${ytFolders.map(esc).join(', ')}. Los que no están en ninguna carpeta van a Sin organizar.</span></div>` : ''}
      ${others.length ? `<div class="field"><label>Otros enlaces (${others.length}). Marca solo los que quieras guardar; los demás se ignoran.</label>
        <div class="imp-list">${othersHtml}</div></div>` : ''}`,
    footer: `<span class="hint" id="imp-count"></span><span class="grow"></span><button class="btn" data-close>Cancelar</button><button class="btn primary" id="imp-ok">Importar</button>`,
  });
  const el = m.el;
  const count = () => {
    const n = $$('input[data-i]:checked', el).length;
    $('#imp-count', el).textContent = `${yt.length} videos + ${n} páginas`;
  };
  count();
  $('#imp-mode', el)?.addEventListener('change', (e) => ($('#imp-area-wrap', el).hidden = e.target.value !== 'folders'));
  el.addEventListener('change', (e) => {
    if (e.target.dataset.group) $$(`input[data-g="${CSS.escape(e.target.dataset.group)}"]`, el).forEach((c) => (c.checked = e.target.checked));
    count();
  });
  $('#imp-ok', el).addEventListener('click', () => {
    const mode = $('#imp-mode', el)?.value || 'inbox';
    const areaId = $('#imp-area', el)?.value;
    const courseFor = new Map();
    const findCourse = (folder) => {
      if (mode !== 'folders' || !folder) return null;
      if (!courseFor.has(folder)) {
        const existing = S.allCourses().find((c) => c.areaId === areaId && norm(c.name) === norm(folder));
        courseFor.set(folder, (existing || S.addCourse({ name: folder, areaId })).id);
      }
      return courseFor.get(folder);
    };
    const add = (b, kind, courseId) => {
      const v = S.addVideo({ url: b.url, title: b.title, kind, courseId, autoTitle: true, needsMeta: true });
      S.enqueueMeta(v.id);
    };
    yt.forEach((b) => add(b, 'video', findCourse(b.folder)));
    const picked = $$('input[data-i]:checked', el).map((c) => others[Number(c.dataset.i)]);
    picked.forEach((b) => add(b, isVideoUrl(b.url) ? 'video' : 'page', courseFor.get(b.folder) || null));
    S.commit();
    m.close();
    toast(`Importados ${yt.length + picked.length} enlaces. Las miniaturas se van cargando.`);
    location.hash = mode === 'folders' && courseFor.size ? '#/library' : '#/inbox';
    app.render();
  });
}

// ---------- Buscador global ----------

// [['1', paso], ['1.1', subtarea], ...]
function flatSteps(list, prefix = '') {
  return (list || []).flatMap((s, i) => [[prefix + (i + 1), s], ...flatSteps(s.children, prefix + (i + 1) + '.')]);
}

function itemFields(v) {
  const f = [
    { label: 'Temas', text: v.tags.map((t) => '#' + t).join(' ') },
    { label: 'Resumen', text: v.notes },
    ...flatSteps(v.steps).map(([num, s]) => ({ label: `Paso ${num}`, text: s.text })),
    ...v.resources.filter((r) => r.type === 'prompt').map((r) => ({ label: 'Prompt' + (r.title ? ': ' + r.title : ''), text: r.content })),
    ...v.resources.filter((r) => r.type === 'link' || r.type === 'file').map((r) => ({ label: 'Recurso', text: `${r.title || ''} ${r.url || r.path || ''}` })),
    { label: 'Canal', text: v.channel },
    { label: 'Descripción', text: v.description },
    { label: 'Título original', text: v.titleOriginal },
    { label: 'Descripción original', text: v.descriptionOriginal },
  ];
  return f.filter((x) => x.text);
}

// Coincidencia: subcadena normal, o palabra completa cuando se pide "palabra exacta".
let exactMode = false;
// Las palabras (o la frase) de la última búsqueda, para resaltar los resultados igual.
let lastTokens = [];
// Escapa los caracteres especiales de una expresión regular (92 = barra invertida).
const BS = String.fromCharCode(92);
const escRe = (t) => [...t].map((ch) => ('.*+?^${}()|[]/' + BS).includes(ch) ? BS + ch : ch).join('');
// En una frase exacta, entre palabra y palabra puede haber espacios o signos ("hacer, todo").
const wordRe = (t, flags = '') => new RegExp('(^|[^a-z0-9])' + t.split(' ').map(escRe).join('[^a-z0-9]+') + '(?=$|[^a-z0-9])', flags);
function has(textN, t) {
  return exactMode ? wordRe(t).test(textN) : textN.includes(t);
}
// Coincidencia [posición, largo] (en palabra exacta salta las que son parte de otra palabra).
function matchAt(textN, t, from = 0) {
  if (!exactMode) {
    const i = textN.indexOf(t, from);
    return i < 0 ? null : [i, t.length];
  }
  const re = wordRe(t, 'g');
  re.lastIndex = from;
  const m = re.exec(textN);
  return m ? [m.index + m[1].length, m[0].length - m[1].length] : null;
}

function snippet(text, tokens) {
  const n = norm(text);
  let pos = -1;
  for (const t of tokens) {
    const m = matchAt(n, t);
    if (m) {
      pos = m[0];
      break;
    }
  }
  if (pos < 0) return '';
  const start = Math.max(0, pos - 40);
  const raw = (start ? '...' : '') + text.slice(start, pos + 90).replace(/\s+/g, ' ') + (pos + 90 < text.length ? '...' : '');
  return highlight(raw, tokens);
}

// Resalta coincidencias. norm() conserva la longitud de cada letra, así que los índices sirven en el texto original.
function highlight(text, tokens) {
  const marks = [];
  const n = norm(text);
  for (const t of tokens) {
    let m = matchAt(n, t);
    while (m) {
      marks.push([m[0], m[0] + m[1]]);
      m = matchAt(n, t, m[0] + m[1]);
    }
  }
  if (!marks.length) return esc(text);
  marks.sort((a, b) => a[0] - b[0]);
  let out = '';
  let last = 0;
  for (const [a, b] of marks) {
    if (a < last) continue;
    out += esc(text.slice(last, a)) + '<mark>' + esc(text.slice(a, b)) + '</mark>';
    last = b;
  }
  return out + esc(text.slice(last));
}

// El fragmento de la transcripción (original o traducido) que contiene más palabras buscadas.
function bestSegment(segs, tokens) {
  let best = null;
  let bestN = 0;
  for (let i = 0; i < segs.length; i++) {
    // Se mira también el fragmento siguiente: una idea suele quedar partida en dos.
    const own = norm(segs[i][1] + ' ' + (segs[i][2] || ''));
    const text = own + ' ' + norm(segs[i + 1] ? segs[i + 1][1] + ' ' + (segs[i + 1][2] || '') : '');
    // Vale el doble lo que está en la propia frase que lo que se completa con la siguiente.
    const n = tokens.filter((t) => has(own, t)).length * 2 + tokens.filter((t) => has(text, t)).length;
    if (n > bestN) {
      best = segs[i];
      bestN = n;
      if (n === tokens.length * 3) break;
    }
  }
  return best;
}

export function search(q, limit = 60, opts = {}) {
  // Palabra exacta: por opción, con un espacio al inicio o al final, o entre comillas.
  const raw = String(q || '');
  const quoted = raw.trim().length > 2 && raw.trim().startsWith('"') && raw.trim().endsWith('"');
  exactMode = Boolean(opts.exact) || raw !== raw.trim() || quoted;
  let tokens = norm(raw.split('"').join(' ')).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  // Con "palabra exacta", varias palabras se buscan como una frase tal cual, en ese orden.
  if (exactMode && tokens.length > 1) tokens = [tokens.join(' ')];
  lastTokens = tokens;
  const res = [];
  for (const c of S.db().courses) {
    const hay = norm(`${c.name} ${c.description} ${c.sections.map((s) => s.name).join(' ')}`);
    if (tokens.every((t) => has(hay, t))) res.push({ type: 'course', c, score: norm(c.name).includes(tokens.join(' ')) ? 30 : 15 });
  }
  const tindex = S.transcriptIndex();
  for (const v of S.db().videos) {
    const fields = itemFields(v);
    const titleN = norm(v.title + ' ' + v.url);
    const segs = tindex[v.id]?.seg || [];
    const spoken = segs.length ? norm(segs.map((s) => s[1] + ' ' + (s[2] || '')).join(' ')) : '';
    const hay = titleN + ' ' + fields.map((f) => norm(f.text)).join(' ') + ' ' + spoken;
    // Todas las palabras deben estar juntas en un mismo lugar: el título, un campo,
    // o una misma frase de la transcripción (con la siguiente, por si la idea quedó partida).
    const allIn = (txt) => tokens.every((t) => has(txt, t));
    const fieldAll = allIn(titleN) || fields.some((f) => allIn(norm(f.text)));
    let segAll = false;
    for (let i = 0; i < segs.length && !segAll; i++) {
      segAll = allIn(norm(segs[i][1] + ' ' + (segs[i][2] || '') + ' ' + (segs[i + 1] ? segs[i + 1][1] + ' ' + (segs[i + 1][2] || '') : '')));
    }
    if (!fieldAll && !segAll) continue;
    let score = 1;
    const inTitle = tokens.every((t) => has(titleN, t));
    if (inTitle) score += 20;
    // La frase tal cual (palabras seguidas) vale más.
    const phrase = tokens.join(' ');
    if (tokens.length > 1 && (titleN.includes(phrase) || fields.some((f) => norm(f.text).includes(phrase)))) score += 12;
    if (v.tags.some((t) => tokens.includes(norm(t)))) score += 15;
    // Primero lo que escribiste tú (temas, resumen, pasos, prompts, recursos), luego lo que se dice en el video.
    const own = fields.filter((f) => f.label !== 'Canal' && f.label !== 'Descripción' && !f.label.endsWith('original'));
    const rest = fields.filter((f) => !own.includes(f));
    let hit = null;
    if (!inTitle) {
      const f = own.find((x) => tokens.every((t) => has(norm(x.text), t)));
      if (f) hit = { label: f.label, html: snippet(f.text, tokens) };
      else {
        const seg = bestSegment(segs, tokens);
        if (seg) {
          hit = { label: 'Lo dice en ' + fmtTime(seg[0]), html: snippet(seg[2] && tokens.some((t) => has(norm(seg[2]), t)) ? seg[2] : seg[1], tokens), t: Math.max(0, Math.floor(seg[0]) - 2) };
          score += 5;
        } else {
          const g = rest.find((x) => tokens.every((t) => has(norm(x.text), t))) || [...own, ...rest].find((x) => tokens.some((t) => t.length > 3 && has(norm(x.text), t)));
          if (g) hit = { label: g.label, html: snippet(g.text, tokens) };
        }
      }
    }
    // Dónde coincide, para los filtros del buscador (título, lo que se dice, temas).
    const tagsN = norm(v.tags.join(' '));
    const matchTags = v.tags.length > 0 && tokens.every((t) => has(tagsN, t));
    const matchSpoken = segAll;
    let spokenHit = hit && hit.t != null ? hit : null;
    if (matchSpoken && !spokenHit) {
      const seg = bestSegment(segs, tokens);
      if (seg) spokenHit = { label: 'Lo dice en ' + fmtTime(seg[0]), html: snippet(seg[2] && tokens.some((t) => has(norm(seg[2]), t)) ? seg[2] : seg[1], tokens), t: Math.max(0, Math.floor(seg[0]) - 2) };
    }
    const tagsHit = matchTags ? { label: 'Temas', html: v.tags.map((t) => '#' + highlight(t, tokens)).join(' ') } : null;
    res.push({ type: kindOf(v), v, score, hit, matchTitle: inTitle, matchTags, matchSpoken, spokenHit, tagsHit });
  }
  return res.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function openSearch(initial = '') {
  const m = openModal({
    bare: true,
    cls: 'palette',
    body: `<div class="pal-input">${icon('search')}<input id="pal-q" placeholder="Busca un tema: flow, claude, elementor..." autocomplete="off" value="${esc(initial)}"><kbd>Esc</kbd></div>
      <div class="pal-results" id="pal-res"></div>
      <div class="pal-foot"><span><kbd>Flechas</kbd> moverse</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Ctrl Enter</kbd> ver todos</span></div>`,
  });
  const el = m.el;
  const input = $('#pal-q', el);
  const box = $('#pal-res', el);
  let rows = [];
  let sel = 0;
  const chip = ([t, n]) => `<a href="#/tag/${encodeURIComponent(t)}" data-close class="tchip">#${esc(t)} <span>${n}</span></a>`;

  const draw = () => {
    const q = input.value.trim();
    rows = [];
    if (!q) {
      const tags = S.allTags().slice(0, 30);
      box.innerHTML = tags.length
        ? `<div class="pal-group">Temas</div><div class="pal-topics">${tags.map(chip).join('')}</div>`
        : `<div class="pal-empty">Escribe para buscar en títulos, resúmenes, pasos, prompts y descripciones.<br><span class="hint">Agrega temas a tus videos (#claude, #flow) para navegar por ellos aquí.</span></div>`;
      return;
    }
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    const res = search(input.value, 40);
    const tagHits = S.allTags().filter(([t]) => tokens.every((tk) => norm(t).includes(tk))).slice(0, 10);
    let html = tagHits.length ? `<div class="pal-group">Temas</div><div class="pal-topics">${tagHits.map(chip).join('')}</div>` : '';
    const group = (label, list, fn) => {
      if (!list.length) return;
      html += `<div class="pal-group">${label}</div>`;
      for (const r of list) {
        html += fn(r, rows.length);
        rows.push(r);
      }
    };
    group('Cursos', res.filter((r) => r.type === 'course'), (r, i) => {
      const a = S.area(r.c.areaId);
      return `<div class="pal-item" data-row="${i}" style="--c:${a?.color}"><div class="mini"><div class="ph">${icon(a?.icon || 'folder')}</div></div><div class="txt"><div class="t">${highlight(r.c.name, tokens)}</div><div class="s">${esc(a?.name || '')} · ${S.videos(r.c.id).length} elementos</div></div></div>`;
    });
    const itemRow = (r, i) => {
      const c = S.course(r.v.courseId);
      const sub = r.hit ? `<b>${esc(r.hit.label)}:</b> ${r.hit.html}` : esc([c?.name || 'Sin organizar', r.v.channel].filter(Boolean).join(' · '));
      return `<div class="pal-item" data-row="${i}"><div class="mini">${mini(r.v)}</div><div class="txt"><div class="t">${highlight(r.v.title || r.v.url, tokens)}</div><div class="s">${sub}</div></div></div>`;
    };
    group('Videos', res.filter((r) => r.type === 'video'), itemRow);
    group('Páginas', res.filter((r) => r.type === 'page'), itemRow);
    if (!rows.length && !tagHits.length) html = `<div class="pal-empty">Nada encontrado para "${esc(q)}".</div>`;
    else if (rows.length) html += `<div class="pal-item pal-all" data-all="1">${icon('search')} Ver todos los resultados de "${esc(q)}"</div>`;
    box.innerHTML = html;
    sel = 0;
    mark();
  };
  const mark = () => $$('.pal-item[data-row]', box).forEach((n) => n.classList.toggle('sel', Number(n.dataset.row) === sel));
  const go = (i) => {
    const r = rows[i];
    if (!r) return;
    m.close();
    location.hash = r.type === 'course' ? `#/course/${r.c.id}` : `#/item/${r.v.id}${r.hit?.t != null ? '?t=' + r.hit.t : ''}`;
  };
  const all = () => {
    const q = input.value.trim();
    if (!q) return;
    m.close();
    location.hash = '#/search/' + encodeURIComponent(q);
  };
  input.addEventListener('input', draw);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') sel = Math.min(rows.length - 1, sel + 1);
    else if (e.key === 'ArrowUp') sel = Math.max(0, sel - 1);
    else if (e.key === 'Enter') {
      e.preventDefault();
      return e.ctrlKey || !rows.length ? all() : go(sel);
    } else return;
    e.preventDefault();
    mark();
    $('.pal-item.sel', box)?.scrollIntoView({ block: 'nearest' });
  });
  box.addEventListener('click', (e) => {
    const row = e.target.closest('[data-row]');
    if (row) go(Number(row.dataset.row));
    if (e.target.closest('[data-all]')) all();
  });
  box.addEventListener('mousemove', (e) => {
    const row = e.target.closest('[data-row]');
    if (row && Number(row.dataset.row) !== sel) {
      sel = Number(row.dataset.row);
      mark();
    }
  });
  draw();
  input.select();
  // Las transcripciones se cargan aparte; al llegar, se vuelve a buscar.
  S.loadTranscripts().then(() => input.isConnected && draw());
}

// Página de resultados completa: #/search/<texto>
views.search = (q) => {
  q = q || '';
  const res = search(q, 300);
  const vids = res.filter((r) => r.type === 'video').map((r) => r.v);
  const pages = res.filter((r) => r.type === 'page').map((r) => r.v);
  const courses = res.filter((r) => r.type === 'course').map((r) => r.c);
  return {
    title: 'Buscar: ' + q,
    crumbs: [{ label: 'Búsqueda' }, { label: q }],
    html: `<div class="page-head"><div class="titles"><div class="eyebrow">Búsqueda</div><h1>"${esc(q)}"</h1><p>${res.length} resultados en títulos, resúmenes, pasos, prompts y descripciones.</p></div>
      <div class="actions"><button class="btn" data-action="search" data-q="${esc(q)}">${icon('search')} Buscar otra cosa</button></div></div>
      ${courses.length ? `<div class="block"><div class="block-head"><h2>Cursos</h2></div><div class="plist">${courses.map((c) => `<a class="prow" href="#/course/${c.id}" style="--c:${S.area(c.areaId)?.color}"><span class="picon"><span class="dot"></span></span><div class="txt"><div class="t">${esc(c.name)}</div><div class="s">${esc(S.area(c.areaId)?.name || '')}</div></div></a>`).join('')}</div></div>` : ''}
      ${vids.length ? `<div class="block"><div class="block-head"><h2>Videos</h2><span class="muted">${vids.length}</span></div><div class="grid vgrid">${vids.map((v) => videoCard(v, { showCourse: true })).join('')}</div></div>` : ''}
      ${pages.length ? `<div class="block"><div class="block-head"><h2>Páginas</h2><span class="muted">${pages.length}</span></div><div class="plist">${pages.map((v) => pageRow(v)).join('')}</div></div>` : ''}
      ${!res.length ? `<div class="empty">${icon('search')}<h3>Sin resultados</h3><p>Prueba con otra palabra.</p></div>` : ''}`,
  };
};

// ---------- Exportar / importar ----------

const stamp = () => today();

function itemMarkdown(v, n) {
  const out = [`### ${n ? n + '. ' : ''}${v.title || v.url}`, '', v.url];
  const meta = [v.channel, v.platform, v.watchedAt ? 'visto ' + v.watchedAt.slice(0, 10) : '', v.rating ? '*'.repeat(v.rating) : '', v.tags.map((t) => '#' + t).join(' ')].filter(Boolean);
  if (meta.length) out.push('', meta.join(' · '));
  if (v.notes) out.push('', '**Resumen**', '', v.notes);
  if (v.steps.length) {
    out.push('', '**Paso a paso**', '');
    const put = (list, depth) =>
      list.forEach((s) => {
        out.push(`${'  '.repeat(depth)}- [${s.done ? 'x' : ' '}] ${s.t != null ? fmtTime(s.t) + ' ' : ''}${s.text}`);
        put(s.children || [], depth + 1);
      });
    put(v.steps, 0);
  }
  for (const r of v.resources.filter((x) => x.type === 'prompt')) out.push('', `**Prompt${r.title ? ': ' + r.title : ''}**`, '', '```', r.content || '', '```');
  const links = v.resources.filter((x) => x.type === 'link' || x.type === 'file');
  if (links.length) {
    out.push('', '**Recursos**', '');
    links.forEach((r) => out.push(r.type === 'file' ? `- ${r.title || 'Archivo'}: \`${r.path}\`` : `- [${r.title || hostOf(r.url)}](${r.url})`));
  }
  return out.join('\n');
}

export function courseMarkdown(c) {
  const out = [`## ${c.name}`];
  if (c.description) out.push('', c.description);
  let n = 0;
  const seq = S.sequence(c.id);
  const secName = (id) => c.sections.find((s) => s.id === id)?.name;
  let lastSec;
  for (const v of seq) {
    if (kindOf(v) !== 'video') continue;
    if (v.sectionId && v.sectionId !== lastSec && secName(v.sectionId)) out.push('', `#### ${secName(v.sectionId)}`);
    lastSec = v.sectionId;
    out.push('', itemMarkdown(v, ++n));
  }
  const pages = seq.filter((v) => kindOf(v) === 'page');
  if (pages.length) out.push('', '#### Páginas y herramientas', '', ...pages.map((p) => `- [${p.title || hostOf(p.url)}](${p.url})`));
  return out.join('\n');
}

export function exportCourseMd(c) {
  download(`${c.name.replace(/[\\/:*?"<>|]+/g, '-')}.md`, `# ${c.name}\n\n` + courseMarkdown(c), 'text/markdown');
}

export function exportAllMd() {
  const parts = ['# Genial Learn', '', `Exportado el ${stamp()}`];
  for (const a of S.areas()) {
    parts.push('', `# ${a.name}`);
    for (const c of S.courses(a.id)) parts.push('', courseMarkdown(c));
  }
  const inbox = S.inbox();
  if (inbox.length) parts.push('', '# Sin organizar', '', ...inbox.map((v) => itemMarkdown(v)));
  download(`genial-learn-${stamp()}.md`, parts.join('\n'), 'text/markdown');
}

export function exportAllJson() {
  download(`genial-learn-${stamp()}.json`, JSON.stringify(S.fullDb(), null, 2));
}

export async function importJsonFile(file) {
  let data;
  try {
    data = JSON.parse(await readFile(file));
  } catch {
    return toast('El archivo no es un JSON válido.', 'error');
  }
  if (!Array.isArray(data.areas) || !Array.isArray(data.courses) || !Array.isArray(data.videos)) return toast('Ese archivo no es una exportación de Genial Learn.', 'error');
  // Tres salidas claras: cerrar o Escape no cambia nada.
  const choice = await new Promise((resolve) => {
    let picked = null;
    const m = openModal({
      title: 'Importar biblioteca',
      body: `<p style="margin:0 0 6px;color:var(--text-2)">El archivo tiene ${data.courses.length} cursos y ${data.videos.length} elementos. <br><br><strong>Combinar</strong> agrega lo que no tengas. <strong>Reemplazar</strong> borra tu biblioteca actual y deja la del archivo (antes se guarda una copia en data/backups).</p>`,
      footer: '<button class="btn danger" data-pick-import="replace">Reemplazar todo</button><span class="grow"></span><button class="btn" data-close>Cancelar</button><button class="btn primary" data-pick-import="merge" autofocus>Combinar</button>',
      onClose: () => resolve(picked),
    });
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick-import]');
      if (!b) return;
      picked = b.dataset.pickImport;
      m.close();
    });
  });
  if (!choice) return;
  if (choice === 'replace') S.replaceAll(data);
  else mergeLibrary(data);
  S.commit();
  app.render();
  toast('Importación lista.');
}

function mergeLibrary(data) {
  const areaMap = new Map();
  for (const a of data.areas) {
    const same = S.db().areas.find((x) => norm(x.name) === norm(a.name));
    areaMap.set(a.id, same ? same.id : S.addArea({ ...a, id: uid() }).id);
  }
  const courseMap = new Map();
  const added = new Set(); // cursos que no existían: conservan sus secciones
  for (const c of data.courses) {
    const areaId = areaMap.get(c.areaId);
    const same = S.allCourses().find((x) => x.areaId === areaId && norm(x.name) === norm(c.name));
    if (!same) added.add(c.id);
    courseMap.set(c.id, same ? same.id : S.addCourse({ ...c, id: uid(), areaId }).id);
  }
  for (const v of data.videos) {
    if (S.findByUrl(v.url)) continue;
    S.addVideo({ ...v, id: uid(), courseId: v.courseId ? courseMap.get(v.courseId) || null : null, sectionId: added.has(v.courseId) ? v.sectionId : null });
  }
}

// ---------- Inicio: el buscador es lo principal ----------

const home = { q: '', area: '', mode: 'all', exact: false };

// Filtros del buscador de Inicio.
const MODES = [
  ['all', 'Todo'],
  ['title', 'Título'],
  ['spoken', 'Lo que dice'],
  ['tags', 'Temas'],
];
const modeFilter = {
  all: () => true,
  title: (r) => r.type !== 'course' && r.matchTitle,
  spoken: (r) => r.type !== 'course' && r.matchSpoken,
  tags: (r) => r.type !== 'course' && r.matchTags,
};

function homeResultsHtml() {
  const q = home.q.trim();
  const inArea = (courseId) => !home.area || S.course(courseId)?.areaId === home.area;
  if (!q) {
    const all = S.db().videos.filter((v) => inArea(v.courseId));
    if (!S.db().videos.length) {
      return `<div class="empty">${icon('plus')}<h3>Tu biblioteca está vacía</h3><p>Pega un enlace con <kbd>Ctrl V</kbd> en cualquier parte o importa tus favoritos del navegador desde Ajustes.</p><button class="btn primary edit-only" data-action="add">${icon('plus')} Agregar enlace</button></div>`;
    }
    const opened = all.filter((v) => v.openedAt).sort((a, b) => b.openedAt.localeCompare(a.openedAt)).slice(0, 3);
    const openedIds = new Set(opened.map((v) => v.id));
    const added = [...all].filter((v) => !openedIds.has(v.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
    const areaRows = S.areas()
      .map((a) => {
        const cs = S.courses(a.id);
        const vs = cs.flatMap((c) => S.videos(c.id));
        const seen = vs.filter((v) => v.watchedAt).length;
        return `<a class="area-line" href="#/area/${a.id}" style="--c:${a.color}"><span class="ic">${icon(a.icon || 'folder')}</span>
          <span class="txt"><span class="t">${esc(a.name)}</span><span class="s">${cs.length} curso${cs.length === 1 ? '' : 's'} · ${vs.length} elemento${vs.length === 1 ? '' : 's'}</span>
          <span class="bar"><i style="width:${vs.length ? Math.round((seen / vs.length) * 100) : 0}%"></i></span></span></a>`;
      })
      .join('');
    const last = opened[0] || [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const lc = last && S.course(last.courseId);
    const resume = last
      ? `<a class="box sq sq-resume" href="#/item/${last.id}">
          <span class="sq-label">${icon('clock')} ${opened.length ? 'Seguir viendo' : 'Lo último que agregaste'}</span>
          <span class="sq-thumb">${mini(last)}<span class="sq-play">${icon('play')}</span>${last.position && last.duration ? `<span class="vp-progress"><i style="width:${Math.min(100, Math.round((last.position / last.duration) * 100))}%"></i></span>` : ''}</span>
          <span class="sq-title">${esc(last.title || last.url)}</span>
          <span class="sq-sub">${esc(lc?.name || 'Sin organizar')}</span>
        </a>`
      : '';
    return `<div class="sq-row">
      ${resume}
      ${pendingSquare()}
      <section class="box sq sq-areas"><div class="sq-label">${icon('layers')} Áreas<span class="grow"></span><a class="link-btn" href="#/library">Ver</a></div><div class="box-scroll area-lines">${areaRows}</div></section>
    </div>`;
  }
  const res = search(home.q, 300, { exact: home.exact }).filter((r) => (r.type === 'course' ? !home.area || r.c.areaId === home.area : inArea(r.v.courseId)));
  // Si parece una pregunta, Geni puede responderla (aunque no haya coincidencias por palabras).
  const askGeni =
    looksLikeQuestion(home.q)
      ? `<div class="geni-inline-slot" id="geni-inline"><button class="gi-ask" data-gi-ask>${mascot()}<span><strong>Pregúntale a Geni</strong><small>"${esc(q)}"</small></span>${icon('arrow')}</button></div>`
      : '';
  const tokens = lastTokens;
  if (!res.length && askGeni) return askGeni;
  if (!res.length) return askGeni + `<div class="box home-none">No encontré nada con "${esc(q)}"${home.area ? ' en esta área' : ''}. Prueba con otra palabra o en otro idioma.</div>`;
  // Conteo por filtro y resultados del filtro elegido.
  const counts = Object.fromEntries(MODES.map(([k]) => [k, res.filter(modeFilter[k]).length]));
  if (!counts[home.mode]) home.mode = 'all';
  const shown = res.filter(modeFilter[home.mode]);
  const courses = home.mode === 'all' ? shown.filter((r) => r.type === 'course') : [];
  const items = shown.filter((r) => r.type !== 'course');
  const hitOf = (r) => (home.mode === 'spoken' ? r.spokenHit : home.mode === 'tags' ? r.tagsHit : home.mode === 'title' ? null : r.hit);
  const exactNow = exactMode; // lo calculó search(): opción, espacio al inicio/fin o comillas
  const modes = `<div class="home-modes seg">${MODES.map(([k, label]) => `<button class="${home.mode === k ? 'on' : ''}" data-home-mode="${k}" ${counts[k] ? '' : 'disabled'}>${label}<span>${counts[k]}</span></button>`).join('')}</div>`;
  const path = (v) => {
    const c = S.course(v.courseId);
    const a = c && S.area(c.areaId);
    return a ? `<span class="dot" style="--c:${a.color}"></span>${esc(a.name)} › ${esc(c.name)}` : 'Sin organizar';
  };
  return `${askGeni}<div class="box results-box fill"><div class="results-top">${modes}<button class="exact-btn ${exactNow ? 'on' : ''}" data-home-exact title="Solo la palabra completa (también: un espacio al final o comillas)">${icon('check')} Palabra exacta</button><span class="home-count">${shown.length} resultado${shown.length === 1 ? '' : 's'}</span></div><div class="box-scroll">
    ${courses.length ? `<div class="hres-courses">${courses.map((r) => `<a class="tchip big" href="#/course/${r.c.id}" style="--c:${S.area(r.c.areaId)?.color}"><span class="dot"></span>${highlight(r.c.name, tokens)}<span>${S.videos(r.c.id).length}</span></a>`).join('')}</div>` : ''}
    <div class="hres-list">${items
      .map(
        (r) => `<a class="hres" href="#/item/${r.v.id}${hitOf(r)?.t != null ? '?t=' + hitOf(r).t : ''}">
          <span class="mini">${mini(r.v)}</span>
          <span class="txt">
            <span class="t">${highlight(r.v.title || r.v.url, tokens)}</span>
            <span class="p">${path(r.v)}${r.v.channel ? ' · ' + esc(r.v.channel) : ''}</span>
            ${hitOf(r) ? `<span class="h"><b>${esc(hitOf(r).label)}:</b> ${hitOf(r).html}</span>` : ''}
          </span>
        </a>`
      )
      .join('')}</div></div></div>`;
}

views.home = () => {
  const tags = S.allTags().slice(0, 18);
  const n = S.db().videos.length;
  return {
    title: 'Inicio',
    crumbs: [{ label: S.lib()?.name || 'Inicio' }],
    html: `<div class="home ${home.q.trim() ? 'searching' : ''}">
      <div class="dash-top">
      <div class="box home-hero">
        <h1>¿Qué quieres repasar?</h1>
        <p>Busca en títulos, resúmenes, pasos, prompts y recursos de ${esc(S.lib()?.name || 'tu biblioteca')}.</p>
        <label class="home-search">${icon('search')}<input id="home-q" type="search" value="${esc(home.q)}" placeholder="Busca un tema, herramienta o paso: flow, claude, elementor..." autocomplete="off" spellcheck="false"></label>
        ${S.areas().length > 1 ? `<div class="home-areas"><button class="chip ${!home.area ? 'on' : ''}" data-home-area="">Todo</button>${S.areas().map((a) => `<button class="chip ${home.area === a.id ? 'on' : ''}" data-home-area="${a.id}" style="--c:${a.color}"><span class="dot"></span>${esc(a.name)}</button>`).join('')}</div>` : ''}
      </div>
      <div class="stat-grid">
        <a class="stat c-lav" href="#/library"><span class="ic">${icon('layers')}</span><b>${S.db().courses.length}</b><span>Cursos</span></a>
        <a class="stat c-peach" href="#/recent"><span class="ic">${icon('play')}</span><b>${n}</b><span>Elementos</span></a>
        <div class="stat c-lime"><span class="ic">${icon('check')}</span><b>${S.db().videos.filter((v) => v.watchedAt).length}</b><span>Vistos</span></div>
        <a class="stat c-ink" href="#/inbox"><span class="ic">${icon('inbox')}</span><b>${S.inbox().length}</b><span>Sin organizar</span></a>
      </div>
      </div>
      <div id="home-results">${homeResultsHtml()}</div>
    </div>`,
  };
};

// Conecta el buscador de Inicio (se llama después de cada render de Inicio).
export function mountHome() {
  const input = $('#home-q');
  if (!input) return;
  const box = $('#home-results');
  const refresh = () => {
    box.innerHTML = homeResultsHtml();
    $('.home')?.classList.toggle('searching', Boolean(home.q.trim()));
    $$('[data-home-topic]').forEach((b) => b.classList.toggle('on', norm(home.q) === norm(b.dataset.homeTopic)));
  };
  input.addEventListener('input', debounce(() => {
    home.q = input.value;
    refresh();
  }, 120));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if ($('[data-gi-ask]', box)) return $('[data-gi-ask]', box).click();
      $('.hres', box)?.click();
    }
    if (e.key === 'Escape' && input.value) {
      e.stopPropagation();
      input.value = home.q = '';
      refresh();
    }
  });
  $('.home').addEventListener('click', (e) => {
    if (e.target.closest('[data-gi-ask]')) {
      inlineAsk(home.q.trim(), $('#geni-inline'));
      return;
    }
    if (e.target.closest('[data-home-exact]')) {
      home.exact = !home.exact;
      refresh();
      return;
    }
    const md = e.target.closest('[data-home-mode]');
    if (md && !md.disabled) {
      home.mode = md.dataset.homeMode;
      refresh();
      return;
    }
    const a = e.target.closest('[data-home-area]');
    if (a) {
      home.area = a.dataset.homeArea;
      $$('[data-home-area]').forEach((b) => b.classList.toggle('on', b === a));
      refresh();
    }
    const t = e.target.closest('[data-home-topic]');
    if (t) {
      home.q = norm(home.q) === norm(t.dataset.homeTopic) ? '' : t.dataset.homeTopic;
      input.value = home.q;
      refresh();
      input.focus();
    }
  });
  S.loadTranscripts().then(() => home.q.trim() && input.isConnected && refresh());
  if (!matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true });
  input.setSelectionRange(input.value.length, input.value.length);
}

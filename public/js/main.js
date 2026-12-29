// Genial Learn: navegación, render y acciones.
import { $, $$, esc, icon, uid, LS, norm, parseTime, timeUrl, today, extractUrls, isVideoUrl, hostOf, readFile, RES_CATS, autoCat, resCat, catInfo, embedUrl, youtubeId } from './util.js';
import * as S from './store.js';
import { toast, copyText, openModal, confirmModal, formModal, openMenu, lightbox, pickFiles, anyModalOpen } from './ui.js';
import { views, ui, sidebarHtml, topbarHtml, kindOf, courseView, descLinks, stepLevel, stepText } from './views.js';
import * as F from './features.js';
import { mountGeni, setGeniApp, geniRouteChanged, mountGeniSettings, runTask, organizeInbox, openGeni } from './geni.js';
import { savedView, setSavedApp, mountSaved, savedRouteChanged } from './saved.js';
import { mountStudio, setStudioApp, toggleStudio, usePrompt, studioRouteChanged, mountStudioSettings } from './studio.js';

// ---------- Rutas ----------

function route() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const parts = path.split('/');
  return { view: parts[0] || 'home', id: parts[1] ? decodeURIComponent(parts.slice(1).join('/')) : null, query: new URLSearchParams(query) };
}

let lastKey = '';

function render() {
  const r = route();
  if (r.view === 'add') return handleAddRoute(r);
  document.body.classList.toggle('readonly', !S.canEdit());
  $('#app').classList.remove('side-open');
  // Al cambiar de página se reinicia el estado visual de la anterior.
  if (r.view + '/' + (r.id || '') !== lastKey) {
    ui.notesEdit = false;
    ui.showOriginal = false;
    ui.resCat = null;
    ui.playing = null;
    ui.stepPath = [];
  }
  const fn = views[r.view] || views.home;
  const out = fn(r.id);
  if (!out) {
    location.replace('#/');
    return;
  }
  $('#sidebar').innerHTML = sidebarHtml(r);
  $('#topbar').innerHTML = topbarHtml(out.crumbs);
  const view = $('#view');
  view.classList.toggle('is-home', r.view === 'home');
  const key = r.view + '/' + (r.id || '');
  const top = view.scrollTop;
  // Si hay un video sonando en esta misma página, solo se cambian las otras partes
  // para no reiniciar el reproductor.
  const keep = view.querySelector('[data-keep]');
  if (keep && key === lastKey && out.html.includes(`data-keep="${keep.dataset.keep}"`)) {
    const tpl = document.createElement('template');
    tpl.innerHTML = out.html;
    tpl.content.querySelectorAll('[data-part]').forEach((n) => view.querySelector(`[data-part="${n.dataset.part}"]`)?.replaceWith(n));
  } else view.innerHTML = out.html;
  view.scrollTop = key === lastKey ? top : 0;
  lastKey = key;
  document.title = (out.title ? out.title + ' · ' : '') + 'Genial Learn';
  autosizeAll();
  if (r.view === 'home') F.mountHome();
  geniRouteChanged();
  studioRouteChanged();
  savedRouteChanged(r.view);
  if (r.view === 'settings') {
    mountGeniSettings($('#geni-settings'));
    mountStudioSettings($('#studio-settings'));
  }
  updateJobChip();
  if (ui.focusStep) {
    const el = $(`.step-in[data-sid="${ui.focusStep}"]`);
    ui.editStep = ui.focusStep;
    ui.focusStep = null;
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }
  if (r.view === 'item') {
    const t = r.query.get('t');
    if (t != null) {
      history.replaceState(null, '', '#/item/' + r.id);
      return playItem(S.video(r.id), Number(t));
    }
    ensureTranscript(r.id);
  }
  if (r.view === 'settings' && ui.folders === undefined && S.session().local) {
    ui.folders = null;
    S.getFolders().then((d) => ((ui.folders = d.folders), route().view === 'settings' && render())).catch(() => (ui.folders = []));
  }
}

// Re-render sin interrumpir si el usuario está escribiendo.
let pendingRender = false;
function softRender() {
  const a = document.activeElement;
  if (a && a.closest('#view') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) {
    pendingRender = true;
    return;
  }
  if (anyModalOpen()) {
    pendingRender = true;
    return;
  }
  render();
}
const flushRender = () => {
  if (!pendingRender) return;
  pendingRender = false;
  setTimeout(softRender, 50);
};
document.addEventListener('focusout', flushRender);
// Lo que llegó mientras había una ventana abierta se muestra al cerrarla.
document.addEventListener('gl-modal-closed', flushRender);

function handleAddRoute(r) {
  const u = r.query.get('u') || '';
  const t = r.query.get('t') || '';
  const popup = window.name === 'genial-learn';
  history.replaceState(null, '', '#/');
  render();
  if (u) F.openAddModal({ text: u, title: t, popup });
}

const go = (hash) => (location.hash = hash);

function autosizeAll() {
  $$('.step-in, .prompt textarea').forEach(autosize);
}
function autosize(el) {
  if (el.classList.contains('step-in')) {
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  }
}

const curItem = () => {
  const r = route();
  return r.view === 'item' ? S.video(r.id) : null;
};

// Elemento dueño de un botón: el de la página abierta o el indicado con data-vid (vista Recursos).
const itemFor = (el) => S.video(el.closest('[data-vid]')?.dataset.vid) || curItem();
const resFor = (el) => itemFor(el)?.resources.find((x) => x.id === el.dataset.rid);

function requireEdit() {
  if (S.canEdit()) return true;
  toast('Solo lectura. Toca "Editar" arriba e ingresa el PIN.', 'error');
  return false;
}

function save(rerender = true) {
  S.commit();
  if (rerender) render();
}

// Reproduce dentro de la plataforma, retomando donde quedó si no se pide un minuto.
function playItem(v, start) {
  if (!v) return;
  if (start == null) start = v.position && (!v.duration || v.position < v.duration - 20) ? v.position : 0;
  ui.playing = v.id;
  ui.playStart = start;
  v.openedAt = new Date().toISOString();
  if (S.canEdit()) S.commit();
  render();
}

// ---------- Transcripción ----------

const transAsked = new Map(); // id -> momento de la última consulta
const prioritized = new Set(); // videos ya pasados al frente de la cola
async function ensureTranscript(id) {
  const v = S.video(id);
  if (!v || !(v.localPath || youtubeId(v.url))) return;
  const have = S.transcript(id);
  const running = () => /queued|running|translating/.test(S.jobOf(id)?.state || '');
  if (have && have.status === 'ok' && !running()) return;
  if (Date.now() - (transAsked.get(id) || 0) < 2500) return;
  transAsked.set(id, Date.now());
  await S.loadJobs();
  await S.fetchTranscript(id).catch(() => {});
  if (route().id !== id) return;
  softRender();
  const st = S.transcript(id)?.status;
  if (st === 'pending' || st === 'queued') {
    if (!prioritized.has(id) && S.canEdit()) {
      prioritized.add(id);
      S.prioritizeTranscript(id);
    }
  }
  if (running() || st === 'pending' || st === 'queued' || st === 'running') setTimeout(() => route().id === id && ensureTranscript(id), 3000);
}

let jobTimer = null;
async function pollJobs() {
  clearTimeout(jobTimer);
  const before = S.activeJobs().length;
  await S.loadJobs();
  const now = S.activeJobs().length;
  if (before && now < before) S.loadTranscripts(true);
  updateJobChip();
  jobTimer = setTimeout(pollJobs, now ? 4000 : 30000);
}

function updateJobChip() {
  const el = $('#job-chip');
  if (!el) return;
  const n = S.activeJobs().length;
  el.innerHTML = n ? `<span class="job-chip" title="Las transcripciones avanzan en segundo plano"><span class="spin"></span> <span class="jl">Transcribiendo </span>${n}</span>` : '';
}

// Busca videos nuevos en las carpetas vigiladas y los agrega a la biblioteca.
let scanning = false;
async function scanAll(manual = false) {
  if (!S.canEdit() || !S.session().local || scanning) return;
  scanning = true;
  let total = 0;
  const keyOf = (p) => String(p || '').toLowerCase();
  try {
    for (let i = 0; i < 30; i++) {
      const r = await S.scanFolders();
      // Nunca agregar dos veces el mismo archivo.
      const known = new Set(S.allVideos().filter((v) => v.localPath).map((v) => keyOf(v.localPath)));
      let added = 0;
      for (const f of r.found) {
        if (known.has(keyOf(f.path))) continue;
        known.add(keyOf(f.path));
        added++;
        const c = f.folder && S.allCourses().find((x) => norm(x.name) === norm(f.folder));
        S.addVideo({
          url: 'file:///' + f.path.split(String.fromCharCode(92)).join('/'),
          localPath: f.path,
          kind: 'video',
          platform: 'Archivo local',
          title: f.title,
          duration: f.duration,
          thumbnail: f.thumbnail,
          courseId: c ? c.id : null,
          lang: 'es',
        });
        total++;
      }
      // El siguiente lote se pide cuando el servidor ya tiene guardado este.
      if (added) await S.saveNow();
      if (!r.pending || !added) break;
      if (manual) toast(`Revisando... ${total} encontrados`);
    }
  } catch (e) {
    if (manual) toast(e.message, 'error');
  }
  scanning = false;
  if (total) {
    toast(`${total} video${total === 1 ? '' : 's'} nuevo${total === 1 ? '' : 's'} de tus carpetas`);
    render();
    setTimeout(pollJobs, 1500);
  } else if (manual) toast('No hay videos nuevos en tus carpetas.');
}

const ytCommand = (frame, func, args = []) => frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');

// El reproductor de YouTube informa el minuto actual; lo guardamos para "Seguir viendo".
window.addEventListener('message', (e) => {
  if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return;
  let d;
  try {
    d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
  } catch {
    return;
  }
  if (d?.event === 'onReady' || d?.event === 'initialDelivery') return;
  const t = d?.info?.currentTime;
  const v = ui.playing && S.video(ui.playing);
  if (!v || typeof t !== 'number' || !S.canEdit()) return;
  if (Math.abs((v.position || 0) - t) >= 10) {
    v.position = Math.floor(t);
    S.commit();
  }
});

// YouTube solo envía el minuto si se lo pedimos al cargar.
document.addEventListener(
  'load',
  (e) => {
    if (e.target.tagName === 'IFRAME' && e.target.closest('.vp-player')) {
      e.target.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
    }
  },
  true
);

// Abre el enlace y lo registra como reciente.
function openUrl(v, url = v.url) {
  v.openedAt = new Date().toISOString();
  if (S.canEdit()) S.commit();
  if (v.localPath) {
    if (!S.session().local) return toast('Los archivos locales se abren desde el PC.', 'error');
    return S.api('/api/open', { method: 'POST', body: { path: v.localPath } }).then((r) => r.ok || toast(r.error, 'error'));
  }
  window.open(url, '_blank', 'noopener');
}

// "1. (06:20) Instalar Claude" -> { t: 380, text: 'Instalar Claude' }
function parseStep(line) {
  let s = line.trim().replace(/^(?:[-*+]\s+|\d+[.)]\s+|paso\s*\d+\s*[:.)-]\s*|\[[ xX]\]\s+)+/i, '');
  let t = null;
  const m = s.match(/^[([]?((?:\d{1,2}:)?\d{1,2}:\d{2})[)\]]?\s*[-:]?\s*/);
  if (m) {
    t = parseTime(m[1]);
    s = s.slice(m[0].length);
  }
  return { id: uid(), text: s.trim(), done: false, t, children: [] };
}

// Texto con sangría (2 espacios o tab por nivel) -> árbol de pasos y subtareas.
function parseStepTree(text) {
  const root = [];
  const stack = [{ level: -1, children: root }];
  for (const raw of String(text).split('\n')) {
    if (!raw.trim()) continue;
    const indent = raw.match(/^[\t ]*/)[0].replace(/\t/g, '  ').length;
    const level = Math.floor(indent / 2);
    const s = parseStep(raw);
    if (!s.text) continue;
    while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop();
    stack[stack.length - 1].children.push(s);
    stack.push({ level, children: s.children });
  }
  return root;
}

// Busca un paso en cualquier nivel: { s, list, i, parent }.
function findStep(list, id, parent = null) {
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (s.id === id) return { s, list, i, parent };
    const r = findStep(s.children || [], id, s);
    if (r) return r;
  }
  return null;
}

const newStep = () => ({ id: uid(), text: '', done: false, t: null, children: [] });

async function switchLibrary(id) {
  try {
    await S.switchLib(id);
  } catch (e) {
    return toast(e.message, 'error');
  }
  lastKey = '';
  if (location.hash === '#/' || location.hash === '') render();
  else go('#/');
  toast('Biblioteca: ' + S.lib().name);
  if (S.canEdit()) {
    S.resumeMetaQueue();
    S.translatePending();
  }
}

async function libraryForm(l) {
  const d = await formModal({
    title: l ? 'Editar biblioteca' : 'Nueva biblioteca',
    ok: l ? 'Guardar' : 'Crear',
    fields: [
      { name: 'name', label: 'Nombre', value: l?.name || '', required: true, autofocus: true, placeholder: 'Ej. Biblia y espiritualidad', hint: l ? '' : 'Tendrá sus propias áreas, cursos, temas y búsquedas, sin mezclarse con las demás.' },
      { name: 'color', label: 'Color', type: 'color', value: l?.color || '#34c38f' },
      { name: 'icon', label: 'Ícono', type: 'icon', value: l?.icon || 'book' },
    ],
  });
  if (!d) return;
  try {
    const saved = await S.saveLib({ id: l?.id, ...d });
    if (!l) await switchLibrary(saved.id);
    else render();
  } catch (e) {
    toast(e.message, 'error');
  }
}

async function areaForm(a) {
  const isNew = !a;
  const data = await formModal({
    title: isNew ? 'Nueva área' : 'Editar área',
    fields: [
      { name: 'name', label: 'Nombre', value: a?.name || '', required: true, autofocus: true },
      { name: 'description', label: 'Descripción', value: a?.description || '', placeholder: 'Ej. Flow, Higgsfield' },
      { name: 'color', label: 'Color', type: 'color', value: a?.color || '#8b7cf6' },
      { name: 'icon', label: 'Ícono', type: 'icon', value: a?.icon || 'folder' },
    ],
    extraFooter: isNew ? '' : '<button class="btn danger" type="button" data-extra="delete">Eliminar</button>',
  });
  if (!data) return;
  if (data.__extra === 'delete') return deleteArea(a);
  if (isNew) {
    const n = S.addArea(data);
    ui.expanded.add(n.id);
    LS.set('gl-expanded', [...ui.expanded]);
  } else Object.assign(a, data);
  save();
}

async function deleteArea(a) {
  const cs = S.allCourses().filter((c) => c.areaId === a.id);
  const others = S.areas().filter((x) => x.id !== a.id);
  if (cs.length && others.length) {
    const data = await formModal({
      title: `Eliminar ${a.name}`,
      ok: 'Eliminar área',
      fields: [{ name: 'to', label: `Tiene ${cs.length} curso(s). ¿Qué hago con ellos?`, type: 'select', value: others[0].id, options: [...others.map((o) => ({ value: o.id, label: 'Moverlos a ' + o.name })), { value: '__drop', label: 'Eliminarlos también, con sus videos' }] }],
    });
    if (!data) return;
    S.dropArea(a.id, data.to === '__drop' ? null : data.to);
  } else {
    if (!(await confirmModal(`Se eliminará el área <strong>${esc(a.name)}</strong>${cs.length ? ` con sus ${cs.length} curso(s) y todos sus videos` : ''}.`))) return;
    S.dropArea(a.id);
  }
  S.commit();
  go('#/library');
  render();
}

async function courseForm(c, areaId) {
  const isNew = !c;
  const data = await formModal({
    title: isNew ? 'Nuevo curso' : 'Editar curso',
    fields: [
      { name: 'name', label: 'Nombre', value: c?.name || '', required: true, autofocus: true, placeholder: 'Ej. Antigravity, Motion Graphics con IA...' },
      { name: 'areaId', label: 'Área', type: 'select', value: c?.areaId || areaId || S.areas()[0]?.id, options: S.areas().map((a) => ({ value: a.id, label: a.name })) },
      { name: 'description', label: 'Descripción (opcional)', type: 'textarea', rows: 3, value: c?.description || '' },
    ],
  });
  if (!data) return;
  if (isNew) {
    const n = S.addCourse(data);
    S.commit();
    go('#/course/' + n.id);
  } else {
    if (data.areaId !== c.areaId) c.order = S.nextOrder(S.courses(data.areaId));
    Object.assign(c, data);
    save();
  }
}

async function resourceForm(v, r, type = r?.type || 'link') {
  const isFile = type === 'file';
  const data = await formModal({
    title: r ? 'Editar recurso' : isFile ? 'Archivo o carpeta de tu PC' : 'Agregar enlace',
    fields: isFile
      ? [
          { name: 'path', label: 'Ruta', value: r?.path || '', required: true, autofocus: true, placeholder: 'D:\\Proyectos\\motion\\escena.aep', hint: 'En el Explorador: Shift + clic derecho en el archivo > "Copiar como ruta", y pégala aquí.' },
          { name: 'title', label: 'Nombre (opcional)', value: r?.title || '' },
          { name: 'cat', label: 'Categoría', type: 'select', value: r?.cat || 'doc', options: RES_CATS.map((c) => ({ value: c.k, label: c.label })) },
        ]
      : [
          { name: 'url', label: 'Enlace', value: r?.url || '', required: true, autofocus: true, placeholder: 'https://github.com/...' },
          { name: 'title', label: 'Nombre (opcional)', value: r?.title || '', placeholder: 'Ej. Drive con recursos' },
          { name: 'cat', label: 'Categoría', type: 'select', value: r?.url ? resCat(r) : 'auto', options: [...(r?.url ? [] : [{ value: 'auto', label: 'Detectar automáticamente' }]), ...RES_CATS.map((c) => ({ value: c.k, label: c.label }))] },
        ],
  });
  if (!data) return;
  if (data.cat === 'auto') data.cat = undefined;
  if (isFile) data.path = data.path.trim().replace(/^"+|"+$/g, '');
  else if (!/^https?:\/\//i.test(data.url.trim())) data.url = 'https://' + data.url.trim();
  if (r) Object.assign(r, data);
  else v.resources.push({ id: uid(), type, ...data });
  for (const x of v.resources) if ((x.type === 'link' || x.type === 'file') && !x.cat) x.cat = autoCat(x);
  save();
}

async function uploadImages(files, v) {
  const out = [];
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    try {
      const { src } = await S.api('/api/image', { method: 'POST', body: { dataUrl: await readFile(f, 'dataURL') } });
      if (v) v.resources.push({ id: uid(), type: 'image', src });
      out.push(src);
    } catch (e) {
      toast(e.message, 'error');
    }
  }
  return out;
}

function moveItem(v, courseId, sectionId = null) {
  courseId = courseId === '__inbox' ? null : courseId;
  v.courseId = courseId;
  v.sectionId = sectionId;
  v.order = S.nextOrder(S.videos(courseId).filter((x) => x.id !== v.id));
}

// ---------- Acciones (data-action) ----------

const A = {
  search: (el) => F.openSearch(el.dataset.q || ''),
  add: () => F.openAddModal(),
  'open-sidebar': () => $('#app').classList.add('side-open'),
  'close-sidebar': () => $('#app').classList.remove('side-open'),
  theme: () => {
    const order = ['auto', 'light', 'dark'];
    setTheme(order[(order.indexOf(LS.get('gl-theme', 'auto')) + 1) % 3]);
  },
  'set-theme': (el) => setTheme(el.dataset.v),
  'set-subs': (el) => {
    LS.set('gl-subs', el.dataset.v === 'on');
    render();
  },
  'set-bg': (el) => {
    LS.set('gl-bg', el.dataset.v);
    applyBg();
    render();
  },
  'toggle-area': (el, e) => {
    e.preventDefault();
    const id = el.dataset.id;
    ui.expanded.has(id) ? ui.expanded.delete(id) : ui.expanded.add(id);
    LS.set('gl-expanded', [...ui.expanded]);
    $('#sidebar').innerHTML = sidebarHtml(route());
  },
  'bookmarklet-help': (el, e) => {
    e.preventDefault();
    toast('Arrastra el botón a tu barra de favoritos (no le hagas clic aquí).');
  },
  'enter-pin': async () => {
    const data = await formModal({ title: 'Ingresar PIN para editar', ok: 'Entrar', fields: [{ name: 'pin', label: 'PIN', type: 'password', inputmode: 'numeric', required: true, autofocus: true }] });
    if (!data) return;
    try {
      await S.api('/api/pin/verify', { method: 'POST', body: { pin: data.pin } });
      sessionStorage.setItem('gl-pin', data.pin);
      await S.loadSession();
      toast('Modo edición activado');
      render();
    } catch (e) {
      toast(e.message, 'error');
    }
  },

  // Bibliotecas
  'lib-menu': (el) => {
    const cur = S.lib();
    const items = [
      { header: 'Bibliotecas' },
      ...S.libs().map((l) => ({ label: l.name + (l.id === cur.id ? '  (abierta)' : ''), icon: l.icon || 'book', run: () => l.id !== cur.id && switchLibrary(l.id) })),
    ];
    if (S.canEdit() && S.session().local) {
      items.push('-', { label: 'Nueva biblioteca', icon: 'plus', run: () => libraryForm(null) }, { label: 'Editar "' + cur.name + '"', icon: 'pencil', run: () => libraryForm(cur) });
    }
    openMenu(el, items);
  },

  // Áreas
  'new-area': () => requireEdit() && areaForm(null),
  'edit-area': (el) => requireEdit() && areaForm(S.area(el.dataset.id)),
  'area-up': (el) => {
    const list = S.areas();
    const i = list.findIndex((a) => a.id === el.dataset.id);
    if (i < 1) return;
    [list[i - 1], list[i]] = [list[i], list[i - 1]];
    list.forEach((a, n) => (a.order = n));
    save();
  },

  // Cursos
  'new-course': (el) => requireEdit() && courseForm(null, el.dataset.area),
  'course-mode': (el) => {
    LS.set('gl-view-' + route().id, el.dataset.mode);
    render();
  },
  'course-menu': (el) => {
    const c = S.course(el.dataset.id);
    const items = [{ label: 'Exportar a Markdown', icon: 'download', run: () => F.exportCourseMd(c) }];
    if (S.canEdit()) {
      items.unshift(
        { label: 'Editar curso', icon: 'pencil', run: () => courseForm(c) },
        { label: c.pinned ? 'Quitar de favoritos' : 'Fijar en favoritos', icon: 'pin', run: () => ((c.pinned = !c.pinned), save()) },
        '-'
      );
      items.push('-', {
        label: 'Eliminar curso',
        icon: 'trash',
        danger: true,
        run: async () => {
          const n = S.allVideos().filter((v) => v.courseId === c.id).length; // también los locales ocultos
          if (!(await confirmModal(`Se eliminará <strong>${esc(c.name)}</strong>${n ? ` y sus ${n} elementos` : ''}. Antes se guarda una copia en data/backups.`))) return;
          const areaId = c.areaId;
          S.dropCourse(c.id);
          S.commit();
          go('#/area/' + areaId);
        },
      });
    }
    openMenu(el, items);
  },
  'new-section': async () => {
    const c = S.course(route().id);
    const data = await formModal({ title: 'Nueva sección', ok: 'Crear', fields: [{ name: 'name', label: 'Nombre', required: true, autofocus: true, placeholder: 'Ej. Wordpress, Antigravity, Videos...' }] });
    if (!data) return;
    c.sections.push({ id: uid(), name: data.name.trim() });
    save();
    toast('Arrastra videos a la nueva sección');
  },
  'section-menu': (el) => {
    const c = S.course(route().id);
    const s = c.sections.find((x) => x.id === el.dataset.id);
    const i = c.sections.indexOf(s);
    openMenu(el, [
      {
        label: 'Renombrar',
        icon: 'pencil',
        run: async () => {
          const d = await formModal({ title: 'Renombrar sección', fields: [{ name: 'name', label: 'Nombre', value: s.name, required: true, autofocus: true }] });
          if (d) (s.name = d.name.trim()), save();
        },
      },
      i > 0 && { label: 'Subir', icon: 'left', run: () => (c.sections.splice(i, 1), c.sections.splice(i - 1, 0, s), save()) },
      i < c.sections.length - 1 && { label: 'Bajar', icon: 'chev', run: () => (c.sections.splice(i, 1), c.sections.splice(i + 1, 0, s), save()) },
      '-',
      {
        label: 'Quitar sección (los videos se quedan)',
        icon: 'x',
        danger: true,
        run: () => {
          S.videos(c.id).forEach((v) => v.sectionId === s.id && (v.sectionId = null));
          c.sections = c.sections.filter((x) => x.id !== s.id);
          save();
        },
      },
    ].filter(Boolean));
  },

  // Elementos
  'open-item': () => openUrl(curItem()),
  'play-item': () => playItem(curItem()),
  opened: (el) => {
    const v = S.video(el.dataset.id);
    if (v) (v.openedAt = new Date().toISOString()), S.canEdit() && S.commit();
  },
  seek: (el) => {
    const v = curItem();
    if (!v) return;
    const t = Number(el.dataset.t);
    if (!v.localPath && !embedUrl(v.url)) return openUrl(v, timeUrl(v.url, t));
    const vid = $('.vp-player video');
    const frame = $('.vp-player iframe');
    if (vid) {
      vid.currentTime = t;
      vid.play();
    } else if (frame && youtubeId(v.url)) {
      ytCommand(frame, 'seekTo', [t, true]);
      ytCommand(frame, 'playVideo');
    } else playItem(v, t);
    $('.vp-player, .vp-thumb')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  'toggle-seen': (el) => {
    if (!requireEdit()) return;
    const v = S.video(el.dataset.id);
    v.watchedAt = v.watchedAt ? null : today();
    save();
  },
  'toggle-fav': () => {
    const v = curItem();
    v.favorite = !v.favorite;
    save();
  },
  rate: (el) => {
    const v = curItem();
    const n = Number(el.dataset.v);
    v.rating = v.rating === n ? 0 : n;
    save();
  },
  'geni-task': (el) => runTask(curItem(), el.dataset.task),
  'geni-ask-item': () => openGeni(),
  'geni-organize': () => organizeInbox(),
  'res-open': (el) => {
    ui.resCat = el.dataset.cat;
    render();
  },
  'res-back': () => {
    ui.resCat = null;
    render();
  },
  'tr-lang': (el) => {
    ui.transOrig = el.dataset.v === 'orig';
    render();
  },
  'tr-retry': async () => {
    const v = curItem();
    await S.retranscribe(v.id);
    transAsked.delete(v.id);
    toast('En cola para transcribir');
    pollJobs();
    ensureTranscript(v.id);
  },
  'add-folder': async () => {
    const d = await formModal({
      title: 'Agregar carpeta de videos',
      ok: 'Agregar',
      fields: [{ name: 'path', label: 'Ruta de la carpeta', required: true, autofocus: true, placeholder: 'Ej. D:/Cursos/Motion', hint: 'En el Explorador: clic en la barra de dirección de la carpeta, copia la ruta y pégala aquí.' }],
    });
    if (!d) return;
    try {
      const r = await S.saveFolders([...(ui.folders || []), d.path.trim().replace(/^"+|"+$/g, '')]);
      ui.folders = r.folders;
      render();
      toast('Carpeta agregada. Buscando videos...');
      scanAll(true);
    } catch (e) {
      toast(e.message, 'error');
    }
  },
  'drop-folder': async (el) => {
    const list = [...ui.folders];
    list.splice(Number(el.dataset.i), 1);
    const r = await S.saveFolders(list);
    ui.folders = r.folders;
    render();
    toast('Carpeta quitada. Los videos ya agregados se conservan.');
  },
  'scan-now': () => scanAll(true),
  'toggle-original': () => {
    ui.showOriginal = !ui.showOriginal;
    render();
  },
  'toggle-notes': () => {
    ui.notesEdit = !ui.notesEdit;
    render();
    if (ui.notesEdit) $('.notes-ta')?.focus();
  },
  'item-menu': (el) => {
    const v = curItem();
    const items = [
      { label: 'Copiar enlace', icon: 'copy', run: () => copyText(v.url) },
      { label: 'Abrir en el navegador', icon: 'external', run: () => openUrl(v) },
    ];
    if (S.canEdit()) {
      items.push(
        '-',
        {
          label: 'Editar título y enlace',
          icon: 'pencil',
          run: async () => {
            const d = await formModal({
              title: 'Editar',
              fields: [
                { name: 'title', label: 'Título', value: v.title, required: true },
                { name: 'url', label: 'Enlace', value: v.url, required: true },
                { name: 'channel', label: 'Canal / autor', value: v.channel },
                { name: 'kind', label: 'Tipo', type: 'select', value: kindOf(v), options: [{ value: 'video', label: 'Video' }, { value: 'page', label: 'Página o herramienta' }] },
              ],
            });
            if (d) Object.assign(v, d), save();
          },
        },
        {
          label: 'Mover a otro curso',
          icon: 'arrow',
          run: () => moveMenu(el, v),
        },
        {
          label: 'Volver a buscar miniatura y datos',
          icon: 'image',
          run: async () => {
            toast('Buscando...');
            const m = await S.api('/api/meta?url=' + encodeURIComponent(v.url)).catch(() => null);
            if (!m) return toast('No se pudo obtener información de ese enlace.', 'error');
            for (const k of ['thumbnail', 'thumbnailRemote', 'duration', 'description', 'channel']) if (m[k]) v[k] = m[k];
            save();
          },
        },
        '-',
        {
          label: 'Eliminar',
          icon: 'trash',
          danger: true,
          run: async () => {
            if (!(await confirmModal(`Se eliminará <strong>${esc(v.title || v.url)}</strong> con su resumen, pasos y recursos.`))) return;
            const back = v.courseId ? '#/course/' + v.courseId : '#/inbox';
            S.dropVideo(v.id);
            S.commit();
            go(back);
          },
        }
      );
    }
    openMenu(el, items);
  },

  // Temas
  'add-tag': (el) => {
    const v = curItem();
    const tags = el.value.split(',').map(F.cleanTag).filter(Boolean);
    for (const t of tags) if (!v.tags.includes(t)) v.tags.push(t);
    el.value = '';
    save();
    $('.tags-edit input')?.focus();
  },
  'drop-tag': (el) => {
    const v = curItem();
    v.tags = v.tags.filter((t) => t !== el.dataset.tag);
    save();
  },
  'rename-tag': async (el) => {
    const old = el.dataset.tag;
    const d = await formModal({ title: 'Renombrar tema', fields: [{ name: 'name', label: 'Nuevo nombre', value: old, required: true, autofocus: true }] });
    if (!d) return;
    const name = F.cleanTag(d.name);
    if (!name) return toast('Escribe un nombre con letras o números.', 'error');
    for (const v of S.allVideos()) if (v.tags.includes(old)) v.tags = [...new Set(v.tags.map((t) => (t === old ? name : t)))];
    S.commit();
    go('#/tag/' + encodeURIComponent(name));
  },
  'untag-all': async (el) => {
    const t = el.dataset.tag;
    if (!(await confirmModal(`Se quitará <strong>#${esc(t)}</strong> de todos los elementos.`, { ok: 'Quitar' }))) return;
    for (const v of S.allVideos()) v.tags = v.tags.filter((x) => x !== t);
    S.commit();
    go('#/');
  },

  // Paso a paso
  'add-step': (el) => {
    const v = curItem();
    const lines = el.value.split('\n').map((l) => l.trim()).filter(Boolean);
    stepLevel(v).list.push(...parseStepTree(lines.join('\n')));
    el.value = '';
    save();
    $('.add-step')?.focus();
  },
  // En un paso con subtareas, el check marca (o desmarca) todo lo que tiene dentro.
  'toggle-step': (el) => {
    const f = findStep(curItem().steps, el.dataset.sid);
    const kids = f.s.children || [];
    if (kids.length) {
      const all = (list) => list.every((s) => ((s.children || []).length ? all(s.children) : s.done));
      const set = (list, val) => list.forEach((s) => ((s.done = val), set(s.children || [], val)));
      const val = !all(kids);
      f.s.done = val;
      set(kids, val);
    } else f.s.done = !f.s.done;
    save();
  },
  'drop-step': (el) => {
    const f = findStep(curItem().steps, el.dataset.sid);
    f.list.splice(f.i, 1);
    save();
  },
  // Crea una subtarea y entra al paso (ahora es carpeta) para escribirla.
  'add-substep': (el) => {
    const f = findStep(curItem().steps, el.dataset.sid);
    const n = newStep();
    (f.s.children ||= []).push(n);
    ui.stepPath = [...(ui.stepPath || []), f.s.id];
    ui.focusStep = n.id;
    save();
  },
  'edit-step-title': (el) => {
    const view = el.closest('.step').querySelector('.step-view');
    if (view) startEditStep(view);
  },
  'step-open': (el, e) => {
    if (e.target.closest('textarea, .step-link')) return;
    ui.stepPath = [...(ui.stepPath || []), el.dataset.sid];
    render();
  },
  'step-back': () => {
    ui.stepPath = (ui.stepPath || []).slice(0, -1);
    render();
  },
  'step-jump': (el) => {
    ui.stepPath = (ui.stepPath || []).slice(0, Number(el.dataset.depth));
    render();
  },
  'paste-steps': async () => {
    const d = await formModal({
      title: 'Pegar paso a paso',
      ok: 'Agregar pasos',
      wide: true,
      fields: [{ name: 'text', label: 'Una línea por paso', type: 'textarea', rows: 10, required: true, placeholder: '1. Instalar Claude Desktop\n2. (02:34) Configurar la carpeta del proyecto\n   - Crear la carpeta\n   - Copiar los archivos de estilo\n3. Agregar las API keys de ElevenLabs y Kie', hint: 'Se quitan los números y viñetas solos. Las líneas con sangría quedan como subtareas del paso anterior. Si una línea empieza con un minuto (02:34) queda enlazada al video.' }],
    });
    if (!d) return;
    const v = curItem();
    stepLevel(v).list.push(...parseStepTree(d.text));
    save();
  },

  // Recursos
  'add-prompt': () => {
    const v = curItem();
    const r = { id: uid(), type: 'prompt', title: '', content: '' };
    v.resources.push(r);
    save();
    $(`.prompt textarea[data-rid="${r.id}"]`)?.focus();
  },
  'add-resource': (el) => {
    const v = curItem();
    openMenu(el, [
      { label: 'Enlace (GitHub, Drive, Notion...)', icon: 'link', run: () => resourceForm(v, null) },
      { label: 'Archivo o carpeta de este PC', icon: 'folder', run: () => resourceForm(v, null, 'file') },
    ]);
  },
  'add-image': async () => {
    const v = curItem();
    const files = await pickFiles('image/*');
    if (!files.length) return;
    await uploadImages(files, v);
    save();
  },
  'res-cat': (el) => {
    const r = resFor(el);
    openMenu(el, [
      { header: 'Categoría' },
      ...RES_CATS.map((c) => ({ label: c.label + (resCat(r) === c.k ? '  (actual)' : ''), icon: c.icon, run: () => ((r.cat = c.k), save(), toast('Movido a ' + c.label)) })),
    ]);
  },
  'open-file': async (el) => {
    const r = resFor(el);
    const res = await S.api('/api/open', { method: 'POST', body: { path: r.path } }).catch((e) => ({ error: e.message }));
    if (!res.ok) toast(res.error || 'No se pudo abrir', 'error');
  },
  'reveal-file': async (el) => {
    const r = resFor(el);
    const res = await S.api('/api/open', { method: 'POST', body: { path: r.path, reveal: true } }).catch((e) => ({ error: e.message }));
    if (!res.ok) toast(res.error || 'No se pudo abrir', 'error');
  },
  'toggle-studio': () => toggleStudio(),
  'toggle-local': () => {
    S.setHideLocal(!S.hidingLocal());
    toast(S.hidingLocal() ? 'Ocultando los videos de tus carpetas' : 'Mostrando también los videos de tus carpetas');
    render();
  },
  'studio-use-prompt': (el) => usePrompt(el.dataset.rid),
  // Prompt completo en una ventana, para leerlo cómodo (con copiar y llevar al Estudio).
  'open-prompt': (el) => {
    const r = resFor(el);
    if (!r) return;
    const text = r.content || '';
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const m = openModal({
      title: r.title || 'Prompt',
      wide: true,
      cls: 'prompt-modal',
      body: `<div class="prompt-read">${text ? esc(text) : '<span class="muted">Este prompt está vacío.</span>'}</div>`,
      footer: `<span class="muted prompt-meta">${text.length.toLocaleString('es')} caracteres · ${words.toLocaleString('es')} palabras</span><span class="grow"></span>
        <button class="btn" data-pm="studio">${icon('studio')} Usar en el Estudio</button>
        <button class="btn primary" data-pm="copy">${icon('copy')} Copiar</button>`,
    });
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pm]');
      if (!b) return;
      if (b.dataset.pm === 'copy') copyText(text, b);
      if (b.dataset.pm === 'studio') {
        m.close();
        usePrompt(r.id);
      }
    });
  },
  'copy-res': (el) => {
    const r = resFor(el);
    copyText(r.type === 'prompt' ? r.content || '' : r.url || r.path || '', el.classList.contains('copy-btn') ? el : null);
  },
  'edit-res': (el) => resourceForm(itemFor(el), resFor(el)),
  'drop-res': async (el, e) => {
    e.stopPropagation();
    const v = itemFor(el);
    const r = v.resources.find((x) => x.id === el.dataset.rid);
    if (r.type === 'prompt' && r.content && !(await confirmModal('Se eliminará este prompt.'))) return;
    v.resources = v.resources.filter((x) => x.id !== r.id);
    save();
  },
  lightbox: (el) => lightbox(el.dataset.src),
  'copy-code': (el) => copyText(el.parentElement.querySelector('code').textContent),
  'copy-text': (el) => copyText(el.dataset.text),
  'import-desc-links': async () => {
    const v = curItem();
    const links = descLinks(v);
    const m = openModal({
      title: 'Enlaces de la descripción',
      wide: true,
      body: `<p class="hint" style="margin-top:0">Marca los que quieras guardar como recursos. Ya van separados por categoría.</p>${RES_CATS.map((c) => {
        const idx = links.map((u, i) => [u, i]).filter(([u]) => autoCat({ url: u }) === c.k);
        if (!idx.length) return '';
        return `<div class="res-group-head" style="margin-top:12px">${icon(c.icon)}<span>${c.label}</span></div>${idx.map(([u, i]) => `<label class="imp-row"><input type="checkbox" data-i="${i}" ${c.k === 'video' ? '' : 'checked'}><span class="imp-t">${esc(u)}</span><span class="hint">${esc(hostOf(u))}</span></label>`).join('')}`;
      }).join('')}`,
      footer: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>Guardar marcados</button>`,
    });
    m.el.querySelector('[data-ok]').addEventListener('click', () => {
      $$('input[data-i]:checked', m.el).forEach((c) => {
        const url = links[Number(c.dataset.i)];
        v.resources.push({ id: uid(), type: 'link', url, title: '', cat: autoCat({ url }) });
      });
      m.close();
      save();
    });
  },

  // Ajustes
  'export-json': () => F.exportAllJson(),
  'export-md': () => F.exportAllMd(),
  'import-json': async () => {
    const [f] = await pickFiles('.json,application/json', false);
    if (f) F.importJsonFile(f);
  },
  'import-bookmarks': async () => {
    const [f] = await pickFiles('.html,.htm,text/html', false);
    if (f) F.importBookmarksFile(f);
  },
  'open-data-dir': () => S.api('/api/open-data-dir', { method: 'POST' }),
  'set-pin': async () => {
    const d = await formModal({ title: 'PIN para editar desde el celular', fields: [{ name: 'pin', label: 'PIN (4 a 8 números)', type: 'password', inputmode: 'numeric', required: true, autofocus: true }] });
    if (!d) return;
    try {
      await S.api('/api/pin', { method: 'POST', body: { pin: d.pin } });
      await S.loadSession();
      toast('PIN guardado');
      render();
    } catch (e) {
      toast(e.message, 'error');
    }
  },
  'unset-pin': async () => {
    await S.api('/api/pin', { method: 'POST', body: { pin: '' } });
    await S.loadSession();
    render();
  },
};

// Fondo retro tipo CRT: ruido de píxeles generado una vez, escalado sin suavizar.
function setupCrt() {
  const make = (shade) => {
    const w = 180;
    const h = 120;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const r = Math.random();
      img.data[i] = img.data[i + 1] = img.data[i + 2] = shade;
      img.data[i + 3] = r < 0.5 ? 0 : Math.round((r - 0.5) * 28);
    }
    ctx.putImageData(img, 0, 0);
    return `url(${c.toDataURL()})`;
  };
  document.documentElement.style.setProperty('--noise-dark', make(40));
  document.documentElement.style.setProperty('--noise-light', make(235));
  applyBg();
}

// Fondos: dots (trama de píxeles), grain (grano), scan (líneas CRT), off (liso).
function applyBg() {
  const bg = LS.get('gl-bg', 'dots');
  document.body.classList.remove('crt', 'bg-dots', 'bg-scan');
  if (bg === 'grain') document.body.classList.add('crt');
  if (bg === 'dots') document.body.classList.add('bg-dots');
  if (bg === 'scan') document.body.classList.add('bg-scan');
}

function setTheme(t) {
  LS.set('gl-theme', t);
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  render();
}

// ---------- Eventos ----------

const typing = (el) => el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (el && !el.disabled) {
    const fn = A[el.dataset.action];
    if (fn) {
      if (el.tagName === 'BUTTON' || el.closest('[data-href]')) e.stopPropagation();
      if (el.tagName === 'BUTTON') e.preventDefault();
      // Un fallo (sin conexión, sin permiso) se muestra en vez de quedarse callado.
      Promise.resolve(fn(el, e)).catch((err) => toast(err.message, 'error'));
      return;
    }
  }
  const card = e.target.closest('[data-href]');
  if (card && !e.target.closest('a, button, input, select, textarea, label')) {
    if (e.ctrlKey || e.metaKey) window.open(card.dataset.href);
    else go(card.dataset.href);
  }
});

document.addEventListener('dblclick', (e) => {
  if (e.target.closest('[data-dbl="notes"]') && S.canEdit() && !e.target.closest('a, button')) A['toggle-notes']();
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.change === 'move-item') {
    const v = S.video(el.dataset.id);
    moveItem(v, el.value);
    save();
    toast('Movido a ' + (S.course(el.value)?.name || 'Sin organizar'));
  }
  if (el.dataset.field === 'watchedAt') {
    curItem().watchedAt = el.value || null;
    save(false);
  }
});

// Campos que se guardan mientras escribes, sin redibujar.
document.addEventListener('input', (e) => {
  const el = e.target;
  // Línea vacía cuando no hay pasos: al escribir se vuelve un paso real.
  if (el.dataset.ghost && el.value.trim() && S.canEdit()) {
    const v = curItem();
    const n = { ...newStep(), text: el.value };
    stepLevel(v).list.push(n);
    ui.focusStep = n.id;
    save();
    return;
  }
  const f = el.dataset.field;
  if (!f) return;
  const v = curItem();
  if (!v || !S.canEdit()) return;
  if (f === 'notes') v.notes = el.value;
  if (f === 'step') {
    const found = findStep(v.steps, el.dataset.sid);
    if (found) found.s.text = el.value;
    autosize(el);
  }
  if (f === 'res-title' || f === 'res-content') {
    const r = v.resources.find((x) => x.id === el.dataset.rid);
    if (r) r[f === 'res-title' ? 'title' : 'content'] = el.value;
  }
  S.commit();
});

document.addEventListener('keydown', (e) => {
  const el = e.target;
  if (el.dataset?.enter && (e.key === 'Enter' || (e.key === ',' && el.dataset.enter === 'add-tag'))) {
    e.preventDefault();
    if (el.value.trim()) A[el.dataset.enter](el, e);
    return;
  }
  if (el.classList?.contains('step-in') && stepKey(el, e)) return;
  // Las tarjetas también se abren con el teclado.
  if (e.key === 'Enter' && el.matches?.('[data-href]')) {
    e.preventDefault();
    return go(el.dataset.href);
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!anyModalOpen()) F.openSearch();
    return;
  }
  if (typing(el) || anyModalOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '/') {
    e.preventDefault();
    F.openSearch();
  } else if (e.key === 'n' && S.canEdit()) {
    e.preventDefault();
    F.openAddModal();
  }
});

// Pegar: enlaces abren "Agregar"; imágenes van a capturas o a las notas.
document.addEventListener('paste', async (e) => {
  if (!S.canEdit() || anyModalOpen()) return;
  const el = e.target;
  const cd = e.clipboardData;
  let files = [...(cd?.files || [])].filter((f) => f.type.startsWith('image/'));
  // Algunas herramientas de captura solo llenan "items".
  if (!files.length && cd?.items) files = [...cd.items].filter((it) => it.kind === 'file' && it.type.startsWith('image/')).map((it) => it.getAsFile()).filter(Boolean);
  const v = curItem();
  if (files.length && v) {
    e.preventDefault();
    const srcs = await uploadImages(files, el.classList?.contains('notes-ta') ? null : v);
    if (el.classList?.contains('notes-ta')) {
      const ins = srcs.map((s) => `![captura](${s})`).join('\n');
      el.setRangeText('\n' + ins + '\n', el.selectionStart, el.selectionEnd, 'end');
      v.notes = el.value;
      S.commit();
    } else {
      toast(files.length > 1 ? 'Capturas guardadas' : 'Captura guardada');
      save();
    }
    return;
  }
  if (typing(el)) return;
  const text = e.clipboardData?.getData('text') || '';
  if (extractUrls(text).length) {
    e.preventDefault();
    F.openAddModal({ text });
  }
});

// Miniatura local rota -> intenta la remota; si no, queda el marcador.
document.addEventListener(
  'error',
  (e) => {
    const img = e.target;
    if (img.tagName !== 'IMG') return;
    if (img.dataset.fallback) {
      img.src = img.dataset.fallback;
      img.removeAttribute('data-fallback');
    } else img.remove();
  },
  true
);

// ---------- Arrastrar y soltar ----------

let drag = null; // { type, id, el }

document.addEventListener('dragstart', (e) => {
  const el = e.target.closest?.('[data-drag]');
  if (!el || !S.canEdit()) return;
  if (e.target.closest('input, textarea')) return;
  drag = { type: el.dataset.drag, id: el.dataset.id, el };
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', el.dataset.id);
  document.body.classList.add('dragging');
  requestAnimationFrame(() => el.classList.add('dragging-el'));
});

function dropTargetFor(e) {
  if (!drag) return null;
  const side = e.target.closest('[data-drop]');
  if (side) {
    const t = side.dataset.drop;
    if ((drag.type === 'video' || drag.type === 'page') && (t === 'course' || t === 'inbox')) return side;
    if (drag.type === 'course' && t === 'area') return side;
  }
  return null;
}

const sortTypes = { video: ['video'], page: ['page'], course: ['course'], step: ['step'] };

document.addEventListener('dragover', (e) => {
  if (!drag) return;
  $$('.drop-on').forEach((n) => n.classList.remove('drop-on'));
  const target = dropTargetFor(e);
  if (target) {
    e.preventDefault();
    target.classList.add('drop-on');
    return;
  }
  const grid = e.target.closest('[data-sort]');
  if (!grid || !sortTypes[drag.type].includes(grid.dataset.sort)) return;
  // Los pasos solo se reordenan dentro de su misma lista (para cambiar de nivel: Tab / Shift+Tab).
  if (drag.type === 'step' && drag.el.parentNode !== grid) return;
  e.preventDefault();
  const over = e.target.closest('[data-drag]');
  if (over && over !== drag.el && grid.contains(over) && (drag.type !== 'step' || over.parentNode === grid)) {
    const r = over.getBoundingClientRect();
    const horizontal = getComputedStyle(grid).display === 'grid' && grid.classList.contains('grid');
    const after = horizontal ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
    over.parentNode.insertBefore(drag.el, after ? over.nextSibling : over);
  } else if (!over && !grid.contains(drag.el)) {
    grid.insertBefore(drag.el, grid.querySelector('.add') || null);
  }
});

document.addEventListener('drop', (e) => {
  if (!drag) return;
  e.preventDefault();
  const target = dropTargetFor(e);
  if (target) {
    if (target.dataset.drop === 'area') {
      const c = S.course(drag.id);
      c.areaId = target.dataset.id;
      c.order = S.nextOrder(S.courses(c.areaId));
      toast('Curso movido a ' + S.area(c.areaId).name);
    } else {
      const v = S.video(drag.id);
      moveItem(v, target.dataset.drop === 'inbox' ? '__inbox' : target.dataset.id);
      toast('Movido a ' + (S.course(v.courseId)?.name || 'Sin organizar'));
    }
  } else persistOrder();
  endDrag();
  save();
});

document.addEventListener('dragend', () => {
  if (drag) {
    endDrag();
    render();
  }
});

function endDrag() {
  drag = null;
  document.body.classList.remove('dragging');
  $$('.drop-on').forEach((n) => n.classList.remove('drop-on'));
}

// Lee el orden visible del DOM y lo guarda.
function persistOrder() {
  const t = drag.type;
  if (t === 'course') {
    $$('[data-sort="course"]').forEach((g) => $$('[data-drag="course"]', g).forEach((el, i) => Object.assign(S.course(el.dataset.id), { areaId: g.dataset.area, order: i })));
  } else if (t === 'video' || t === 'page') {
    $$(`[data-sort="${t}"]`).forEach((g) =>
      $$('[data-drag]', g).forEach((el, i) => {
        const v = S.video(el.dataset.id);
        v.order = i;
        if (t === 'video') v.sectionId = g.dataset.section || null;
      })
    );
  } else if (t === 'step') {
    // Ordena el nivel abierto según el orden visible.
    const list = stepLevel(curItem()).list;
    const ids = $$('.steps-panel ol[data-sort="step"] > li').map((li) => li.dataset.id);
    list.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  }
}

// ---------- Inicio ----------

window.addEventListener('hashchange', render);

window.addEventListener('focus', async () => {
  if (await S.refreshIfChanged()) softRender();
});

window.addEventListener('beforeunload', (e) => {
  if (S.hasPending()) e.preventDefault();
});

async function start() {
  setupCrt();
  S.configure({ onChange: (full) => (full ? render() : softRender()), onToast: toast });
  F.setApp({ render, route });
  setGeniApp({ render, route, curItem });
  setStudioApp({ curItem });
  setSavedApp({ render, softRender });
  views.saved = savedView;
  try {
    await S.loadSession();
    await S.loadLibs();
    await S.load();
  } catch (e) {
    $('#view').innerHTML = `<div class="empty"><h3>No se pudo conectar con Genial Learn</h3><p>${esc(e.message)}. Verifica que el programa siga abierto en el PC.</p></div>`;
    return;
  }
  render();
  mountGeni();
  mountStudio();
  mountSaved();
  if (S.canEdit()) {
    S.resumeMetaQueue();
    S.translatePending();
    scanAll();
  }
  S.loadTranscripts();
  pollJobs();
}

start();

// Filtro dentro de la transcripción (sin redibujar la página).
document.addEventListener('input', (e) => {
  if (!e.target.matches('[data-tr-q]')) return;
  const q = norm(e.target.value.trim());
  let shown = 0;
  for (const b of $$('.tr-seg')) {
    const ok = !q || norm(b.textContent).includes(q);
    b.hidden = !ok;
    if (ok) shown++;
  }
  $('.tr-list')?.classList.toggle('filtered', Boolean(q));
  const foot = $('.tr-count');
  if (foot) foot.textContent = q ? `${shown} coincidencias` : '';
});

// Avance de los videos locales, para "Seguir viendo".
document.addEventListener(
  'timeupdate',
  (e) => {
    const vid = e.target;
    if (vid.tagName !== 'VIDEO' || !vid.closest('.vp-player')) return;
    const v = ui.playing && S.video(ui.playing);
    if (!v || !S.canEdit()) return;
    if (Math.abs((v.position || 0) - vid.currentTime) >= 10) {
      v.position = Math.floor(vid.currentTime);
      S.commit();
    }
  },
  true
);

// Teclado dentro de un paso:
//   Enter       -> nuevo paso debajo, al mismo nivel
//   Tab         -> se vuelve subtarea del paso de arriba
//   Shift+Tab   -> sube un nivel
//   Retroceso   -> en un paso vacío, lo borra
function stepKey(el, e) {
  const v = curItem();
  const f = v && findStep(v.steps, el.dataset.sid);
  if (!f || !S.canEdit()) return false;
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    const n = newStep();
    f.list.splice(f.i + 1, 0, n);
    ui.focusStep = n.id;
    save();
    return true;
  }
  if (e.key === 'Tab' && !e.shiftKey) {
    e.preventDefault();
    if (f.i === 0) return true;
    const prev = f.list[f.i - 1];
    f.list.splice(f.i, 1);
    (prev.children ||= []).push(f.s);
    ui.focusStep = f.s.id;
    save();
    return true;
  }
  if (e.key === 'Tab' && e.shiftKey) {
    e.preventDefault();
    if (!f.parent) return true;
    const up = findStep(v.steps, f.parent.id);
    f.list.splice(f.i, 1);
    up.list.splice(up.i + 1, 0, f.s);
    ui.focusStep = f.s.id;
    save();
    return true;
  }
  if (e.key === 'Backspace' && !el.value && !(f.s.children || []).length) {
    e.preventDefault();
    const before = f.i > 0 ? f.list[f.i - 1] : f.parent;
    f.list.splice(f.i, 1);
    if (before) ui.focusStep = before.id;
    save();
    return true;
  }
  return false;
}

// Recuerda si el resumen está abierto o plegado.
document.addEventListener(
  'toggle',
  (e) => {
    if (e.target.matches?.('[data-sum]')) ui.sumOpen = e.target.open;
  },
  true
);

// ---------- Edición del texto de los pasos ----------

// Cambia la vista del paso por un campo editable, en el mismo lugar.
function startEditStep(view) {
  if (!S.canEdit()) return;
  const v = curItem();
  const f = v && findStep(v.steps, view.dataset.sid);
  if (!f) return;
  ui.editStep = f.s.id;
  const tpl = document.createElement('template');
  tpl.innerHTML = stepText(f.s, view.dataset.ph);
  const ta = tpl.content.firstElementChild;
  view.replaceWith(ta);
  autosize(ta);
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
}

document.addEventListener('click', (e) => {
  const view = e.target.closest('.step-view');
  if (!view || e.target.closest('.step-link')) return;
  // En las carpetas el clic abre; para editar su título se usa doble clic.
  if (view.closest('.step-folder')) return;
  e.stopPropagation();
  startEditStep(view);
});



// Al salir del campo, vuelve a mostrarse el texto con sus enlaces.
document.addEventListener('focusout', (e) => {
  const ta = e.target;
  if (!ta.classList?.contains('step-in') || !ta.isConnected) return;
  const v = curItem();
  const f = v && findStep(v.steps, ta.dataset.sid);
  if (!f) return;
  if (ui.editStep === f.s.id) ui.editStep = null;
  // Un paso que quedó vacío se borra solo.
  if (!f.s.text.trim()) {
    if ((f.s.children || []).length) return;
    f.list.splice(f.i, 1);
    S.commit();
    setTimeout(() => (route().view === 'item' ? softRender() : null), 0);
    return;
  }
  const tpl = document.createElement('template');
  tpl.innerHTML = stepText(f.s, ta.placeholder);
  ta.replaceWith(tpl.content.firstElementChild);
});

// ---------- Mover a (menú por niveles: áreas -> cursos) ----------

function moveMenu(anchor, v) {
  const doMove = (courseId) => {
    moveItem(v, courseId);
    save();
    const c = S.course(courseId);
    toast('Movido a ' + (c ? `${S.area(c.areaId)?.name || ''} › ${c.name}` : 'Sin organizar'));
  };
  const openArea = (a) => {
    const cs = S.courses(a.id).filter((c) => c.name.trim().toLowerCase() !== 'general');
    openMenu(anchor, [
      { label: 'Áreas', icon: 'left', run: () => moveMenu(anchor, v) },
      { header: a.name },
      { label: 'General', icon: 'inbox', current: S.course(v.courseId)?.areaId === a.id && S.course(v.courseId)?.name.trim().toLowerCase() === 'general', run: () => doMove(S.generalCourse(a.id).id) },
      ...cs.map((c) => ({ label: c.name, icon: 'folder', current: c.id === v.courseId, run: () => doMove(c.id) })),
      '-',
      {
        label: 'Nuevo curso...',
        icon: 'plus',
        run: async () => {
          const d = await formModal({ title: `Nuevo curso en ${a.name}`, ok: 'Crear y mover', fields: [{ name: 'name', label: 'Nombre del curso', required: true, autofocus: true }] });
          if (d) doMove(S.addCourse({ areaId: a.id, name: d.name.trim() }).id);
        },
      },
    ]);
  };
  openMenu(anchor, [
    { header: 'Mover a' },
    ...S.areas().map((a) => ({ label: a.name, icon: a.icon || 'folder', color: a.color, chev: true, current: S.course(v.courseId)?.areaId === a.id, run: () => openArea(a) })),
    '-',
    { label: 'Sin organizar', icon: 'inbox', current: !v.courseId, run: () => doMove('__inbox') },
  ]);
}

A['move-menu'] = (el) => moveMenu(el, S.video(el.dataset.id));

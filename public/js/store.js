// Estado de la biblioteca, guardado en el servidor y consultas.
import { uid, urlKey } from './util.js';

const state = { db: null, lib: 'main', libs: [], session: { local: true, canEdit: true }, onChange: () => {}, onToast: () => {} };

try {
  state.lib = localStorage.getItem('gl-lib') || 'main';
} catch {}

export const libs = () => state.libs;
export const lib = () => state.libs.find((l) => l.id === state.lib) || state.libs[0];
const dataUrl = () => '/api/data?lib=' + encodeURIComponent(state.lib);

export async function loadLibs() {
  state.libs = await api('/api/libraries');
  if (!state.libs.some((l) => l.id === state.lib)) state.lib = state.libs[0].id;
  return state.libs;
}

// Cambia de biblioteca: guarda lo pendiente y carga la otra.
export async function switchLib(id) {
  if (timer) {
    clearTimeout(timer);
    await flush();
  }
  state.lib = id;
  try {
    localStorage.setItem('gl-lib', id);
  } catch {}
  await load();
}

export async function saveLib(fields) {
  const l = await api('/api/libraries', { method: 'POST', body: fields });
  await loadLibs();
  return l;
}

// ---------- Ocultar videos locales ----------
// Solo cambia lo que se muestra: guardar y escanear usan siempre la lista completa (state.db).
export const isLocalVideo = (v) => Boolean(v.localPath) || /^file:/i.test(v.url || '');
let hideLocal = false;
try {
  hideLocal = localStorage.getItem('gl-hide-local') === '1';
} catch {}
export const hidingLocal = () => hideLocal;
export function setHideLocal(on) {
  hideLocal = Boolean(on);
  try {
    localStorage.setItem('gl-hide-local', hideLocal ? '1' : '0');
  } catch {}
}
const shown = (list) => (hideLocal ? list.filter((v) => !isLocalVideo(v)) : list);
// Un curso se oculta si todos sus videos son locales (los cursos vacíos siguen visibles).
const courseShown = (c) => {
  if (!hideLocal) return true;
  const vs = state.db.videos.filter((v) => v.courseId === c.id);
  return !vs.length || vs.some((v) => !isLocalVideo(v));
};
let view = null;
export const db = () => {
  if (!hideLocal) return state.db;
  const d = state.db;
  if (!view || view.src !== d || view.vref !== d.videos || view.vlen !== d.videos.length || view.cref !== d.courses || view.clen !== d.courses.length) {
    view = { src: d, vref: d.videos, vlen: d.videos.length, cref: d.courses, clen: d.courses.length, data: { ...d, videos: shown(d.videos), courses: d.courses.filter(courseShown) } };
  }
  return view.data;
};
// Lista completa, para tareas internas (escanear carpetas, renombrar temas).
export const allVideos = () => state.db.videos;
export const session = () => state.session;
export const canEdit = () => Boolean(state.session.canEdit);
export const configure = (opts) => Object.assign(state, opts);

// ---------- API ----------

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'x-genial-learn': '1' };
  let pin = null;
  try {
    pin = sessionStorage.getItem('gl-pin');
  } catch {}
  if (pin) headers['x-pin'] = pin;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(j.error || 'HTTP ' + r.status);
    e.status = r.status;
    e.data = j.data;
    throw e;
  }
  return j;
}

export async function loadSession() {
  state.session = await api('/api/session');
  return state.session;
}

export async function load() {
  state.db = migrate(await api(dataUrl()));
  return state.db;
}

function migrate(d) {
  d.areas ??= [];
  d.courses ??= [];
  d.videos ??= [];
  d.areas.forEach((a, i) => (a.order ??= i));
  d.courses.forEach((c) => (c.sections ??= []));
  for (const v of d.videos) {
    v.steps ??= [];
    v.timestamps ??= [];
    v.resources ??= [];
    v.tags ??= [];
  }
  return d;
}

// ---------- Guardado ----------

let timer = null;
let saving = false;
let again = false;
export const hasPending = () => Boolean(timer) || saving;

export function commit() {
  clearTimeout(timer);
  timer = setTimeout(flush, 350);
}

// Guarda ya y espera a que el servidor lo tenga (para pasos que dependen de lo guardado).
export async function saveNow() {
  clearTimeout(timer);
  timer = null;
  while (saving) await new Promise((r) => setTimeout(r, 50));
  await flush();
}

async function flush() {
  timer = null;
  if (saving) {
    again = true;
    return;
  }
  saving = true;
  try {
    const r = await api(dataUrl(), { method: 'PUT', body: { rev: state.db.rev, data: state.db } });
    state.db.rev = r.rev;
  } catch (e) {
    if (e.status === 409 && e.data) {
      state.db = migrate(e.data);
      state.onToast('Se cargaron cambios hechos desde otro dispositivo.');
      state.onChange(true);
    } else {
      state.onToast(e.message || 'No se pudo guardar', 'error');
    }
  }
  saving = false;
  if (again) {
    again = false;
    flush();
  }
}

// Al volver a la ventana, trae cambios hechos desde otro dispositivo.
export async function refreshIfChanged() {
  if (hasPending()) return false;
  try {
    const d = await api(dataUrl());
    if (d.rev !== state.db.rev) {
      state.db = migrate(d);
      return true;
    }
  } catch {}
  return false;
}

// ---------- Consultas ----------

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);

export const areas = () => [...state.db.areas].sort(byOrder);
export const area = (id) => state.db.areas.find((a) => a.id === id);
export const course = (id) => state.db.courses.find((c) => c.id === id);
export const video = (id) => state.db.videos.find((v) => v.id === id);
export const courses = (areaId) => state.db.courses.filter((c) => c.areaId === areaId && courseShown(c)).sort(byOrder);
export const videos = (courseId) => shown(state.db.videos).filter((v) => (v.courseId || null) === courseId).sort(byOrder);
export const inbox = () => videos(null);
export const areaOfVideo = (v) => area(course(v.courseId)?.areaId);

// Orden de lectura del curso: primero los videos sin sección, luego cada sección.
export function sequence(courseId) {
  const c = course(courseId);
  const all = videos(courseId);
  if (!c) return all;
  const ids = new Set(c.sections.map((s) => s.id));
  const out = all.filter((v) => !v.sectionId || !ids.has(v.sectionId));
  for (const s of c.sections) out.push(...all.filter((v) => v.sectionId === s.id));
  return out;
}

export function stats(courseId) {
  const list = videos(courseId);
  return {
    total: list.length,
    watched: list.filter((v) => v.watchedAt).length,
    dur: list.reduce((a, v) => a + (v.duration || 0), 0),
  };
}

export function allTags() {
  const m = new Map();
  for (const v of shown(state.db.videos)) for (const t of v.tags) m.set(t, (m.get(t) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function findByUrl(url) {
  const k = urlKey(url);
  return state.db.videos.find((v) => urlKey(v.url) === k);
}

export const nextOrder = (list) => list.reduce((m, x) => Math.max(m, (x.order ?? 0) + 1), 0);

// ---------- Crear y quitar ----------

export function addArea(fields) {
  const a = { id: uid(), name: 'Nueva área', description: '', color: '#9a948a', icon: 'folder', order: nextOrder(state.db.areas), ...fields };
  state.db.areas.push(a);
  return a;
}

export function addCourse(fields) {
  const c = {
    id: uid(),
    name: 'Nuevo curso',
    description: '',
    pinned: false,
    sections: [],
    createdAt: new Date().toISOString(),
    order: nextOrder(courses(fields.areaId)),
    ...fields,
  };
  state.db.courses.push(c);
  return c;
}

export function addVideo(fields) {
  const v = {
    id: uid(),
    courseId: null,
    sectionId: null,
    url: '',
    platform: '',
    title: '',
    channel: '',
    description: '',
    duration: 0,
    thumbnail: '',
    thumbnailRemote: '',
    notes: '',
    steps: [],
    timestamps: [],
    resources: [],
    tags: [],
    rating: 0,
    favorite: false,
    watchedAt: null,
    openedAt: null,
    createdAt: new Date().toISOString(),
    ...fields,
  };
  v.order = fields.order ?? nextOrder(videos(v.courseId || null));
  state.db.videos.push(v);
  return v;
}

export function dropVideo(id) {
  state.db.videos = state.db.videos.filter((v) => v.id !== id);
}

export function dropCourse(id) {
  state.db.videos = state.db.videos.filter((v) => v.courseId !== id);
  state.db.courses = state.db.courses.filter((c) => c.id !== id);
}

export function replaceAll(data) {
  data.rev = state.db.rev;
  state.db = migrate(data);
}

// ---------- Metadatos (título, miniatura...) ----------

const metaCache = new Map();
export function getMeta(url) {
  if (!metaCache.has(url)) {
    metaCache.set(url, api('/api/meta?url=' + encodeURIComponent(url)).catch(() => null));
  }
  return metaCache.get(url);
}

export function applyMeta(v, m) {
  if (m) {
    if (m.title && (v.autoTitle || !v.title || v.title === v.url)) v.title = m.title;
    for (const k of ['channel', 'description', 'duration', 'thumbnail', 'thumbnailRemote']) {
      if (m[k] && !v[k]) v[k] = m[k];
    }
    if (m.platform) v.platform = m.platform;
    if (m.lang) v.lang = m.lang;
    if (m.titleOriginal && !v.titleOriginal) v.titleOriginal = m.titleOriginal;
    if (m.descriptionOriginal && !v.descriptionOriginal) v.descriptionOriginal = m.descriptionOriginal;
  }
  v.autoTitle = undefined;
  v.needsMeta = undefined;
}

const queue = [];
let active = 0;

export function enqueueMeta(id) {
  if (!queue.includes(id)) queue.push(id);
  pump();
}

export function resumeMetaQueue() {
  for (const v of state.db.videos) if (v.needsMeta) enqueueMeta(v.id);
}

// Traduce al español lo que se guardó antes de existir la traducción.
let translating = false;
export async function translatePending() {
  if (translating) return;
  translating = true;
  try {
    for (const v of [...state.db.videos]) {
      if (v.lang || (!v.title && !v.description) || v.needsMeta) continue;
      let r;
      try {
        r = await api('/api/translate', { method: 'POST', body: { texts: [v.title, v.description] } });
      } catch {
        break; // sin conexión o servicio caído: se reintenta en la próxima apertura
      }
      const cur = video(v.id);
      if (!cur) continue;
      cur.lang = r.lang || 'es';
      if (r.lang && r.lang !== 'es') {
        cur.titleOriginal = cur.title;
        cur.descriptionOriginal = cur.description;
        cur.title = r.texts[0] || cur.title;
        cur.description = r.texts[1] || cur.description;
      }
      commit();
      state.onChange(false);
    }
  } finally {
    translating = false;
  }
}

function pump() {
  while (active < 3 && queue.length) {
    const id = queue.shift();
    const v = video(id);
    if (!v) continue;
    active++;
    getMeta(v.url)
      .then((m) => {
        const cur = video(id);
        if (!cur) return;
        applyMeta(cur, m);
        commit();
        state.onChange(false);
      })
      .finally(() => {
        active--;
        pump();
      });
  }
}

// ---------- Transcripciones ----------

const trans = { index: {}, loadedLib: null, full: new Map(), jobs: { busy: false, queued: 0, jobs: [] } };
const libParam = () => 'lib=' + encodeURIComponent(state.lib);

// Índice compacto para el buscador: { videoId: { lang, seg: [[segundo, texto, textoEs]] } }
export async function loadTranscripts(force = false) {
  if (!force && trans.loadedLib === state.lib) return trans.index;
  try {
    trans.index = await api('/api/transcripts?' + libParam());
    trans.loadedLib = state.lib;
  } catch {}
  return trans.index;
}
export const transcriptIndex = () => (trans.loadedLib === state.lib ? trans.index : {});

// Transcripción completa de un video (o su estado si aún no existe).
export async function fetchTranscript(id) {
  const d = await api(`/api/transcript?id=${encodeURIComponent(id)}&${libParam()}`);
  trans.full.set(id, d);
  return d;
}
export const transcript = (id) => trans.full.get(id);

export async function retranscribe(id) {
  trans.full.delete(id);
  return api('/api/transcribe?' + libParam(), { method: 'POST', body: { id } });
}

export async function loadJobs() {
  try {
    trans.jobs = await api('/api/jobs?' + libParam());
  } catch {}
  return trans.jobs;
}
export const jobs = () => trans.jobs;
export const jobOf = (id) => trans.jobs.jobs.find((j) => j.id === id);
export const activeJobs = () => trans.jobs.jobs.filter((j) => j.state === 'queued' || j.state === 'running' || j.state === 'translating');

// ---------- Carpetas locales ----------

export const getFolders = () => api('/api/folders?' + libParam());
export const saveFolders = (folders) => api('/api/folders?' + libParam(), { method: 'POST', body: { folders } });
export const scanFolders = () => api('/api/scan?' + libParam());

// Pasa un video al primer lugar de la cola de transcripción (sin repetir si ya existe).
export const prioritizeTranscript = (id) => api('/api/transcribe?' + libParam(), { method: 'POST', body: { id, priority: true } }).catch(() => {});

// Curso "General" de un área (se crea la primera vez que se usa).
export function generalCourse(areaId) {
  const g = courses(areaId).find((c) => c.name.trim().toLowerCase() === 'general');
  return g || addCourse({ areaId, name: 'General', order: -1 });
}

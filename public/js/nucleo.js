// Rutas, dibujo de la página y ayudas que usan los demás módulos.
import { $, $$ } from './util.js';
import * as S from './store.js';
import { toast, anyModalOpen } from './ui.js';
import { ui, sidebarHtml, topbarHtml, views } from './views.js';
import * as F from './features.js';
import { geniRouteChanged, mountGeniSettings } from './geni.js';
import { savedRouteChanged } from './saved.js';
import { studioRouteChanged, mountStudioSettings } from './studio.js';
import { ensureTranscript, updateJobChip } from './transcripcion.js';
import { playItem } from './reproductor.js';

// ---------- Rutas ----------

export function route() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const parts = path.split('/');
  return { view: parts[0] || 'home', id: parts[1] ? decodeURIComponent(parts.slice(1).join('/')) : null, query: new URLSearchParams(query) };
}

let lastKey = '';

export function render() {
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
export function softRender() {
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
export const flushRender = () => {
  if (!pendingRender) return;
  pendingRender = false;
  setTimeout(softRender, 50);
};

export function handleAddRoute(r) {
  const u = r.query.get('u') || '';
  const t = r.query.get('t') || '';
  const popup = window.name === 'genial-learn';
  history.replaceState(null, '', '#/');
  render();
  if (u) F.openAddModal({ text: u, title: t, popup });
}

export const go = (hash) => (location.hash = hash);

export function autosizeAll() {
  $$('.step-in, .prompt textarea').forEach(autosize);
}
export function autosize(el) {
  if (el.classList.contains('step-in')) {
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  }
}

export const curItem = () => {
  const r = route();
  return r.view === 'item' ? S.video(r.id) : null;
};

// Elemento dueño de un botón: el de la página abierta o el indicado con data-vid (vista Recursos).
export const itemFor = (el) => S.video(el.closest('[data-vid]')?.dataset.vid) || curItem();
export const resFor = (el) => itemFor(el)?.resources.find((x) => x.id === el.dataset.rid);

export function requireEdit() {
  if (S.canEdit()) return true;
  toast('Solo lectura. Toca "Editar" arriba e ingresa el PIN.', 'error');
  return false;
}

export function save(rerender = true) {
  S.commit();
  if (rerender) render();
}

// Olvida la página actual para que la próxima se dibuje desde arriba (al cambiar de biblioteca).
export const forgetPage = () => (lastKey = '');

// Al salir de un campo o cerrar una ventana se muestra lo que quedó esperando.
export function mountNucleo() {
  document.addEventListener('focusout', flushRender);
  // Lo que llegó mientras había una ventana abierta se muestra al cerrarla.
  document.addEventListener('gl-modal-closed', flushRender);
}

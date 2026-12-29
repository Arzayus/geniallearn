// Paso a paso: leer texto pegado, teclado y edición en el mismo lugar.
import { uid, parseTime } from './util.js';
import * as S from './store.js';
import { ui, stepText } from './views.js';
import { route, softRender, autosize, curItem, save } from './nucleo.js';

// "1. (06:20) Instalar Claude" -> { t: 380, text: 'Instalar Claude' }
export function parseStep(line) {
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
export function parseStepTree(text) {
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
export function findStep(list, id, parent = null) {
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (s.id === id) return { s, list, i, parent };
    const r = findStep(s.children || [], id, s);
    if (r) return r;
  }
  return null;
}

export const newStep = () => ({ id: uid(), text: '', done: false, t: null, children: [] });

// Teclado dentro de un paso:
//   Enter       -> nuevo paso debajo, al mismo nivel
//   Tab         -> se vuelve subtarea del paso de arriba
//   Shift+Tab   -> sube un nivel
//   Retroceso   -> en un paso vacío, lo borra
export function stepKey(el, e) {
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

// ---------- Edición del texto de los pasos ----------

// Cambia la vista del paso por un campo editable, en el mismo lugar.
export function startEditStep(view) {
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

// Eventos de los pasos y del resumen.
export function mountPasos() {
  // Recuerda si el resumen está abierto o plegado.
  document.addEventListener(
    'toggle',
    (e) => {
      if (e.target.matches?.('[data-sum]')) ui.sumOpen = e.target.open;
    },
    true
  );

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
}

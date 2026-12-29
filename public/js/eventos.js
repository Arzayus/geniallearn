// Clics, teclado, escritura y pegado en toda la página.
import { extractUrls } from './util.js';
import * as S from './store.js';
import { toast, anyModalOpen } from './ui.js';
import { ui, stepLevel } from './views.js';
import * as F from './features.js';
import { go, autosize, curItem, save } from './nucleo.js';
import { findStep, stepKey } from './pasos.js';
import { uploadImages, moveItem } from './formularios.js';
import { A } from './acciones.js';

// ---------- Eventos ----------

const typing = (el) => el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);

// Un solo receptor para toda la página: los botones se dibujan de nuevo en cada cambio.
export function mountEventos() {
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
}

// Arrastrar y soltar tarjetas, cursos y pasos.
import { $$ } from './util.js';
import * as S from './store.js';
import { toast } from './ui.js';
import { stepLevel } from './views.js';
import { render, curItem, save } from './nucleo.js';
import { moveItem } from './formularios.js';

// ---------- Arrastrar y soltar ----------

let drag = null; // { type, id, el }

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

// Eventos de arrastre.
export function mountArrastrar() {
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
}

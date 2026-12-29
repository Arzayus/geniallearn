// Componentes de interfaz: modal, formularios, menú, avisos, visor de imágenes.
import { $, esc, icon, AREA_COLORS, AREA_ICONS } from './util.js';

export function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), type === 'error' ? 5000 : 2600);
}

export async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // http en el celular: no hay API de portapapeles, usamos el método antiguo.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  if (btn) {
    btn.classList.add('done');
    const prev = btn.innerHTML;
    if (btn.classList.contains('copy-btn')) btn.innerHTML = `${icon('check')} Copiado`;
    setTimeout(() => {
      btn.classList.remove('done');
      btn.innerHTML = prev;
    }, 1300);
  } else toast('Copiado');
}

// ---------- Modal ----------

const openModals = [];

export function openModal({ title = '', body = '', wide = false, cls = '', footer = null, onClose, bare = false }) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal ${wide ? 'wide' : ''} ${cls}" role="dialog" aria-modal="true">
    ${bare ? '' : `<header><h2>${esc(title)}</h2><button class="btn-icon" data-close title="Cerrar">${icon('x')}</button></header>`}
    <div class="modal-body">${body}</div>
    ${footer ? `<footer>${footer}</footer>` : ''}
  </div>`;
  document.body.append(back);
  const prevFocus = document.activeElement;
  const m = {
    el: back.firstElementChild,
    close() {
      if (!back.isConnected) return;
      back.remove();
      openModals.splice(openModals.indexOf(m), 1);
      onClose?.();
      prevFocus?.focus?.({ preventScroll: true });
      document.dispatchEvent(new Event('gl-modal-closed'));
    },
  };
  openModals.push(m);
  // Tab se queda dentro de la ventana.
  back.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.defaultPrevented) return;
    const f = [...m.el.querySelectorAll('a[href], button, input, select, textarea, iframe, [tabindex="0"]')].filter((x) => !x.disabled && x.offsetParent);
    if (!f.length) return;
    const edge = e.shiftKey ? f[0] : f.at(-1);
    if (document.activeElement !== edge) return;
    e.preventDefault();
    (e.shiftKey ? f.at(-1) : f[0]).focus();
  });
  back.addEventListener('mousedown', (e) => {
    if (e.target === back) m.close();
  });
  back.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) m.close();
  });
  setTimeout(() => m.el.querySelector('[autofocus], input:not([type=hidden]):not([type=checkbox]), textarea, select')?.focus({ preventScroll: true }), 30);
  return m;
}

// Se mira el DOM y no solo la lista, por si una ventana se quitó sin pasar por close().
export const anyModalOpen = () => Boolean(document.querySelector('.modal-back'));

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (closeMenu()) return;
    const lb = $('.lightbox');
    if (lb) return lb.remove();
    openModals.at(-1)?.close();
  }
});

export function confirmModal(text, { title = '¿Seguro?', ok = 'Eliminar', danger = true } = {}) {
  return new Promise((resolve) => {
    let result = false;
    const m = openModal({
      title,
      body: `<p style="margin:0 0 6px;color:var(--text-2)">${text}</p>`,
      footer: `<button class="btn" data-close>Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok autofocus>${esc(ok)}</button>`,
      onClose: () => resolve(result),
    });
    m.el.querySelector('[data-ok]').addEventListener('click', () => {
      result = true;
      m.close();
    });
  });
}

// Formulario genérico. fields: [{ name, label, type, value, placeholder, options, hint }]
export function formModal({ title, fields, ok = 'Guardar', wide = false, extraFooter = '' }) {
  return new Promise((resolve) => {
    let result = null;
    const body = `<form class="gl-form">${fields.map(fieldHtml).join('')}<button type="submit" hidden></button></form>`;
    const m = openModal({
      title,
      body,
      wide,
      footer: `${extraFooter}<span class="grow"></span><button class="btn" data-close type="button">Cancelar</button><button class="btn primary" data-ok>${esc(ok)}</button>`,
      onClose: () => resolve(result),
    });
    const form = m.el.querySelector('form');
    m.el.addEventListener('input', (e) => {
      const lab = e.target.closest('.sw-custom');
      if (!lab) return;
      const group = lab.parentElement;
      group.querySelectorAll('button').forEach((b) => b.classList.remove('on'));
      lab.classList.add('on');
      lab.style.setProperty('--sw', e.target.value);
      group.nextElementSibling.value = e.target.value;
      if (group.dataset.preview) m.el.style.setProperty('--c', e.target.value);
    });
    m.el.addEventListener('click', (e) => {
      const sw = e.target.closest('[data-pick]');
      if (sw) {
        const group = sw.parentElement;
        group.querySelectorAll('button, .sw-custom').forEach((b) => b.classList.toggle('on', b === sw));
        group.nextElementSibling.value = sw.dataset.pick;
        if (group.dataset.preview) m.el.style.setProperty('--c', sw.dataset.pick);
      }
      const extra = e.target.closest('[data-extra]');
      if (extra) {
        result = { __extra: extra.dataset.extra };
        m.close();
      }
    });
    const submit = (e) => {
      e?.preventDefault();
      const data = Object.fromEntries(new FormData(form).entries());
      const missing = fields.find((f) => f.required && !String(data[f.name] || '').trim());
      if (missing) {
        form.elements[missing.name]?.focus();
        return;
      }
      result = data;
      m.close();
    };
    form.addEventListener('submit', submit);
    m.el.querySelector('[data-ok]').addEventListener('click', submit);
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e);
    });
  });
}

function fieldHtml(f) {
  const v = f.value ?? '';
  const ph = f.placeholder ? `placeholder="${esc(f.placeholder)}"` : '';
  const hint = f.hint ? `<span class="hint">${f.hint}</span>` : '';
  let control = '';
  if (f.type === 'textarea') {
    control = `<textarea class="textarea" name="${f.name}" ${ph} rows="${f.rows || 5}" style="${f.mono ? 'font-family:var(--mono);font-size:12.5px' : ''}">${esc(v)}</textarea>`;
  } else if (f.type === 'select') {
    control = `<select class="select" name="${f.name}">${f.options
      .map((o) => (o.group ? `<optgroup label="${esc(o.group)}">${o.options.map((x) => opt(x, v)).join('')}</optgroup>` : opt(o, v)))
      .join('')}</select>`;
  } else if (f.type === 'color') {
    // Colores listos y, al final, uno libre con el selector del sistema.
    const custom = v && !AREA_COLORS.includes(v);
    control = `<div class="swatches" data-preview="1">${AREA_COLORS.map((c) => `<button type="button" data-pick="${c}" style="--sw:${c}" class="${c === v ? 'on' : ''}"></button>`).join('')}<label class="sw-custom ${custom ? 'on' : ''}" style="--sw:${custom ? esc(v) : 'transparent'}" title="Otro color"><input type="color" value="${esc(custom ? v : '#8b7cf6')}"></label></div><input type="hidden" name="${f.name}" value="${esc(v)}">`;
  } else if (f.type === 'icon') {
    control = `<div class="icon-pick">${AREA_ICONS.map((n) => `<button type="button" data-pick="${n}" class="${n === v ? 'on' : ''}">${icon(n)}</button>`).join('')}</div><input type="hidden" name="${f.name}" value="${esc(v)}">`;
  } else {
    control = `<input class="input" name="${f.name}" type="${f.type || 'text'}" value="${esc(v)}" ${ph} ${f.autofocus ? 'autofocus' : ''} ${f.inputmode ? `inputmode="${f.inputmode}"` : ''}>`;
  }
  return `<div class="field">${f.label ? `<label>${esc(f.label)}</label>` : ''}${control}${hint}</div>`;
}

function opt(o, v) {
  return `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? 'selected' : ''}>${esc(o.label)}</option>`;
}

// ---------- Menú contextual ----------

let menuEl = null;

export function closeMenu() {
  if (!menuEl) return false;
  menuEl.remove();
  menuEl = null;
  return true;
}

// items: [{ label, icon, run, danger }] | '-' | { header }
export function openMenu(anchor, items) {
  closeMenu();
  const m = document.createElement('div');
  m.className = 'menu';
  m.innerHTML = items
    .map((it, i) => {
      if (it === '-') return '<hr>';
      if (it.header) return `<div class="menu-label">${esc(it.header)}</div>`;
      return `<button data-i="${i}" class="${it.danger ? 'danger' : ''} ${it.current ? 'current' : ''}" ${it.color ? `style="--mc:${it.color}"` : ''}>${it.icon ? icon(it.icon, it.color ? 'mc' : '') : ''}<span>${esc(it.label)}</span>${it.chev ? icon('chev', 'menu-chev') : ''}</button>`;
    })
    .join('');
  document.body.append(m);
  const r = anchor.getBoundingClientRect();
  const mw = m.offsetWidth;
  const mh = m.offsetHeight;
  let left = r.right - mw;
  if (left < 8) left = Math.min(r.left, innerWidth - mw - 8);
  let top = r.bottom + 6;
  if (top + mh > innerHeight - 8) top = Math.max(8, r.top - mh - 6);
  m.style.left = left + 'px';
  m.style.top = top + 'px';
  m.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (!b) return;
    closeMenu();
    items[Number(b.dataset.i)].run?.();
  });
  menuEl = m;
  setTimeout(() => {
    const off = (e) => {
      if (menuEl && !menuEl.contains(e.target)) closeMenu();
      if (!menuEl) document.removeEventListener('mousedown', off, true);
    };
    document.addEventListener('mousedown', off, true);
  });
}

// ---------- Visor de imágenes ----------

export function lightbox(src) {
  const lb = document.createElement('div');
  lb.className = 'lightbox';
  lb.innerHTML = `<img src="${esc(src)}" alt="">`;
  lb.addEventListener('click', () => lb.remove());
  document.body.append(lb);
}

export function pickFiles(accept, multiple = true) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.multiple = multiple;
    inp.onchange = () => resolve([...inp.files]);
    inp.click();
  });
}
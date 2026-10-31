// Geni: la asistente de Genial Learn (mascota, chat, preguntas desde el buscador y tareas).
import { $, $$, esc, icon, md, norm, fmtTime } from './util.js';
import * as S from './store.js';
import { toast, openModal } from './ui.js';
import { mini } from './views.js';

let app = { render() {}, route: () => ({}), curItem: () => null };
export const setGeniApp = (a) => (app = a);

// ---------- Mascota (SVG animado) ----------

export function mascot(cls = '') {
  return `<svg class="geni-m ${cls}" viewBox="0 0 64 64" aria-hidden="true">
    <g class="gm-float">
      <line x1="32" y1="12" x2="32" y2="5" stroke="#23222f" stroke-width="3" stroke-linecap="round"/>
      <circle class="gm-orb" cx="32" cy="5" r="4.2" fill="#b7aaf7"/>
      <rect x="4" y="27" width="5" height="12" rx="2.5" fill="#23222f"/>
      <rect x="55" y="27" width="5" height="12" rx="2.5" fill="#23222f"/>
      <rect x="7" y="12" width="50" height="44" rx="18" fill="#d4f36b"/>
      <rect x="13.5" y="19" width="37" height="27" rx="11" fill="#23222f"/>
      <g class="gm-eyes">
        <rect class="gm-eye" x="21" y="26" width="7" height="11" rx="3.5" fill="#d4f36b"/>
        <rect class="gm-eye" x="36" y="26" width="7" height="11" rx="3.5" fill="#d4f36b"/>
      </g>
      <path class="gm-mouth" d="M27.5 41 Q32 43.8 36.5 41" stroke="#b7aaf7" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <circle cx="14" cy="50" r="2.4" fill="#f7bf9f"/>
      <circle cx="50" cy="50" r="2.4" fill="#f7bf9f"/>
    </g>
  </svg>`;
}

// ---------- Utilidades ----------

const state = { open: false, convId: null, messages: [], busy: false, view: 'chat', withItem: true };

function headers() {
  const h = { 'x-genial-learn': '1', 'content-type': 'application/json' };
  try {
    const pin = sessionStorage.getItem('gl-pin');
    if (pin) h['x-pin'] = pin;
  } catch {}
  return h;
}
const libQ = () => 'lib=' + encodeURIComponent(S.lib()?.id || 'main');

// Convierte las citas [n] en enlaces al video y minuto.
function renderAnswer(text, sources) {
  const byN = new Map((sources || []).map((s) => [s.n, s]));
  let html = md(text || '');
  const link = (n) => {
    const s = byN.get(Number(n));
    if (!s) return '';
    const href = `#/item/${s.id}${s.t != null ? '?t=' + s.t : ''}`;
    return `<a class="cite" href="${href}" title="${esc(s.title)}${s.t != null ? ' · ' + fmtTime(s.t) : ''}">${n}</a>`;
  };
  // Acepta [2] y también [1, 2] o [1][2].
  html = html.replace(/\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\](?![^<]*>)/g, (m, list) => {
    const out = list.split(',').map((n) => link(n.trim())).filter(Boolean);
    return out.length ? out.join('') : m;
  });
  return html;
}

// Fuentes únicas por video, para mostrarlas como tarjetas.
function sourceCards(sources) {
  const seen = new Set();
  const list = (sources || []).filter((s) => !seen.has(s.id) && seen.add(s.id)).slice(0, 4);
  if (!list.length) return '';
  return `<div class="gs-list">${list
    .map((s) => {
      const v = S.video(s.id);
      return `<a class="gs" href="#/item/${s.id}${s.t != null ? '?t=' + s.t : ''}"><span class="mini">${v ? mini(v) : ''}</span><span class="txt"><span class="t">${esc(s.title)}</span><span class="s">${esc(s.where)}${s.t != null ? ' · ' + fmtTime(s.t) : ''}</span></span></a>`;
    })
    .join('')}</div>`;
}

// Envía una pregunta y va pintando la respuesta. onUpdate({text, sources, done, error})
async function ask(message, { convId, itemId } = {}, onUpdate) {
  const res = await fetch('/api/geni/chat?' + libQ(), { method: 'POST', headers: headers(), body: JSON.stringify({ message, convId, itemId, noLocal: S.hidingLocal() }) });
  if (!res.ok) {
    let e = 'No pude responder';
    try {
      e = (await res.json()).error || e;
    } catch {}
    throw new Error(e);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  const out = { text: '', sources: [], convId, done: false, error: '', model: '' };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const ev = JSON.parse(line);
      if (ev.type === 'start') Object.assign(out, { convId: ev.convId, model: ev.model, provider: ev.provider });
      if (ev.type === 'sources') out.sources = ev.sources;
      if (ev.type === 'delta') out.text += ev.text;
      if (ev.type === 'error') out.error = ev.error;
      if (ev.type === 'done') out.done = true;
      onUpdate({ ...out });
    }
  }
  out.done = true;
  onUpdate({ ...out });
  return out;
}
// ---------- Botón flotante y panel ----------

export function mountGeni() {
  if ($('#geni-fab')) return;
  const fab = document.createElement('button');
  fab.id = 'geni-fab';
  fab.className = 'geni-fab';
  fab.title = 'Pregúntale a Geni';
  fab.innerHTML = `${mascot()}<span class="geni-fab-tip">Pregúntale a Geni</span>`;
  fab.addEventListener('click', () => openGeni());
  const panel = document.createElement('aside');
  panel.id = 'geni-panel';
  panel.className = 'geni-panel';
  document.body.append(fab, panel);
  panel.addEventListener('click', onPanelClick);
  panel.addEventListener('keydown', (e) => {
    if (e.target.id === 'geni-in' && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  });
  panel.addEventListener('input', (e) => {
    if (e.target.id === 'geni-in') {
      e.target.style.height = 'auto';
      e.target.style.height = Math.min(160, e.target.scrollHeight) + 'px';
    }
  });
}

export function openGeni(question) {
  state.open = true;
  state.view = 'chat';
  document.body.classList.add('geni-open');
  renderPanel();
  if (question) {
    $('#geni-in').value = question;
    send();
  } else setTimeout(() => $('#geni-in')?.focus(), 50);
}

function closeGeni() {
  state.open = false;
  document.body.classList.remove('geni-open');
}

// Cuando cambias de página, el panel actualiza el video del que se habla.
export function geniRouteChanged() {
  if (state.open && state.view === 'chat') renderHead();
}

function suggestions() {
  const v = app.curItem();
  if (v && state.withItem) return ['¿De qué trata este video?', '¿Cuál es el paso más importante?', '¿Qué herramientas usa?', '¿Qué otro video lo complementa?'];
  return ['¿Qué video me enseña a hacer lip sync?', '¿Qué he guardado sobre Claude?', 'Recomiéndame qué ver hoy', '¿Dónde explican cómo hacer una referencia de personaje?'];
}

function renderHead() {
  const v = app.curItem();
  const ctx = $('#geni-ctx');
  if (!ctx) return;
  ctx.innerHTML = v ? `<label class="geni-ctx-chip ${state.withItem ? 'on' : ''}"><input type="checkbox" data-gx="ctx" ${state.withItem ? 'checked' : ''}> Hablando de: <strong>${esc(v.title || 'este video')}</strong></label>` : '';
}

function messageHtml(m) {
  if (m.role === 'user') return `<div class="gm-row user"><div class="gm-bubble">${esc(m.content)}</div></div>`;
  const thinking = !m.content && !m.error;
  return `<div class="gm-row geni">
    <div class="gm-avatar">${mascot(thinking ? 'thinking' : '')}</div>
    <div class="gm-body">
      ${thinking ? '<div class="gm-bubble gm-wait"><span></span><span></span><span></span></div>' : `<div class="gm-bubble md">${renderAnswer(m.content, m.sources)}</div>`}
      ${m.error ? `<div class="gm-error">${icon('x')} ${esc(m.error)}</div>` : ''}
      ${m.content && m.sources?.length ? sourceCards(m.sources) : ''}
    </div>
  </div>`;
}

function renderMessages() {
  const box = $('#geni-msgs');
  if (!box) return;
  if (!state.messages.length) {
    box.innerHTML = `<div class="geni-hello">${mascot('big')}<h3>¡Hola! Soy Geni</h3><p>Busco en tus videos, sus transcripciones, resúmenes y pasos. Te digo dónde está cada cosa y qué ver.</p>
      <div class="geni-sugs">${suggestions().map((s) => `<button data-gx="sug">${esc(s)}</button>`).join('')}</div></div>`;
    return;
  }
  box.innerHTML = state.messages.map(messageHtml).join('');
  box.scrollTop = box.scrollHeight;
}

async function renderHistory() {
  const box = $('#geni-msgs');
  box.innerHTML = '<p class="hint" style="padding:16px">Cargando...</p>';
  const { convs } = await S.api('/api/geni/convs?' + libQ());
  const row = (c) =>
    `<div class="gh-row"><button class="gh-open" data-gx="conv" data-id="${c.id}"><span class="t">${esc(c.title)}</span><span class="s">${new Date(c.updatedAt).toLocaleString('es')} · ${Math.ceil(c.n / 2)} preguntas</span></button><button class="btn-icon edit-only" data-gx="conv-drop" data-id="${c.id}" title="Quitar">${icon('trash')}</button></div>`;
  box.innerHTML = convs.length ? `<div class="geni-hist">${convs.map(row).join('')}</div>` : '<p class="hint" style="padding:16px">Todavía no hay conversaciones.</p>';
}

function renderPanel() {
  const p = $('#geni-panel');
  p.innerHTML = `<header class="geni-head">
      <div class="geni-id">${mascot()}<div><strong>Geni</strong><small id="geni-model">tu asistente de estudio</small></div></div>
      <span class="grow"></span>
      <button class="btn-icon" data-gx="new" title="Nueva conversación">${icon('plus')}</button>
      <button class="btn-icon" data-gx="history" title="Conversaciones anteriores">${icon('clock')}</button>
      <button class="btn-icon" data-gx="close" title="Cerrar">${icon('x')}</button>
    </header>
    <div id="geni-ctx" class="geni-ctx"></div>
    <div id="geni-msgs" class="geni-msgs"></div>
    <div class="geni-input">
      <textarea id="geni-in" rows="1" placeholder="Pregúntale a Geni..."></textarea>
      <button class="geni-send" data-gx="send" title="Enviar">${icon('arrow')}</button>
    </div>`;
  renderHead();
  if (state.view === 'history') renderHistory();
  else renderMessages();
}

async function onPanelClick(e) {
  const b = e.target.closest('[data-gx]');
  if (!b) return;
  const a = b.dataset.gx;
  if (a === 'close') closeGeni();
  if (a === 'new') {
    state.convId = null;
    state.messages = [];
    state.view = 'chat';
    renderPanel();
  }
  if (a === 'history') {
    state.view = state.view === 'history' ? 'chat' : 'history';
    renderPanel();
  }
  if (a === 'send') send();
  if (a === 'sug') {
    $('#geni-in').value = b.textContent;
    send();
  }
  if (a === 'ctx') {
    state.withItem = b.checked;
    renderHead();
  }
  if (a === 'conv') {
    const c = await S.api(`/api/geni/conv?id=${encodeURIComponent(b.dataset.id)}&` + libQ());
    state.convId = c.id;
    state.messages = c.messages || [];
    state.view = 'chat';
    renderPanel();
  }
  if (a === 'conv-drop') {
    await S.api('/api/geni/conv-drop?' + libQ(), { method: 'POST', body: { id: b.dataset.id } });
    if (state.convId === b.dataset.id) {
      state.convId = null;
      state.messages = [];
    }
    renderHistory();
  }
}

async function send() {
  const inp = $('#geni-in');
  const text = inp.value.trim();
  if (!text || state.busy) return;
  inp.value = '';
  inp.style.height = 'auto';
  state.busy = true;
  state.view = 'chat';
  const v = app.curItem();
  state.messages.push({ role: 'user', content: text });
  const answer = { role: 'assistant', content: '', sources: [] };
  state.messages.push(answer);
  renderMessages();
  try {
    await ask(text, { convId: state.convId, itemId: v && state.withItem ? v.id : null }, (u) => {
      Object.assign(answer, { content: u.text, sources: u.sources, error: u.error });
      state.convId = u.convId;
      if (u.model && $('#geni-model')) $('#geni-model').textContent = u.model;
      renderMessages();
    });
  } catch (e) {
    answer.error = e.message;
    renderMessages();
  }
  state.busy = false;
}

// ---------- En el buscador de Inicio ----------

// ¿El texto parece una pregunta? (para ofrecer "Pregúntale a Geni")
export function looksLikeQuestion(q) {
  const t = norm(q.trim());
  if (!t) return false;
  if (q.includes('?') || q.includes('¿')) return true;
  if (/^(como|que|cual|cuales|donde|cuando|quien|por que|para que|recomienda|recomiendame|explica|explicame|necesito|quiero|ayudame|hay algun)/.test(t)) return true;
  return t.split(/\s+/).length >= 6;
}

// Responde dentro de un contenedor (sin abrir el panel).
export async function inlineAsk(q, el) {
  let last = null;
  const paint = (u) => {
    last = u;
    const thinking = !u.text && !u.error;
    el.innerHTML = `<div class="gi-card">
      <div class="gi-head">${mascot(thinking ? 'thinking' : '')}<div><strong>Geni</strong><small>${thinking ? 'Buscando en tu biblioteca...' : esc(u.model || '')}</small></div><span class="grow"></span>
        ${u.done && !u.error ? '<button class="btn sm" data-gi="cont">Seguir en el chat</button>' : ''}</div>
      ${u.text ? `<div class="gi-text md">${renderAnswer(u.text, u.sources)}</div>` : ''}
      ${u.error ? `<div class="gm-error">${icon('x')} ${esc(u.error)}</div>` : ''}
      ${u.text && u.sources?.length ? sourceCards(u.sources) : ''}
    </div>`;
  };
  paint({ text: '', sources: [] });
  el.onclick = async (e) => {
    if (!e.target.closest('[data-gi="cont"]') || !last?.convId) return;
    const c = await S.api(`/api/geni/conv?id=${encodeURIComponent(last.convId)}&` + libQ());
    state.convId = c.id;
    state.messages = c.messages || [];
    openGeni();
  };
  try {
    await ask(q, {}, paint);
  } catch (e) {
    paint({ text: '', sources: [], error: e.message, done: true });
  }
}

// ---------- Tareas sobre un video ----------

const TASK_LABEL = { summary: 'Resumen y paso a paso', tags: 'Temas sugeridos', extract: 'Prompts, recursos y herramientas' };

// Paso de la IA -> paso de la app (con subpasos y minuto).
function toStep(p) {
  const t = p.minuto && /^\d{1,2}(:\d{2}){1,2}$/.test(String(p.minuto).trim()) ? String(p.minuto).trim().split(':').reduce((a, n) => a * 60 + Number(n), 0) : null;
  return { id: Math.random().toString(36).slice(2, 12), text: String(p.texto || '').trim(), done: false, t, children: (p.subpasos || []).map(toStep).filter((s) => s.text) };
}

const stepsPreview = (list, depth = 0) =>
  `<ol class="gt-steps ${depth ? 'sub' : ''}">${list.map((s) => `<li>${s.t != null ? `<span class="ts">${fmtTime(s.t)}</span> ` : ''}${esc(s.text)}${s.children.length ? stepsPreview(s.children, depth + 1) : ''}</li>`).join('')}</ol>`;

export async function runTask(v, task) {
  const m = openModal({
    title: TASK_LABEL[task],
    wide: true,
    cls: 'geni-task',
    body: `<div class="gt-wait">${mascot('thinking big')}<p>Geni está leyendo el video...</p><small>Con un modelo local puede tardar un poco.</small></div>`,
  });
  let r;
  try {
    r = await S.api('/api/geni/task?' + libQ(), { method: 'POST', body: { id: v.id, task } });
  } catch (e) {
    m.el.querySelector('.modal-body').innerHTML = `<div class="gt-wait">${mascot()}<p>${esc(e.message)}</p></div>`;
    return;
  }
  const body = m.el.querySelector('.modal-body');
  const foot = document.createElement('footer');
  foot.innerHTML = `<span class="hint">${esc(r.model || '')}${r.cut ? ' · transcripción recortada' : ''}</span><span class="grow"></span><button class="btn" data-close>Cancelar</button><button class="btn primary" data-apply>Guardar</button>`;
  m.el.append(foot);
  const res = r.result || {};
  if (task === 'summary') renderSummary(v, res, body, foot, m);
  if (task === 'tags') renderTags(v, res, body, foot, m);
  if (task === 'extract') renderExtract(v, res, body, foot, m);
}

function renderSummary(v, res, body, foot, m) {
  const steps = (res.pasos || []).map(toStep).filter((s) => s.text);
  const choice = (name, has, what) =>
    has
      ? `<div class="seg"><button class="on" data-opt="${name}" data-v="add">Agregar al final</button><button data-opt="${name}" data-v="replace">Reemplazar ${what}</button><button data-opt="${name}" data-v="skip">No usar</button></div>`
      : `<div class="seg"><button class="on" data-opt="${name}" data-v="add">Usar</button><button data-opt="${name}" data-v="skip">No usar</button></div>`;
  body.innerHTML = `<section class="gt-sec"><div class="gt-sec-head"><h3>Resumen</h3>${choice('notes', Boolean(v.notes), 'el actual')}</div><div class="md gt-box">${md(res.resumen || '')}</div></section>
    <section class="gt-sec"><div class="gt-sec-head"><h3>Paso a paso <span class="muted">${steps.length}</span></h3>${choice('steps', v.steps.length > 0, 'los actuales')}</div><div class="gt-box">${stepsPreview(steps)}</div></section>`;
  const opts = { notes: 'add', steps: 'add' };
  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-opt]');
    if (!b) return;
    opts[b.dataset.opt] = b.dataset.v;
    b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  });
  foot.querySelector('[data-apply]').onclick = () => {
    if (opts.notes !== 'skip' && res.resumen) v.notes = opts.notes === 'replace' || !v.notes ? res.resumen : v.notes + '\n\n' + res.resumen;
    if (opts.steps !== 'skip' && steps.length) v.steps = opts.steps === 'replace' ? steps : [...v.steps, ...steps];
    S.commit();
    m.close();
    app.render();
    toast('Geni guardó el resumen y los pasos');
  };
}

function renderTags(v, res, body, foot, m) {
  const clean = (t) => norm(t).replace(/^#/, '').trim();
  const tags = [...new Set((res.temas || []).map(clean).filter(Boolean))];
  const chosen = new Set(tags.filter((t) => !v.tags.includes(t)));
  const paint = () => {
    body.innerHTML = `<p class="hint" style="margin-top:0">Toca para elegir cuáles agregar.</p><div class="gt-tags">${tags
      .map((t) => (v.tags.includes(t) ? `<span class="tchip">#${esc(t)} <span>ya lo tiene</span></span>` : `<button class="tchip ${chosen.has(t) ? 'on' : ''}" data-tag="${esc(t)}">#${esc(t)}</button>`))
      .join('')}</div>`;
  };
  paint();
  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tag]');
    if (!b) return;
    chosen.has(b.dataset.tag) ? chosen.delete(b.dataset.tag) : chosen.add(b.dataset.tag);
    paint();
  });
  foot.querySelector('[data-apply]').onclick = () => {
    v.tags = [...new Set([...v.tags, ...chosen])];
    S.commit();
    m.close();
    app.render();
    toast(chosen.size ? `Geni agregó ${chosen.size} tema(s)` : 'Sin cambios');
  };
}

function renderExtract(v, res, body, foot, m) {
  const prompts = (res.prompts || []).filter((p) => p.texto);
  const links = (res.recursos || []).filter((r) => /^https?:\/\//.test(r.url || '') && !v.resources.some((x) => x.url === r.url));
  const tools = (res.herramientas || []).filter((h) => h.nombre);
  const row = (kind, i, title, sub) => `<label class="gt-row"><input type="checkbox" data-k="${kind}" data-i="${i}" checked><span class="txt"><span class="t">${esc(title)}</span>${sub ? `<span class="s">${esc(sub)}</span>` : ''}</span></label>`;
  body.innerHTML = `${prompts.length ? `<section class="gt-sec"><h3>Prompts <span class="muted">${prompts.length}</span></h3>${prompts.map((p, i) => row('p', i, p.titulo || 'Prompt', p.texto.slice(0, 160))).join('')}</section>` : ''}
    ${links.length ? `<section class="gt-sec"><h3>Enlaces <span class="muted">${links.length}</span></h3>${links.map((r, i) => row('l', i, r.titulo || r.url, r.url)).join('')}</section>` : ''}
    ${tools.length ? `<section class="gt-sec"><h3>Herramientas <span class="muted">se guardan como temas</span></h3>${tools.map((h, i) => row('h', i, h.nombre, h.para)).join('')}</section>` : ''}
    ${!prompts.length && !links.length && !tools.length ? '<p class="empty-line">Geni no encontró prompts, enlaces ni herramientas en este video.</p>' : ''}`;
  foot.querySelector('[data-apply]').onclick = () => {
    const picked = (k) => [...body.querySelectorAll(`input[data-k="${k}"]:checked`)].map((c) => Number(c.dataset.i));
    for (const i of picked('p')) v.resources.push({ id: Math.random().toString(36).slice(2, 12), type: 'prompt', title: prompts[i].titulo || '', content: prompts[i].texto });
    for (const i of picked('l')) v.resources.push({ id: Math.random().toString(36).slice(2, 12), type: 'link', url: links[i].url, title: links[i].titulo || '' });
    v.tags = [...new Set([...v.tags, ...picked('h').map((i) => norm(tools[i].nombre).trim())])];
    S.commit();
    m.close();
    app.render();
    toast('Geni guardó lo que elegiste');
  };
}

// ---------- Ayuda para organizar ----------

export async function organizeInbox() {
  const items = S.inbox().slice(0, 25);
  if (!items.length) return toast('No hay nada sin organizar.');
  const m = openModal({ title: 'Geni te ayuda a organizar', wide: true, cls: 'geni-task', body: `<div class="gt-wait">${mascot('thinking big')}<p>Geni está revisando ${items.length} elementos...</p></div>` });
  let r;
  try {
    r = await S.api('/api/geni/organize?' + libQ(), { method: 'POST', body: { ids: items.map((v) => v.id) } });
  } catch (e) {
    m.el.querySelector('.modal-body').innerHTML = `<div class="gt-wait">${mascot()}<p>${esc(e.message)}</p></div>`;
    return;
  }
  const sug = new Map((r.result?.sugerencias || []).map((s) => [s.id, s]));
  const options = (s) => {
    let html = '<option value="">Dejar sin organizar</option>';
    if (s?.nuevoCurso && S.area(s.areaId)) html += `<option value="new:${s.areaId}:${esc(s.nuevoCurso)}" selected>Nuevo curso: ${esc(s.nuevoCurso)} (${esc(S.area(s.areaId).name)})</option>`;
    for (const a of S.areas()) {
      html += `<optgroup label="${esc(a.name)}">`;
      for (const c of S.courses(a.id)) html += `<option value="course:${c.id}" ${!s?.nuevoCurso && s?.courseId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`;
      html += `<option value="general:${a.id}" ${!s?.nuevoCurso && !s?.courseId && s?.areaId === a.id ? 'selected' : ''}>General</option></optgroup>`;
    }
    return html;
  };
  m.el.querySelector('.modal-body').innerHTML = `<p class="hint" style="margin-top:0">Revisa y cambia lo que quieras. Solo se mueve lo que tenga destino.</p>
    <div class="go-list">${items
      .map((v) => {
        const s = sug.get(v.id);
        return `<div class="go-row"><span class="mini">${mini(v)}</span><div class="txt"><span class="t">${esc(v.title || v.url)}</span>${s?.motivo ? `<span class="s">${esc(s.motivo)}</span>` : ''}</div><select class="select" data-id="${v.id}">${options(s)}</select></div>`;
      })
      .join('')}</div>`;
  const foot = document.createElement('footer');
  foot.innerHTML = `<span class="hint">${esc(r.model || '')}</span><span class="grow"></span><button class="btn" data-close>Cancelar</button><button class="btn primary" data-apply>Mover</button>`;
  m.el.append(foot);
  foot.querySelector('[data-apply]').onclick = () => {
    const created = new Map();
    let moved = 0;
    for (const sel of m.el.querySelectorAll('select[data-id]')) {
      const val = sel.value;
      if (!val) continue;
      const v = S.video(sel.dataset.id);
      let courseId = null;
      if (val.startsWith('course:')) courseId = val.slice(7);
      if (val.startsWith('general:')) courseId = S.generalCourse(val.slice(8)).id;
      if (val.startsWith('new:')) {
        const [, areaId, ...rest] = val.split(':');
        const name = rest.join(':');
        const key = areaId + '|' + norm(name);
        if (!created.has(key)) created.set(key, (S.courses(areaId).find((c) => norm(c.name) === norm(name)) || S.addCourse({ areaId, name })).id);
        courseId = created.get(key);
      }
      if (!v || !courseId) continue;
      v.courseId = courseId;
      v.sectionId = null;
      v.order = S.nextOrder(S.videos(courseId));
      moved++;
    }
    S.commit();
    m.close();
    app.render();
    toast(`Geni organizó ${moved} elemento(s)` + (S.inbox().length ? '. Quedan más: vuelve a pedírselo.' : ''));
  };
}

// ---------- Ajustes de Geni ----------

const KEY_HELP = {
  gemini: { url: 'https://aistudio.google.com/apikey', steps: ['Entra a aistudio.google.com/apikey con tu cuenta de Google.', 'Pulsa "Create API key" (crear clave).', 'Copia la clave y pégala aquí. La capa gratuita alcanza para uso personal.'] },
  anthropic: { url: 'https://console.anthropic.com/settings/keys', steps: ['Entra a console.anthropic.com y crea una cuenta.', 'Agrega saldo en Billing (se paga por uso).', 'En Settings > API keys crea una clave y pégala aquí.'] },
  openai: { url: 'https://platform.openai.com/api-keys', steps: ['Entra a platform.openai.com.', 'Agrega saldo en Billing (se paga por uso).', 'En API keys crea una clave y pégala aquí.'] },
};

export async function mountGeniSettings(el) {
  if (!el) return;
  let st;
  try {
    st = await S.api('/api/geni/status?' + libQ());
  } catch (e) {
    el.innerHTML = `<h2>Geni</h2><p>${esc(e.message)}</p>`;
    return;
  }
  const p = el.dataset.sel || st.provider;
  const prov = st.providers[p];
  const usable = (k) => (st.providers[k].needsKey ? st.keys[k] : true);
  const help = KEY_HELP[p];
  const ix = st.index;
  el.innerHTML = `<h2>${mascot('inline')} Geni, tu asistente</h2>
    <p>Elige qué IA usa Geni. Si el proveedor elegido no está listo, Geni usa LM Studio de tu PC.</p>
    <div class="seg gs-provs">${Object.entries(st.providers).map(([k, v]) => `<button class="${p === k ? 'on' : ''}" data-gp="${k}">${esc(v.label)}${k === st.provider ? ' · principal' : ''}${usable(k) && v.needsKey ? ' ✓' : ''}</button>`).join('')}</div>
    <div class="gs-box">
      ${prov.needsKey ? `<div class="field"><label>API key de ${esc(prov.label)} ${st.keys[p] ? '<span class="gs-ok">guardada</span>' : ''}</label>
          <div class="row"><input class="input" type="password" id="gs-key" placeholder="${st.keys[p] ? 'Escribe una nueva para cambiarla' : 'Pega aquí tu clave'}" autocomplete="off"><button class="btn" data-ga="key">Guardar</button>${st.keys[p] ? '<button class="btn danger" data-ga="unkey">Quitar</button>' : ''}</div></div>
        ${!st.keys[p] && help ? `<ol class="steps-help">${help.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol><p><a class="link-btn" href="${help.url}" target="_blank" rel="noopener">${icon('external')} Abrir la página para crear la clave</a></p>` : ''}`
        : `<p class="hint" style="margin:0 0 10px">Corre en tu PC, gratis y sin internet. Usa la tarjeta gráfica: mientras responde, la transcripción con Whisper espera.</p>`}
      <div class="field"><label>Modelo</label><div class="row"><select class="select" id="gs-model"><option value="">${p === 'anthropic' ? 'claude-opus-5-5 (recomendado)' : 'Automático'}</option>${st.models[p] ? `<option selected>${esc(st.models[p])}</option>` : ''}</select><button class="btn" data-ga="models">Ver modelos</button></div></div>
      <div class="actions">${p !== st.provider ? `<button class="btn primary" data-ga="main">Usar como principal</button>` : ''}<button class="btn" data-ga="test">${icon('sparkle')} Probar Geni</button><span id="gs-test" class="hint"></span></div>
    </div>
    <p style="margin-top:16px"><strong>Búsqueda por significado:</strong> ${ix.done} de ${ix.total} videos indexados${ix.running ? ' (trabajando...)' : ''}. ${ix.error ? `<span class="hint">Último aviso: ${esc(ix.error)}</span>` : ''} <button class="link-btn" data-ga="reindex">Revisar ahora</button></p>`;
  el.dataset.sel = p;
  el.onclick = async (e) => {
    const sel = e.target.closest('[data-gp]');
    if (sel) {
      el.dataset.sel = sel.dataset.gp;
      return mountGeniSettings(el);
    }
    const b = e.target.closest('[data-ga]');
    if (!b) return;
    const a = b.dataset.ga;
    const post = (body) => S.api('/api/geni/config?' + libQ(), { method: 'POST', body });
    try {
      if (a === 'key') {
        const k = $('#gs-key', el).value.trim();
        if (!k) return toast('Pega la clave primero.', 'error');
        await post({ keys: { [p]: k } });
        toast('Clave guardada');
      }
      if (a === 'unkey') await post({ keys: { [p]: '' } });
      if (a === 'main') await post({ provider: p });
      if (a === 'reindex') await S.api('/api/geni/reindex?' + libQ(), { method: 'POST' });
      if (a === 'models') {
        const { models } = await S.api(`/api/geni/models?provider=${p}&` + libQ());
        const cur = $('#gs-model', el).value;
        $('#gs-model', el).innerHTML = `<option value="">Automático</option>` + models.map((x) => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('');
        $('#gs-model', el).onchange = async (ev) => {
          await post({ models: { [p]: ev.target.value } });
          toast('Modelo guardado');
        };
        return toast(models.length ? `${models.length} modelos disponibles` : 'No encontré modelos');
      }
      if (a === 'test') {
        $('#gs-test', el).innerHTML = '<span class="spin"></span> Preguntando...';
        const r = await S.api('/api/geni/test?' + libQ(), { method: 'POST' });
        $('#gs-test', el).textContent = `${r.model}: "${r.text.trim()}"`;
        return;
      }
      mountGeniSettings(el);
    } catch (err) {
      if (a === 'test') $('#gs-test', el).textContent = err.message;
      else toast(err.message, 'error');
    }
  };
}

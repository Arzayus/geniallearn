// Estudio: panel a la derecha para crear (imágenes y voz con openradio) mientras ves el tutorial.
import { $, esc, icon } from './util.js';
import * as S from './store.js';
import { toast, lightbox } from './ui.js';

let app = { curItem: () => null };
export const setStudioApp = (a) => (app = a);

const LS_OPEN = 'gl-studio-open';
const LS_W = 'gl-studio-w';
const st = { tool: null, status: null, models: [], count: 1, refs: [], gallery: null, busy: false, msg: '', err: false, prompt: '', price: '' };
const libQ = () => 'lib=' + encodeURIComponent(S.lib()?.id || 'main');
const lsGet = (k, d) => {
  try {
    const v = localStorage.getItem(k);
    return v == null ? d : JSON.parse(v);
  } catch {
    return d;
  }
};
const lsSet = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

// Menú como el de openradio. Las que aún no están listas aparecen con "Pronto".
const MENU = [
  { head: null, items: [['gallery', 'image', 'Mis creaciones', true], ['voices', 'voices', 'Biblioteca de voces', true]] },
  {
    head: 'Voz',
    items: [['tts', 'mic', 'Texto a voz', true], ['dialogue', 'chat', 'Diálogo'], ['changer', 'wave', 'Cambiar voz'], ['stt', 'lines', 'Voz a texto'], ['isolation', 'radio', 'Aislar voz'], ['dubbing', 'translate', 'Doblaje']],
  },
  {
    head: 'Herramientas IA',
    items: [['bulk', 'layers', 'Voz en lote'], ['script', 'pencil', 'Guionista'], ['clone', 'copy', 'Clonar voz'], ['sfx', 'drum', 'Efectos de sonido'], ['music', 'music', 'Música IA'], ['images', 'image', 'Imágenes IA', true], ['dictionary', 'book', 'Diccionario']],
  },
];
const TOOL_NAME = Object.fromEntries(MENU.flatMap((g) => g.items.map(([id, , name]) => [id, name])));

export function mountStudio() {
  if ($('#studio')) return;
  const el = document.createElement('aside');
  el.id = 'studio';
  el.className = 'studio';
  el.innerHTML = '<div class="studio-resize" title="Arrastra para cambiar el ancho"></div><div class="studio-inner"></div>';
  $('#app').append(el);
  document.documentElement.style.setProperty('--studio-w', lsGet(LS_W, 460) + 'px');
  el.addEventListener('click', onClick);
  el.addEventListener('input', onInput);
  el.addEventListener('change', onChange);
  el.addEventListener('paste', onPaste);
  el.addEventListener('dragover', (e) => e.target.closest('.st-drop') && e.preventDefault());
  el.addEventListener('drop', onDrop);
  initResize(el.firstElementChild);
  if (lsGet(LS_OPEN, false)) openStudio();
}

export function toggleStudio() {
  if ($('#app').classList.contains('studio-open')) closeStudio();
  else openStudio();
}

export function openStudio(tool) {
  $('#app').classList.add('studio-open');
  document.body.classList.add('studio-on');
  lsSet(LS_OPEN, true);
  if (tool) st.tool = tool;
  if (!st.status) loadStatus();
  renderStudio();
}

function closeStudio() {
  $('#app').classList.remove('studio-open');
  document.body.classList.remove('studio-on');
  lsSet(LS_OPEN, false);
}

// Ancho del panel: se arrastra el borde izquierdo y se recuerda.
function initResize(handle) {
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add('studio-dragging');
    const move = (ev) => {
      const w = Math.max(360, Math.min(window.innerWidth - 520, window.innerWidth - ev.clientX - 14));
      document.documentElement.style.setProperty('--studio-w', w + 'px');
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      document.body.classList.remove('studio-dragging');
      lsSet(LS_W, parseInt(getComputedStyle(document.documentElement).getPropertyValue('--studio-w')) || 460);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up, { once: true });
  });
}

async function loadStatus() {
  try {
    st.status = await S.api('/api/studio/status?' + libQ());
  } catch (e) {
    st.status = { error: e.message };
  }
  renderStudio();
}

const credits = () => {
  const me = st.status?.me;
  if (!me) return '';
  const n = me.credits ?? me.balance ?? me.data?.credits;
  return n != null ? `<span class="st-credits" title="Plan ${esc(me.plan || '')}">${icon('sparkle')}${Number(n).toLocaleString('es')}</span>` : '';
};

export function renderStudio() {
  const box = $('#studio .studio-inner');
  if (!box || !$('#app').classList.contains('studio-open')) return;
  const keepScroll = box.querySelector('.st-body')?.scrollTop || 0;
  const t = st.tool;
  const title = t ? TOOL_NAME[t] : 'Estudio';
  box.innerHTML = `
    <header class="st-head">
      ${t ? `<button class="btn-icon" data-st="home" title="Volver al menú">${icon('left')}</button>` : `<span class="st-logo">${icon('studio')}</span>`}
      <h2>${esc(title)}</h2><span class="grow"></span>${credits()}
      <button class="btn-icon" data-st="close" title="Cerrar el estudio">${icon('x')}</button>
    </header>
    <div class="st-body">${body()}</div>`;
  const b = box.querySelector('.st-body');
  if (b) b.scrollTop = keepScroll;
  autoGrow();
}

function body() {
  const s = st.status;
  const warn = s && (s.error || (!s.cookie && !s.apiKey)) ? `<div class="st-warn">${icon('lock')}<span>${esc(s.error || 'Falta conectar tu cuenta de openradio.')} <a href="#/settings">Ajustes</a></span></div>` : '';
  if (!st.tool) return warn + menuHtml();
  if (st.tool === 'images') return warn + imagesHtml();
  if (st.tool === 'gallery') return galleryHtml();
  if (st.tool === 'voices') return warn + voicesHtml();
  if (st.tool === 'tts') return warn + ttsHtml();
  return `<div class="st-soon">${icon('sparkle')}<strong>${esc(TOOL_NAME[st.tool])}</strong><p>Esta herramienta llega en el siguiente paso. Primero estamos conectando imágenes y voz.</p></div>`;
}

function menuHtml() {
  return MENU.map(
    (g) =>
      (g.head ? `<div class="st-sec">${esc(g.head)}</div>` : '') +
      g.items
        .map(([id, ic, name, ready]) => `<button class="st-item" data-st="tool" data-tool="${id}">${icon(ic)}<span>${esc(name)}</span>${ready ? '' : '<em>Pronto</em>'}</button>`)
        .join('')
  ).join('');
}

// ---------- Imágenes IA ----------
const BRANDS = [['bytedance-seedream', 'ByteDance'], ['gpt-image', 'OpenAI'], ['gemini', 'Google'], ['recraft', 'Recraft'], ['krea', 'Krea'], ['kling', 'Kling'], ['flux', 'Black Forest Labs'], ['runway', 'Runway'], ['wan', 'Alibaba']];
const modelId = (m) => String(m.model_id ?? m.id ?? '');
const brandOf = (id) => (BRANDS.find(([p]) => id.startsWith(p)) || [])[1] || 'Otros';
const NAMES = {
  'gpt-image-2.5-sunburst': 'GPT Image 2.5 Sunburst', 'gpt-image-2.5-flare': 'GPT Image 2.5 Flare', 'gpt-image-2': 'GPT Image 2', 'gpt-image-1.5': 'GPT Image 1.5', 'gpt-image-1': 'GPT Image 1',
  'bytedance-seedream-5-pro': 'Seedream 5 Pro', 'bytedance-seedream-5-lite': 'Seedream 5 Lite', 'bytedance-seedream-4.5': 'Seedream 4.5', 'bytedance-seedream-4': 'Seedream 4',
  'recraft-v4': 'Recraft V4', 'recraft-v4.1': 'Recraft V4.1',
  'gemini-3.1-flash-lite-image': 'Gemini 3.1 Flash Lite', 'gemini-3.1-flash-image-preview': 'Nano Banana Pro (Gemini 3.1 Flash)', 'gemini-3-pro-image-preview': 'Gemini 3 Pro Image', 'gemini-2.5-flash-image': 'Nano Banana (Gemini 2.5 Flash)',
  'krea-2-medium': 'Krea 2 Medium', 'krea-2-large': 'Krea 2 Large', 'kling-omni-image': 'Kling Omni Image',
  'flux-2-pro': 'FLUX.2 Pro', 'flux-1-kontext': 'FLUX.1 Kontext',
  'runway-gen4-image': 'Runway Gen-4 Image', 'runway-gen4-image-turbo': 'Runway Gen-4 Turbo', 'wan-2.5-preview-image': 'Wan 2.5',
};
const prettyName = (m) => m.name || NAMES[modelId(m)] || modelId(m).replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const OPTS = [
  ['aspect_ratios', 'default_aspect_ratio', 'aspect_ratio', 'Formato'],
  ['resolutions', 'default_resolution', 'resolution', 'Resolución'],
  ['qualities', 'default_quality', 'quality', 'Calidad'],
  ['style_matches', 'default_style_match', 'style_match', 'Estilo'],
];
st.opts = lsGet('gl-studio-img', {});
const model = () => st.models.find((m) => modelId(m) === st.opts.modelId) || st.models[0] || {};
const maxCount = () => model().max_generations || 4;
// openradio rechaza prompts de imagen de más de 4.000 caracteres aunque el modelo diga más.
const promptLimit = () => Math.min(model().max_prompt_length || 4000, 4000);

function modelParams() {
  const m = model();
  const p = {};
  for (const [list, def, key] of OPTS) {
    const vals = m[list] || [];
    if (!vals.length) continue;
    p[key] = vals.includes(st.opts[key]) ? st.opts[key] : m[def] ?? vals[0];
  }
  return p;
}

async function loadModels() {
  try {
    const d = await S.api('/api/studio/image/models?' + libQ());
    st.models = d.data ?? d.models ?? (Array.isArray(d) ? d : []);
    if (!st.models.some((m) => modelId(m) === st.opts.modelId)) st.opts.modelId = modelId(st.models[0] || {});
  } catch (e) {
    st.models = [];
    setMsg(e.message, true);
  }
  renderStudio();
  updatePrice();
}

// Prompts guardados en el video que estás viendo: un toque y pasan al cuadro.
function videoPrompts() {
  const v = app.curItem();
  if (!v) return '';
  const ps = (v.resources || []).filter((r) => r.type === 'prompt' && r.content);
  if (!ps.length) return '';
  return `<div class="st-vprompts"><span>${icon('sparkle')} Prompts de este video</span>${ps
    .map((r, i) => `<button class="tchip" data-st="use-prompt" data-rid="${r.id}" title="${esc(r.content.slice(0, 300))}">${esc(r.title || 'Prompt ' + (i + 1))}</button>`)
    .join('')}</div>`;
}

function imagesHtml() {
  if (!st.models.length && !st.loadingModels) {
    st.loadingModels = true;
    loadModels().finally(() => (st.loadingModels = false));
  }
  const m = model();
  const len = st.prompt.trim().replace(/\r?\n/g, '\r\n').length;
  const groups = {};
  for (const x of st.models) (groups[brandOf(modelId(x))] ||= []).push(x);
  const modelSel = `<select class="select" data-st-field="modelId">${Object.entries(groups)
    .map(([b, list]) => `<optgroup label="${esc(b)}">${list.map((x) => `<option value="${esc(modelId(x))}" ${modelId(x) === st.opts.modelId ? 'selected' : ''}>${esc(prettyName(x))}</option>`).join('')}</optgroup>`)
    .join('')}</select>`;
  const params = modelParams();
  const optSel = OPTS.filter(([list]) => (m[list] || []).length)
    .map(([list, , key, label]) => `<label class="st-f"><span>${label}</span><select class="select" data-st-field="${key}">${m[list].map((v) => `<option ${v === params[key] ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`)
    .join('');
  if (st.count > maxCount()) st.count = maxCount();
  const counts = [1, 2, 3, 4].map((n) => `<button data-st="count" data-n="${n}" class="${n === st.count ? 'on' : ''}" ${n > maxCount() ? 'disabled' : ''}>${n}</button>`).join('');
  const refs = m.supports_images === false
    ? ''
    : `<div class="st-f"><span>Imágenes de referencia ${m.max_assets ? `(máx. ${m.max_assets})` : ''}</span>
        <div class="st-drop" data-st="pick-refs" tabindex="0">${st.refs.length ? st.refs.map((f, i) => `<span class="st-ref"><img src="${f.url}" alt=""><button data-st="drop-ref" data-i="${i}" title="Quitar">${icon('x')}</button></span>`).join('') : ''}<span class="st-drop-hint">${icon('upload')} Arrastra, pega o elige</span></div></div>`;
  const canGo = S.canEdit();
  return `
    ${videoPrompts()}
    <div class="st-f"><span>Prompt</span><textarea class="textarea st-prompt" data-st-field="prompt" placeholder="Describe la imagen que quieres crear…" spellcheck="false">${esc(st.prompt)}</textarea>
      <div class="st-under"><button class="link-btn st-shorten" data-st="shorten" ${len > promptLimit() ? '' : 'hidden'} title="Geni lo resume sin perder los detalles visuales">${icon('sparkle')} Acortar con Geni</button>${st.promptLong ? `<button class="link-btn" data-st="unshorten">Deshacer</button>` : ''}<span class="grow"></span>
      <small class="st-count ${len > promptLimit() ? 'over' : ''}">${len.toLocaleString('es')} / ${promptLimit().toLocaleString('es')}</small></div></div>
    <label class="st-f"><span>Modelo</span>${st.models.length ? modelSel : '<select class="select" disabled><option>Cargando modelos…</option></select>'}</label>
    <div class="st-grid">${optSel}</div>
    <div class="st-f"><span>Cantidad</span><div class="st-seg">${counts}</div></div>
    ${refs}
    <div class="st-go">
      <span class="st-price">${st.price ? `Usará <b>${esc(st.price)}</b>` : ''}</span>
      ${canGo ? `<button class="btn primary" data-st="generate" ${st.busy ? 'disabled' : ''}>${icon('sparkle')} ${st.busy ? 'Generando…' : 'Generar'}</button>` : `<button class="btn" data-action="enter-pin">${icon('lock')} Ingresa el PIN para generar</button>`}
    </div>
    <div class="st-msg ${st.err ? 'err' : ''}">${esc(st.msg)}</div>
    ${resultsHtml('images')}`;
}

// ---------- Resultados y galería (copias guardadas en tu PC) ----------
const fileUrl = (name) => '/studio-files/' + encodeURIComponent(name);
const isAudio = (n) => /\.(mp3|wav|ogg|aac)$/i.test(n);

async function loadGallery() {
  try {
    st.gallery = (await S.api('/api/studio/gallery?' + libQ())).items;
  } catch (e) {
    st.gallery = [];
    setMsg(e.message, true);
  }
  renderStudio();
}

function cardHtml(e) {
  const v = e.itemId && S.video(e.itemId);
  const from = v ? `<a href="#/item/${v.id}" title="Lo hiciste viendo este video">${icon('play')}${esc(v.title || 'Video')}</a>` : '';
  return e.files
    .map((f) =>
      isAudio(f)
        ? `<figure class="st-card audio"><audio controls preload="none" src="${fileUrl(f)}"></audio><figcaption><span>${esc(e.prompt.slice(0, 90))}</span>${from}</figcaption></figure>`
        : `<figure class="st-card"><img src="${fileUrl(f)}" alt="${esc(e.prompt.slice(0, 120))}" loading="lazy" data-st="view" data-src="${fileUrl(f)}">
            <figcaption><span title="${esc(e.prompt)}">${esc(e.prompt.slice(0, 90))}</span>${from}
              <span class="st-acts"><button class="btn-icon" data-st="reuse" data-id="${e.id}" title="Usar este prompt">${icon('pencil')}</button><a class="btn-icon" href="${fileUrl(f)}" download title="Descargar">${icon('download')}</a><button class="btn-icon edit-only" data-st="drop" data-id="${e.id}" title="Quitar">${icon('trash')}</button></span></figcaption></figure>`
    )
    .join('');
}

function resultsHtml(tool) {
  if (st.gallery === null) {
    loadGallery();
    return '';
  }
  const want = { images: 'image', tts: 'tts' }[tool];
  const list = st.gallery.filter((e) => !want || e.tool === want);
  const title = { images: 'Tus imágenes', tts: 'Tus audios' }[tool] || 'Todo lo creado';
  const imp = want && S.canEdit() ? `<button class="link-btn" data-st="import" data-tool="${want}" title="Copia a tu PC lo que ya habías generado en openradio">${icon('download')} Traer de openradio</button>` : '';
  if (!list.length) return want ? `<div class="st-sec">${title}<span class="grow"></span>${imp}</div>` : '<p class="st-empty">Aquí aparecerá todo lo que crees en el Estudio.</p>';
  return `<div class="st-sec">${title}<span class="grow"></span>${imp}</div>
    <div class="st-results">${list.map(cardHtml).join('')}</div>`;
}

function galleryHtml() {
  return resultsHtml('all');
}

function setMsg(text, err = false) {
  st.msg = text || '';
  st.err = err;
  const el = $('#studio .st-msg');
  if (el) {
    el.textContent = st.msg;
    el.classList.toggle('err', err);
  }
}

let priceSeq = 0;
async function updatePrice() {
  if (st.tool !== 'images' || !st.opts.modelId) return;
  const seq = ++priceSeq;
  try {
    const d = await S.api('/api/studio/image/price?' + libQ(), { method: 'POST', body: { modelId: st.opts.modelId, generationsCount: st.count, modelParameters: modelParams(), assets: st.refs.length } });
    if (seq === priceSeq) st.price = d.credits != null ? `${d.credits} créditos` : '';
  } catch {
    if (seq === priceSeq) st.price = '';
  }
  const el = $('#studio .st-price');
  if (el) el.innerHTML = st.price ? `Usará <b>${esc(st.price)}</b>` : '';
}

// Envía el formulario tal cual (las referencias van como archivos).
async function postForm(path, fd) {
  const headers = { 'x-genial-learn': '1' };
  try {
    const pin = sessionStorage.getItem('gl-pin');
    if (pin) headers['x-pin'] = pin;
  } catch {}
  const r = await fetch(path, { method: 'POST', headers, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
}

async function generate() {
  const prompt = st.prompt.trim();
  const m = model();
  if (!prompt) return setMsg('Escribe un prompt.', true);
  if (prompt.replace(/\r?\n/g, '\r\n').length > promptLimit()) return setMsg(`openradio acepta máximo ${promptLimit().toLocaleString('es')} caracteres. Usa "Acortar con Geni" o recórtalo.`, true);
  if (m.max_assets && st.refs.length > m.max_assets) return setMsg(`Este modelo acepta máximo ${m.max_assets} imágenes de referencia.`, true);
  if (m.requires_reference_images && !st.refs.length) return setMsg('Este modelo necesita al menos una imagen de referencia.', true);
  const fd = new FormData();
  fd.append('prompt', prompt);
  fd.append('modelId', st.opts.modelId);
  fd.append('generationsCount', String(st.count));
  fd.append('modelParameters', JSON.stringify(modelParams()));
  for (const f of st.refs) fd.append('assets', f.file);
  const item = app.curItem();
  st.busy = true;
  setMsg('Enviando…');
  renderStudio();
  try {
    let { task } = await postForm(`/api/studio/image/generate?${libQ()}${item ? '&item=' + item.id : ''}`, fd);
    const t0 = Date.now();
    let entry = null;
    while (task.status === 'processing' || task.status === 'pending' || task.status === 'queued') {
      setMsg(`Generando… ${Math.round((Date.now() - t0) / 1000)} s`);
      await new Promise((r) => setTimeout(r, 3000));
      ({ task, entry } = await S.api(`/api/studio/task?${libQ()}&id=${encodeURIComponent(task.id)}`));
    }
    if (task.status !== 'done') throw new Error(task.error || 'La generación terminó con estado: ' + task.status);
    if (entry) st.gallery = [entry, ...(st.gallery || []).filter((x) => x.id !== entry.id)];
    setMsg('Listo. Quedó guardada en tu PC.');
    toast('Imagen lista en el Estudio');
    loadStatus();
  } catch (e) {
    setMsg(e.message, true);
  }
  st.busy = false;
  renderStudio();
}

async function shorten() {
  const long = st.prompt;
  st.busy = true;
  setMsg('Geni está acortando el prompt…');
  renderStudio();
  try {
    const { text } = await S.api('/api/geni/shorten?' + libQ(), { method: 'POST', body: { text: long, max: promptLimit() } });
    st.promptLong = long;
    st.prompt = text;
    setMsg(`Listo: de ${long.length.toLocaleString('es')} a ${text.length.toLocaleString('es')} caracteres. Revísalo antes de generar.`);
  } catch (e) {
    setMsg(e.message, true);
  }
  st.busy = false;
  renderStudio();
}

function addRefs(files) {
  for (const file of files) if (file.type.startsWith('image/')) st.refs.push({ file, url: URL.createObjectURL(file) });
  renderStudio();
  updatePrice();
}

// ---------- Eventos ----------
async function onClick(e) {
  const b = e.target.closest('[data-st]');
  if (!b) return;
  const a = b.dataset.st;
  if (a === 'close') return closeStudio();
  if (a === 'home') {
    st.tool = null;
    return renderStudio();
  }
  if (a === 'tool') {
    st.tool = b.dataset.tool;
    setMsg('');
    renderStudio();
    if (st.tool === 'images') updatePrice();
    return;
  }
  if (a === 'count') {
    st.count = Number(b.dataset.n);
    renderStudio();
    return updatePrice();
  }
  if (a === 'generate') return generate();
  if (a === 'shorten') return shorten();
  if (a === 'unshorten') {
    st.prompt = st.promptLong;
    st.promptLong = '';
    setMsg('');
    return renderStudio();
  }
  if (a === 'pick-refs') {
    if (e.target.closest('[data-st="drop-ref"]')) return;
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.multiple = true;
    inp.onchange = () => addRefs([...inp.files]);
    return inp.click();
  }
  if (a === 'drop-ref') {
    e.stopPropagation();
    st.refs.splice(Number(b.dataset.i), 1);
    renderStudio();
    return updatePrice();
  }
  if (a === 'use-prompt') return usePrompt(b.dataset.rid);
  if (a === 'prov') {
    st.vf.provider = b.dataset.p;
    lsSet('gl-studio-vf', st.vf);
    st.voices = null;
    return renderStudio();
  }
  if (a === 'voice-play') return playPreview(b.dataset.src, b);
  if (a === 'voice-use' || a === 'recent-voice') return chooseVoice(b.dataset.id, b.dataset.name);
  if (a === 'more-voices') return loadVoices(true);
  if (a === 'tts-go') return runTts();
  if (a === 'use-notes') {
    const it = app.curItem();
    st.tts.text = String(it?.notes || '')
      .replace(/[#*_`>]/g, '')
      .trim();
    saveTts();
    return renderStudio();
  }
  if (a === 'view') return lightbox(b.dataset.src);
  if (a === 'reuse') {
    const en = st.gallery.find((x) => x.id === b.dataset.id);
    if (!en) return;
    st.prompt = en.prompt;
    if (en.model && st.models.some((m) => modelId(m) === en.model)) st.opts.modelId = en.model;
    st.tool = 'images';
    renderStudio();
    return updatePrice();
  }
  if (a === 'drop') {
    await S.api('/api/studio/gallery-drop?' + libQ(), { method: 'POST', body: { id: b.dataset.id } });
    st.gallery = st.gallery.filter((x) => x.id !== b.dataset.id);
    return renderStudio();
  }
  if (a === 'import') {
    setMsg('Trayendo tus imágenes de openradio…');
    try {
      const { added } = await S.api('/api/studio/import?' + libQ() + '&tool=' + (b.dataset.tool || 'image'), { method: 'POST', body: {} });
      toast(added ? `${added} generación${added === 1 ? '' : 'es'} copiada${added === 1 ? '' : 's'} a tu PC` : 'Ya tenías todo copiado.');
      setMsg('');
      st.gallery = null;
      renderStudio();
    } catch (err) {
      setMsg(err.message, true);
    }
  }
}

const searchVoices = (() => {
  let t = null;
  return () => {
    clearTimeout(t);
    t = setTimeout(() => {
      st.voices = null;
      renderStudio();
      const i = $('#studio [data-st-field="vsearch"]');
      if (i) {
        i.focus();
        i.setSelectionRange(i.value.length, i.value.length);
      }
    }, 450);
  };
})();

function onInput(e) {
  const f = e.target.dataset.stField;
  if (f === 'vsearch') {
    st.vf.search = e.target.value.trim();
    lsSet('gl-studio-vf', st.vf);
    return searchVoices();
  }
  if (f === 'ttsText') {
    st.tts.text = e.target.value;
    saveTts();
    autoGrow();
    const c = $('#studio .st-count');
    if (c) c.textContent = `${st.tts.text.length.toLocaleString('es')} caracteres${st.tts.text.length > 5000 ? ' · texto largo: se genera por partes' : ''}`;
    return;
  }
  if (f === 'speed') {
    st.tts.speed = Number(e.target.value);
    saveTts();
    const s = $('#studio .st-speed');
    if (s) s.textContent = st.tts.speed.toFixed(2) + '×';
    return;
  }
  if (f === 'prompt') {
    st.prompt = e.target.value;
    autoGrow();
    const len = st.prompt.trim().replace(/\r?\n/g, '\r\n').length;
    const c = $('#studio .st-count');
    if (c) {
      c.textContent = `${len.toLocaleString('es')} / ${promptLimit().toLocaleString('es')}`;
      c.classList.toggle('over', len > promptLimit());
    }
    const sb = $('#studio .st-shorten');
    if (sb) sb.hidden = len <= promptLimit();
  }
}

function onChange(e) {
  const f = e.target.dataset.stField;
  if (!f || f === 'prompt' || f === 'ttsText' || f === 'speed' || f === 'vsearch') return;
  if (f === 'vlang' || f === 'vgender') {
    st.vf[f === 'vlang' ? 'language' : 'gender'] = e.target.value;
    lsSet('gl-studio-vf', st.vf);
    st.voices = null;
    return renderStudio();
  }
  if (f === 'ttsModel') {
    st.tts.model = e.target.value;
    return saveTts();
  }
  st.opts[f] = e.target.value;
  lsSet('gl-studio-img', st.opts);
  renderStudio();
  updatePrice();
}

function onPaste(e) {
  if (st.tool !== 'images') return;
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;
  e.preventDefault();
  e.stopPropagation();
  addRefs(files);
}

function onDrop(e) {
  if (!e.target.closest('.st-drop')) return;
  e.preventDefault();
  addRefs([...(e.dataTransfer?.files || [])]);
}

function autoGrow() {
  const t = $('#studio .st-prompt');
  if (!t) return;
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight + 2, window.innerHeight * 0.45) + 'px';
}

// Lleva un prompt del video al Estudio (botón "Usar en el Estudio" o chip dentro del panel).
export function usePrompt(rid) {
  const r = S.db().videos.flatMap((v) => v.resources || []).find((x) => x.id === rid);
  if (!r) return;
  st.prompt = r.content || '';
  openStudio('images');
  updatePrice();
  setTimeout(() => $('#studio .st-prompt')?.focus(), 50);
}

// Al cambiar de página se actualizan los prompts del video abierto.
export function studioRouteChanged() {
  if (st.tool === 'images' && $('#app').classList.contains('studio-open')) {
    const old = $('#studio .st-vprompts');
    const html = videoPrompts();
    if (old) old.outerHTML = html || '';
    else if (html) $('#studio .st-body')?.insertAdjacentHTML('afterbegin', html);
  }
}

export async function mountStudioSettings(el) {
  if (!el) return;
  let s = null;
  try {
    s = await S.api('/api/studio/status?' + libQ());
  } catch {}
  const me = s?.me;
  const local = S.session().local;
  el.innerHTML = `<h2>${icon('studio')} Estudio (openradio)</h2>
    <p class="muted">Imágenes y voz con tu cuenta de openradio.io. Las claves quedan solo en este PC.</p>
    ${me ? `<p>Conectado: <b>${Number(me.credits ?? 0).toLocaleString('es')}</b> créditos · plan ${esc(me.plan || '')}</p>` : s?.error ? `<p class="st-warn">${esc(s.error)}</p>` : ''}
    ${local
      ? `<div class="gs-box">
          <label class="st-f"><span>API key ${s?.apiKey ? '<em class="gs-ok">guardada</em>' : ''}</span><input class="input" data-sk="apiKey" type="password" placeholder="${s?.apiKey ? 'Escribe una nueva para cambiarla' : 'orv_...'}" autocomplete="off"></label>
          <label class="st-f"><span>Sesión (cookie) ${s?.cookie ? '<em class="gs-ok">guardada</em>' : ''}</span><input class="input" data-sk="cookie" type="password" placeholder="${s?.cookie ? 'Pega una nueva cuando caduque' : 'Pega el valor de Cookie'}" autocomplete="off"></label>
          <small class="muted">La sesión se usa para imágenes y las demás herramientas. Para copiarla: entra a openradio.io, abre las herramientas del navegador (F12) → Red → recarga → clic en una petición a openradio.io/api → copia el encabezado <b>Cookie</b>.</small>
          <div class="row" style="margin-top:10px"><button class="btn primary" data-sk-save>Guardar</button></div>
        </div>`
      : '<p class="muted">Las claves solo se cambian desde el PC.</p>'}`;
  el.querySelector('[data-sk-save]')?.addEventListener('click', async () => {
    const body = {};
    el.querySelectorAll('[data-sk]').forEach((i) => i.value.trim() && (body[i.dataset.sk] = i.value.trim()));
    if (!Object.keys(body).length) return toast('Escribe una clave para guardar.', 'error');
    try {
      await S.api('/api/studio/config?' + libQ(), { method: 'POST', body });
      toast('Guardado');
      st.status = null;
      mountStudioSettings(el);
    } catch (e) {
      toast(e.message, 'error');
    }
  });
}

// ---------- Biblioteca de voces ----------
const PROVIDERS = [['elevenlabs', 'ElevenLabs'], ['minimax', 'MiniMax'], ['fishaudio', 'Fish Audio'], ['edge', 'Edge'], ['clone', 'Mis clones']];
const LANGS = [['es', 'Español'], ['en', 'Inglés'], ['pt', 'Portugués'], ['fr', 'Francés'], ['', 'Todos']];
st.vf = lsGet('gl-studio-vf', { provider: 'elevenlabs', language: 'es', gender: '', search: '' });
st.voices = null;
st.vpage = 1;
st.vtotal = 0;
st.voice = lsGet('gl-studio-voice', null);
st.recent = lsGet('gl-studio-recent', []);
let player = null;

const previewOf = (v) => v.preview_url || (v.languages || []).find((l) => l.preview_url && (!st.vf.language || l.language === st.vf.language))?.preview_url || (v.languages || [])[0]?.preview_url || '';

async function loadVoices(more = false) {
  st.vpage = more ? st.vpage + 1 : 1;
  const q = new URLSearchParams({ provider: st.vf.provider, page: String(st.vpage), page_size: '24' });
  if (st.vf.search) q.set('search', st.vf.search);
  if (st.vf.language && st.vf.provider === 'elevenlabs') q.set('language', st.vf.language);
  if (st.vf.gender && st.vf.provider === 'elevenlabs') q.set('gender', st.vf.gender);
  try {
    const d = await S.api(`/api/studio/voices?${libQ()}&${q}`);
    const list = d.data || d.clones || [];
    st.voices = more ? [...(st.voices || []), ...list] : list;
    st.vtotal = d.pagination?.total ?? list.length;
  } catch (e) {
    st.voices = [];
    setMsg(e.message, true);
  }
  st.vloading = false;
  renderStudio();
}

function voicesHtml() {
  if (st.voices === null) {
    st.voices = [];
    st.vloading = true;
    loadVoices();
  }
  const f = st.vf;
  const el = f.provider === 'elevenlabs';
  const tabs = PROVIDERS.map(([id, name]) => `<button data-st="prov" data-p="${id}" class="${f.provider === id ? 'on' : ''}">${name}</button>`).join('');
  const rows = (st.voices || [])
    .map((v) => {
      const id = v.voice_id || v.id;
      const tags = [v.language, v.accent, v.gender === 'female' ? 'mujer' : v.gender === 'male' ? 'hombre' : v.gender, v.age].filter(Boolean).slice(0, 4);
      const pv = previewOf(v);
      return `<div class="st-voice ${st.voice?.id === id ? 'on' : ''}">
        <button class="st-play" data-st="voice-play" data-src="${esc(pv)}" ${pv ? '' : 'disabled'} title="Escuchar">${icon('play')}</button>
        <div class="st-vt"><strong>${esc(v.name || id)}</strong><small>${esc(String(v.description || '').slice(0, 140))}</small><span>${tags.map((t) => `<em>${esc(t)}</em>`).join('')}</span></div>
        <button class="btn" data-st="voice-use" data-id="${esc(id)}" data-name="${esc(v.name || id)}">Usar</button></div>`;
    })
    .join('');
  const more = st.voices && st.voices.length < st.vtotal ? `<button class="btn st-more" data-st="more-voices">Cargar más (${(st.vtotal - st.voices.length).toLocaleString('es')})</button>` : '';
  return `<div class="st-tabs">${tabs}</div>
    <div class="st-vfilters">
      <input class="input" data-st-field="vsearch" placeholder="Buscar voz: narrador, cálida, podcast…" value="${esc(f.search)}">
      ${el ? `<select class="select" data-st-field="vlang">${LANGS.map(([v, n]) => `<option value="${v}" ${f.language === v ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <select class="select" data-st-field="vgender"><option value="">Todas</option><option value="female" ${f.gender === 'female' ? 'selected' : ''}>Mujer</option><option value="male" ${f.gender === 'male' ? 'selected' : ''}>Hombre</option></select>` : ''}
    </div>
    <div class="st-vcount">${st.vloading ? 'Cargando voces…' : `${st.vtotal.toLocaleString('es')} voces`}</div>
    <div class="st-voices">${rows || (st.vloading ? '' : '<p class="st-empty">No hay voces con estos filtros.</p>')}</div>${more}`;
}

function playPreview(src, btn) {
  if (!src) return;
  if (player && player.src === src && !player.paused) {
    player.pause();
    return;
  }
  player?.pause();
  player = new Audio(src);
  document.querySelectorAll('#studio .st-play.playing').forEach((b) => b.classList.remove('playing'));
  btn?.classList.add('playing');
  player.onended = player.onpause = () => btn?.classList.remove('playing');
  player.play().catch(() => toast('No se pudo reproducir la muestra.', 'error'));
}

function chooseVoice(id, name) {
  st.voice = { id, name };
  lsSet('gl-studio-voice', st.voice);
  st.recent = [st.voice, ...st.recent.filter((x) => x.id !== id)].slice(0, 6);
  lsSet('gl-studio-recent', st.recent);
  st.tool = 'tts';
  renderStudio();
}

// ---------- Texto a voz ----------
const EL_MODELS = [['eleven_v3', 'Expresiva (v3)'], ['eleven_turbo_v2_5', 'Rápida (Turbo 2.5)']];
st.tts = lsGet('gl-studio-tts', { text: '', speed: 1, model: 'eleven_v3' });
const saveTts = () => lsSet('gl-studio-tts', { ...st.tts, text: st.tts.text.slice(0, 20000) });

function ttsHtml() {
  const v = st.voice;
  const isEl = v?.id?.startsWith('elevenlabs_');
  const len = st.tts.text.length;
  const item = app.curItem();
  const notes = item && String(item.notes || '').trim();
  const recent = st.recent.filter((x) => x.id !== v?.id);
  return `
    <div class="st-f"><span>Voz</span>
      <div class="st-vpick">${v ? `<span class="st-vname">${icon('voices')}<strong>${esc(v.name)}</strong></span>` : '<span class="muted">Elige una voz de la biblioteca</span>'}
        <button class="btn" data-st="tool" data-tool="voices">${v ? 'Cambiar' : 'Elegir voz'}</button></div>
      ${recent.length ? `<div class="st-recent">${recent.map((x) => `<button class="tchip" data-st="recent-voice" data-id="${esc(x.id)}" data-name="${esc(x.name)}">${esc(x.name.split(' - ')[0])}</button>`).join('')}</div>` : ''}
    </div>
    ${notes ? `<div class="st-vprompts"><span>${icon('play')} De este video</span><button class="tchip" data-st="use-notes">Usar el resumen como texto</button></div>` : ''}
    <div class="st-f"><span>Texto</span><textarea class="textarea st-prompt" data-st-field="ttsText" placeholder="Escribe lo que quieres que diga la voz…">${esc(st.tts.text)}</textarea>
      <small class="st-count">${len.toLocaleString('es')} caracteres${len > 5000 ? ' · texto largo: se genera por partes' : ''}</small></div>
    <div class="st-grid">
      ${isEl ? `<label class="st-f"><span>Modelo</span><select class="select" data-st-field="ttsModel">${EL_MODELS.map(([id, n]) => `<option value="${id}" ${st.tts.model === id ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
      <label class="st-f"><span>Velocidad <b class="st-speed">${Number(st.tts.speed).toFixed(2)}×</b></span><input type="range" min="0.7" max="1.2" step="0.05" value="${st.tts.speed}" data-st-field="speed"></label>
    </div>
    <div class="st-go"><span class="st-price">${v ? 'Voz: ' + esc(v.name.split(' - ')[0]) : 'Falta elegir la voz'}</span>
      ${S.canEdit() ? `<button class="btn primary" data-st="tts-go" ${st.busy || !v ? 'disabled' : ''}>${icon('mic')} ${st.busy ? 'Generando…' : 'Generar voz'}</button>` : `<button class="btn" data-action="enter-pin">${icon('lock')} Ingresa el PIN para generar</button>`}</div>
    <div class="st-msg ${st.err ? 'err' : ''}">${esc(st.msg)}</div>
    ${resultsHtml('tts')}`;
}

// Espera a que openradio termine una tarea; el servidor la copia al PC al terminar.
async function waitTask(task, label) {
  const t0 = Date.now();
  let entry = null;
  while (['processing', 'pending', 'queued'].includes(task.status)) {
    const pct = task.output?.progress;
    setMsg(`${label}… ${Math.round((Date.now() - t0) / 1000)} s${pct ? ` · ${Math.round(pct)}%` : ''}`);
    await new Promise((r) => setTimeout(r, 2500));
    ({ task, entry } = await S.api(`/api/studio/task?${libQ()}&id=${encodeURIComponent(task.id)}`));
  }
  if (task.status !== 'done') throw new Error(task.error || task.output?.error || 'La tarea terminó con estado: ' + task.status);
  return entry;
}

async function runTts() {
  const text = st.tts.text.trim();
  if (!st.voice) return setMsg('Elige una voz.', true);
  if (!text) return setMsg('Escribe el texto.', true);
  const item = app.curItem();
  const payload = { text, voiceId: st.voice.id, speed: Number(st.tts.speed), _voice: st.voice.name };
  if (st.voice.id.startsWith('elevenlabs_')) payload.model = st.tts.model;
  st.busy = true;
  setMsg('Enviando…');
  renderStudio();
  try {
    const { task } = await S.api(`/api/studio/run?${libQ()}&tool=tts${item ? '&item=' + item.id : ''}`, { method: 'POST', body: payload });
    const entry = await waitTask(task, 'Generando la voz');
    if (entry) st.gallery = [entry, ...(st.gallery || []).filter((x) => x.id !== entry.id)];
    setMsg('Listo. El audio quedó guardado en tu PC.');
    toast('Voz lista en el Estudio');
    loadStatus();
  } catch (e) {
    setMsg(e.message, true);
  }
  st.busy = false;
  renderStudio();
}

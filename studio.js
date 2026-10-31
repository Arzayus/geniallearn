// Estudio: herramientas de openradio.io (imágenes y voz) dentro de Genial Learn.
// Las credenciales viven solo en el servidor; lo que se genera se copia a data/studio.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BASE = 'https://openradio.io';

module.exports = function createStudio(ctx) {
  const { DATA_DIR, config, saveConfig, send, readJSONBody } = ctx;
  const DIR = path.join(DATA_DIR, 'studio');
  const FILES = path.join(DIR, 'files');
  const GALLERY = path.join(DIR, 'gallery.json');
  fs.mkdirSync(FILES, { recursive: true });

  const cfg = () => config().studio || {};
  const fail = (status, message) => Object.assign(new Error(message), { status });
  const uid = () => crypto.randomBytes(6).toString('hex');

  // ---------- Galería local ----------
  const loadGallery = () => {
    try {
      return JSON.parse(fs.readFileSync(GALLERY, 'utf8'));
    } catch {
      return { items: [] };
    }
  };
  const saveGallery = (g) => {
    fs.writeFileSync(GALLERY + '.tmp', JSON.stringify(g));
    fs.renameSync(GALLERY + '.tmp', GALLERY);
  };

  // ---------- Llamadas a openradio ----------
  // auth 'cookie': funciones internas del sitio (imágenes y demás). auth 'key': API pública v1.
  async function upstream(p, { method = 'GET', headers = {}, body, auth = 'cookie' } = {}) {
    const c = cfg();
    const h = { ...headers };
    if (auth === 'cookie') {
      if (!c.cookie) throw fail(401, 'Falta tu sesión de openradio. Pégala en Ajustes → Estudio.');
      h.Cookie = c.cookie;
    } else {
      if (!c.apiKey) throw fail(401, 'Falta tu API key de openradio. Agrégala en Ajustes → Estudio.');
      h.Authorization = 'Bearer ' + c.apiKey;
    }
    const init = { method, headers: h, signal: AbortSignal.timeout(180000) };
    if (body != null) {
      init.body = body;
      if (typeof body.pipe === 'function') init.duplex = 'half';
    }
    try {
      return await fetch(BASE + p, init);
    } catch (e) {
      throw fail(502, 'No pude conectar con openradio: ' + e.message);
    }
  }

  async function asJSON(r, auth = 'cookie') {
    const text = await r.text();
    let d;
    try {
      d = JSON.parse(text);
    } catch {
      d = { error: text.slice(0, 200) };
    }
    if (r.ok) return d;
    const msg = (d.error && (d.error.message || d.error)) || d.message || `openradio respondió ${r.status}`;
    if (r.status === 401 || /log ?in/i.test(String(msg))) {
      throw fail(401, auth === 'cookie' ? 'Tu sesión de openradio caducó. Copia de nuevo la cookie en Ajustes → Estudio.' : 'openradio rechazó la API key. Revísala en Ajustes → Estudio.');
    }
    if (r.status === 402 || /credit/i.test(String(msg))) throw fail(402, 'No tienes créditos suficientes en openradio para esto.');
    throw fail(r.status, String(msg));
  }

  // ---------- Copiar resultados al PC ----------
  const EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/ogg': '.ogg', 'audio/aac': '.aac' };
  const pickUrl = (x) => (typeof x === 'string' ? x : x && (x.imageUrl || x.image_url || x.audioUrl || x.audio_url || x.url || x.previewUrl || x.preview_url));

  async function download(taskId, u, base) {
    // Las direcciones absolutas pasan por el proxy de archivos de openradio (necesita la sesión).
    const p = /^https?:\/\//i.test(u) ? `/api/os/tasks/${encodeURIComponent(taskId)}/file?u=${encodeURIComponent(u)}` : u;
    const r = await upstream(p);
    if (!r.ok) throw fail(r.status, 'No pude descargar el archivo generado (' + r.status + ').');
    const type = (r.headers.get('content-type') || '').split(';')[0].trim();
    const ext = EXT[type] || path.extname(new URL(u, BASE).pathname).toLowerCase() || '.bin';
    const name = base + ext;
    fs.writeFileSync(path.join(FILES, name), Buffer.from(await r.arrayBuffer()));
    return name;
  }

  // Guarda una tarea terminada en la galería (una sola vez por tarea).
  const saving = new Map();
  function saveTask(task, meta = {}) {
    if (!saving.has(task.id)) {
      saving.set(
        task.id,
        (async () => {
          const g = loadGallery();
          const have = g.items.find((x) => x.taskId === task.id);
          if (have) return have;
          const out = task.output || {};
          const input = task.input || {};
          // Imágenes, o el audio (voz, doblaje, música: varios nombres según la herramienta).
          const list = Array.isArray(out.result_images) ? out.result_images
            : Array.isArray(out.images) ? out.images
            : Array.isArray(out.all_audio_urls) ? out.all_audio_urls
            : Array.isArray(out.songs) ? out.songs
            : [out.audio_url || out.dubbed_audio_url || out.output_audio_url].filter(Boolean);
          const id = uid();
          const files = [];
          for (let i = 0; i < list.length; i++) {
            const u = pickUrl(list[i]);
            if (u) files.push(await download(task.id, u, `${id}-${i + 1}`));
          }
          const entry = {
            id,
            taskId: task.id,
            tool: meta.tool || task.tool || 'image',
            prompt: out.prompt || input.prompt || input.text || meta.prompt || task.title || '',
            model: out.modelId || input.modelId || input.model_id || '',
            params: input.modelParameters || null,
            voice: meta.voice || null,
            files,
            itemId: meta.itemId || null,
            lib: meta.lib || null,
            createdAt: task.createdAt || new Date().toISOString(),
          };
          const fresh = loadGallery();
          fresh.items.unshift(entry);
          saveGallery(fresh);
          return entry;
        })().finally(() => setTimeout(() => saving.delete(task.id), 60000))
      );
    }
    return saving.get(task.id);
  }

  // Datos de contexto (qué video estabas viendo) mientras la tarea se genera.
  const pendingMeta = new Map();

  // ---------- Rutas /api/studio/* ----------
  async function handle(req, res, url, route, lib, local) {
    try {
      if (route === 'GET /api/studio/status') {
        const c = cfg();
        const out = { apiKey: Boolean(c.apiKey), cookie: Boolean(c.cookie), me: null, error: '' };
        if (c.apiKey) {
          try {
            out.me = await asJSON(await upstream('/api/v1/me', { auth: 'key' }), 'key');
          } catch (e) {
            out.error = e.message;
          }
        }
        return send(res, 200, out);
      }
      if (route === 'GET /api/studio/gallery') {
        const tool = url.searchParams.get('tool');
        const items = loadGallery().items.filter((x) => (!tool || x.tool === tool) && (!x.lib || x.lib === lib));
        return send(res, 200, { items });
      }
      if (route === 'GET /api/studio/image/models') return send(res, 200, await asJSON(await upstream('/api/os/image/models')));
      if (route === 'POST /api/studio/image/price') {
        const body = await readJSONBody(req, 100000);
        return send(res, 200, await asJSON(await upstream('/api/os/image/price', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })));
      }
      if (route === 'POST /api/studio/image/generate') {
        // El formulario (prompt, modelo, referencias) pasa tal cual; el contexto viene en la dirección.
        const d = await asJSON(await upstream('/api/os/image/generate', { method: 'POST', headers: { 'Content-Type': req.headers['content-type'] || '' }, body: req }));
        if (d.task) pendingMeta.set(d.task.id, { tool: 'image', itemId: url.searchParams.get('item') || null, lib });
        return send(res, 200, d);
      }
      if (route === 'GET /api/studio/voices') {
        // Biblioteca de voces: proveedor, búsqueda, idioma y género.
        const q = new URLSearchParams();
        for (const k of ['provider', 'page', 'page_size', 'search', 'language', 'gender']) {
          const v = url.searchParams.get(k);
          if (v) q.set(k, v.slice(0, 80));
        }
        if (q.get('provider') === 'clone') return send(res, 200, await asJSON(await upstream('/api/os/voice-clones')));
        return send(res, 200, await asJSON(await upstream('/api/os/voices?' + q)));
      }
      if (route === 'POST /api/studio/run') {
        // Herramientas de audio: el cuerpo pasa tal cual a openradio y vuelve una tarea.
        const TOOLS = { tts: '/tts', dialogue: '/dialogue', 'sound-effect': '/sound-effect', music: '/music' };
        const tool = url.searchParams.get('tool');
        if (!TOOLS[tool]) return send(res, 400, { error: 'Herramienta no válida' });
        const body = await readJSONBody(req, 200000);
        const { _voice, ...payload } = body;
        let p = TOOLS[tool];
        if (tool === 'tts' && String(payload.text || '').length > 5000) p = '/tts-long';
        const d = await asJSON(await upstream('/api/os' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }));
        const task = d.task || d;
        if (task && task.id) pendingMeta.set(task.id, { tool, itemId: url.searchParams.get('item') || null, lib, voice: _voice || null, prompt: String(payload.text || payload.description || payload.title || '').slice(0, 5000) });
        return send(res, 200, { task });
      }
      if (route === 'GET /api/studio/task') {
        const id = String(url.searchParams.get('id') || '').replace(/[^\w-]/g, '');
        const d = await asJSON(await upstream(`/api/os/tasks/${id}`));
        const task = d.task || d;
        let entry = null;
        if (task.status === 'done') {
          entry = await saveTask(task, pendingMeta.get(task.id) || { lib });
          pendingMeta.delete(task.id);
        }
        return send(res, 200, { task, entry });
      }
      if (route === 'POST /api/studio/import') {
        // Trae al PC lo que ya habías generado en openradio.
        const tool = String(url.searchParams.get('tool') || 'image').replace(/\W/g, '');
        const d = await asJSON(await upstream(`/api/os/tasks?tool=${tool}&limit=50`));
        const done = (d.items || d.tasks || []).filter((t) => t.status === 'done');
        const have = new Set(loadGallery().items.map((x) => x.taskId));
        let added = 0;
        for (const t of done.reverse()) {
          if (have.has(t.id)) continue;
          try {
            await saveTask(t, { tool, lib });
            added++;
          } catch {}
        }
        return send(res, 200, { added });
      }
      if (route === 'POST /api/studio/gallery-drop') {
        const { id } = await readJSONBody(req, 10000);
        const g = loadGallery();
        const e = g.items.find((x) => x.id === id);
        if (e) {
          for (const f of e.files) fs.rmSync(path.join(FILES, path.basename(f)), { force: true });
          g.items = g.items.filter((x) => x !== e);
          saveGallery(g);
        }
        return send(res, 200, { ok: true });
      }
      if (!local) return false;
      if (route === 'POST /api/studio/config') {
        const { apiKey, cookie } = await readJSONBody(req, 20000);
        const c = config();
        const s = { ...(c.studio || {}) };
        if (apiKey !== undefined) s.apiKey = String(apiKey).trim();
        if (cookie !== undefined) s.cookie = String(cookie).replace(/^cookie:\s*/i, '').trim();
        saveConfig({ ...c, studio: s });
        return send(res, 200, { apiKey: Boolean(s.apiKey), cookie: Boolean(s.cookie) });
      }
      return false;
    } catch (e) {
      return send(res, e.status && e.status < 600 ? e.status : 500, { error: e.message });
    }
  }

  return { handle, FILES };
};

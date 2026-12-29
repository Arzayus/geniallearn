// Genial Learn: Geni, la asistente. Índice por significado, chat con fuentes y tareas sobre videos.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const ai = require('./ai');
const { readData } = require('./storage');

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const fmtTime = (sec) => {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};
const uid = () => crypto.randomBytes(6).toString('hex');
const STOP = new Set('el la los las un una unos unas de del al en y o que como para por con sin sobre se lo le mi tu su es son esta este esto hay hacer hago donde cual video videos ensena ensenan crear aprender explica explican tutorial tutoriales quiero algun alguno me te muestra the a an of to in on for and or is are how what'.split(' '));

module.exports = function createGeni(ctx) {
  const { ROOT, DATA_DIR, getLib, libIds, config, saveConfig, transFile, readJSON, writeJSONAtomic, send, readJSONBody, pauseWhisper, pyCmd } = ctx;
  const EMB_DIR = path.join(DATA_DIR, 'embeddings');
  const CHAT_DIR = path.join(DATA_DIR, 'geni');
  fs.mkdirSync(EMB_DIR, { recursive: true });
  fs.mkdirSync(CHAT_DIR, { recursive: true });

  // ---------- Servicio de embeddings (proceso Python persistente) ----------

  // Si Gemini o Claude fallan y Geni pasa al modelo local, Whisper suelta la tarjeta gráfica.
  ai.onLocal(() => pauseWhisper(10 * 60 * 1000));
  const PY = path.join(ROOT, 'tools', 'whisper', 'Scripts', 'python.exe');
  const EMBED = path.join(ROOT, 'tools', 'embed.py');
  let proc = null;
  let ready = null;
  let seq = 0;
  let buf = '';
  const pending = new Map();

  function startEmbed() {
    if (ready) return ready;
    ready = new Promise((resolve, reject) => {
      if (!fs.existsSync(PY) || !fs.existsSync(EMBED)) return reject(new Error('El buscador por significado no está instalado.'));
      try {
        proc = spawn(...pyCmd(EMBED), { windowsHide: true });
        proc.stdin.on('error', () => {}); // si el proceso se cerró, 'exit' avisa a quien espera
      } catch (e) {
        ready = null;
        return reject(new Error('No se pudo iniciar el buscador por significado: ' + e.message));
      }
      proc.on('error', (e) => {
        ready = null;
        reject(new Error('No se pudo iniciar el buscador por significado: ' + e.message));
      });
      const timer = setTimeout(() => {
        reject(new Error('El buscador por significado tardó demasiado en arrancar.'));
        proc?.kill(); // si no, quedaría un proceso suelto por cada intento
      }, 240000);
      proc.stdout.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          let j;
          try {
            j = JSON.parse(line);
          } catch {
            continue;
          }
          if (j.ready) {
            clearTimeout(timer);
            resolve();
            continue;
          }
          const p = pending.get(j.id);
          if (!p) continue;
          pending.delete(j.id);
          if (j.error) p.reject(new Error(j.error));
          else {
            const bytes = new Uint8Array(Buffer.from(j.b64, 'base64'));
            p.resolve({ dim: j.dim, vecs: new Float32Array(bytes.buffer) });
          }
        }
      });
      proc.stderr.on('data', () => {});
      proc.on('exit', () => {
        clearTimeout(timer);
        buf = '';
        reject(new Error('El buscador por significado se cerró al arrancar.'));
        for (const p of pending.values()) p.reject(new Error('El buscador por significado se detuvo.'));
        pending.clear();
        proc = null;
        ready = null;
      });
    });
    ready.catch(() => (ready = null));
    return ready;
  }

  async function embed(texts) {
    await startEmbed();
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      proc.stdin.write(JSON.stringify({ id, texts }) + '\n');
    });
  }

  // ---------- Fragmentos de cada video ----------

  function splitText(text, max) {
    const out = [];
    let cur = '';
    for (const part of String(text).split(/\n+/)) {
      if ((cur + ' ' + part).length > max && cur) {
        out.push(cur);
        cur = part;
      } else cur = cur ? cur + ' ' + part : part;
    }
    if (cur) out.push(cur);
    return out;
  }

  const flatSteps = (list, prefix = '') => (list || []).flatMap((s, i) => [[prefix + (i + 1), s], ...flatSteps(s.children, prefix + (i + 1) + '.')]);

  function chunksOf(v) {
    const out = [];
    const head = [v.title, v.titleOriginal, v.channel, (v.tags || []).map((t) => '#' + t).join(' '), String(v.description || '').slice(0, 600)].filter(Boolean).join(' · ');
    out.push({ k: 'info', t: null, text: head });
    if (v.notes) for (const p of splitText(v.notes, 700)) out.push({ k: 'notes', t: null, text: p });
    const steps = flatSteps(v.steps).map(([n, s]) => n + '. ' + s.text).join('\n');
    if (steps) for (const p of splitText(steps, 700)) out.push({ k: 'steps', t: null, text: p });
    for (const r of v.resources || []) if (r.type === 'prompt' && r.content) out.push({ k: 'prompt', t: null, text: (r.title ? r.title + ': ' : '') + r.content.slice(0, 700) });
    const tr = readJSON(transFile(v.id), null);
    if (tr && tr.status === 'ok') {
      let cur = null;
      tr.segments.forEach((s, i) => {
        const txt = tr.es && tr.es[i] ? tr.es[i] : s.t;
        if (!cur) cur = { k: 'trans', t: s.s, text: '' };
        cur.text += (cur.text ? ' ' : '') + txt;
        if (s.e - cur.t >= 40 || cur.text.length > 450) {
          out.push(cur);
          cur = null;
        }
      });
      if (cur) out.push(cur);
    }
    return out.map((c) => ({ ...c, text: String(c.text ?? '').toWellFormed().trim() /* repara emojis partidos al recortar */ })).filter((c) => c.text.length > 3);
  }

  // 'utf8-v2': el índice anterior se calculó con texto mal decodificado; cambiar esto lo rehace.
const hashOf = (chunks) => crypto.createHash('sha1').update('utf8-v2|' + chunks.map((c) => c.k + (c.t ?? '') + c.text).join('|')).digest('hex').slice(0, 16);
  const embFile = (id) => path.join(EMB_DIR, `${id}.json`);
  const memo = new Map(); // videoId -> { hash, chunks, vecs, dim, normText[] }

  function loadIndex(id) {
    if (memo.has(id)) return memo.get(id);
    const d = readJSON(embFile(id), null);
    if (!d) return null;
    const bytes = new Uint8Array(Buffer.from(d.b64, 'base64'));
    const entry = { hash: d.hash, chunks: d.chunks, dim: d.dim, vecs: new Float32Array(bytes.buffer), normText: d.chunks.map((c) => norm(c.text)) };
    memo.set(id, entry);
    return entry;
  }

  // ---------- Indexación en segundo plano ----------

  const hashes = new Map(); // videoId -> huella de lo ya indexado (evita releer todo el índice cada 3 minutos)
  const indexState = { running: false, done: 0, total: 0, error: '' };

  async function indexAll() {
    if (indexState.running) return;
    indexState.running = true;
    indexState.error = '';
    try {
      const all = libIds().flatMap((lib) => getLib(lib).videos);
      indexState.total = all.length;
      indexState.done = 0;
      for (const v of all) {
        try {
        const chunks = chunksOf(v);
        const hash = hashOf(chunks);
        if (!hashes.has(v.id)) hashes.set(v.id, readJSON(embFile(v.id), {}).hash);
        if (hashes.get(v.id) !== hash) {
          const parts = [];
          let dim = 0;
          for (let i = 0; i < chunks.length; i += 64) {
            const r = await embed(chunks.slice(i, i + 64).map((c) => c.text));
            dim = r.dim;
            parts.push(Buffer.from(r.vecs.buffer));
          }
          writeJSONAtomic(embFile(v.id), { hash, dim, chunks, b64: Buffer.concat(parts).toString('base64') });
          hashes.set(v.id, hash);
          memo.delete(v.id);
        }
        } catch (e) {
          indexState.error = (v.title || v.id) + ': ' + e.message; // se salta este video y sigue
        }
        indexState.done++;
      }
    } catch (e) {
      indexState.error = e.message;
    }
    indexState.running = false;
  }

  setTimeout(indexAll, 20000);
  setInterval(indexAll, 3 * 60 * 1000);

  // ---------- Búsqueda por significado + palabras ----------

  async function searchChunks(lib, query, opts = {}) {
    // Sin el buscador por significado, Geni sigue respondiendo: busca solo por palabras.
    const q = await embed([query]).then((r) => r.vecs, () => null);
    const tokens = norm(query).split(/\s+/).filter((t) => t.length > 2 && !STOP.has(t));
    const hits = [];
    for (const v of getLib(lib).videos) {
      if (opts.only && v.id !== opts.only) continue;
      // Con "Locales" apagado en la barra, Geni tampoco usa los videos de las carpetas del PC.
      if (opts.noLocal && (v.localPath || /^file:/i.test(v.url || ''))) continue;
      let e = loadIndex(v.id);
      if (!q && !e) {
        const chunks = chunksOf(v);
        e = { chunks, normText: chunks.map((c) => norm(c.text)) };
      }
      if (!e) continue;
      // Si las palabras de la pregunta están en el título, todo el video sube (pesa más que el significado suelto).
      const titleN = norm((v.title || '') + ' ' + (v.titleOriginal || '') + ' ' + (v.tags || []).join(' '));
      const titleBoost = tokens.length ? (tokens.filter((t) => titleN.includes(t)).length / tokens.length) * 0.3 : 0;
      for (let i = 0; i < e.chunks.length; i++) {
        let score = titleBoost;
        const found = tokens.filter((t) => e.normText[i].includes(t)).length;
        if (q) {
          const off = i * e.dim;
          for (let k = 0; k < e.dim; k++) score += q[k] * e.vecs[off + k];
          score += found * 0.05;
        } else if (tokens.length) score += (found / tokens.length) * 0.6;
        hits.push({ v, c: e.chunks[i], score });
      }
    }
    hits.sort((a, b) => b.score - a.score);
    return hits;
  }

  // Fuentes numeradas para el modelo: los mejores fragmentos agrupados por video.
  function buildSources(lib, hits, maxVideos = 8, perVideo = 2) {
    const db = getLib(lib);
    const byVideo = new Map();
    const titles = new Map(); // título -> id (si hay videos duplicados, cuenta solo uno)
    for (const h of hits) {
      if (h.score < 0.25) break;
      const tn = norm(h.v.title || h.v.url);
      if (titles.has(tn) && titles.get(tn) !== h.v.id) continue;
      titles.set(tn, h.v.id);
      const list = byVideo.get(h.v.id) || [];
      if (list.length >= perVideo) continue;
      list.push(h);
      byVideo.set(h.v.id, list);
      if (byVideo.size >= maxVideos && [...byVideo.values()].every((l) => l.length >= perVideo)) break;
    }
    const sources = [];
    for (const [id, list] of [...byVideo.entries()].slice(0, maxVideos)) {
      const v = list[0].v;
      const c = db.courses.find((x) => x.id === v.courseId);
      const a = c && db.areas.find((x) => x.id === c.areaId);
      for (const h of list) {
        sources.push({
          n: sources.length + 1,
          id,
          title: v.title || v.url,
          where: a ? `${a.name} › ${c.name}` : 'Sin organizar',
          t: h.c.t != null ? Math.floor(h.c.t) : null,
          kind: h.c.k,
          text: h.c.text.slice(0, 600),
          thumb: v.thumbnail || '',
        });
      }
    }
    return sources;
  }

  const sourcesText = (sources) =>
    sources.map((s) => `[${s.n}] «${s.title}» · ${s.where}${s.t != null ? ` · minuto ${fmtTime(s.t)}` : ''} (${{ trans: 'lo que dice el video', notes: 'resumen', steps: 'paso a paso', prompt: 'prompt', info: 'datos del video' }[s.kind] || s.kind})\n${s.text}`).join('\n\n');

  const SYSTEM = `Eres Geni, la asistente de estudio de Genial Learn: una biblioteca personal de cursos y tutoriales en video (motion graphics, video con IA, web, edición).
Personalidad: cercana y breve. Tuteas, vas al grano y respondes en español.
Reglas:
- Basa tu respuesta en las FUENTES de la biblioteca. Cita cada dato con su número entre corchetes, por ejemplo [2]. No inventes videos, minutos ni enlaces.
- Si las fuentes no cubren la pregunta, dilo con honestidad, da una idea general breve aclarando que no está en la biblioteca y sugiere qué buscar o qué video agregar.
- Cierra con una línea "**Para ver:**" y de 1 a 3 recomendaciones citadas, diciendo en una frase por qué.
- Sé breve: unas 120 palabras, salvo que pidan detalle. Usa listas cuando ayuden.`;

  // ---------- Conversaciones guardadas ----------

  const chatFile = (lib) => path.join(CHAT_DIR, `${lib}.json`);
  const loadConvs = (lib) => readData(chatFile(lib), { valid: (d) => Array.isArray(d.convs) }) || { convs: [] };
  const saveConvs = (lib, d) => {
    d.convs = d.convs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 60);
    writeJSONAtomic(chatFile(lib), d);
  };

  // Los modelos locales tienen poco contexto y comparten la GPU con Whisper.
  async function localInfo() {
    const r = await ai.resolve(config());
    const local = ai.PROVIDERS[r.provider].local;
    if (local) pauseWhisper(10 * 60 * 1000);
    return { ...r, local };
  }

  // Video abierto: su resumen, pasos y lo más relevante de lo que dice.
  async function focusText(lib, id, question, local) {
    const v = getLib(lib).videos.find((x) => x.id === id);
    if (!v) return '';
    const parts = [`VIDEO ABIERTO: «${v.title}»`];
    if (v.notes) parts.push('Resumen: ' + v.notes.slice(0, local ? 800 : 3000));
    const steps = flatSteps(v.steps).map(([n, s]) => n + '. ' + s.text).join('\n');
    if (steps) parts.push('Paso a paso:\n' + steps.slice(0, local ? 800 : 3000));
    const hits = (await searchChunks(lib, question, { only: id })).filter((h) => h.c.k === 'trans').slice(0, local ? 3 : 10);
    hits.sort((a, b) => a.c.t - b.c.t);
    if (hits.length) parts.push('Partes de lo que dice:\n' + hits.map((h) => `(${fmtTime(h.c.t)}) ${h.c.text}`).join('\n'));
    return parts.join('\n\n');
  }

  async function handleChat(req, res, lib) {
    const { message, convId, itemId, noLocal } = await readJSONBody(req, 200000);
    const text = String(message || '').trim();
    if (!text) return send(res, 400, { error: 'Escribe una pregunta.' });
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
    const out = (o) => res.write(JSON.stringify(o) + '\n');
    try {
      const data = loadConvs(lib);
      let conv = data.convs.find((c) => c.id === convId);
      if (!conv) {
        conv = { id: uid(), title: text.slice(0, 60), createdAt: new Date().toISOString(), updatedAt: '', messages: [] };
        data.convs.push(conv);
      }
      const info = await localInfo();
      out({ type: 'start', convId: conv.id, provider: info.provider, model: info.model });
      // Para preguntas de seguimiento, la búsqueda usa también la pregunta anterior.
      const prevUser = [...conv.messages].reverse().find((m) => m.role === 'user');
      const query = prevUser && text.length < 60 ? prevUser.content + ' ' + text : text;
      const hits = await searchChunks(lib, query, { noLocal });
      const sources = buildSources(lib, hits, info.local ? 4 : 8, info.local ? 1 : 2);
      out({ type: 'sources', sources });
      const focus = itemId ? await focusText(lib, itemId, text, info.local) : '';
      const history = conv.messages.slice(info.local ? -2 : -8).map((m) => ({ role: m.role, content: m.content }));
      const userMsg = `FUENTES DE LA BIBLIOTECA:\n${sourcesText(sources) || '(no encontré nada relacionado)'}${focus ? '\n\n' + focus : ''}\n\nPREGUNTA: ${text}`;
      const r = await ai.chat(config(), { system: SYSTEM, messages: [...history, { role: 'user', content: userMsg }], maxTokens: 4000 }, (d) => out({ type: 'delta', text: d }));
      const now = new Date().toISOString();
      // Se relee: mientras la IA respondía pudo cambiar otra conversación (celular, otra pestaña).
      const fresh = loadConvs(lib);
      const mine = fresh.convs.find((c) => c.id === conv.id) || (fresh.convs.push(conv), conv);
      mine.messages.push({ role: 'user', content: text, at: now }, { role: 'assistant', content: r.text, sources, at: now, model: r.model });
      mine.updatedAt = now;
      saveConvs(lib, fresh);
      out({ type: 'done', convId: conv.id });
    } catch (e) {
      out({ type: 'error', error: e.message });
    }
    res.end();
  }

  // ---------- Tareas sobre un video ----------

  function transcriptFor(v, maxChars) {
    const tr = readJSON(transFile(v.id), null);
    if (!tr || tr.status !== 'ok') return { text: '', cut: false };
    let text = tr.segments.map((s, i) => `[${fmtTime(s.s)}] ${tr.es && tr.es[i] ? tr.es[i] : s.t}`).join('\n');
    const cut = text.length > maxChars;
    if (cut) text = text.slice(0, maxChars);
    return { text, cut };
  }

  // Esquemas para que los modelos locales devuelvan exactamente estas claves.
  const S = (t) => ({ type: t });
  const obj = (props, req = Object.keys(props)) => ({ type: 'object', properties: props, required: req });
  const arr = (items) => ({ type: 'array', items });
  const nullStr = { type: ['string', 'null'] };
  const SCHEMAS = {
    summary: obj({ resumen: S('string'), pasos: arr(obj({ texto: S('string'), minuto: nullStr, subpasos: arr(obj({ texto: S('string'), minuto: nullStr })) }, ['texto', 'minuto'])) }),
    tags: obj({ temas: arr(S('string')) }),
    extract: obj({
      prompts: arr(obj({ titulo: S('string'), texto: S('string') })),
      recursos: arr(obj({ titulo: S('string'), url: S('string') })),
      herramientas: arr(obj({ nombre: S('string'), para: S('string') })),
    }),
    organize: obj({ sugerencias: arr(obj({ id: S('string'), areaId: S('string'), courseId: nullStr, nuevoCurso: nullStr, motivo: S('string') })) }),
  };

  const TASKS = {
    summary: (v, tr) => ({
      system: 'Eres Geni. Lees transcripciones de tutoriales y escribes apuntes claros en español para repasar sin volver a ver el video. Respondes solo con JSON válido.',
      prompt: `Video: «${v.title}»${v.channel ? ' de ' + v.channel : ''}.
Descripción: ${String(v.description || '').slice(0, 800)}

TRANSCRIPCIÓN (con minutos)${tr.cut ? ' [recortada]' : ''}:
${tr.text}

Devuelve este JSON:
{"resumen": "de qué trata y qué se logra, en 3 a 6 líneas, en Markdown (puedes usar - listas y **negritas**)",
 "pasos": [{"texto": "acción concreta e imperativa", "minuto": "mm:ss o null", "subpasos": [{"texto": "...", "minuto": "mm:ss o null"}]}]}
Reglas: entre 4 y 12 pasos principales, en orden; subpasos solo si aportan detalle útil (máx. 5 por paso); usa los minutos reales de la transcripción; incluye herramientas, ajustes y valores importantes que se mencionen.`,
    }),
    tags: (v, tr, tags) => ({
      system: 'Eres Geni. Clasificas tutoriales por temas cortos. Respondes solo con JSON válido.',
      prompt: `Video: «${v.title}». Descripción: ${String(v.description || '').slice(0, 600)}
Temas que ya existen en la biblioteca (prefiere reutilizarlos si encajan): ${tags.join(', ') || '(ninguno)'}
Inicio de lo que dice: ${tr.text.slice(0, 3000)}

Devuelve {"temas": ["tema1", "tema2"]} con 3 a 6 temas en minúsculas y en español (los nombres de apps se dejan como son), sin #, de 1 a 3 palabras: herramientas (claude, after effects), técnicas (lip sync, motion tracking) o el tipo de contenido.`,
    }),
    extract: (v, tr) => ({
      system: 'Eres Geni. Extraes de tutoriales los prompts, herramientas y enlaces que se mencionan. Respondes solo con JSON válido.',
      prompt: `Video: «${v.title}».
Descripción completa: ${String(v.description || '').slice(0, 4000)}

TRANSCRIPCIÓN${tr.cut ? ' [recortada]' : ''}:
${tr.text}

Devuelve:
{"prompts": [{"titulo": "para qué sirve", "texto": "el prompt tal como se usa o se dicta en el video"}],
 "recursos": [{"titulo": "nombre", "url": "https://... solo si aparece la dirección"}],
 "herramientas": [{"nombre": "app o servicio mencionado", "para": "para qué se usa en el video"}]}
No inventes URLs: solo las que aparezcan en la descripción o se digan. Si no hay nada de algún tipo, deja la lista vacía.`,
    }),
  };

  async function handleTask(req, res, lib) {
    const { id, task } = await readJSONBody(req, 20000);
    const v = getLib(lib).videos.find((x) => x.id === id);
    if (!v || !TASKS[task]) return send(res, 400, { error: 'Tarea no válida' });
    try {
      const info = await localInfo();
      const tr = transcriptFor(v, info.local ? 9000 : 120000);
      if (!tr.text && task !== 'tags') return send(res, 400, { error: 'Este video todavía no tiene transcripción. Espera a que termine de transcribirse.' });
      const allTags = [...new Set(getLib(lib).videos.flatMap((x) => x.tags || []))].slice(0, 80);
      const t = TASKS[task](v, tr, allTags);
      const r = await ai.chat(config(), { system: t.system, messages: [{ role: 'user', content: t.prompt }], json: true, schema: SCHEMAS[task], maxTokens: 8000 });
      let result;
      try {
        result = ai.parseJSON(r.text);
      } catch (e) {
        fs.writeFileSync(path.join(DATA_DIR, 'geni', 'last-bad.txt'), r.text);
        throw e;
      }
      send(res, 200, { result, provider: r.provider, model: r.model, cut: tr.cut });
    } catch (e) {
      send(res, 502, { error: e.message });
    }
  }

  // ---------- Ayuda para organizar ----------

  async function handleOrganize(req, res, lib) {
    const { ids } = await readJSONBody(req, 50000);
    const db = getLib(lib);
    const items = db.videos.filter((v) => (ids || []).includes(v.id)).slice(0, 25);
    if (!items.length) return send(res, 400, { error: 'No hay elementos para organizar.' });
    const structure = db.areas
      .map((a) => `Área ${a.id} «${a.name}»${a.description ? ' (' + a.description + ')' : ''}: ` + (db.courses.filter((c) => c.areaId === a.id).map((c) => `curso ${c.id} «${c.name}»`).join('; ') || 'sin cursos'))
      .join('\n');
    const list = items
      .map((v) => {
        const tr = readJSON(transFile(v.id), null);
        const start = tr && tr.status === 'ok' ? tr.segments.slice(0, 12).map((s, i) => (tr.es && tr.es[i]) || s.t).join(' ').slice(0, 350) : '';
        return `- id ${v.id}: «${v.title || v.url}»${v.channel ? ' (' + v.channel + ')' : ''}. ${String(v.description || '').slice(0, 200)} ${start}`;
      })
      .join('\n');
    try {
      await localInfo();
      const r = await ai.chat(config(), {
        system: 'Eres Geni. Ordenas una biblioteca de tutoriales en áreas y cursos. Respondes solo con JSON válido.',
        messages: [
          {
            role: 'user',
            content: `ESTRUCTURA ACTUAL:\n${structure}\n\nELEMENTOS SIN ORGANIZAR:\n${list}\n\nPara cada elemento propone dónde va. Devuelve {"sugerencias": [{"id": "...", "areaId": "id de un área existente", "courseId": "id de un curso existente o null", "nuevoCurso": "nombre si conviene crear un curso nuevo, si no null", "motivo": "frase corta"}]}. Prefiere cursos existentes; propone un curso nuevo solo si varios elementos comparten un tema que no tiene curso.`,
          },
        ],
        json: true,
        schema: SCHEMAS.organize,
        maxTokens: 6000,
      });
      send(res, 200, { result: ai.parseJSON(r.text), provider: r.provider, model: r.model });
    } catch (e) {
      send(res, 502, { error: e.message });
    }
  }
  // ---------- Rutas /api/geni/* ----------

  async function handle(req, res, url, route, lib, local) {
    if (route === 'GET /api/geni/status') {
      const c = ai.cfgOf(config());
      const keys = Object.fromEntries(Object.keys(ai.PROVIDERS).map((k) => [k, Boolean(c.keys[k])]));
      return send(res, 200, { provider: c.provider, models: c.models, urls: c.urls, keys, providers: ai.PROVIDERS, index: indexState });
    }
    if (route === 'GET /api/geni/convs') return send(res, 200, { convs: loadConvs(lib).convs.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, n: c.messages.length })) });
    if (route === 'GET /api/geni/conv') return send(res, 200, loadConvs(lib).convs.find((c) => c.id === url.searchParams.get('id')) || { messages: [] });
    if (route === 'POST /api/geni/chat') return handleChat(req, res, lib);
    if (route === 'POST /api/geni/task') return handleTask(req, res, lib);
    if (route === 'POST /api/geni/organize') return handleOrganize(req, res, lib);
    if (route === 'POST /api/geni/shorten') {
      // Acorta un prompt de imagen al límite del modelo sin perder detalles visuales.
      const { text, max = 4000 } = await readJSONBody(req, 200000);
      const limit = Math.max(500, Math.min(Number(max) || 4000, 20000));
      const target = Math.floor(limit * 0.9);
      try {
        await localInfo();
        let out = String(text || '');
        for (let i = 0; i < 2 && out.length > limit; i++) {
          const r = await ai.chat(config(), {
            system: 'You condense image-generation prompts. Keep the same language as the input. Keep every concrete visual detail: subject, composition, camera, lighting, colors, materials, style, text to render, and references to the attached reference images. Remove repetition, filler and meta-instructions that do not change the image. Output only the final prompt, no comments, no markdown.',
            messages: [{ role: 'user', content: `Rewrite this prompt in at most ${target} characters:\n\n${out}` }],
            maxTokens: 4000,
          });
          out = r.text.trim().replace(/^```\w*\n?|```$/g, '').trim();
        }
        if (out.length > limit) return send(res, 422, { error: `Geni lo dejó en ${out.length} caracteres; sigue pasando el límite de ${limit}. Recórtalo un poco a mano.`, text: out });
        return send(res, 200, { text: out });
      } catch (e) {
        return send(res, 502, { error: e.message });
      }
    }
    if (route === 'POST /api/geni/conv-drop') {
      const { id } = await readJSONBody(req, 5000);
      const d = loadConvs(lib);
      d.convs = d.convs.filter((c) => c.id !== id);
      saveConvs(lib, d);
      return send(res, 200, { ok: true });
    }
    if (route === 'POST /api/geni/reindex') {
      indexAll();
      return send(res, 200, { ok: true });
    }
    // Configuración y claves: solo desde este PC.
    if (!local) return false;
    if (route === 'GET /api/geni/models') {
      try {
        return send(res, 200, { models: await ai.listModels(config(), url.searchParams.get('provider')) });
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }
    if (route === 'POST /api/geni/config') {
      const b = await readJSONBody(req, 20000);
      const cur = config().ai || {};
      const next = { provider: cur.provider || 'gemini', keys: { ...(cur.keys || {}) }, models: { ...(cur.models || {}) }, urls: { ...(cur.urls || {}) } };
      if (b.provider && ai.PROVIDERS[b.provider]) next.provider = b.provider;
      for (const [k, v] of Object.entries(b.keys || {})) if (ai.PROVIDERS[k]) next.keys[k] = v ? String(v).trim() : undefined;
      for (const [k, v] of Object.entries(b.models || {})) if (ai.PROVIDERS[k]) next.models[k] = v || undefined;
      for (const [k, v] of Object.entries(b.urls || {})) if (ai.PROVIDERS[k]) next.urls[k] = v || undefined;
      saveConfig({ ...config(), ai: next });
      return send(res, 200, { ok: true });
    }
    if (route === 'POST /api/geni/test') {
      try {
        const info = await localInfo();
        const r = await ai.chat(config(), { system: 'Eres Geni, una asistente de estudio. Responde en español con una sola frase corta.', messages: [{ role: 'user', content: 'Saluda y di que estás lista.' }], maxTokens: 200 });
        return send(res, 200, { ok: true, text: r.text, provider: r.provider, model: r.model, local: info.local });
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }
    return false;
  }

  return { handle, indexAll, indexState, searchChunks, chunksOf };
};
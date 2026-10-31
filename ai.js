// Genial Learn: conexión con proveedores de IA (Gemini, Claude, OpenAI, LM Studio, Ollama).
'use strict';

const { execFile } = require('child_process');
const { Anthropic } = require('@anthropic-ai/sdk');

const PROVIDERS = {
  gemini: { label: 'Gemini (Google)', needsKey: true },
  anthropic: { label: 'Claude (Anthropic)', needsKey: true },
  openai: { label: 'OpenAI (ChatGPT)', needsKey: true },
  lmstudio: { label: 'LM Studio (local)', local: true, base: 'http://localhost:1234/v1' },
  ollama: { label: 'Ollama (local)', local: true, base: 'http://localhost:11434/v1' },
};

// Modelos de Claude que aceptan el respaldo automático ante rechazos ("fallbacks").
const CLAUDE_FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-fable-5-1', 'claude-sonnet-5-5']);

const cfgOf = (config) => {
  const ai = config.ai || {};
  return { provider: ai.provider || 'gemini', keys: ai.keys || {}, models: ai.models || {}, urls: ai.urls || {} };
};
const baseOf = (c, p) => (c.urls[p] || PROVIDERS[p].base || '').replace(/\/+$/, '');

// ---------- Disponibilidad ----------

let lmsTried = 0;
function startLmStudio() {
  // LM Studio trae su CLI "lms"; si el servidor local está apagado, lo encendemos (como mucho una vez por minuto).
  if (Date.now() - lmsTried < 60000) return Promise.resolve();
  lmsTried = Date.now();
  return new Promise((resolve) => execFile('lms', ['server', 'start'], { timeout: 25000, windowsHide: true }, () => resolve()));
}

async function reachable(url) {
  try {
    const r = await fetch(url + '/models', { signal: AbortSignal.timeout(2000) });
    return r.ok;
  } catch {
    return false;
  }
}

async function available(c, p) {
  if (PROVIDERS[p].needsKey) return Boolean(c.keys[p]);
  if (await reachable(baseOf(c, p))) return true;
  if (p === 'lmstudio') {
    await startLmStudio();
    return reachable(baseOf(c, p));
  }
  return false;
}

// Proveedor efectivo: el elegido si está listo; si no, el primero local que responda.
async function resolve(config) {
  const c = cfgOf(config);
  const order = [...new Set([c.provider, 'lmstudio', 'ollama'])];
  for (const p of order) if (await available(c, p)) return { c, provider: p, model: await pickModel(c, p) };
  throw new Error(
    PROVIDERS[c.provider].needsKey
      ? `Falta la API key de ${PROVIDERS[c.provider].label} y no hay un modelo local encendido. Agrégala en Ajustes > Geni, o abre LM Studio.`
      : `No pude conectar con ${PROVIDERS[c.provider].label}. Revisa que esté abierto.`
  );
}

// LM Studio carga los modelos con poco contexto (4096). Si el pedido no cabe, se recarga con más.
const runLms = (args, timeout = 30000) =>
  new Promise((resolve) => execFile('lms', args, { timeout, windowsHide: true, maxBuffer: 5 * 1024 * 1024 }, (err, stdout) => resolve(err ? '' : String(stdout))));

// LM Studio nombra las copias repetidas "modelo:2", "modelo:3"... Se trabaja siempre con una sola.
const lmKey = (id) => String(id || '').replace(/:\d+$/, '');
let lmLock = Promise.resolve();
function ensureLmContext(model, need) {
  // Una carga a la vez: dos pedidos juntos creaban copias del mismo modelo.
  const run = lmLock.then(() => loadLm(model, need));
  lmLock = run.catch(() => {});
  return run;
}
async function loadLm(model, need) {
  const key = lmKey(model);
  const ctx = need <= 8192 ? 8192 : need <= 12288 ? 12288 : 16384;
  let loaded = [];
  try {
    loaded = JSON.parse((await runLms(['ps', '--json'])) || '[]');
  } catch {}
  const mine = loaded.filter((x) => lmKey(x.identifier) === key || lmKey(x.modelKey) === key);
  if (mine.length === 1 && mine[0].identifier === key && mine[0].contextLength >= ctx) return;
  for (const x of mine) await runLms(['unload', x.identifier]);
  await runLms(['load', key, '-c', String(ctx), '--identifier', key, '--ttl', '600', '-y'], 240000);
}

// ---------- Modelos ----------

const modelCache = new Map(); // provider -> { at, list }

async function listModels(config, p) {
  const c = cfgOf(config);
  const hit = modelCache.get(p);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.list;
  let list = [];
  if (p === 'gemini') {
    if (!c.keys.gemini) return [];
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(c.keys.gemini)}`, { signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || 'Gemini rechazó la clave');
    list = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
  } else if (p === 'anthropic') {
    if (!c.keys.anthropic) return [];
    const client = new Anthropic({ apiKey: c.keys.anthropic });
    for await (const m of client.models.list()) list.push(m.id);
  } else if (p === 'openai') {
    if (!c.keys.openai) return [];
    const r = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${c.keys.openai}` }, signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || 'OpenAI rechazó la clave');
    list = (j.data || []).map((m) => m.id).filter((id) => /^(gpt|o[0-9]|chatgpt)/.test(id) && !/audio|realtime|transcribe|tts|image|search|embedding/.test(id));
  } else {
    const r = await fetch(baseOf(c, p) + '/models', { signal: AbortSignal.timeout(5000) });
    const j = await r.json();
    list = (j.data || []).map((m) => m.id).filter((id) => !/embed/i.test(id));
  }
  list.sort().reverse();
  modelCache.set(p, { at: Date.now(), list });
  return list;
}

async function pickModel(c, p) {
  if (c.models[p]) return c.models[p];
  if (p === 'anthropic') return 'claude-opus-5-5';
  const list = await listModels({ ai: { ...c, provider: p } }, p).catch(() => []);
  if (p === 'gemini' && list.includes('gemini-flash-latest')) return 'gemini-flash-latest';
  if (p === 'gemini') return list.find((m) => /flash/.test(m) && !/lite|image|tts|live|audio|exp|preview/.test(m)) || list.find((m) => /flash/.test(m)) || list[0] || 'gemini-flash-latest';
  if (p === 'openai') return list.find((m) => /^gpt-[0-9]/.test(m) && !/mini|nano/.test(m)) || list[0] || 'gpt-4o';
  const clean = p === 'lmstudio' ? [...new Set(list.map(lmKey))].filter((m) => !/embed/i.test(m)) : list;
  return clean.find((m) => /gemma/i.test(m)) || clean[0] || '';
}
// ---------- Streaming SSE genérico ----------

async function* sseLines(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
  if (buf.trim().startsWith('data:')) yield buf.trim().slice(5).trim();
}

async function httpError(res, who) {
  let msg = '';
  try {
    const j = await res.json();
    msg = j.error?.message || j.message || JSON.stringify(j).slice(0, 200);
  } catch {}
  if (res.status === 401 || res.status === 403) return new Error(`${who} rechazó la API key (${msg || res.status}).`);
  if (res.status === 429 && /limit: 0\b/.test(msg)) return new Error(`${who}: este modelo no está incluido en el plan gratis. En Ajustes → Geni elige "Automático" o "gemini-flash-latest".`);
  if (res.status === 429) {
    // "Please retry in 4h17m45.1s" -> "4 h 17 min"
    const m = msg.match(/retry in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
    const wait = m && (m[1] || m[2] || m[3]) ? [m[1] && m[1] + ' h', m[2] && m[2] + ' min', !m[1] && !m[2] && m[3] && Math.ceil(Number(m[3])) + ' s'].filter(Boolean).join(' ') : '';
    const daily = /per ?day|PerDay|daily/i.test(msg) || (m && m[1]);
    return new Error(`${who} llegó al límite ${daily ? 'diario ' : ''}de tu plan gratis.${wait ? ' Podrás volver a usarlo en ' + wait + '.' : ' Espera un momento.'} Para no depender de ese límite, activa la facturación en Google AI Studio, o elige otro modelo mientras tanto.`);
  }
  return new Error(`${who} respondió ${res.status}: ${msg}`);
}

// ---------- Chat ----------
// opts: { system, messages:[{role:'user'|'assistant', content}], json, maxTokens }
// onDelta(texto) se llama con cada trozo. Devuelve { text, provider, model }.

// Si la IA en la nube está saturada (503/529), se reintenta con el mismo modelo elegido;
// no se cambia de proveedor por su cuenta.
let beforeLocal = () => {};
const onLocal = (fn) => (beforeLocal = fn);
async function chat(config, opts, onDelta = () => {}) {
  const waits = [2000, 5000, 10000];
  for (let i = 0; ; i++) {
    let started = false;
    try {
      return await chatOnce(config, opts, (d) => {
        started = true;
        onDelta(d);
      });
    } catch (e) {
      const busy = /\b(503|529)\b|high demand|overloaded/i.test(e.message);
      if (!busy || started || i >= waits.length) {
        if (busy) throw new Error(`${PROVIDERS[cfgOf(config).provider].label} está saturado en este momento (lo intenté ${i + 1} veces). Prueba de nuevo en un minuto.`);
        throw e;
      }
      await new Promise((r) => setTimeout(r, waits[i]));
    }
  }
}

async function chatOnce(config, opts, onDelta = () => {}) {
  const { c, provider, model } = await resolve(config);
  let text = '';
  const push = (t) => {
    if (!t) return;
    text += t;
    onDelta(t);
  };

  if (provider === 'anthropic') {
    const client = new Anthropic({ apiKey: c.keys.anthropic });
    const params = {
      model,
      max_tokens: opts.maxTokens || 16000,
      system: opts.system,
      messages: opts.messages,
      output_config: { effort: opts.json ? 'medium' : 'low' },
    };
    const withFallback = CLAUDE_FALLBACK_MODELS.has(model);
    if (withFallback) Object.assign(params, { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
    const stream = withFallback ? client.beta.messages.stream(params) : client.messages.stream(params);
    for await (const ev of stream) {
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') push(ev.delta.text);
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') throw new Error('Claude prefirió no responder esta consulta.');
  } else if (provider === 'gemini') {
    const body = {
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: opts.messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: opts.json ? { responseMimeType: 'application/json' } : {},
    };
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(c.keys.gemini)}`;
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(180000) });
    if (!res.ok) throw await httpError(res, 'Gemini');
    for await (const data of sseLines(res)) {
      let j;
      try {
        j = JSON.parse(data);
      } catch {
        continue;
      }
      for (const part of j.candidates?.[0]?.content?.parts || []) if (!part.thought) push(part.text);
    }
  } else {
    // OpenAI y los locales (LM Studio, Ollama) comparten el formato chat/completions.
    if (provider === 'lmstudio') {
      // Unos 3 caracteres por token, más espacio para la respuesta.
      const chars = opts.system.length + opts.messages.reduce((n, m) => n + m.content.length, 0);
      await ensureLmContext(model, Math.ceil(chars / 3) + (opts.json ? 2500 : 1200));
    }
    const url = provider === 'openai' ? 'https://api.openai.com/v1/chat/completions' : baseOf(c, provider) + '/chat/completions';
    const headers = { 'content-type': 'application/json' };
    if (provider === 'openai') headers.Authorization = `Bearer ${c.keys.openai}`;
    const body = { model, stream: true, messages: [{ role: 'system', content: opts.system }, ...opts.messages] };
    if (opts.json && provider !== 'lmstudio') body.response_format = { type: 'json_object' };
    // LM Studio fuerza JSON válido con una gramática (los modelos pequeños suelen romper las comillas).
    if (opts.json && provider === 'lmstudio') body.response_format = { type: 'json_schema', json_schema: { name: 'resultado', strict: true, schema: opts.schema || { type: 'object' } } };
    // LM Studio descarga el modelo de la GPU tras 10 min sin uso (así Whisper vuelve a tenerla).
    if (provider === 'lmstudio') body.ttl = 600;
    if (provider === 'ollama') body.keep_alive = '10m';
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(300000) });
    if (!res.ok) throw await httpError(res, PROVIDERS[provider].label);
    for await (const data of sseLines(res)) {
      if (data === '[DONE]') break;
      let j;
      try {
        j = JSON.parse(data);
      } catch {
        continue;
      }
      if (j.error) throw new Error(`${PROVIDERS[provider].label}: ${j.error.message || j.error}`);
      push(j.choices?.[0]?.delta?.content);
    }
  }
  if (!text.trim()) throw new Error(PROVIDERS[provider].local ? 'El modelo local no devolvió respuesta. Puede que el texto sea demasiado largo para él; con Gemini o Claude funciona mejor.' : 'La IA no devolvió respuesta. Intenta de nuevo.');
  return { text, provider, model };
}

// Saca el objeto JSON de una respuesta (los modelos a veces lo envuelven en texto o bloques de código).
function parseJSON(text) {
  const s = String(text || '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('La IA no devolvió un resultado válido. Intenta de nuevo.');
  let raw = s.slice(a, b + 1);
  let out;
  try {
    out = JSON.parse(raw);
  } catch {
    // Modelos pequeños: comas sobrantes antes de } o ].
    raw = raw.replace(/,(\s*[}\]])/g, (m, c) => c);
    try {
      out = JSON.parse(raw);
    } catch {
      throw new Error('La IA no devolvió un resultado válido. Intenta de nuevo.');
    }
  }
  return tidy(out);
}

// Limpia claves con espacios y restos de markdown (**) en los textos.
function tidy(v) {
  if (Array.isArray(v)) return v.map(tidy);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k.trim()] = tidy(x);
    return o;
  }
  if (typeof v === 'string') return v.replace(/\*\*/g, '').trim();
  return v;
}

module.exports = { PROVIDERS, cfgOf, resolve, listModels, chat, parseJSON, available, onLocal };
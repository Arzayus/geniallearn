// Genial Learn — servidor local sin dependencias.
// Uso: node server.js [--open]
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { pipeline } = require('stream');
const { readJSON, writeJSONAtomic, readData, backup } = require('./storage');
const { decodeEntities, metaTag, chunkText } = require('./texto');

const PORT = Number(process.env.PORT) || 4747;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.GL_DATA_DIR || path.join(ROOT, 'data'); // las pruebas usan una carpeta temporal
const DATA_FILE = path.join(DATA_DIR, 'data.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const LIBS_FILE = path.join(DATA_DIR, 'libraries.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const IMAGES_DIR = path.join(DATA_DIR, 'images');
const THUMBS_DIR = path.join(DATA_DIR, 'thumbs');
const MAX_BACKUPS = 10;

for (const d of [DATA_DIR, BACKUP_DIR, IMAGES_DIR, THUMBS_DIR]) fs.mkdirSync(d, { recursive: true });

// ---------- Datos ----------

function uid() {
  return crypto.randomBytes(6).toString('hex');
}

function defaultData() {
  const now = new Date().toISOString();
  const areas = [
    { id: uid(), name: 'Motion', description: 'Motion graphics y animación', color: '#8b7cf6', icon: 'motion' },
    { id: uid(), name: 'Video IA', description: 'Flow, Higgsfield', color: '#f0a63a', icon: 'sparkle' },
    { id: uid(), name: 'Web', description: 'Diseño y desarrollo web', color: '#4f9cf9', icon: 'web' },
    { id: uid(), name: 'Edición de video', description: 'Montaje, color y sonido', color: '#f26d5b', icon: 'film' },
  ];
  const course = (areaId, name, order) => ({ id: uid(), areaId, name, description: '', order, pinned: false, sections: [], createdAt: now });
  const courses = [course(areas[1].id, 'Flow', 0), course(areas[1].id, 'Higgsfield', 1)];
  return { version: 1, rev: 0, areas, courses, videos: [] };
}

// ---------- Bibliotecas (cada una con su propio archivo, temas y búsquedas) ----------

let LIBS = readData(LIBS_FILE, { valid: Array.isArray, backupDir: BACKUP_DIR, prefix: 'libraries' });
if (!Array.isArray(LIBS) || !LIBS.length) {
  LIBS = [{ id: 'main', name: 'Estudio creativo', color: '#8b7cf6', icon: 'sparkle' }];
  writeJSONAtomic(LIBS_FILE, LIBS);
}

const libFile = (id) => (id === 'main' ? DATA_FILE : path.join(DATA_DIR, `lib-${id}.json`));
const validLib = (id) => typeof id === 'string' && LIBS.some((l) => l.id === id);
const libPrefix = (id) => (id === 'main' ? 'data' : `lib-${id}`);
const cache = new Map();

function getLib(id) {
  if (!cache.has(id)) {
    let d = readData(libFile(id), { backupDir: BACKUP_DIR, prefix: libPrefix(id), valid: (x) => Array.isArray(x.areas) && Array.isArray(x.courses) && Array.isArray(x.videos) });
    if (!d) {
      d = id === 'main' ? defaultData() : { version: 1, rev: 0, areas: [], courses: [], videos: [] };
      writeJSONAtomic(libFile(id), d);
    }
    cache.set(id, d);
  }
  return cache.get(id);
}
getLib('main');

let CONFIG = readData(CONFIG_FILE) || {};

// Antes de guardar un cambio que quita mucho (borrar un área o un curso, reemplazar todo), se copia lo que había.
function backupBeforeLoss(lib, cur, next) {
  const lost = (k) => {
    const have = new Set(next[k].map((x) => x.id));
    return cur[k].filter((x) => !have.has(x.id)).length;
  };
  if (lost('areas') || lost('courses') || lost('videos') >= 5) backup(libFile(lib), BACKUP_DIR, libPrefix(lib), MAX_BACKUPS);
}

function backupOnStart() {
  const safe = (file, prefix) => {
    try {
      backup(file, BACKUP_DIR, prefix, MAX_BACKUPS);
    } catch (e) {
      console.error('No se pudo guardar una copia de respaldo: ' + e.message);
    }
  };
  for (const l of LIBS) {
    getLib(l.id); // si estaba dañada, se repara antes de copiarla
    safe(libFile(l.id), libPrefix(l.id));
    safe(path.join(DATA_DIR, 'saved', `${l.id}.json`), `saved-${l.id}`);
  }
  safe(LIBS_FILE, 'libraries');
}

// ---------- Red / seguridad ----------

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
  }
  return out;
}

function isLocal(req) {
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

// Evita DNS rebinding: solo aceptamos nombres de host conocidos.
function hostAllowed(req) {
  const host = (req.headers.host || '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  const allowed = new Set(['localhost', '127.0.0.1', '::1', os.hostname().toLowerCase(), ...lanAddresses()]);
  return allowed.has(host) || host.endsWith('.local');
}

const failedPins = new Map(); // ip -> { count, until }

function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 32).toString('hex');
}

function checkPin(pin) {
  if (!CONFIG.pinHash || !pin) return false;
  const h = Buffer.from(hashPin(pin, CONFIG.pinSalt), 'hex');
  const stored = Buffer.from(CONFIG.pinHash, 'hex');
  return h.length === stored.length && crypto.timingSafeEqual(h, stored);
}

function pinLocked(ip) {
  const f = failedPins.get(ip);
  return Boolean(f && f.until > Date.now());
}

function registerPinResult(ip, ok) {
  if (ok) return failedPins.delete(ip);
  const f = failedPins.get(ip) || { count: 0, until: 0 };
  f.count += 1;
  if (f.count >= 5) {
    f.until = Date.now() + 5 * 60 * 1000;
    f.count = 0;
  }
  failedPins.set(ip, f);
}

function canEdit(req) {
  if (isLocal(req)) return true;
  const ip = req.socket.remoteAddress;
  const pin = req.headers['x-pin'];
  if (!pin || pinLocked(ip)) return false;
  const ok = checkPin(pin);
  registerPinResult(ip, ok);
  return ok;
}

// ---------- Utilidades HTTP ----------

function send(res, status, body) {
  const isObj = body !== null && typeof body === 'object';
  res.writeHead(status, {
    'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(isObj ? JSON.stringify(body) : body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      // Se deja de guardar pero no se corta la conexión, para que el navegador reciba el mensaje.
      if (size > limit) {
        chunks.length = 0;
        reject(Object.assign(new Error('El contenido enviado es demasiado grande.'), { status: 413 }));
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readJSONBody(req, limit = 50 * 1024 * 1024) {
  const raw = await readBody(req, limit);
  if (!raw) return {};
  let body;
  try {
    body = JSON.parse(raw);
  } catch {}
  if (!body || typeof body !== 'object') throw Object.assign(new Error('La solicitud no es válida.'), { status: 400 });
  return body;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
};

function serveStatic(res, baseDir, rel, cache) {
  const file = path.normalize(path.join(baseDir, rel));
  if (!file.startsWith(baseDir + path.sep)) return send(res, 403, 'Prohibido');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'No encontrado');
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': cache ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    pipeline(fs.createReadStream(file), res, () => {});
  });
}

// ---------- Metadatos de enlaces ----------

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

function youtubeId(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, '');
    if (host === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null;
    if (host.endsWith('youtube.com')) {
      if (u.searchParams.get('v')) return u.searchParams.get('v');
      const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([\w-]{6,})/);
      if (m) return m[2];
    }
  } catch {}
  return null;
}

function platformOf(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const known = [
      [/youtube\.com$|youtu\.be$/, 'YouTube'], [/vimeo\.com$/, 'Vimeo'], [/loom\.com$/, 'Loom'],
      [/instagram\.com$/, 'Instagram'], [/tiktok\.com$/, 'TikTok'], [/domestika\.org$/, 'Domestika'],
      [/skillshare\.com$/, 'Skillshare'], [/udemy\.com$/, 'Udemy'], [/(^|\.)(x|twitter)\.com$/, 'X'],
      [/drive\.google\.com$/, 'Drive'], [/github\.com$/, 'GitHub'],
    ];
    for (const [re, name] of known) if (re.test(host)) return name;
    return host;
  } catch {
    return '';
  }
}

async function fetchText(url, maxBytes = 2_000_000) {
  const r = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8' },
    redirect: 'follow',
    signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  return { text: buf.subarray(0, maxBytes).toString('utf8'), finalUrl: r.url };
}

async function fetchJSON(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

// Guarda la miniatura en data/thumbs para que se vea aunque no haya internet.
async function cacheThumb(remoteUrl) {
  if (!remoteUrl || !/^https?:\/\//i.test(remoteUrl)) return '';
  try {
    const r = await fetch(remoteUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(9000) });
    if (!r.ok) return '';
    const type = r.headers.get('content-type') || '';
    if (!type.startsWith('image/')) return '';
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 6 * 1024 * 1024) return remoteUrl;
    const ext = type.includes('png') ? '.png' : type.includes('webp') ? '.webp' : type.includes('gif') ? '.gif' : '.jpg';
    const name = crypto.createHash('sha1').update(remoteUrl).digest('hex').slice(0, 16) + ext;
    fs.writeFileSync(path.join(THUMBS_DIR, name), buf);
    return '/thumbs/' + name;
  } catch {
    return remoteUrl;
  }
}

async function youtubeMeta(id, originalUrl) {
  const watch = `https://www.youtube.com/watch?v=${id}`;
  const out = { url: originalUrl, platform: 'YouTube', title: '', channel: '', description: '', duration: 0, thumbnail: '' };
  const [oembed, page] = await Promise.allSettled([
    fetchJSON(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`),
    fetchText(watch, 3_000_000),
  ]);
  if (oembed.status === 'fulfilled') {
    out.title = oembed.value.title || '';
    out.channel = oembed.value.author_name || '';
  }
  if (page.status === 'fulfilled') {
    const html = page.value.text;
    const d = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/);
    if (d) {
      try {
        out.description = JSON.parse('"' + d[1] + '"');
      } catch {}
    }
    const len = html.match(/"lengthSeconds":"(\d+)"/);
    if (len) out.duration = Number(len[1]);
    if (!out.title) out.title = metaTag(html, ['og:title']);
  }
  // maxresdefault no siempre existe; hqdefault sí.
  let thumb = await cacheThumb(`https://i.ytimg.com/vi/${id}/maxresdefault.jpg`);
  if (!thumb || /^https?:/.test(thumb)) thumb = await cacheThumb(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
  out.thumbnailRemote = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  out.thumbnail = thumb || out.thumbnailRemote;
  return out;
}

async function vimeoMeta(url) {
  const j = await fetchJSON(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}&width=1280`);
  const remote = j.thumbnail_url || '';
  return {
    url,
    platform: 'Vimeo',
    title: j.title || '',
    channel: j.author_name || '',
    description: j.description || '',
    duration: j.duration || 0,
    thumbnail: (await cacheThumb(remote)) || remote,
    thumbnailRemote: remote,
  };
}

async function genericMeta(url) {
  const { text: html, finalUrl } = await fetchText(url);
  let img = metaTag(html, ['og:image', 'og:image:url', 'twitter:image', 'twitter:image:src']);
  if (img) {
    try {
      img = new URL(img, finalUrl).href;
    } catch {}
  }
  const titleTag = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1];
  return {
    url,
    platform: platformOf(url),
    title: metaTag(html, ['og:title', 'twitter:title']) || decodeEntities(titleTag || '').trim(),
    channel: metaTag(html, ['og:site_name', 'author']),
    description: metaTag(html, ['og:description', 'description', 'twitter:description']),
    duration: Number(metaTag(html, ['video:duration', 'og:video:duration'])) || 0,
    thumbnail: (await cacheThumb(img)) || img,
    thumbnailRemote: img,
  };
}

// ---------- Traducción (al español) ----------

async function translateChunk(q, to) {
  const u = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${to}&q=${encodeURIComponent(q)}`;
  const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('traducción HTTP ' + r.status);
  const j = await r.json();
  // Formatos posibles: [["texto","en"]] o ["texto"]
  const first = Array.isArray(j) ? j[0] : j;
  if (Array.isArray(first)) return { text: first[0], lang: first[1] };
  return { text: String(first), lang: '' };
}

// -> { texts: [...], lang } ; lang = idioma detectado del primer texto no vacío
async function translateTexts(texts, to = 'es') {
  let lang = '';
  const out = [];
  for (const t of texts) {
    if (!t || !String(t).trim()) {
      out.push(t || '');
      continue;
    }
    const parts = [];
    for (const c of chunkText(t)) {
      const res = await translateChunk(c, to);
      if (!lang && res.lang) lang = res.lang;
      parts.push(res.text);
    }
    out.push(parts.join('\n'));
  }
  return { texts: out, lang };
}

// Traduce título y descripción si no están en español; guarda los originales.
async function translateMeta(m) {
  if (!m || (!m.title && !m.description)) return m;
  try {
    const { texts, lang } = await translateTexts([m.title, m.description]);
    m.lang = lang || 'es';
    if (lang && lang !== 'es') {
      m.titleOriginal = m.title;
      m.descriptionOriginal = m.description;
      m.title = texts[0] || m.title;
      m.description = texts[1] || m.description;
    }
  } catch {
    // Sin traducción no pasa nada: queda el texto original.
  }
  return m;
}

async function getMeta(url) {
  return translateMeta(await getMetaRaw(url));
}

async function getMetaRaw(url) {
  const yt = youtubeId(url);
  if (yt) return youtubeMeta(yt, url);
  if (/vimeo\.com\//i.test(url)) {
    try {
      return await vimeoMeta(url);
    } catch {}
  }
  try {
    return await genericMeta(url);
  } catch {
    return { url, platform: platformOf(url), title: '', channel: '', description: '', duration: 0, thumbnail: '' };
  }
}

// ---------- Abrir archivos locales ----------

const BLOCKED_EXT = new Set(['.exe', '.bat', '.cmd', '.com', '.ps1', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh', '.msi', '.msp', '.scr', '.lnk', '.reg', '.hta', '.cpl', '.jar', '.pif', '.url', '.appref-ms']);

function cleanPath(p) {
  return String(p || '').trim().replace(/^"+|"+$/g, '');
}

function openLocal(p, reveal) {
  return new Promise((resolve) => {
    const file = cleanPath(p);
    if (!file || file.includes('"') || !path.isAbsolute(file) || !fs.existsSync(file)) {
      return resolve({ ok: false, error: 'No se encontró el archivo o carpeta.' });
    }
    const isDir = fs.statSync(file).isDirectory();
    if (!reveal && !isDir && BLOCKED_EXT.has(path.extname(file).toLowerCase())) {
      return resolve({ ok: false, error: 'Por seguridad no se ejecutan programas. Usa "Mostrar en carpeta".' });
    }
    const done = () => resolve({ ok: true });
    if (process.platform === 'win32') {
      const arg = reveal ? `/select,"${file}"` : `"${file}"`;
      execFile('explorer.exe', [arg], { windowsVerbatimArguments: true }, done);
    } else if (process.platform === 'darwin') {
      execFile('open', reveal ? ['-R', file] : [file], done);
    } else {
      execFile('xdg-open', [reveal ? path.dirname(file) : file], done);
    }
  });
}

// ---------- Fase 2: carpetas locales, reproducción y transcripción ----------

const TRANS_DIR = path.join(DATA_DIR, 'transcripts');
fs.mkdirSync(TRANS_DIR, { recursive: true });
const PY = path.join(ROOT, 'tools', 'whisper', 'Scripts', 'python.exe');
// Smart App Control bloquea el python.exe del entorno; se usa el Python base con tools/venvrun.py.
function pyCmd(script, args = []) {
  try {
    const cfg = fs.readFileSync(path.join(ROOT, 'tools', 'whisper', 'pyvenv.cfg'), 'utf8');
    const home = (cfg.match(/^home\s*=\s*(.+)$/m) || [])[1];
    const base = home && path.join(home.trim(), process.platform === 'win32' ? 'python.exe' : 'python3');
    if (base && fs.existsSync(base)) return [base, [path.join(ROOT, 'tools', 'venvrun.py'), script, ...args]];
  } catch {}
  return [PY, [script, ...args]];
}
// Windows usa cp1252 por defecto: sin esto, los nombres con tildes o emojis llegan deformados.
const PY_ENV = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
const TRANSCRIBE = path.join(ROOT, 'tools', 'transcribe.py');
const VIDEO_EXT = new Set(['.mp4', '.mov', '.mkv', '.webm', '.m4v', '.avi', '.wmv', '.flv', '.mpg', '.mpeg', '.ts']);

const libFolders = (lib) => (CONFIG.folders && CONFIG.folders[lib]) || [];
const allFolders = () => Object.values(CONFIG.folders || {}).flat();

// Solo se sirven archivos que estén dentro de alguna carpeta vigilada.
function insideWatched(p) {
  const r = path.resolve(p).toLowerCase();
  return allFolders().some((f) => {
    const b = path.resolve(f).toLowerCase().replace(/[\\/]+$/, '');
    return r.startsWith(b + path.sep);
  });
}

function walkVideos(dir, depth, out) {
  if (depth > 8 || out.length > 5000) return;
  let ents;
  try {
    ents = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of ents) {
    if (e.name.startsWith('.') || e.name.startsWith('$') || e.name === 'System Volume Information') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkVideos(p, depth + 1, out);
    else if (VIDEO_EXT.has(path.extname(e.name).toLowerCase())) out.push(p);
  }
}

function runCmd(cmd, args, timeout = 60000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, maxBuffer: 20 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => resolve({ err, stdout: String(stdout || ''), stderr: String(stderr || '') }));
  });
}

// Duración (ffprobe) y miniatura (ffmpeg) de un video local.
async function probeVideo(file) {
  const out = { duration: 0, thumbnail: '' };
  const p = await runCmd('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], 30000);
  out.duration = Math.round(Number(p.stdout.trim()) || 0);
  const st = fs.statSync(file);
  const name = crypto.createHash('sha1').update(file + st.mtimeMs).digest('hex').slice(0, 16) + '.jpg';
  const dest = path.join(THUMBS_DIR, name);
  if (!fs.existsSync(dest)) {
    const at = out.duration ? Math.min(Math.max(out.duration * 0.1, 1), 30) : 1;
    await runCmd('ffmpeg', ['-y', '-ss', String(at), '-i', file, '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '4', dest], 60000);
  }
  if (fs.existsSync(dest)) out.thumbnail = '/thumbs/' + name;
  return out;
}

const cleanTitle = (file) => path.basename(file, path.extname(file)).replace(/[_]+/g, ' ').replace(/\s{2,}/g, ' ').trim();

// Busca videos nuevos en las carpetas de una biblioteca (máx. `limit` por llamada).
async function scanLibrary(lib, limit = 30) {
  const keyOf = (f) => path.resolve(f).toLowerCase();
  const known = new Set(getLib(lib).videos.filter((v) => v.localPath).map((v) => keyOf(v.localPath)));
  const found = [];
  let pending = 0;
  for (const root of libFolders(lib)) {
    const files = [];
    walkVideos(root, 0, files);
    for (const f of files) {
      if (known.has(keyOf(f))) continue;
      known.add(keyOf(f)); // una carpeta vigilada puede estar dentro de otra
      if (found.length >= limit) {
        pending++;
        continue;
      }
      try {
        const meta = await probeVideo(f);
        const rel = path.relative(root, path.dirname(f));
        found.push({ path: f, title: cleanTitle(f), folder: rel ? rel.split(path.sep)[0] : '', root, size: fs.statSync(f).size, ...meta });
      } catch {
        // Lo movieron o borraron mientras se revisaba: los demás siguen.
      }
    }
  }
  return { found, pending };
}

// Sirve un archivo de video con soporte para saltar (Range).
function serveMedia(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'No encontrado');
    const types = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska' };
    const type = types[path.extname(file).toLowerCase()] || 'video/mp4';
    const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes' };
    // pipeline cierra el archivo cuando el navegador corta (al saltar de minuto o cerrar el video);
    // si quedara abierto, Windows no dejaría moverlo ni borrarlo.
    const pour = (opts) => (req.method === 'HEAD' ? res.end() : pipeline(fs.createReadStream(file, opts), res, () => {}));
    const range = parseRange(req.headers.range, st.size);
    if (range === null) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
      return res.end();
    }
    if (range) {
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${range.start}-${range.end}/${st.size}`, 'Content-Length': range.end - range.start + 1 });
      pour(range);
    } else {
      res.writeHead(200, { ...headers, 'Content-Length': st.size });
      pour({});
    }
  });
}

// "bytes=100-", "bytes=0-499" o "bytes=-500" (los últimos 500). undefined: sin rango; null: fuera del archivo.
function parseRange(value, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(value || '');
  if (!m || (!m[1] && !m[2])) return undefined;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : m[1] ? Math.min(start + 8 * 1024 * 1024, size - 1) : size - 1;
  return start > end || start >= size ? null : { start, end };
}

// --- Subtítulos de YouTube (vía cliente Android, que no exige token) ---

async function youtubeCaptions(id) {
  let tracks = [];
  let playable = 'OK';
  for (let i = 0; i < 3 && !tracks.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, 4000 * i));
    const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14)' },
      body: JSON.stringify({ videoId: id, context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 34, hl: 'es' } } }),
      signal: AbortSignal.timeout(15000),
    });
    const j = await r.json().catch(() => ({}));
    playable = (j && j.playabilityStatus && j.playabilityStatus.status) || 'ERROR';
    tracks = (j && j.captions && j.captions.playerCaptionsTracklistRenderer && j.captions.playerCaptionsTracklistRenderer.captionTracks) || [];
  }
  // Si YouTube no dejó ver el video (límite de consultas, privado...), no es "sin subtítulos": se reintenta luego.
  if (!tracks.length && playable !== 'OK') throw Object.assign(new Error('YouTube no respondió (' + playable + '); se reintentará'), { retry: true });
  if (!tracks.length) return null;
  const manual = tracks.filter((t) => t.kind !== 'asr');
  const pick = manual.find((t) => t.languageCode.startsWith('es')) || tracks.find((t) => t.languageCode.startsWith('es')) || manual[0] || tracks[0];
  const xml = await (await fetch(pick.baseUrl, { signal: AbortSignal.timeout(20000) })).text();
  const segments = [];
  for (const m of xml.matchAll(/<p t="(\d+)"(?: d="(\d+)")?[^>]*>([\s\S]*?)<\/p>/g)) {
    const t = decodeEntities(m[3].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (!t) continue;
    const s = Number(m[1]) / 1000;
    segments.push({ s: Math.round(s * 100) / 100, e: Math.round((s + Number(m[2] || 0) / 1000) * 100) / 100, t });
  }
  return { lang: pick.languageCode.split('-')[0], source: pick.kind === 'asr' ? 'youtube-auto' : 'youtube', segments: mergeSegments(segments) };
}

// Une frases cortas (los subtítulos automáticos vienen casi palabra a palabra) en bloques legibles.
const ENDS_SENTENCE = /[.?\u0021]\s*$/;
function mergeSegments(segs) {
  const out = [];
  for (const s of segs) {
    const last = out[out.length - 1];
    if (last && last.t.length < 90 && s.s - last.e < 1.5 && !ENDS_SENTENCE.test(last.t)) {
      last.t += ' ' + s.t;
      last.e = s.e;
    } else out.push({ ...s });
  }
  return out;
}

// --- Whisper local ---

let currentWhisper = null; // { proc, id, preempted }

// Geni con modelo local necesita la GPU: se detiene la transcripción en curso (vuelve a la cola).
function preemptWhisper() {
  if (!currentWhisper) return;
  currentWhisper.preempted = true;
  try {
    currentWhisper.proc.kill();
  } catch {}
}

function whisperFile(file, job) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(PY)) return reject(new Error('Whisper no está instalado'));
    const tmp = path.join(TRANS_DIR, `tmp-${job.id}.json`);
    const p = spawn(...pyCmd(TRANSCRIBE, [file, tmp, 'auto']), { windowsHide: true, env: { ...PY_ENV, GL_WATCH_PARENT: '1' } });
    p.stdin.on('error', () => {});
    // Si Windows bloquea Python, se informa en ese video y el programa sigue abierto.
    p.on('error', (e) => {
      currentWhisper = null;
      reject(new Error('No se pudo iniciar Whisper: ' + e.message));
    });
    currentWhisper = { proc: p, id: job.id };
    let err = '';
    p.stdout.on('data', (d) => {
      const m = String(d).match(/PROGRESS ([\d.]+)/g);
      if (m) job.progress = Number(m[m.length - 1].split(' ')[1]);
    });
    p.stderr.on('data', (d) => (err = (err + d).slice(-2000)));
    p.on('close', (code) => {
      const preempted = currentWhisper && currentWhisper.preempted;
      currentWhisper = null;
      if (preempted) return reject(Object.assign(new Error('Pausado para que Geni use la GPU'), { preempted: true }));
      if (code !== 0 || !fs.existsSync(tmp)) return reject(new Error('Whisper falló: ' + err.split('\n').filter(Boolean).pop()));
      const data = readJSON(tmp, null);
      fs.unlinkSync(tmp);
      if (!data) return reject(new Error('Whisper dejó un resultado incompleto'));
      resolve({ lang: data.lang, source: 'whisper', device: data.device, segments: data.segments });
    });
  });
}

// Traduce los segmentos al español conservando la correspondencia línea a línea.
async function translateSegments(segs) {
  const out = new Array(segs.length).fill('');
  let i = 0;
  while (i < segs.length) {
    let j = i;
    let len = 0;
    while (j < segs.length && len + segs[j].t.length < 1300) len += segs[j++].t.length + 1;
    if (j === i) j = i + 1;
    const lines = segs.slice(i, j).map((s) => s.t.replace(/\n/g, ' '));
    let tr = (await translateChunk(lines.join('\n'), 'es')).text.split('\n');
    if (tr.length !== lines.length) tr = await Promise.all(lines.map(async (l) => (await translateChunk(l, 'es')).text));
    tr.forEach((t, k) => (out[i + k] = String(t || '').trim()));
    i = j;
  }
  return out;
}

// --- Cola de transcripción (una a la vez, en segundo plano) ---

const jobs = new Map(); // videoId -> { id, lib, state, progress, error }
const jobQueue = [];
let jobBusy = false;
const transFile = (id) => path.join(TRANS_DIR, `${id}.json`);
const canTranscribe = (v) => Boolean(v.localPath || youtubeId(v.url || ''));

let pausedUntil = 0;
let whisperPausedUntil = 0; // Geni con modelo local: Whisper espera para no competir por la GPU

// first: pasa al primer lugar de la cola (el video que el usuario tiene abierto).
function enqueueTranscript(lib, v, force = false, first = false) {
  if (!canTranscribe(v)) return false;
  if (!force && fs.existsSync(transFile(v.id))) return false;
  const j = jobs.get(v.id);
  if (j && j.state === 'queued') {
    if (first) {
      jobQueue.splice(jobQueue.indexOf(v.id), 1);
      jobQueue.unshift(v.id);
    }
    return true;
  }
  if (j && (j.state === 'running' || j.state === 'translating')) return true;
  // Los errores se reintentan solos a los 30 minutos.
  if (j && j.state === 'error' && !force && Date.now() - (j.at || 0) < 30 * 60 * 1000) return false;
  jobs.set(v.id, { id: v.id, lib, state: 'queued', progress: 0 });
  first ? jobQueue.unshift(v.id) : jobQueue.push(v.id);
  pumpJobs();
  return true;
}

// Primero los videos que ya están en un curso; después los de "Sin organizar".
function autoEnqueue() {
  for (const l of LIBS) {
    const vids = getLib(l.id).videos.filter((v) => (v.kind || 'video') === 'video');
    for (const v of [...vids.filter((x) => x.courseId), ...vids.filter((x) => !x.courseId)]) enqueueTranscript(l.id, v);
  }
}

async function pumpJobs() {
  if (jobBusy) return;
  if (Date.now() < pausedUntil) return void setTimeout(pumpJobs, pausedUntil - Date.now());
  let idx = 0;
  if (Date.now() < whisperPausedUntil) {
    idx = jobQueue.findIndex((jid) => {
      const j = jobs.get(jid);
      const vv = j && getLib(j.lib).videos.find((x) => x.id === jid);
      return !(vv && vv.localPath);
    });
    if (idx < 0) return void setTimeout(pumpJobs, Math.min(60000, whisperPausedUntil - Date.now()));
  }
  const id = jobQueue.splice(idx, 1)[0];
  if (!id) return;
  const job = jobs.get(id);
  const v = getLib(job.lib).videos.find((x) => x.id === id);
  if (!v) {
    jobs.delete(id);
    return pumpJobs();
  }
  jobBusy = true;
  job.state = 'running';
  try {
    const data = v.localPath ? await whisperFile(v.localPath, job) : await youtubeCaptions(youtubeId(v.url));
    if (!data || !data.segments.length) {
      writeJSONAtomic(transFile(id), { status: 'none', reason: v.localPath ? 'No se detectó voz' : 'El video no tiene subtítulos', at: new Date().toISOString() });
      job.state = 'none';
    } else {
      job.progress = 1;
      if (data.lang && data.lang !== 'es') {
        job.state = 'translating';
        try {
          data.es = await translateSegments(data.segments);
        } catch {
          // sin traducción queda el texto original
        }
      }
      writeJSONAtomic(transFile(id), { status: 'ok', ...data, at: new Date().toISOString() });
      job.state = 'done';
    }
  } catch (e) {
    if (e.preempted) {
      // Vuelve al principio de la cola; se retoma cuando termine la pausa.
      job.state = 'queued';
      job.progress = 0;
      jobQueue.unshift(id);
      jobBusy = false;
      return void setTimeout(pumpJobs, 1000);
    }
    job.state = 'error';
    job.error = e.message;
    job.at = Date.now();
    // YouTube nos frenó: pausa de 5 minutos para no empeorar el bloqueo.
    if (e.retry) pausedUntil = Date.now() + 5 * 60 * 1000;
  }
  jobBusy = false;
  setTimeout(pumpJobs, v.localPath ? 200 : 2500);
}

// Índice compacto de transcripciones de una biblioteca, para el buscador.
function transcriptIndex(lib) {
  const out = {};
  for (const v of getLib(lib).videos) {
    const d = readJSON(transFile(v.id), null);
    if (d && d.status === 'ok') out[v.id] = { lang: d.lang, seg: d.segments.map((s, i) => [s.s, s.t, d.es ? d.es[i] : undefined]) };
  }
  return out;
}

setInterval(autoEnqueue, 60 * 1000);

// ---------- Geni (asistente) ----------

// Estudio (openradio): ver la galería no cambia nada; generar sí.
const STUDIO_READ = new Set(['GET /api/studio/status', 'GET /api/studio/gallery']);
const studio = require('./studio')({ DATA_DIR, config: () => CONFIG, saveConfig: (c) => { CONFIG = c; writeJSONAtomic(CONFIG_FILE, CONFIG); }, send, readJSONBody });
// Guardados (enlaces de Instagram, YouTube y Facebook que te guardas a ti mismo).
const saved = require('./saved')({ DATA_DIR, config: () => CONFIG, send, readJSONBody, cacheThumb, getLib, pyCmd, pyEnv: PY_ENV, backupDir: BACKUP_DIR, ROOT, saveConfig: (c) => { CONFIG = c; writeJSONAtomic(CONFIG_FILE, CONFIG); } });
const GENI_READ = new Set(['GET /api/geni/status', 'GET /api/geni/convs', 'GET /api/geni/conv', 'POST /api/geni/chat']);
const geni = require('./geni')({ pyCmd,
  ROOT,
  DATA_DIR,
  getLib,
  libIds: () => LIBS.map((l) => l.id),
  config: () => CONFIG,
  saveConfig: (c) => {
    CONFIG = c;
    writeJSONAtomic(CONFIG_FILE, CONFIG);
  },
  transFile,
  readJSON,
  writeJSONAtomic,
  send,
  readJSONBody,
  pauseWhisper: (ms) => {
    whisperPausedUntil = Date.now() + ms;
    preemptWhisper();
  },
});

// ---------- API ----------

async function handleApi(req, res, url) {
  // Una web externa no puede enviar esta cabecera sin permiso CORS (que nunca damos).
  if (req.headers['x-genial-learn'] !== '1') return send(res, 403, { error: 'Falta cabecera' });
  const local = isLocal(req);
  const ip = req.socket.remoteAddress;
  const route = `${req.method} ${url.pathname}`;

  if (route === 'GET /api/session') {
    return send(res, 200, {
      local,
      canEdit: canEdit(req),
      pinSet: Boolean(CONFIG.pinHash),
      locked: pinLocked(ip),
      lanUrls: lanAddresses().map((a) => `http://${a}:${PORT}`),
    });
  }

  const lib = url.searchParams.get('lib') || 'main';
  if (!validLib(lib)) return send(res, 404, { error: 'Biblioteca no encontrada' });

  if (route === 'GET /api/libraries') return send(res, 200, LIBS);

  if (route === 'GET /api/data') return send(res, 200, getLib(lib));

  // Transcripciones (lectura)
  if (route === 'GET /api/jobs') {
    const ids = new Set(getLib(lib).videos.map((v) => v.id));
    return send(res, 200, { busy: jobBusy, queued: jobQueue.length, whisper: fs.existsSync(PY), jobs: [...jobs.values()].filter((j) => ids.has(j.id)) });
  }
  if (route === 'GET /api/transcripts') return send(res, 200, transcriptIndex(lib));
  if (route === 'GET /api/transcript') {
    const id = String(url.searchParams.get('id') || '').replace(/[^\w-]/g, '');
    const d = readJSON(transFile(id), null);
    const j = jobs.get(id);
    return send(res, 200, d || { status: j ? j.state : canTranscribe(getLib(lib).videos.find((v) => v.id === id) || {}) ? 'pending' : 'unsupported', progress: j?.progress, error: j?.error });
  }

  if (route === 'POST /api/pin/verify') {
    if (pinLocked(ip)) return send(res, 429, { error: 'Demasiados intentos. Espera 5 minutos.' });
    const { pin } = await readJSONBody(req, 10_000);
    const ok = checkPin(pin);
    registerPinResult(ip, ok);
    return send(res, ok ? 200 : 401, ok ? { ok: true } : { error: 'PIN incorrecto' });
  }

  // Preguntarle a Geni no cambia la biblioteca: también se permite en solo lectura (el teléfono).
  if (GENI_READ.has(route)) return geni.handle(req, res, url, route, lib, local);
  if (STUDIO_READ.has(route)) return studio.handle(req, res, url, route, lib, local);
  if (route === 'GET /api/saved') return saved.handle(req, res, url, route, lib, local);

  // De aquí en adelante, todo modifica algo.
  if (!canEdit(req)) return send(res, 403, { error: 'Solo lectura. Ingresa el PIN para editar.' });

  if (url.pathname.startsWith('/api/saved')) {
    const handled = await saved.handle(req, res, url, route, lib, local);
    if (handled !== false) return;
  }
  if (url.pathname.startsWith('/api/studio/')) {
    const handled = await studio.handle(req, res, url, route, lib, local);
    if (handled !== false) return;
  }
  if (url.pathname.startsWith('/api/geni/')) {
    const handled = await geni.handle(req, res, url, route, lib, local);
    if (handled !== false) return;
  }

  if (route === 'PUT /api/data') {
    const body = await readJSONBody(req);
    const next = body.data;
    if (!next || !Array.isArray(next.areas) || !Array.isArray(next.courses) || !Array.isArray(next.videos)) {
      return send(res, 400, { error: 'Datos inválidos' });
    }
    const cur = getLib(lib);
    if (!body.force && body.rev !== cur.rev) return send(res, 409, { error: 'conflict', data: cur });
    // Si la copia falla, no se borra nada: el error llega a la app y se reintenta.
    backupBeforeLoss(lib, cur, next);
    next.version = 1;
    next.rev = cur.rev + 1;
    cache.set(lib, next);
    writeJSONAtomic(libFile(lib), next);
    setTimeout(autoEnqueue, 500);
    return send(res, 200, { rev: next.rev });
  }

  if (route === 'POST /api/transcribe') {
    const { id, priority } = await readJSONBody(req, 10_000);
    const v = getLib(lib).videos.find((x) => x.id === id);
    if (!v) return send(res, 404, { error: 'No encontrado' });
    return send(res, 200, { queued: priority ? enqueueTranscript(lib, v, false, true) : enqueueTranscript(lib, v, true, true) });
  }

  if (route === 'GET /api/scan') return send(res, 200, await scanLibrary(lib));

  // Crear o editar una biblioteca: { id?, name, color, icon }
  if (route === 'POST /api/libraries') {
    const b = await readJSONBody(req, 10_000);
    const name = String(b.name || '').trim().slice(0, 60);
    if (!name) return send(res, 400, { error: 'Falta el nombre' });
    const fields = { name, color: String(b.color || '#9a948a').slice(0, 20), icon: String(b.icon || 'book').slice(0, 20) };
    let l = LIBS.find((x) => x.id === b.id);
    if (l) Object.assign(l, fields);
    else {
      l = { id: uid(), ...fields };
      LIBS.push(l);
      getLib(l.id);
    }
    writeJSONAtomic(LIBS_FILE, LIBS);
    return send(res, 200, l);
  }

  if (route === 'GET /api/meta') {
    const target = url.searchParams.get('url') || '';
    if (!/^https?:\/\//i.test(target)) return send(res, 400, { error: 'URL inválida' });
    return send(res, 200, await getMeta(target));
  }

  if (route === 'POST /api/translate') {
    const { texts } = await readJSONBody(req, 200_000);
    if (!Array.isArray(texts)) return send(res, 400, { error: 'Faltan textos' });
    try {
      return send(res, 200, await translateTexts(texts.slice(0, 10).map((t) => String(t || '').slice(0, 12000))));
    } catch (e) {
      return send(res, 502, { error: 'No se pudo traducir: ' + e.message });
    }
  }

  if (route === 'POST /api/image') {
    const { dataUrl } = await readJSONBody(req, 30 * 1024 * 1024);
    const m = /^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/.exec(dataUrl || '');
    if (!m) return send(res, 400, { error: 'Imagen inválida' });
    const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
    const name = `${Date.now().toString(36)}-${uid()}.${ext}`;
    fs.writeFileSync(path.join(IMAGES_DIR, name), Buffer.from(m[2], 'base64'));
    return send(res, 200, { src: '/images/' + name });
  }

  // Solo desde este PC:
  if (!local) return send(res, 403, { error: 'Solo disponible desde este computador.' });

  if (route === 'POST /api/open') {
    const { path: p, reveal } = await readJSONBody(req, 10_000);
    return send(res, 200, await openLocal(p, reveal));
  }

  if (route === 'POST /api/open-data-dir') return send(res, 200, await openLocal(DATA_DIR, false));

  if (route === 'GET /api/folders') return send(res, 200, { folders: libFolders(lib) });
  if (route === 'POST /api/folders') {
    const { folders } = await readJSONBody(req, 50_000);
    const clean = [...new Set((folders || []).map((f) => cleanPath(f)).filter(Boolean))];
    const bad = clean.filter((f) => !path.isAbsolute(f) || !fs.existsSync(f) || !fs.statSync(f).isDirectory());
    if (bad.length) return send(res, 400, { error: 'No existe la carpeta: ' + bad.join(', ') });
    CONFIG.folders = { ...(CONFIG.folders || {}), [lib]: clean };
    writeJSONAtomic(CONFIG_FILE, CONFIG);
    return send(res, 200, { folders: clean });
  }

  if (route === 'POST /api/pin') {
    const { pin } = await readJSONBody(req, 10_000);
    if (!pin) {
      delete CONFIG.pinHash;
      delete CONFIG.pinSalt;
    } else {
      if (!/^\d{4,8}$/.test(String(pin))) return send(res, 400, { error: 'El PIN debe tener de 4 a 8 dígitos.' });
      const salt = crypto.randomBytes(16).toString('hex');
      CONFIG = { ...CONFIG, pinSalt: salt, pinHash: hashPin(pin, salt) };
    }
    writeJSONAtomic(CONFIG_FILE, CONFIG);
    return send(res, 200, { ok: true, pinSet: Boolean(CONFIG.pinHash) });
  }

  return send(res, 404, { error: 'No encontrado' });
}

const server = http.createServer(async (req, res) => {
  try {
    if (!hostAllowed(req)) return send(res, 403, 'Host no permitido');
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Método no permitido');
    const p = decodeURIComponent(url.pathname);
    if (p === '/media') {
      const file = Buffer.from(url.searchParams.get('p') || '', 'base64url').toString('utf8');
      if (!file || !insideWatched(file)) return send(res, 403, 'Prohibido');
      return serveMedia(req, res, file);
    }
    if (p.startsWith('/images/')) return serveStatic(res, IMAGES_DIR, p.slice(8), true);
    if (p.startsWith('/thumbs/')) return serveStatic(res, THUMBS_DIR, p.slice(8), true);
    if (p.startsWith('/studio-files/')) return serveStatic(res, studio.FILES, p.slice(14), true);
    return serveStatic(res, PUBLIC_DIR, p === '/' ? 'index.html' : p.slice(1), false);
  } catch (err) {
    if (!res.headersSent) send(res, err instanceof URIError ? 400 : err.status || 500, { error: err.message });
    else res.end();
  }
});

function openBrowser(u) {
  if (process.platform === 'win32') execFile('cmd', ['/c', 'start', '', u]);
  else execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [u]);
}

// Un fallo suelto (red, archivo bloqueado) se anota y no cierra el programa.
process.on('unhandledRejection', (e) => console.error('Error en segundo plano:', (e && e.stack) || e));
process.on('uncaughtException', (e) => console.error('Error inesperado:', (e && e.stack) || e));

const wantOpen = process.argv.includes('--open');

server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') {
    console.error('No se pudo abrir Genial Learn: ' + err.message);
    process.exit(1);
  }
  // Ya está corriendo: solo abrimos el navegador.
  console.log(`Genial Learn ya está abierto en http://localhost:${PORT}`);
  if (wantOpen) openBrowser(`http://localhost:${PORT}`);
  setTimeout(() => process.exit(0), 800);
});

server.listen(PORT, '0.0.0.0', () => {
  backupOnStart();
  setTimeout(autoEnqueue, 3000);
  console.log('');
  console.log('  Genial Learn');
  console.log(`  En este PC:   http://localhost:${PORT}`);
  for (const a of lanAddresses()) console.log(`  En tu WiFi:   http://${a}:${PORT}`);
  console.log('');
  console.log('  Cierra esta ventana para detener el programa.');
  if (wantOpen) openBrowser(`http://localhost:${PORT}`);
});
// Utilidades compartidas: DOM, texto, tiempo, URLs, Markdown e íconos.

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export const uid = () => Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 10);

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Minúsculas y sin tildes, para buscar.
export function norm(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

export const LS = {
  get(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
};

// ---------- Tiempo ----------

export function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function fmtDur(sec, long = false) {
  if (!sec) return '';
  if (!long) return fmtTime(sec).replace(/^0(\d:)/, '$1');
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

// "1:02:03", "12:34", "90", "1h2m3s", "5m" -> segundos
export function parseTime(str) {
  const s = String(str || '').trim().toLowerCase();
  if (!s) return null;
  if (/^\d+(:\d{1,2}){1,2}$/.test(s)) return s.split(':').reduce((acc, n) => acc * 60 + Number(n), 0);
  if (/^\d+$/.test(s)) return Number(s);
  const m = s.match(/^(?:(\d+)h)?\s*(?:(\d+)m(?:in)?)?\s*(?:(\d+)s)?$/);
  if (m && (m[1] || m[2] || m[3])) return (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0);
  return null;
}

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
export function relDate(iso) {
  if (!iso) return '';
  const diff = (new Date(iso) - Date.now()) / 1000;
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [u, s] of units) if (Math.abs(diff) >= s) return rtf.format(Math.round(diff / s), u);
  return 'hace un momento';
}

export function fmtDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

// ---------- URLs ----------

export function youtubeId(url) {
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

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

// Clave para detectar duplicados.
export function urlKey(url) {
  const yt = youtubeId(url);
  if (yt) return 'yt:' + yt;
  try {
    const u = new URL(url);
    u.hash = '';
    // Lo que agregan las redes al compartir no cambia a dónde lleva el enlace.
    for (const k of [...u.searchParams.keys()]) if (/^(utm_\w+|igsh|igshid|fbclid|gclid|mibextid)$/i.test(k)) u.searchParams.delete(k);
    return (u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') + u.search).toLowerCase();
  } catch {
    return String(url).trim().toLowerCase();
  }
}

export function timeUrl(url, sec) {
  const yt = youtubeId(url);
  if (yt) return `https://www.youtube.com/watch?v=${yt}&t=${Math.round(sec)}s`;
  if (/vimeo\.com/.test(url)) return url.split('#')[0] + `#t=${Math.round(sec)}s`;
  return url;
}

export function extractUrls(text) {
  const found = String(text || '').match(/https?:\/\/[^\s<>"'`]+/g) || [];
  const clean = found.map((u) => u.replace(/[).,;:!?\]]+$/, ''));
  return [...new Set(clean)];
}

const VIDEO_HOSTS = /youtube\.com|youtu\.be|vimeo\.com|loom\.com|tiktok\.com|instagram\.com\/(reel|p)\/|domestika\.org|skillshare\.com|udemy\.com/;
export const isVideoUrl = (url) => VIDEO_HOSTS.test(url);

// Tipo de recurso según el enlace -> { icon, label }
export function linkKind(url) {
  const h = hostOf(url);
  const p = (() => {
    try {
      return new URL(url).pathname.toLowerCase();
    } catch {
      return '';
    }
  })();
  if (youtubeId(url)) return { icon: 'play', label: 'YouTube', k: 'youtube' };
  if (/github\.com$|githubusercontent\.com$/.test(h)) return { icon: 'github', label: 'GitHub', k: 'github' };
  if (h === 'docs.google.com') {
    const t = p.includes('/spreadsheets') ? 'Sheets' : p.includes('/presentation') ? 'Slides' : 'Docs';
    return { icon: 'file', label: 'Google ' + t, k: 'drive' };
  }
  if (/drive\.google\.com$/.test(h)) return { icon: 'drive', label: 'Drive', k: 'drive' };
  if (/figma\.com$/.test(h)) return { icon: 'figma', label: 'Figma', k: 'figma' };
  if (/notion\.(so|site)$/.test(h)) return { icon: 'notion', label: 'Notion', k: 'notion' };
  if (/dropbox\.com$/.test(h)) return { icon: 'folder', label: 'Dropbox', k: 'drive' };
  if (p.endsWith('.md')) return { icon: 'markdown', label: 'Markdown', k: 'md' };
  if (p.endsWith('.pdf')) return { icon: 'file', label: 'PDF', k: 'pdf' };
  if (/codepen\.io$|codesandbox\.io$|stackblitz\.com$/.test(h)) return { icon: 'code', label: h, k: 'code' };
  if (isVideoUrl(url)) return { icon: 'video', label: h, k: 'video' };
  return { icon: 'link', label: h, k: 'link' };
}

export function shortUrl(u) {
  try {
    const x = new URL(u);
    const s = x.hostname.replace(/^www\./, '') + (x.pathname === '/' ? '' : x.pathname);
    return s.length > 48 ? s.slice(0, 46) + '…' : s;
  } catch {
    return u;
  }
}

export function download(name, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function readFile(file, as = 'text') {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    as === 'dataURL' ? r.readAsDataURL(file) : r.readAsText(file);
  });
}

// ---------- Markdown (subconjunto) ----------

const safeUrl = (u) => /^(https?:\/\/|\/images\/|\/thumbs\/)/i.test(u);

function inline(text) {
  const codes = [];
  let t = text.replace(/`([^`]+)`/g, (_, c) => {
    codes.push(c);
    return `\u0000${codes.length - 1}\u0000`;
  });
  t = esc(t);
  t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, src) =>
    safeUrl(src) ? `<img class="md-img" src="${src}" alt="${alt}" data-action="lightbox" data-src="${src}">` : m
  );
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, txt, href) =>
    safeUrl(href) ? `<a href="${href}" target="_blank" rel="noopener">${txt}</a>` : m
  );
  t = t.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, pre, u) => {
    const clean = u.replace(/[.,;:!?]+$/, '');
    const tail = u.slice(clean.length);
    return `${pre}<a href="${clean}" target="_blank" rel="noopener">${esc(shortUrl(clean.replace(/&amp;/g, '&')))}</a>${tail}`;
  });
  t = t
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>');
  // Marcas de tiempo clicables: 06:20, 1:02:03
  t = t.replace(/(^|[\s(\[])((?:\d{1,2}:)?\d{1,2}:\d{2})(?=$|[\s)\],.;:\-])/g, (_, pre, ts) =>
    `${pre}<button class="ts" data-action="seek" data-t="${parseTime(ts)}">${ts}</button>`
  );
  return t.replace(/\u0000(\d+)\u0000/g, (_, n) => `<code>${esc(codes[n])}</code>`);
}

export function md(src) {
  if (!src) return '';
  const lines = String(src).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let list = null;
  let para = [];
  const closeList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`);
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (/^\s*```/.test(line)) {
      flush();
      closeList();
      const buf = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i]);
      out.push(`<pre class="code"><button class="copy-code" data-action="copy-code" title="Copiar">${icon('copy')}</button><code>${esc(buf.join('\n'))}</code></pre>`);
      continue;
    }
    if (!line.trim()) {
      flush();
      closeList();
      continue;
    }
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
      flush();
      closeList();
      const lv = m[1].length + 2;
      out.push(`<h${lv}>${inline(m[2])}</h${lv}>`);
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flush();
      closeList();
      out.push('<hr>');
      continue;
    }
    if ((m = line.match(/^>\s?(.*)$/))) {
      flush();
      closeList();
      out.push(`<blockquote>${inline(m[1])}</blockquote>`);
      continue;
    }
    if ((m = line.match(/^\s*[-*•+]\s+(.*)$/))) {
      flush();
      if (list !== 'ul') {
        closeList();
        out.push('<ul>');
        list = 'ul';
      }
      const ck = m[1].match(/^\[( |x|X)\]\s+(.*)$/);
      out.push(ck ? `<li class="task${ck[1] !== ' ' ? ' done' : ''}"><span class="cbx"></span>${inline(ck[2])}</li>` : `<li>${inline(m[1])}</li>`);
      continue;
    }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      flush();
      if (list !== 'ol') {
        closeList();
        out.push('<ol>');
        list = 'ol';
      }
      out.push(`<li>${inline(m[1])}</li>`);
      continue;
    }
    closeList();
    para.push(line);
  }
  flush();
  closeList();
  return out.join('');
}

// ---------- Íconos (trazo, 24x24) ----------

const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  star: '<path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.5"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  github: '<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>',
  drive: '<path d="M8.5 3.5h7l6 10.5-3.5 6H6l-3.5-6z"/><path d="M2.5 14h19"/><path d="m8.5 3.5 6.5 10.5"/><path d="m15.5 3.5-9.5 16.5"/>',
  figma: '<path d="M8.5 2H12v7H8.5a3.5 3.5 0 0 1 0-7z"/><path d="M12 2h3.5a3.5 3.5 0 0 1 0 7H12z"/><circle cx="15.5" cy="12.5" r="3.5"/><path d="M8.5 9H12v7H8.5a3.5 3.5 0 0 1 0-7z"/><path d="M8.5 16H12v3.5A3.5 3.5 0 1 1 8.5 16z"/>',
  notion: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 16V8l6 8V8"/>',
  markdown: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 15V9l3 3 3-3v6"/><path d="M17 9v6m-2-2 2 2 2-2"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  pencil: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
  pin: '<path d="M12 17v5"/><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/>',
  heart: '<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  motion: '<path d="M2 12c2.5-6 5-6 7.5 0s5 6 7.5 0"/><circle cx="20.5" cy="12" r="1.5"/>',
  sparkle: '<path d="M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z"/><path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4M3 12h18"/>',
  video: '<path d="m22 8-6 4 6 4z"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  cube: '<path d="M21 16V8l-9-5-9 5v8l9 5z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
  palette: '<path d="M12 21a9 9 0 1 1 9-9c0 2.5-2 3.5-4 3.5h-2a2 2 0 0 0-1.5 3.3A1.4 1.4 0 0 1 12 21z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15.5" cy="8" r="1"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
  bookmark: '<path d="m19 21-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  divider: '<path d="M3 12h18"/><path d="M8 6h8M8 18h8"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/>',
  youtube: '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor"/>',
  facebook: '<path d="M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V10H6.5v3.5H9V21h3.5v-7.5H15l.5-3.5h-3V7a1 1 0 0 1 1-1H15z"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v4M8 21h8"/>',
  chat: '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>',
  wave: '<path d="M2 12h2M6 8v8M10 4v16M14 7v10M18 10v4M22 12h0"/>',
  lines: '<path d="M4 6h16M4 10h16M4 14h10M4 18h7"/>',
  radio: '<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19A10 10 0 0 1 5 5"/>',
  translate: '<path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"/>',
  drum: '<ellipse cx="12" cy="8" rx="9" ry="3"/><path d="M3 8v8c0 1.7 4 3 9 3s9-1.3 9-3V8"/><path d="m6 2 4 6M18 2l-4 6"/>',
  studio: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M14 3v18"/><path d="m8 10 2 2-2 2"/>',
  voices: '<path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
};

export const AREA_ICONS = ['motion', 'sparkle', 'web', 'film', 'video', 'cube', 'palette', 'music', 'code', 'book', 'layers', 'folder'];
export const AREA_COLORS = [
  '#8b7cf6', '#6366f1', '#4f9cf9', '#22b8cf', '#14b8a6', '#34c38f', '#84cc16', '#c4d93a',
  '#f5c542', '#f0a63a', '#fb8c4a', '#f26d5b', '#ef4f6f', '#e86bb8', '#c063e8', '#a0785a',
  '#64748b', '#9a948a',
];

export function icon(name, cls = '') {
  return `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || P.link}</svg>`;
}
// ---------- Categorías de recursos ----------

Object.assign(P, {
  dollar: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1.2-1.7-2-3-2-1.7 0-3 1-3 2.3 0 3 6 1.7 6 4.6 0 1.3-1.3 2.3-3 2.3-1.4 0-2.6-.8-3-2"/><path d="M12 6v1.5M12 16.5V18"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18 14.3a6.5 6.5 0 0 1 3.5 5.7"/>',
  guide: '<path d="M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z"/><path d="M20 4h-4a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h5z"/>',
});

// Documentos y guías va primero: es la categoría principal.
export const RES_CATS = [
  { k: 'doc', label: 'Documentos y guías', icon: 'guide' },
  { k: 'pago', label: 'Apps de pago', icon: 'dollar' },
  { k: 'code', label: 'GitHub y código', icon: 'github' },
  { k: 'social', label: 'Canales y comunidades', icon: 'users' },
  { k: 'video', label: 'Videos', icon: 'play' },
  { k: 'web', label: 'Herramientas y sitios', icon: 'web' },
];
export const catInfo = (k) => RES_CATS.find((c) => c.k === k) || RES_CATS.at(-1);

// Servicios conocidos de pago (se puede corregir a mano en cada recurso).
const PAID = /(^|\.)(kie\.ai|elevenlabs\.io|higgsfield\.ai|runwayml\.com|midjourney\.com|klingai\.com|pika\.art|lumalabs\.ai|suno\.com|udio\.com|krea\.ai|leonardo\.ai|magnific\.ai|freepik\.(com|es)|envato\.com|motionarray\.com|artlist\.io|epidemicsound\.com|adobe\.com|heygen\.com|synthesia\.io|topazlabs\.com|cursor\.com|framer\.com|webflow\.com|novamira\.ai|mobbin\.com|gumroad\.com|lemonsqueezy\.com|chatgpt\.com|openai\.com|claude\.ai|perplexity\.ai|descript\.com|captions\.ai|opus\.pro|ideogram\.ai|recraft\.ai|hedra\.com|minimax\.io|hailuoai\.video|fal\.ai|replicate\.com|openart\.ai|tensor\.art|veed\.io|kapwing\.com|motionelements\.com|aescripts\.com|videohive\.net)$/;
const SOCIAL = /(^|\.)(instagram\.com|t\.me|telegram\.(me|org)|tiktok\.com|x\.com|twitter\.com|discord\.(gg|com)|skool\.com|facebook\.com|linkedin\.com|threads\.net|patreon\.com|whatsapp\.com|chat\.whatsapp\.com|reddit\.com|behance\.net|dribbble\.com|substack\.com|twitch\.tv|bsky\.app)$/;
const CODE = /(^|\.)(github\.com|githubusercontent\.com|gitlab\.com|huggingface\.co|npmjs\.com|pypi\.org|codepen\.io|codesandbox\.io|stackblitz\.com|replit\.com|vercel\.app|bitbucket\.org)$/;
const DOCS = /(^|\.)(drive\.google\.com|docs\.google\.com|notion\.(so|site)|dropbox\.com|onedrive\.live\.com|box\.com|medium\.com|gitbook\.io|readme\.io|mega\.nz|wetransfer\.com)$/;

export function autoCat(r) {
  if (r.type === 'file') return 'doc';
  const url = r.url || '';
  const h = hostOf(url);
  let path = '';
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch {}
  if (CODE.test(h)) return 'code';
  if (/youtube\.com$/.test(h) && /^\/(@|c\/|channel\/|user\/)/.test(path)) return 'social';
  if (SOCIAL.test(h)) return 'social';
  if (youtubeId(url) || /vimeo\.com$|loom\.com$/.test(h)) return 'video';
  if (DOCS.test(h) || /^docs?\.|^help\.|^support\./.test(h) || /\/(docs?|documentation|guide|guides|api-reference|tutorial)s?(\/|$)/.test(path) || /\.(pdf|md)$/.test(path)) return 'doc';
  if (PAID.test(h) || /^try\.|^get\.|^go\./.test(h) || /[?&](ref|via|aff|affiliate|fpr|referral)=/i.test(url)) return 'pago';
  return 'web';
}

export const resCat = (r) => r.cat || autoCat(r);

// ---------- Reproducción dentro de la plataforma ----------

// URL del reproductor incrustado, o null si la plataforma no lo permite.
export function embedUrl(url, start = 0) {
  start = Math.max(0, Math.floor(start || 0));
  const yt = youtubeId(url);
  if (yt) {
    // youtube.com (no la versión sin cookies) para que use la sesión e idioma del usuario:
    // así aparece el audio doblado y la opción "Pista de audio" cuando el video la tiene.
    const q = new URLSearchParams({ autoplay: '1', rel: '0', enablejsapi: '1', playsinline: '1', hl: 'es', cc_lang_pref: 'es', origin: location.origin });
    if (LS.get('gl-subs', false)) q.set('cc_load_policy', '1');
    if (start) q.set('start', String(start));
    return `https://www.youtube.com/embed/${yt}?${q}`;
  }
  const vm = String(url).match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}?autoplay=1${start ? `#t=${start}s` : ''}`;
  const lm = String(url).match(/loom\.com\/(?:share|embed)\/([\w-]+)/);
  if (lm) return `https://www.loom.com/embed/${lm[1]}?autoplay=1${start ? `&t=${start}` : ''}`;
  return null;
}

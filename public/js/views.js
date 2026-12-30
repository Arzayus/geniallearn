// Vistas: cada una devuelve { title, crumbs, html }.
import { esc, icon, fmtDur, fmtTime, fmtDate, relDate, md, hostOf, linkKind, isVideoUrl, youtubeId, extractUrls, urlKey, LS, RES_CATS, resCat, catInfo, embedUrl } from './util.js';
import * as S from './store.js';
import { savedCount } from './saved.js';
import { cursitosCount } from './cursitos.js';

export const ui = {
  expanded: new Set(LS.get('gl-expanded', [])),
  notesEdit: false,
};

const LANGS = { en: 'inglés', pt: 'portugués', fr: 'francés', de: 'alemán', it: 'italiano', ja: 'japonés', ko: 'coreano', zh: 'chino', 'zh-CN': 'chino', ru: 'ruso', hi: 'hindi', ar: 'árabe', nl: 'neerlandés', pl: 'polaco', tr: 'turco' };
const langName = (l) => LANGS[l] || l || 'otro idioma';

export const kindOf = (v) => v.kind || (isVideoUrl(v.url) ? 'video' : 'page');
const edit = () => S.canEdit();
const areaStyle = (a) => (a ? `--c:${a.color}` : '');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const courseView = (id) => LS.get('gl-view-' + id, 'grid');

// ---------- Piezas ----------

function img(v) {
  if (!v.thumbnail) return '';
  const fb = v.thumbnailRemote && v.thumbnailRemote !== v.thumbnail ? ` data-fallback="${esc(v.thumbnailRemote)}"` : '';
  return `<img src="${esc(v.thumbnail)}"${fb} alt="" loading="lazy" draggable="false">`;
}

function placeholder(v) {
  const a = S.areaOfVideo(v);
  const ic = kindOf(v) === 'video' ? 'play' : linkKind(v.url).icon;
  return `<div class="ph" style="${areaStyle(a)}">${icon(ic)}</div>`;
}

export const mini = (v) => placeholder(v) + img(v);

export function courseOptions(selected, { inbox = true } = {}) {
  const groups = S.areas()
    .map((a) => {
      const cs = S.courses(a.id);
      if (!cs.length) return '';
      return `<optgroup label="${esc(a.name)}">${cs.map((c) => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>`;
    })
    .join('');
  return (inbox ? `<option value="__inbox" ${!selected || selected === '__inbox' ? 'selected' : ''}>Sin organizar</option>` : '') + groups;
}

function checkBtn(v) {
  return `<button class="check ${v.watchedAt ? 'on' : ''}" data-action="toggle-seen" data-id="${v.id}" title="${v.watchedAt ? 'Visto el ' + fmtDate(v.watchedAt) : 'Marcar como visto'}" ${edit() ? '' : 'disabled'}>${icon('check')}</button>`;
}

const seenBadge = (v) => (v.watchedAt ? `<span class="seen-badge" title="Visto el ${fmtDate(v.watchedAt)}">${icon('check')}</span>` : '');

function stepsPill(v) {
  const { n, d } = countSteps(v.steps);
  if (!n) return '';
  return `<span class="pill ${d === n ? 'ok' : ''}" title="Paso a paso">${icon('check-circle')} ${d}/${n}</span>`;
}

function footBits(v) {
  return [
    stepsPill(v),
    v.favorite ? `<span class="fav">${icon('heart')}</span>` : '',
    v.rating ? `<span class="stars-mini">${'★'.repeat(v.rating)}</span>` : '',
    v.resources.length ? `<span class="pill" title="Recursos">${icon('link')} ${v.resources.length}</span>` : '',
    v.notes ? `<span class="pill" title="Tiene notas">${icon('file')}</span>` : '',
    ...v.tags.slice(0, 2).map((t) => `<span class="tag">#${esc(t)}</span>`),
  ].join('');
}
export function videoCard(v, o = {}) {
  const c = S.course(v.courseId);
  const meta = [v.channel, o.showCourse && c ? c.name : v.platform].filter(Boolean).join(' · ');
  return `<article class="vcard ${v.watchedAt ? 'seen' : ''}" data-href="#/item/${v.id}" tabindex="0" role="link" ${edit() ? 'draggable="true"' : ''} data-drag="video" data-id="${v.id}">
    <div class="thumb">${mini(v)}${seenBadge(v)}
      ${o.index != null ? `<span class="idx">${o.index}</span>` : ''}
      ${v.duration ? `<span class="dur">${fmtDur(v.duration)}</span>` : ''}
    </div>
    <div class="vbody">
      <div class="vtitle">${esc(v.title || v.url)}</div>
      <div class="vmeta">${esc(meta)}</div>
      <div class="vfoot">${footBits(v)}</div>
      ${o.move && edit() ? moveSelect(v) : ''}
    </div>
  </article>`;
}

function videoRow(v, index) {
  return `<div class="vrow ${v.watchedAt ? 'seen' : ''}" data-href="#/item/${v.id}" tabindex="0" role="link" ${edit() ? 'draggable="true"' : ''} data-drag="video" data-id="${v.id}">
    <span class="num">${index}</span>
    <div class="mini">${mini(v)}</div>
    <div class="txt"><div class="t">${v.watchedAt ? icon('check', 'seen-i') : ''}${esc(v.title || v.url)}</div>
      <div class="s">${esc([v.channel, v.platform].filter(Boolean).join(' · '))}${v.watchedAt ? ` · visto ${fmtDate(v.watchedAt)}` : ''}</div></div>
    <div class="right">${footBits(v)}${v.duration ? `<span>${fmtDur(v.duration)}</span>` : ''}</div>
  </div>`;
}

export function pageRow(v, o = {}) {
  const k = linkKind(v.url);
  return `<div class="prow" data-href="#/item/${v.id}" tabindex="0" role="link" ${edit() ? 'draggable="true"' : ''} data-drag="page" data-id="${v.id}">
    <span class="picon k-${k.k}">${icon(k.icon)}${v.thumbnail ? img(v) : ''}</span>
    <div class="txt"><div class="t">${esc(v.title || hostOf(v.url))}</div>
      <div class="s">${esc(hostOf(v.url))}${v.resources.length ? ` · ${plural(v.resources.length, 'recurso', 'recursos')}` : ''}</div>
      ${o.move && edit() ? moveSelect(v) : ''}</div>
    <a class="btn-icon go" href="${esc(v.url)}" target="_blank" rel="noopener" title="Abrir página" data-action="opened" data-id="${v.id}">${icon('external')}</a>
  </div>`;
}

function moveSelect(v) {
  return `<button class="move-btn" data-action="move-menu" data-id="${v.id}">${icon('arrow')}<span>Mover a...</span>${icon('chev', 'down')}</button>`;
}

function courseCard(c) {
  const a = S.area(c.areaId);
  const st = S.stats(c.id);
  const thumbs = S.sequence(c.id).filter((v) => v.thumbnail && kindOf(v) === 'video').slice(0, 4);
  const pct = st.total ? Math.round((st.watched / st.total) * 100) : 0;
  return `<a class="ccard" href="#/course/${c.id}" style="${areaStyle(a)}" ${edit() ? 'draggable="true"' : ''} data-drag="course" data-id="${c.id}">
    <div class="mosaic m${thumbs.length}">${thumbs.length ? thumbs.map(img).join('') : `<div class="ph">${icon(a?.icon || 'folder')}</div>`}</div>
    <div class="cbody">
      <div class="ctitle">${c.pinned ? icon('pin') : ''}${esc(c.name)}</div>
      <div class="cmeta">${plural(st.total, 'elemento', 'elementos')}${st.total ? ` · ${st.watched} vistos` : ''}${st.dur ? ` · ${fmtDur(st.dur, true)}` : ''}</div>
      <div class="bar"><i style="width:${pct}%"></i></div>
    </div>
  </a>`;
}

const empty = (ic, title, text, btn = '') => `<div class="empty">${icon(ic)}<h3>${title}</h3><p>${text}</p>${btn}</div>`;
const addBtn = (label = 'Agregar enlace') => `<button class="btn primary edit-only" data-action="add">${icon('plus')} ${label}</button>`;

function splitKinds(list) {
  return { vids: list.filter((v) => kindOf(v) === 'video'), pages: list.filter((v) => kindOf(v) === 'page') };
}
// ---------- Barra lateral y barra superior ----------

export function sidebarHtml(r) {
  const on = (cond) => (cond ? 'on' : '');
  const inboxN = S.inbox().length;
  const areas = S.areas()
    .map((a) => {
      const cs = S.courses(a.id);
      const open = ui.expanded.has(a.id);
      const n = cs.reduce((s, c) => s + S.videos(c.id).length, 0);
      return `<div data-drop="area" data-id="${a.id}" style="${areaStyle(a)}">
        <a class="nav-item ${on(r.view === 'area' && r.id === a.id)}" href="#/area/${a.id}">
          <span class="chev ${open ? 'open' : ''}" data-action="toggle-area" data-id="${a.id}">${icon('chev')}</span>
          <span class="dot"></span><span>${esc(a.name)}</span><span class="count">${n || ''}</span>
        </a>
        ${open ? `<div class="side-courses">${cs.map((c) => `<a class="nav-sub ${on(r.id === c.id)}" href="#/course/${c.id}" data-drop="course" data-id="${c.id}"><span>${esc(c.name)}</span><small>${S.videos(c.id).length || ''}</small></a>`).join('') || '<span class="nav-sub" style="color:var(--text-3)">Sin cursos</span>'}</div>` : ''}
      </div>`;
    })
    .join('');
  const tags = S.allTags().slice(0, 40);
  // Temas en dos filas que se desplazan solas (se detienen al pasar el mouse).
  const tagLink = ([t]) => `<a href="#/tag/${encodeURIComponent(t)}" class="${r.view === 'tag' && r.id === t ? 'on' : ''}">#${esc(t)}</a>`;
  const tickRow = (list, rev) => {
    if (!list.length) return '';
    const items = list.map(tagLink).join('');
    // El contenido va dos veces para que la vuelta no se note. El desfase sale del reloj:
    // al cambiar de página la barra se redibuja y las filas siguen donde iban.
    const dur = Math.max(18, list.length * 4);
    const delay = -((Date.now() / 1000) % dur).toFixed(2);
    return `<div class="tk-row"><div class="tk-track ${rev ? 'rev' : ''}" style="--dur:${dur}s;animation-delay:${delay}s">${items}<span class="tk-copy" aria-hidden="true">${items}</span></div></div>`;
  };
  const ticker = tags.length
    ? `<div class="side-head">Temas <button data-action="search" title="Ver todos los temas" class="side-more">Ver todos</button></div>
       <div class="tag-ticker">${tags.length < 6 ? `<div class="tk-static">${tags.map(tagLink).join('')}</div>` : tickRow(tags.filter((_, i) => i % 2 === 0), false) + tickRow(tags.filter((_, i) => i % 2 === 1), true)}</div>`
    : '';
  const theme = LS.get('gl-theme', 'auto');
  const themeIcon = { auto: 'monitor', light: 'sun', dark: 'moon' }[theme];
  const themeName = { auto: 'automático', light: 'claro', dark: 'oscuro' }[theme];
  return `
    <button class="lib-switch" data-action="lib-menu" title="Cambiar de biblioteca" style="--c:${S.lib()?.color || '#9a948a'}">
      <span class="logo">${icon(S.lib()?.icon || 'book')}</span>
      <span class="lib-name"><small>Genial Learn</small>${esc(S.lib()?.name || 'Biblioteca')}</span>
      ${icon('chev', 'lib-chev')}
    </button>
    <button class="search-btn" data-action="search">${icon('search')} Buscar <kbd>Ctrl K</kbd></button>
    <a class="nav-item ${on(r.view === 'home')}" href="#/">${icon('search')} Inicio</a>
    <a class="nav-item ${on(r.view === 'library' || r.view === 'area')}" href="#/library">${icon('layers')} Biblioteca</a>
    <a class="nav-item ${on(r.view === 'inbox')}" href="#/inbox" data-drop="inbox">${icon('inbox')} Sin organizar <span class="count ${inboxN ? 'hot' : ''}">${inboxN || ''}</span></a>
    <a class="nav-item ${on(r.view === 'favorites')}" href="#/favorites">${icon('star')} Favoritos</a>
    <a class="nav-item ${on(r.view === 'recent')}" href="#/recent">${icon('clock')} Recientes</a>
    <a class="nav-item ${on(r.view === 'saved')}" href="#/saved">${icon('bookmark')} Guardados <span class="count">${savedCount() || ''}</span></a>
    <a class="nav-item ${on(r.view === 'cursitos')}" href="#/cursitos">${icon('guide')} Cursitos <span class="count">${cursitosCount() || ''}</span></a>
    <a class="nav-item ${on(r.view === 'resources')}" href="#/resources">${icon('link')} Recursos</a>
    <div class="side-head">Áreas <button class="edit-only" data-action="new-area" title="Nueva área">${icon('plus')}</button></div>
    ${areas}
    ${ticker}
    <div class="side-card edit-only">
      <span class="side-card-ic">${icon('plus')}</span>
      <strong>Guarda un video</strong>
      <span>Pega el enlace con Ctrl V en cualquier parte, o:</span>
      <button class="btn sm" data-action="add">Agregar enlace</button>
    </div>
    <div class="side-foot">
      <a class="btn-icon ${on(r.view === 'settings')}" href="#/settings" title="Ajustes">${icon('settings')}</a>
      <button class="btn-icon" data-action="theme" title="Tema ${themeName}">${icon(themeIcon)}</button>
      <span class="grow"></span>
    </div>`;
}

export function topbarHtml(crumbs) {
  const parts = crumbs.map((c, i) => (i < crumbs.length - 1 && c.href ? `<a href="${c.href}">${esc(c.label)}</a>${icon('chev')}` : `<span>${esc(c.label)}</span>`)).join('');
  const ro = !edit() ? `<button class="ro-chip" data-action="enter-pin">${icon('lock')}<span class="ro-l">Solo lectura · </span>Editar</button>` : '';
  return `<button class="btn-icon menu-btn" data-action="open-sidebar">${icon('menu')}</button>
    <nav class="crumbs">${parts}</nav><span class="grow"></span><span id="job-chip"></span>${ro}
    <button class="local-toggle ${S.hidingLocal() ? '' : 'on'}" data-action="toggle-local" role="switch" aria-checked="${S.hidingLocal() ? 'false' : 'true'}" title="${S.hidingLocal() ? 'Los videos de tus carpetas del PC están ocultos. Toca para mostrarlos.' : 'Toca para ocultar los videos de tus carpetas del PC.'}">${icon('folder')}<span class="add-label">Locales</span><i class="sw"></i></button>
    <button class="btn-icon" data-action="search" title="Buscar (Ctrl K)">${icon('search')}</button>
    <button class="btn studio-btn" data-action="toggle-studio" title="Abrir el Estudio: crea imágenes y voz mientras ves el tutorial">${icon('studio')}<span class="add-label">Estudio</span></button>
    <button class="btn primary edit-only" data-action="add" title="Agregar enlace (o pega con Ctrl V)">${icon('plus')}<span class="add-label">Agregar</span></button>`;
}

// ---------- Biblioteca y área ----------

function library(only) {
  const db = S.db();
  const all = db.videos;
  const inboxN = S.inbox().length;
  const chips = `<div class="chips"><a class="chip ${!only ? 'on' : ''}" href="#/library">Todas</a>${S.areas()
    .map((a) => `<a class="chip ${only?.id === a.id ? 'on' : ''}" href="#/area/${a.id}" style="${areaStyle(a)}"><span class="dot"></span>${esc(a.name)}</a>`)
    .join('')}</div>`;
  const inArea = (v) => !only || S.course(v.courseId)?.areaId === only.id;
  const resume = all.filter((v) => v.openedAt && inArea(v) && kindOf(v) === 'video' && !v.watchedAt).sort((a, b) => b.openedAt.localeCompare(a.openedAt)).slice(0, 4);
  const learned = all.filter((v) => v.watchedAt && inArea(v)).length;
  const areas = only ? [only] : S.areas();
  if (!areas.length) {
    return {
      title: S.lib()?.name || 'Biblioteca',
      crumbs: [{ label: S.lib()?.name || 'Biblioteca' }],
      html: `<div class="page-head"><div class="titles"><h1>${esc(S.lib()?.name || 'Biblioteca')}</h1><p>Biblioteca nueva. Sus áreas, cursos, temas y búsquedas están separados de las demás.</p></div></div>
        ${empty('layers', 'Crea tu primera área', 'Las áreas son los grandes grupos de esta biblioteca. Por ejemplo: Antiguo Testamento, Nuevo Testamento, Oración, Predicaciones.', `<button class="btn primary edit-only" data-action="new-area">${icon('plus')} Nueva área</button>`)}`,
    };
  }
  const blocks = areas
    .map((a) => {
      const cs = S.courses(a.id);
      const n = cs.reduce((s, c) => s + S.videos(c.id).length, 0);
      return `<section class="box area-box" style="${areaStyle(a)}">
        <div class="box-head"><span class="area-ic">${icon(a.icon || 'folder')}</span><div class="area-head-txt"><h2>${only ? 'Cursos' : `<a href="#/area/${a.id}">${esc(a.name)}</a>`}</h2><span class="muted">${cs.length} curso${cs.length === 1 ? '' : 's'} · ${n} elemento${n === 1 ? '' : 's'}${!only && a.description ? ' · ' + esc(a.description) : ''}</span></div><span class="grow"></span>
          <button class="btn sm edit-only" data-action="new-course" data-area="${a.id}">${icon('plus')} Curso</button></div>
        <div class="grid cgrid" data-sort="course" data-area="${a.id}">${cs.map(courseCard).join('')}<button class="ccard add edit-only" data-action="new-course" data-area="${a.id}">${icon('plus')} Nuevo curso</button></div>
      </section>`;
    })
    .join('');
  const head = only
    ? `<div class="page-head" style="${areaStyle(only)}"><div class="titles"><div class="eyebrow"><span class="dot"></span>Área</div><h1>${esc(only.name)}</h1>${only.description ? `<p>${esc(only.description)}</p>` : ''}</div>
       <div class="actions edit-only"><button class="btn" data-action="edit-area" data-id="${only.id}">${icon('pencil')} Editar área</button><button class="btn primary" data-action="new-course" data-area="${only.id}">${icon('plus')} Nuevo curso</button></div></div>`
    : `<div class="page-head"><div class="titles"><h1>${esc(S.lib()?.name || 'Biblioteca')}</h1><p>${plural(db.courses.length, 'curso', 'cursos')} · ${plural(all.length, 'elemento', 'elementos')} · ${learned} vistos</p></div></div>`;
  return {
    title: only ? only.name : 'Biblioteca',
    crumbs: only ? [{ label: S.lib()?.name || 'Biblioteca', href: '#/library' }, { label: only.name }] : [{ label: S.lib()?.name || 'Biblioteca' }],
    html: `${head}${chips}
      ${!only && inboxN ? `<div class="callout">${icon('inbox')}<span class="grow">Tienes <strong>${plural(inboxN, 'enlace', 'enlaces')}</strong> sin organizar.</span><a class="btn sm" href="#/inbox">Organizar</a></div>` : ''}
      ${blocks}`,
  };
}

// Todos los videos de un área, cada uno en su tarjeta, en el orden de sus cursos.
function areaVideos(a) {
  const vids = S.courses(a.id).flatMap((c) => S.sequence(c.id)).filter((v) => kindOf(v) === 'video');
  if (!vids.length) return '';
  return `<section class="box area-box" style="${areaStyle(a)}">
    <div class="box-head"><span class="area-ic">${icon('play')}</span><div class="area-head-txt"><h2>Videos</h2><span class="muted">${plural(vids.length, 'video', 'videos')} en ${esc(a.name)}</span></div></div>
    <div class="grid vgrid">${vids.map((v) => videoCard(v, { showCourse: true })).join('')}</div>
  </section>`;
}

export const views = {};
views.library = () => library(null);
views.area = (id) => (S.area(id) ? library(S.area(id)) : null);
// ---------- Curso ----------

views.course = (id) => {
  const c = S.course(id);
  if (!c) return null;
  const a = S.area(c.areaId);
  const st = S.stats(id);
  const all = S.videos(id);
  const { vids, pages } = splitKinds(all);
  const mode = courseView(id);
  const secIds = new Set(c.sections.map((s) => s.id));
  let n = 0;
  const block = (sid, list) =>
    mode === 'list'
      ? `<div class="vlist sortable" data-sort="video" data-section="${sid || ''}">${list.map((v) => videoRow(v, ++n)).join('')}</div>`
      : `<div class="grid vgrid sortable" data-sort="video" data-section="${sid || ''}">${list.map((v) => videoCard(v, { index: ++n })).join('')}</div>`;
  const loose = vids.filter((v) => !v.sectionId || !secIds.has(v.sectionId));
  const sections = c.sections
    .map((s) => {
      const list = vids.filter((v) => v.sectionId === s.id);
      return `<section class="box sec-box"><div class="box-head"><span class="sec-mark"></span><h2>${esc(s.name)}</h2><span class="muted">${plural(list.length, 'video', 'videos')}</span><span class="grow"></span>
        <button class="btn-icon edit-only" data-action="section-menu" data-id="${s.id}">${icon('more')}</button></div>${block(s.id, list)}</section>`;
    })
    .join('');
  const pct = st.total ? Math.round((st.watched / st.total) * 100) : 0;
  const body =
    all.length || c.sections.length
      ? `<section class="box sec-box ${loose.length ? '' : 'is-empty'}">${c.sections.length ? `<div class="box-head"><span class="sec-mark"></span><h2>Sin sección</h2><span class="muted">${plural(loose.length, 'video', 'videos')}</span></div>` : ''}${block(null, loose)}</section>
         ${sections}
         ${pages.length ? `<section class="box sec-box"><div class="box-head">${icon('web')}<h2>Páginas y herramientas</h2><span class="muted">${pages.length}</span></div><div class="plist sortable" data-sort="page">${pages.map((p) => pageRow(p)).join('')}</div></section>` : ''}`
      : empty('video', 'Este curso está vacío', 'Pega un enlace con <kbd>Ctrl V</kbd> en cualquier parte de esta página o usa el botón para agregar el primero.', addBtn());
  return {
    title: c.name,
    crumbs: [{ label: 'Biblioteca', href: '#/library' }, a ? { label: a.name, href: `#/area/${a.id}` } : null, { label: c.name }].filter(Boolean),
    html: `<div class="course-top" style="${areaStyle(a)}">
      <section class="box course-hero">
        <div class="titles">
          <div class="eyebrow"><span class="dot"></span><a href="#/area/${a?.id}">${esc(a?.name || '')}</a></div>
          <h1>${esc(c.name)}</h1>
          ${c.description ? `<p>${esc(c.description)}</p>` : ''}
        </div>
        <div class="actions">
          <div class="seg"><button class="${mode === 'grid' ? 'on' : ''}" data-action="course-mode" data-mode="grid" title="Cuadrícula">${icon('layers')}</button><button class="${mode === 'list' ? 'on' : ''}" data-action="course-mode" data-mode="list" title="Lista en orden">${icon('menu')}</button></div>
          <button class="btn edit-only" data-action="new-section">${icon('divider')} Sección</button>
          ${addBtn('Agregar')}
          <button class="btn-icon" data-action="course-menu" data-id="${c.id}">${icon('more')}</button>
        </div>
      </section>
      <div class="stat-grid course-stats">
        <div class="stat c-lav"><span class="ic">${icon('play')}</span><b>${vids.length}</b><span>Videos</span></div>
        <div class="stat c-lime"><span class="ic">${icon('check')}</span><b>${pct}%</b><span>${st.watched} de ${st.total} vistos</span></div>
        <div class="stat c-peach"><span class="ic">${icon('clock')}</span><b>${st.dur ? fmtDur(st.dur, true).replace(' min', 'm').replace(' h ', 'h ') : '0'}</b><span>De video</span></div>
        <div class="stat c-ink"><span class="ic">${icon('web')}</span><b>${pages.length}</b><span>Páginas</span></div>
      </div>
      </div>
      <div class="course-body" style="${areaStyle(a)}">${body}</div>`,
  };
};
// ---------- Detalle de un elemento ----------

// Caja de Geni en la página del video.
function geniBox() {
  return `<section class="panel geni-box"><header><h3 class="geni-box-title">${icon('sparkle')} Geni</h3><button class="link-btn" data-action="geni-ask-item">Preguntar</button></header>
    <div class="panel-body geni-actions">
      <button data-action="geni-task" data-task="summary">${icon('file')}<span>Resumen y pasos</span></button>
      <button data-action="geni-task" data-task="tags">${icon('tag')}<span>Temas</span></button>
      <button data-action="geni-task" data-task="extract">${icon('sparkle')}<span>Prompts y recursos</span></button>
    </div></section>`;
}

// Ruta para reproducir un archivo local desde el servidor.
export const mediaUrl = (p) => '/media?p=' + btoa(unescape(encodeURIComponent(p))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const SOURCE_LABEL = { 'youtube-auto': 'Subtítulos automáticos de YouTube', youtube: 'Subtítulos de YouTube', whisper: 'Transcrito con Whisper en tu PC' };
const JOB_LABEL = { queued: 'En cola para transcribir', running: 'Transcribiendo', translating: 'Traduciendo al español', pending: 'Pendiente de transcribir' };

function transcriptPanel(v) {
  if (kindOf(v) !== 'video' || !(v.localPath || youtubeId(v.url))) return '';
  const d = S.transcript(v.id);
  const job = S.jobOf(v.id);
  let body;
  let count = '';
  if (!d) body = '<p class="empty-line"><span class="spin"></span> Cargando...</p>';
  else if (d.status === 'ok' && !(job && JOB_LABEL[job.state])) {
    const showEs = Boolean(d.es) && !ui.transOrig;
    count = `${d.segments.length} fragmentos`;
    body = `<div class="tr-tools"><label class="tr-q">${icon('search')}<input data-tr-q placeholder="Buscar en lo que se dice..."></label>
        ${d.es ? `<div class="seg"><button class="${showEs ? 'on' : ''}" data-action="tr-lang" data-v="es">Español</button><button class="${showEs ? '' : 'on'}" data-action="tr-lang" data-v="orig">Original (${langName(d.lang)})</button></div>` : ''}</div>
      <div class="tr-list">${d.segments
        .map((s, i) => `<button class="tr-seg" data-action="seek" data-t="${Math.floor(s.s)}"><span class="tr-time">${fmtTime(s.s)}</span><span class="tr-text">${esc(showEs ? d.es[i] || s.t : s.t)}</span></button>`)
        .join('')}</div>
      <div class="tr-foot">${icon('check-circle')} ${SOURCE_LABEL[d.source] || 'Transcripción'}${d.es ? ' · traducido al español' : ''}${edit() ? ` · <button class="link-btn" data-action="tr-retry">Volver a transcribir</button>` : ''}</div>`;
  } else if (job && JOB_LABEL[job.state]) {
    const pct = job.state === 'running' && v.localPath ? Math.round((job.progress || 0) * 100) : null;
    body = `<div class="tr-wait"><span class="spin"></span><span>${JOB_LABEL[job.state]}${pct != null ? ` · ${pct}%` : ''}...</span></div>${pct != null ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ''}<p class="hint">Sigue en segundo plano; puedes seguir usando la app.</p>`;
  } else if (d.status === 'none') {
    body = `<p class="empty-line">${esc(d.reason || 'No hay transcripción')}.${v.localPath ? '' : ' Cuando agreguemos la descarga local, se podrá transcribir con Whisper.'}</p>${edit() ? '<button class="btn sm" data-action="tr-retry">Reintentar</button>' : ''}`;
  } else if (d.status === 'error' || job?.state === 'error') {
    body = `<p class="empty-line">No se pudo transcribir: ${esc(job?.error || d.error || 'error desconocido')}</p>${edit() ? '<button class="btn sm" data-action="tr-retry">Reintentar</button>' : ''}`;
  } else {
    body = `<div class="tr-wait"><span class="spin"></span><span>${JOB_LABEL.pending}...</span></div>`;
  }
  return `<section class="panel tr-panel"><header><h3>Transcripción</h3><span class="muted">${count}</span></header><div class="panel-body">${body}</div></section>`;
}

// Cuenta pasos y subtareas (todos los niveles).
export function countSteps(list) {
  let n = 0;
  let d = 0;
  for (const s of list || []) {
    // Solo cuentan las tareas finales; un paso con subtareas vale lo que valen sus hijos.
    if ((s.children || []).length) {
      const c = countSteps(s.children);
      n += c.n;
      d += c.d;
    } else {
      n++;
      if (s.done) d++;
    }
  }
  return { n, d };
}

// Nivel actual del paso a paso (como carpetas): ui.stepPath = ids desde la raíz.
export function stepLevel(v) {
  let list = v.steps;
  let node = null;
  const trail = [];
  for (const id of ui.stepPath || []) {
    const n = list.find((s) => s.id === id);
    if (!n) break;
    node = n;
    trail.push(n);
    list = n.children || (n.children = []);
  }
  return { node, list, trail };
}

// Texto del paso: se edita en un textarea; el resto del tiempo se muestra con los enlaces clicables.
export function stepText(s, ph = 'Escribe el paso...') {
  if (edit() && (ui.editStep === s.id || ui.focusStep === s.id || !s.text)) {
    return `<textarea class="step-in" rows="1" data-field="step" data-sid="${s.id}" placeholder="${ph}">${esc(s.text)}</textarea>`;
  }
  return `<div class="step-view" data-sid="${s.id}" data-ph="${esc(ph)}" ${edit() ? 'title="Clic para editar"' : ''}>${linkifyStep(s.text)}</div>`;
}

// Escapa el texto y vuelve clicables las URLs que tenga.
function linkifyStep(t) {
  return esc(t).replace(/https?:\/\/[^\s<]+/g, (u) => {
    const clean = u.replace(/[.,;:!?)\]]+$/, '');
    const href = clean.replace(/&amp;/g, '&');
    return `<a class="step-link" href="${clean}" target="_blank" rel="noopener">${icon('external')}${esc(shortLink(href))}</a>${u.slice(clean.length)}`;
  });
}

const shortLink = (u) => {
  try {
    const x = new URL(u);
    const s = x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? x.pathname : '');
    return s.length > 42 ? s.slice(0, 40) + '...' : s;
  } catch {
    return u;
  }
};

// Una fila: si tiene subtareas es una "carpeta" que se abre; si no, un paso con check.
function stepHtml(s, i) {
  const kids = s.children || [];
  const drag = edit() ? 'draggable="true"' : '';
  const time = s.t != null ? `<button class="ts" data-action="seek" data-t="${s.t}">${fmtTime(s.t)}</button>` : '';
  const text = (ph) => stepText(s, ph);
  const drop = `<button class="btn-icon" data-action="drop-step" data-sid="${s.id}" title="Quitar">${icon('x')}</button>`;
  if (kids.length) {
    const c = countSteps(kids);
    return `<li class="step-node" ${drag} data-drag="step" data-id="${s.id}">
      <div class="step step-folder ${c.d === c.n ? 'done' : ''}" data-action="step-open" data-sid="${s.id}" title="Abrir este paso">
        <button class="check ${c.d === c.n ? 'on' : ''}" data-action="toggle-step" data-sid="${s.id}" title="Marcar todo el paso" ${edit() ? '' : 'disabled'}>${icon('check')}</button>
        <span class="step-n">${i + 1}</span>
        ${time}
        ${text('Título del paso...')}
        <span class="group-progress ${c.d === c.n ? 'ok' : ''}">${c.d}/${c.n}</span>
        <span class="step-act edit-only"><button class="btn-icon" data-action="edit-step-title" data-sid="${s.id}" title="Editar título">${icon('pencil')}</button>${drop}</span>
        <span class="step-go">${icon('chev')}</span>
      </div>
    </li>`;
  }
  return `<li class="step-node" ${drag} data-drag="step" data-id="${s.id}">
    <div class="step ${s.done ? 'done' : ''}">
      <button class="check ${s.done ? 'on' : ''}" data-action="toggle-step" data-sid="${s.id}" ${edit() ? '' : 'disabled'}>${icon('check')}</button>
      <span class="step-n">${i + 1}</span>
      ${time}
      ${text('Escribe el paso...')}
      <span class="step-act edit-only">
        <button class="btn-icon" data-action="add-substep" data-sid="${s.id}" title="Agregar subtareas (lo vuelve carpeta)">${icon('plus')}</button>
        ${drop}
      </span>
    </div>
  </li>`;
}

// Panel completo del paso a paso, mostrando solo el nivel abierto.
function stepsPanel(v) {
  const { node, list, trail } = stepLevel(v);
  const c = countSteps(list);
  const head = node
    ? `<header class="steps-head-open">
        <button class="btn-icon" data-action="step-back" title="Volver">${icon('left')}</button>
        <div class="step-crumb"><small>${['Paso a paso', ...trail.slice(0, -1).map((t) => t.text || 'Sin título')].map((t, i) => `<button data-action="step-jump" data-depth="${i}">${esc(t)}</button>`).join(' › ')}</small>
        <h3>${esc(node.text || 'Sin título')}</h3></div>
        <span class="muted">${c.n ? `${c.d}/${c.n}` : ''}</span>
        ${edit() ? `<button class="link-btn" data-action="paste-steps">${icon('upload')} Pegar varios</button>` : ''}
      </header>`
    : `<header><h3>Paso a paso</h3><span class="muted">${c.n ? `${c.d}/${c.n}` : ''}</span>${edit() ? `<button class="link-btn" data-action="paste-steps">${icon('upload')} Pegar varios</button>` : ''}</header>`;
  return `<section class="panel steps-panel">
    ${head}
    <div class="panel-body">
      <ol class="steps sortable" data-sort="step" data-parent="${node ? node.id : ''}">${list.map((s, i) => stepHtml(s, i)).join('')}</ol>
      ${list.length ? '' : edit() ? `<div class="step step-ghost"><span class="check"></span><textarea class="step-in" rows="1" data-ghost="1" placeholder="${node ? 'Escribe la primera subtarea' : 'Escribe el primer paso'}"></textarea></div>` : '<p class="empty-line">Sin pasos.</p>'}
    </div>
  </section>`;
}

function resourceHtml(r) {
  const act = (a, ic, t) => `<button class="btn-icon" data-action="${a}" data-rid="${r.id}" title="${t}">${icon(ic)}</button>`;
  if (r.type === 'prompt') {
    return `<div class="prompt">
      <div class="prompt-head">${icon('sparkle', 'lead')}<input value="${esc(r.title || '')}" placeholder="Prompt sin título" data-field="res-title" data-rid="${r.id}" ${edit() ? '' : 'readonly'}>
        <button class="copy-btn" data-action="open-prompt" data-rid="${r.id}" title="Abrir el prompt completo para leerlo">${icon('eye')} Abrir</button>
        <button class="copy-btn" data-action="studio-use-prompt" data-rid="${r.id}" title="Llevar este prompt al Estudio para generar la imagen">${icon('studio')} Usar</button>
        <button class="copy-btn" data-action="copy-res" data-rid="${r.id}">${icon('copy')} Copiar</button>
        <span class="edit-only">${act('drop-res', 'trash', 'Eliminar')}</span></div>
      <textarea data-field="res-content" data-rid="${r.id}" placeholder="Escribe o pega el prompt aquí…" spellcheck="false" ${edit() ? '' : 'readonly'}>${esc(r.content || '')}</textarea>
    </div>`;
  }
  if (r.type === 'file') {
    const local = S.session().local;
    const name = r.path.split(/[\\/]/).filter(Boolean).pop() || r.path;
    return `<div class="res"><span class="res-ic">${icon(/\.\w{1,5}$/.test(r.path) ? 'file' : 'folder')}</span>
      ${local ? `<button class="res-main" data-action="open-file" data-rid="${r.id}" title="Abrir">` : '<div class="res-main">'}<span class="res-t">${esc(r.title || name)}</span><span class="res-s">${esc(r.path)}</span>${local ? '</button>' : '</div>'}
      <div class="res-act">${local ? act('reveal-file', 'folder', 'Mostrar en carpeta') : ''}${act('copy-res', 'copy', 'Copiar ruta')}<span class="edit-only">${act('res-cat', 'tag', 'Cambiar categoría')}${act('edit-res', 'pencil', 'Editar')}${act('drop-res', 'trash', 'Eliminar')}</span></div></div>`;
  }
  const k = linkKind(r.url);
  const yt = youtubeId(r.url);
  return `<div class="res"><span class="res-ic k-${k.k}">${yt ? `<img src="https://i.ytimg.com/vi/${yt}/mqdefault.jpg" alt="" loading="lazy">` : icon(k.icon)}</span>
    <a class="res-main" href="${esc(r.url)}" target="_blank" rel="noopener"><span class="res-t">${esc(r.title || cleanLink(r.url))}</span><span class="res-s">${esc(r.title ? cleanLink(r.url) : k.label === hostOf(r.url) ? '' : k.label)}</span></a>
    <div class="res-act">${act('copy-res', 'copy', 'Copiar enlace')}<span class="edit-only">${act('res-cat', 'tag', 'Cambiar categoría')}${act('edit-res', 'pencil', 'Editar')}${act('drop-res', 'trash', 'Eliminar')}</span></div></div>`;
}

// Recursos agrupados por categoría (apps de pago, GitHub, canales...).
export function groupedResources(list, wrap = (r) => resourceHtml(r)) {
  return RES_CATS.map((c) => {
    const rs = list.filter((r) => resCat(r) === c.k);
    if (!rs.length) return '';
    return `<div class="res-group"><div class="res-group-head">${icon(c.icon)}<span>${c.label}</span><span class="muted">${rs.length}</span></div><div class="res-list">${rs.map(wrap).join('')}</div></div>`;
  }).join('');
}

export { resourceHtml };

// Cuadros por categoría; al abrir uno se ve solo su contenido.
function resourceTiles(list) {
  const open = ui.resCat && list.some((r) => resCat(r) === ui.resCat) ? ui.resCat : null;
  if (open) {
    const c = catInfo(open);
    const rs = list.filter((r) => resCat(r) === open);
    return `<div class="res-open cat-${c.k}"><button class="link-btn" data-action="res-back">${icon('left')} Todos</button><span class="res-open-head"><span class="ti">${icon(c.icon)}</span>${c.label}<span class="muted">${rs.length}</span></span></div>
      <div class="res-list">${rs.map((r) => resourceHtml(r)).join('')}</div>`;
  }
  return `<div class="res-tiles">${RES_CATS.map((c) => {
    const n = list.filter((r) => resCat(r) === c.k).length;
    if (!n) return '';
    return `<button class="res-tile cat-${c.k}" data-action="res-open" data-cat="${c.k}"><span class="ti">${icon(c.icon)}</span><span class="tl">${c.label}</span><span class="tn">${n}</span></button>`;
  }).join('')}</div>`;
}

// Otros elementos que comparten temas, primero los que comparten más.
export function relatedTo(v, max = 8) {
  if (!v.tags.length) return [];
  return S.db()
    .videos.filter((x) => x.id !== v.id)
    .map((x) => ({ x, shared: x.tags.filter((t) => v.tags.includes(t)) }))
    .filter((r) => r.shared.length)
    .sort((a, b) => b.shared.length - a.shared.length || (b.x.createdAt || '').localeCompare(a.x.createdAt || ''))
    .slice(0, max);
}

// "https://www.instagram.com/koen.agi/?hl=es" -> "instagram.com/koen.agi"
function cleanLink(u) {
  try {
    const x = new URL(u);
    const p = x.pathname.replace(/\/+$/, '');
    const s = x.hostname.replace(/^www\./, '') + (p.length > 1 ? p : '');
    return s.length > 52 ? s.slice(0, 50) + '...' : s;
  } catch {
    return u;
  }
}

export function descLinks(v) {
  const have = new Set([urlKey(v.url), ...v.resources.filter((r) => r.url).map((r) => urlKey(r.url))]);
  return extractUrls(v.description).filter((u) => !have.has(urlKey(u)));
}
views.item = (id) => {
  const v = S.video(id);
  if (!v) return null;
  const c = S.course(v.courseId);
  const a = c && S.area(c.areaId);
  const isVideo = kindOf(v) === 'video';
  const seq = (c ? S.sequence(c.id) : S.inbox()).filter((x) => kindOf(x) === kindOf(v));
  const idx = seq.findIndex((x) => x.id === v.id);
  const prev = seq[idx - 1];
  const next = seq[idx + 1];
  const prompts = v.resources.filter((r) => r.type === 'prompt');
  const links = v.resources.filter((r) => r.type === 'link' || r.type === 'file');
  const images = v.resources.filter((r) => r.type === 'image');
  const dl = edit() ? descLinks(v) : [];
  const related = relatedTo(v);
  const stepCount = countSteps(v.steps);
  const tagList = S.allTags().map(([t]) => `<option value="${esc(t)}">`).join('');
  const host = v.platform || hostOf(v.url);
  const embed = Boolean(v.localPath || embedUrl(v.url));
  const progress = v.position && v.duration ? Math.min(100, Math.round((v.position / v.duration) * 100)) : 0;
  const notes = ui.notesEdit
    ? `<textarea class="notes-ta" data-field="notes" placeholder="De qué trata el video, en general. Puedes pegar el resumen de Gemini.&#10;Admite Markdown: # títulos, - listas, **negrita**. También capturas con Ctrl V.">${esc(v.notes)}</textarea>`
    : v.notes
      ? `<div class="md" data-dbl="notes">${md(v.notes)}</div>`
      : `<p class="empty-line">Sin resumen todavía.${edit() ? ' Pega aquí la descripción general del video (por ejemplo, el resumen de Gemini).' : ''}</p>`;
  const crumbs = [{ label: 'Biblioteca', href: '#/library' }];
  if (a) crumbs.push({ label: a.name, href: `#/area/${a.id}` });
  else crumbs.push({ label: 'Sin organizar', href: '#/inbox' });
  if (c) crumbs.push({ label: c.name, href: `#/course/${c.id}` });
  crumbs.push({ label: v.title || hostOf(v.url) });
  const nav = (x, cls, label, ic) =>
    x ? `<a class="${cls}" href="#/item/${x.id}">${cls ? '' : icon(ic)}<div><small>${label}</small><span>${esc(x.title || x.url)}</span></div>${cls ? icon(ic) : ''}</a>` : '<span class="spacer"></span>';

  return {
    title: v.title || hostOf(v.url),
    crumbs,
    html: `<div class="vp" style="${areaStyle(a)}">
      <div class="vp-main">
        ${ui.playing === v.id && embed
          ? `<div class="vp-player" data-keep="player-${v.id}">${
              v.localPath
                ? `<video src="${mediaUrl(v.localPath)}#t=${Math.floor(ui.playStart || 0)}" controls autoplay playsinline></video>`
                : `<iframe src="${esc(embedUrl(v.url, ui.playStart))}" title="Reproductor" allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`
            }</div>`
          : `<div class="vp-thumb thumb ${isVideo ? '' : 'page'}" data-action="${embed ? 'play-item' : 'open-item'}" title="${embed ? 'Reproducir aquí' : 'Abrir en ' + esc(host)}">
          ${mini(v)}<span class="play">${icon(isVideo ? 'play' : 'external')}</span>
          <span class="plat">${esc(host)}</span>
          ${v.duration ? `<span class="dur">${fmtDur(v.duration)}</span>` : ''}
          ${progress ? `<span class="vp-progress"><i style="width:${progress}%"></i></span>` : ''}
        </div>`}
        <div data-part="main-rest">
        <h1 class="vp-title">${esc(v.title || v.url)}</h1>
        ${v.titleOriginal ? `<div class="vp-trans">${icon('web')} Traducido del ${langName(v.lang)} · <button class="link-btn" data-action="toggle-original">${ui.showOriginal ? 'Ocultar original' : 'Ver original'}</button></div>${ui.showOriginal ? `<p class="vp-orig">${esc(v.titleOriginal)}</p>` : ''}` : ''}
        <div class="vp-meta">${[v.channel ? esc(v.channel) : '', `<a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(hostOf(v.url))} ↗</a>`, v.duration ? fmtDur(v.duration, true) : '', 'agregado ' + relDate(v.createdAt)].filter(Boolean).join(' · ')}</div>
        <div class="vp-bar">
          <span class="learned">${checkBtn(v)}${v.watchedAt ? `Visto el <input type="date" data-field="watchedAt" value="${v.watchedAt.slice(0, 10)}" ${edit() ? '' : 'disabled'}>` : 'Marcar como visto'}</span>
          <div class="stars" title="Qué tan útil fue">${[1, 2, 3, 4, 5].map((i) => `<button data-action="rate" data-v="${i}" class="${i <= v.rating ? 'on' : ''}" ${edit() ? '' : 'disabled'}>★</button>`).join('')}</div>
          <button class="btn-icon ${v.favorite ? 'on' : ''}" data-action="toggle-fav" title="Favorito" ${edit() ? '' : 'disabled'}>${icon('heart')}</button>
          <span class="grow"></span>
          <button class="btn sm" data-action="open-item">${icon('external')} Abrir</button>
          <button class="btn-icon" data-action="item-menu">${icon('more')}</button>
        </div>
        <div class="tags-edit">
          ${v.tags.map((t) => `<span class="tag"><a href="#/tag/${encodeURIComponent(t)}">#${esc(t)}</a><button class="edit-only" data-action="drop-tag" data-tag="${esc(t)}">${icon('x')}</button></span>`).join('')}
          <input class="edit-only" list="tag-list" placeholder="+ tema (flow, claude…)" data-enter="add-tag"><datalist id="tag-list">${tagList}</datalist>
        </div>
        <div class="vp-duo">
        ${stepsPanel(v)}
        <section class="panel caps-panel">
          <header><h3>Capturas</h3><span class="muted">${images.length || ''}</span><button class="link-btn edit-only" data-action="add-image">${icon('plus')} Subir</button></header>
          <div class="panel-body">
            ${images.length ? `<div class="imgs">${images.map((r) => `<div class="im" data-action="lightbox" data-src="${esc(r.src)}"><img src="${esc(r.src)}" alt="" loading="lazy"><button class="x edit-only" data-action="drop-res" data-rid="${r.id}">${icon('x')}</button></div>`).join('')}</div>` : '<p class="empty-line">Pega una captura con <kbd>Ctrl V</kbd> en esta página.</p>'}
          </div>
        </section>
        </div>
        ${transcriptPanel(v)}
        ${v.description ? `<details class="panel" ${ui.showOriginal ? 'open' : ''}><summary>${icon('chev')} Descripción del video</summary><div class="md">${md(ui.showOriginal && v.descriptionOriginal ? v.descriptionOriginal : v.description)}</div></details>` : ''}
      </div>
      </div>
      <aside class="vp-side" data-part="side">
        ${edit() && isVideo ? geniBox() : ''}
        <details class="panel sum-panel" ${ui.sumOpen === false ? '' : 'open'} data-sum>
          <summary><span class="sum-title">${icon('chev')} Resumen</span>${edit() ? `<button class="link-btn" data-action="toggle-notes">${ui.notesEdit ? `${icon('check')} Listo` : `${icon('pencil')} Editar`}</button>` : ''}</summary>
          <div class="panel-body">${notes}</div>
        </details>
        <section class="panel">
          <header><h3>Recursos</h3><span class="muted">${links.length || ''}</span><button class="link-btn edit-only" data-action="add-resource">${icon('plus')} Agregar</button></header>
          <div class="panel-body">
            ${links.length ? resourceTiles(links) : '<p class="empty-line">GitHub, Drive, apps, canales, archivos de tu PC…</p>'}
            ${dl.length ? `<button class="suggest" data-action="import-desc-links">${icon('link')} La descripción tiene ${plural(dl.length, 'enlace', 'enlaces')}. Elegir cuáles guardar</button>` : ''}
          </div>
        </section>
        <section class="panel">
          <header><h3>Prompts</h3><span class="muted">${prompts.length || ''}</span><button class="link-btn edit-only" data-action="add-prompt">${icon('plus')} Nuevo</button></header>
          <div class="panel-body">${prompts.map(resourceHtml).join('') || '<p class="empty-line">Guarda aquí los prompts del video para copiarlos y editarlos.</p>'}</div>
        </section>
        ${related.length ? `<section class="panel">
          <header><h3>Relacionados</h3><span class="muted">por temas en común</span></header>
          <div class="panel-body rel-list">${related.map(({ x, shared }) => `<a class="rel" href="#/item/${x.id}"><span class="mini">${mini(x)}</span><span class="txt"><span class="t">${esc(x.title || hostOf(x.url))}</span><span class="s">${esc(S.course(x.courseId)?.name || 'Sin organizar')} · ${shared.map((t) => '#' + esc(t)).join(' ')}</span></span></a>`).join('')}</div>
        </section>` : ''}
      </aside>
    </div>
    ${prev || next ? `<nav class="vp-nav" data-part="nav">${nav(prev, '', 'Anterior', 'left')}${nav(next, 'next', 'Siguiente', 'chev')}</nav>` : ''}`,
  };
};
// ---------- Listas ----------

function mixed(list, o = {}) {
  const { vids, pages } = splitKinds(list);
  return `${vids.length ? `<div class="grid vgrid">${vids.map((v) => videoCard(v, { showCourse: true, ...o })).join('')}</div>` : ''}
    ${pages.length ? `<div class="divider"><span class="name">Páginas y herramientas</span><span class="muted">${pages.length}</span><span class="line"></span></div><div class="plist">${pages.map((p) => pageRow(p, o)).join('')}</div>` : ''}`;
}

views.inbox = () => {
  const list = S.inbox();
  return {
    title: 'Sin organizar',
    crumbs: [{ label: 'Sin organizar' }],
    html: `<div class="page-head"><div class="titles"><h1>Sin organizar</h1><p>Lo que guardas sin elegir curso queda aquí. Muévelo con el selector o arrástralo a un curso de la barra lateral.</p></div><div class="actions">${list.length ? `<button class="btn edit-only" data-action="geni-organize">${icon('sparkle')} Geni, ayúdame a organizar</button>` : ''}${addBtn()}</div></div>
      ${list.length ? mixed(list, { move: true }) : empty('inbox', 'Todo en orden', 'Para guardar rápido mientras navegas, instala el botón <strong>+ Genial Learn</strong> en tu barra de favoritos (en Ajustes) o pega un enlace con <kbd>Ctrl V</kbd>.', `<a class="btn" href="#/settings">${icon('bookmark')} Instalar botón</a>`)}`,
  };
};

views.favorites = () => {
  const pinned = S.db().courses.filter((c) => c.pinned);
  const favs = S.db().videos.filter((v) => v.favorite).sort((a, b) => (b.rating || 0) - (a.rating || 0));
  return {
    title: 'Favoritos',
    crumbs: [{ label: 'Favoritos' }],
    html: `<div class="page-head"><div class="titles"><h1>Favoritos</h1><p>Cursos fijados y lo que marcaste con ♥.</p></div></div>
      ${pinned.length ? `<section class="block"><div class="block-head"><h2>Cursos fijados</h2></div><div class="grid cgrid">${pinned.map(courseCard).join('')}</div></section>` : ''}
      ${favs.length ? `<section class="block"><div class="block-head"><h2>Marcados con ♥</h2></div>${mixed(favs)}</section>` : ''}
      ${!pinned.length && !favs.length ? empty('star', 'Nada por aquí aún', 'Marca un video con ♥ o fija un curso desde su menú ⋯ para tenerlo a mano.') : ''}`,
  };
};

views.recent = () => {
  const all = S.db().videos;
  const opened = all.filter((v) => v.openedAt).sort((a, b) => b.openedAt.localeCompare(a.openedAt)).slice(0, 24);
  const added = [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 24);
  return {
    title: 'Recientes',
    crumbs: [{ label: 'Recientes' }],
    html: `<div class="page-head"><div class="titles"><h1>Recientes</h1></div></div>
      ${opened.length ? `<section class="block"><div class="block-head"><h2>Abiertos recientemente</h2></div>${mixed(opened)}</section>` : ''}
      ${added.length ? `<section class="block"><div class="block-head"><h2>Agregados recientemente</h2></div>${mixed(added)}</section>` : empty('clock', 'Aún no hay nada', 'Agrega tu primer enlace.', addBtn())}`,
  };
};

views.tag = (tag) => {
  const list = S.db().videos.filter((v) => v.tags.includes(tag));
  return {
    title: '#' + tag,
    crumbs: [{ label: 'Temas' }, { label: '#' + tag }],
    html: `<div class="page-head"><div class="titles"><div class="eyebrow">Tema</div><h1>#${esc(tag)}</h1><p>${plural(list.length, 'elemento', 'elementos')}</p></div>
      <div class="actions edit-only"><button class="btn" data-action="rename-tag" data-tag="${esc(tag)}">${icon('pencil')} Renombrar</button><button class="btn danger" data-action="untag-all" data-tag="${esc(tag)}">${icon('x')} Quitar de todos</button></div></div>
      ${list.length ? mixed(list) : empty('tag', 'Sin elementos', 'Ningún elemento tiene este tema.')}`,
  };
};
// ---------- Ajustes ----------

export function bookmarkletHref() {
  const js = `(function(){window.open('${location.origin}/#/add?u='+encodeURIComponent(location.href)+'&t='+encodeURIComponent(document.title),'genial-learn','width=760,height=820')})()`;
  return 'javascript:' + js;
}

views.settings = () => {
  const ses = S.session();
  const theme = LS.get('gl-theme', 'auto');
  const seg = (val, ic, label) => `<button class="${theme === val ? 'on' : ''}" data-action="set-theme" data-v="${val}">${icon(ic)} ${label}</button>`;
  const areaRows = S.areas()
    .map((a, i) => {
      const n = S.courses(a.id).length;
      return `<div class="area-row" style="${areaStyle(a)}"><span class="ic">${icon(a.icon || 'folder')}</span>
        <div class="txt"><div>${esc(a.name)}</div><div class="s">${plural(n, 'curso', 'cursos')}${a.description ? ' · ' + esc(a.description) : ''}</div></div>
        <span class="edit-only"><button class="btn-icon" data-action="area-up" data-id="${a.id}" ${i === 0 ? 'disabled' : ''} title="Subir">↑</button><button class="btn-icon" data-action="edit-area" data-id="${a.id}" title="Editar">${icon('pencil')}</button></span></div>`;
    })
    .join('');
  const urls = ses.lanUrls || [];
  const lan = urls.map((u) => `<div class="code-line"><span>${esc(u)}</span><button class="btn-icon" data-action="copy-text" data-text="${esc(u)}">${icon('copy')}</button></div>`).join('');
  const pinBtns = `<div class="actions"><button class="btn sm" data-action="set-pin">${icon('lock')} ${ses.pinSet ? 'Cambiar PIN' : 'Crear PIN'}</button>${ses.pinSet ? '<button class="btn sm danger" data-action="unset-pin">Quitar PIN</button>' : ''}</div>`;
  const phone = ses.local
    ? `<p>Con el celular conectado al mismo WiFi, abre una de estas direcciones. Si Windows pregunta por el firewall, permite el acceso en <strong>redes privadas</strong>.</p>
       ${lan || '<p class="hint">No se detectó una red WiFi.</p>'}
       <p style="margin-top:14px">Desde el celular solo se puede ver. Para editar desde allá se pide un PIN. Estado: <strong>${ses.pinSet ? 'PIN configurado' : 'sin PIN'}</strong>.</p>
       ${pinBtns}`
    : `<p>Estás conectado desde otro dispositivo. ${S.canEdit() ? 'Puedes editar con tu PIN.' : 'Solo lectura.'}</p>`;
  return {
    title: 'Ajustes',
    crumbs: [{ label: 'Ajustes' }],
    html: `<div class="settings">
      <div class="page-head"><div class="titles"><h1>Ajustes</h1></div></div>
      <section class="set-sec edit-only" id="geni-settings"><p class="hint">Cargando Geni...</p></section>
      <section class="set-sec edit-only" id="studio-settings"><p class="hint">Cargando el Estudio...</p></section>
      <section class="set-sec"><h2>Apariencia</h2><p>El modo automático sigue el tema de Windows.</p>
        <div class="seg">${seg('auto', 'monitor', 'Automático')}${seg('light', 'sun', 'Crema')}${seg('dark', 'moon', 'Oscuro')}</div>
        <p style="margin:18px 0 8px">Fondo</p>
        <div class="seg">${[['dots', 'Puntos'], ['grain', 'Grano'], ['scan', 'Líneas CRT'], ['off', 'Liso']].map(([k, l]) => `<button class="${LS.get('gl-bg', 'dots') === k ? 'on' : ''}" data-action="set-bg" data-v="${k}">${l}</button>`).join('')}</div></section>
      <section class="set-sec"><h2>Reproductor</h2><p>Los videos de YouTube se ven dentro de la plataforma en español: si el video tiene audio doblado, YouTube lo usa según tu cuenta y lo puedes cambiar en ⚙ › Pista de audio.</p>
        <p style="margin:0 0 8px">Subtítulos en español al reproducir</p>
        <div class="seg"><button class="${LS.get('gl-subs', false) ? 'on' : ''}" data-action="set-subs" data-v="on">Siempre</button><button class="${LS.get('gl-subs', false) ? '' : 'on'}" data-action="set-subs" data-v="off">Solo si los activo</button></div></section>
      ${ses.local ? `<section class="set-sec edit-only"><h2>Carpetas de videos</h2>
        <p>Los videos de estas carpetas (y sus subcarpetas) aparecen solos en <strong>Sin organizar</strong>, o en el curso que se llame igual que su subcarpeta. Se transcriben con Whisper en tu PC.</p>
        ${ui.folders == null ? '<p class="hint">Cargando...</p>' : ui.folders.length ? ui.folders.map((f, i) => `<div class="code-line"><span>${esc(f)}</span><button class="btn-icon" data-action="drop-folder" data-i="${i}" title="Quitar">${icon('x')}</button></div>`).join('') : '<p class="hint">Todavía no hay carpetas.</p>'}
        <div class="actions" style="margin-top:10px"><button class="btn sm" data-action="add-folder">${icon('plus')} Agregar carpeta</button>${ui.folders?.length ? `<button class="btn sm" data-action="scan-now">${icon('search')} Buscar videos nuevos</button>` : ''}</div>
      </section>` : ''}
      <section class="set-sec edit-only"><h2>Guardar rápido desde el navegador</h2>
        <p>Arrastra este botón a tu barra de favoritos. Cuando estés viendo un video (o cualquier página), haz clic en él y se abre Genial Learn listo para guardarlo. Así vas cerrando pestañas una por una sin copiar enlaces.</p>
        <a class="bookmarklet" href="${esc(bookmarkletHref())}" data-action="bookmarklet-help" title="Arrástrame a la barra de favoritos">${icon('plus')} Genial Learn</a>
        <ol class="steps-help"><li>Muestra la barra de favoritos con <kbd>Ctrl Shift B</kbd>.</li><li>Arrastra el botón negro hasta la barra.</li><li>Funciona mientras Genial Learn esté abierto en este PC.</li></ol></section>
      <section class="set-sec edit-only"><h2>Importar favoritos del navegador</h2>
        <p>En Chrome o Edge: menú › Favoritos › Administrador de favoritos › menú de tres puntos › <strong>Exportar favoritos</strong>. Luego elige ese archivo aquí. Los videos de YouTube se importan solos; del resto eliges cuáles traer.</p>
        <button class="btn" data-action="import-bookmarks">${icon('upload')} Elegir archivo de favoritos (.html)</button></section>
      <section class="set-sec"><h2>Áreas</h2><p>Son los filtros principales de tu biblioteca.</p>
        ${areaRows}
        <div class="add-row edit-only"><button class="btn sm" data-action="new-area">${icon('plus')} Nueva área</button></div></section>
      <section class="set-sec"><h2>Copias y exportación</h2>
        <p>Cada vez que abres el programa se guarda una copia en <code>data/backups</code> (las últimas 10).</p>
        <div class="actions">
          <button class="btn" data-action="export-json">${icon('download')} Exportar todo (JSON)</button>
          <button class="btn" data-action="export-md">${icon('download')} Exportar todo (Markdown)</button>
          <button class="btn edit-only" data-action="import-json">${icon('upload')} Importar JSON</button>
          ${ses.local ? `<button class="btn" data-action="open-data-dir">${icon('folder')} Abrir carpeta de datos</button>` : ''}
        </div></section>
      <section class="set-sec"><h2>Abrir desde el celular</h2>${phone}</section>
    </div>`,
  };
};

// ---------- Todos los recursos de la biblioteca ----------

views.resources = (cat) => {
  const rows = [];
  for (const v of S.db().videos) for (const r of v.resources) if (r.type === 'link' || r.type === 'file') rows.push({ v, r, cat: resCat(r) });
  const counts = Object.fromEntries(RES_CATS.map((c) => [c.k, rows.filter((x) => x.cat === c.k).length]));
  const shown = cat ? rows.filter((x) => x.cat === cat) : rows;
  const chips = `<div class="chips"><a class="chip ${!cat ? 'on' : ''}" href="#/resources">Todos <span class="muted">${rows.length}</span></a>${RES_CATS.filter((c) => counts[c.k])
    .map((c) => `<a class="chip ${cat === c.k ? 'on' : ''}" href="#/resources/${c.k}">${icon(c.icon)} ${c.label} <span class="muted">${counts[c.k]}</span></a>`)
    .join('')}</div>`;
  const row = ({ v, r }) => `<div data-vid="${v.id}">${resourceHtml(r).replace('</span></a>', `</span><span class="res-from">de: ${esc(v.title || hostOf(v.url))}</span></a>`)}</div>`;
  const tiles = `<div class="res-tiles big">${RES_CATS.filter((c) => counts[c.k])
    .map((c) => `<a class="res-tile cat-${c.k}" href="#/resources/${c.k}"><span class="ti">${icon(c.icon)}</span><span class="tl">${c.label}</span><span class="tn">${counts[c.k]}</span></a>`)
    .join('')}</div>`;
  const body = shown.length && !cat
    ? tiles
    : shown.length
    ? cat
      ? `<div class="panel"><div class="panel-body res-list">${shown.map(row).join('')}</div></div>`
      : `<div class="panel"><div class="panel-body">${groupedResources(shown.map((x) => ({ ...x.r, __v: x.v })), (r) => row({ v: r.__v, r }))}</div></div>`
    : `<div class="empty">${icon('link')}<h3>Sin recursos todavía</h3><p>Los enlaces que guardes en cada video (GitHub, Drive, apps, canales) aparecen aquí agrupados.</p></div>`;
  return {
    title: 'Recursos',
    crumbs: [{ label: 'Recursos' }, cat ? { label: catInfo(cat).label } : null].filter(Boolean),
    html: `<div class="page-head"><div class="titles"><h1>${cat ? esc(catInfo(cat).label) : 'Recursos'}</h1><p>${cat ? `<a class="link-btn" href="#/resources" style="margin-left:-7px">${icon('left')} Todas las categorías</a>` : 'Todos los enlaces y archivos guardados en los videos de esta biblioteca, por categoría.'}</p></div></div>${cat ? chips : ''}<div class="res-page">${body}</div>`,
  };
};

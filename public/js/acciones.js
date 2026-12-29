// Qué hace cada botón: data-action="nombre" ejecuta A[nombre].
import { $, $$, uid, esc, LS, today, youtubeId, hostOf, timeUrl, icon, RES_CATS, autoCat, resCat, embedUrl } from './util.js';
import * as S from './store.js';
import { toast, copyText, openModal, confirmModal, formModal, openMenu, lightbox, pickFiles } from './ui.js';
import { ui, kindOf, sidebarHtml, stepLevel, descLinks } from './views.js';
import * as F from './features.js';
import { openGeni, runTask, organizeInbox } from './geni.js';
import { toggleStudio, usePrompt } from './studio.js';
import { route, render, go, curItem, itemFor, resFor, requireEdit, save } from './nucleo.js';
import { transAsked, ensureTranscript, pollJobs } from './transcripcion.js';
import { scanAll } from './carpetas.js';
import { playItem, openUrl, ytCommand } from './reproductor.js';
import { findStep, newStep, startEditStep } from './pasos.js';
import { switchLibrary, libraryForm, areaForm, courseForm, resourceForm, uploadImages, moveMenu } from './formularios.js';
import { applyBg, setTheme } from './apariencia.js';

// ---------- Acciones (data-action) ----------

export const A = {
  search: (el) => F.openSearch(el.dataset.q || ''),
  add: () => F.openAddModal(),
  'open-sidebar': () => $('#app').classList.add('side-open'),
  'close-sidebar': () => $('#app').classList.remove('side-open'),
  theme: () => {
    const order = ['auto', 'light', 'dark'];
    setTheme(order[(order.indexOf(LS.get('gl-theme', 'auto')) + 1) % 3]);
  },
  'set-theme': (el) => setTheme(el.dataset.v),
  'set-subs': (el) => {
    LS.set('gl-subs', el.dataset.v === 'on');
    render();
  },
  'set-bg': (el) => {
    LS.set('gl-bg', el.dataset.v);
    applyBg();
    render();
  },
  'toggle-area': (el, e) => {
    e.preventDefault();
    const id = el.dataset.id;
    ui.expanded.has(id) ? ui.expanded.delete(id) : ui.expanded.add(id);
    LS.set('gl-expanded', [...ui.expanded]);
    $('#sidebar').innerHTML = sidebarHtml(route());
  },
  'bookmarklet-help': (el, e) => {
    e.preventDefault();
    toast('Arrastra el botón a tu barra de favoritos (no le hagas clic aquí).');
  },
  'enter-pin': async () => {
    const data = await formModal({ title: 'Ingresar PIN para editar', ok: 'Entrar', fields: [{ name: 'pin', label: 'PIN', type: 'password', inputmode: 'numeric', required: true, autofocus: true }] });
    if (!data) return;
    try {
      await S.api('/api/pin/verify', { method: 'POST', body: { pin: data.pin } });
      sessionStorage.setItem('gl-pin', data.pin);
      await S.loadSession();
      toast('Modo edición activado');
      render();
    } catch (e) {
      toast(e.message, 'error');
    }
  },

  // Bibliotecas
  'lib-menu': (el) => {
    const cur = S.lib();
    const items = [
      { header: 'Bibliotecas' },
      ...S.libs().map((l) => ({ label: l.name + (l.id === cur.id ? '  (abierta)' : ''), icon: l.icon || 'book', run: () => l.id !== cur.id && switchLibrary(l.id) })),
    ];
    if (S.canEdit() && S.session().local) {
      items.push('-', { label: 'Nueva biblioteca', icon: 'plus', run: () => libraryForm(null) }, { label: 'Editar "' + cur.name + '"', icon: 'pencil', run: () => libraryForm(cur) });
    }
    openMenu(el, items);
  },

  // Áreas
  'new-area': () => requireEdit() && areaForm(null),
  'edit-area': (el) => requireEdit() && areaForm(S.area(el.dataset.id)),
  'area-up': (el) => {
    const list = S.areas();
    const i = list.findIndex((a) => a.id === el.dataset.id);
    if (i < 1) return;
    [list[i - 1], list[i]] = [list[i], list[i - 1]];
    list.forEach((a, n) => (a.order = n));
    save();
  },

  // Cursos
  'new-course': (el) => requireEdit() && courseForm(null, el.dataset.area),
  'course-mode': (el) => {
    LS.set('gl-view-' + route().id, el.dataset.mode);
    render();
  },
  'course-menu': (el) => {
    const c = S.course(el.dataset.id);
    const items = [{ label: 'Exportar a Markdown', icon: 'download', run: () => F.exportCourseMd(c) }];
    if (S.canEdit()) {
      items.unshift(
        { label: 'Editar curso', icon: 'pencil', run: () => courseForm(c) },
        { label: c.pinned ? 'Quitar de favoritos' : 'Fijar en favoritos', icon: 'pin', run: () => ((c.pinned = !c.pinned), save()) },
        '-'
      );
      items.push('-', {
        label: 'Eliminar curso',
        icon: 'trash',
        danger: true,
        run: async () => {
          const n = S.allVideos().filter((v) => v.courseId === c.id).length; // también los locales ocultos
          if (!(await confirmModal(`Se eliminará <strong>${esc(c.name)}</strong>${n ? ` y sus ${n} elementos` : ''}. Antes se guarda una copia en data/backups.`))) return;
          const areaId = c.areaId;
          S.dropCourse(c.id);
          S.commit();
          go('#/area/' + areaId);
        },
      });
    }
    openMenu(el, items);
  },
  'new-section': async () => {
    const c = S.course(route().id);
    const data = await formModal({ title: 'Nueva sección', ok: 'Crear', fields: [{ name: 'name', label: 'Nombre', required: true, autofocus: true, placeholder: 'Ej. Wordpress, Antigravity, Videos...' }] });
    if (!data) return;
    c.sections.push({ id: uid(), name: data.name.trim() });
    save();
    toast('Arrastra videos a la nueva sección');
  },
  'section-menu': (el) => {
    const c = S.course(route().id);
    const s = c.sections.find((x) => x.id === el.dataset.id);
    const i = c.sections.indexOf(s);
    openMenu(el, [
      {
        label: 'Renombrar',
        icon: 'pencil',
        run: async () => {
          const d = await formModal({ title: 'Renombrar sección', fields: [{ name: 'name', label: 'Nombre', value: s.name, required: true, autofocus: true }] });
          if (d) (s.name = d.name.trim()), save();
        },
      },
      i > 0 && { label: 'Subir', icon: 'left', run: () => (c.sections.splice(i, 1), c.sections.splice(i - 1, 0, s), save()) },
      i < c.sections.length - 1 && { label: 'Bajar', icon: 'chev', run: () => (c.sections.splice(i, 1), c.sections.splice(i + 1, 0, s), save()) },
      '-',
      {
        label: 'Quitar sección (los videos se quedan)',
        icon: 'x',
        danger: true,
        run: () => {
          S.videos(c.id).forEach((v) => v.sectionId === s.id && (v.sectionId = null));
          c.sections = c.sections.filter((x) => x.id !== s.id);
          save();
        },
      },
    ].filter(Boolean));
  },

  // Elementos
  'open-item': () => openUrl(curItem()),
  'play-item': () => playItem(curItem()),
  opened: (el) => {
    const v = S.video(el.dataset.id);
    if (v) (v.openedAt = new Date().toISOString()), S.canEdit() && S.commit();
  },
  seek: (el) => {
    const v = curItem();
    if (!v) return;
    const t = Number(el.dataset.t);
    if (!v.localPath && !embedUrl(v.url)) return openUrl(v, timeUrl(v.url, t));
    const vid = $('.vp-player video');
    const frame = $('.vp-player iframe');
    if (vid) {
      vid.currentTime = t;
      vid.play();
    } else if (frame && youtubeId(v.url)) {
      ytCommand(frame, 'seekTo', [t, true]);
      ytCommand(frame, 'playVideo');
    } else playItem(v, t);
    $('.vp-player, .vp-thumb')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  'toggle-seen': (el) => {
    if (!requireEdit()) return;
    const v = S.video(el.dataset.id);
    v.watchedAt = v.watchedAt ? null : today();
    save();
  },
  'toggle-fav': () => {
    const v = curItem();
    v.favorite = !v.favorite;
    save();
  },
  rate: (el) => {
    const v = curItem();
    const n = Number(el.dataset.v);
    v.rating = v.rating === n ? 0 : n;
    save();
  },
  'geni-task': (el) => runTask(curItem(), el.dataset.task),
  'geni-ask-item': () => openGeni(),
  'geni-organize': () => organizeInbox(),
  'res-open': (el) => {
    ui.resCat = el.dataset.cat;
    render();
  },
  'res-back': () => {
    ui.resCat = null;
    render();
  },
  'tr-lang': (el) => {
    ui.transOrig = el.dataset.v === 'orig';
    render();
  },
  'tr-retry': async () => {
    const v = curItem();
    await S.retranscribe(v.id);
    transAsked.delete(v.id);
    toast('En cola para transcribir');
    pollJobs();
    ensureTranscript(v.id);
  },
  'add-folder': async () => {
    const d = await formModal({
      title: 'Agregar carpeta de videos',
      ok: 'Agregar',
      fields: [{ name: 'path', label: 'Ruta de la carpeta', required: true, autofocus: true, placeholder: 'Ej. D:/Cursos/Motion', hint: 'En el Explorador: clic en la barra de dirección de la carpeta, copia la ruta y pégala aquí.' }],
    });
    if (!d) return;
    try {
      const r = await S.saveFolders([...(ui.folders || []), d.path.trim().replace(/^"+|"+$/g, '')]);
      ui.folders = r.folders;
      render();
      toast('Carpeta agregada. Buscando videos...');
      scanAll(true);
    } catch (e) {
      toast(e.message, 'error');
    }
  },
  'drop-folder': async (el) => {
    const list = [...ui.folders];
    list.splice(Number(el.dataset.i), 1);
    const r = await S.saveFolders(list);
    ui.folders = r.folders;
    render();
    toast('Carpeta quitada. Los videos ya agregados se conservan.');
  },
  'scan-now': () => scanAll(true),
  'toggle-original': () => {
    ui.showOriginal = !ui.showOriginal;
    render();
  },
  'toggle-notes': () => {
    ui.notesEdit = !ui.notesEdit;
    render();
    if (ui.notesEdit) $('.notes-ta')?.focus();
  },
  'item-menu': (el) => {
    const v = curItem();
    const items = [
      { label: 'Copiar enlace', icon: 'copy', run: () => copyText(v.url) },
      { label: 'Abrir en el navegador', icon: 'external', run: () => openUrl(v) },
    ];
    if (S.canEdit()) {
      items.push(
        '-',
        {
          label: 'Editar título y enlace',
          icon: 'pencil',
          run: async () => {
            const d = await formModal({
              title: 'Editar',
              fields: [
                { name: 'title', label: 'Título', value: v.title, required: true },
                { name: 'url', label: 'Enlace', value: v.url, required: true },
                { name: 'channel', label: 'Canal / autor', value: v.channel },
                { name: 'kind', label: 'Tipo', type: 'select', value: kindOf(v), options: [{ value: 'video', label: 'Video' }, { value: 'page', label: 'Página o herramienta' }] },
              ],
            });
            if (d) Object.assign(v, d), save();
          },
        },
        {
          label: 'Mover a otro curso',
          icon: 'arrow',
          run: () => moveMenu(el, v),
        },
        {
          label: 'Volver a buscar miniatura y datos',
          icon: 'image',
          run: async () => {
            toast('Buscando...');
            const m = await S.api('/api/meta?url=' + encodeURIComponent(v.url)).catch(() => null);
            if (!m) return toast('No se pudo obtener información de ese enlace.', 'error');
            for (const k of ['thumbnail', 'thumbnailRemote', 'duration', 'description', 'channel']) if (m[k]) v[k] = m[k];
            save();
          },
        },
        '-',
        {
          label: 'Eliminar',
          icon: 'trash',
          danger: true,
          run: async () => {
            if (!(await confirmModal(`Se eliminará <strong>${esc(v.title || v.url)}</strong> con su resumen, pasos y recursos.`))) return;
            const back = v.courseId ? '#/course/' + v.courseId : '#/inbox';
            S.dropVideo(v.id);
            S.commit();
            go(back);
          },
        }
      );
    }
    openMenu(el, items);
  },

  // Temas
  'add-tag': (el) => {
    const v = curItem();
    const tags = el.value.split(',').map(F.cleanTag).filter(Boolean);
    for (const t of tags) if (!v.tags.includes(t)) v.tags.push(t);
    el.value = '';
    save();
    $('.tags-edit input')?.focus();
  },
  'drop-tag': (el) => {
    const v = curItem();
    v.tags = v.tags.filter((t) => t !== el.dataset.tag);
    save();
  },
  'rename-tag': async (el) => {
    const old = el.dataset.tag;
    const d = await formModal({ title: 'Renombrar tema', fields: [{ name: 'name', label: 'Nuevo nombre', value: old, required: true, autofocus: true }] });
    if (!d) return;
    const name = F.cleanTag(d.name);
    if (!name) return toast('Escribe un nombre con letras o números.', 'error');
    for (const v of S.allVideos()) if (v.tags.includes(old)) v.tags = [...new Set(v.tags.map((t) => (t === old ? name : t)))];
    S.commit();
    go('#/tag/' + encodeURIComponent(name));
  },
  'untag-all': async (el) => {
    const t = el.dataset.tag;
    if (!(await confirmModal(`Se quitará <strong>#${esc(t)}</strong> de todos los elementos.`, { ok: 'Quitar' }))) return;
    for (const v of S.allVideos()) v.tags = v.tags.filter((x) => x !== t);
    S.commit();
    go('#/');
  },

  // Paso a paso
  'add-step': (el) => {
    const v = curItem();
    const lines = el.value.split('\n').map((l) => l.trim()).filter(Boolean);
    stepLevel(v).list.push(...parseStepTree(lines.join('\n')));
    el.value = '';
    save();
    $('.add-step')?.focus();
  },
  // En un paso con subtareas, el check marca (o desmarca) todo lo que tiene dentro.
  'toggle-step': (el) => {
    const f = findStep(curItem().steps, el.dataset.sid);
    const kids = f.s.children || [];
    if (kids.length) {
      const all = (list) => list.every((s) => ((s.children || []).length ? all(s.children) : s.done));
      const set = (list, val) => list.forEach((s) => ((s.done = val), set(s.children || [], val)));
      const val = !all(kids);
      f.s.done = val;
      set(kids, val);
    } else f.s.done = !f.s.done;
    save();
  },
  'drop-step': (el) => {
    const f = findStep(curItem().steps, el.dataset.sid);
    f.list.splice(f.i, 1);
    save();
  },
  // Crea una subtarea y entra al paso (ahora es carpeta) para escribirla.
  'add-substep': (el) => {
    const f = findStep(curItem().steps, el.dataset.sid);
    const n = newStep();
    (f.s.children ||= []).push(n);
    ui.stepPath = [...(ui.stepPath || []), f.s.id];
    ui.focusStep = n.id;
    save();
  },
  'edit-step-title': (el) => {
    const view = el.closest('.step').querySelector('.step-view');
    if (view) startEditStep(view);
  },
  'step-open': (el, e) => {
    if (e.target.closest('textarea, .step-link')) return;
    ui.stepPath = [...(ui.stepPath || []), el.dataset.sid];
    render();
  },
  'step-back': () => {
    ui.stepPath = (ui.stepPath || []).slice(0, -1);
    render();
  },
  'step-jump': (el) => {
    ui.stepPath = (ui.stepPath || []).slice(0, Number(el.dataset.depth));
    render();
  },
  'paste-steps': async () => {
    const d = await formModal({
      title: 'Pegar paso a paso',
      ok: 'Agregar pasos',
      wide: true,
      fields: [{ name: 'text', label: 'Una línea por paso', type: 'textarea', rows: 10, required: true, placeholder: '1. Instalar Claude Desktop\n2. (02:34) Configurar la carpeta del proyecto\n   - Crear la carpeta\n   - Copiar los archivos de estilo\n3. Agregar las API keys de ElevenLabs y Kie', hint: 'Se quitan los números y viñetas solos. Las líneas con sangría quedan como subtareas del paso anterior. Si una línea empieza con un minuto (02:34) queda enlazada al video.' }],
    });
    if (!d) return;
    const v = curItem();
    stepLevel(v).list.push(...parseStepTree(d.text));
    save();
  },

  // Recursos
  'add-prompt': () => {
    const v = curItem();
    const r = { id: uid(), type: 'prompt', title: '', content: '' };
    v.resources.push(r);
    save();
    $(`.prompt textarea[data-rid="${r.id}"]`)?.focus();
  },
  'add-resource': (el) => {
    const v = curItem();
    openMenu(el, [
      { label: 'Enlace (GitHub, Drive, Notion...)', icon: 'link', run: () => resourceForm(v, null) },
      { label: 'Archivo o carpeta de este PC', icon: 'folder', run: () => resourceForm(v, null, 'file') },
    ]);
  },
  'add-image': async () => {
    const v = curItem();
    const files = await pickFiles('image/*');
    if (!files.length) return;
    await uploadImages(files, v);
    save();
  },
  'res-cat': (el) => {
    const r = resFor(el);
    openMenu(el, [
      { header: 'Categoría' },
      ...RES_CATS.map((c) => ({ label: c.label + (resCat(r) === c.k ? '  (actual)' : ''), icon: c.icon, run: () => ((r.cat = c.k), save(), toast('Movido a ' + c.label)) })),
    ]);
  },
  'open-file': async (el) => {
    const r = resFor(el);
    const res = await S.api('/api/open', { method: 'POST', body: { path: r.path } }).catch((e) => ({ error: e.message }));
    if (!res.ok) toast(res.error || 'No se pudo abrir', 'error');
  },
  'reveal-file': async (el) => {
    const r = resFor(el);
    const res = await S.api('/api/open', { method: 'POST', body: { path: r.path, reveal: true } }).catch((e) => ({ error: e.message }));
    if (!res.ok) toast(res.error || 'No se pudo abrir', 'error');
  },
  'toggle-studio': () => toggleStudio(),
  'toggle-local': () => {
    S.setHideLocal(!S.hidingLocal());
    toast(S.hidingLocal() ? 'Ocultando los videos de tus carpetas' : 'Mostrando también los videos de tus carpetas');
    render();
  },
  'studio-use-prompt': (el) => usePrompt(el.dataset.rid),
  // Prompt completo en una ventana, para leerlo cómodo (con copiar y llevar al Estudio).
  'open-prompt': (el) => {
    const r = resFor(el);
    if (!r) return;
    const text = r.content || '';
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const m = openModal({
      title: r.title || 'Prompt',
      wide: true,
      cls: 'prompt-modal',
      body: `<div class="prompt-read">${text ? esc(text) : '<span class="muted">Este prompt está vacío.</span>'}</div>`,
      footer: `<span class="muted prompt-meta">${text.length.toLocaleString('es')} caracteres · ${words.toLocaleString('es')} palabras</span><span class="grow"></span>
        <button class="btn" data-pm="studio">${icon('studio')} Usar en el Estudio</button>
        <button class="btn primary" data-pm="copy">${icon('copy')} Copiar</button>`,
    });
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pm]');
      if (!b) return;
      if (b.dataset.pm === 'copy') copyText(text, b);
      if (b.dataset.pm === 'studio') {
        m.close();
        usePrompt(r.id);
      }
    });
  },
  'copy-res': (el) => {
    const r = resFor(el);
    copyText(r.type === 'prompt' ? r.content || '' : r.url || r.path || '', el.classList.contains('copy-btn') ? el : null);
  },
  'edit-res': (el) => resourceForm(itemFor(el), resFor(el)),
  'drop-res': async (el, e) => {
    e.stopPropagation();
    const v = itemFor(el);
    const r = v.resources.find((x) => x.id === el.dataset.rid);
    if (r.type === 'prompt' && r.content && !(await confirmModal('Se eliminará este prompt.'))) return;
    v.resources = v.resources.filter((x) => x.id !== r.id);
    save();
  },
  lightbox: (el) => lightbox(el.dataset.src),
  'copy-code': (el) => copyText(el.parentElement.querySelector('code').textContent),
  'copy-text': (el) => copyText(el.dataset.text),
  'import-desc-links': async () => {
    const v = curItem();
    const links = descLinks(v);
    const m = openModal({
      title: 'Enlaces de la descripción',
      wide: true,
      body: `<p class="hint" style="margin-top:0">Marca los que quieras guardar como recursos. Ya van separados por categoría.</p>${RES_CATS.map((c) => {
        const idx = links.map((u, i) => [u, i]).filter(([u]) => autoCat({ url: u }) === c.k);
        if (!idx.length) return '';
        return `<div class="res-group-head" style="margin-top:12px">${icon(c.icon)}<span>${c.label}</span></div>${idx.map(([u, i]) => `<label class="imp-row"><input type="checkbox" data-i="${i}" ${c.k === 'video' ? '' : 'checked'}><span class="imp-t">${esc(u)}</span><span class="hint">${esc(hostOf(u))}</span></label>`).join('')}`;
      }).join('')}`,
      footer: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>Guardar marcados</button>`,
    });
    m.el.querySelector('[data-ok]').addEventListener('click', () => {
      $$('input[data-i]:checked', m.el).forEach((c) => {
        const url = links[Number(c.dataset.i)];
        v.resources.push({ id: uid(), type: 'link', url, title: '', cat: autoCat({ url }) });
      });
      m.close();
      save();
    });
  },

  // Ajustes
  'export-json': () => F.exportAllJson(),
  'export-md': () => F.exportAllMd(),
  'import-json': async () => {
    const [f] = await pickFiles('.json,application/json', false);
    if (f) F.importJsonFile(f);
  },
  'import-bookmarks': async () => {
    const [f] = await pickFiles('.html,.htm,text/html', false);
    if (f) F.importBookmarksFile(f);
  },
  'open-data-dir': () => S.api('/api/open-data-dir', { method: 'POST' }),
  'set-pin': async () => {
    const d = await formModal({ title: 'PIN para editar desde el celular', fields: [{ name: 'pin', label: 'PIN (4 a 8 números)', type: 'password', inputmode: 'numeric', required: true, autofocus: true }] });
    if (!d) return;
    try {
      await S.api('/api/pin', { method: 'POST', body: { pin: d.pin } });
      await S.loadSession();
      toast('PIN guardado');
      render();
    } catch (e) {
      toast(e.message, 'error');
    }
  },
  'unset-pin': async () => {
    await S.api('/api/pin', { method: 'POST', body: { pin: '' } });
    await S.loadSession();
    render();
  },

  'move-menu': (el) => moveMenu(el, S.video(el.dataset.id)),
};

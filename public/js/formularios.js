// Formularios de bibliotecas, áreas, cursos y recursos, y mover elementos.
import { uid, esc, LS, readFile, RES_CATS, autoCat, resCat } from './util.js';
import * as S from './store.js';
import { toast, confirmModal, formModal, openMenu } from './ui.js';
import { ui } from './views.js';
import { render, go, save, forgetPage } from './nucleo.js';

export async function switchLibrary(id) {
  try {
    await S.switchLib(id);
  } catch (e) {
    return toast(e.message, 'error');
  }
  forgetPage();
  if (location.hash === '#/' || location.hash === '') render();
  else go('#/');
  toast('Biblioteca: ' + S.lib().name);
  if (S.canEdit()) {
    S.resumeMetaQueue();
    S.translatePending();
  }
}

export async function libraryForm(l) {
  const d = await formModal({
    title: l ? 'Editar biblioteca' : 'Nueva biblioteca',
    ok: l ? 'Guardar' : 'Crear',
    fields: [
      { name: 'name', label: 'Nombre', value: l?.name || '', required: true, autofocus: true, placeholder: 'Ej. Biblia y espiritualidad', hint: l ? '' : 'Tendrá sus propias áreas, cursos, temas y búsquedas, sin mezclarse con las demás.' },
      { name: 'color', label: 'Color', type: 'color', value: l?.color || '#34c38f' },
      { name: 'icon', label: 'Ícono', type: 'icon', value: l?.icon || 'book' },
    ],
  });
  if (!d) return;
  try {
    const saved = await S.saveLib({ id: l?.id, ...d });
    if (!l) await switchLibrary(saved.id);
    else render();
  } catch (e) {
    toast(e.message, 'error');
  }
}

export async function areaForm(a) {
  const isNew = !a;
  const data = await formModal({
    title: isNew ? 'Nueva área' : 'Editar área',
    fields: [
      { name: 'name', label: 'Nombre', value: a?.name || '', required: true, autofocus: true },
      { name: 'description', label: 'Descripción', value: a?.description || '', placeholder: 'Ej. Flow, Higgsfield' },
      { name: 'color', label: 'Color', type: 'color', value: a?.color || '#8b7cf6' },
      { name: 'icon', label: 'Ícono', type: 'icon', value: a?.icon || 'folder' },
    ],
    extraFooter: isNew ? '' : '<button class="btn danger" type="button" data-extra="delete">Eliminar</button>',
  });
  if (!data) return;
  if (data.__extra === 'delete') return deleteArea(a);
  if (isNew) {
    const n = S.addArea(data);
    ui.expanded.add(n.id);
    LS.set('gl-expanded', [...ui.expanded]);
  } else Object.assign(a, data);
  save();
}

export async function deleteArea(a) {
  const cs = S.allCourses().filter((c) => c.areaId === a.id);
  const others = S.areas().filter((x) => x.id !== a.id);
  if (cs.length && others.length) {
    const data = await formModal({
      title: `Eliminar ${a.name}`,
      ok: 'Eliminar área',
      fields: [{ name: 'to', label: `Tiene ${cs.length} curso(s). ¿Qué hago con ellos?`, type: 'select', value: others[0].id, options: [...others.map((o) => ({ value: o.id, label: 'Moverlos a ' + o.name })), { value: '__drop', label: 'Eliminarlos también, con sus videos' }] }],
    });
    if (!data) return;
    S.dropArea(a.id, data.to === '__drop' ? null : data.to);
  } else {
    if (!(await confirmModal(`Se eliminará el área <strong>${esc(a.name)}</strong>${cs.length ? ` con sus ${cs.length} curso(s) y todos sus videos` : ''}.`))) return;
    S.dropArea(a.id);
  }
  S.commit();
  go('#/library');
  render();
}

export async function courseForm(c, areaId) {
  const isNew = !c;
  const data = await formModal({
    title: isNew ? 'Nuevo curso' : 'Editar curso',
    fields: [
      { name: 'name', label: 'Nombre', value: c?.name || '', required: true, autofocus: true, placeholder: 'Ej. Antigravity, Motion Graphics con IA...' },
      { name: 'areaId', label: 'Área', type: 'select', value: c?.areaId || areaId || S.areas()[0]?.id, options: S.areas().map((a) => ({ value: a.id, label: a.name })) },
      { name: 'description', label: 'Descripción (opcional)', type: 'textarea', rows: 3, value: c?.description || '' },
    ],
  });
  if (!data) return;
  if (isNew) {
    const n = S.addCourse(data);
    S.commit();
    go('#/course/' + n.id);
  } else {
    if (data.areaId !== c.areaId) c.order = S.nextOrder(S.courses(data.areaId));
    Object.assign(c, data);
    save();
  }
}

export async function resourceForm(v, r, type = r?.type || 'link') {
  const isFile = type === 'file';
  const data = await formModal({
    title: r ? 'Editar recurso' : isFile ? 'Archivo o carpeta de tu PC' : 'Agregar enlace',
    fields: isFile
      ? [
          { name: 'path', label: 'Ruta', value: r?.path || '', required: true, autofocus: true, placeholder: 'D:\\Proyectos\\motion\\escena.aep', hint: 'En el Explorador: Shift + clic derecho en el archivo > "Copiar como ruta", y pégala aquí.' },
          { name: 'title', label: 'Nombre (opcional)', value: r?.title || '' },
          { name: 'cat', label: 'Categoría', type: 'select', value: r?.cat || 'doc', options: RES_CATS.map((c) => ({ value: c.k, label: c.label })) },
        ]
      : [
          { name: 'url', label: 'Enlace', value: r?.url || '', required: true, autofocus: true, placeholder: 'https://github.com/...' },
          { name: 'title', label: 'Nombre (opcional)', value: r?.title || '', placeholder: 'Ej. Drive con recursos' },
          { name: 'cat', label: 'Categoría', type: 'select', value: r?.url ? resCat(r) : 'auto', options: [...(r?.url ? [] : [{ value: 'auto', label: 'Detectar automáticamente' }]), ...RES_CATS.map((c) => ({ value: c.k, label: c.label }))] },
        ],
  });
  if (!data) return;
  if (data.cat === 'auto') data.cat = undefined;
  if (isFile) data.path = data.path.trim().replace(/^"+|"+$/g, '');
  else if (!/^https?:\/\//i.test(data.url.trim())) data.url = 'https://' + data.url.trim();
  if (r) Object.assign(r, data);
  else v.resources.push({ id: uid(), type, ...data });
  for (const x of v.resources) if ((x.type === 'link' || x.type === 'file') && !x.cat) x.cat = autoCat(x);
  save();
}

export async function uploadImages(files, v) {
  const out = [];
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    try {
      const { src } = await S.api('/api/image', { method: 'POST', body: { dataUrl: await readFile(f, 'dataURL') } });
      if (v) v.resources.push({ id: uid(), type: 'image', src });
      out.push(src);
    } catch (e) {
      toast(e.message, 'error');
    }
  }
  return out;
}

export function moveItem(v, courseId, sectionId = null) {
  courseId = courseId === '__inbox' ? null : courseId;
  v.courseId = courseId;
  v.sectionId = sectionId;
  v.order = S.nextOrder(S.videos(courseId).filter((x) => x.id !== v.id));
}

// ---------- Mover a (menú por niveles: áreas -> cursos) ----------

export function moveMenu(anchor, v) {
  const doMove = (courseId) => {
    moveItem(v, courseId);
    save();
    const c = S.course(courseId);
    toast('Movido a ' + (c ? `${S.area(c.areaId)?.name || ''} › ${c.name}` : 'Sin organizar'));
  };
  const openArea = (a) => {
    const cs = S.courses(a.id).filter((c) => c.name.trim().toLowerCase() !== 'general');
    openMenu(anchor, [
      { label: 'Áreas', icon: 'left', run: () => moveMenu(anchor, v) },
      { header: a.name },
      { label: 'General', icon: 'inbox', current: S.course(v.courseId)?.areaId === a.id && S.course(v.courseId)?.name.trim().toLowerCase() === 'general', run: () => doMove(S.generalCourse(a.id).id) },
      ...cs.map((c) => ({ label: c.name, icon: 'folder', current: c.id === v.courseId, run: () => doMove(c.id) })),
      '-',
      {
        label: 'Nuevo curso...',
        icon: 'plus',
        run: async () => {
          const d = await formModal({ title: `Nuevo curso en ${a.name}`, ok: 'Crear y mover', fields: [{ name: 'name', label: 'Nombre del curso', required: true, autofocus: true }] });
          if (d) doMove(S.addCourse({ areaId: a.id, name: d.name.trim() }).id);
        },
      },
    ]);
  };
  openMenu(anchor, [
    { header: 'Mover a' },
    ...S.areas().map((a) => ({ label: a.name, icon: a.icon || 'folder', color: a.color, chev: true, current: S.course(v.courseId)?.areaId === a.id, run: () => openArea(a) })),
    '-',
    { label: 'Sin organizar', icon: 'inbox', current: !v.courseId, run: () => doMove('__inbox') },
  ]);
}

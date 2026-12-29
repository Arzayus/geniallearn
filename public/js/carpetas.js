// Videos nuevos de las carpetas vigiladas.
import { norm } from './util.js';
import * as S from './store.js';
import { toast } from './ui.js';
import { render } from './nucleo.js';
import { pollJobs } from './transcripcion.js';

// Busca videos nuevos en las carpetas vigiladas y los agrega a la biblioteca.
let scanning = false;
export async function scanAll(manual = false) {
  if (!S.canEdit() || !S.session().local || scanning) return;
  scanning = true;
  let total = 0;
  const keyOf = (p) => String(p || '').toLowerCase();
  try {
    for (let i = 0; i < 30; i++) {
      const r = await S.scanFolders();
      // Nunca agregar dos veces el mismo archivo.
      const known = new Set(S.allVideos().filter((v) => v.localPath).map((v) => keyOf(v.localPath)));
      let added = 0;
      for (const f of r.found) {
        if (known.has(keyOf(f.path))) continue;
        known.add(keyOf(f.path));
        added++;
        const c = f.folder && S.allCourses().find((x) => norm(x.name) === norm(f.folder));
        S.addVideo({
          url: 'file:///' + f.path.split(String.fromCharCode(92)).join('/'),
          localPath: f.path,
          kind: 'video',
          platform: 'Archivo local',
          title: f.title,
          duration: f.duration,
          thumbnail: f.thumbnail,
          courseId: c ? c.id : null,
          lang: 'es',
        });
        total++;
      }
      // El siguiente lote se pide cuando el servidor ya tiene guardado este.
      if (added) await S.saveNow();
      if (!r.pending || !added) break;
      if (manual) toast(`Revisando... ${total} encontrados`);
    }
  } catch (e) {
    if (manual) toast(e.message, 'error');
  }
  scanning = false;
  if (total) {
    toast(`${total} video${total === 1 ? '' : 's'} nuevo${total === 1 ? '' : 's'} de tus carpetas`);
    render();
    setTimeout(pollJobs, 1500);
  } else if (manual) toast('No hay videos nuevos en tus carpetas.');
}

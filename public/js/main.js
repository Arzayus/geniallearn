// Genial Learn: arranque.
import { $, esc } from './util.js';
import * as S from './store.js';
import { toast } from './ui.js';
import { views } from './views.js';
import * as F from './features.js';
import { setGeniApp, mountGeni } from './geni.js';
import { setSavedApp, savedView, mountSaved } from './saved.js';
import { setCursitosApp, cursitosView, mountCursitos } from './cursitos.js';
import { setStudioApp, mountStudio } from './studio.js';
import { route, render, softRender, curItem, mountNucleo } from './nucleo.js';
import { pollJobs, mountTranscripcion } from './transcripcion.js';
import { scanAll } from './carpetas.js';
import { mountReproductor } from './reproductor.js';
import { mountPasos } from './pasos.js';
import { setupCrt } from './apariencia.js';
import { mountEventos } from './eventos.js';
import { mountArrastrar } from './arrastrar.js';

// El orden importa: dos módulos pueden escuchar el mismo evento y el primero en registrarse actúa primero.
mountNucleo();
mountReproductor();
mountEventos();
mountArrastrar();
mountTranscripcion();
mountPasos();

window.addEventListener('hashchange', render);

window.addEventListener('focus', async () => {
  if (await S.refreshIfChanged()) softRender();
});

window.addEventListener('beforeunload', (e) => {
  if (S.hasPending()) e.preventDefault();
});

async function start() {
  setupCrt();
  S.configure({ onChange: (full) => (full ? render() : softRender()), onToast: toast });
  F.setApp({ render, route });
  setGeniApp({ render, route, curItem });
  setStudioApp({ curItem });
  setSavedApp({ render, softRender });
  setCursitosApp({ render, softRender });
  views.saved = savedView;
  views.cursitos = cursitosView;
  try {
    await S.loadSession();
    await S.loadLibs();
    await S.load();
  } catch (e) {
    $('#view').innerHTML = `<div class="empty"><h3>No se pudo conectar con Genial Learn</h3><p>${esc(e.message)}. Verifica que el programa siga abierto en el PC.</p></div>`;
    return;
  }
  render();
  mountGeni();
  mountStudio();
  mountSaved();
  mountCursitos();
  if (S.canEdit()) {
    S.resumeMetaQueue();
    S.translatePending();
    scanAll();
  }
  S.loadTranscripts();
  pollJobs();
}

start();

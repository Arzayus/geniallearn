// Estado de las transcripciones y su filtro.
import { $, $$, norm, youtubeId } from './util.js';
import * as S from './store.js';
import { route, softRender } from './nucleo.js';

// ---------- Transcripción ----------

export const transAsked = new Map(); // id -> momento de la última consulta
const prioritized = new Set(); // videos ya pasados al frente de la cola
export async function ensureTranscript(id) {
  const v = S.video(id);
  if (!v || !(v.localPath || youtubeId(v.url))) return;
  const have = S.transcript(id);
  const running = () => /queued|running|translating/.test(S.jobOf(id)?.state || '');
  if (have && have.status === 'ok' && !running()) return;
  if (Date.now() - (transAsked.get(id) || 0) < 2500) return;
  transAsked.set(id, Date.now());
  await S.loadJobs();
  await S.fetchTranscript(id).catch(() => {});
  if (route().id !== id) return;
  softRender();
  const st = S.transcript(id)?.status;
  if (st === 'pending' || st === 'queued') {
    if (!prioritized.has(id) && S.canEdit()) {
      prioritized.add(id);
      S.prioritizeTranscript(id);
    }
  }
  if (running() || st === 'pending' || st === 'queued' || st === 'running') setTimeout(() => route().id === id && ensureTranscript(id), 3000);
}

let jobTimer = null;
export async function pollJobs() {
  clearTimeout(jobTimer);
  const before = S.activeJobs().length;
  await S.loadJobs();
  const now = S.activeJobs().length;
  if (before && now < before) S.loadTranscripts(true);
  updateJobChip();
  jobTimer = setTimeout(pollJobs, now ? 4000 : 30000);
}

export function updateJobChip() {
  const el = $('#job-chip');
  if (!el) return;
  const n = S.activeJobs().length;
  el.innerHTML = n ? `<span class="job-chip" title="Las transcripciones avanzan en segundo plano"><span class="spin"></span> <span class="jl">Transcribiendo </span>${n}</span>` : '';
}

// Eventos de la transcripción.
export function mountTranscripcion() {
  // Filtro dentro de la transcripción (sin redibujar la página).
  document.addEventListener('input', (e) => {
    if (!e.target.matches('[data-tr-q]')) return;
    const q = norm(e.target.value.trim());
    let shown = 0;
    for (const b of $$('.tr-seg')) {
      const ok = !q || norm(b.textContent).includes(q);
      b.hidden = !ok;
      if (ok) shown++;
    }
    $('.tr-list')?.classList.toggle('filtered', Boolean(q));
    const foot = $('.tr-count');
    if (foot) foot.textContent = q ? `${shown} coincidencias` : '';
  });
}

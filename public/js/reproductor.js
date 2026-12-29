// Reproducir y recordar por dónde vas.
import * as S from './store.js';
import { toast } from './ui.js';
import { ui } from './views.js';
import { render } from './nucleo.js';

// Reproduce dentro de la plataforma, retomando donde quedó si no se pide un minuto.
export function playItem(v, start) {
  if (!v) return;
  if (start == null) start = v.position && (!v.duration || v.position < v.duration - 20) ? v.position : 0;
  ui.playing = v.id;
  ui.playStart = start;
  v.openedAt = new Date().toISOString();
  if (S.canEdit()) S.commit();
  render();
}

// Abre el enlace y lo registra como reciente.
export function openUrl(v, url = v.url) {
  v.openedAt = new Date().toISOString();
  if (S.canEdit()) S.commit();
  if (v.localPath) {
    if (!S.session().local) return toast('Los archivos locales se abren desde el PC.', 'error');
    return S.api('/api/open', { method: 'POST', body: { path: v.localPath } }).then((r) => r.ok || toast(r.error, 'error'));
  }
  window.open(url, '_blank', 'noopener');
}

export const ytCommand = (frame, func, args = []) => frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');

// El reproductor avisa el minuto: se guarda para "Seguir viendo".
export function mountReproductor() {
  // El reproductor de YouTube informa el minuto actual; lo guardamos para "Seguir viendo".
  window.addEventListener('message', (e) => {
    if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return;
    let d;
    try {
      d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
    } catch {
      return;
    }
    if (d?.event === 'onReady' || d?.event === 'initialDelivery') return;
    const t = d?.info?.currentTime;
    const v = ui.playing && S.video(ui.playing);
    if (!v || typeof t !== 'number' || !S.canEdit()) return;
    if (Math.abs((v.position || 0) - t) >= 10) {
      v.position = Math.floor(t);
      S.commit();
    }
  });

  // YouTube solo envía el minuto si se lo pedimos al cargar.
  document.addEventListener(
    'load',
    (e) => {
      if (e.target.tagName === 'IFRAME' && e.target.closest('.vp-player')) {
        e.target.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      }
    },
    true
  );

  // Avance de los videos locales, para "Seguir viendo".
  document.addEventListener(
    'timeupdate',
    (e) => {
      const vid = e.target;
      if (vid.tagName !== 'VIDEO' || !vid.closest('.vp-player')) return;
      const v = ui.playing && S.video(ui.playing);
      if (!v || !S.canEdit()) return;
      if (Math.abs((v.position || 0) - vid.currentTime) >= 10) {
        v.position = Math.floor(vid.currentTime);
        S.commit();
      }
    },
    true
  );
}

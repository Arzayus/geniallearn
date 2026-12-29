// Tema claro u oscuro y fondos.
import { LS } from './util.js';
import { render } from './nucleo.js';

// Fondo retro tipo CRT: ruido de píxeles generado una vez, escalado sin suavizar.
export function setupCrt() {
  const make = (shade) => {
    const w = 180;
    const h = 120;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const r = Math.random();
      img.data[i] = img.data[i + 1] = img.data[i + 2] = shade;
      img.data[i + 3] = r < 0.5 ? 0 : Math.round((r - 0.5) * 28);
    }
    ctx.putImageData(img, 0, 0);
    return `url(${c.toDataURL()})`;
  };
  document.documentElement.style.setProperty('--noise-dark', make(40));
  document.documentElement.style.setProperty('--noise-light', make(235));
  applyBg();
}

// Fondos: dots (trama de píxeles), grain (grano), scan (líneas CRT), off (liso).
export function applyBg() {
  const bg = LS.get('gl-bg', 'dots');
  document.body.classList.remove('crt', 'bg-dots', 'bg-scan');
  if (bg === 'grain') document.body.classList.add('crt');
  if (bg === 'dots') document.body.classList.add('bg-dots');
  if (bg === 'scan') document.body.classList.add('bg-scan');
}

export function setTheme(t) {
  LS.set('gl-theme', t);
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  render();
}

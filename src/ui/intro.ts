/** Intro con imágenes del propio juego, que a la vez es la pantalla de carga. La primera vez se ve entera; después, lo que tarde en cargar. */
import wide from '../assets/intro-h.mp4?url';
import tall from '../assets/intro-v.mp4?url';
import wideP from '../assets/intro-h.jpg?url';
import tallP from '../assets/intro-v.jpg?url';
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SEEN = 'mr.intro', FULL = 9.6, SKIP = 2.5;
export class Intro {
  on = true; private ok = false; private t0 = performance.now(); private first = true;
  constructor(private done: () => void) {
    try { this.first = localStorage.getItem(SEEN) !== '1'; } catch { /* sin almacenamiento */ }
    const up = innerHeight > innerWidth, v = $<HTMLVideoElement>('film'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (import.meta.env.MODE === 'single') { this.first = false; v.remove(); } else { $('intro').style.backgroundImage = `url("${up ? tallP : wideP}")`; if (calm) { this.first = false; v.remove(); } else { v.onplaying = () => v.classList.add('on'); /* entero y de una vez: así queda en la caché y no se vuelve a bajar en cada visita */ void fetch(up ? tall : wide).then((r) => r.blob()).then((b) => { if (!v.isConnected || !this.on) return; v.src = this.url = URL.createObjectURL(b); return v.play(); }).catch(() => { /* queda la foto */ }); } }
    $('skip').onclick = () => this.end(); setTimeout(() => { if (this.on) { $('skip').hidden = false; } }, SKIP * 1000);
  }
  /** 0 a 100 */ set progress(p: number) { $('inB').style.transform = `scaleX(${Math.min(1, p / 100)})`; }
  loaded() { this.ok = true; this.progress = 100; $('inT').textContent = ''; setTimeout(() => this.end(), this.first ? Math.max(0, FULL * 1000 - (performance.now() - this.t0)) : 250); }
  end() {
    if (!this.on) return; this.on = false; try { localStorage.setItem(SEEN, '1'); } catch { /* sin almacenamiento */ } $('menu').classList.add('in');
    const v = document.getElementById('film') as HTMLVideoElement | null, hide = () => { $('intro').classList.add('off'); setTimeout(() => { v?.pause(); v?.removeAttribute('src'); v?.load(); if (this.url) URL.revokeObjectURL(this.url); $('intro').remove(); }, 900); };
    // si aún carga, la imagen se queda de fondo detrás del menú
    if (this.ok) hide(); else { $('intro').classList.add('behind'); this.late = hide; } this.done();
  }
  private url = ''; private late: (() => void) | null = null;
  /** el mundo ya se dibuja */ reveal() { this.late?.(); this.late = null; }
}

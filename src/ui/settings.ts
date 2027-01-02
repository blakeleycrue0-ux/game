/** Ajustes: reúne mando, radio, ritmo, sonido y estadísticas. Las demás pantallas se abren encima y vuelven aquí. */
import { stats } from '../core/stats';
const $ = (id: string) => document.getElementById(id)!;
export class SettingScreen {
  open = false; private from: HTMLElement | null = null;
  constructor() { $('confBtn').onclick = () => this.show(true); $('privBtn').onclick = () => this.show(true); $('confX').onclick = () => this.show(false); $('statsBtn').onclick = () => { stats.set(!stats.on); this.face(); }; this.face(); }
  private face() {
    const b = $('statsBtn') as HTMLButtonElement; b.disabled = !stats.able || stats.refused; $('privL').hidden = !stats.able;
    b.textContent = !stats.able ? 'Estadísticas: esta copia no envía nada' : stats.refused ? 'Estadísticas apagadas: lo pide tu navegador' : stats.on ? 'Estadísticas anónimas activadas' : 'Estadísticas anónimas apagadas';
  }
  show(v: boolean) { if (v) { this.from = document.activeElement as HTMLElement | null; this.face(); } this.open = v; $('conf').classList.toggle('on', v); (v ? $('confX') : this.from ?? $('confBtn')).focus({ preventScroll: true }); }
}

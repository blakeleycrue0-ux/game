import type { Detail } from '../world/smurd';
export interface Tier { ratio: number; minRatio: number; d0: number; d1: number; shadow: number; shadowR: number; spray: number; lod: number; heli: Detail; /** visitantes de la estación */ people: number; post?: boolean; next?: string }

export const TIERS: Record<string, Tier> = {
  alta: { ratio: 1.75, minRatio: 1, d0: 44, d1: 135, shadow: 2048, shadowR: 78, spray: 900, lod: 1, heli: { near: 13, mid: 34, far: 150, full: true, tex: 1024 }, people: 44, post: true, next: 'media' },
  media: { ratio: 1.6, minRatio: 0.9, d0: 30, d1: 90, shadow: 1536, shadowR: 62, spray: 600, lod: 0.8, heli: { near: 0, mid: 26, far: 110, full: false, tex: 512 }, people: 30, next: 'baja' },
  baja: { ratio: 1, minRatio: 0.6, d0: 18, d1: 60, shadow: 1024, shadowR: 48, spray: 350, lod: 0.6, heli: { near: 0, mid: 15, far: 75, full: false, tex: 512 }, people: 20 },
};

/** Punto de partida según dispositivo; después manda el tiempo de fotograma real. */
export function detectTier(gl: WebGL2RenderingContext): Tier {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  if (/swiftshader|llvmpipe|software/i.test(gpu)) return TIERS.baja;
  const mobile = matchMedia('(pointer: coarse)').matches || /iPhone|iPad|Android|CrOS/i.test(navigator.userAgent);
  if (mobile) return TIERS.media;
  if (/Mali|Adreno|PowerVR|UHD|HD Graphics/i.test(gpu)) return TIERS.media;
  return TIERS.alta;
}

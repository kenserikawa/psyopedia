/**
 * Perfil del iceberg para el móvil en vertical: constantes y deformación.
 *
 * Puro: lo usan la fase `profile` del arnés y los tests. La deformación solo
 * existe para el hito de control del render (ensanchar o aplastar la parte
 * sumergida si la aguja no se lee como un iceberg); con 1 y 1 no toca nada.
 */
import * as THREE from "three";
import { ICEBERG_ORIGIN_Y, ICEBERG_SCALE, SEA_LEVEL_Y } from "../../src/lib/iceberg-geometry";
import { icebergRotation, stationVt } from "./path";

/** px de imagen por unidad de mundo de la imagen virtual. */
export const PROFILE_K = 150;
/** Alto máximo de cada tira en px: con ~1700 de ancho, ≤ 4 Mpx. */
export const STRIP_H = 1600;
/** Píxeles máximos de una imagen: Safari en iOS sufre al decodificar más. */
export const MAX_IMAGE_PX = 4e6;

/** Alto de las tiras para un ancho dado: `STRIP_H` o menos, para no pasar de `MAX_IMAGE_PX`. */
export function stripHeight(width: number): number {
  return Math.min(STRIP_H, Math.floor(MAX_IMAGE_PX / width / 16) * 16);
}
/** Ancho de la vista general. */
export const OVERVIEW_W = 600;
/** Fronteras entre las cinco zonas de nivel, en mundo, antes de deformar. */
export const ZONE_BOUNDS = [1.5, -4.75, -12.75, -23] as const;
/** El giro del témpano en la estación central del vídeo. */
export const DEFAULT_ROTATION = icebergRotation(stationVt(2));

/** Aplasta en vertical solo lo que queda por debajo de la lámina. */
export function deformY(y: number, squash: number): number {
  return y < SEA_LEVEL_Y ? SEA_LEVEL_Y + (y - SEA_LEVEL_Y) * squash : y;
}

/**
 * Tramo bajo la lámina en el que el ensanche pasa de 0 a completo, en mundo.
 * Corto, el ensanche hace una tapa plana justo bajo el agua; con ~6 unidades
 * (la zona N2) el hombro sale redondeado.
 */
const WIDEN_RAMP = 6;

/**
 * Copia la geometría y deforma la parte sumergida: x/z × `widen` (con una
 * rampa bajo la lámina) e y por `deformY`. Trabaja en coordenadas
 * locales: el mundo es `y·ICEBERG_SCALE + ICEBERG_ORIGIN_Y`.
 */
export function deformGeometry(
  geo: THREE.BufferGeometry,
  { widen, squash }: { widen: number; squash: number },
): THREE.BufferGeometry {
  const out = geo.clone();
  if (widen === 1 && squash === 1) return out;
  const pos = out.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const yw = pos.getY(i) * ICEBERG_SCALE + ICEBERG_ORIGIN_Y;
    if (yw >= SEA_LEVEL_Y) continue;
    const w = 1 + (widen - 1) * THREE.MathUtils.smoothstep(SEA_LEVEL_Y - yw, 0, WIDEN_RAMP);
    const y2 = (deformY(yw, squash) - ICEBERG_ORIGIN_Y) / ICEBERG_SCALE;
    pos.setXYZ(i, pos.getX(i) * w, y2, pos.getZ(i) * w);
  }
  pos.needsUpdate = true;
  out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

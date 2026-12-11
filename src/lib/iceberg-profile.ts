// Modo perfil del descenso: en vertical, la cámara recorre una imagen del
// iceberg entero, de perfil (ortográfica), en lugar del vídeo 16:9.
//
// Todo es puro y recibe la calibración como argumento: el arnés de render lo
// usa antes de que exista `iceberg-profile.calibration.json`, y la web la
// importa aparte.
//
// Coordenadas:
// - mundo: las de la escena (y hacia arriba, SEA_LEVEL_Y = 1,5);
// - imagen: px de la imagen virtual (y hacia abajo), `k` px por unidad;
// - pantalla: px CSS del escenario.

import { ICEBERG_LEVELS } from "../components/iceberg/constants";
import type { Pt } from "./iceberg-descent";

export interface ProfileCalibration {
  seed: number;
  rotation: number;
  widen: number;
  squash: number;
  /** px de imagen por unidad de mundo. */
  k: number;
  /** Mundo del píxel (0, 0). */
  worldLeft: number;
  worldTop: number;
  /** Imagen virtual en px. */
  width: number;
  height: number;
  strips: { file: string; top: number; height: number }[];
  overview: { file: string; width: number; height: number };
  /** y en px de SEA_LEVEL_Y. */
  waterline: number;
  /** 5 zonas [top, bottom] en px, consecutivas, de 0 a height. */
  bands: [number, number][];
  /** Silueta en px: borde izquierdo de arriba abajo y derecho de abajo arriba. */
  outline: Pt[];
}

type Frame = Pick<ProfileCalibration, "k" | "worldLeft" | "worldTop">;

export function worldToImage(cal: Frame, x: number, y: number): Pt {
  return [(x - cal.worldLeft) * cal.k, (cal.worldTop - y) * cal.k];
}

export function imageToWorld(cal: Frame, ix: number, iy: number): Pt {
  return [cal.worldLeft + ix / cal.k, cal.worldTop - iy / cal.k];
}

const SKY_TOP = "#9cc2db";
const SKY_HORIZON = "#cfe5f2";
const SHALLOW_WATER = "#6fa9cc";
const ABYSS = "#02050a";

/**
 * Paradas del fondo (cielo, mar y abismo) en px de imagen, ordenadas: el
 * cielo de la escena hasta la lámina y, debajo, el `bgColor` de cada nivel
 * en el centro de su zona.
 */
export function backgroundStops(
  cal: Pick<ProfileCalibration, "bands" | "waterline" | "height">,
): [number, string][] {
  const stops: [number, string][] = [
    [0, SKY_TOP],
    [cal.waterline, SKY_HORIZON],
    [cal.waterline + 1, SHALLOW_WATER],
  ];
  for (let n = 2; n <= 5; n++) {
    const [top, bottom] = cal.bands[n - 1];
    stops.push([(top + bottom) / 2, ICEBERG_LEVELS[n - 1].bgColor]);
  }
  stops.push([cal.height, ABYSS]);
  return stops;
}

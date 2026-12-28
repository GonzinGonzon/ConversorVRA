/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* CRS de análisis: una proyección métrica local, centrada en el lote (D-49).

   Por qué hace falta. Intersecar dos polígonos en grados da resultados que no son
   los que uno espera: un grado de longitud mide distinto que uno de latitud, así
   que las figuras salen estiradas y las distancias al borde no son metros. Para
   medir superficies, distancias e intersecciones hay que trabajar en metros.

   Se usa **Lambert azimutal de áreas iguales** centrada en el medio de las dos
   capas: conserva la superficie, que es la cifra que termina en el informe, y
   alrededor del centro las distancias también salen bien. Para un lote de unos
   pocos kilómetros el error es despreciable.

   La proyección se calcula a partir de los datos, no se fija a mano: dos corridas
   con la misma entrada dan la misma proyección y por lo tanto las mismas cifras. */

import proj4 from 'proj4';
import type { Anillo } from '../../io/shp';
import { ErrorConMensaje } from '../../i18n/error';

export type Caja = { minX: number; minY: number; maxX: number; maxY: number };

export type Proyeccion = {
  /** La definición, para poder declararla en el informe. */
  definicion: string;
  centro: { lon: number; lat: number };
  aMetros: (p: readonly [number, number]) => [number, number];
  aGrados: (p: readonly [number, number]) => [number, number];
};

const redondear7 = (n: number): number => Math.round(n * 1e7) / 1e7;

export function unirCajas(cajas: readonly (Caja | null)[]): Caja | null {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const c of cajas) {
    if (!c) continue;
    if (c.minX < minX) minX = c.minX;
    if (c.minY < minY) minY = c.minY;
    if (c.maxX > maxX) maxX = c.maxX;
    if (c.maxY > maxY) maxY = c.maxY;
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

export function cajaDeAnillos(anillos: readonly Anillo[]): Caja | null {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const a of anillos)
    for (const [x, y] of a) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

/** Arma la proyección centrada en la caja que recibe. */
export function proyeccionLocal(caja: Caja): Proyeccion {
  /* El centro se redondea a 7 decimales (cerca de 1 cm) para que un cambio
     insignificante en los datos no cambie la proyección y, con ella, el último
     decimal de todas las cifras. La reproducibilidad vale más que esos decimales. */
  const lon = redondear7((caja.minX + caja.maxX) / 2);
  const lat = redondear7((caja.minY + caja.maxY) / 2);

  const definicion = `+proj=laea +lat_0=${lat} +lon_0=${lon} +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs`;
  const t = proj4('EPSG:4326', definicion);

  const pasar = (f: (p: number[]) => number[]) => (p: readonly [number, number]): [number, number] => {
    const r = f([p[0], p[1]]) as number[];
    if (typeof r[0] !== 'number' || typeof r[1] !== 'number' || !Number.isFinite(r[0]) || !Number.isFinite(r[1])) {
      throw new ErrorConMensaje({ clave: 'rep.errProy' });
    }
    return [r[0], r[1]];
  };

  return {
    definicion,
    centro: { lon, lat },
    aMetros: pasar((p) => t.forward(p)),
    aGrados: pasar((p) => t.inverse(p)),
  };
}

export const proyectarAnillo = (a: Anillo, p: Proyeccion): Anillo => a.map(p.aMetros);
export const desproyectarAnillo = (a: Anillo, p: Proyeccion): Anillo => a.map(p.aGrados);

/** El método que se declara en el informe (docs/06 §5.5). */
export const METODO_ANALISIS = (p: Proyeccion): string =>
  `Lambert azimutal de áreas iguales centrada en ${p.centro.lat.toFixed(4)}, ${p.centro.lon.toFixed(4)} (WGS84)`;

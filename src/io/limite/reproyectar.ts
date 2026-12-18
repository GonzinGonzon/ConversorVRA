/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Poner el límite en el mismo sistema de coordenadas que la prescripción (D-213).

   Por qué hace falta. Todo el análisis —recortes, superficies, distancias al
   borde— se hace proyectando las dos capas juntas desde EPSG:4326 a una
   proyección métrica local (`limite/proyeccion.ts`). Esa proyección da por hecho
   que las dos capas ya están en grados. Si el límite viene en UTM, sus metros se
   leen como grados y el lote aterriza en cualquier lado: con los archivos reales
   de un cliente el resultado era «0 ha adentro, 21,34 ha afuera» y un lote de
   36.924.913.301 ha, sin ningún error (medido el 17-12-2026).

   Esto NO corre solo. Mueve geometría, así que es una reparación que la persona
   aprueba y que queda en el registro (regla 3 del proyecto). La prescripción no
   se toca nunca: se mueve el límite hacia ella. */

import proj4 from 'proj4';
import type { Anillo } from '../shp';
import type { Crs } from '../prj';
import type { LimiteLeido, PoligonoLimite } from './modelo';

/** El WKT con el que `proj4` puede trabajar, o null si no hay con qué. */
function definicion(crs: Crs): string | null {
  if (crs.clase === 'wgs84') return 'EPSG:4326';
  if (crs.clase === 'declarado') return crs.epsg ? `EPSG:${crs.epsg}` : null;
  if (crs.clase === 'sin-prj') return null;
  return crs.wkt || null;
}

/** ¿Se puede reproyectar de uno al otro? Se pregunta antes de ofrecerlo, para no
    ofrecer un arreglo que después no se puede hacer. */
export function sePuedeReproyectar(desde: Crs, hacia: Crs): boolean {
  const a = definicion(desde);
  const b = definicion(hacia);
  if (!a || !b) return false;
  try {
    const t = proj4(a, b);
    const p = t.forward([0, 0]);
    return Number.isFinite(p[0]) && Number.isFinite(p[1]);
  } catch {
    return false;
  }
}

/** El límite con sus coordenadas pasadas a `hacia`. Devuelve null si no se pudo:
    quien llama decide qué decir, acá no se inventa un resultado a medias. */
export function reproyectarLimite(l: LimiteLeido, hacia: Crs): LimiteLeido | null {
  const a = definicion(l.crs);
  const b = definicion(hacia);
  if (!a || !b) return null;

  let mover: (p: readonly [number, number]) => [number, number];
  try {
    const t = proj4(a, b);
    mover = (p) => t.forward([p[0], p[1]]) as [number, number];
  } catch {
    return null;
  }

  const anillo = (an: Anillo): Anillo => an.map((p) => mover(p as [number, number])) as Anillo;
  const poligonos: PoligonoLimite[] = [];
  for (const p of l.poligonos) {
    const exterior = anillo(p.exterior);
    /* Un solo punto que no se pueda transformar invalida el polígono entero: medio
       lote movido es peor que no moverlo. */
    if (exterior.some((q) => !Number.isFinite(q[0]) || !Number.isFinite(q[1]))) return null;
    poligonos.push({ ...p, exterior, huecos: p.huecos.map(anillo) });
  }

  return {
    ...l,
    poligonos,
    crs: hacia,
    lineasConvertibles: l.lineasConvertibles.map((c) => ({ ...c, anillo: anillo(c.anillo) })),
  };
}

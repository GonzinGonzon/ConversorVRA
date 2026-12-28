/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Las partes de un registro y su superficie (D-264).

   Un registro puede traer varias figuras, y cada una sus agujeros. El shapefile lo
   dice con el sentido de cada anillo, pero muchos programas lo escriben al revés:
   sumar áreas con signo daba hectáreas negativas, y tomar el primer anillo como
   exterior borraba partes enteras. Acá se resuelve una sola vez, mirando qué anillo
   está adentro de cuál, y de acá lo toman todos los que miden o reparan. */

import { areaDelAnillo } from './geometria';
import { clasificarPorContencion } from './limite/contencion';
import type { PoligonoLimite } from './limite/modelo';
import type { Anillo, Registro } from './shp';

/* Se guarda contra la lista de anillos: el mapa se mide con cada tecla y un registro
   de cientos de partes se notaría. */
const guardadas = new WeakMap<readonly Anillo[], readonly PoligonoLimite[]>();

/** Las figuras de un registro, cada una con su exterior y sus agujeros. */
export function partesDe(anillos: readonly Anillo[]): readonly PoligonoLimite[] {
  const ya = guardadas.get(anillos);
  if (ya) return ya;
  const partes = clasificarPorContencion(anillos).poligonos;
  guardadas.set(anillos, partes);
  return partes;
}

/** Exteriores menos agujeros, con la cuenta de área que se pida. */
export function areaPorPartes(
  anillos: readonly Anillo[],
  area: (a: Anillo) => number,
): number {
  if (anillos.length === 1) return Math.abs(area(anillos[0] as Anillo));
  return partesDe(anillos).reduce(
    (total, p) =>
      p.huecos.reduce((m2, h) => m2 - Math.abs(area(h)), total + Math.abs(area(p.exterior))),
    0,
  );
}

/** Superficie de un registro en metros cuadrados. Nunca es negativa. */
export const areaDelRegistro = (r: Registro): number => areaPorPartes(r.anillos, areaDelAnillo);

/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Pasar coordenadas a grados WGS84, y saber cuándo hace falta (D-257).

   Un archivo en UTM o en Gauss-Krüger viene en metros. Todo lo que mide en el
   terreno —superficies, distancias, solapes, el límite— trabaja en grados, así que
   leer esos metros sin convertir da números sin sentido: 51 ha salían como
   -88.289.808.035 ha.

   Acá hay dos usos distintos de la misma cuenta, y la diferencia importa:
   - **Convertir el mapa** (`aWgs84`) es la reparación «reproyectar». Cambia el
     archivo que sale y la aprueba la persona (regla 3).
   - **Mirarlo en grados** (`enGrados`, `hectareasDe`) sirve para medir y dibujar un
     mapa que sigue en metros. No cambia nada. */

import proj4 from 'proj4';
import { ErrorConMensaje } from '../i18n/error';
import { clasificarDatum } from './datums';
import { aHectareas, type Caja } from './geometria';
import { areaDelRegistro, areaPorPartes } from './partes';
import type { Crs } from './prj';
import type { Anillo, Registro } from './shp';

/** ¿Las coordenadas son metros de un sistema proyectado y no grados? */
export const enMetros = (
  crs: Crs | undefined,
): crs is Extract<Crs, { clase: 'proyectado' }> => crs?.clase === 'proyectado';

/** Los mismos registros con las coordenadas en grados WGS84. */
export function aWgs84(registros: readonly Registro[], wkt: string): Registro[] {
  const transformar = proj4(wkt, 'EPSG:4326');
  const punto = ([x, y]: readonly [number, number]): readonly [number, number] => {
    const p = transformar.forward([x, y]) as number[];
    // proj4 devuelve un array suelto: se comprueba antes de confiar en él
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
      throw new ErrorConMensaje({ clave: 'rep.errReproy' });
    }
    return [p[0] as number, p[1] as number];
  };
  return registros.map((r) => ({ ...r, anillos: r.anillos.map((a) => a.map(punto) as Anillo) }));
}

/** ¿Reproyectar va a dejar el archivo bien? Es lo que decide si se ofrece.

    Hacen falta dos cosas. Que el datum no se pierda en el camino: o el .prj trae los
    parámetros, o coincide con WGS84 (ADR 0003). Y que haya algo que mover: un datum
    que ya coincide, en grados, no lo necesita; en metros, sí.

    La cuenta se prueba con un punto del archivo antes de ofrecerla: un botón que
    después falla es peor que no tenerlo. */
export function sePuedeReproyectar(crs: Crs, caja: Caja | null): boolean {
  if (crs.clase !== 'proyectado' && crs.clase !== 'geografico') return false;
  const datum = clasificarDatum(crs.wkt).clase;
  if (datum !== 'con-parametros' && !(datum === 'alineado' && enMetros(crs))) return false;
  try {
    const p = proj4(crs.wkt, 'EPSG:4326').forward([caja?.minX ?? 0, caja?.minY ?? 0]);
    return Number.isFinite(p[0]) && Number.isFinite(p[1]);
  } catch {
    return false;
  }
}

/* La conversión se guarda contra la lista de registros: el contexto se rearma con
   cada tecla, y rehacerla cada vez se notaría con un archivo grande. */
const guardados = new WeakMap<object, { wkt: string; registros: Registro[] | null }>();

/** Los registros en grados, para medir o dibujar. `null` = no se puede convertir. */
export function enGrados(
  registros: readonly Registro[],
  crs: Crs | undefined,
): readonly Registro[] | null {
  if (!enMetros(crs)) return registros;
  const ya = guardados.get(registros);
  if (ya?.wkt === crs.wkt) return ya.registros;
  let r: Registro[] | null = null;
  try {
    r = aWgs84(registros, crs.wkt);
  } catch {
    /* Una proyección que `proj4` no conoce. G02 ya lo bloquea y lo explica. */
  }
  guardados.set(registros, { wkt: crs.wkt, registros: r });
  return r;
}

/** Superficie plana de un anillo, en metros cuadrados. El signo dice el sentido. */
const areaPlana = (a: Anillo): number =>
  a.reduce((s, [x, y], i) => {
    const [x2, y2] = a[(i + 1) % a.length] as readonly [number, number];
    return s + (x2 - x) * (y + y2);
  }, 0) / 2;

/** Las hectáreas de cada registro, esté el mapa en grados o en metros.

    Si está en metros se miden igual que después de convertirlo: por eso reproyectar
    no cambia la superficie. Si no se puede convertir, se mide en el plano. */
export function hectareasDe(registros: readonly Registro[], crs: Crs | undefined): number[] {
  const g = enGrados(registros, crs);
  return (g ?? registros).map((r) =>
    aHectareas(g ? areaDelRegistro(r) : areaPorPartes(r.anillos, areaPlana)),
  );
}
